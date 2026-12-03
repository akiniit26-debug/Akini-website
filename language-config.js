/* AKINI language registry: English and Italian only. */
(() => {
  document.documentElement.dataset.languageConfig = 'started';
  'use strict';
  const languages = [
    { code: 'en', name: 'English', locale: 'en', path: '/', enabled: true },
    { code: 'it', name: 'Italiano', locale: 'it-IT', path: 'index-it.html', enabled: true }
  ];
  // Keep every language in alphabetical order by its displayed native name.
  languages.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  window.AKINI_LANGUAGES = Object.freeze(languages.map(item => Object.freeze(item)));

  // Correct shared interface copy that was left untranslated or copied from another locale.
  const copy = {
it:["Vai al contenuto","Si applicano le condizioni di spedizione del rivenditore","Il pagamento avviene sul sito del rivenditore","Contatta AKINI","Menu","Animali felici, una vita più felice!","Scopri prodotti utili","Confronta le opzioni dei rivenditori","Acquista direttamente dai rivenditori"]
  };
  const code = (document.documentElement.lang || 'en').slice(0,2);
  // The English homepage template accidentally retained a Danish skip-link label.
  if (code === 'en') {
    const skipLink = document.querySelector('.skip-link');
    if (skipLink && skipLink.textContent.trim() === 'Gå til indhold') skipLink.textContent = 'Skip to content';
  }
  const words = copy[code];
  if (words) {
    const source = [
      "Gå til indhold","Retailer shipping terms apply","Se aplican las condiciones del vendedor",
      "Checkout on retailer sites","Contact AKINI","☰ Menu","Happy Pets,\nHappier You!",
      "Happy pets,","Happier you!","Explore useful finds","Discover useful finds",
      "Compare retailer options","Shop directly with retailers"
    ];
    const replacements = new Map([
      [source[0],words[0]],[source[1],words[1]],[source[2],words[1]],
      [source[3],words[2]],[source[4],words[3]],["☰ Menu","☰ "+words[4]],
      ["Happy Pets,\nHappier You!",words[5]],["Happy pets,",words[5].split(/[!,]/)[0]],["Happy Pets,",words[5].split(/[!,]/)[0]],
      ["Happier you!",words[5]],["Happier You!",words[5]],["✔ Explore useful finds","✔ "+words[6]],
      ["✔ Discover useful finds","✔ "+words[6]],["Explore useful finds",words[6]],
      ["Discover useful finds",words[6]],["✔ Compare retailer options","✔ "+words[7]],
      ["Compare retailer options",words[7]],["✔ Shop directly with retailers","✔ "+words[8]],
      ["Shop directly with retailers",words[8]],["Se aplican las condiciones del vendedor",words[1]]
    ]);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const value = node.nodeValue.trim();
      if (replacements.has(value)) node.nodeValue = node.nodeValue.replace(value,replacements.get(value));
      else for (const [from,to] of replacements) { if (from && node.nodeValue.includes(from)) node.nodeValue = node.nodeValue.replace(from,to); }
    }
    document.querySelectorAll('[aria-label],[placeholder]').forEach(el => {
      for (const attr of ['aria-label','placeholder']) {
        const value = el.getAttribute(attr);
        if (value === 'Choose website language') el.setAttribute(attr,code==='en'?'Choose website language':'');
        if (value === 'Search products') el.setAttribute(attr,words[6]);
      }
    });
  }


  // Localize visible shared homepage controls and merchandising copy.
  const ui = {
it:["Vai al contenuto","Si applicano le condizioni di spedizione del rivenditore","Il pagamento avviene sul sito del rivenditore","Contatta AKINI","Menu","Prodotti per animali, casa e stile di vita!","Animali felici, una vita più felice!","Scopri prodotti utili","Confronta le opzioni dei rivenditori","Acquista direttamente dai rivenditori","Animali","Casa","Stile di vita"]
  };
  const localeCopy = ui[code];
  if (localeCopy) {
    const skip = document.querySelector('.skip-link');
    if (skip) skip.textContent = localeCopy[0];
    const bar = document.querySelector('.topbar');
    if (bar) bar.textContent = '🚚 ' + localeCopy[1] + '  🛡 ' + localeCopy[2] + '  🎧 ' + localeCopy[3];
    const menu = document.querySelector('.mobile-menu-toggle');
    if (menu && !menu.getAttribute('aria-expanded') || (menu && menu.getAttribute('aria-expanded') === 'false')) menu.textContent = '☰ ' + localeCopy[4];
    const heroTitle = document.querySelector('.hero-copy h1');
    if (heroTitle) heroTitle.textContent = localeCopy[5];
    const heroStrong = document.querySelector('.hero-aside strong');
    if (heroStrong) heroStrong.textContent = localeCopy[6];
    const heroPoints = document.querySelector('.hero-aside p');
    if (heroPoints) heroPoints.innerHTML = '<span>✔</span> ' + localeCopy[7] + '<br><span>✔</span> ' + localeCopy[8] + '<br><span>✔</span> ' + localeCopy[9];
    document.querySelectorAll('.category').forEach((card, i) => {
      const label = card.querySelectorAll('span')[1];
      if (label && i < 3) label.firstChild.textContent = localeCopy[10+i] + ' ';
    });
  }


  // Complete the most visible category, filter, preview and footer labels per locale.
  const more = {
it:["Cibo, giochi e accessori","Arredo, cucina e casa","Moda, benessere e altro","Tutti i prodotti","Animali","Gatti","Casa","Stile di vita","Esempio","Solo anteprima","Nessun prodotto trovato. Prova un'altra ricerca.","Spedizione","Si applicano le condizioni del rivenditore","Pagamento al rivenditore","Contatti","Resi","Si applicano le politiche del rivenditore","Anteprima prodotti"]
  };
  const moreCopy = more[code];
  if (moreCopy) {
    const cats = document.querySelectorAll('.category');
    cats.forEach((card,i) => { const small=card.querySelector('small'); if(small) small.textContent=moreCopy[i]; });
    const heading=document.querySelector('.section-title'); if(heading) heading.textContent=moreCopy[17] + ' · ' + moreCopy[9];
    const filters=document.querySelectorAll('.filters button');
    const filterLabels=[moreCopy[3],moreCopy[4],moreCopy[5],moreCopy[6],moreCopy[7]];
    filters.forEach((b,i)=>{if(filterLabels[i]) b.textContent=filterLabels[i];});
    document.querySelectorAll('.product .discount').forEach(el=>{if(el.textContent.trim()) el.textContent=moreCopy[8];});
    document.querySelectorAll('.product .visit').forEach(el=>el.textContent=moreCopy[9]);
    const empty=document.querySelector('.empty'); if(empty) empty.textContent=moreCopy[10];
    const benefits=document.querySelectorAll('.benefits > div');
    const benefitLabels=[[moreCopy[11],moreCopy[12]],[moreCopy[13],moreCopy[14]],[moreCopy[15],moreCopy[16]],[moreCopy[16],moreCopy[12]]];
    benefits.forEach((el,i)=>{if(benefitLabels[i]){const icon=el.querySelector('b');el.textContent='';if(icon)el.appendChild(icon);el.append(' '+benefitLabels[i][0]);const small=document.createElement('small');small.textContent=benefitLabels[i][1];el.appendChild(small);}});
  }


  // Product names and remaining visible homepage copy.
  const productCopy = {
it:["Cuccia comoda per animali","Guinzaglio estensibile per cani","Ciotola in acciaio inox","Gioco resistente per cani","Tiragraffi per gatti","Arredo moderno per la casa","Borsa da tutti i giorni","Home","Offerte","Chi siamo","Guide","Contatti","Aggiungi al carrello","Aggiunto","Carrello","Lista dei desideri","Chiudi","Continua gli acquisti","La tua lista dei desideri è vuota.","AKINI è un sito di affiliazione per la scoperta di prodotti. Non vendiamo né spediamo prodotti e non gestiamo ordini o pagamenti. Se acquisti tramite un link, potremmo ricevere una commissione senza costi aggiuntivi per te. Prezzi e disponibilità possono cambiare: verifica i dettagli sul sito del rivenditore."]
  };
  const pc = productCopy[code];
  if (pc) {
    // Keep catalogue product names from the actual product data; only localize controls.
    document.querySelectorAll('.product').forEach(card => {
      const heading = card.querySelector('h3');
      const image = card.querySelector('img');
      if (heading && image) image.alt = heading.textContent.trim();
      const save = card.querySelector('.save');
      if (save) save.setAttribute('aria-label', pc[15] + ' ' + (heading ? heading.textContent : ''));
    });
    const nav=document.querySelectorAll('#siteNav a');
    const navMap=[pc[7],(localeCopy&&localeCopy[10])||pc[7],(localeCopy&&localeCopy[11])||pc[7],(localeCopy&&localeCopy[12])||pc[7],pc[8],pc[9],pc[10],pc[11]];
    nav.forEach((a,i)=>{if(navMap[i]){const icon=(a.textContent.match(/^[^A-Za-zА-Яа-яÀ-ÿΑ-ωĀ-ž]+/)||[''])[0];a.textContent=icon+' '+navMap[i]+(a.dataset.category?'⌄':'');}});
    const disclosure=document.querySelector('#affiliate-note');
    if(disclosure) disclosure.textContent=pc[19];
    const cartTitle=document.querySelector('#cartDialogTitle'); if(cartTitle) cartTitle.textContent=pc[14];
    const wishTitle=document.querySelector('#wishlistDialogTitle'); if(wishTitle) wishTitle.textContent=pc[15];
    document.querySelectorAll('#cartDialog button').forEach(b=>b.textContent=pc[17]);
    document.querySelectorAll('#wishlistDialog button').forEach(b=>b.textContent=pc[16]);
    window.AKINI_PRODUCT_COPY={addCart:pc[12],added:pc[13],cart:pc[14],wishlist:pc[15],close:pc[16],continueShopping:pc[17],emptyWishlist:pc[18]};
    const search=document.getElementById('searchInput'); if(search) search.placeholder=(localeCopy&&localeCopy[7])||pc[10];
    document.querySelectorAll('.footer > div').forEach((el,i)=>{if(i===1){const strong=el.querySelector('strong');if(strong)strong.textContent=pc[9];} if(i===2){const strong=el.querySelector('strong');if(strong)strong.textContent=pc[10];}});
    document.querySelectorAll('.add-cart').forEach(b=>b.textContent='+ '+pc[12]);
  }

  // Final pass: translate remaining fixed homepage labels that were previously left in English.
  if (localeCopy && moreCopy && pc) {
    const fixedText = new Map([
      ['Wishlist', pc[15]],
      ['Product Ideas · Preview Only', moreCopy[17] + ' · ' + moreCopy[9]],
      ['All', moreCopy[3]],
      ['Demo', moreCopy[8]],
      ['(demo)', ''],
      ['Preview only', moreCopy[9]],
      ['Explore Buying Guides →', localeCopy[7] + ' →'],
      ['Shipping', moreCopy[11]],
      ['Retailer terms apply', moreCopy[12]],
      ['Retailer Checkout', moreCopy[13]],
      ['Payments handled by retailer', moreCopy[14]],
      ['Returns', moreCopy[15]],
      ['Retailer policies apply', moreCopy[16]],
      ['Product preview:', moreCopy[17]],
      ['Questions and feedback', moreCopy[14]],
      ['Affiliate Disclosure', pc[9]],
      ['Buying Guides', pc[10]],
      ['About', pc[9]],
      ['Information', pc[10]]
    ]);
    document.querySelectorAll('body *').forEach(el => {
      if (el.children.length === 0) {
        const value = (el.textContent || '').trim();
        if (fixedText.has(value)) el.textContent = fixedText.get(value);
      }
    });
    const heroTitle = document.querySelector('.hero-copy h1');
    if (heroTitle) heroTitle.textContent = localeCopy[5];
    const wishlistButton = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Wishlist');
    if (wishlistButton) wishlistButton.textContent = pc[15];
    const cartTitle = document.querySelector('#cartDialogTitle');
    if (cartTitle) cartTitle.textContent = pc[14];
    const wishTitle = document.querySelector('#wishlistDialogTitle');
    if (wishTitle) wishTitle.textContent = pc[15];
  }

  let selector = document.getElementById('lang');
  // Some localized HTML files may omit the native selector after translation/build edits.
  // Recreate it from the canonical registry instead of leaving the whole language picker absent.
  if (!selector) {
    const host = document.querySelector('.topbar > div:last-child') || document.querySelector('.topbar');
    if (!host) {
      document.documentElement.dataset.languageConfig = 'no-language-host';
      return;
    }
    selector = document.createElement('select');
    selector.id = 'lang';
    selector.setAttribute('aria-label', 'Choose website language');
    selector.setAttribute('title', 'Choose website language');
    host.append(document.createTextNode(' '), selector);
  }
  const current = document.documentElement.lang || 'en';
  selector.replaceChildren();
  languages.forEach(item => {
    const option = document.createElement('option');
    option.value = item.code; option.textContent = item.name;
    option.selected = item.code === current; selector.appendChild(option);
  });
  selector.addEventListener('change', event => {
    const selected = languages.find(item => item.code === event.target.value);
    if (selected) window.location.assign(selected.code === 'en' ? '/' : '/' + selected.path);
  });

  // Searchable language picker: visitors can type a language name instead of scrolling.
  const picker = document.createElement('div');
  picker.className = 'akini-language-picker';
  picker.innerHTML = '<button type="button" class="akini-language-trigger" aria-expanded="false" aria-controls="akini-language-panel"></button><div class="akini-language-panel" id="akini-language-panel" hidden><input type="search" class="akini-language-search" placeholder="Search languages..." aria-label="Search languages"><div class="akini-language-options" role="listbox"></div></div>';
  selector.insertAdjacentElement('afterend', picker);
  const trigger = picker.querySelector('.akini-language-trigger');
  const panel = picker.querySelector('.akini-language-panel');
  const search = picker.querySelector('.akini-language-search');
  const options = picker.querySelector('.akini-language-options');
  const activeLanguage = languages.find(item => item.code === current) || languages[0];
  trigger.textContent = activeLanguage.name + ' ▾';
  const style = document.createElement('style');
  style.textContent = '.akini-language-picker{position:relative;display:inline-block;vertical-align:middle}.akini-language-trigger{border:0;background:transparent;color:#fff;font:inherit;font-weight:700;cursor:pointer;padding:8px 5px}.akini-language-panel{position:absolute;right:0;top:100%;z-index:1000;width:230px;padding:9px;background:#fff;border:1px solid #d9dee8;border-radius:10px;box-shadow:0 8px 24px #0003;color:#172033}.akini-language-panel[hidden]{display:none}.akini-language-search{box-sizing:border-box;width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:7px;font:inherit;color:#172033;background:#fff}.akini-language-options{max-height:260px;overflow-y:auto;margin-top:6px}.akini-language-option{display:block;width:100%;text-align:left;padding:8px 10px;border:0;border-radius:6px;background:#fff;color:#172033;font:inherit;cursor:pointer}.akini-language-option:hover,.akini-language-option:focus{background:#eef2f7}.akini-language-empty{padding:9px;color:#64748b;font-size:13px}';
  document.head.appendChild(style);
  function renderLanguageOptions(query='') {
    options.replaceChildren();
    const matches = languages.filter(item => item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) || item.code.toLowerCase().includes(query.trim().toLowerCase()));
    if (!matches.length) { const empty = document.createElement('div'); empty.className='akini-language-empty'; empty.textContent='No languages found'; options.append(empty); return; }
    matches.forEach(item => {
      const option = document.createElement('button');
      option.type='button'; option.className='akini-language-option'; option.setAttribute('role','option');
      option.textContent=item.name; option.addEventListener('click', () => { selector.value=item.code; selector.dispatchEvent(new Event('change')); });
      options.append(option);
    });
  }
  renderLanguageOptions();
  trigger.addEventListener('click', () => {
    const open = panel.hidden; panel.hidden = !open; trigger.setAttribute('aria-expanded', String(open));
    if (open) { search.value=''; renderLanguageOptions(); search.focus(); }
  });
  search.addEventListener('input', () => renderLanguageOptions(search.value));
  document.addEventListener('click', event => { if (!picker.contains(event.target)) { panel.hidden=true; trigger.setAttribute('aria-expanded','false'); } });
  // Hide the native fallback only after the searchable picker is fully initialized.
  // If any earlier step fails, the visitor still has a working language selector.
  selector.hidden = true;
  document.documentElement.dataset.languageConfig = 'initialized';
})();
