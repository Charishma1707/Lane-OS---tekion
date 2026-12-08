"""Translate the website text from English into the other 10 languages with Sarvam.

What it does   Reads frontend/lib/i18n/messages/en.json and writes one JSON file per language next to it.
Incremental    Only strings that are new or whose English text changed are sent to Sarvam (a hash is remembered in
               .source-hash.json), so re-running costs almost nothing.
Safety         Placeholders such as {name} must survive translation; if not, the call is retried. Strings that still
               fail show English and are retried on the next run.
Run            ai-agents/.venv/Scripts/python scripts/translate_messages.py [hi ta ...]   (no arguments = all languages)
Quality        Machine translation. Have a native speaker review each language before launch.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
from dotenv import load_dotenv
from sarvamai import SarvamAI

from check_translations import BLOCKS, foreign  # same folder

ROOT = Path(__file__).resolve().parent.parent
MESSAGES = ROOT / "frontend" / "lib" / "i18n" / "messages"
SARVAM_CODE = {"hi": "hi-IN", "mr": "mr-IN", "bn": "bn-IN", "gu": "gu-IN", "kn": "kn-IN", "ml": "ml-IN",
               "or": "od-IN", "pa": "pa-IN", "ta": "ta-IN", "te": "te-IN"}
LANG_NAME = {"hi": "Hindi", "mr": "Marathi", "bn": "Bengali", "gu": "Gujarati", "kn": "Kannada", "ml": "Malayalam",
             "or": "Odia", "pa": "Punjabi", "ta": "Tamil", "te": "Telugu"}
PLACEHOLDER = re.compile(r"\{[a-zA-Z]+\}")
WORKERS = 2
MIN_GAP_SECONDS = 1.0  # global pacing: the free tier rate-limits bursts (HTTP 429)
_lock = threading.Lock()
_last = [0.0]


SCRIPT = {"hi": "Devanagari", "mr": "Devanagari", "bn": "Bengali", "gu": "Gujarati", "kn": "Kannada", "ml": "Malayalam",
          "or": "Odia", "pa": "Gurmukhi", "ta": "Tamil", "te": "Telugu"}

def pace() -> None:
    with _lock:
        wait = _last[0] + MIN_GAP_SECONDS - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.monotonic()


def sha(text: str) -> str:
    return hashlib.sha1(text.encode()).hexdigest()[:12]


def translate_one(client: SarvamAI, text: str, code: str) -> str | None:
    wanted = sorted(PLACEHOLDER.findall(text))
    for attempt in range(4):
        try:
            pace()
            out = client.text.translate(input=text, source_language_code="en-IN", target_language_code=code,
                                        model="sarvam-translate:v1", mode="formal").translated_text.strip()
            if sorted(PLACEHOLDER.findall(out)) == wanted:
                return out
        except Exception as exc:  # rate limit or network: wait and retry
            time.sleep(5 * (attempt + 1))
            if attempt == 3:
                print(f"  ! {code}: {type(exc).__name__}, will retry next run: {text[:40]}")
    return None  # not recorded, so the next run tries again


def sarvam_works(client: SarvamAI) -> bool:
    try:
        client.text.translate(input="Hello", source_language_code="en-IN", target_language_code="hi-IN", model="sarvam-translate:v1", mode="formal")
        return True
    except Exception as exc:
        print(f"Sarvam is not available ({type(exc).__name__}); using Gemini instead.")
        return False


GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def gemini_json(key: str, model: str, prompt: str) -> str:
    """One Gemini call over plain HTTPS (the same way the AI service calls it), asking for JSON back."""
    response = httpx.post(GEMINI_URL.format(model=model), headers={"x-goog-api-key": key}, timeout=120, json={
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json"},
    })
    response.raise_for_status()
    return response.json()["candidates"][0]["content"]["parts"][0]["text"]


def gemini_batch(gem: str, model: str, lang: str, items: dict[str, str]) -> dict[str, str]:
    """Translate up to ~40 strings in one Gemini call. Keeps {placeholders} and checks them; failed items are returned missing."""
    prompt = (f"Translate these user interface strings from English into {LANG_NAME[lang]} for a car service app, "
              f"written only in the {SCRIPT[lang]} alphabet. "
              "Use a polite, plain tone. Keep every {placeholder} exactly as written, and keep brand names (LaneOS) in Latin letters. "
              "Reply with ONLY a JSON object with the same keys and the translated strings as values.\n" + json.dumps(items, ensure_ascii=False))
    for attempt in range(4):
        try:
            out = gemini_json(gem, model, prompt)
            data = json.loads(out)
            # a string with letters from another alphabet (Urdu letters in Punjabi, say) is dropped and tried again next run
            return {k: v.strip() for k, v in data.items() if k in items and isinstance(v, str)
                    and sorted(PLACEHOLDER.findall(v)) == sorted(PLACEHOLDER.findall(items[k])) and not foreign(v, BLOCKS[lang])}
        except Exception as exc:
            print(f"  ! {lang}: Gemini attempt {attempt + 1} failed ({type(exc).__name__})")
            time.sleep(4 * (attempt + 1))
    return {}


def main() -> None:
    load_dotenv(ROOT / "ai-agents" / ".env")
    key = os.environ.get("SARVAM_API_KEY")
    if not key:
        raise SystemExit("SARVAM_API_KEY is empty. Set it in ai-agents/.env")
    client = SarvamAI(api_subscription_key=key)
    use_gemini = not sarvam_works(client)
    gem = None
    if use_gemini:
        gem = os.environ.get("GEMINI_API_KEY")
        if not gem:
            raise SystemExit("Sarvam is unavailable and GEMINI_API_KEY is empty in ai-agents/.env")
        gmodel = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")

    source = json.loads((MESSAGES / "en.json").read_text(encoding="utf-8"))
    hash_file = MESSAGES / ".source-hash.json"
    known = json.loads(hash_file.read_text(encoding="utf-8")) if hash_file.exists() else {}
    wanted_langs = sys.argv[1:] or list(SARVAM_CODE)

    for lang in wanted_langs:
        path = MESSAGES / f"{lang}.json"
        current = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        todo = [k for k, v in source.items() if k not in current or known.get(f"{lang}:{k}") != sha(v)]
        print(f"{lang}: {len(todo)} of {len(source)} strings to translate")
        if not todo:
            continue
        if use_gemini:
            done: dict[str, str] = {}
            chunks = [todo[i:i + 40] for i in range(0, len(todo), 40)]
            with ThreadPoolExecutor(3) as pool:
                for part in pool.map(lambda ks: gemini_batch(gem, gmodel, lang, {k: source[k] for k in ks}), chunks):
                    done.update(part)
            results = [done.get(k) for k in todo]
        else:
            with ThreadPoolExecutor(WORKERS) as pool:
                results = list(pool.map(lambda k: translate_one(client, source[k], SARVAM_CODE[lang]), todo))
        for k, text in zip(todo, results, strict=True):
            if text is not None and foreign(text, BLOCKS[lang]):
                text = None  # written partly in another alphabet: try again next run
            if text is None:
                current.setdefault(k, source[k])  # show English until a later run succeeds
                continue
            current[k] = text
            known[f"{lang}:{k}"] = sha(source[k])
        current = {k: current[k] for k in source if k in current}  # drop strings removed from English
        path.write_text(json.dumps(current, indent=1, ensure_ascii=False), encoding="utf-8")
        hash_file.write_text(json.dumps(known, indent=1), encoding="utf-8")
    print("done")


if __name__ == "__main__":
    main()

