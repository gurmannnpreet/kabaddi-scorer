/* Boot */
(function () {
  'use strict';
  Store.load();
  UI.applyTheme();
  window.addEventListener('hashchange', () => {
    UI.closeModal();
    UI.render();
  });
  UI.render();

  // keep data safe when the tab is hidden/closed
  window.addEventListener('pagehide', () => Store.save());

  // offline support when served over http(s)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/localhost|127\.0\.0\.1/.test(location.hostname)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
