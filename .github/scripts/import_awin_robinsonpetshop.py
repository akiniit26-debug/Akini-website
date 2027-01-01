#!/usr/bin/env python3
"""Sync Robinsonpetshop Awin feed into Supabase; imported products remain inactive."""
import csv
import gzip
import io
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

# Defaults are the current Robinsonpetshop IT programme. Override via env to
# reuse this importer for another Awin merchant/feed (multi-affiliate):
# AWIN_FEED_ID, AWIN_MERCHANT_ID, AWIN_PUBLISHER_ID, AWIN_MERCHANT_NAME,
# AWIN_DEFAULT_CATEGORY, AWIN_IMAGE_HOSTS (comma-separated), AWIN_ID_PREFIX.
FEED_ID = os.environ.get("AWIN_FEED_ID", "55253")
MERCHANT_ID = os.environ.get("AWIN_MERCHANT_ID", "15892")
PUBLISHER_ID = os.environ.get("AWIN_PUBLISHER_ID", "3177624")
MERCHANT_NAME = os.environ.get("AWIN_MERCHANT_NAME", "Robinsonpetshop IT")
DEFAULT_CATEGORY = os.environ.get("AWIN_DEFAULT_CATEGORY", "Pets")
IMAGE_HOSTS = {h.strip().lower() for h in os.environ.get(
    "AWIN_IMAGE_HOSTS", "media.robinsonpetshop.it").split(",") if h.strip()}
ID_PREFIX = os.environ.get("AWIN_ID_PREFIX", "robinson")
PLACEHOLDER = "https://akini.eu/product-image-placeholder.svg"
BATCH_SIZE = 100

def required_env(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required GitHub secret: {name}")
    return value

def request(url, headers=None, data=None, method=None, timeout=90):
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return response.status, response.read(), dict(response.headers)
    except urllib.error.HTTPError as exc:
        body = exc.read(2000).decode("utf-8", "replace")
        raise RuntimeError(f"HTTP {exc.code} from {urllib.parse.urlsplit(url).netloc}: {body}") from None

def download_feed(url):
    status, raw, headers = request(url, {"User-Agent": "AKINI-Awin-Sync/1.0"})
    if raw[:2] == b"\x1f\x8b":
        raw = gzip.decompress(raw)
    # Awin feed exports are UTF-8 CSV; tolerate a UTF-8 BOM.
    text = raw.decode("utf-8-sig")
    sample = text[:8192]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        delimiter = dialect.delimiter
    except csv.Error:
        delimiter = ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    if not reader.fieldnames:
        raise RuntimeError("Awin feed has no CSV header")
    rows = list(reader)
    return rows, reader.fieldnames

def clean(value):
    return str(value or "").strip()

def price_value(value):
    raw = clean(value).replace("€", "").replace(" ", "").replace(",", ".")
    match = re.search(r"\d+(?:\.\d{1,2})?", raw)
    return float(match.group(0)) if match else None

def supabase_headers(key, prefer=None):
    h = {"apikey": key, "Content-Type": "application/json"}
    if prefer:
        h["Prefer"] = prefer
    return h

def normalize_name(value):
    value = clean(value).casefold()
    return re.sub(r"[^a-z0-9]+", "", value)

def normalize_url(value):
    value = clean(value)
    if not value:
        return ""
    try:
        parts = urllib.parse.urlsplit(value)
        if not parts.scheme or not parts.netloc:
            return ""
        host = parts.netloc.lower()
        path = re.sub(r"/+", "/", parts.path or "/").rstrip("/")
        return f"{host}{path}".casefold()
    except ValueError:
        return ""

def first_value(row, candidates):
    for key in candidates:
        value = clean(row.get(key))
        if value:
            return value
    return ""

def get_catalog(base, key):
    feed_products, catalog = {}, []
    offset = 0
    while True:
        query = urllib.parse.urlencode({
            "select": "id,name,name_it,url,asin,extra",
            "limit": "1000",
            "offset": str(offset),
            "order": "id.asc",
        })
        url = f"{base}/rest/v1/products?{query}"
        _, raw, _ = request(url, supabase_headers(key, "count=none"))
        page = json.loads(raw.decode("utf-8"))
        catalog.extend(page)
        for product in page:
            extra = product.get("extra") or {}
            if clean(extra.get("feed_id")) == FEED_ID:
                awid = clean(extra.get("awin_product_id"))
                if awid:
                    feed_products[awid] = product
        if len(page) < 1000:
            break
        offset += len(page)
    return feed_products, catalog

def main():
    feed_url = required_env("AWIN_ROBINSONPETSHOP_FEED_URL")
    supabase_url = required_env("SUPABASE_URL").rstrip("/")
    supabase_key = required_env("SUPABASE_SERVICE_ROLE_KEY")
    if not supabase_url.startswith("https://"):
        raise RuntimeError("SUPABASE_URL must use HTTPS")
    rows, headers = download_feed(feed_url)
    required_columns = {"aw_product_id", "product_name"}
    missing = required_columns - set(headers)
    if missing:
        raise RuntimeError("Awin CSV is missing required columns: " + ", ".join(sorted(missing)))
    existing, catalog = get_catalog(supabase_url, supabase_key)
    now = datetime.now(timezone.utc).isoformat()
    dry_run = os.environ.get("DRY_RUN", "false").strip().lower() == "true"
    payload, seen = [], set()
    catalog_awin_ids, catalog_asins, catalog_names, catalog_urls = {}, {}, {}, {}
    for item in catalog:
        extra = item.get("extra") or {}
        awid_existing = clean(extra.get("awin_product_id"))
        asin_existing = clean(item.get("asin") or extra.get("asin")).upper()
        name_existing = normalize_name(item.get("name_it") or item.get("name"))
        url_existing = normalize_url(item.get("url"))
        if awid_existing:
            catalog_awin_ids.setdefault(awid_existing, item)
        if asin_existing:
            catalog_asins.setdefault(asin_existing, item)
        if name_existing:
            catalog_names.setdefault(name_existing, item)
        if url_existing:
            catalog_urls.setdefault(url_existing, item)
    conflict_counts = {"awin_product_id": 0, "asin": 0, "normalized_name": 0, "product_url": 0}
    conflict_samples = []
    for row in rows:
        awid = clean(row.get("aw_product_id"))
        name_it = clean(row.get("product_name"))
        if not awid or not name_it or awid in seen:
            continue
        seen.add(awid)
        old = existing.get(awid) or {}
        old_extra = old.get("extra") or {}
        # A matching Awin ID is an update to this feed's own row. Other exact
        # catalog matches are excluded for manual review; fuzzy matching is not used.
        if not old:
            asin_in = first_value(row, ["ean", "EAN", "product_ean", "product_asin", "asin", "ASIN"]).upper()
            url_in = first_value(row, ["merchant_product_url", "product_url", "aw_product_url", "product_link", "deep_link"])
            name_key = normalize_name(name_it)
            url_key = normalize_url(url_in)
            conflict = None
            if awid in catalog_awin_ids:
                conflict = ("awin_product_id", catalog_awin_ids[awid])
            elif asin_in and asin_in in catalog_asins:
                conflict = ("asin", catalog_asins[asin_in])
            elif name_key and name_key in catalog_names:
                conflict = ("normalized_name", catalog_names[name_key])
            elif url_key and url_key in catalog_urls:
                conflict = ("product_url", catalog_urls[url_key])
            if conflict:
                kind, matched = conflict
                conflict_counts[kind] += 1
                if len(conflict_samples) < 10:
                    conflict_samples.append({"type": kind, "awin_product_id": awid, "matched_product_id": matched.get("id")})
                continue
        name = clean(old.get("name")) or name_it
        brand = clean(row.get("brand_name")) or old.get("brand")
        category = clean(old.get("category")) or DEFAULT_CATEGORY
        deep_link = clean(row.get("aw_deep_link")) or clean(row.get("merchant_deep_link"))
        if not deep_link:
            deep_link = f"https://www.awin1.com/pclick.php?p={urllib.parse.quote(awid)}&a={PUBLISHER_ID}&m={MERCHANT_ID}"
        if not deep_link.startswith("https://"):
            continue
        price = price_value(row.get("search_price"))
        # Awin explicitly permits publishers to use product images supplied
        # inside an advertiser's approved Data Feed. Accept only the feed's
        # image fields and the Robinsonpetshop image host; never scrape pages.
        image_url = first_value(row, ["image_url", "merchant_image_url", "aw_image_url", "image"])
        image_host = ""
        try:
            image_parts = urllib.parse.urlsplit(image_url)
            if image_parts.scheme == "https" and image_parts.hostname:
                image_host = image_parts.hostname.lower()
        except ValueError:
            image_host = ""
        approved_image_hosts = IMAGE_HOSTS
        feed_image = image_url if image_host in approved_image_hosts else ""
        old_image = clean(old.get("image"))
        product_image = feed_image or (old_image if old_image and old_image != PLACEHOLDER else PLACEHOLDER)
        extra = dict(old_extra)
        extra.update({
            "affiliate_network": "Awin",
            "feed_id": FEED_ID,
            "merchant_id": MERCHANT_ID,
            "merchant": MERCHANT_NAME,
            "awin_product_id": awid,
            "merchant_product_id": clean(row.get("merchant_product_id")) or old_extra.get("merchant_product_id"),
            "ean": first_value(row, ["ean", "EAN", "product_ean"]) or old_extra.get("ean"),
            "feed_last_updated": now,
            "feed_checked_date": now[:10],
            "feed_product_name_it": name_it,
            "source_category": clean(row.get("merchant_category")) or clean(row.get("category_name")),
            "brand_name": brand,
            "currency": "EUR",
            "price_source": f"Awin Data Feed {FEED_ID}",
            "live_status": clean(row.get("stock_status")) or old_extra.get("live_status"),
            "image_source": f"Awin {MERCHANT_NAME} approved product Data Feed image" if feed_image else "AKINI-created original SVG placeholder; no approved feed image URL found",
            "image_license_status": "awin_approved_datafeed_asset" if feed_image else "placeholder_only_original_akini_asset",
            "image_permission_basis": "Awin guidance permits use of advertiser product images supplied in the approved Data Feed" if feed_image else "Original AKINI-created SVG placeholder; no third-party product image used",
            "image_verified_at": now[:10] if feed_image else old_extra.get("image_verified_at"),
            "translation_status_en": old_extra.get("translation_status_en", "English translation pending"),
            "publication_hold": old_extra.get("publication_hold") or [
                "English translation pending",
                "Merchant image permission not established; AKINI placeholder used",
                "Keep hidden until publication checks completed",
            ],
        })
        if price is not None:
            extra["price_eur"] = price
            extra["price"] = f"€{price:.2f}"
        product = {
            "id": old.get("id") or f"{ID_PREFIX}-{awid}",
            "name": name,
            "name_it": name_it,
            "category": category,
            "image": product_image,
            "url": deep_link,
            "asin": old.get("asin"),
            "brand": brand,
            "subcategory": old.get("subcategory") or clean(row.get("category_name")) or "Dogs & Cats",
            "description": old.get("description") or "",
            "description_it": clean(row.get("description")) or old.get("description_it") or "",
            "active": False if not old else bool(old.get("active", False)),
            "extra": extra,
            "created_at": old.get("created_at") or now,
            "updated_at": now,
        }
        # Preserve a previous explicit manual publication decision for existing products.
        if old:
            product["active"] = bool(old.get("active", False))
        payload.append(product)

    if not payload:
        raise RuntimeError("No valid products found in Awin feed; database was not changed")
    # Keep batches small and upsert on the primary product ID. Existing rows are matched
    # by the Awin product ID in extra; all new rows start inactive.
    inserted = updated = 0
    for start in range(0, len(payload), BATCH_SIZE):
        batch = payload[start:start + BATCH_SIZE]
        for item in batch:
            if item["id"].startswith(ID_PREFIX + "-") and item["id"].removeprefix(ID_PREFIX + "-") not in existing:
                inserted += 1
            else:
                updated += 1
        if not dry_run:
            query = urllib.parse.urlencode({"on_conflict": "id"})
            url = f"{supabase_url}/rest/v1/products?{query}"
            body = json.dumps(batch, ensure_ascii=False).encode("utf-8")
            request(url, supabase_headers(supabase_key, "resolution=merge-duplicates,return=minimal"), body, "POST")
    print(json.dumps({
        "feed_id": FEED_ID,
        "dry_run": dry_run,
        "feed_rows": len(rows),
        "valid_unique_products": len(payload),
        "previously_existing_products": len(existing),
        "inserted": inserted,
        "updated": updated,
        "all_new_products_inactive": True,
        "new_or_existing_publication_state_preserved": True,
        "cross_catalog_conflicts_skipped": sum(conflict_counts.values()),
        "conflict_counts": conflict_counts,
        "conflict_samples": conflict_samples,
    }, ensure_ascii=False))
    
if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
