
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

# Trigger note: this sync script is also used to publish verified Supabase
# catalogue updates to the English and Italian static storefronts.
