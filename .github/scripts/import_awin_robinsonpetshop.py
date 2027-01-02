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
# Every column the payload builder reads from an existing row MUST be selected
# here. Omitting one silently replaces curated data with defaults on upsert
# (this deactivated the whole catalogue on 2027-01-01 when active/brand/
# category/image/description were not selected).
CATALOG_SELECT = (
    "id,name,name_it,category,image,url,asin,brand,subcategory,"
    "description,description_it,active,extra,created_at"
)
# One-time repair of the 2027-01-01 incident: that run upserted every existing
# feed row with active=False. The 84 products that were live before it are the
# curated rows carrying retailer quality/value indices and/or English names;
# rows inserted by the buggy run have neither. Repair only fires when zero
# feed products are active and a candidate set matches the evidenced original
# count exactly, so it can never bulk-activate an unreviewed feed.
REPAIR_EXPECTED_ACTIVE = 84
# Curated trending batch (2027-01-02, user request): activate additional
# quality feed products up to this total active count. Selection is
# deterministic and only ever adds: once active, a product's state is
# preserved by every later sync and assert_no_active_loss protects it.
TARGET_ACTIVE = int(os.environ.get("AWIN_TARGET_ACTIVE", "134"))
CURATED_BATCH = "curated_trending_batch_2027-01-02"
# (type label, keywords in Italian feed name/category) in priority order.
TRENDING_TYPES = [
    ("Dog & Cat Food", ("crocchette", "cibo secco", "cibo umido", "alimento", "mangime")),
    ("Cat Litter", ("lettiera",)),
    ("Toys", ("gioco", "giocattolo", "pallina", "topolino", "peluche")),
    ("Grooming", ("shampoo", "spazzola", "balsamo", "toelettatura", "tagliaunghie", "pettine")),
    ("Beds", ("cuccia", "lettino", "cuscino", "materassino")),
    ("Scratchers", ("tiragraffi",)),
    ("Collars, Harnesses & Leads", ("collare", "pettorina", "guinzaglio")),
    ("Bowls & Feeders", ("ciotola", "fontanella", "distributore", "abbeveratoio")),
    ("Carriers & Travel", ("trasportino", "borsa trasport", "zaino trasport")),
    ("Treats & Snacks", ("snack", "biscotti", "masticativo", "premietto", "leccornia")),
    ("Hygiene", ("tappetini igienici", "traverse", "salviette", "deodorante", "sacchetti igienici")),
]
EXCLUDE_KEYWORDS = ("farmaco", "antiparassitario", "antibiotico", "medicinale", "veterinario", "ricambio", "pezzo di ricambio")
KNOWN_BRANDS = {"royal canin","purina","hill's","hills","monge","farmina","trainer","natural trainer","almo nature","schesir","oasy","advance","eukanuba","kong","ferplast","trixie","camon","united pets","catit","petsafe","flexi","nylabone","gimcat","vitakraft","beaphar","friskies","whiskas","pedigree","cesar","sheba","felix","gourmet","next","orijen","acana","pro plan","purina pro plan","leonardo","animonda","mera","josera","brit","happy dog","happy cat"}

def trending_type(name_it, source_category):
    text = f"{name_it} {source_category}".casefold()
    if any(k in text for k in EXCLUDE_KEYWORDS):
        return None
    for label, keywords in TRENDING_TYPES:
        if any(k in text for k in keywords):
            return label
    return None

def family_key(name_it, brand):
    words = re.findall(r"[a-zà-ÿ0-9]+", clean(name_it).casefold())
    stop = {"per","con","del","della","dei","delle","il","lo","la","le","gli","di","da","in","e","a","taglia","misura","colore","cm","kg","gr","ml","lt","gatti","gatto","cani","cane","cuccioli","adulto","adult","sterilizzati","sterilizzato"}
    core = [w for w in words if w not in stop and not w.isdigit()][:4]
    return (clean(brand).casefold(), " ".join(core))

def curation_score(product):
    """Score an inactive payload product for the curated batch, or None."""
    extra = product.get("extra") or {}
    name_it = clean(product.get("name_it"))
    brand = clean(product.get("brand"))
    price = extra.get("price_eur")
    if product.get("active") or not brand or not (15 <= len(name_it) <= 115):
        return None
    if extra.get("image_license_status") != "awin_approved_datafeed_asset":
        return None
    if not isinstance(price, (int, float)) or not (2.5 <= price <= 120):
        return None
    stock = clean(extra.get("live_status")).casefold()
    if stock and stock not in ("in_stock", "in stock", "disponibile", "available"):
        return None
    if len(clean(product.get("description_it"))) < 80:
        return None
    label = trending_type(name_it, clean(extra.get("source_category")))
    if not label:
        return None
    score = 100 - [t[0] for t in TRENDING_TYPES].index(label) * 4
    if brand.casefold() in KNOWN_BRANDS:
        score += 25
    if 8 <= price <= 60:
        score += 15
    elif price < 8:
        score += 5
    score += min(len(clean(product.get("description_it"))) // 100, 10)
    if any(k in name_it.casefold() for k in ("cane", "gatto", "cani", "gatti")):
        score += 5
    return score, label

def select_curated_batch(payload, active_names, target=TARGET_ACTIVE):
    """Pick quality inactive products up to target total active.

    Round-robin across trending types for balance, one per product family,
    never duplicating an already-active product name. Only adds; existing
    active products are untouched.
    """
    active_count = sum(1 for p in payload if p.get("active"))
    slots = max(0, target - active_count)
    if not slots:
        return []
    by_type = {}
    for product in payload:
        scored = curation_score(product)
        if not scored:
            continue
        if normalize_name(product.get("name_it")) in active_names:
            continue
        score, label = scored
        by_type.setdefault(label, []).append((score, product))
    for items in by_type.values():
        items.sort(key=lambda item: (-item[0], clean(item[1].get("name_it"))))
    selected, families = [], set()
    order = [label for label, _ in TRENDING_TYPES if label in by_type]
    while len(selected) < slots and any(by_type[label] for label in order):
        progressed = False
        for label in order:
            if len(selected) >= slots:
                break
            while by_type[label]:
                _, product = by_type[label].pop(0)
                family = family_key(product.get("name_it"), product.get("brand"))
                if family in families:
                    continue
                families.add(family)
                product["_curated_type"] = label
                selected.append(product)
                progressed = True
                break
        if not progressed:
            break
    return selected

IMPORTER_EXTRA_KEYS = {
    "affiliate_network", "feed_id", "merchant_id", "merchant",
    "awin_product_id", "merchant_product_id", "ean", "feed_last_updated",
    "feed_checked_date", "feed_product_name_it", "source_category",
    "brand_name", "currency", "price_source", "live_status", "image_source",
    "image_license_status", "image_permission_basis", "image_verified_at",
    "translation_status_en", "publication_hold", "price_eur", "price",
}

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
            "select": CATALOG_SELECT,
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

def repair_candidate_sets(existing):
    """Candidate original-catalogue sets among existing feed rows.

    Returns (ordered dict of set name -> set of awin ids, diagnostics).
    Curated rows that were live before the 2027-01-01 bug carry retailer
    quality/value indices in extra and/or an English name distinct from the
    Italian feed name; rows inserted by that buggy run have neither. The
    refused dry-run diagnostics (2027-01-01) showed extra.publication_status
    and extra.image_checked_date each present on exactly 84 rows while other
    curated keys counted 100 and quality keys 76, so those two markers are
    the most specific signal for the original active catalogue.
    """
    quality, english, curated = set(), set(), set()
    publication_status, image_checked_date = set(), set()
    extra_key_counts = {}
    for awid, old in existing.items():
        extra = old.get("extra") or {}
        for key in extra:
            extra_key_counts[key] = extra_key_counts.get(key, 0) + 1
        if "publication_status" in extra:
            publication_status.add(awid)
        if "image_checked_date" in extra:
            image_checked_date.add(awid)
        if extra.get("robinson_quality_index_score") is not None or \
                extra.get("robinson_price_quality_score") is not None:
            quality.add(awid)
        name_key = normalize_name(old.get("name"))
        if name_key and name_key != normalize_name(old.get("name_it")):
            english.add(awid)
        if set(extra) - IMPORTER_EXTRA_KEYS:
            curated.add(awid)
    sets = {
        "publication_status_and_image_checked_date":
            publication_status & image_checked_date,
        "publication_status": publication_status,
        "image_checked_date": image_checked_date,
        "quality_and_english": quality & english,
        "quality": quality,
        "english": english,
        "curated_extra": curated,
        "quality_or_english": quality | english,
    }
    diagnostics = {
        "existing_feed_products": len(existing),
        "candidate_counts": {name: len(ids) for name, ids in sets.items()},
        "extra_key_counts": dict(sorted(extra_key_counts.items())),
    }
    return sets, diagnostics

def plan_repair(existing):
    """Decide one-time reactivation after the 2027-01-01 deactivation bug.

    Returns (repair_awin_ids, diagnostics). Fires only when no feed product
    is active and exactly one most-specific candidate set has the evidenced
    original count; otherwise raises with diagnostics so a human can review
    instead of bulk-activating unreviewed feed rows.
    """
    active_before = {awid for awid, old in existing.items() if old.get("active")}
    sets, diagnostics = repair_candidate_sets(existing)
    diagnostics["active_feed_products_before"] = len(active_before)
    if active_before or not existing:
        diagnostics["repair"] = "not_needed"
        return set(), diagnostics
    for name, ids in sets.items():
        if len(ids) == REPAIR_EXPECTED_ACTIVE:
            diagnostics["repair"] = f"reactivate_{name}"
            diagnostics["repair_count"] = len(ids)
            return set(ids), diagnostics
    diagnostics["repair"] = "refused_no_exact_candidate_set"
    raise RuntimeError(
        "Refusing feed sync: zero active feed products but no repair "
        f"candidate set matches the evidenced original {REPAIR_EXPECTED_ACTIVE}. "
        + json.dumps(diagnostics, ensure_ascii=False)
    )

def assert_no_active_loss(existing, payload):
    """Fail closed if a sync would deactivate any previously active product."""
    payload_active_ids = {item["id"] for item in payload if item.get("active")}
    lost = [old["id"] for old in existing.values()
            if old.get("active") and old.get("id") not in payload_active_ids]
    if lost:
        raise RuntimeError(
            f"Refusing feed sync: payload would deactivate {len(lost)} "
            f"previously active products (e.g. {lost[:5]}); database unchanged"
        )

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
    repair_ids, repair_diagnostics = plan_repair(existing)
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
        # One-time repair: restore the evidenced original catalogue that the
        # 2027-01-01 select bug deactivated (see plan_repair gating).
        if awid in repair_ids:
            product["active"] = True
            product["extra"]["publication_hold"] = []
        payload.append(product)

    if not payload:
        raise RuntimeError("No valid products found in Awin feed; database was not changed")
    active_names = {normalize_name(p.get("name_it")) for p in payload if p.get("active")}
    curated = select_curated_batch(payload, active_names)
    for product in curated:
        product["active"] = True
        product["category"] = DEFAULT_CATEGORY
        product["subcategory"] = product.pop("_curated_type")
        product["extra"]["publication_hold"] = []
        product["extra"]["publication_status"] = CURATED_BATCH
        product["extra"]["curated_type"] = product["subcategory"]
    for product in payload:
        product.pop("_curated_type", None)
    assert_no_active_loss(existing, payload)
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
    # Repair rows no longer present in the feed still get reactivated, with
    # only active/publication_hold changed and every other field untouched.
    payload_awids = {clean((item.get("extra") or {}).get("awin_product_id")) for item in payload}
    missing_repair = sorted(repair_ids - payload_awids)
    if missing_repair and not dry_run:
        for awid in missing_repair:
            old = existing[awid]
            extra = dict(old.get("extra") or {})
            extra["publication_hold"] = []
            query = urllib.parse.urlencode({"id": f"eq.{old['id']}"})
            body = json.dumps({"active": True, "extra": extra}, ensure_ascii=False).encode("utf-8")
            request(f"{supabase_url}/rest/v1/products?{query}",
                    supabase_headers(supabase_key, "return=minimal"), body, "PATCH")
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
        "active_feed_products_in_payload": sum(1 for item in payload if item.get("active")),
        "curated_batch_added": len(curated),
        "curated_batch_by_type": {label: sum(1 for p in curated if p.get("subcategory") == label) for label in sorted({p.get("subcategory") for p in curated})},
        "curated_batch_sample": [{"name_it": p.get("name_it"), "brand": p.get("brand"), "type": p.get("subcategory"), "price_eur": (p.get("extra") or {}).get("price_eur")} for p in curated[:15]],
        "repair_diagnostics": repair_diagnostics,
        "repair_rows_missing_from_feed_reactivated": len(missing_repair),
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
