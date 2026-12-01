#!/usr/bin/env python3
"""Legacy compatibility guard: AKINI now publishes English and Italian only."""
from pathlib import Path

ALLOWED_HOMEpages = {Path("index.html"), Path("index-it.html")}


def main():
    unexpected = sorted(p.name for p in Path(".").glob("index-*.html") if p not in ALLOWED_HOMEpages)
    if unexpected:
        raise SystemExit("Unexpected localized homepage(s) found; refusing to generate or overwrite them: " + ", ".join(unexpected))
    print("Homepage localization is intentionally limited to English and Italian. No other locale pages generated.")


if __name__ == "__main__":
    main()
