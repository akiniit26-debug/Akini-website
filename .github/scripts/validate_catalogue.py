#!/usr/bin/env python3
"""Fail closed on incomplete or malformed active AKINI affiliate products."""
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[2]
CATALOGUE = ROOT / "products.json"
ALLOWED_CATEGORIES = {"Pets", "Home", "Lifestyle"}
TRACKING_TAG = "akiniit26-21"
PRICE_RE = re.compile(r"^€\s*\d+(?:[.,]\d{1,2})?$")
ASIN_RE = re.compile(r"^[A-Z0-9]{10}$")
errors, warnings = [], []

try:
    products = json.loads(CATALOGUE.read_text(encoding="utf-8"))
except (OSError, json.JSONDecodeError) as exc:
    raise SystemExit(f"Cannot read products.json: {exc}")
if not isinstance(products, list) or not products:
    raise SystemExit("products.json must be a non-empty JSON list")

ids, asins = set(), set()
active_count = inactive_count = 0
today = date.today()
for index, p in enumerate(products, start=1):
    if not isinstance(p, dict):
        errors.append(f"row {index}: product must be an object")
        continue
    pid = str(p.get("id") or "").strip()
    if not pid:
        errors.append(f"row {index}: missing product id")
    elif pid in ids:
        errors.append(f"{pid}: duplicate product id")
    ids.add(pid)
    if p.get("active", True) is False:
        inactive_count += 1
        continue
    active_count += 1
    name, name_it = str(p.get("name") or "").strip(), str(p.get("name_it") or "").strip()
    category = p.get("category")
    asin = str(p.get("asin") or "").strip().upper()
    image, url = str(p.get("image") or "").strip(), str(p.get("url") or "").strip()
    price, rating, reviews = str(p.get("price") or "").strip(), p.get("rating"), p.get("review_count")
    if not name: errors.append(f"{pid}: missing English name")
    if not name_it: errors.append(f"{pid}: missing Italian name")
    if category not in ALLOWED_CATEGORIES: errors.append(f"{pid}: invalid category {category!r}")
    if not ASIN_RE.fullmatch(asin): errors.append(f"{pid}: ASIN must be exactly 10 letters/numbers")
    elif asin in asins: errors.append(f"{pid}: duplicate ASIN {asin}")
    asins.add(asin)
    ip = urlparse(image)
    if ip.scheme != "https" or not ip.netloc: errors.append(f"{pid}: image must be a valid HTTPS URL")
    up = urlparse(url)
    if up.scheme != "https" or up.hostname not in {"amazon.it", "www.amazon.it"}:
        errors.append(f"{pid}: active product must link to Amazon.it over HTTPS")
    else:
        match = re.search(r"/(?:dp|gp/product)/([A-Z0-9]{10})(?:/|$)", up.path, re.I)
        if not match or match.group(1).upper() != asin: errors.append(f"{pid}: Amazon.it URL ASIN does not match product ASIN")
        if parse_qs(up.query).get("tag", [None])[0] != TRACKING_TAG: errors.append(f"{pid}: missing AKINI affiliate tracking tag")
    if not PRICE_RE.fullmatch(price): errors.append(f"{pid}: missing or malformed euro price")
    try:
        rv = float(rating)
        if not 0 <= rv <= 5: raise ValueError
    except (TypeError, ValueError): errors.append(f"{pid}: rating must be a number from 0 to 5")
    try:
        rc = int(reviews)
        if str(rc) != str(reviews).strip() or rc < 0: raise ValueError
    except (TypeError, ValueError, AttributeError): errors.append(f"{pid}: review_count must be a non-negative whole number")
    if not str(p.get("metadata_source") or "").strip(): warnings.append(f"{pid}: metadata source/provenance note is missing")
    checked = p.get("price_checked_at") or p.get("metadata_checked_at")
    if not checked:
        warnings.append(f"{pid}: verification date is missing; refresh this snapshot")
    else:
        try:
            age = (today - date.fromisoformat(str(checked)[:10])).days
            if age > 14: warnings.append(f"{pid}: metadata snapshot is {age} days old")
        except ValueError:
            warnings.append(f"{pid}: verification date is not a recognised YYYY-MM-DD date")
    if ip.hostname and "amazon" not in ip.hostname.lower():
        image_verified_at = str(p.get("image_verified_at") or "").strip()
        image_source = str(p.get("image_source") or "").strip()
        if not image_verified_at or not image_source:
            warnings.append(f"{pid}: external product image lacks a verification date or source")
        else:
            try:
                image_age = (today - date.fromisoformat(image_verified_at[:10])).days
                if image_age > 90:
                    warnings.append(f"{pid}: external product image verification is {image_age} days old")
            except ValueError:
                warnings.append(f"{pid}: image verification date is not a recognised YYYY-MM-DD date")

print(f"Catalogue audit: {active_count} active, {inactive_count} hidden, {len(errors)} blocking errors, {len(warnings)} warnings.")
for w in warnings: print(f"WARNING: {w}")
if errors:
    for e in errors: print(f"ERROR: {e}")
    raise SystemExit("Catalogue quality gate failed; homepage deployment stopped.")
print("Catalogue quality gate passed.")
