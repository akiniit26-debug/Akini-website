import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "sync_products", Path(__file__).parent.parent / ".github/scripts/sync_products.py")
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)

BASE = dict(id="robinson-1", name="Cat litter", name_it="Lettiera", category="Pets",
            description="", description_it="", subcategory="Cats")

def test_awin_feed_image_card_renders():
    p = {**BASE, "image": "https://media.robinsonpetshop.it/x.png",
         "url": "https://www.awin1.com/pclick.php?p=1",
         "merchant": "Robinsonpetshop IT", "affiliate_network": "Awin",
         "image_source": "Awin Robinsonpetshop IT approved product Data Feed image",
         "image_license_status": "awin_approved_datafeed_asset"}
    assert "media.robinsonpetshop.it/x.png" in mod.render_card(p, "en", 0)

def test_unapproved_feed_image_rejected():
    p = {**BASE, "image": "https://example.com/x.png",
         "url": "https://www.awin1.com/pclick.php?p=1",
         "merchant": "Robinsonpetshop IT", "affiliate_network": "Awin",
         "image_source": "scraped", "image_license_status": "unknown"}
    try:
        mod.render_card(p, "en", 0); assert False, "should reject"
    except SystemExit:
        pass

def test_amazon_unlicensed_image_rejected():
    p = {**BASE, "image": "https://media.robinsonpetshop.it/x.png",
         "url": "https://www.amazon.it/dp/B000000000?tag=akiniit26-21",
         "merchant": "Amazon.it", "affiliate_network": "Amazon Associates",
         "image_source": "Awin feed", "image_license_status": "awin_approved_datafeed_asset"}
    try:
        mod.render_card(p, "en", 0); assert False, "should reject"
    except SystemExit:
        pass
