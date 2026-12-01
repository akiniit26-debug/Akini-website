#!/usr/bin/env python3
"""Remove alternate-language SEO links for locales AKINI no longer publishes."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
ALLOWED = {"en", "it", "x-default"}
TAG = re.compile(r'<link\\b[^>]*\\bhreflang=["\\']([^"\\']+)["\\'][^>]*>\\s*', re.I)

removed = 0
for page in sorted(ROOT.glob("*.html")):
    source = page.read_text(encoding="utf-8")
    def keep_or_remove(match):
        global removed
        if match.group(1).strip().lower() not in ALLOWED:
            removed += 1
            return ""
        return match.group(0)
    updated = TAG.sub(keep_or_remove, source)
    if updated != source:
        page.write_text(updated, encoding="utf-8")
        print(f"Pruned obsolete hreflang tags: {page.name}")
print(f"AKINI hreflang cleanup complete: removed {removed} unsupported locale tags.")
