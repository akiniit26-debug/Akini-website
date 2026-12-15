#!/usr/bin/env python3
"""Safely sync Robinsonpetshop's Awin product feed into Supabase as unpublished drafts.

The merchant feed is authoritative for feed price, product text and affiliate URL.
AKINI images remain AKINI placeholders until image-use terms are explicitly verified.
This importer never publishes a product, deletes a row, or invents ratings/reviews.
"""
import csv
import gzip
import io
import json
import os
import re
import sys
import zipfile
from urllib.parse import urlparse, urlencode
from urllib.request import Request, urlopen

FEED_ID = "55253"
MERCHANT_ID = "15892"
PUBLISHER_ID = "3177624"
PLACEHOLDER = "https://akini.eu/product-image-placeholder.svg"
MAX_FEED_BYTES = 100 * 1024 * 1024
BATCH_SIZE = 250

ALIASES = {
    "product_id": ("awin_product_id", "product_id", "aw_product_id"),
    "merchant_product_id": ("merchant_product_id", "merchantproductid"),
    "name": ("product_name_it", "product_name", "name", "title"),
    "description": ("description_it", "description", "product_description"),
    "price": ("price_eur", "search_price", "price"),
    "currency": ("currency", "currency_code"),
    "image": ("image_url", "merchant_image_url", "image"),
    "affiliate": ("awin_affiliate_url", "affiliate_url", "aw_deep_link"),
    "product_url": ("merchant_product_url", "product_url", "deep_link"),
    "category": ("merchant_category", "category", "category_name"),
    "merchant_id": ("merchant_id", "merchantid"),
    "merchant": ("merchant", "merchant_name"),
}

def required_env(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise SystemExit(f"Missing GitHub Actions secret/environment: {name}")
    return value

def clean(value):
    return (value or "").strip()

def header_map(headers):
    normalized = {re.sub(r"[^a-z0-9]+", "_", h.strip().lower()).strip("_"): h for h in headers}
    result = {}
    for key, candidates in ALIASES.items():
        for candidate in candidates:
            if candidate in normalized:
                result[key] = normalized[candidate]
                break
    missing = [key for key in ("product_id", "name", "price", "currency", "affiliate", "merchant_id") if key not in result]
    if missing:
        raise SystemExit("Feed is missing required columns: " + ", ".join(missing))
    return result

def decode_feed(raw):
    if raw.startswith(b"\x1f\x8b"):
        raw = gzip.decompress(raw)
    elif raw.startswith(b"PK\x03\x04"):
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            candidates = [n for n in archive.namelist() if n.lower().endswith((".csv", ".txt", ".tsv"))]
            if len(candidates) != 1:
                raise SystemExit("ZIP feed must contain exactly one CSV/TSV/TXT data file")
            raw = archive.read(candidates[0])
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252")

def parse_feed(text):
    sample = text[:8192]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    if not reader.fieldnames:
        raise SystemExit("Awin feed has no header row")
    columns = header_map(reader.fieldnames)
    products = {}
    skipped = 0
    for line_no, row in enumerate(reader, start=2):
        get = lambda key: clean(row.get(columns.get(key, ""))) if columns.get(key) else ""
        product_id = get("product_id")
        merchant_id = get("merchant_id")
        currency = get("currency").upper()
        name = get("name")
        price_text = get("price").replace(",", ".")
        affiliate = get("affiliate")
        if merchant_id != MERCHANT_ID or not product_id.isdigit() or not name or currency != "EUR":
            skipped += 1
            continue
        try:
            price = float(price_text)
        except ValueError:
            skipped += 1
            continue
        if price <= 0 or price > 100000:
            skipped += 1
            continue
        parsed = urlparse(affiliate)
        if parsed.scheme != "https" or parsed.hostname not in ("www.awin1.com", "awin1.com"):
            skipped += 1
            continue
        if f"a={PUBLISHER_ID}" not in parsed.query or f"m={MERCHANT_ID}" not in parsed.query:
            skipped += 1
            continue
        image = get("image")
        if image and (urlparse(image).scheme != "https" or not urlparse(image).netloc):
            image = ""
        product_url = get("product_url")
        if product_url and (urlparse(product_url).scheme != "https" or not urlparse(product_url).netloc):
            product_url = ""
        merchant_product_id = get("merchant_product_id")
        category = get("category")
        species = "Cats" if re.search(r"\b(gatto|gatti|cat|cats)\b", category, re.I) else "Dogs" if re.search(r"\b(cane|cani|dog|dogs)\b", category, re.I) else "Other"
        extra = {
            "affiliate_network": "Awin",
            "feed_id": FEED_ID,
            "merchant": "Robinsonpetshop IT",
            "merchant_id": MERCHANT_ID,
            "awin_product_id": product_id,
            "merchant_product_id": merchant_product_id or None,
            "currency": "EUR",
            "price_eur": round(price, 2),
            "price": f"€{price:.2f}",
            "price_source": "Awin Robinsonpetshop IT product datafeed 55253",
            "feed_last_updated": get("feed_last_updated") or None,
            "source_category": f"Pets - {species}" if species in ("Cats", "Dogs") else "Pets",
            "species": species,
            "image_url": image or None,
            "image_source": "Awin merchant feed image URL; retained as source metadata only until publisher image-use terms are verified",
            "image_license_status": "awin_feed_image_terms_pending",
            "publication_hold": [
                "Keep hidden until English title and description are reviewed",
                "Merchant image-use terms must be verified before displaying the merchant image",
                "Product remains inactive until manually approved in AKINI Admin",
            ],
            "rating_value": None,
            "rating_count": None,
            "review_count": None,
            "feed_sync": "automated",
        }
        record = {
            "id": f"robinson-{product_id}",
            "name": name,
            "name_it": name,
            "category": "Pets",
            "image": PLACEHOLDER,
            "url": affiliate,
            "brand": None,
            "subcategory": species if species in ("Cats", "Dogs") else "Other Pets",
            "description": get("description") or None,
            "description_it": get("description") or None,
            "active": False,
            "extra": extra,
        }
        if product_id in products:
            # Duplicate product IDs in the feed are ambiguous; fail closed.
            raise SystemExit(f"Duplicate Awin product ID {product_id} in feed (line {line_no})")
        products[product_id] = record
    if not products:
        raise SystemExit("No valid Robinsonpetshop EUR products found; refusing to sync")
    return list(products.values()), skipped

def rest_request(url, key, method="GET", body=None, extra_headers=None):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    if extra_headers:
        headers.update(extra_headers)
    req = Request(url, data=data, headers=headers, method=method)
    with urlopen(req, timeout=60) as response:
        payload = response.read()
        return json.loads(payload.decode("utf-8")) if payload else None

def main():
    feed_url = required_env("AWIN_ROBINSONPETSHOP_FEED_URL")
    parsed_url = urlparse(feed_url)
    if parsed_url.scheme != "https" or not parsed_url.netloc:
        raise SystemExit("Awin feed URL must be HTTPS")
    supabase_url = required_env("SUPABASE_URL").rstrip("/")
    service_key = required_env("SUPABASE_SERVICE_ROLE_KEY")
    if urlparse(supabase_url).scheme != "https":
        raise SystemExit("SUPABASE_URL must be HTTPS")

    request = Request(feed_url, headers={"User-Agent": "AKINI-Awin-Feed-Sync/1.0", "Accept": "text/csv,text/plain,application/zip,application/gzip,*/*"})
    with urlopen(request, timeout=90) as response:
        raw = response.read(MAX_FEED_BYTES + 1)
    if len(raw) > MAX_FEED_BYTES:
        raise SystemExit("Awin feed exceeds the 100 MB safety limit")
    records, skipped = parse_feed(decode_feed(raw))

    # Read current active flags so the scheduled importer never silently changes
    # a human's publication decision. New records are always inactive.
    existing = {}
    for offset in range(0, 100000, 1000):
        query = urlencode({"select": "id,active,name,name_it,brand,subcategory,description,description_it,extra", "extra->>feed_id": f"eq.{FEED_ID}", "limit": 1000, "offset": offset})
        url = f"{supabase_url}/rest/v1/products?{query}"
        batch = rest_request(url, service_key)
        if not isinstance(batch, list):
            raise SystemExit("Supabase returned an invalid existing-product page")
        if not batch:
            break
        for row in batch:
            existing[row["id"]] = row
        if len(batch) < 1000:
            break
    else:
        raise SystemExit("Existing Awin catalogue exceeds safety pagination limit")

    for record in records:
        old = existing.get(record["id"])
        if old:
            # Preserve human-reviewed English copy and admin-managed fields.
            for field in ("name", "brand", "subcategory", "description"):
                if old.get(field):
                    record[field] = old[field]
            if old.get("name_it"):
                record["name_it"] = old["name_it"]
            if old.get("description_it"):
                record["description_it"] = old["description_it"]
            old_extra = old.get("extra") if isinstance(old.get("extra"), dict) else {}
            record["extra"] = {**old_extra, **record["extra"]}
            record["active"] = bool(old.get("active", False))
        else:
            record["active"] = False

    endpoint = f"{supabase_url}/rest/v1/products?on_conflict=id"
    for start in range(0, len(records), BATCH_SIZE):
        batch = records[start:start + BATCH_SIZE]
        rest_request(
            endpoint,
            service_key,
            method="POST",
            body=batch,
            extra_headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
        )
        print(f"Upserted Robinsonpetshop draft batch {start // BATCH_SIZE + 1}: {len(batch)} records")

    print(f"Awin sync complete: {len(records)} products processed; {skipped} rows skipped; {sum(1 for r in records if r['active'])} previously approved products retained active.")
    print("All new products remain inactive; feed images remain hidden pending image-use terms verification.")

if __name__ == "__main__":
    main()
