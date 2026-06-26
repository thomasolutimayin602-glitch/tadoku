#!/usr/bin/env python3
import math
import statistics
import wave
from array import array

SOURCE = "tmp/audio/source_16k.wav"


def read_wav(path):
    with wave.open(path, "rb") as wf:
        sr = wf.getframerate()
        channels = wf.getnchannels()
        if channels != 1:
            raise SystemExit("expected mono wav")
        data = array("h")
        data.frombytes(wf.readframes(wf.getnframes()))
        return sr, data


def rms_db(samples):
    if not samples:
        return -120.0
    total = sum(x * x for x in samples)
    if total <= 0:
        return -120.0
    rms = math.sqrt(total / len(samples))
    return 20 * math.log10(max(rms, 1) / 32768.0)


def active_segments(samples, sr):
    frame = int(sr * 0.03)
    hop = int(sr * 0.03)
    levels = []
    for start in range(0, len(samples) - frame, hop):
        levels.append((start / sr, rms_db(samples[start:start + frame])))
    active = [(t, db > -38.0) for t, db in levels]
    segments = []
    start = None
    last_active = None
    max_gap = 0.24
    for t, is_active in active:
        if is_active:
            if start is None:
                start = t
            last_active = t
        elif start is not None and last_active is not None and t - last_active > max_gap:
            end = last_active + 0.03
            if end - start >= 0.35:
                segments.append((start, end))
            start = None
            last_active = None
    if start is not None and last_active is not None:
        segments.append((start, last_active + 0.03))
    return segments


def estimate_f0_window(window, sr):
    if rms_db(window) < -35:
        return None
    mean = sum(window) / len(window)
    centered = [x - mean for x in window]
    energy = sum(x * x for x in centered)
    if energy <= 0:
        return None
    min_lag = int(sr / 360)
    max_lag = int(sr / 75)
    best_lag = None
    best_score = 0.0
    for lag in range(min_lag, max_lag):
        score = 0.0
        for i in range(0, len(centered) - lag, 2):
            score += centered[i] * centered[i + lag]
        if score > best_score:
            best_score = score
            best_lag = lag
    if not best_lag:
        return None
    confidence = best_score / energy
    if confidence < 0.18:
        return None
    return sr / best_lag


def estimate_f0(samples, sr, start, end):
    win = int(sr * 0.05)
    hop = int(sr * 0.12)
    begin = int(start * sr)
    finish = int(end * sr)
    values = []
    for pos in range(begin, max(begin, finish - win), hop):
        f0 = estimate_f0_window(samples[pos:pos + win], sr)
        if f0:
            values.append(f0)
    if len(values) < 2:
        return None
    return statistics.median(values)


def gender_from_f0(f0):
    if f0 is None:
        return "unknown"
    if f0 < 165:
        return "male"
    if f0 > 185:
        return "female"
    return "uncertain"


def merge_same_gender(rows, max_gap=1.6, max_duration=35.0):
    merged = []
    current = None
    for row in rows:
        if row["gender"] == "unknown":
            continue
        if current and row["gender"] == current["gender"] and row["start"] - current["end"] <= max_gap and row["end"] - current["start"] <= max_duration:
            current["end"] = row["end"]
            current["parts"].append(row)
            current["f0s"].append(row["f0"])
        else:
            if current:
                merged.append(current)
            current = {"gender": row["gender"], "start": row["start"], "end": row["end"], "parts": [row], "f0s": [row["f0"]]}
    if current:
        merged.append(current)
    for item in merged:
        item["duration"] = item["end"] - item["start"]
        item["median_f0"] = statistics.median([x for x in item["f0s"] if x])
    return merged


def main():
    sr, samples = read_wav(SOURCE)
    rows = []
    for start, end in active_segments(samples, sr):
        f0 = estimate_f0(samples, sr, start, end)
        rows.append({
            "start": start,
            "end": end,
            "duration": end - start,
            "f0": f0,
            "gender": gender_from_f0(f0),
        })
    merged = merge_same_gender(rows)
    print("Top merged candidates:")
    for item in sorted(merged, key=lambda x: x["duration"], reverse=True)[:40]:
        print(f'{item["gender"]:9s} {item["start"]:8.2f} {item["end"]:8.2f} dur={item["duration"]:5.2f} f0={item["median_f0"]:6.1f} parts={len(item["parts"])}')
    print("\nTop single utterances:")
    for row in sorted(rows, key=lambda x: x["duration"], reverse=True)[:40]:
        f0 = row["f0"] or 0
        print(f'{row["gender"]:9s} {row["start"]:8.2f} {row["end"]:8.2f} dur={row["duration"]:5.2f} f0={f0:6.1f}')


if __name__ == "__main__":
    main()
