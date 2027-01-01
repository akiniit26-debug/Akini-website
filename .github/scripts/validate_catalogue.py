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
if not isinstance(products, list):
    raise SystemExit("products.json must be a JSON list")
if not products:
    print("Catalogue audit: 0 active, 0 hidden, 0 blocking errors, 0 warnings.")
    print("Empty catalogue is valid while AKINI prepares new affiliate products.")
    raise SystemExit(0)

ids, asins = set(), set()
active_count = inactive_count = amazon_rights_pending = 0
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
    if not name: errors.append(f"{pid}: missing English name")
    if not name_it: errors.append(f"{pid}: missing Italian name")
    if category not in ALLOWED_CATEGORIES: errors.append(f"{pid}: invalid category {category!r}")
    merchant = str(p.get("merchant") or "").strip()
    network = str(p.get("affiliate_network") or "").strip()
    up = urlparse(url)
    is_amazon = merchant.lower().startswith("amazon") or network == "Amazon Associates" \
        or up.hostname in {"amazon.it", "www.amazon.it"}
    if not is_amazon:
        # Awin/feed merchant rows (e.g. Robinsonpetshop IT): no ASIN or Amazon
        # tag applies; require an HTTPS affiliate link, an HTTPS feed or
        # placeholder image, and recorded image provenance instead.
        if up.scheme != "https" or not up.hostname:
            errors.append(f"{pid}: active product must link over HTTPS")
        ip = urlparse(image)
        if ip.scheme != "https" or not ip.hostname:
            errors.append(f"{pid}: product image must be an HTTPS URL")
        if not str(p.get("image_source") or "").strip():
            errors.append(f"{pid}: image source and permission basis are required")
        if not str(p.get("image_license_status") or "").strip():
            errors.append(f"{pid}: image rights status is required")
        if not (p.get("feed_checked_date") or p.get("price_checked_at") or p.get("metadata_checked_at")):
            warnings.append(f"{pid}: verification date is missing; refresh this snapshot")
        continue
    if not ASIN_RE.fullmatch(asin): errors.append(f"{pid}: ASIN must be exactly 10 letters/numbers")
    elif asin in asins: errors.append(f"{pid}: duplicate ASIN {asin}")
    asins.add(asin)
    ip = urlparse(image)
    allowed_image = ip.scheme == "https" and (
        ip.hostname == "m.media-amazon.com"
        or (ip.hostname == "akini.eu" and ip.path == "/product-image-placeholder.svg")
    )
    if not allowed_image:
        errors.append(f"{pid}: product image host is not approved; use Amazon-hosted licensed content or the AKINI-created placeholder")
    image_source = str(p.get("image_source") or "").strip()
    if not image_source:
        errors.append(f"{pid}: image source and permission basis are required")
    image_license_status = str(p.get("image_license_status") or "").strip()
    if not image_license_status:
        errors.append(f"{pid}: image rights status is required")
    if ip.hostname == "m.media-amazon.com" and image_license_status == "amazon_program_content_rights_not_yet_verified":
        amazon_rights_pending += 1
    if ip.hostname == "m.media-amazon.com" and "Amazon.it" not in image_source:
        errors.append(f"{pid}: Amazon-hosted image must record its Amazon.it source")
    if ip.hostname == "akini.eu" and ip.path == "/product-image-placeholder.svg" and "placeholder" not in image_source.lower():
        errors.append(f"{pid}: placeholder must be identified as AKINI-owned")
    up = urlparse(url)
    if up.scheme != "https" or up.hostname not in {"amazon.it", "www.amazon.it"}:
        errors.append(f"{pid}: active product must link to Amazon.it over HTTPS")
    else:
        match = re.search(r"/(?:dp|gp/product)/([A-Z0-9]{10})(?:/|$)", up.path, re.I)
        if not match or match.group(1).upper() != asin: errors.append(f"{pid}: Amazon.it URL ASIN does not match product ASIN")
        if parse_qs(up.query).get("tag", [None])[0] != TRACKING_TAG: errors.append(f"{pid}: missing AKINI affiliate tracking tag")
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
    # AKINI's own placeholder is a locally controlled original asset and needs no external-host verification date.

if amazon_rights_pending:
    warnings.append(f"{amazon_rights_pending} active Amazon CDN image URLs have no documented authorised Associates API/tool provenance yet; the Amazon host alone is not proof of image permission.")
print(f"Catalogue audit: {active_count} active, {inactive_count} hidden, {len(errors)} blocking errors, {len(warnings)} warnings.")
for w in warnings: print(f"WARNING: {w}")
if errors:
    for e in errors: print(f"ERROR: {e}")
    raise SystemExit("Catalogue quality gate failed; homepage deployment stopped.")
print("Catalogue quality gate passed.")
