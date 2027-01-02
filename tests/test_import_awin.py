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


def row(awid, *, active=False, english=True, quality=True, extra_keys=()):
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
            **{key: "curated" for key in extra_keys},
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

    def test_repair_matches_refused_dry_run_diagnostic_shape(self):
        # Shape from the refused 2027-01-01 dry run: 6946 feed rows,
        # candidate counts quality_and_english 72, quality 76, english 96,
        # curated_extra 100, and publication_status / image_checked_date
        # each present on exactly the original 84.
        existing = {}
        # Original 84: both markers; 76 carry quality, 72 of those English.
        for i in range(84):
            existing[str(i)] = row(
                i, english=i < 72, quality=i < 76,
                extra_keys=("publication_status", "image_checked_date"))
        # 16 further curated rows (curated_extra reaches 100), all English,
        # no quality, no publication markers: must stay inactive.
        for i in range(16):
            existing[str(100 + i)] = row(
                100 + i, english=True, quality=False,
                extra_keys=("manual_note",))
        # 8 more English rows bring the english candidate count to 96.
        for i in range(8):
            existing[str(200 + i)] = row(200 + i, english=True, quality=False)
        # Remaining rows inserted by the buggy run: no markers at all.
        for i in range(6946 - len(existing)):
            existing[str(1000 + i)] = row(
                1000 + i, english=False, quality=False)
        self.assertEqual(len(existing), 6946)
        repair_ids, diagnostics = importer.plan_repair(existing)
        self.assertEqual(repair_ids, {str(i) for i in range(84)})
        self.assertEqual(diagnostics["repair_count"], 84)
        self.assertEqual(
            diagnostics["repair"],
            "reactivate_publication_status_and_image_checked_date")
        counts = diagnostics["candidate_counts"]
        self.assertEqual(counts["quality_and_english"], 72)
        self.assertEqual(counts["quality"], 76)
        self.assertEqual(counts["english"], 96)
        self.assertEqual(counts["curated_extra"], 100)
        self.assertEqual(counts["publication_status"], 84)
        self.assertEqual(counts["image_checked_date"], 84)
        self.assertEqual(
            diagnostics["extra_key_counts"]["publication_status"], 84)
        self.assertEqual(
            diagnostics["extra_key_counts"]["image_checked_date"], 84)

    def test_repair_falls_back_to_single_marker_set(self):
        # Only publication_status present on exactly 84 rows.
        existing = {str(i): row(i, english=False, quality=False,
                                 extra_keys=("publication_status",))
                    for i in range(84)}
        existing.update({str(1000 + i): row(1000 + i, english=False,
                                            quality=False)
                         for i in range(500)})
        repair_ids, diagnostics = importer.plan_repair(existing)
        self.assertEqual(repair_ids, {str(i) for i in range(84)})
        self.assertEqual(diagnostics["repair"],
                         "reactivate_publication_status")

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


def feed_product(awid, name_it, *, brand="Monge", price=20.0, active=False, stock="in_stock"):
    return {"id": f"robinson-{awid}", "name": name_it, "name_it": name_it,
            "brand": brand, "category": "Pets", "subcategory": "Cane",
            "description_it": "Descrizione dettagliata del prodotto per cani e gatti. " * 3,
            "active": active,
            "extra": {"image_license_status": "awin_approved_datafeed_asset",
                      "price_eur": price, "live_status": stock,
                      "source_category": "Cane"}}

class CuratedBatchTest(unittest.TestCase):
    def test_selects_quality_balanced_batch_up_to_target(self):
        payload = [feed_product(i, f"Prodotto attivo numero {i} per cani", active=True) for i in range(84)]
        payload += [feed_product(100+i, f"Monge Crocchette ricetta{i} gusto{i} linea{i} per cani") for i in range(20)]
        payload += [feed_product(200+i, f"Ferplast Gioco pallina{i} forma{i} colore{i} per gatti", brand="Ferplast") for i in range(20)]
        payload += [feed_product(300+i, f"Camon Lettiera agglomerante{i} profumo{i} grana{i} per gatti", brand="Camon") for i in range(20)]
        payload += [feed_product(400, "Prodotto senza stock per cani crocchette", stock="out_of_stock")]
        selected = importer.select_curated_batch(payload, set(), target=134)
        self.assertEqual(len(selected), 50)
        types = {p["_curated_type"] for p in selected}
        self.assertTrue({"Dog & Cat Food", "Toys", "Cat Litter"} <= types)
        self.assertNotIn("robinson-400", {p["id"] for p in selected})

    def test_no_selection_when_target_reached(self):
        payload = [feed_product(i, f"Prodotto attivo numero {i} per cani", active=True) for i in range(134)]
        self.assertEqual(importer.select_curated_batch(payload, set(), target=134), [])

    def test_rejects_missing_image_price_and_medical(self):
        bad_image = feed_product(1, "Monge Crocchette per cani adulti")
        bad_image["extra"]["image_license_status"] = "placeholder_only_original_akini_asset"
        bad_price = feed_product(2, "Monge Crocchette per cani adulti", price=500)
        medical = feed_product(3, "Antiparassitario per cani di taglia media")
        for product in (bad_image, bad_price, medical):
            self.assertIsNone(importer.curation_score(product))

if __name__ == "__main__":
    unittest.main()
