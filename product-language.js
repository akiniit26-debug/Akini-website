/* AKINI multilingual live product catalogue. Uses public Supabase data only. */
(() => {
  'use strict';
  const config = window.AKINI_SUPABASE;
  const grid = document.getElementById('productGrid');
  if (!grid) return;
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
  const networkOf = product => String(product.affiliate_network || product.network || '').trim();
  // English descriptions were lost for feed products in a past sync while
  // the Italian feed text survived. Until curated English copy is restored
  // in the catalogue, generate an honest, generic-accurate English summary
  // from the (English) product name and type — no invented claims.
  const englishDescription = (product, name) => {
    const text = (String(name || product.name || '') + ' ' +
      String(product.name_it || '') + ' ' + String(product.subcategory || '')).toLowerCase();
    const merchant = merchantOf(product) || 'the retailer';
    const check = ' Check size, materials and the final price at ' + merchant + ' before ordering.';
    const rules = [
      [/litter liner|tray liner/, 'Replacement liners for a cat litter tray, to make cleaning and litter changes simpler.'],
      [/litter deodor|deodorising spray/, 'Deodorising spray for the cat litter area, for everyday odour control around the tray.'],
      [/cat litter|lettiera/, 'Cat litter for the litter tray. Compare pack size, clumping and material before choosing.'],
      [/dry foam shampoo|foam shampoo/, 'Dry foam shampoo for freshening a pet coat between baths, without rinsing.'],
      [/shampoo|conditioner/, 'Pet shampoo for regular coat care at home. Follow the label for coat type and use.'],
      [/steam brush|grooming brush|brush|comb/, 'Grooming brush or comb for everyday coat care and loose-hair removal.'],
      [/scratching post|scratcher|tiragraffi/, 'Cat scratcher for claw care and play, helping protect furniture.'],
      [/pet bed|cuccia/, 'Pet bed for everyday rest. Compare the measurements with your pet before ordering.'],
      [/recovery collar/, 'Recovery collar to help stop a pet licking or scratching while healing. Check the size guide.'],
      [/waste-bag|waste bag/, 'Waste-bag dispenser for walks, keeping bags handy on the lead or belt.'],
      [/toothbrush|toothpaste|dental/, 'Dental-care accessory for a pet teeth-cleaning routine at home.'],
      [/harness|pettorina/, 'Adjustable harness for walks. Measure chest and neck and check the size guide before ordering.'],
      [/collar|collare/, 'Collar for everyday walks. Measure your pet neck and check the size guide before ordering.'],
      [/lead|leash|guinzaglio/, 'Lead for everyday walks. Check length, handle comfort and clip size before ordering.'],
      [/crocchette|cibo secco|cibo umido|alimento|mangime/, 'Pet food from the retailer catalogue. Compare pack size, life stage and feeding guidance before ordering.'],
      [/gioco|giocattolo|pallina|peluche/, 'Pet toy for everyday play. Check size and supervise play, replacing the toy if it becomes damaged.'],
      [/ciotola|fontanella|distributore|abbeveratoio/, 'Feeding or drinking accessory for everyday use. Compare capacity and cleaning before ordering.'],
      [/trasportino/, 'Pet carrier for travel and vet visits. Compare internal measurements with your pet before ordering.'],
      [/snack|biscotti|masticativo|premietto/, 'Pet treats or snacks. Check ingredients, quantity and feeding guidance on the retailer page.'],
      [/tappetini igienici|traverse|salviette|sacchetti igienici/, 'Hygiene essential for everyday pet care at home and on walks.'],
      [/cat|gatto|gatti/, 'Selected cat product from the AKINI catalogue, with retailer details confirmed before you buy.'],
      [/dog|cane|cani|puppy/, 'Selected dog product from the AKINI catalogue, with retailer details confirmed before you buy.']
    ];
    const hit = rules.find(([pattern]) => pattern.test(text));
    return (hit ? hit[1] : 'Selected product from the AKINI catalogue, with retailer details confirmed before you buy.') + check;
  };
  // --- Prices -------------------------------------------------------------
  // Prices come from the retailer/affiliate data feed and are always shown
  // with the date they were checked, so shoppers can compare before
  // clicking; the retailer page confirms the final price. The one
  // exception is Amazon: its Associates rules only allow showing a price
  // obtained through the Creators/PA API and refreshed within 24 hours.
  const numericPrice = product => {
    const raw = String(product?.price_eur ?? product?.price ?? '').trim();
    if (!raw) return null;
    const value = Number(raw.replace(/[^\d,.-]/g, '').replace(',', '.'));
    return Number.isFinite(value) && value > 0 ? value : null;
  };
  const formatPrice = (value, currency) => {
    try {
      return new Intl.NumberFormat(lang === 'it' ? 'it-IT' : 'en-GB',
        { style: 'currency', currency: currency || 'EUR' }).format(value);
    } catch { return '€' + value.toFixed(2); }
  };
  const priceCheckedAt = product =>
    product?.feed_last_updated || product?.feed_checked_date ||
    product?.price_checked_at || product?.metadata_checked_at || product?.live_check_date || '';
  const isAmazonOffer = offer =>
    /amazon\.(?:it|com|co\.uk|de|fr|es|nl|se|pl|be|ie)|amzn\.to/i.test(String(offer?.url || '')) ||
    /^amazon\b/i.test(String(offer?.merchant || ''));
  const canDisplayPrice = offer => {
    if (numericPrice(offer) === null) return false;
    if (!isAmazonOffer(offer)) return true;
    const source = String(offer.price_source || offer.metadata_source || '');
    if (!/creators api|pa[-\s]?api|product advertising api/i.test(source)) return false;
    const checkedAt = Date.parse(priceCheckedAt(offer));
    const age = Date.now() - checkedAt;
    return Number.isFinite(checkedAt) && age >= 0 && age <= 24 * 60 * 60 * 1000;
  };
  // A product may carry several retailer offers (extra.offers); otherwise it
  // is a single offer. Offers are sorted cheapest-first for display.
  const offersOf = product => {
    const raw = Array.isArray(product.offers) && product.offers.length
      ? product.offers
      : [{ merchant: merchantOf(product), url: product.url, price: product.price,
           price_eur: product.price_eur, currency: product.currency,
           affiliate_network: networkOf(product), price_source: product.price_source,
           feed_last_updated: product.feed_last_updated, feed_checked_date: product.feed_checked_date,
           price_checked_at: product.price_checked_at, metadata_checked_at: product.metadata_checked_at,
           live_check_date: product.live_check_date }];
    return raw.map(offer => ({ ...offer, merchant: String(offer.merchant || offer.retailer || '').trim() }))
      .sort((a, b) => {
        const pa = canDisplayPrice(a) ? numericPrice(a) : null;
        const pb = canDisplayPrice(b) ? numericPrice(b) : null;
        if (pa === null && pb === null) return 0;
        if (pa === null) return 1;
        if (pb === null) return -1;
        return pa - pb;
      });
  };
  const bestOffer = product => offersOf(product).find(offer => canDisplayPrice(offer)) || offersOf(product)[0];
  const formatPriceDate = value => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(raw);
    return Number.isNaN(date.getTime()) ? raw
      : date.toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  // Fill a card's price element and dataset used by price sorting.
  const renderPrice = (priceEl, card, product) => {
    const offer = bestOffer(product);
    // The main shopping button always leads to the cheapest shown offer.
    if (offer?.merchant) product.merchant = offer.merchant;
    if (offer?.url) product.url = offer.url;
    const shown = offer && canDisplayPrice(offer);
    priceEl.dataset.verified = String(Boolean(shown));
    if (shown) {
      priceEl.textContent = formatPrice(numericPrice(offer), offer.currency || product.currency);
      const checked = formatPriceDate(priceCheckedAt(offer));
      const stamp = document.createElement('small');
      stamp.className = 'price-checked';
      stamp.textContent = lang === 'it'
        ? ' · Prezzo controllato' + (checked ? ' il ' + checked : '') + ' · prezzo finale sul sito del rivenditore'
        : ' · Price checked' + (checked ? ' ' + checked : '') + ' · final price at retailer';
      priceEl.append(stamp);
      card.dataset.price = String(numericPrice(offer));
    } else {
      priceEl.textContent = priceText(product);
      card.dataset.price = '';
    }
    card.dataset.verifiedPrice = card.dataset.price;
    card.dataset.merchant = merchantOf(product) || offer?.merchant || '';
    card.dataset.merchants = offersOf(product).map(o => o.merchant).filter(Boolean).join('|');
    return offer;
  };
  // When several retailers sell the same product, list every offer with the
  // cheapest first so shoppers can compare in one place.
  const renderOffers = (info, product) => {
    info.querySelectorAll('.offer-list').forEach(node => node.remove());
    const offers = offersOf(product);
    if (offers.length < 2) return;
    const list = document.createElement('ul');
    list.className = 'offer-list';
    offers.forEach((offer, index) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = offer.url || product.url;
      link.target = '_blank';
      link.rel = 'sponsored nofollow noopener';
      const price = canDisplayPrice(offer) ? formatPrice(numericPrice(offer), offer.currency || product.currency) : priceText(offer);
      link.textContent = (offer.merchant || (lang === 'it' ? 'Rivenditore' : 'Retailer')) + ' — ' + price;
      item.append(link);
      if (index === 0 && canDisplayPrice(offer)) {
        const badge = document.createElement('small');
        badge.className = 'best-price';
        badge.textContent = lang === 'it' ? 'Prezzo migliore' : 'Best price';
        item.append(' ', badge);
      }
      list.append(item);
    });
    const actions = info.querySelector('.product-actions');
    if (actions) actions.before(list); else info.append(list);
  };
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
  // Original AKINI illustrations are used when no licensed product photo is
  // available (Amazon Associates rules do not allow copying Amazon product
  // images; real photos need the Amazon Creators/PA API or SiteStripe code).
  // Each product type gets a recognisable drawn illustration, clearly
  // labelled as illustrative — never presented as an exact product photo.
  const illustrationFor = product => {
    const name = String(product.name || '').toLowerCase();
    const category = String(product.category || '').toLowerCase();
    const palettes = {
      pets: ['#e7f0e4', '#cfe3cf', '#4e7a57'],
      home: ['#f7ecdd', '#f0dcc0', '#b06a35'],
      lifestyle: ['#ece7f4', '#d9cdea', '#6d5a8f'],
      other: ['#f2efe7', '#e6ddcb', '#a97a3a']
    };
    const [bg1, bg2, accent] = palettes[category] || palettes.other;
    const ink = '#1d3350';
    // Simple original line-art per product type (viewBox space 640x420,
    // artwork centred around 320,185). Strokes use ink/accent/white fills.
    const S = `fill="none" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"`;
    const A = `fill="${accent}"`;
    const W = 'fill="#ffffff"';
    const icons = [
      [/parchment|liners|carta forno/, `<path d="M225 150l95-42 95 42-18 125H243z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M225 150l95 34 95-34M262 275l14-78M378 275l-14-78" ${S}/><circle cx="320" cy="222" r="17" ${A}/>`],
      [/air fryer|friggitrice/, `<rect x="245" y="70" width="150" height="215" rx="42" ${W} stroke="${ink}" stroke-width="11"/><rect x="282" y="105" width="76" height="34" rx="10" ${A}/><path d="M272 185h96" ${S}/><rect x="292" y="205" width="56" height="52" rx="12" ${S}/><path d="M300 52c8-12-8-16 0-28M340 52c8-12-8-16 0-28" ${S} stroke="${accent}"/>`],
      [/sink organiser|lavello/, `<rect x="228" y="150" width="184" height="128" rx="18" ${W} stroke="${ink}" stroke-width="11"/><path d="M228 198h184M290 150v128M352 150v128" ${S}/><path d="M320 150v-38M298 112h44" ${S}/><rect x="244" y="218" width="32" height="42" rx="7" ${A}/><circle cx="383" cy="238" r="16" ${A}/>`],
      [/drawer|organiser set|organizer|packing cubes|travel organiser/, `<rect x="218" y="92" width="204" height="196" rx="20" ${W} stroke="${ink}" stroke-width="11"/><path d="M218 157h204M218 222h204M320 92v65M320 222v66" ${S}/><path d="M252 124h34M354 124h34M252 255h34M354 255h34" ${S} stroke="${accent}"/>`],
      [/robot vacuum|robot aspirapolvere/, `<ellipse cx="320" cy="228" rx="126" ry="62" ${W} stroke="${ink}" stroke-width="11"/><ellipse cx="320" cy="214" rx="82" ry="36" ${S} stroke="${accent}"/><circle cx="320" cy="206" r="17" ${A}/><path d="M238 120c22-18 54-24 82-14M402 120c-22-18-54-24-82-14" ${S}/>`],
      [/mop|mocio/, `<path d="M392 52L318 205" ${S}/><path d="M318 205l-42 62M318 205l-12 70M318 205l18 68M318 205l44 56" ${S} stroke="${accent}"/><path d="M196 268h150l-16 52H212z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M196 268c22-18 128-18 150 0" ${S}/>`],
      [/mouse/, `<rect x="258" y="66" width="124" height="222" rx="62" ${W} stroke="${ink}" stroke-width="11"/><path d="M320 66v76" ${S}/><rect x="308" y="96" width="24" height="42" rx="12" ${A}/><path d="M320 66c0-26 34-24 40-46" ${S} stroke="${accent}"/>`],
      [/filter jug|caraffa|brita/, `<path d="M258 96h124l-14 192H272z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M382 128c44 4 44 76-4 84M258 96l-30 26 30 12" ${S}/><path d="M266 196h108l-6 92H272z" fill="${accent}" opacity=".55"/><path d="M320 128c14 20 14 34 0 44-14-10-14-24 0-44z" ${A}/>`],
      [/water fountain|fontanella/, `<ellipse cx="320" cy="272" rx="118" ry="34" ${W} stroke="${ink}" stroke-width="11"/><path d="M252 272v-52h136v52" ${S}/><path d="M320 220v-70M320 150c-30 0-44 22-44 40M320 150c30 0 44 22 44 40" ${S} stroke="${accent}"/><circle cx="320" cy="132" r="14" ${A}/><path d="M232 120c-16 10-16 28 0 38M408 120c16 10 16 28 0 38" ${S}/>`],
      [/bottle|borraccia/, `<path d="M292 78h56M300 78v34l-26 40v128a24 24 0 0 0 24 24h44a24 24 0 0 0 24-24V152l-26-40V78" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><rect x="288" y="52" width="64" height="28" rx="9" ${A}/><path d="M274 214h92" ${S} stroke="${accent}"/><path d="M320 238c12 17 12 29 0 38-12-9-12-21 0-38z" ${A}/>`],
      [/power bank/, `<rect x="238" y="110" width="164" height="150" rx="30" ${W} stroke="${ink}" stroke-width="11"/><path d="M402 150h26a16 16 0 0 1 0 32h-26" ${S}/><path d="M332 138l-34 52h28l-16 46 44-58h-30z" ${A}/>`],
      [/travel adapter|adattatore/, `<rect x="252" y="128" width="136" height="140" rx="26" ${W} stroke="${ink}" stroke-width="11"/><path d="M288 128V82M352 128V82" ${S}/><circle cx="292" cy="182" r="11" ${A}/><circle cx="348" cy="182" r="11" ${A}/><path d="M292 232h56" ${S} stroke="${accent}"/>`],
      [/sunglasses|occhiali/, `<path d="M196 150h248M196 150l24 78a26 26 0 0 0 25 19h34a26 26 0 0 0 25-19l16-52 16 52a26 26 0 0 0 25 19h34a26 26 0 0 0 25-19l24-78" ${S}/><path d="M196 150l-28-34M444 150l28-34" ${S} stroke="${accent}"/><path d="M238 196l28-30M382 196l28-30" ${S} stroke="${accent}"/>`],
      [/snuffle|tappetino olfattivo/, `<rect x="212" y="150" width="216" height="128" rx="26" ${W} stroke="${ink}" stroke-width="11"/><path d="M248 214c18-30 34 30 52 0s34 30 52 0 34 30 52 0M248 248c18-30 34 30 52 0s34 30 52 0 34 30 52 0" ${S} stroke="${accent}"/><circle cx="278" cy="182" r="10" ${A}/><circle cx="362" cy="182" r="10" ${A}/>`],
      [/training pads|tappetini igienici/, `<path d="M222 128l98-34 98 34v128l-98 34-98-34z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M222 128l98 34 98-34M320 162v128" ${S}/><path d="M272 222c10-14 26-14 36 0M332 222c10-14 26-14 36 0" ${S} stroke="${accent}"/>`],
      [/harness|pettorina/, `<path d="M252 92c0 66 30 96 68 96s68-30 68-96" ${S}/><path d="M252 92h136M268 262c34 22 70 22 104 0M320 188v62" ${S}/><rect x="296" y="238" width="48" height="34" rx="9" ${A}/><circle cx="320" cy="84" r="14" ${S} stroke="${accent}"/>`],
      [/litter box|lettiera chiusa/, `<path d="M222 278v-84a98 78 0 0 1 196 0v84z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M286 278v-58a34 34 0 0 1 68 0v58" ${S}/><path d="M222 278h196" ${S} stroke="${accent}"/><path d="M320 116v-24M296 92h48" ${S}/>`],
      [/brush|spazzola|grooming/, `<rect x="238" y="96" width="164" height="86" rx="40" ${W} stroke="${ink}" stroke-width="11"/><path d="M320 182v78M296 260h48" ${S}/><path d="M272 122v34M320 116v40M368 122v34" ${S} stroke="${accent}"/><circle cx="320" cy="139" r="12" ${A}/>`],
      [/rolling.*ball|palla interattiva|toy/, `<circle cx="320" cy="196" r="92" ${W} stroke="${ink}" stroke-width="11"/><path d="M238 156c54 34 110 34 164 0M238 240c54-34 110-34 164 0" ${S} stroke="${accent}"/><circle cx="320" cy="196" r="18" ${A}/><path d="M196 96l14 22M444 96l-14 22" ${S}/>`],
      [/cat tree|albero|tiragraffi/, `<path d="M320 300V130M236 300h168" ${S}/><rect x="238" y="96" width="164" height="34" rx="16" ${W} stroke="${ink}" stroke-width="11"/><rect x="252" y="196" width="136" height="30" rx="15" ${A}/><path d="M282 300v-74M358 300v-74" ${S}/><circle cx="402" cy="168" r="17" ${A}/><path d="M402 130v21" ${S}/>`],
      [/carrier|trasportino/, `<rect x="206" y="138" width="228" height="140" rx="42" ${W} stroke="${ink}" stroke-width="11"/><path d="M272 138c0-42 96-42 96 0" ${S}/><path d="M248 178h64M248 214h64M248 250h64" ${S} stroke="${accent}"/><circle cx="372" cy="214" r="30" ${S}/><path d="M356 196l-8-18M388 196l8-18" ${S}/>`],
      [/cat food|crocchette|dry.*food/, `<path d="M252 110h136l16 178H236z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M252 110c22 18 114 18 136 0" ${S}/><circle cx="320" cy="206" r="40" ${S} stroke="${accent}"/><path d="M296 192l-10-20M344 192l10-20" ${S}/><circle cx="306" cy="202" r="5" ${A}/><circle cx="334" cy="202" r="5" ${A}/><path d="M284 262h72" ${S} stroke="${accent}"/>`],
      [/wet and dry|floor one|lavapavimenti/, `<path d="M386 58L312 218" ${S}/><rect x="218" y="218" width="188" height="62" rx="26" ${W} stroke="${ink}" stroke-width="11"/><circle cx="262" cy="249" r="15" ${A}/><circle cx="362" cy="249" r="15" ${A}/><path d="M356 108l30-30" ${S} stroke="${accent}"/>`],
      [/espresso|caffè|coffee/, `<rect x="248" y="76" width="128" height="150" rx="24" ${W} stroke="${ink}" stroke-width="11"/><path d="M280 226v26M344 226v26M262 288h116" ${S}/><rect x="286" y="104" width="52" height="30" rx="9" ${A}/><path d="M376 120h34v64h-34" ${S}/><path d="M296 252h48l-6 36h-36z" ${W} stroke="${ink}" stroke-width="9" stroke-linejoin="round"/>`],
      [/recycling|raccolta differenziata|cabinet|armadietto/, `<rect x="230" y="86" width="180" height="206" rx="18" ${W} stroke="${ink}" stroke-width="11"/><path d="M290 86v206M350 86v206" ${S}/><path d="M252 128h16M312 128h16M372 128h16" ${S} stroke="${accent}"/><path d="M320 196l26 44h-52z" ${S} stroke="${accent}"/>`],
      [/chair|sedia/, `<path d="M262 66h116v112H262z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M238 218h164l-18 34H256z" ${A}/><path d="M320 252v34M258 312l62-26 62 26M258 312v-14M382 312v-14" ${S}/><path d="M238 178v40M402 178v40" ${S}/>`],
      [/chopper|tritatutto/, `<path d="M250 168h140l-14 116H264z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><rect x="262" y="104" width="116" height="64" rx="20" ${A}/><path d="M320 168v72M282 216l76-34M358 216l-76-34" ${S}/><circle cx="320" cy="136" r="12" fill="#ffffff"/>`],
      [/crossbody|tracolla|phone bag/, `<path d="M252 150c30-78 106-78 136 0" ${S}/><rect x="238" y="150" width="164" height="138" rx="34" ${W} stroke="${ink}" stroke-width="11"/><path d="M238 206h164" ${S} stroke="${accent}"/><rect x="296" y="188" width="48" height="34" rx="9" ${A}/>`],
      [/backpack|zaino/, `<path d="M246 300V168a74 74 0 0 1 148 0v132z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M288 104c0-30 64-30 64 0" ${S}/><rect x="278" y="204" width="84" height="70" rx="18" ${S} stroke="${accent}"/><path d="M246 178h148" ${S}/>`],
      [/resistance bands|elastici/, `<ellipse cx="272" cy="196" rx="58" ry="104" ${S}/><ellipse cx="336" cy="196" rx="58" ry="104" ${S} stroke="${accent}"/><ellipse cx="396" cy="196" rx="44" ry="88" ${S}/>`],
      [/laptop stand|supporto per portatile/, `<path d="M222 238l168-96 28 34-168 96z" ${W} stroke="${ink}" stroke-width="11" stroke-linejoin="round"/><path d="M250 272v28h168M250 300l56-64" ${S}/><circle cx="320" cy="206" r="13" ${A}/>`],
      [/cat|gatt/, `<circle cx="320" cy="206" r="82" ${W} stroke="${ink}" stroke-width="11"/><path d="M262 152l-18-58 58 30M378 152l18-58-58 30" ${S}/><circle cx="288" cy="196" r="8" ${A}/><circle cx="352" cy="196" r="8" ${A}/><path d="M306 240c10 8 18 8 28 0M238 226h-44M402 226h44" ${S} stroke="${accent}"/>`],
      [/dog|can/, `<circle cx="320" cy="206" r="82" ${W} stroke="${ink}" stroke-width="11"/><path d="M252 158c-34-6-48 44-28 78M388 158c34-6 48 44 28 78" ${S}/><circle cx="288" cy="196" r="8" ${A}/><circle cx="352" cy="196" r="8" ${A}/><ellipse cx="320" cy="236" rx="20" ry="14" ${A}/>`],
      [/.*/, `<rect x="238" y="110" width="164" height="164" rx="28" ${W} stroke="${ink}" stroke-width="11"/><path d="M238 168h164M320 110v164" ${S} stroke="${accent}"/><path d="M320 110c-34-40-84-6-52 22 18 16 52-22 52-22zm0 0c34-40 84-6 52 22-18 16-52-22-52-22z" ${S}/>`]
    ];
    const art = icons.find(([pattern]) => pattern.test(name))[1];
    const label = lang === 'it' ? 'IMMAGINE ILLUSTRATIVA' : 'ILLUSTRATIVE IMAGE';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">'
      + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + bg1 + '"/><stop offset="1" stop-color="' + bg2 + '"/></linearGradient></defs>'
      + '<rect width="640" height="420" fill="url(#g)"/>'
      + '<circle cx="320" cy="192" r="142" fill="#ffffff" opacity=".65"/>'
      + '<circle cx="112" cy="76" r="7" fill="' + accent + '" opacity=".7"/><circle cx="530" cy="104" r="10" fill="' + accent + '" opacity=".5"/><circle cx="500" cy="316" r="6" fill="' + accent + '" opacity=".7"/>'
      + '<g transform="translate(0,-8)" stroke="' + ink + '">' + art + '</g>'
      + '<text x="320" y="376" text-anchor="middle" font-size="21" letter-spacing="6" fill="' + ink + '" font-family="Arial,sans-serif" font-weight="700">AKINI</text>'
      + '<text x="320" y="402" text-anchor="middle" font-size="13" letter-spacing="3" fill="#5b6b7f" font-family="Arial,sans-serif">' + label + '</text></svg>';
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  };
  const useProductVisual = (image, product) =>
    image && !/product-image-placeholder\.svg/i.test(String(image))
      ? String(image) : illustrationFor(product);
  // AI-generated generic visuals (Amazon cards) are photorealistic but are
  // not photos of the exact branded product, so they carry a small honest
  // badge as well as illustrative alt text.
  const isIllustrativeVisual = product =>
    Boolean(product && (product.visual ||
      /product-image-placeholder\.svg/i.test(String(product.image || ''))));
  const ensureIllustrativeBadge = (imageEl, product) => {
    const wrap = imageEl && imageEl.closest('.product-image');
    if (!wrap) return;
    let badge = wrap.querySelector('.illustrative-badge');
    if (!isIllustrativeVisual(product)) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'illustrative-badge';
      wrap.append(badge);
    }
    badge.textContent = lang === 'it' ? 'Immagine illustrativa' : 'Illustrative image';
  };

  // After the catalogue loads: hide navigation categories that currently
  // have no products (they reappear automatically when products are added),
  // disable price sorting unless at least one verified current price is
  // displayed, and explain a single-category catalogue honestly.
  const syncCatalogueChrome = products => {
    const counts = {};
    products.forEach(product => { counts[product.category] = (counts[product.category] || 0) + 1; });
    document.querySelectorAll('#siteNav a[data-category]').forEach(link => {
      const empty = link.dataset.category === 'All' ? products.length === 0 : !counts[link.dataset.category];
      link.hidden = empty;
      if (empty) link.setAttribute('aria-hidden', 'true'); else link.removeAttribute('aria-hidden');
    });
    const sort = document.getElementById('sortProducts');
    if (sort) {
      const shownPrices = [...grid.querySelectorAll('.product')].filter(card => card.dataset.price).length;
      sort.querySelectorAll('option[value="price-low"], option[value="price-high"]').forEach(option => {
        option.disabled = shownPrices === 0;
      });
      if (shownPrices === 0 && (sort.value === 'price-low' || sort.value === 'price-high')) sort.value = 'featured';
    }
    // Merchant filter appears once more than one retailer is in the catalogue.
    const merchantFilter = document.getElementById('merchantFilter');
    if (merchantFilter) {
      const merchants = [...new Set(products.flatMap(product =>
        offersOf(product).map(offer => offer.merchant).filter(Boolean)))].sort();
      const current = merchantFilter.value;
      merchantFilter.replaceChildren();
      const all = document.createElement('option');
      all.value = '';
      all.textContent = lang === 'it' ? 'Tutti i rivenditori' : 'All retailers';
      merchantFilter.append(all);
      merchants.forEach(merchant => {
        const option = document.createElement('option');
        option.value = merchant;
        option.textContent = merchant;
        merchantFilter.append(option);
      });
      if (merchants.includes(current)) merchantFilter.value = current;
      const wrap = document.getElementById('merchantFilterWrap');
      if (wrap) wrap.hidden = merchants.length < 2;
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
  const addAffiliateLabel = (info, product) => {
    if (!info) return;
    let label = info.querySelector('.affiliate-label');
    if (!label) {
      label = document.createElement('small');
      label.className = 'affiliate-label';
      info.append(label);
    }
    const network = product ? networkOf(product) : '';
    label.textContent = affiliateLabel + (network ? ' · ' + network : '');
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  // Static Amazon.it selections (amazon-products.js) join the catalogue
  // alongside feed products. They carry no price, rating, review count
  // or Amazon image: Associates rules only allow prices from the
  // Creators/PA API refreshed within 24 hours, so cards show
  // "Check current price at Amazon.it" and link with the tracking tag.
  // If Supabase later gains a row for the same ASIN, that row wins.
  const amazonProducts = (knownAsins = new Set()) =>
    (Array.isArray(window.AKINI_AMAZON_PRODUCTS) ? window.AKINI_AMAZON_PRODUCTS : [])
      .filter(item => /^[A-Z0-9]{10}$/.test(String(item?.asin || '').toUpperCase()))
      .filter(item => !knownAsins.has(String(item.asin).toUpperCase()))
      .map(item => {
        const asin = String(item.asin).toUpperCase();
        return {
          ...item,
          id: item.id || 'amazon-' + asin.toLowerCase(),
          asin,
          active: true,
          merchant: 'Amazon.it',
          affiliate_network: 'Amazon Associates',
          url: window.AKINI_AFFILIATES?.amazon?.productUrl
            ? window.AKINI_AFFILIATES.amazon.productUrl(asin)
            : 'https://www.amazon.it/dp/' + asin + '?tag=akiniit26-21',
          image: item.visual || '/product-image-placeholder.svg',
          price: '',
          price_eur: ''
        };
      });
  const buildCard = product => {
    const name = product['name_' + lang] ||
      (lang === 'it' ? 'Nome prodotto non disponibile in italiano' : (product.name || 'Product name unavailable'));
    const description = product['description_' + lang] ||
      (lang === 'it' ? 'Descrizione non disponibile in italiano.' : (product.description || englishDescription(product, name)));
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
    img.alt = isIllustrativeVisual(product)
      ? name + ' — illustrative visual, not an actual product photo' : name;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.onerror = () => {
      img.onerror = null;
      img.src = illustrationFor(product);
    };
    imageWrap.append(img);
    ensureIllustrativeBadge(img, product);
    imageLink.append(imageWrap);
    card.append(imageLink);
    const info = document.createElement('div');
    info.className = 'product-info';
    const heading = document.createElement('h3');
    heading.textContent = cleanTitle(name);
    info.append(heading);
    const price = document.createElement('div');
    price.className = 'product-price';
    renderPrice(price, card, product);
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
    renderOffers(info, product);
    addAffiliateLabel(info, product);
    card.append(info);
    return card;
  };
  // Render the Amazon cards straight away, before (and independently of)
  // the Supabase fetch: they are static selections, so a slow or failed
  // catalogue request must never hide them or the Home/Lifestyle
  // categories. Hydration below updates these cards in place by id and
  // never duplicates them.
  const renderAmazonCardsNow = () => {
    const existingIds = new Set([...grid.querySelectorAll('.product')]
      .map(card => String(card.dataset.productId || '')));
    const fresh = amazonProducts().filter(product => !existingIds.has(String(product.id)));
    fresh.forEach(product => grid.append(buildCard(product)));
    if (fresh.length) {
      const chrome = [...grid.querySelectorAll('.product')].map(card => ({
        category: card.dataset.category || '',
        merchant: card.dataset.merchant || ''
      }));
      syncCatalogueChrome(chrome);
      if (typeof window.updateProducts === 'function') window.updateProducts();
    }
    return fresh.length;
  };
  const render = async () => {
    const resultCount = document.getElementById('resultCount');
    const empty = document.getElementById('empty');
    if (resultCount && !grid.querySelector('.product')) {
      resultCount.textContent = lang === 'it' ? 'Caricamento prodotti…' : 'Loading products…';
    }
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
      const catalogueRows = rows
        .map(row => ({ ...row, ...(row.extra || {}) }))
        .filter(product => product.active !== false);
      // The same product sold by several retailers (matched by EAN/ASIN)
      // becomes one card with every offer listed, cheapest first. Rows
      // without a shared identifier stay separate, so variants never merge.
      const grouped = new Map();
      const products = [];
      catalogueRows.forEach(product => {
        const key = String(product.ean || product.asin || '').trim().toUpperCase();
        if (!key) { products.push(product); return; }
        if (!grouped.has(key)) { grouped.set(key, product); products.push(product); return; }
        const primary = grouped.get(key);
        const offers = [...offersOf(primary), ...offersOf(product)];
        primary.offers = offers;
        const best = offers.find(offer => canDisplayPrice(offer));
        if (best) {
          primary.merchant = best.merchant || primary.merchant;
          primary.url = best.url || primary.url;
          primary.price = best.price; primary.price_eur = best.price_eur;
        }
      });

      const knownAsins = new Set(products
        .map(product => String(product.asin || '').trim().toUpperCase()).filter(Boolean));
      amazonProducts(knownAsins).forEach(product => products.push(product));

      // Remove server-rendered cards for products no longer active in
      // Supabase: the HTML fallback may contain stale products.
      const allowedIds = new Set(products.map(product => String(product.id)));
      grid.querySelectorAll('.product').forEach(card => {
        if (!allowedIds.has(String(card.dataset.productId || ''))) card.remove();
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
            : (staticDescription || product.description || englishDescription(product, name)));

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
          image.alt = isIllustrativeVisual(product)
            ? name + ' — illustrative visual, not an actual product photo' : name;
          ensureIllustrativeBadge(image, product);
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
        renderPrice(price, card, product);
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
        renderOffers(info, product);
        addAffiliateLabel(info, product);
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
        grid.append(buildCard(product));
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
      if (grid.querySelector('.product')) {
        // Static feed cards plus the Amazon selections are already on the
        // page; keep them shoppable instead of claiming an empty catalogue.
        if (typeof window.updateProducts === 'function') window.updateProducts();
        else if (resultCount) {
          const total = grid.querySelectorAll('.product').length;
          resultCount.textContent = total + (lang === 'it' ? ' prodotti' : ' products');
        }
        console.warn('AKINI catalogue refresh failed; showing static and Amazon cards:', error);
        return;
      }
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
  renderAmazonCardsNow();
  if (config?.url && config?.publishableKey) render();
})();
