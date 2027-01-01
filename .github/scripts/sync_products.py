import html
import json
import re
from pathlib import Path
from urllib.parse import urlparse

PRODUCTS = Path("products.json")
UI_TRANSLATIONS = Path("ui_translations.json")
try:
    UI = json.loads(UI_TRANSLATIONS.read_text(encoding="utf-8"))
except (FileNotFoundError, json.JSONDecodeError):
    UI = {}
PAGES = {
    "index.html": "en",
    "index-it.html": "it",
}

def esc(value):
    return html.escape(str(value or ""), quote=True)

def ui_text(lang, key, fallback):
    return UI.get(lang, {}).get(key, fallback)

def category_for(category, lang):
    # Keep canonical category identifiers in data-category for filter logic.
    return category

def render_card(p, lang, index):
    name = p.get("name") if lang == "en" else (p.get("name_" + lang) or p.get("name_it") or p.get("name", "") if lang == "it" else p.get("name_" + lang) or p.get("name", ""))
    description = p.get("description") if lang == "en" else (p.get("description_" + lang) or p.get("description_it") or p.get("description", "") if lang == "it" else p.get("description_" + lang) or p.get("description", ""))
    category = category_for(p.get("category", ""), lang)
    image = p.get("image", "")
    url = p.get("url", "")
    pid = p.get("id", "")
    image_url = urlparse(image)
    image_source = str(p.get("image_source") or "").strip()
    image_license_status = str(p.get("image_license_status") or "").strip()
    amazon_statuses = {
        "amazon_program_content_rights_not_yet_verified",
        "amazon_program_content_rights_verified_via_pa_api",
        "amazon_program_content_rights_verified_via_creators_api",
        "amazon_program_content_rights_verified_via_data_feed",
    }
    # Mirror validate_catalogue.py: Amazon rows need Amazon-hosted licensed
    # content or the AKINI placeholder; Awin/feed merchant rows may use the
    # advertiser image supplied in the approved data feed, with provenance.
    merchant = str(p.get("merchant") or "").strip()
    network = str(p.get("affiliate_network") or "").strip()
    url_host = urlparse(url).hostname
    is_amazon = merchant.lower().startswith("amazon") or network == "Amazon Associates" \
        or url_host in {"amazon.it", "www.amazon.it"}
    placeholder = (image_url.hostname == "akini.eu"
                   and image_url.path == "/product-image-placeholder.svg"
                   and image_license_status == "placeholder_only_original_akini_asset")
    if is_amazon:
        allowed_image = image_url.scheme == "https" and (
            (image_url.hostname == "m.media-amazon.com" and image_license_status in amazon_statuses)
            or placeholder
        )
    else:
        allowed_image = image_url.scheme == "https" and bool(image_url.hostname) and (
            image_license_status == "awin_approved_datafeed_asset" or placeholder
        )
    if not all((name, allowed_image, image_source, url.startswith("https://"), pid)):
        raise SystemExit("Product has missing/invalid fields or an unapproved image source/licence status: " + str(pid or name or "unknown"))
    searchable = (str(name) + " " + str(description)).lower()
    subcategory = p.get("subcategory", "")
    black_friday = "true" if p.get("black_friday") is True else "false"
    if merchant:
        shop = (f"Acquista su {merchant}" if lang == "it" else f"Shop at {merchant}")
    else:
        shop = ui_text(lang, "Shop on Amazon", "Shop on Amazon")
    loading = "eager" if index == 0 else "lazy"
    attrs = [
        f'data-category="{esc(category)}"',
        f'data-product-id="{esc(pid)}"',
        f'data-black-friday="{black_friday}"',
        f'data-name="{esc(searchable)}"',
    ]
    if subcategory:
        attrs.append(f'data-subcategory="{esc(subcategory)}"')
    return (
        f'<article class="product" {" ".join(attrs)}>'
        f'<div class="product-image" style="background:#f1f3f6 url(\'/product-image-placeholder.svg\') center/contain no-repeat"><img src="{esc(image)}" alt="{esc(name)}" loading="{loading}" decoding="async" onerror="this.onerror=null;this.style.display=\'none\'"></div>'
        f'<div class="product-info"><h3>{esc(name)}</h3>'
        f'<p style="font-size:12px;color:#64748b;margin:4px 0">{esc(description)}</p>'
        f'<div class="product-actions"><a class="visit" href="{esc(url)}" target="_blank" rel="sponsored nofollow noopener">{shop}</a></div>'
        f'</div></article>'
    )

def replace_grid(source, replacement):
    marker = '<div class="product-grid" id="productGrid">'
    start = source.find(marker)
    if start < 0:
        raise SystemExit("Could not find productGrid in homepage")
    open_start = start
    pos = start
    depth = 0
    token = re.compile(r'<div\b[^>]*>|</div\s*>', re.I)
    for match in token.finditer(source, pos):
        tag = match.group(0)
        if tag.lower().startswith("</div"):
            depth -= 1
            if depth == 0:
                return source[:open_start] + replacement + source[match.end():]
        else:
            depth += 1
    raise SystemExit("Could not find the closing productGrid div")

products = json.loads(PRODUCTS.read_text(encoding="utf-8"))
if not isinstance(products, list):
    raise SystemExit("products.json must be a JSON list")
for page, lang in PAGES.items():
    path = Path(page)
    source = path.read_text(encoding="utf-8")
    cards = "\n".join(render_card(p, lang, i) for i, p in enumerate(products) if p.get("active", True))
    active_count = sum(1 for product in products if product.get("active", True))
    count_label = f"{active_count} products" if lang == "en" else f"{active_count} prodotti"
    source, count_replacements = re.subn(
        r'(<span id="resultCount"[^>]*>).*?(</span>)',
        lambda match: match.group(1) + count_label + match.group(2),
        source,
        count=1,
        flags=re.S,
    )
    if count_replacements == 0:
        # The current homepage intentionally omits the old result-count control.
        # Product-card generation must not fail when this optional UI element is absent.
        print(f"No optional resultCount element in {page}; skipping count label.")
    elif count_replacements != 1:
        raise SystemExit(f"Found multiple resultCount elements in {page}; refusing an ambiguous update.")
    source = replace_grid(source, '<div class="product-grid" id="productGrid">\n' + cards + '\n</div>')
    # Provide localized labels to the homepage's interactive product buttons.
    source = re.sub(r'<script id="akini-ui-copy">.*?</script>\s*', '', source, flags=re.S)
    copy = json.dumps(UI.get(lang, {}), ensure_ascii=False, separators=(",", ":"))
    copy_script = f'<script id="akini-ui-copy">window.AKINI_PRODUCT_COPY = {copy};</script>\n'
    marker = '<script>\n// Keep the language switch working on both localized homepages.'
    if marker in source:
        source = source.replace(marker, copy_script + marker, 1)
    source = source.replace(
        "button.type = 'button'; button.className = 'add-cart'; button.textContent = '+ Add to Cart';",
        "button.type = 'button'; button.className = 'add-cart'; button.textContent = '+ ' + ((window.AKINI_PRODUCT_COPY && window.AKINI_PRODUCT_COPY.addCart) || 'Add to Cart');"
    )
    path.write_text(source, encoding="utf-8")
    print(f"Synced {len(products)} products to {page}")
