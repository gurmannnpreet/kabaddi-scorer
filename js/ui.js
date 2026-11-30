/* UI helpers: escaping, router, actions, modals, toasts, sounds */
(function () {
  'use strict';

  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const UI = {
    esc,
    views: {},
    actions: {},
    route: { name: 'home', params: [] },
    current: null,

    /* ----- router ----- */
    go(hash) {
      if (location.hash === hash) this.render();
      else location.hash = hash;
    },
    parse() {
      const h = location.hash.replace(/^#\/?/, '');
      const parts = h.split('/').filter(Boolean).map(decodeURIComponent);
      return { name: parts[0] || 'home', params: parts.slice(1) };
    },
    render() {
      const r = this.parse();
      const prevName = this.route.name + '/' + this.route.params.join('/');
      this.route = r;
      const view = this.views[r.name] || this.views.home;
      if (this.current && this.current !== view && this.current.leave) this.current.leave();
      this.current = view;
      const app = document.getElementById('app');
      const keepScroll = prevName === r.name + '/' + r.params.join('/');
      const y = window.scrollY;
      app.innerHTML = view.render(...r.params);
      document.body.dataset.view = r.name;
      if (view.after) view.after(...r.params);
      window.scrollTo(0, keepScroll ? y : 0);
    },
    refresh() {
      const y = window.scrollY;
      const view = this.current;
      if (!view) return this.render();
      const app = document.getElementById('app');
      app.innerHTML = view.render(...this.route.params);
      if (view.after) view.after(...this.route.params);
      window.scrollTo(0, y);
    },

    /* ----- toasts & banners ----- */
    toast(msg, kind, ms) {
      const box = document.getElementById('toasts');
      const el = document.createElement('div');
      el.className = 'toast ' + (kind || '');
      el.innerHTML = msg;
      box.appendChild(el);
      setTimeout(() => el.classList.add('hide'), ms || 2200);
      setTimeout(() => el.remove(), (ms || 2200) + 400);
    },
    banner(text, color) {
      const el = document.createElement('div');
      el.className = 'banner';
      el.style.setProperty('--bc', color || '#e85d04');
      el.innerHTML = '<span>' + text + '</span>';
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1900);
    },

    /* ----- modal ----- */
    modal(html, opts) {
      opts = opts || {};
      this.closeModal();
      const wrap = document.createElement('div');
      wrap.className = 'modal-wrap';
      wrap.id = 'modal';
      wrap.innerHTML = '<div class="modal ' + (opts.cls || '') + '" role="dialog">' + html + '</div>';
      wrap.addEventListener('click', (e) => {
        if (e.target === wrap && !opts.sticky) this.closeModal();
      });
      document.body.appendChild(wrap);
      document.body.classList.add('modal-open');
      this._modalOpts = opts;
      if (opts.onMount) opts.onMount(wrap.querySelector('.modal'));
      const f = wrap.querySelector('[autofocus]');
      if (f) setTimeout(() => f.focus(), 30);
      return wrap.querySelector('.modal');
    },
    closeModal() {
      const m = document.getElementById('modal');
      if (m) m.remove();
      document.body.classList.remove('modal-open');
      if (this._modalOpts && this._modalOpts.onClose) {
        const f = this._modalOpts.onClose;
        this._modalOpts = null;
        f();
      }
    },
    confirm(title, body, okLabel, danger) {
      return new Promise((resolve) => {
        let done = false;
        const m = this.modal(
          '<h2>' + title + '</h2>' + (body ? '<p class="muted">' + body + '</p>' : '') +
            '<div class="modal-actions"><button class="btn ghost" data-x="no">Cancel</button>' +
            '<button class="btn ' + (danger ? 'danger' : 'primary') + '" data-x="yes" autofocus>' + (okLabel || 'OK') + '</button></div>',
          { onClose: () => !done && resolve(false) }
        );
        m.addEventListener('click', (e) => {
          const b = e.target.closest('[data-x]');
          if (!b) return;
          done = true;
          this.closeModal();
          resolve(b.dataset.x === 'yes');
        });
      });
    },
    prompt(title, value, opts) {
      opts = opts || {};
      return new Promise((resolve) => {
        let done = false;
        const m = this.modal(
          '<h2>' + title + '</h2><form data-x="form"><input class="input big" name="v" value="' + esc(value || '') + '" placeholder="' +
            esc(opts.placeholder || '') + '" ' + (opts.type ? 'type="' + opts.type + '"' : '') + ' autofocus autocomplete="off">' +
            '<div class="modal-actions"><button type="button" class="btn ghost" data-x="no">Cancel</button>' +
            '<button class="btn primary">' + (opts.ok || 'Save') + '</button></div></form>',
          { onClose: () => !done && resolve(null) }
        );
        const form = m.querySelector('form');
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          done = true;
          const v = form.v.value;
          this.closeModal();
          resolve(v);
        });
        m.querySelector('[data-x="no"]').addEventListener('click', () => {
          done = true;
          this.closeModal();
          resolve(null);
        });
        const inp = form.v;
        setTimeout(() => inp.select && inp.select(), 40);
      });
    },

    /* ----- sound / vibration ----- */
    beep(freq, ms, times) {
      try {
        if (Store.data.settings.sound === false) return;
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        this._ac = this._ac || new Ctx();
        const ac = this._ac;
        times = times || 1;
        for (let k = 0; k < times; k++) {
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.frequency.value = freq || 880;
          o.connect(g);
          g.connect(ac.destination);
          const t0 = ac.currentTime + k * ((ms || 150) / 1000 + 0.08);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + (ms || 150) / 1000);
          o.start(t0);
          o.stop(t0 + (ms || 150) / 1000 + 0.02);
        }
      } catch (_) {}
    },
    buzz(ms) {
      try {
        navigator.vibrate && navigator.vibrate(ms || 30);
      } catch (_) {}
    },

    download(filename, text, type) {
      const blob = new Blob([text], { type: type || 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 500);
    },

    fmtClock(ms) {
      ms = Math.max(0, ms);
      const s = Math.ceil(ms / 1000);
      return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    },
    fmtDate(ts) {
      if (!ts) return '';
      const d = new Date(ts);
      return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    },
    teamDot(id, size) {
      return '<span class="dot" style="background:' + Store.teamColor(id) + (size ? ';width:' + size + 'px;height:' + size + 'px' : '') + '"></span>';
    },
    icon(name) {
      return ICONS[name] || '';
    },
  };

  const ICONS = {
    back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/></svg>',
    swap: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 16V4M3 8l4-4 4 4M17 8v12M21 16l-4 4-4-4"/></svg>',
    card: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="6" y="3" width="12" height="18" rx="2"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    list: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    more: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    arrows: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z"/><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3"/></svg>',
    users: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 016-6h2a6 6 0 016 6v1"/><path d="M16 4a4 4 0 010 8M22 21v-1a6 6 0 00-4-5.6"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>',
    save: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
    gear: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
    print: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
    flag: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4M4 4h13l-2 4 2 4H4"/></svg>',
    whistle: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="14" r="6"/><path d="M13 9l8-4v4l-6 3"/></svg>',
  };

  /* ----- global delegated events ----- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = UI.actions[el.dataset.act];
    if (fn) {
      e.preventDefault();
      fn(el, e);
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const fn = UI.actions[el.dataset.change];
    if (fn) fn(el, e);
  });
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-input]');
    if (!el) return;
    const fn = UI.actions[el.dataset.input];
    if (fn) fn(el, e);
  });
  document.addEventListener('submit', (e) => {
    const el = e.target.closest('[data-submit]');
    if (!el) return;
    e.preventDefault();
    const fn = UI.actions[el.dataset.submit];
    if (fn) fn(el, e);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('modal')) UI.closeModal();
  });

  /** Two big buttons to pick the kabaddi style (PKL mat or Punjab circle). */
  UI.styleSeg = (cur, act, extra) =>
    '<div class="field"><label>Kabaddi style</label><div class="style-pick">' +
    [['pkl', '🟦', 'PKL / mat style', '7 a side · outs & revivals · bonus, all-outs'],
      ['circle', '⭕', 'Punjab circle style', '8 a side · 1 raider vs 1 stopper · 1 point per raid']]
      .map(([v, i, t, sub]) => '<button type="button" class="style-btn' + ((cur || 'pkl') === v ? ' on' : '') + '" data-act="' + act + '" data-v="' + v + '"' + (extra || '') + '><span class="sb-i">' + i + '</span><b>' + t + '</b><small>' + sub + '</small></button>')
      .join('') + '</div></div>';

  window.UI = UI;
  window.esc = esc;
})();
