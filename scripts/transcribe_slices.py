#!/usr/bin/env python3
import json
import sys
from pathlib import Path

from faster_whisper import WhisperModel


def main():
    model_name = "small"
    args = sys.argv[1:]
    if args[:1] == ["--model"]:
        model_name = args[1]
        args = args[2:]
    files = [Path(p) for p in args]
    if not files:
        raise SystemExit("Usage: transcribe_slices.py [--model tiny|base|small] <audio.wav> ...")
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    results = {}
    for path in files:
        segments, info = model.transcribe(
            str(path),
            language="ja",
            beam_size=5,
            vad_filter=True,
            condition_on_previous_text=False,
        )
        rows = []
        text_parts = []
        for segment in segments:
            text = segment.text.strip()
            rows.append({"start": segment.start, "end": segment.end, "text": text})
            text_parts.append(text)
        results[str(path)] = {
            "language": info.language,
            "duration": info.duration,
            "text": "".join(text_parts),
            "segments": rows,
        }
        print(f"\n## {path}")
        print(results[str(path)]["text"])
    Path("asr_slices/transcriptions.json").write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
