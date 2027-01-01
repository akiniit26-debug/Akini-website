# AKINI Affiliate Website

Bilingual (English/Italian) product-discovery preview for Pets, Home and Lifestyle.

## Current operating model

- Affiliate-only model: AKINI does not manufacture, stock, sell or ship products.
- No customer checkout, order collection or payment processing.
- Live affiliate links are displayed (currently Robinsonpetshop IT via Awin); AKINI may earn a commission on attributed purchases.
- Product data comes from Supabase/the retailer feed. Prices are shown only when recently checked; retailer quality/value indices are retailer-supplied, not AKINI tests.
- Cart shortlist and wishlist are saved locally in the visitor's browser.
- Optional HubSpot contact form is a separate third-party service.

## Publishing

Published with GitHub Pages from the `main` branch.

## Operating notes

1. Keep affiliate disclosures accurate and beside relevant links.
2. Refresh the retailer feed regularly so displayed prices stay current; stale prices are hidden automatically.
3. Curate product titles/descriptions in Supabase (EN + IT) and add Home/Lifestyle products before promoting those categories.
4. Review privacy, cookie/consent and Italian/EU tax/business obligations with qualified professionals.
5. Verify the live site on mobile and desktop after each release.

This repository does not establish that AKINI is a registered business or that any affiliate programme has approved it.

## Search Console

- Google Search Console HTML ownership verification tag is installed in the `<head>` of `index.html`.
- Complete ownership verification only after the latest GitHub Pages deployment is published, then submit `sitemap.xml`.
