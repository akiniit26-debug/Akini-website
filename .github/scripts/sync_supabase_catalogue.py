#!/usr/bin/env python3
"""Pull the public AKINI catalogue from Supabase into the static Pages source."""
import json
import re
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "supabase-config.js"
OUTPUT = ROOT / "products.json"

def config_value(source, key):
    match = re.search(r'\b' + re.escape(key) + r'\s*:\s*["\']([^"\']+)["\']', source)
    if not match:
        raise SystemExit(f"Missing {key} in supabase-config.js")
    return match.group(1)

source = CONFIG.read_text(encoding="utf-8")
base_url = config_value(source, "url").rstrip("/")
api_key = config_value(source, "publishableKey")
query = urlencode({
    "select": "*",
    "active": "eq.true",
    "order": "category.asc,name.asc,id.asc",
})
rows = []
page_size = 100
for offset in range(0, 100000, page_size):
    request = Request(
        f"{base_url}/rest/v1/products?{query}",
        headers={
            "apikey": api_key,
            "Accept": "application/json",
            "Range-Unit": "items",
            "Range": f"{offset}-{offset + page_size - 1}",
        },
    )
    try:
        with urlopen(request, timeout=30) as response:
            batch = json.loads(response.read().decode("utf-8"))
    except Exception as exc:
        raise SystemExit(f"Could not read the public Supabase product catalogue at offset {offset}: {exc}")
    if not isinstance(batch, list):
        raise SystemExit(f"Supabase returned an invalid catalogue page at offset {offset}")
    if not batch:
        break
    existing_ids = {str(item.get("id")) for item in rows if isinstance(item, dict)}
    batch_ids = [str(item.get("id")) for item in batch if isinstance(item, dict)]
    if len(batch_ids) != len(set(batch_ids)) or any(item_id in existing_ids for item_id in batch_ids):
        raise SystemExit(f"Supabase pagination returned duplicate product IDs at offset {offset}; refusing to overwrite products.json")
    rows.extend(batch)
    if len(batch) < page_size:
        break
else:
    raise SystemExit("Supabase catalogue exceeded the safe pagination limit; refusing to overwrite products.json")

if not rows:
    raise SystemExit("Supabase returned an empty active catalogue; refusing to overwrite products.json")

try:
    previous_products = json.loads(OUTPUT.read_text(encoding="utf-8"))
except (FileNotFoundError, json.JSONDecodeError):
    previous_products = []
previous_by_id = {
    str(item.get("id")): item for item in previous_products
    if isinstance(item, dict) and item.get("id")
}

products = []
for row in rows:
    if not isinstance(row, dict):
        continue
    product = {key: value for key, value in row.items() if key != "extra"}
    extra = row.get("extra") or {}
    if isinstance(extra, dict):
        product.update(extra)
    previous = previous_by_id.get(str(product.get("id")), {})
    # Supabase stores the source catalogue; retain generated DeepL fields from
    # the previous static catalogue when their English source has not changed.
    for source_field in ("name", "description"):
        if previous.get(source_field) == product.get(source_field):
            # Preserve only Italian translations; AKINI no longer publishes other locales.
            key = source_field + "_it"
            value = previous.get(key)
            if value and not product.get(key):
                product[key] = value

    # Preserve previously verified retailer metadata if a partial Admin/API
    # update omits it from Supabase. Never replace a non-empty Supabase value.
    # This prevents scheduled catalogue syncs from silently erasing prices,
    # ratings and review counts that were already verified and published.
    preserved = []
    for key in ("price", "rating", "review_count", "seller",
                "commission_rate", "commission_category", "best_sellers_rank"):
        current = product.get(key)
        old_value = previous.get(key)
        if current in (None, "") and old_value not in (None, ""):
            product[key] = old_value
            preserved.append(key)
    if preserved:
        print(f"Preserved verified metadata for {product.get('id')}: {', '.join(preserved)}")

    products.append(product)

if not products:
    raise SystemExit("No valid product records were returned; refusing to overwrite products.json")

OUTPUT.write_text(json.dumps(products, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Pulled {len(products)} AKINI products from Supabase into products.json")

# Trigger note: publish verified Supabase catalogue updates to the English and Italian storefronts.
# Catalogue refresh: publish the three newly verified Amazon.it bestseller products.
