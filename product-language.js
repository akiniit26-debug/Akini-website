/* AKINI multilingual live product catalogue. Uses public Supabase data only. */
(() => {
  'use strict';
  const config = window.AKINI_SUPABASE;
  const grid = document.getElementById('productGrid');
  if (!grid || !config?.url || !config?.publishableKey) return;
  const lang = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
  // Only English and Italian are supported on AKINI.
  const copy = {
    it:{pets:'Animali',home:'Casa',life:'Lifestyle',visit:'Acquista sul sito del rivenditore',visitRetailer:'Acquista sul sito del rivenditore',price:'Controlla il prezzo attuale presso il rivenditore'},
  };
  const t = copy[lang] || {pets:'Pets',home:'Home',life:'Lifestyle',visit:'Shop at retailer',visitRetailer:'Shop at retailer',price:'Check current price at retailer'};
  const merchantOf = product => String(product.merchant || product.retailer || product.retailer_name || '').trim();
  const priceText = product => {
    const merchant = merchantOf(product);
    if (!merchant) return t.price;
    return lang === 'it' ? 'Controlla il prezzo attuale su ' + merchant : 'Check current price at ' + merchant;
  };
  const visitText = product => {
    const merchant = merchantOf(product);
    if (!merchant) return t.visitRetailer;
    return lang === 'it' ? 'Acquista su ' + merchant : 'Shop at ' + merchant;
  };
  const affiliateLabel = lang === 'it' ? 'Link affiliato · Link a pagamento' : 'Affiliate link · Paid link';
  const reviewText = product => {
    const raw = String(product.review_count ?? '').trim();
    const count = Number(raw);
    if (!raw || !Number.isSafeInteger(count) || count <= 0) return '';
    const formatted = count.toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB');
    return lang === 'it' ? formatted + ' recensioni clienti' : formatted + ' customer reviews';
  };
  // Scores are retailer-supplied indices (source: the retailer's product
  // page), not AKINI testing and not customer ratings. When the feed repeats
  // the same value for quality and value, show it once instead of twice.
  const ratingText = product => {
    const quality = Number(product.robinson_quality_index_score);
    const value = Number(product.robinson_price_quality_score);
    const valid = n => Number.isFinite(n) && n >= 1 && n <= 5;
    const merchant = merchantOf(product);
    if (valid(quality) && valid(value) && quality === value) {
      return lang === 'it'
        ? 'Indice qualità/prezzo ' + (merchant || 'del rivenditore') + ': ★ ' + quality + '/5'
        : (merchant || 'Retailer') + ' quality/value index: ★ ' + quality + '/5';
    }
    const parts = [];
    if (valid(quality)) parts.push((lang === 'it' ? 'Indice qualità del rivenditore' : 'Retailer quality index') + ': ★ ' + quality + '/5');
    if (valid(value)) parts.push((lang === 'it' ? 'Indice qualità/prezzo del rivenditore' : 'Retailer value index') + ': ★ ' + value + '/5');
    return parts.join(' · ');
  };
  // Safe display normalization for feed titles: collapse whitespace and
  // remove duplicated comma-separated keyword phrases. No claims are changed.
  const cleanTitle = value => {
    const parts = String(value || '').replace(/\s+/g, ' ').trim().split(',').map(part => part.trim()).filter(Boolean);
    const seen = new Set(); const kept = [];
    for (const part of parts) {
      const key = part.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key); kept.push(part);
    }
    return kept.join(', ');
  };
const format = new Intl.NumberFormat(document.documentElement.lang || 'en');
  // Original AKINI illustrations are used when no licensed product photo is available.
  // They are illustrative category visuals, never presented as exact product photos.
  const illustrationFor = product => {
    const name = String(product.name || '').toLowerCase();
    const category = String(product.category || '').toLowerCase();
    let glyph = '◇', bg = '#f2efe7', accent = '#d99a43';
    if (/cat|dog|pet|rabbit|hamster|litter|leash|harness|bowl|toy|snack|food|fountain|carrier/.test(name) || category === 'pets') {
      bg = '#edf3ed'; accent = '#668b70';
      if (/cat|litter|feliway|fountain/.test(name)) glyph = '🐈';
      else if (/dog|leash|harness|puppy|canine/.test(name)) glyph = '🐕';
      else if (/food|snack|treat|kibble/.test(name)) glyph = '🦴';
      else if (/toy|plush|puzzle/.test(name)) glyph = '🧸';
      else glyph = '🐾';
    } else if (/coffee|moka|bialetti|kettle|toaster|blender|cook|kitchen|bottle|tumbler|water/.test(name)) {
      bg = '#f5eee5'; accent = '#bd8050';
      if (/coffee|moka|bialetti/.test(name)) glyph = '☕';
      else if (/bottle|tumbler/.test(name)) glyph = '🥤';
      else if (/water|filter|brita/.test(name)) glyph = '💧';
      else glyph = '🍽️';
    } else if (/clean|vacuum|bissell|storage|hanger|organis|organis|bag|filter|humidifier|dehumidifier/.test(name)) {
      bg = '#edf1f5'; accent = '#6f8da8';
      if (/vacuum|bissell/.test(name)) glyph = '🧹';
      else if (/hanger|wardrobe|clothes/.test(name)) glyph = '👔';
      else if (/bag|storage|suitcase/.test(name)) glyph = '🧳';
      else if (/filter|humidifier/.test(name)) glyph = '💧';
      else glyph = '🏠';
    } else if (/shirt|sweater|hoodie|cap|hat|jeans|jacket|sunglasses|sneaker|shoe|fashion|wallet/.test(name) || category === 'lifestyle') {
      bg = '#f1edf4'; accent = '#8b739e';
      if (/cap|hat/.test(name)) glyph = '🧢';
      else if (/shoe|sneaker/.test(name)) glyph = '👟';
      else if (/sunglass/.test(name)) glyph = '🕶️';
      else if (/wallet|bag|backpack|suitcase/.test(name)) glyph = '🎒';
      else glyph = '👕';
    } else {
      bg = '#f2efe7'; accent = '#c28b45';
      if (/electronic|smart|xiaomi|anker|philips|band|battery/.test(name)) glyph = '🔌';
      else glyph = '✦';
    }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420"><rect width="640" height="420" rx="28" fill="' + bg + '"/><circle cx="320" cy="176" r="112" fill="#ffffff" opacity=".72"/><circle cx="320" cy="176" r="92" fill="' + accent + '" opacity=".12"/><text x="320" y="218" text-anchor="middle" font-size="118" font-family="Arial,sans-serif">' + glyph + '</text><path d="M92 310h456" stroke="' + accent + '" stroke-width="3" opacity=".45"/><text x="320" y="352" text-anchor="middle" font-size="22" letter-spacing="5" fill="#344054" font-family="Arial,sans-serif">AKINI</text><text x="320" y="382" text-anchor="middle" font-size="13" letter-spacing="2" fill="#667085" font-family="Arial,sans-serif">ILLUSTRATIVE VISUAL</text></svg>';
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  };
  const useProductVisual = (image, product) =>
    image && !/product-image-placeholder\.svg/i.test(String(image))
      ? String(image) : illustrationFor(product);

  // After the catalogue loads: hide navigation categories that currently
  // have no products (they reappear automatically when products are added),
  // disable price sorting unless at least one verified current price is
  // displayed, and explain a single-category catalogue honestly.
  const syncCatalogueChrome = products => {
    const counts = {};
    products.forEach(product => { counts[product.category] = (counts[product.category] || 0) + 1; });
    document.querySelectorAll('#siteNav a[data-category]').forEach(link => {
      const empty = !counts[link.dataset.category];
      link.hidden = empty;
      if (empty) link.setAttribute('aria-hidden', 'true'); else link.removeAttribute('aria-hidden');
    });
    const sort = document.getElementById('sortProducts');
    if (sort) {
      const verifiedPrices = [...grid.querySelectorAll('.product')].filter(card => card.dataset.verifiedPrice).length;
      sort.querySelectorAll('option[value="price-low"], option[value="price-high"]').forEach(option => {
        option.disabled = verifiedPrices === 0;
      });
      if (verifiedPrices === 0 && (sort.value === 'price-low' || sort.value === 'price-high')) sort.value = 'featured';
      const note = document.getElementById('priceSortNote');
      if (note) note.hidden = verifiedPrices !== 0;
    }
    const note = document.getElementById('categoryNote');
    if (note) {
      const present = Object.keys(counts).filter(category => counts[category] > 0);
      if (present.length === 1 && present[0] === 'Pets') {
        note.textContent = lang === 'it'
          ? 'Al momento il catalogo mostra prodotti per animali. Le guide AKINI coprono anche casa e lifestyle; nuove categorie appariranno qui quando saranno disponibili prodotti.'
          : 'The catalogue currently shows pet products. AKINI guides also cover home and lifestyle; new categories will appear here when products are available.';
        note.hidden = false;
      } else {
        note.hidden = true;
      }
    }
  };
  const addAffiliateLabel = info => {
    if (!info || info.querySelector('.affiliate-label')) return;
    const label = document.createElement('small');
    label.className = 'affiliate-label';
    label.textContent = affiliateLabel;
    info.append(label);
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const render = async () => {
    const resultCount = document.getElementById('resultCount');
    const empty = document.getElementById('empty');
    if (resultCount) resultCount.textContent = lang === 'it' ? 'Caricamento prodotti…' : 'Loading products…';
    if (empty) empty.style.display = 'none';
    grid.dataset.catalogueLoaded = 'false';
    try {
      const endpoint = config.url.replace(/\/$/, '') + '/rest/v1/products?select=*&active=eq.true&order=category.asc,name.asc';
      let rows = null;
      let lastError = null;
      // Retry transient first-visit failures and empty responses before showing an empty catalogue.
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const response = await fetch(endpoint, {
            headers: { apikey: config.publishableKey, Authorization: 'Bearer ' + config.publishableKey },
            cache: 'no-store'
          });
          if (!response.ok) throw new Error('Catalogue request failed: HTTP ' + response.status);
          const data = await response.json();
          if (!Array.isArray(data)) throw new Error('Supabase returned an invalid catalogue response.');
          rows = data;
          if (rows.length || attempt === 3) break;
          lastError = new Error('The active catalogue returned no products on the first request.');
        } catch (error) {
          lastError = error;
          if (attempt === 3) throw error;
        }
        await wait([700, 1400, 2800][attempt]);
      }
      if (!rows) throw lastError || new Error('Catalogue could not be loaded.');
      const products = rows
        .map(row => ({ ...row, ...(row.extra || {}) }))
        .filter(product => product.active !== false &&
          !/amazon\.(?:it|com|co\.uk|de|fr|es|nl|se|pl|be|ie)|amzn\.to/i.test(String(product.url || '')));

      // Remove old server-rendered Amazon cards as well: the HTML fallback may
      // contain products that are no longer active in Supabase.
      const allowedIds = new Set(products.map(product => String(product.id)));
      grid.querySelectorAll('.product').forEach(card => {
        const id = String(card.dataset.productId || '');
        const href = card.querySelector('a.visit, a.price-check, a.image-shop-link')?.getAttribute('href') || '';
        const isAmazonLink = /amazon\.(?:it|com|co\.uk|de|fr|es|nl|se|pl|be|ie)|amzn\.to/i.test(href);
        if (!allowedIds.has(id) || isAmazonLink) card.remove();
      });
      const emptyNote = grid.querySelector('.catalog-empty');
      if (emptyNote) emptyNote.remove();
      if (!products.length) {
        const note = document.createElement('p');
        note.className = 'catalog-empty';
        note.textContent = lang === 'it'
          ? 'Al momento non ci sono prodotti disponibili.'
          : 'No products are currently available.';
        grid.append(note);
        const count = document.getElementById('resultCount');
        if (count) count.textContent = lang === 'it' ? '0 prodotti' : '0 products';
        grid.dataset.catalogueLanguage = lang;
        grid.dataset.catalogueSource = 'supabase';
        grid.dataset.catalogueUpdated = '0';
        grid.dataset.catalogueLoaded = 'true';
        syncCatalogueChrome([]);
        return;
      }
      // Awin prices come from the approved advertiser feed. Accept a dated
      // feed price for today or the previous calendar day, and show its date;
      // timestamped feed/API prices must be no more than 36 hours old.
      const isApprovedFeedSource = product => {
        const source = String(product.price_source || product.metadata_source || '');
        return /awin\b.*\bdata[\s-]?feed\b|official retailer feed/i.test(source);
      };
      const hasCurrentPrice = product => {
        const source = String(product.price_source || product.metadata_source || '');
        const verifiedSource = /awin\b.*\bdata[\s-]?feed\b|official retailer feed|retailer API|merchant API/i.test(source);
        const rawPrice = String(product.price ?? product.price_eur ?? '').trim();
        const numericPrice = Number(rawPrice.replace(/[^\d,.-]/g, '').replace(',', '.'));
        const hasPrice = Boolean(rawPrice) && Number.isFinite(numericPrice) && numericPrice > 0;
        const feedUpdatedAt = String(product.feed_last_updated || product.feed_checked_date || '').trim();
        let recentFeed = false;
        if (/^\d{4}-\d{2}-\d{2}$/.test(feedUpdatedAt)) {
          const [year, month, day] = feedUpdatedAt.split('-').map(Number);
          const checkedDay = Date.UTC(year, month - 1, day);
          const today = new Date();
          const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
          const ageDays = Math.round((todayDay - checkedDay) / 86400000);
          recentFeed = ageDays >= 0 && ageDays <= 1;
        } else if (feedUpdatedAt) {
          const checkedAt = Date.parse(feedUpdatedAt);
          const age = Date.now() - checkedAt;
          recentFeed = Number.isFinite(checkedAt) && age >= 0 && age <= 36 * 60 * 60 * 1000;
        }
        const checkedAt = Date.parse(product.price_checked_at || product.metadata_checked_at || product.live_check_date || '');
        const age = Date.now() - checkedAt;
        const recentTimestamp = Number.isFinite(checkedAt) && age >= 0 && age <= 24 * 60 * 60 * 1000;
        const approvedFeedPrice = isApprovedFeedSource(product) && recentFeed;
        const verifiedLivePrice = verifiedSource && product.live_price_matched === true && recentTimestamp;
        return hasPrice && (approvedFeedPrice || verifiedLivePrice);
      };
      const formatPriceUpdatedDate = value => {
        const raw = String(value || '').trim();
        const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const date = match
          ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
          : new Date(raw);
        return Number.isNaN(date.getTime())
          ? raw
          : date.toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      };
      const byId = new Map(products.map(product => [String(product.id), product]));
      const cards = [...grid.querySelectorAll('.product')];
      let updated = 0;

      cards.forEach(card => {
        const product = byId.get(String(card.dataset.productId || ''));
        if (!product) return;

        const info = card.querySelector('.product-info');
        const heading = info && info.querySelector('h3');
        if (!info || !heading) return;

        // The static homepage catalogue already contains localized product
        // text. Supabase may not yet have every locale in extra, so retain
        // that translated copy instead of replacing it with English.
        const staticName = heading.textContent.trim();
        const staticDescriptionNode = info.querySelector('.product-description') ||
          [...info.querySelectorAll('p')].find(node =>
            !node.classList.contains('price-note') &&
            !node.classList.contains('rating-line')
          );
        const staticDescription = staticDescriptionNode?.textContent?.trim() || '';
        const name = product['name_' + lang] ||
          (lang === 'it'
            ? (staticName || 'Nome prodotto non disponibile in italiano')
            : (staticName || product.name || 'Product name unavailable'));
        const description = product['description_' + lang] ||
          (lang === 'it'
            ? (staticDescription || 'Descrizione non disponibile in italiano.')
            : (staticDescription || product.description || ''));

        heading.textContent = cleanTitle(name);
        // Keep the canonical English category value in both locales so the
        // category navigation filters match; labels are localized in the nav.
        card.dataset.category = product.category || '';
        card.dataset.merchant = merchantOf(product);
        if (product.subcategory) card.dataset.subcategory = String(product.subcategory).trim();
        else delete card.dataset.subcategory;
        card.dataset.blackFriday = String(product.black_friday === true);
        card.dataset.name = (name + ' ' + description).toLocaleLowerCase(document.documentElement.lang || 'en');

        const image = card.querySelector('.product-image img');
        if (image) {
          image.src = useProductVisual(product.image, product);
          image.alt = product.image && !/product-image-placeholder\.svg/i.test(String(product.image))
            ? name : name + ' — illustrative visual, not an actual product photo';
          image.onerror = () => {
            image.onerror = null;
            image.src = illustrationFor(product);
          };
        }

        let price = info.querySelector('.product-price');
        if (!price) {
          price = document.createElement('div');
          price.className = 'product-price';
          heading.insertAdjacentElement('afterend', price);
        }
        const currentPrice = hasCurrentPrice(product);
        price.dataset.verified = String(currentPrice);
        price.textContent = currentPrice ? String(product.price) : priceText(product);
        card.dataset.verifiedPrice = currentPrice ? String(product.price_eur ?? product.price ?? '') : '';
        const priceUpdatedAt = product.feed_last_updated || product.feed_checked_date ||
          product.price_checked_at || product.metadata_checked_at || product.live_check_date;
        if (currentPrice && priceUpdatedAt) {
          const stamp = document.createElement('small');
          const feedLabel = isApprovedFeedSource(product)
            ? (lang === 'it' ? ' · Feed aggiornato ' : ' · Feed updated ')
            : ' · ';
          stamp.textContent = feedLabel + formatPriceUpdatedDate(priceUpdatedAt);
          price.append(stamp);
        }
        info.querySelectorAll('.rating-line, .review-link, .review-count').forEach(node => node.remove());
        const retailerRating = ratingText(product);
        if (retailerRating) {
          const ratingLine = document.createElement('div');
          ratingLine.className = 'rating-line';
          ratingLine.textContent = retailerRating;
          price.insertAdjacentElement('afterend', ratingLine);
        }
        const customerReviews = reviewText(product);
        if (customerReviews) {
          const reviewCount = document.createElement('small');
          reviewCount.className = 'review-count';
          reviewCount.textContent = customerReviews;
          price.insertAdjacentElement('afterend', reviewCount);
        }

        let detail = info.querySelector('.product-description');
        if (!detail) {
          detail = [...info.querySelectorAll('p')].find(node =>
            !node.classList.contains('price-note') && !node.classList.contains('rating-line')
          );
        }
        if (!detail && description) {
          detail = document.createElement('p');
          info.append(detail);
        }
        if (detail) {
          detail.classList.add('product-description');
          detail.textContent = description;
        }

        card.querySelectorAll('a.visit, a.price-check').forEach(link => {
          link.href = product.url;
          link.target = '_blank';
          link.rel = 'sponsored nofollow noopener';
        });
        const visit = card.querySelector('a.visit');
        if (visit) visit.textContent = visitText(product);
        addAffiliateLabel(info);
        const imageLink = card.querySelector('a.image-shop-link');
        if (imageLink) {
          imageLink.href = product.url;
          imageLink.target = '_blank';
          imageLink.rel = 'sponsored nofollow noopener';
          imageLink.setAttribute('aria-label', visitText(product) + ': ' + cleanTitle(name));
        }

        const save = card.querySelector('.save');
        if (save) save.setAttribute('aria-label', (lang === 'it' ? 'Salva ' : 'Save ') + cleanTitle(name) + (lang === 'it' ? ' nei preferiti' : ' to wishlist'));
        updated++;
      });

      // Add newly imported active products that do not yet have a static homepage card.
      const existingIds = new Set([...grid.querySelectorAll('.product')].map(card => String(card.dataset.productId || '')));
      products.filter(product => product.active !== false && !existingIds.has(String(product.id))).forEach(product => {
        const name = product['name_' + lang] ||
          (lang === 'it' ? 'Nome prodotto non disponibile in italiano' : (product.name || 'Product name unavailable'));
        const description = product['description_' + lang] ||
          (lang === 'it' ? 'Descrizione non disponibile in italiano.' : (product.description || ''));
        const card = document.createElement('article');
        card.className = 'product';
        card.dataset.productId = String(product.id);
        // Keep the canonical English category value in both locales so the
        // category navigation filters match; labels are localized in the nav.
        card.dataset.category = product.category || '';
        card.dataset.merchant = merchantOf(product);
        card.dataset.subcategory = String(product.subcategory || '').trim();
        card.dataset.blackFriday = String(product.black_friday === true);
        card.dataset.name = (name + ' ' + description).toLocaleLowerCase(document.documentElement.lang || 'en');

        const imageLink = document.createElement('a');
        imageLink.className = 'image-shop-link';
        imageLink.href = product.url;
        imageLink.target = '_blank';
        imageLink.rel = 'sponsored nofollow noopener';
        imageLink.setAttribute('aria-label', visitText(product) + ': ' + cleanTitle(name));
        const imageWrap = document.createElement('div');
        imageWrap.className = 'product-image';
        const img = document.createElement('img');
        img.src = useProductVisual(product.image, product);
        img.alt = product.image && !/product-image-placeholder\.svg/i.test(String(product.image))
          ? name : name + ' — illustrative visual, not an actual product photo';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.onerror = () => {
          img.onerror = null;
          img.src = illustrationFor(product);
        };
        imageWrap.append(img);
        imageLink.append(imageWrap);
        card.append(imageLink);

        const info = document.createElement('div');
        info.className = 'product-info';
        const heading = document.createElement('h3');
        heading.textContent = cleanTitle(name);
        info.append(heading);

        const price = document.createElement('div');
        price.className = 'product-price';
        const currentPrice = hasCurrentPrice(product);
        price.dataset.verified = String(currentPrice);
        price.textContent = currentPrice ? String(product.price) : priceText(product);
        card.dataset.verifiedPrice = currentPrice ? String(product.price_eur ?? product.price ?? '') : '';
        const priceUpdatedAt = product.feed_last_updated || product.feed_checked_date ||
          product.price_checked_at || product.metadata_checked_at || product.live_check_date;
        if (currentPrice && priceUpdatedAt) {
          const stamp = document.createElement('small');
          const feedLabel = isApprovedFeedSource(product)
            ? (lang === 'it' ? ' · Feed aggiornato ' : ' · Feed updated ')
            : ' · ';
          stamp.textContent = feedLabel + formatPriceUpdatedDate(priceUpdatedAt);
          price.append(stamp);
        }
        info.append(price);
        const retailerRating = ratingText(product);
        if (retailerRating) {
          const ratingLine = document.createElement('div');
          ratingLine.className = 'rating-line';
          ratingLine.textContent = retailerRating;
          info.append(ratingLine);
        }
        const customerReviews = reviewText(product);
        if (customerReviews) {
          const reviewCount = document.createElement('small');
          reviewCount.className = 'review-count';
          reviewCount.textContent = customerReviews;
          info.append(reviewCount);
        }

        if (description) {
          const detail = document.createElement('p');
          detail.className = 'product-description';
          detail.textContent = description;
          info.append(detail);
        }
        const actions = document.createElement('div');
        actions.className = 'product-actions';
        const visit = document.createElement('a');
        visit.className = 'visit';
        visit.href = product.url;
        visit.target = '_blank';
        visit.rel = 'sponsored nofollow noopener';
        visit.textContent = visitText(product);
        actions.append(visit);
        info.append(actions);
        addAffiliateLabel(info);
        card.append(info);
        grid.append(card);
        updated++;
      });

      if (!updated && products.length) {
        console.warn('AKINI catalogue has active products but no matching static cards; dynamic cards will be used.');
      }
      grid.dataset.catalogueLanguage = lang;
      grid.dataset.catalogueSource = 'supabase';
      grid.dataset.catalogueUpdated = String(updated);
      grid.dataset.catalogueLoaded = 'true';
      syncCatalogueChrome(products);
      if (typeof window.updateProducts === 'function') window.updateProducts();
      console.info('AKINI catalogue hydrated in place:', updated, 'products for', lang);
    } catch (error) {
      grid.dataset.catalogueLanguage = lang;
      grid.dataset.catalogueSource = 'load-error';
      grid.dataset.catalogueUpdated = '0';
      grid.dataset.catalogueLoaded = 'true';
      if (resultCount) resultCount.textContent = lang === 'it' ? 'Catalogo temporaneamente non disponibile' : 'Catalogue temporarily unavailable';
      if (empty) {
        empty.replaceChildren();
        empty.append(document.createTextNode(lang === 'it' ? 'Non riusciamo a caricare i prodotti. Riprova. ' : 'We could not load the products. Please try again. '));
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = lang === 'it' ? 'Riprova' : 'Try again';
        retry.addEventListener('click', () => render());
        empty.append(retry);
        empty.style.display = 'block';
      }
      console.warn('AKINI catalogue load failed after automatic retries:', error);
    }
  };
  render();
})();
