"""Translate database content (services, FAQs, testimonials) into the other 10 languages with Sarvam.

What it does   For every active row, finds fields that have no translation yet and fills the row's `translations` JSON.
Safe to rerun  Only missing (language, field) pairs are translated, so a rerun costs nothing when everything is done.
Run            ai-agents/.venv/Scripts/python scripts/translate_content.py [hi ta ...]
Needs          SARVAM_API_KEY in ai-agents/.env and DIRECT_URL in backend/.env
Quality        Machine translation: have a native speaker review before launch. Admin edits are re-translated by the app.
"""
from __future__ import annotations

import json
import os
import sys
import threading
import time
from pathlib import Path

import psycopg
from dotenv import dotenv_values, load_dotenv
from sarvamai import SarvamAI

ROOT = Path(__file__).resolve().parent.parent
CODES = {"hi": "hi-IN", "mr": "mr-IN", "bn": "bn-IN", "gu": "gu-IN", "kn": "kn-IN", "ml": "ml-IN", "or": "od-IN", "pa": "pa-IN", "ta": "ta-IN", "te": "te-IN"}
TABLES = {  # table -> fields to translate
    "ServiceType": ["name", "description", "category"],
    "Faq": ["question", "answer"],
    "Testimonial": ["quote", "authorRole"],
}
MIN_GAP = 1.0
_last = [0.0]
_lock = threading.Lock()


def translate(client: SarvamAI, text: str, code: str) -> str | None:
    for attempt in range(4):
        try:
            with _lock:  # one request per second: the free tier rate-limits bursts
                wait = _last[0] + MIN_GAP - time.monotonic()
                if wait > 0:
                    time.sleep(wait)
                _last[0] = time.monotonic()
            return client.text.translate(input=text, source_language_code="en-IN", target_language_code=code,
                                         model="sarvam-translate:v1", mode="formal").translated_text.strip()
        except Exception:
            time.sleep(5 * (attempt + 1))
    return None


def main() -> None:
    load_dotenv(ROOT / "ai-agents" / ".env")
    client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"])
    url = dotenv_values(ROOT / "backend" / ".env")["DIRECT_URL"]
    languages = sys.argv[1:] or list(CODES)
    done = 0
    with psycopg.connect(url, autocommit=True, prepare_threshold=None) as conn:
        for table, fields in TABLES.items():
            columns = ", ".join(f'"{f}"' for f in fields)
            rows = conn.execute(f'select id, {columns}, translations from "{table}" where active').fetchall()
            for row in rows:
                row_id, values, translations = row[0], row[1:-1], row[-1] or {}
                changed = False
                for lang in languages:
                    bucket = translations.setdefault(lang, {})
                    for field, value in zip(fields, values, strict=True):
                        if bucket.get(field) or not value:
                            continue
                        result = translate(client, value, CODES[lang])
                        if result:
                            bucket[field] = result
                            changed = True
                            done += 1
                if changed:
                    conn.execute(f'update "{table}" set translations = %s::jsonb where id = %s', (json.dumps(translations), row_id))
            print(f"{table}: done")
    print(f"translated {done} fields")


if __name__ == "__main__":
    main()
