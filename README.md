# AKINI Affiliate Website

Bilingual (English/Italian) product-discovery preview for Pets, Home and Lifestyle.

## Current operating model

- Affiliate-only model: AKINI does not manufacture, stock, sell or ship products.
- No customer checkout, order collection or payment processing.
- Live affiliate links are displayed (currently Robinsonpetshop IT via Awin and Amazon.it via Amazon Associates, tracking ID in `affiliate-config.js`); AKINI may earn a commission on attributed purchases.
- Product data comes from Supabase/the retailer feed. Feed prices are shown with their checked date; Amazon prices are shown only from the Creators/PA API refreshed within 24 hours; retailer quality/value indices are retailer-supplied, not AKINI tests.
- Cart shortlist and wishlist are saved locally in the visitor's browser.
- Optional HubSpot contact form is a separate third-party service.

## Adding Amazon products

- Tracking ID lives only in `affiliate-config.js`; pages use `data-amazon-search="query"` or `data-amazon-asin="ASIN"` links and the script adds `tag=` plus `rel="sponsored nofollow noopener"`.
- Catalogue Amazon cards live in `amazon-products.js` (ASIN, category, EN/IT name and description only) and are merged into the catalogue by `product-language.js` with merchant `Amazon.it`, network `Amazon Associates`, a tagged `https://www.amazon.it/dp/<ASIN>` link and the AKINI illustrative visual. Verify each ASIN against its Amazon.it page before adding it. A Supabase row with the same ASIN takes precedence over the static entry.
- Every Amazon.it link on the site must carry `tag=` from `affiliate-config.js`: static hrefs include it, `data-amazon-search` / `data-amazon-asin` / `data-amazon-home` links get it from the script, and the script also tags any other Amazon.it anchor as a safety net.
- Never hand-enter Amazon prices, ratings, reviews or availability: leave price empty so cards say “Check current price at Amazon.it”, unless the value comes from the Creators/PA API refreshed within 24 hours.
- Note: the control page currently rejects Amazon URLs and the legacy `.github/scripts/add_product.py` requires hand-entered Amazon price/rating — do not use either for Amazon rows until those guards are fixed; insert the row directly in Supabase instead.

## Publishing

Published with GitHub Pages from the `main` branch.

## Operating notes

1. Keep affiliate disclosures accurate and beside relevant links.
2. Refresh the retailer feed regularly so displayed prices stay current.
3. Curate product titles/descriptions in Supabase (EN + IT) and add Home/Lifestyle products before promoting those categories.
4. Review privacy, cookie/consent and Italian/EU tax/business obligations with qualified professionals.
5. Verify the live site on mobile and desktop after each release.

This repository does not establish that AKINI is a registered business or that any affiliate programme has approved it.

## Search Console

- Google Search Console HTML ownership verification tag is installed in the `<head>` of `index.html`.
- Complete ownership verification only after the latest GitHub Pages deployment is published, then submit `sitemap.xml`.
