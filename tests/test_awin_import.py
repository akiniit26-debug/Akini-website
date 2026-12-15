import importlib.util
import pathlib
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / ".github" / "scripts" / "sync_awin_robinsonpetshop.py"
SPEC = importlib.util.spec_from_file_location("awin_sync", SCRIPT)
awin = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(awin)

HEADER = "product_name_it,description_it,price_eur,currency,merchant,merchant_id,awin_product_id,merchant_product_id,image_url,awin_affiliate_url,merchant_product_url,merchant_category"
GOOD = (
    'Camon Pettorina per Gatti Nera - L,Descrizione prodotto,13.90,EUR,Robinsonpetshop IT,15892,42029566328,432355_432360,'
    'https://media.robinsonpetshop.it/image.jpg,'
    'https://www.awin1.com/pclick.php?p=42029566328&a=3177624&m=15892,'
    'https://www.robinsonpetshop.it/prodotto/item/,Gatto'
)

class AwinFeedTests(unittest.TestCase):
    def test_valid_row_becomes_unpublished_draft_and_keeps_image_hidden(self):
        rows, skipped = awin.parse_feed(HEADER + "\n" + GOOD + "\n")
        self.assertEqual(skipped, 0)
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row["id"], "robinson-42029566328")
        self.assertFalse(row["active"])
        self.assertEqual(row["image"], awin.PLACEHOLDER)
        self.assertEqual(row["url"], "https://www.awin1.com/pclick.php?p=42029566328&a=3177624&m=15892")
        self.assertEqual(row["extra"]["price_eur"], 13.9)
        self.assertEqual(row["extra"]["image_license_status"], "awin_feed_image_terms_pending")
        self.assertIsNone(row["extra"]["rating_value"])

    def test_wrong_merchant_is_skipped(self):
        bad = GOOD.replace(",15892,42029566328,", ",99999,42029566328,")
        rows, skipped = awin.parse_feed(HEADER + "\n" + bad + "\n")
        self.assertEqual(rows, [])
        self.assertEqual(skipped, 1)

    def test_wrong_publisher_affiliate_is_skipped(self):
        bad = GOOD.replace("a=3177624", "a=123456")
        rows, skipped = awin.parse_feed(HEADER + "\n" + bad + "\n")
        self.assertEqual(rows, [])
        self.assertEqual(skipped, 1)

    def test_duplicate_awin_ids_fail_closed(self):
        with self.assertRaises(SystemExit):
            awin.parse_feed(HEADER + "\n" + GOOD + "\n" + GOOD + "\n")

if __name__ == "__main__":
    unittest.main()
