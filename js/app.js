/* Boot */
(function () {
  'use strict';
  // Access-code gate. The code is stored only as a hash. This is a privacy
  // screen, not real security: the site's files are public.
  const LOCK_HASH = 'a42b4f9677d1d82336f2b2547cde3b1fe647a20579d8e02773c29db9a63d451e';
  const LOCK_KEY = 'kabaddi-unlocked';
  const isUnlocked = () => {
    try { return localStorage.getItem(LOCK_KEY) === LOCK_HASH; } catch (e) { return false; }
  };
  async function hash(code) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('kabaddi:' + code));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function showLock() {
    const app = document.getElementById('app');
    let code = '';
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
    app.innerHTML = '<div class="lock"><div class="lock-card">' +
      '<div class="lock-logo">🤼</div><h1>Kabaddi Scorer</h1><p class="muted">Enter access code</p>' +
      '<div class="lock-dots">' + '<span></span>'.repeat(4) + '</div>' +
      '<div class="lock-msg" aria-live="polite"></div>' +
      '<div class="lock-pad">' + keys.map((k) => k ? '<button type="button" data-k="' + k + '"' + (k === '⌫' ? ' aria-label="Delete"' : '') + '>' + k + '</button>' : '<span></span>').join('') + '</div>' +
      '</div></div>';
    const dots = app.querySelectorAll('.lock-dots span');
    const msg = app.querySelector('.lock-msg');
    const card = app.querySelector('.lock-card');
    const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < code.length));
    async function press(k) {
      if (k === '⌫') code = code.slice(0, -1);
      else if (code.length < 4) code += k;
      msg.textContent = '';
      paint();
      if (code.length === 4) {
        if ((await hash(code)) === LOCK_HASH) {
          try { localStorage.setItem(LOCK_KEY, LOCK_HASH); } catch (e) {}
          document.removeEventListener('keydown', onKey);
          boot();
        } else {
          msg.textContent = 'Wrong code, try again';
          card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
          if (navigator.vibrate) navigator.vibrate(120);
          code = '';
          setTimeout(paint, 250);
        }
      }
    }
    app.querySelector('.lock-pad').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (b) press(b.dataset.k);
    });
    function onKey(e) {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('⌫');
    }
    document.addEventListener('keydown', onKey);
  }

  function boot() {
  window.addEventListener('hashchange', () => {
    UI.closeModal();
    UI.render();
  });
  UI.render();

  // keep data safe when the tab is hidden/closed
  window.addEventListener('pagehide', () => Store.save());
  }

  Store.load();
  UI.applyTheme();
  if (isUnlocked()) boot();
  else showLock();

  // offline support when served over http(s)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/localhost|127\.0\.0\.1/.test(location.hostname)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
