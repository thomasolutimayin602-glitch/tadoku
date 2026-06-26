import os
import json
import re
import asyncio
import argparse
from pathlib import Path
import edge_tts

ROOT = Path(__file__).parent.parent
BOOKS_DATA_PATH = ROOT / "tmp" / "books_data.json"
AUDIO_DIR = ROOT / "assets" / "audio"

MALE_KEYWORDS = [
    "レン", "ユウ", "父", "おじさん", "男の子", "運転手", 
    "ゆうと", "医者", "教頭", "守卫", "車しょう", "体育"
]

def get_voice_for_text(text):
    # Check if format is: Name「Dialogue」
    match = re.match(r"^([^「]+)「(.*)」$", text)
    if match:
        name = match.group(1).strip()
        # If name contains any of the male keywords
        if any(kw in name for kw in MALE_KEYWORDS):
            return "ja-JP-KeitaNeural"
        else:
            return "ja-JP-NanamiNeural"
    return "ja-JP-NanamiNeural"  # Default/Narrator is female

async def synthesize_text(text, voice, output_path):
    communicate = edge_tts.Communicate(text, voice)
    await communicate.save(output_path)

async def worker(queue, semaphore):
    while True:
        task = await queue.get()
        if task is None:
            queue.task_done()
            break
        
        book_slug, page_idx, panel_idx, text, output_path = task
        voice = get_voice_for_text(text)
        
        async with semaphore:
            try:
                # Ensure parent directory exists
                os.makedirs(os.path.dirname(output_path), exist_ok=True)
                await synthesize_text(text, voice, output_path)
                print(f"Synthesized: {book_slug} P{page_idx+1} Panel{panel_idx+1} -> {voice}")
            except Exception as e:
                print(f"Error synthesizing {book_slug} P{page_idx+1} Panel{panel_idx+1}: {e}")
                
        queue.task_done()

async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--overwrite", action="store_true", help="Overwrite existing audio files")
    parser.add_argument("--concurrency", type=int, default=12, help="Number of concurrent TTS requests")
    args = parser.parse_args()

    if not BOOKS_DATA_PATH.exists():
        print(f"Error: {BOOKS_DATA_PATH} does not exist. Please run node scripts/generate_comics.js first.")
        return

    with open(BOOKS_DATA_PATH, "r", encoding="utf-8") as f:
        books = json.load(f)

    tasks = []
    skipped = 0

    for book in books:
        slug = book["slug"]
        for page_idx, page in enumerate(book["pages"]):
            page_num = f"{page_idx + 1:02d}"
            for panel_idx, text in enumerate(page):
                panel_num = f"{panel_idx + 1:02d}"
                output_filename = f"page-{page_num}-panel-{panel_num}.mp3"
                output_path = AUDIO_DIR / slug / output_filename
                
                if output_path.exists() and not args.overwrite:
                    skipped += 1
                    continue
                
                tasks.append((slug, page_idx, panel_idx, text, str(output_path)))

    print(f"Total panels to synthesize: {len(tasks)} (Skipped existing: {skipped})")

    if not tasks:
        print("No audio files to synthesize.")
        return

    queue = asyncio.Queue()
    for task in tasks:
        await queue.put(task)

    semaphore = asyncio.Semaphore(args.concurrency)
    
    # Start workers
    num_workers = min(args.concurrency, len(tasks))
    workers = []
    for _ in range(num_workers):
        w = asyncio.create_task(worker(queue, semaphore))
        workers.append(w)
        # Put sentinel
        await queue.put(None)

    await queue.join()
    await asyncio.gather(*workers)
    print("TTS synthesis complete!")

if __name__ == "__main__":
    asyncio.run(main())
