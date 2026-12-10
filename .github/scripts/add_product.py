import json
import re
import os
from pathlib import Path
from urllib.parse import urlparse
from datetime import datetime, timezone

def required(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise SystemExit(f"Missing required field: {name}")
    return value

def https_url(value, field):
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.netloc:
        raise SystemExit(f"{field} must be a valid HTTPS URL")
    return value

name = required("PRODUCT_NAME")
category = required("PRODUCT_CATEGORY")
if category not in {"Pets", "Home", "Lifestyle"}:
    raise SystemExit("Invalid category")
image_url = https_url(required("PRODUCT_IMAGE"), "Image URL")
image_source = required("PRODUCT_IMAGE_SOURCE")
image_license_status = required("PRODUCT_IMAGE_LICENSE_STATUS")
parsed_image = urlparse(image_url)
amazon_statuses = {
    "amazon_program_content_rights_not_yet_verified",
    "amazon_program_content_rights_verified_via_pa_api",
    "amazon_program_content_rights_verified_via_creators_api",
    "amazon_program_content_rights_verified_via_data_feed",
}
if parsed_image.hostname == "m.media-amazon.com":
    if image_license_status not in amazon_statuses or "Amazon.it" not in image_source:
        raise SystemExit("Amazon images require Amazon.it source notes and an explicit Amazon Program Content rights status")
    if "rights_verified" in image_license_status and not any(token in image_source.lower() for token in ("pa api", "creators api", "data feed")):
        raise SystemExit("Verified Amazon image rights require PA API, Creators API, or Data Feed provenance")
elif parsed_image.hostname == "akini.eu" and parsed_image.path == "/product-image-placeholder.svg":
    if image_license_status != "placeholder_only_original_akini_asset" or "placeholder" not in image_source.lower():
        raise SystemExit("AKINI placeholder requires its original-asset rights status and source note")
else:
    raise SystemExit("Product images from third-party retailer/manufacturer hosts are blocked until a documented licence is approved")
retailer_url = https_url(required("PRODUCT_URL"), "Retailer URL")
slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60]
if not slug:
    raise SystemExit("Could not create a product ID from the name")

price = os.environ.get("PRODUCT_PRICE", "").strip()
rating_text = os.environ.get("PRODUCT_RATING", "").strip()
review_count_text = os.environ.get("PRODUCT_REVIEW_COUNT", "").strip()
rating = None
review_count = None
if rating_text:
    try:
        rating = float(rating_text)
    except ValueError:
        raise SystemExit("Rating must be a number from 0 to 5")
    if not 0 <= rating <= 5:
        raise SystemExit("Rating must be between 0 and 5")
if review_count_text:
    try:
        review_count = int(review_count_text)
    except ValueError:
        raise SystemExit("Review count must be a whole number")
    if review_count < 0:
        raise SystemExit("Review count cannot be negative")

asin = os.environ.get("PRODUCT_ASIN", "").strip().upper()
if not asin:
    match = re.search(r"/(?:dp|gp/product)/([A-Z0-9]{10})", retailer_url, re.I)
    asin = match.group(1).upper() if match else ""
if asin and not re.fullmatch(r"[A-Z0-9]{10}", asin):
    raise SystemExit("ASIN must be exactly 10 letters/numbers")

# This workflow publishes products as active by default: require complete,
# exact Amazon.it metadata before writing a product to the public catalogue.
if not price:
    raise SystemExit("An active product requires a verified current price")
if rating is None:
    raise SystemExit("An active product requires a verified rating")
if review_count is None:
    raise SystemExit("An active product requires a verified review count")
if not asin:
    raise SystemExit("An active Amazon.it product requires its 10-character ASIN")
parsed_retailer = urlparse(retailer_url)
if parsed_retailer.hostname not in {"amazon.it", "www.amazon.it"}:
    raise SystemExit("Active AKINI products must link to Amazon.it")
linked_asin = re.search(r"/(?:dp|gp/product)/([A-Z0-9]{10})(?:/|$)", parsed_retailer.path, re.I)
if not linked_asin or linked_asin.group(1).upper() != asin:
    raise SystemExit("Amazon.it product URL must contain the same ASIN")
from urllib.parse import parse_qs
if parse_qs(parsed_retailer.query).get("tag", [None])[0] != "akiniit26-21":
    raise SystemExit("Amazon.it URL must include AKINI tracking tag akiniit26-21")
if not re.fullmatch(r"€\s*\d+(?:[.,]\d{1,2})?", price):
    raise SystemExit("Price must be a valid euro amount, e.g. €16.14")

path = Path("products.json")
try:
    products = json.loads(path.read_text(encoding="utf-8"))
except FileNotFoundError:
    products = []
if not isinstance(products, list):
    raise SystemExit("products.json must contain a JSON list")

existing_index = next((i for i, old in enumerate(products)
                       if isinstance(old, dict) and old.get("id") == slug), None)
existing = products[existing_index] if existing_index is not None else {}
product = {
    **existing,
    "id": slug,
    "name": name,
    "name_it": os.environ.get("PRODUCT_NAME_IT", "").strip() or existing.get("name_it", ""),
    "category": category,
    "image": image_url,
    "image_source": image_source,
    "image_license_status": image_license_status,
    "url": retailer_url,
    "description": os.environ.get("PRODUCT_DESCRIPTION", "").strip() or existing.get("description", ""),
    "description_it": os.environ.get("PRODUCT_DESCRIPTION_IT", "").strip() or existing.get("description_it", ""),
    "updated_at": datetime.now(timezone.utc).isoformat()
}
if asin:
    product["asin"] = asin
if price:
    product["price"] = price
elif existing.get("price"):
    product["price"] = existing["price"]
if rating is not None:
    product["rating"] = rating
elif existing.get("rating") is not None:
    product["rating"] = existing["rating"]
if review_count is not None:
    product["review_count"] = review_count
elif existing.get("review_count") is not None:
    product["review_count"] = existing["review_count"]
if existing_index is not None:
    products[existing_index] = product
else:
    products.append(product)
path.write_text(json.dumps(products, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Saved product: {name} ({category})")
