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
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else { apply(); }
})();
