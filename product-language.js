/* AKINI multilingual live product catalogue. Uses public Supabase data only. */
(() => {
  'use strict';
  const config = window.AKINI_SUPABASE;
  const grid = document.getElementById('productGrid');
  if (!grid || !config?.url || !config?.publishableKey) return;
  const lang = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
  // Only English and Italian are supported on AKINI.
  const copy = {
    it:{pets:'Animali',home:'Casa',life:'Lifestyle',visit:'Acquista su Amazon',visitRetailer:'Acquista sul sito del rivenditore',price:'Controlla il prezzo attuale',rating:'Valutazione non verificata',reviews:'valutazioni',note:'Prezzi e disponibilità possono cambiare. Verifica i dettagli aggiornati presso il rivenditore.'},
  };
  const t = copy[lang] || {pets:'Pets',home:'Home',life:'Lifestyle',visit:'Shop on Amazon',visitRetailer:'Shop at retailer',price:'Check current price',rating:'Rating not verified',reviews:'ratings',note:'Prices and availability may change. Check current details with the retailer.'};
  const categoryLabels = {Pets:t.pets,Home:t.home,Lifestyle:t.life};
const format = new Intl.NumberFormat(document.documentElement.lang || 'en');
  const render = async () => {
    try {
      const endpoint = config.url.replace(/\/$/, '') + '/rest/v1/products?select=*&active=eq.true&order=category.asc,name.asc';
      const response = await fetch(endpoint, {
        headers: { apikey: config.publishableKey, Authorization: 'Bearer ' + config.publishableKey },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error('Catalogue request failed: HTTP ' + response.status);
      const rows = await response.json();
      if (!Array.isArray(rows) || !rows.length) throw new Error('Supabase returned no active products.');

      const products = rows.map(row => ({ ...row, ...(row.extra || {}) }));
      // Older Amazon records store verified rating metadata under rating_value/rating_count.
      // Read both the current and legacy field names without treating stale price snapshots as current.
      const ratingValueOf = product => Number(product.rating ?? product.rating_value);
      const ratingCountOf = product => Number(product.review_count ?? product.rating_count);
      // Amazon customer ratings may only be displayed when sourced through the
      // licensed Creators API / PA API. A recent product-page snapshot is not enough.
      const hasCurrentRating = product => {
        const checkedAt = Date.parse(product.rating_checked_at || '');
        const age = Date.now() - checkedAt;
        return Number.isFinite(checkedAt) && age >= 0 && age <= 14 * 24 * 60 * 60 * 1000 &&
          /Amazon\.it.*(?:Creators API|PA API).*exact ASIN/i.test(String(product.rating_source || '')) &&
          ratingValueOf(product) >= 1 && ratingValueOf(product) <= 5 && ratingCountOf(product) > 0;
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
          (lang === 'it' ? product.name_it : '') ||
          staticName || product.name;
        const description = product['description_' + lang] ||
          (lang === 'it' ? product.description_it : '') ||
          staticDescription || product.description || '';

        heading.textContent = name;
        card.dataset.category = lang === 'it'
          ? ({ Pets: 'Animali', Home: 'Casa', Lifestyle: 'Lifestyle' }[product.category] || product.category || '')
          : (product.category || '');
        if (product.subcategory) card.dataset.subcategory = String(product.subcategory).trim();
        else delete card.dataset.subcategory;
        card.dataset.blackFriday = String(product.black_friday === true);
        card.dataset.name = (name + ' ' + description).toLocaleLowerCase(document.documentElement.lang || 'en');

        const image = card.querySelector('.product-image img');
        if (image && product.image) {
          image.src = product.image;
          image.alt = name;
        }

        let price = info.querySelector('.product-price');
        if (!price) {
          price = document.createElement('div');
          price.className = 'product-price';
          heading.insertAdjacentElement('afterend', price);
        }
        price.dataset.verified = String(Boolean(product.price));
        price.textContent = product.price ? String(product.price) : t.price;

        let rating = info.querySelector('.rating-line');
        if (!rating) {
          rating = document.createElement('p');
          rating.className = 'rating-line';
          if (price) price.insertAdjacentElement('afterend', rating);
          else heading.insertAdjacentElement('afterend', rating);
        }
        rating.replaceChildren();
        const currentRating = hasCurrentRating(product);
        rating.dataset.verified = String(currentRating);
        if (currentRating) {
          rating.append(document.createTextNode('★ ' + ratingValueOf(product).toFixed(1) + ' / 5'));
          const reviews = document.createElement('small');
          reviews.textContent = ' (' + (ratingCountOf(product) > 0
            ? format.format(ratingCountOf(product)) + ' ' + t.reviews
            : t.reviews) + ')';
          rating.append(reviews);
        } else {
          rating.textContent = t.rating;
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

        let note = info.querySelector('.price-note');
        if (!note) {
          note = document.createElement('p');
          note.className = 'price-note';
          info.append(note);
        }
        note.textContent = t.note;

        card.querySelectorAll('a.visit, a.price-check').forEach(link => {
          link.href = product.url;
          link.target = '_blank';
          link.rel = 'sponsored nofollow noopener';
        });
        const visit = card.querySelector('a.visit');
        if (visit) visit.textContent = product.affiliate_network === 'Awin' ? t.visitRetailer : t.visit;
        const imageLink = card.querySelector('a.image-shop-link');
        if (imageLink) {
          imageLink.href = product.url;
          imageLink.target = '_blank';
          imageLink.rel = 'sponsored nofollow noopener';
          imageLink.setAttribute('aria-label', (product.affiliate_network === 'Awin' ? 'Shop ' : 'Shop ') + name + (product.affiliate_network === 'Awin' ? ' at retailer' : ' on Amazon'));
        }

        const save = card.querySelector('.save');
        if (save) save.setAttribute('aria-label', 'Save ' + name + ' to wishlist');
        updated++;
      });

      // Add newly imported active products that do not yet have a static homepage card.
      const existingIds = new Set([...grid.querySelectorAll('.product')].map(card => String(card.dataset.productId || '')));
      products.filter(product => product.active !== false && !existingIds.has(String(product.id))).forEach(product => {
        const name = product['name_' + lang] || (lang === 'it' ? product.name_it : '') || product.name || '';
        const description = product['description_' + lang] || (lang === 'it' ? product.description_it : '') || product.description || '';
        const card = document.createElement('article');
        card.className = 'product';
        card.dataset.productId = String(product.id);
        card.dataset.category = lang === 'it'
          ? ({ Pets: 'Animali', Home: 'Casa', Lifestyle: 'Lifestyle' }[product.category] || product.category || '')
          : (product.category || '');
        card.dataset.subcategory = String(product.subcategory || '').trim();
        card.dataset.blackFriday = String(product.black_friday === true);
        card.dataset.name = (name + ' ' + description).toLocaleLowerCase(document.documentElement.lang || 'en');

        const imageLink = document.createElement('a');
        imageLink.className = 'image-shop-link';
        imageLink.href = product.url;
        imageLink.target = '_blank';
        imageLink.rel = 'sponsored nofollow noopener';
        imageLink.setAttribute('aria-label', (product.affiliate_network === 'Awin' ? 'Shop ' + name + ' at retailer' : 'Shop ' + name + ' on Amazon'));
        const imageWrap = document.createElement('div');
        imageWrap.className = 'product-image';
        const img = document.createElement('img');
        img.src = product.image || '/product-image-placeholder.svg';
        img.alt = name;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.onerror = () => { img.onerror = null; img.style.display = 'none'; };
        imageWrap.append(img);
        imageLink.append(imageWrap);
        card.append(imageLink);

        const info = document.createElement('div');
        info.className = 'product-info';
        const heading = document.createElement('h3');
        heading.textContent = name;
        info.append(heading);

        const price = document.createElement('div');
        price.className = 'product-price';
        price.dataset.verified = String(Boolean(product.price));
        price.textContent = product.price ? String(product.price) : t.price;
        info.append(price);

        const rating = document.createElement('p');
        rating.className = 'rating-line';
        const currentRating = hasCurrentRating(product);
        rating.dataset.verified = String(currentRating);
        if (currentRating) {
          rating.append(document.createTextNode('★ ' + ratingValueOf(product).toFixed(1) + ' / 5'));
          const reviews = document.createElement('small');
          reviews.textContent = ' (' + format.format(ratingCountOf(product)) + ' ' + t.reviews + ')';
          rating.append(reviews);
        } else {
          rating.textContent = t.rating;
        }
        info.append(rating);

        if (description) {
          const detail = document.createElement('p');
          detail.className = 'product-description';
          detail.textContent = description;
          info.append(detail);
        }
        const note = document.createElement('p');
        note.className = 'price-note';
        note.textContent = t.note;
        info.append(note);

        const actions = document.createElement('div');
        actions.className = 'product-actions';
        const visit = document.createElement('a');
        visit.className = 'visit';
        visit.href = product.url;
        visit.target = '_blank';
        visit.rel = 'sponsored nofollow noopener';
        visit.textContent = product.affiliate_network === 'Awin' ? t.visitRetailer : t.visit;
        actions.append(visit);
        info.append(actions);
        card.append(info);
        grid.append(card);
        updated++;
      });

      if (!updated) throw new Error('No existing product cards matched the Supabase product IDs.');
      grid.dataset.catalogueLanguage = lang;
      grid.dataset.catalogueSource = 'supabase';
      grid.dataset.catalogueUpdated = String(updated);
      grid.dataset.catalogueLoaded = 'true';
      if (typeof window.updateProducts === 'function') window.updateProducts();
      console.info('AKINI catalogue hydrated in place:', updated, 'products for', lang);
    } catch (error) {
      grid.dataset.catalogueLanguage = lang;
      grid.dataset.catalogueSource = 'static-fallback';
      grid.dataset.catalogueLoaded = 'true';
      console.warn('AKINI catalogue kept its static fallback:', error);
    }
  };
  render();
})();
