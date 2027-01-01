#!/usr/bin/env python3
"""Regression tests for the Awin importer (2027-01-01 deactivation bug)."""
import importlib.util
import json
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parents[1] / ".github" / "scripts" / "import_awin_robinsonpetshop.py"
spec = importlib.util.spec_from_file_location("import_awin", SCRIPT)
importer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(importer)


def row(awid, *, active=False, english=True, quality=True):
    return {
        "id": f"robinson-{awid}",
        "name": f"English name {awid}" if english else f"Nome italiano {awid}",
        "name_it": f"Nome italiano {awid}",
        "category": "Pets",
        "image": "https://media.robinsonpetshop.it/x.jpg",
        "url": "https://www.awin1.com/pclick.php?p=1",
        "asin": None,
        "brand": "Brand",
        "subcategory": "Dogs",
        "description": "English description",
        "description_it": "Descrizione",
        "active": active,
        "created_at": "2026-12-28T00:00:00+00:00",
        "extra": {
            "feed_id": importer.FEED_ID,
            "awin_product_id": str(awid),
            **({"robinson_quality_index_score": 5} if quality else {}),
        },
    }


class CatalogSelectTest(unittest.TestCase):
    def test_select_includes_every_field_payload_reads_from_old(self):
        selected = set(importer.CATALOG_SELECT.split(","))
        required = {
            "id", "name", "name_it", "category", "image", "url", "asin",
            "brand", "subcategory", "description", "description_it",
            "active", "extra", "created_at",
        }
        self.assertTrue(required <= selected, required - selected)

    def test_get_catalog_requests_full_select_and_keeps_active(self):
        captured = {}

        def fake_request(url, headers=None, data=None, method=None, timeout=90):
            captured["url"] = url
            return 200, json.dumps([row(1, active=True)]).encode(), {}

        with mock.patch.object(importer, "request", fake_request):
            feed_products, catalog = importer.get_catalog("https://example.supabase.co", "key")
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(captured["url"]).query)
        self.assertEqual(query["select"][0], importer.CATALOG_SELECT)
        self.assertTrue(feed_products["1"]["active"])
        self.assertEqual(catalog[0]["brand"], "Brand")
        self.assertEqual(catalog[0]["description"], "English description")


class RepairPlanTest(unittest.TestCase):
    def test_repair_reactivates_exactly_the_curated_84(self):
        existing = {str(i): row(i) for i in range(84)}
        # Rows inserted by the buggy run: Italian name only, no quality index.
        existing.update({str(1000 + i): row(1000 + i, english=False, quality=False)
                         for i in range(500)})
        repair_ids, diagnostics = importer.plan_repair(existing)
        self.assertEqual(len(repair_ids), 84)
        self.assertEqual(diagnostics["repair_count"], 84)

    def test_repair_not_needed_when_products_active(self):
        existing = {str(i): row(i, active=True) for i in range(84)}
        repair_ids, diagnostics = importer.plan_repair(existing)
        self.assertEqual(repair_ids, set())
        self.assertEqual(diagnostics["repair"], "not_needed")

    def test_repair_refuses_when_no_exact_candidate_set(self):
        existing = {str(i): row(i) for i in range(10)}
        with self.assertRaises(RuntimeError):
            importer.plan_repair(existing)


class ActiveLossGuardTest(unittest.TestCase):
    def test_guard_blocks_deactivating_previously_active(self):
        existing = {"1": row(1, active=True)}
        with self.assertRaises(RuntimeError):
            importer.assert_no_active_loss(existing, [{"id": "robinson-1", "active": False}])

    def test_guard_allows_preserved_active(self):
        existing = {"1": row(1, active=True)}
        importer.assert_no_active_loss(existing, [{"id": "robinson-1", "active": True}])


if __name__ == "__main__":
    unittest.main()
