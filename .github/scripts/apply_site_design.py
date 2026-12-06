#!/usr/bin/env python3
"""Apply AKINI's consistent Amazon-inspired affiliate storefront presentation.
Idempotent: safe to run after every catalogue regeneration.
"""
from pathlib import Path
import re

ROOT = Path(".")
CSS_LINK = '<link rel="stylesheet" href="/akini-storefront.css?v=1">'

def update_homepage(path: Path, source: str) -> str:
    italian = path.name == "index-it.html"
    message = ("Sito indipendente di scoperta prodotti · Acquisto sul sito del rivenditore · Si applicano le condizioni del rivenditore"
               if italian else
               "Independent product discovery · Checkout on retailer sites · Retailer terms apply")
    lang_label = "Scegli la lingua del sito web" if italian else "Choose website language"
    topbar = (
        '<div class="topbar topbar-language-only">'
        f'<span class="topbar-message">{message}</span>'
        f'<div>🇮🇹 {"Italia" if italian else "Italy"}　'
        f'<select id="lang" aria-label="{lang_label}">'
        '<option value="en">English</option><option value="it">Italiano</option>'
        '</select></div></div>'
    )
    source, n = re.subn(
        r'<div class="topbar topbar-language-only">[\s\S]*?</div></div>',
        topbar, source, count=1
    )
    if n != 1:
        raise SystemExit(f"{path}: could not safely locate the language strip")
    wishlist_label = "Lista dei desideri" if italian else "Wishlist"
    actions = (
        '<div class="header-actions">'
        f'<button type="button" onclick="showWishlist()"><b>♡</b>{wishlist_label}</button>'
        '</div>'
    )
    source, n = re.subn(r'<div class="header-actions">[\s\S]*?</div></header>',
                       actions + '</header>', source, count=1)
    if n != 1:
        raise SystemExit(f"{path}: could not safely locate header actions")
    sort_label = "Ordina per" if italian else "Sort by"
    results_label = "prodotti" if italian else "products"
    toolbar = (
        '<div class="catalog-toolbar">'
        f'<span id="resultCount" aria-live="polite">— {results_label}</span>'
        f'<label>{sort_label} <select id="sortProducts" aria-label="{sort_label}">'
        f'<option value="featured">{"In evidenza" if italian else "Featured"}</option>'
        f'<option value="price-low">{"Prezzo: dal più basso" if italian else "Price: low to high"}</option>'
        f'<option value="price-high">{"Prezzo: dal più alto" if italian else "Price: high to low"}</option>'
        f'<option value="rating">{"Valutazione più alta" if italian else "Top rated"}</option>'
        '</select></label></div>'
    )
    if 'id="sortProducts"' not in source:
        source, n = re.subn(
            r'(<h2 class="section-title">[\s\S]*?</h2>)',
            lambda m: m.group(1) + toolbar, source, count=1
        )
        if n != 1:
            raise SystemExit(f"{path}: could not add catalogue sorting controls")
    source = re.sub(r'<dialog id="cartDialog"[\s\S]*?</dialog>\s*', '', source, count=1)
    # Remove obsolete cart state and handlers: AKINI sends shoppers to retailers and has no checkout/cart.
    source = source.replace(".cta,.discount,.add-cart,.search button", ".cta,.discount,.search button")
    source = source.replace(".add-cart,.search button,.discount", ".search button,.discount")
    source = re.sub(r"""<span id="cartCount"[^>]*>[\s\S]*?</span>""", "", source, count=1)
    source = re.sub(r"""const cartDialog = document\.getElementById\('cartDialog'\);\s*""", "", source, count=1)
    source = re.sub(r"""const cartItems = document\.getElementById\('cartItems'\);\s*const cartTotal = document\.getElementById\('cartTotal'\);\s*""", "", source, count=1)
    source = re.sub(r"""let cart = readStore\('akiniCart', \[\]\)\.filter\(item =>[\s\S]*?\n\)\.map\(item => \(\{\.\.\.item, id: item\.id \|\| legacyProductIds\[item\.name\] \|\| item\.name\}\)\);\s*""", "", source, count=1)
    source = re.sub(r"""function updateCartCount\(\) \{[\s\S]*?\n\}\s*""", "", source, count=1)
    source = re.sub(r"""function openCart\(\) \{[\s\S]*?\n\}\nfunction changeQty\(index, amount\) \{[\s\S]*?\n\}\nfunction closeCart\(\) \{[^\n]*\}\n""", "", source, count=1)
    source = source.replace("updateCartCount();\n", "")
    source = source.replace("try { localStorage.removeItem('akiniCart'); } catch (_) {}", "")
    source = source.replace("function readStore(key, fallback) {", "try { localStorage.removeItem('akiniCart'); } catch (_) {}\nfunction readStore(key, fallback) {")
    source = re.sub(
        r'\s*const button = document\.createElement\(\x27button\x27\);\s*'
        r'button\.type = \x27button\x27; button\.className = \x27add-cart\x27;[\s\S]*?'
        r'card\.querySelector\(\x27\.product-actions\x27\)\.prepend\(button\);',
        '', source, count=1
    )
    count_code = (
        "  const resultCount = document.getElementById('resultCount');\n"
        "  if (resultCount) resultCount.textContent = count + ' " + results_label + "';"
    )
    if "const resultCount = document.getElementById('resultCount')" not in source:
        source = source.replace(
            "  empty.style.display = count ? 'none' : 'block';",
            "  empty.style.display = count ? 'none' : 'block';\n" + count_code,
            1
        )
    sort_code = """
const sortProducts = document.getElementById('sortProducts');
if (sortProducts) sortProducts.addEventListener('change', () => {
  const mode = sortProducts.value;
  const ordered = [...cards];
  const priceOf = card => {
    const raw = card.querySelector('.product-price')?.textContent || '';
    const n = Number(raw.replace(/[^0-9,.-]/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
  };
  const ratingOf = card => {
    const raw = card.querySelector('.rating-line')?.textContent || '';
    const n = Number((raw.match(/[0-5](?:[.,][0-9])?/) || ['0'])[0].replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  };
  if (mode === 'price-low') ordered.sort((a,b) => priceOf(a)-priceOf(b));
  if (mode === 'price-high') ordered.sort((a,b) => priceOf(b)-priceOf(a));
  if (mode === 'rating') ordered.sort((a,b) => ratingOf(b)-ratingOf(a));
  ordered.forEach(card => document.getElementById('productGrid').append(card));
});
"""
    if "const sortProducts = document.getElementById('sortProducts')" not in source:
        source = source.replace(
            "searchInput.addEventListener('input', updateProducts);",
            "searchInput.addEventListener('input', updateProducts);\n" + sort_code,
            1
        )
    # Add a clear, accurate affiliate notice to the product catalogue homepages.
    # The Amazon Associates account is not yet confirmed as approved, so use conditional wording.
    if 'class="affiliate-notice"' not in source:
        notice = ("<p class=\"affiliate-notice\">Se Amazon approva l’account e attribuisce un acquisto idoneo, AKINI può ricevere una commissione senza costi aggiuntivi per l’acquirente.</p>" if italian else "<p class=\"affiliate-notice\">If Amazon approves the account and attributes a qualifying purchase, AKINI may earn a commission at no additional cost to the buyer.</p>")
        footer_end = source.find("</footer>")
        footer_start = source.rfind("<footer", 0, footer_end)
        if footer_start < 0 or footer_end < 0:
            raise SystemExit(f"{path}: could not safely locate homepage footer")
        source = source[:footer_end] + notice + source[footer_end:]
    return source

for path in sorted(ROOT.glob("*.html")):

    source = path.read_text(encoding="utf-8")
    # Remove the retired luxury palette so it cannot override the current white/navy/orange system.
    source = re.sub(r'<style\b(?=[^>]*id="akini-luxury-palette")[^>]*>[\s\S]*?</style>\s*', "", source, flags=re.IGNORECASE)
    if path.name in ("index.html", "index-it.html"):
        source = update_homepage(path, source)
    if CSS_LINK not in source:
        if "</head>" not in source:
            raise SystemExit(f"{path}: missing closing head tag")
        source = source.replace("</head>", CSS_LINK + "\n</head>", 1)
    # Keep every Italian page's footer navigation inside the Italian page set.
    if path.name.endswith("-it.html"):
        footer_match = re.search(r"<footer\b[\s\S]*?</footer>", source, flags=re.IGNORECASE)
        if footer_match:
            footer = footer_match.group(0)
            localized_links = {
                "about.html": "about-it.html",
                "contact.html": "contact-it.html",
                "affiliate-disclosure.html": "affiliate-disclosure-it.html",
                "guides.html": "guides-it.html",
                "editorial-policy.html": "editorial-policy-it.html",
                "privacy-policy.html": "privacy-policy-it.html",
                "cookie-policy.html": "cookie-policy-it.html",
                "terms.html": "terms-it.html",
            }
            for english_page, italian_page in localized_links.items():
                footer = footer.replace(f'href="{english_page}"', f'href="{italian_page}"')
            source = source[:footer_match.start()] + footer + source[footer_match.end():]
    path.write_text(source, encoding="utf-8")
    print(f"Styled {path.name}")
