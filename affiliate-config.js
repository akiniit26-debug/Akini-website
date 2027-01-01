/* AKINI affiliate configuration. Public tracking IDs only — never put
   passwords or API credentials in this file. */
(() => {
  'use strict';
  const amazon = {
    trackingId: 'akiniit26-21',
    marketplace: 'https://www.amazon.it',
    searchUrl(query) {
      return this.marketplace + '/s?k=' + encodeURIComponent(query) +
        '&tag=' + encodeURIComponent(this.trackingId);
    },
    productUrl(asin) {
      return this.marketplace + '/dp/' + encodeURIComponent(asin) +
        '?tag=' + encodeURIComponent(this.trackingId);
    },
    homeUrl() {
      return this.marketplace + '/?tag=' + encodeURIComponent(this.trackingId);
    }
  };
  window.AKINI_AFFILIATES = { amazon };
  const apply = () => {
    document.querySelectorAll('a[data-amazon-search]').forEach(link => {
      link.href = amazon.searchUrl(link.dataset.amazonSearch);
      link.rel = 'sponsored nofollow noopener';
      link.target = '_blank';
    });
    document.querySelectorAll('a[data-amazon-asin]').forEach(link => {
      link.href = amazon.productUrl(link.dataset.amazonAsin);
      link.rel = 'sponsored nofollow noopener';
      link.target = '_blank';
    });
    document.querySelectorAll('a[data-amazon-home]').forEach(link => {
      link.href = amazon.homeUrl();
      link.rel = 'sponsored nofollow noopener';
      link.target = '_blank';
    });
    // Safety net: no Amazon.it link on the site may leave untagged.
    document.querySelectorAll('a[href*="amazon.it"]').forEach(link => {
      try {
        const url = new URL(link.href);
        if (!/(^|\.)amazon\.it$/i.test(url.hostname)) return;
        if (url.searchParams.get('tag') !== amazon.trackingId) {
          url.searchParams.set('tag', amazon.trackingId);
          link.href = url.toString();
        }
        link.rel = 'sponsored nofollow noopener';
        link.target = '_blank';
      } catch { /* leave malformed links untouched */ }
    });
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else { apply(); }
})();
