#!/usr/bin/env python3
"""Generate compact US-English MP3s for every spoken line in curriculum.json."""
from __future__ import annotations

import asyncio
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CURRICULUM = ROOT / "curriculum.json"
AUDIO_DIR = ROOT / "audio"
MANIFEST = AUDIO_DIR / "manifest.json"
VOICE = "en-US-GuyNeural"
CONCURRENCY = 8


def spoken_strings(data: dict) -> list[str]:
    uniq: set[str] = set()
    for card in data.get("cards") or []:
        if card.get("en"):
            uniq.add(card["en"])
        if card.get("ex_en"):
            uniq.add(card["ex_en"])
    for dialogue in data.get("dialogues") or []:
        for turn in dialogue.get("turns") or []:
            if turn.get("en"):
                uniq.add(turn["en"])
            for option in turn.get("options") or []:
                if option.get("en"):
                    uniq.add(option["en"])
    for item in data.get("sos") or []:
        if item.get("en"):
            uniq.add(item["en"])
    return sorted(uniq)


def file_id(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def tts_text(text: str) -> str:
    cleaned = text.replace("...", " ").replace("…", " ").replace("—", ", ")
    return " ".join(cleaned.split())


async def synth_one(sem: asyncio.Semaphore, text: str, dest: Path) -> None:
    import edge_tts

    async with sem:
        tmp = dest.with_suffix(".part.mp3")
        for attempt in range(4):
            try:
                comm = edge_tts.Communicate(tts_text(text), VOICE)
                await comm.save(str(tmp))
                if tmp.stat().st_size < 200:
                    raise RuntimeError("audio too small")
                tmp.replace(dest)
                return
            except Exception as exc:  # noqa: BLE001
                if tmp.exists():
                    tmp.unlink()
                if attempt == 3:
                    raise RuntimeError(f"failed for {text!r}: {exc}") from exc
                await asyncio.sleep(1.5 * (attempt + 1))


async def main() -> int:
    data = json.loads(CURRICULUM.read_text(encoding="utf-8"))
    lines = spoken_strings(data)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)

    mapping: dict[str, str] = {}
    ids: dict[str, str] = {}
    for text in lines:
        fid = file_id(text)
        if fid in ids and ids[fid] != text:
            raise SystemExit(f"hash collision: {ids[fid]!r} vs {text!r}")
        ids[fid] = text
        mapping[text] = f"{fid}.mp3"

    pending = [text for text in lines if not (AUDIO_DIR / mapping[text]).exists() or (AUDIO_DIR / mapping[text]).stat().st_size < 200]
    print(f"unique={len(lines)} pending={len(pending)}", flush=True)

    sem = asyncio.Semaphore(CONCURRENCY)
    done = 0
    lock = asyncio.Lock()

    async def run(text: str) -> None:
        nonlocal done
        await synth_one(sem, text, AUDIO_DIR / mapping[text])
        async with lock:
            done += 1
            if done % 50 == 0 or done == len(pending):
                print(f"generated {done}/{len(pending)}", flush=True)

    if pending:
        await asyncio.gather(*(run(text) for text in pending))

    missing = [text for text in lines if not (AUDIO_DIR / mapping[text]).exists()]
    if missing:
        print(f"missing {len(missing)} files", file=sys.stderr)
        return 1

    MANIFEST.write_text(
        json.dumps({"voice": VOICE, "count": len(mapping), "files": mapping}, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    total = sum((AUDIO_DIR / name).stat().st_size for name in mapping.values())
    print(f"wrote {MANIFEST} files={len(mapping)} bytes={total}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
