/* AKINI multilingual live product catalogue. Uses public Supabase data only. */
(() => {
  'use strict';
  const config = window.AKINI_SUPABASE;
  const grid = document.getElementById('productGrid');
  if (!grid || !config?.url || !config?.publishableKey) return;
  const lang = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
  // Only English and Italian are supported on AKINI.
  const copy = {
    it:{pets:'Animali',home:'Casa',life:'Lifestyle',visit:'Acquista su Amazon',price:'Controlla il prezzo attuale',rating:'Valutazione non verificata',reviews:'recensioni',note:'Prezzi e disponibilità possono cambiare. Verifica i dettagli aggiornati presso il rivenditore.'},
  };
  const t = copy[lang] || {pets:'Pets',home:'Home',life:'Lifestyle',visit:'Shop on Amazon',price:'Check current price',rating:'Rating not verified',reviews:'reviews',note:'Prices and availability may change. Check current details with the retailer.'};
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
        rating.dataset.verified = String(Number(product.rating) > 0);
        if (Number(product.rating) > 0) {
          rating.append(document.createTextNode('★ ' + Number(product.rating).toFixed(1) + ' / 5'));
          const reviews = document.createElement('small');
          reviews.textContent = ' (' + (Number(product.review_count) > 0
            ? format.format(Number(product.review_count)) + ' ' + t.reviews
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
        if (visit) visit.textContent = t.visit;
        const imageLink = card.querySelector('a.image-shop-link');
        if (imageLink) {
          imageLink.href = product.url;
          imageLink.target = '_blank';
          imageLink.rel = 'sponsored nofollow noopener';
          imageLink.setAttribute('aria-label', 'Shop ' + name + ' on Amazon');
        }

        const save = card.querySelector('.save');
        if (save) save.setAttribute('aria-label', 'Save ' + name + ' to wishlist');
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
