/* Match setup, live scoring, scorecard */
(function () {
  'use strict';
  const { esc } = UI;
  const A = UI.actions;
  const opp = KEngine.opp;

  function getMatch(id) {
    return Store.data.matches[id];
  }
  function tourOf(m) {
    return m.tournamentId ? Store.data.tournaments[m.tournamentId] : null;
  }
  function isKnockout(m) {
    const t = tourOf(m);
    if (!t) return false;
    if (t.settings && t.settings.leagueTiebreak) return true; // e.g. PKL 2025: every tie goes to a tie-breaker
    const st = t.stages.find((s) => s.id === m.stageId);
    return !!st && st.type === 'knockout';
  }
  function backHref(m) {
    return m.tournamentId ? '#/t/' + m.tournamentId + '/matches' : '#/';
  }
  function sideTeam(m, s) {
    return m['team' + s];
  }

  /* ================= SETUP ================= */
  let SU = null;
  function initSetup(m) {
    const t = tourOf(m);
    const cfg = Object.assign({}, KEngine.DEFAULT_CONFIG, (t && t.settings.matchConfig) || {}, m.config || {});
    SU = { id: m.id, firstRaid: null, cfg, A: lineupFor(m.teamA, cfg), B: lineupFor(m.teamB, cfg) };
  }
  function lineupFor(teamId, cfg) {
    const t = Store.team(teamId);
    const ids = t ? t.players.map((p) => p.id) : [];
    const n = cfg.playersOnMat;
    return { starters: ids.slice(0, n), subs: ids.slice(n, n + cfg.maxSubs) };
  }

  UI.views.m = {
    render(id, sub) {
      const m = getMatch(id);
      if (!m) return UI.topbar('Match not found', '#/') + '<main class="wrap"><p>Match not found.</p></main>';
      if (sub === 'summary') return renderSummary(m);
      if (sub === 'setup' || m.status === 'scheduled') {
        if (m.status !== 'scheduled') {
          location.replace('#/m/' + id);
          return '';
        }
        return renderSetup(m);
      }
      if (m.status === 'completed') return renderSummary(m);
      return renderLive(m);
    },
    after(id, sub) {
      const m = getMatch(id);
      if (m && m.status === 'live' && sub !== 'summary') startTicker(m);
      else stopTicker();
    },
    leave() {
      stopTicker();
      releaseWakeLock();
    },
  };

  function renderSetup(m) {
    if (!m.teamA || !m.teamB) {
      return UI.topbar('Match', backHref(m)) + '<main class="wrap"><div class="empty"><p>Teams for this match are not decided yet.</p><p class="muted">They fill in automatically when earlier matches finish.</p></div></main>';
    }
    if (!SU || SU.id !== m.id) initSetup(m);
    // drop players removed from roster
    ['A', 'B'].forEach((s) => {
      const t = Store.team(sideTeam(m, s));
      const ok = new Set(t.players.map((p) => p.id));
      SU[s].starters = SU[s].starters.filter((p) => ok.has(p));
      SU[s].subs = SU[s].subs.filter((p) => ok.has(p));
    });
    let h = UI.topbar('Match setup', backHref(m));
    h += '<main class="wrap">';
    h += '<div class="setup-title"><span>' + esc(m.code) + (m.round ? ' · ' + esc(m.round) : '') + '</span></div>';
    h += '<section class="card">' + UI.styleSeg(SU.cfg.style, 'suStyle', '') + '</section>';
    h += '<div class="setup-grid">';
    ['A', 'B'].forEach((s) => {
      const t = Store.team(sideTeam(m, s));
      const L = SU[s];
      const others = t.players.filter((p) => !L.starters.includes(p.id) && !L.subs.includes(p.id));
      const chip = (p, kind) =>
        '<button class="pchip ' + kind + '" data-act="suTap" data-s="' + s + '" data-pid="' + p.id + '" style="--tc:' + t.color + '"><b>' + esc(p.number) + '</b><span>' + esc(p.name) + '</span>' + (p.role !== 'all' ? '<i>' + (p.role === 'raider' ? 'R' : 'D') + '</i>' : '') + '</button>';
      const byId = (id) => t.players.find((p) => p.id === id);
      h += '<section class="card setup-team" style="--tc:' + t.color + '">' +
        '<div class="st-head"><span class="team-badge" style="background:' + t.color + '">' + esc(t.short || Store.makeShort(t.name)) + '</span><h2>' + esc(t.name) + '</h2></div>';
      const N = SU.cfg.playersOnMat;
      h += '<div class="st-label">Starting ' + N + (KEngine.isCircle(SU.cfg) ? ' in the circle' : ' on mat') + ' <span class="pill ' + (L.starters.length === N ? 'ok' : 'warnp') + '">' + L.starters.length + '/' + N + '</span></div><div class="pchips">' +
        (L.starters.length ? L.starters.map((id) => chip(byId(id), 'starter')).join('') : '<p class="muted small">Tap players below to add.</p>') + '</div>';
      h += '<div class="st-label">Substitutes <span class="pill">' + L.subs.length + '/' + SU.cfg.maxSubs + '</span></div><div class="pchips">' +
        (L.subs.length ? L.subs.map((id) => chip(byId(id), 'sub')).join('') : '<p class="muted small">None</p>') + '</div>';
      if (others.length) h += '<div class="st-label">Not playing</div><div class="pchips">' + others.map((p) => chip(p, 'none')).join('') + '</div>';
      h += '<div class="row-wrap mt"><button class="btn sm" data-act="suAddPlayer" data-s="' + s + '">' + UI.icon('plus') + ' Add player</button>' +
        (t.players.length === 0 ? '<button class="btn sm" data-act="suNumbered" data-s="' + s + '">Add 12 numbered players</button>' : '') + '</div>';
      h += '<p class="muted small">Tap a player to move: Starting ' + N + ' → Subs → Not playing.</p></section>';
    });
    h += '</div>';

    h += '<section class="card"><h2>Toss — who raids first?</h2><div class="toss">';
    ['A', 'B'].forEach((s) => {
      const id = sideTeam(m, s);
      h += '<button class="toss-btn' + (SU.firstRaid === s ? ' on' : '') + '" data-act="suToss" data-s="' + s + '" style="--tc:' + Store.teamColor(id) + '">' + esc(Store.teamName(id)) + '<small>raids first</small></button>';
    });
    h += '</div>';
    const circ = KEngine.isCircle(SU.cfg);
    h += '<details class="mt"><summary>Match rules (' + SU.cfg.halfMinutes + ' min halves, ' + SU.cfg.raidSeconds + ' sec raids)</summary><div class="grid3 mt">' +
      suNum('Minutes per half', 'halfMinutes') + suNum('Raid time (sec)', 'raidSeconds') + suNum(circ ? 'Players in circle' : 'Players on mat', 'playersOnMat') +
      suNum('Max substitutions', 'maxSubs') + (circ ? '' : suNum('All-out bonus', 'allOutPoints') + suNum('Do-or-die after empty raids', 'doOrDieAfter')) +
      '</div></details></section>';
    h += '<div class="sticky-cta"><button class="btn primary xl" data-act="suStart">▶ Start match</button></div>';
    h += '</main>';
    return h;
  }
  function suNum(label, k) {
    return '<div class="field"><label>' + label + '</label><input class="input" type="number" min="0" inputmode="numeric" value="' + SU.cfg[k] + '" data-change="suCfg" data-k="' + k + '"></div>';
  }
  A.suCfg = (el) => (SU.cfg[el.dataset.k] = Math.max(0, Number(el.value) || 0));
  A.suStyle = (el) => {
    const m = getMatch(SU.id);
    const keep = { halfMinutes: SU.cfg.halfMinutes, raidSeconds: SU.cfg.raidSeconds };
    SU.cfg = Object.assign({}, KEngine.DEFAULT_CONFIG, el.dataset.v === 'circle' ? KEngine.CIRCLE_CONFIG : { style: 'pkl' }, keep);
    SU.A = lineupFor(m.teamA, SU.cfg);
    SU.B = lineupFor(m.teamB, SU.cfg);
    UI.refresh();
  };
  A.suTap = (el) => {
    const L = SU[el.dataset.s];
    const pid = el.dataset.pid;
    if (L.starters.includes(pid)) {
      L.starters = L.starters.filter((x) => x !== pid);
      L.subs.push(pid);
    } else if (L.subs.includes(pid)) {
      L.subs = L.subs.filter((x) => x !== pid);
    } else if (L.starters.length < SU.cfg.playersOnMat) L.starters.push(pid);
    else if (L.subs.length < SU.cfg.maxSubs) L.subs.push(pid);
    else UI.toast('Squad full (' + SU.cfg.playersOnMat + ' + ' + SU.cfg.maxSubs + '). Remove someone first.', 'bad');
    UI.refresh();
  };
  A.suToss = (el) => {
    SU.firstRaid = el.dataset.s;
    UI.refresh();
  };
  A.suAddPlayer = async (el) => {
    const m = getMatch(SU.id);
    const t = Store.team(sideTeam(m, el.dataset.s));
    const name = await UI.prompt('New player for ' + esc(t.name), '', { placeholder: 'Number and name, e.g. 9 Rahul', ok: 'Add' });
    if (!name || !name.trim()) return;
    const mm = name.trim().match(/^#?(\d+)[\s.,:-]+(.+)$/);
    const p = mm ? Store.newPlayer(t, mm[2], mm[1]) : Store.newPlayer(t, name.trim(), '');
    const L = SU[el.dataset.s];
    if (L.starters.length < SU.cfg.playersOnMat) L.starters.push(p.id);
    else if (L.subs.length < SU.cfg.maxSubs) L.subs.push(p.id);
    Store.save();
    UI.refresh();
  };
  A.suNumbered = (el) => {
    const m = getMatch(SU.id);
    const t = Store.team(sideTeam(m, el.dataset.s));
    for (let i = 1; i <= 12; i++) Store.newPlayer(t, 'Player ' + i, i);
    SU[el.dataset.s] = lineupFor(t.id, SU.cfg);
    Store.save();
    UI.refresh();
  };
  A.suStart = async () => {
    const m = getMatch(SU.id);
    if (!SU.A.starters.length || !SU.B.starters.length) return UI.toast('Both teams need players on the mat', 'bad');
    if (!SU.firstRaid) return UI.toast('Choose who raids first (toss)', 'bad');
    if (SU.A.starters.length !== SU.cfg.playersOnMat || SU.B.starters.length !== SU.cfg.playersOnMat) {
      const ok = await UI.confirm('Not ' + SU.cfg.playersOnMat + ' players on mat', 'One team has fewer or more than ' + SU.cfg.playersOnMat + ' starters. Start anyway?', 'Start anyway');
      if (!ok) return;
    }
    const players = {};
    ['A', 'B'].forEach((s) => {
      const t = Store.team(sideTeam(m, s));
      t.players.forEach((p) => {
        if (SU[s].starters.includes(p.id) || SU[s].subs.includes(p.id)) players[p.id] = { name: p.name, number: p.number, role: p.role, side: s };
      });
    });
    m.players = players;
    m.lineup = { A: { starters: SU.A.starters.slice(), subs: SU.A.subs.slice() }, B: { starters: SU.B.starters.slice(), subs: SU.B.subs.slice() } };
    m.toss = { firstRaid: SU.firstRaid };
    m.config = Object.assign({}, SU.cfg);
    m.events = [];
    m.status = 'live';
    m.startedAt = Date.now();
    m.clock = { remaining: SU.cfg.halfMinutes * 60000, running: false, startedAt: 0 };
    Store.touch(m);
    const t = tourOf(m);
    if (t) t.updatedAt = Date.now();
    Store.save();
    SU = null;
    UI.go('#/m/' + m.id);
  };

  /* ================= LIVE ================= */
  let LS = null;
  function resetLS(m) {
    LS = { id: m.id, step: 'raider', raider: null, sel: [], tried: [], bonus: false, raidStart: 0, raidBeeped: false };
  }

  function clockNow(m) {
    const c = m.clock || { remaining: 0, running: false };
    return c.running ? c.remaining - (Date.now() - c.startedAt) : c.remaining;
  }
  function startClock(m) {
    if (!m.clock) m.clock = { remaining: m.config.halfMinutes * 60000, running: false };
    if (m.clock.running || m.clock.remaining <= 0) return;
    m.clock.running = true;
    m.clock.startedAt = Date.now();
    Store.save();
  }
  function pauseClock(m) {
    if (!m.clock || !m.clock.running) return;
    m.clock.remaining = Math.max(0, clockNow(m));
    m.clock.running = false;
    Store.save();
  }

  let ticker = null;
  let wakeLock = null;
  function startTicker(m) {
    stopTicker();
    requestWakeLock();
    ticker = setInterval(() => tick(m.id), 250);
    tick(m.id);
  }
  function stopTicker() {
    if (ticker) clearInterval(ticker);
    ticker = null;
  }
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => (wakeLock = null));
      }
    } catch (_) {}
  }
  function releaseWakeLock() {
    try {
      wakeLock && wakeLock.release();
    } catch (_) {}
    wakeLock = null;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ticker) requestWakeLock();
  });

  function tick(id) {
    const m = getMatch(id);
    if (!m || m.status !== 'live') return stopTicker();
    const S = Store.state(m);
    const tb = S.half > S.cfg.halves;
    const ce = document.querySelector('.js-clock');
    if (ce && !tb) {
      const ms = clockNow(m);
      ce.textContent = UI.fmtClock(ms);
      ce.classList.toggle('running', !!m.clock.running);
      ce.classList.toggle('low', ms < 60000);
      const ci = document.querySelector('.js-clock-ic');
      if (ci) ci.innerHTML = m.clock.running ? UI.icon('pause') : UI.icon('play');
      if (m.clock.running && ms <= 0) {
        pauseClock(m);
        m.clock.remaining = 0;
        Store.save();
        UI.beep(660, 600, 2);
        UI.buzz([200, 100, 200]);
        UI.refresh();
        return;
      }
    }
    const re = document.querySelector('.js-raidtimer');
    if (re && LS && LS.raidStart) {
      const left = S.cfg.raidSeconds - (Date.now() - LS.raidStart) / 1000;
      re.textContent = left > 0 ? Math.ceil(left) + 's' : 'TIME';
      re.classList.toggle('low', left <= 5);
      if (left <= 0 && !LS.raidBeeped) {
        LS.raidBeeped = true;
        UI.beep(990, 180, 3);
        UI.buzz([100, 60, 100]);
      }
    }
  }

  function stat(S, pid) {
    return S.players[pid] || KEngine.blankStats();
  }

  function token(m, S, side, pid, cls, extra) {
    const p = m.players[pid] || { name: '?', number: '' };
    const st = stat(S, pid);
    const pts = st.raidPoints + st.tacklePoints;
    return (
      '<button class="tok ' + (cls || '') + '" data-act="tok" data-side="' + side + '" data-pid="' + pid + '">' +
      '<span class="tok-num">' + esc(p.number === '' ? '•' : p.number) + '</span>' +
      '<span class="tok-name">' + esc(p.name) + '</span>' +
      (pts ? '<span class="tok-pts">' + pts + '</span>' : '') +
      (extra || '') +
      '</button>'
    );
  }

  function renderLive(m) {
    if (!LS || LS.id !== m.id) resetLS(m);
    const S = Store.state(m);
    const cfg = S.cfg;
    const ctx = S.ctx;
    const R = ctx.raiding;
    const D = ctx.defending;
    // validate ephemeral state against current mat
    if (LS.raider && !S.mat[R].includes(LS.raider)) resetLS(m);
    const tb = S.half > cfg.halves;
    const clockMs = clockNow(m);
    const halfOver = !tb && clockMs <= 0;

    let h = '<div class="live" style="--ca:' + Store.teamColor(m.teamA) + ';--cb:' + Store.teamColor(m.teamB) + '">';
    // ---- scoreboard
    h += '<header class="sb">' +
      '<a class="iconbtn sb-back" href="' + backHref(m) + '" aria-label="Back">' + UI.icon('back') + '</a>' +
      sbTeam(m, S, 'A') +
      '<div class="sb-mid">' +
      (tb ? '<div class="sb-tb">TIE-BREAKER</div>' :
        '<button class="sb-clock" data-act="clockToggle"><span class="js-clock-ic">' + (m.clock && m.clock.running ? UI.icon('pause') : UI.icon('play')) + '</span><span class="js-clock">' + UI.fmtClock(clockMs) + '</span></button>') +
      '<div class="sb-half">' + KEngine.periodLabel(S.half, cfg) + ' · Raid ' + (S.raidNo + 1) + '</div>' +
      '</div>' +
      sbTeam(m, S, 'B') +
      '</header>';

    // ---- toolbar
    h += '<nav class="toolbar">' +
      tbtn('undo', 'Undo', 'undo', !m.events.length) +
      tbtn('swap', 'Substitute', 'openSub') +
      tbtn('card', 'Card', 'openCard') +
      tbtn('pause', 'Time-out', 'openTimeout') +
      tbtn('plus', 'Tech. point', 'openTech') +
      tbtn('arrows', 'Switch raid', 'switchRaid') +
      tbtn('list', 'Log', 'openLog') +
      tbtn('more', 'More', 'openMore') +
      '</nav>';

    if (halfOver) {
      const last = S.half >= cfg.halves;
      h += '<div class="half-over"><b>⏱ ' + (last ? 'Full time!' : 'Half time!') + '</b>' +
        '<button class="btn primary" data-act="' + (last ? 'endMatch' : 'nextHalf') + '">' + (last ? 'Finish match' : 'Start ' + KEngine.periodLabel(S.half + 1, cfg)) + '</button>' +
        '<button class="btn ghost sm" data-act="editClock">Add time</button></div>';
    }

    // ---- raid status bar
    const rc = Store.teamColor(sideTeam(m, R));
    h += '<div class="raidbar" style="--rc:' + rc + '">' +
      '<span class="rb-arrow ' + (R === 'A' ? 'left' : 'right') + '">' + (R === 'A' ? '◀' : '') + ' RAID: <b>' + esc(Store.teamName(sideTeam(m, R))) + '</b> ' + (R === 'B' ? '▶' : '') + '</span>' +
      (ctx.circle ? '<span class="chip">⭕ Circle style</span>' : ctx.doOrDie ? '<span class="chip dod">DO-OR-DIE</span>' : ctx.emptyStreak ? '<span class="chip">Empty raids: ' + ctx.emptyStreak + '</span>' : '') +
      (ctx.bonusLive ? '<span class="chip bonus">Bonus line ON</span>' : '') +
      (ctx.superTackleOn ? '<span class="chip st">Super tackle ON</span>' : '') +
      '</div>';

    // ---- mats
    h += '<div class="mats">';
    ['A', 'B'].forEach((s) => (h += renderMat(m, S, s)));
    h += '</div>';

    // ---- sheet
    h += '<div class="sheet">' + renderSheet(m, S) + '</div>';
    h += '</div>';
    return h;
  }

  function sbTeam(m, S, s) {
    const id = sideTeam(m, s);
    const raiding = S.ctx.raiding === s;
    const b = S.breakdown[s];
    return '<div class="sb-team ' + s + (raiding ? ' raiding' : '') + '" style="--tc:' + Store.teamColor(id) + '">' +
      '<div class="sb-name"><span class="sb-short">' + esc(Store.teamShort(id)) + '</span><span class="sb-full">' + esc(Store.teamName(id)) + '</span></div>' +
      '<div class="sb-score">' + S.score[s] + '</div>' +
      '<div class="sb-break">' + (S.ctx.circle ? 'Raid ' + b.raid + ' · Stop ' + b.tackle + ' · Other ' + b.extra : 'R ' + b.raid + ' · T ' + b.tackle + ' · AO ' + b.allOut + ' · E ' + b.extra) + '</div>' +
      '</div>';
  }
  function tbtn(icon, label, act, disabled) {
    return '<button class="tbtn" data-act="' + act + '"' + (disabled ? ' disabled' : '') + '>' + UI.icon(icon) + '<span>' + label + '</span></button>';
  }

  function renderMat(m, S, s) {
    const R = S.ctx.raiding;
    const raiding = s === R;
    const id = sideTeam(m, s);
    const step = LS.step;
    let cls = 'mat ' + s + (raiding ? ' raiding' : ' defending');
    const pickable = raiding ? step === 'raider' : step === 'raid';
    if (pickable) cls += ' pickable';
    else if (raiding && step === 'raid') cls += ' locked';
    else cls += ' dim';
    let h = '<section class="' + cls + '" style="--tc:' + Store.teamColor(id) + '">';
    h += '<div class="mat-head"><span class="mat-name">' + esc(Store.teamName(id)) + '</span>' +
      '<span class="mat-count"><b>' + S.mat[s].length + '</b> ' + (S.ctx.circle ? 'in circle' : 'on mat') + '</span>' +
      (raiding ? '<span class="mat-role raid">RAIDING</span>' : '<span class="mat-role def">' + (S.ctx.circle ? 'STOPPING' : 'DEFENDING') + '</span>') + '</div>';
    h += '<div class="tokens">';
    S.mat[s].forEach((pid) => {
      let c = '';
      let badge = '';
      if (raiding && LS.raider === pid) {
        c = 'raider';
        badge = '<span class="tok-badge raid">RAIDER</span>';
      }
      if (!raiding && LS.sel.includes(pid)) {
        c += ' picked';
        badge += '<span class="tok-badge pick">' + (LS.sel.length === 1 ? (S.ctx.circle ? 'STOPPER' : 'TAPPED') : LS.sel.indexOf(pid) + 1) + '</span>';
        if (LS.tried.includes(pid)) {
          c += ' tried';
          badge += '<span class="tok-badge tried">TRIED TACKLE</span>';
        }
      }
      h += token(m, S, s, pid, c, badge);
    });
    if (!S.mat[s].length) h += '<p class="muted small">Nobody on mat</p>';
    h += '</div>';
    // out list (circle style has no outs)
    if (!S.ctx.circle) {
    h += '<div class="outrow"><span class="out-label">OUT' + (S.out[s].length ? ' · revive order →' : '') + '</span><div class="out-list">';
    if (!S.out[s].length) h += '<span class="muted small">none</span>';
    S.out[s].forEach((pid, i) => {
      const p = m.players[pid] || {};
      h += '<span class="otok" title="' + esc(p.name) + '"><i>' + (i + 1) + '</i>' + esc(p.number) + ' <small>' + esc((p.name || '').split(' ')[0]) + '</small></span>';
    });
    h += '</div></div>';
    }
    if (S.suspended[s].length || S.red[s].length) {
      h += '<div class="outrow"><span class="out-label">CARDS</span><div class="out-list">' +
        S.suspended[s].map((pid) => '<button class="otok yellow" data-act="returnPlayer" data-side="' + s + '" data-pid="' + pid + '">🟨 ' + esc(m.players[pid].number) + ' <small>tap to return</small></button>').join('') +
        S.red[s].map((pid) => '<span class="otok red">🟥 ' + esc(m.players[pid].number) + '</span>').join('') +
        '</div></div>';
    }
    h += '</section>';
    return h;
  }

  function renderSheet(m, S) {
    const ctx = S.ctx;
    const R = ctx.raiding;
    const D = ctx.defending;
    const rName = esc(Store.teamName(sideTeam(m, R)));
    const dName = esc(Store.teamName(sideTeam(m, D)));
    const step = LS.step;
    const raiderName = LS.raider ? esc(KEngine.pname(m, LS.raider)) : '';
    const timer = '<span class="raid-timer js-raidtimer">' + S.cfg.raidSeconds + 's</span>';

    if (step === 'raider') {
      const last = S.log.slice().reverse().find((e) => e.t === 'raid' || e.pts.A || e.pts.B);
      return '<div class="sheet-step">' +
        '<div class="prompt big">Tap the <b>RAIDER</b> from <b style="color:' + Store.teamColor(sideTeam(m, R)) + '">' + rName + '</b> ' + (R === 'A' ? '◀' : '▶') + '</div>' +
        (last ? '<div class="last-entry">Last: ' + esc(last.text) + ' ' + ptsLabel(m, last) + '</div>' : '<div class="last-entry muted">Match ready. First raid by ' + rName + '.</div>') +
        '</div>';
    }
    if (step === 'raid' && ctx.circle) return circleSheet(m, S, rName, dName, raiderName, timer);
    if (step === 'raid') {
      const n = LS.sel.length;
      const dn = (pid) => esc(KEngine.pname(m, pid));
      const bonus = LS.bonus && ctx.bonusLive;
      const rc = Store.teamColor(sideTeam(m, R));
      const dc = Store.teamColor(sideTeam(m, D));
      const arrow = D === 'A' ? '◀' : '▶';
      const allOut = n && n >= S.mat[D].length;
      // GOOD (raider side) button
      let good;
      if (n === 0) {
        if (bonus) good = { act: 'commitSuccess', icon: '✅', title: 'Bonus only, raider safe', sub: '+1 ' + rName };
        else good = { act: 'commitEmpty', icon: '⭕', title: ctx.doOrDie ? 'Empty → raider OUT' : 'Empty raid', sub: ctx.doOrDie ? 'do-or-die failed, +1 ' + dName : 'no touch, raider back safe' };
      } else {
        const pts = n + (bonus ? 1 : 0);
        good = {
          act: 'commitSuccess', icon: '✅',
          title: n === 1 ? dn(LS.sel[0]) + ' OUT' : n + ' defenders OUT',
          sub: '+' + pts + ' ' + rName + (bonus ? ' (incl. bonus)' : '') + (pts >= 3 ? ' · SUPER RAID' : '') + (allOut ? ' · ALL OUT +' + S.cfg.allOutPoints : ''),
        };
      }
      // BAD (defence side) button
      let bad;
      const tp = ctx.superTackleOn ? 2 : 1;
      if (n === 0) bad = { act: 'commitRaiderOut', icon: '🚫', title: 'Raider out', sub: 'stepped out / lobby / time, +1 ' + dName };
      else if (n === 1) bad = { act: 'commitTackle', icon: '🛑', title: 'Raider TACKLED by ' + dn(LS.sel[0]), sub: '+' + tp + ' ' + dName + (ctx.superTackleOn ? ' · SUPER TACKLE' : '') + (bonus ? ' · bonus +1 ' + rName : '') };
      else bad = { act: '', icon: '🛑', title: 'Tackle?', sub: 'tap only the ONE defender who tackled', disabled: true };
      const btn = (b, cls) => '<button class="ob ' + cls + '"' + (b.act ? ' data-act="' + b.act + '"' : '') + (b.disabled ? ' disabled' : '') + '><span class="ob-i">' + b.icon + '</span><b>' + b.title + '</b><small>' + b.sub + '</small></button>';
      let h = '<div class="sheet-step">' +
        '<div class="prompt"><span>Raider: <b style="color:' + rc + '">' + raiderName + '</b></span> ' + timer +
        (ctx.doOrDie ? '<span class="chip dod">DO-OR-DIE</span>' : '') + '<button class="link" data-act="cancelRaid">✕ cancel</button></div>' +
        '<div class="hint">' + (n ? 'Tapped ' + n + ' defender' + (n > 1 ? 's' : '') + '. Tap more if more were touched, then press a result:' : 'Tap the <b style="color:' + dc + '">' + dName + '</b> defender involved ' + arrow + ' — or press a result:') + '</div>' +
        '<div class="sheet-row">' +
        '<button class="bonus-btn' + (bonus ? ' on' : '') + '" data-act="toggleBonus"' + (ctx.bonusLive ? '' : ' disabled') + '>' + (bonus ? '✓ ' : '+ ') + 'BONUS' + (ctx.bonusLive ? '' : '<small>needs 6+ defenders</small>') + '</button>' +
        '<div class="result-grid">' + btn(good, 'good') + btn(bad, 'bad') + '</div></div>';
      if (n >= 1) {
        h += '<div class="tried-row"><span class="muted small">If raider got away: who <b>tried a tackle</b>? (optional)</span>' +
          LS.sel.map((pid) => '<button class="tchip' + (LS.tried.includes(pid) ? ' on' : '') + '" data-act="toggleTried" data-pid="' + pid + '">' + dn(pid) + '</button>').join('') + '</div>';
      }
      h += '<div class="more-row"><button class="link" data-act="raidMore">⋯ Other (stepped out of bounds)</button></div>';
      return h + '</div>';
    }
    return '';
  }

  function circleSheet(m, S, rName, dName, raiderName, timer) {
    const R = S.ctx.raiding;
    const D = S.ctx.defending;
    const n = LS.sel.length;
    const dn = (pid) => esc(KEngine.pname(m, pid));
    const rc = Store.teamColor(sideTeam(m, R));
    const dc = Store.teamColor(sideTeam(m, D));
    const arrow = D === 'A' ? '◀' : '▶';
    const good = {
      act: 'circlePoint', icon: '✅', title: 'Raider POINT',
      sub: '+1 ' + rName + (n ? ' · got past ' + (n === 1 ? dn(LS.sel[0]) : n + ' stoppers') : ' · touched & back'),
    };
    let bad;
    if (n === 0) bad = { act: 'circleNoTouch', icon: '🚫', title: 'No touch / raider foul', sub: '+1 ' + dName };
    else if (n === 1) bad = { act: 'circleStop', icon: '🛑', title: 'STOPPED by ' + dn(LS.sel[0]), sub: '+1 ' + dName };
    else bad = { icon: '🛑', title: 'Stop?', sub: 'only ONE stopper can stop — tap the one who stopped', disabled: true };
    const btn = (b, cls) => '<button class="ob ' + cls + '"' + (b.act ? ' data-act="' + b.act + '"' : '') + (b.disabled ? ' disabled' : '') + '><span class="ob-i">' + b.icon + '</span><b>' + b.title + '</b><small>' + b.sub + '</small></button>';
    return '<div class="sheet-step">' +
      '<div class="prompt"><span>Raider: <b style="color:' + rc + '">' + raiderName + '</b></span> ' + timer + '<button class="link" data-act="cancelRaid">✕ cancel</button></div>' +
      '<div class="hint">' + (n ? 'Stopper tapped. Press the result:' : 'Tap the <b style="color:' + dc + '">' + dName + '</b> stopper who went for him ' + arrow + ' — or press a result:') + '</div>' +
      '<div class="result-grid">' + btn(good, 'good') + btn(bad, 'bad') + '</div>' +
      '<div class="more-row"><button class="link" data-act="circleFoul">⚠️ Stopper foul (2 stoppers / illegal hold) → +1 ' + esc(Store.teamShort(sideTeam(m, R))) + '</button></div>' +
      '</div>';
  }

  function ptsLabel(m, e) {
    const out = [];
    ['A', 'B'].forEach((s) => {
      if (e.pts[s]) out.push('<span class="ptag" style="background:' + Store.teamColor(sideTeam(m, s)) + '">' + esc(Store.teamShort(sideTeam(m, s))) + ' ' + (e.pts[s] > 0 ? '+' : '') + e.pts[s] + '</span>');
    });
    return out.join(' ');
  }

  /* ----- live actions ----- */
  function cur() {
    return getMatch(UI.route.params[0]);
  }
  A.tok = (el) => {
    const m = cur();
    if (!m || m.status !== 'live') return;
    const S = Store.state(m);
    const side = el.dataset.side;
    const pid = el.dataset.pid;
    const R = S.ctx.raiding;
    UI.buzz(15);
    if (side === R) {
      if (LS.step === 'raid' && LS.raider !== pid) {
        // change of raider: keep it simple, restart the raid entry
        LS.sel = [];
        LS.tried = [];
      }
      if (LS.raider !== pid || !LS.raidStart) {
        LS.raidStart = Date.now();
        LS.raidBeeped = false;
      }
      LS.raider = pid;
      LS.step = 'raid';
      if (S.half <= S.cfg.halves && m.clock && !m.clock.running && clockNow(m) > 0) {
        startClock(m);
        UI.toast('Clock started ▶', '', 1200);
      }
      UI.refresh();
      return;
    }
    if (LS.step !== 'raid') {
      UI.toast('First tap the raider from ' + esc(Store.teamName(sideTeam(m, R))), '', 1800);
      return;
    }
    const i = LS.sel.indexOf(pid);
    if (i >= 0) {
      LS.sel.splice(i, 1);
      LS.tried = LS.tried.filter((x) => x !== pid);
    } else LS.sel.push(pid);
    UI.refresh();
  };
  A.cancelRaid = () => {
    resetLS(cur());
    UI.refresh();
  };
  A.toggleBonus = () => {
    LS.bonus = !LS.bonus;
    UI.refresh();
  };
  A.toggleTried = (el) => {
    const pid = el.dataset.pid;
    const i = LS.tried.indexOf(pid);
    if (i >= 0) LS.tried.splice(i, 1);
    else LS.tried.push(pid);
    UI.refresh();
  };
  A.raidMore = () => {
    const m = cur();
    const S = Store.state(m);
    const n = LS.sel.length;
    const dName = esc(Store.teamName(sideTeam(m, S.ctx.defending)));
    UI.modal('<h2>Other raid result</h2><div class="menu-list">' +
      '<button class="menu-item" data-act="commitLineOut"' + (n ? '' : ' disabled') + '>🚧 ' + (n ? 'Tapped defender' + (n > 1 ? 's' : '') + ' stepped OUT of bounds (+' + n + ' to raiding team)' : 'Defender stepped out of bounds — tap the defender(s) first') + '</button>' +
      '<button class="menu-item" data-act="commitRaiderOut">🚫 Raider stepped out / lobby / 30-sec time-out (+1 ' + dName + ')</button>' +
      '</div><div class="modal-actions"><button class="btn ghost" data-act="closeModal">Back</button></div>');
  };

  function pushEvent(m, ev) {
    const S0 = Store.state(m);
    if (ev.t !== 'period') ev.half = S0.half;
    ev.clock = Math.max(0, Math.round(clockNow(m) / 1000));
    ev.ts = Date.now();
    m.events.push(ev);
    const t = tourOf(m);
    if (t) t.updatedAt = Date.now();
    Store.save();
    const S = Store.state(m);
    return { S, entry: S.log[S.log.length - 1] };
  }
  function celebrate(m, entry) {
    if (!entry) return;
    const colorFor = (s) => Store.teamColor(sideTeam(m, s));
    const scorer = entry.pts.A > entry.pts.B ? 'A' : 'B';
    const order = ['ALL OUT', 'SUPER TACKLE', 'SUPER RAID', 'SUPER 10', 'HIGH 5', '10 POINTS', '5 STOPS'];
    const tag = order.find((x) => entry.tags.includes(x));
    if (tag) {
      let txt = tag;
      if (tag === 'ALL OUT') txt = 'ALL OUT! <small>+' + Store.state(m).cfg.allOutPoints + ' ' + esc(Store.teamShort(sideTeam(m, opp(entry.allOut)))) + '</small>';
      if (tag === '5 STOPS') txt = '5 STOPS! <small>' + esc(KEngine.pname(m, (Store.data.matches[m.id].events.at(-1).tacklers || [])[0])) + '</small>';
      if (tag === 'SUPER 10' || tag === 'SUPER RAID' || tag === '10 POINTS') txt = tag + '! <small>' + esc(KEngine.pname(m, entry.raider)) + '</small>';
      UI.banner(txt, colorFor(tag === 'ALL OUT' ? opp(entry.allOut) : scorer));
      UI.beep(1046, 160, 2);
    } else if (entry.pts.A || entry.pts.B) {
      UI.beep(entry.pts[entry.side] ? 880 : 520, 90);
    }
  }
  function afterCommit(m, entry) {
    resetLS(m);
    UI.refresh();
    celebrate(m, entry);
    if (entry && entry.invalid) UI.toast(esc(entry.text), 'bad', 3500);
  }

  A.commitSuccess = () => {
    const m = cur();
    const S = Store.state(m);
    const { entry } = pushEvent(m, { t: 'raid', side: S.ctx.raiding, raider: LS.raider, outcome: 'success', touched: LS.sel.slice(), failedTacklers: LS.tried.slice(), bonus: LS.bonus && S.ctx.bonusLive });
    afterCommit(m, entry);
  };
  function circleCommit(outcome, extra) {
    const m = cur();
    const S = Store.state(m);
    UI.closeModal();
    const { entry } = pushEvent(m, Object.assign({ t: 'raid', side: S.ctx.raiding, raider: LS.raider, outcome }, extra));
    afterCommit(m, entry);
  }
  A.circlePoint = () => circleCommit('point', { failedTacklers: LS.sel.slice() });
  A.circleNoTouch = () => circleCommit('noTouch', {});
  A.circleFoul = () => circleCommit('foul', { tacklers: LS.sel.slice() });
  A.circleStop = () => {
    if (LS.sel.length !== 1) return UI.toast('Tap the one stopper who stopped the raider', 'bad');
    circleCommit('stopped', { tacklers: LS.sel.slice() });
  };
  A.commitTackle = () => {
    const m = cur();
    const S = Store.state(m);
    if (LS.sel.length !== 1) return UI.toast('Tap the one defender who made the tackle', 'bad');
    const { entry } = pushEvent(m, { t: 'raid', side: S.ctx.raiding, raider: LS.raider, outcome: 'tackled', tacklers: LS.sel.slice(), bonus: LS.bonus && S.ctx.bonusLive });
    afterCommit(m, entry);
  };
  A.commitEmpty = () => {
    const m = cur();
    const S = Store.state(m);
    const { entry } = pushEvent(m, { t: 'raid', side: S.ctx.raiding, raider: LS.raider, outcome: 'empty' });
    afterCommit(m, entry);
    UI.toast(esc(entry.text), entry.outcome === 'dodFail' ? 'bad' : '', 1600);
  };
  A.commitLineOut = () => {
    const m = cur();
    UI.closeModal();
    const S = Store.state(m);
    const { entry } = pushEvent(m, { t: 'raid', side: S.ctx.raiding, raider: LS.raider, outcome: 'success', lineOut: LS.sel.slice(), bonus: LS.bonus && S.ctx.bonusLive });
    afterCommit(m, entry);
  };
  A.commitRaiderOut = () => {
    const m = cur();
    UI.closeModal();
    const S = Store.state(m);
    const { entry } = pushEvent(m, { t: 'raid', side: S.ctx.raiding, raider: LS.raider, outcome: 'raiderOut' });
    afterCommit(m, entry);
  };

  A.undo = () => {
    const m = cur();
    if (!m.events.length) return;
    const S = Store.state(m);
    const last = S.log[S.log.length - 1];
    const ev = m.events.pop();
    if (ev.t === 'period') {
      pauseClock(m);
      m.clock.remaining = 0;
    }
    Store.save();
    resetLS(m);
    UI.refresh();
    UI.toast('↶ Undone: ' + esc(last.text), 'warn', 2500);
  };
  A.clockToggle = () => {
    const m = cur();
    if (m.clock.running) pauseClock(m);
    else if (clockNow(m) <= 0) return A.editClock();
    else startClock(m);
    tick(m.id);
  };
  A.editClock = async () => {
    const m = cur();
    pauseClock(m);
    const v = await UI.prompt('Set time remaining (mm:ss)', UI.fmtClock(clockNow(m)), { ok: 'Set' });
    if (v == null) return UI.refresh();
    const mm = String(v).trim().match(/^(\d{1,3})(?::(\d{1,2}))?$/);
    if (!mm) return UI.toast('Use mm:ss, e.g. 05:00', 'bad');
    m.clock.remaining = (Number(mm[1]) * 60 + Number(mm[2] || 0)) * 1000;
    Store.save();
    UI.refresh();
  };
  A.switchRaid = () => {
    const m = cur();
    const S = Store.state(m);
    pushEvent(m, { t: 'setRaider', side: S.ctx.defending });
    resetLS(m);
    UI.refresh();
    UI.toast('Raid switched to ' + esc(Store.teamName(sideTeam(m, S.ctx.defending))));
  };
  A.returnPlayer = (el) => {
    const m = cur();
    pushEvent(m, { t: 'return', side: el.dataset.side, player: el.dataset.pid });
    UI.refresh();
  };

  /* ----- modals ----- */
  function teamSeg(m, cur, act) {
    return '<div class="seg team-seg">' + ['A', 'B'].map((s) => '<button class="' + (cur === s ? 'on' : '') + '" style="--tc:' + Store.teamColor(sideTeam(m, s)) + '" data-act="' + act + '" data-s="' + s + '">' + esc(Store.teamName(sideTeam(m, s))) + '</button>').join('') + '</div>';
  }
  function pchip(m, pid, on, act, extra) {
    const p = m.players[pid] || {};
    return '<button class="pchip ' + (on ? 'starter' : 'none') + '" style="--tc:' + Store.teamColor(sideTeam(m, p.side)) + '" data-act="' + act + '" data-pid="' + pid + '"><b>' + esc(p.number) + '</b><span>' + esc(p.name) + '</span>' + (extra || '') + '</button>';
  }

  let MS = {};
  A.openSub = (el) => {
    const m = cur();
    if (el && el.dataset.s) MS.side = el.dataset.s;
    if (!MS.side || MS.kind !== 'sub') MS = { kind: 'sub', side: Store.state(m).ctx.raiding, out: null, in: null };
    const S = Store.state(m);
    const s = MS.side;
    const active = S.mat[s].map((p) => [p, 'on mat']).concat(S.out[s].map((p) => [p, 'out']), S.suspended[s].map((p) => [p, 'suspended']));
    let h = '<h2>Substitution</h2>' + teamSeg(m, s, 'subSide') +
      '<p class="muted small">Subs used: <b>' + S.subsUsed[s] + '/' + S.cfg.maxSubs + '</b></p>' +
      '<div class="st-label">Player going OFF</div><div class="pchips">' + active.map(([p, l]) => pchip(m, p, MS.out === p, 'subOut', '<i>' + l + '</i>')).join('') + '</div>' +
      '<div class="st-label">Player coming ON</div><div class="pchips">' + (S.bench[s].length ? S.bench[s].map((p) => pchip(m, p, MS.in === p, 'subIn')).join('') : '<p class="muted small">No substitutes on the bench.</p>') + '</div>' +
      (S.subsUsed[s] >= S.cfg.maxSubs ? '<div class="warn">Substitution limit reached.</div>' : '') +
      '<div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="subSave"' + (MS.out && MS.in ? '' : ' disabled') + '>Make substitution</button></div>';
    UI.modal(h);
  };
  A.subSide = (el) => {
    MS = { kind: 'sub', side: el.dataset.s };
    A.openSub();
  };
  A.subOut = (el) => {
    MS.out = el.dataset.pid;
    A.openSub();
  };
  A.subIn = (el) => {
    MS.in = el.dataset.pid;
    A.openSub();
  };
  A.subSave = () => {
    const m = cur();
    pushEvent(m, { t: 'sub', side: MS.side, out: MS.out, in: MS.in });
    MS = {};
    UI.closeModal();
    resetLS(m);
    UI.refresh();
    UI.toast('Substitution done', 'good');
  };

  A.openCard = (el) => {
    const m = cur();
    if (MS.kind !== 'card') MS = { kind: 'card', side: Store.state(m).ctx.defending, player: null };
    const S = Store.state(m);
    const s = MS.side;
    const ps = S.mat[s].concat(S.out[s], S.suspended[s], S.bench[s]);
    let h = '<h2>Card</h2>' + teamSeg(m, s, 'cardSide') +
      '<div class="st-label">Player</div><div class="pchips">' + ps.map((p) => pchip(m, p, MS.player === p, 'cardPlayer')).join('') + '</div>' +
      '<div class="st-label">Card</div><div class="card-btns">' +
      '<button class="cardbtn green" data-act="cardGive" data-c="green"' + (MS.player ? '' : ' disabled') + '>Green<small>warning</small></button>' +
      '<button class="cardbtn yellow" data-act="cardGive" data-c="yellow"' + (MS.player ? '' : ' disabled') + '>Yellow<small>2 min suspension</small></button>' +
      '<button class="cardbtn red" data-act="cardGive" data-c="red"' + (MS.player ? '' : ' disabled') + '>Red<small>sent off</small></button></div>' +
      '<div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button></div>';
    UI.modal(h);
  };
  A.cardSide = (el) => {
    MS = { kind: 'card', side: el.dataset.s };
    A.openCard();
  };
  A.cardPlayer = (el) => {
    MS.player = el.dataset.pid;
    A.openCard();
  };
  A.cardGive = (el) => {
    const m = cur();
    pushEvent(m, { t: 'card', side: MS.side, player: MS.player, color: el.dataset.c });
    MS = {};
    UI.closeModal();
    resetLS(m);
    UI.refresh();
  };

  A.openTimeout = () => {
    const m = cur();
    const S = Store.state(m);
    UI.modal('<h2>Time-out</h2><p class="muted">The clock will pause.</p><div class="toss">' +
      ['A', 'B'].map((s) => '<button class="toss-btn" style="--tc:' + Store.teamColor(sideTeam(m, s)) + '" data-act="timeoutGo" data-s="' + s + '">' + esc(Store.teamName(sideTeam(m, s))) + '<small>used ' + S.timeoutsHalf[s] + '/' + S.cfg.timeoutsPerHalf + ' this half</small></button>').join('') +
      '</div><div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button></div>');
  };
  A.timeoutGo = (el) => {
    const m = cur();
    pauseClock(m);
    pushEvent(m, { t: 'timeout', side: el.dataset.s });
    UI.closeModal();
    UI.refresh();
    UI.toast('Time-out: ' + esc(Store.teamName(sideTeam(m, el.dataset.s))) + ' · clock paused');
  };

  A.openTech = () => {
    const m = cur();
    UI.modal('<h2>Technical point</h2><p class="muted small">Given by the referee (e.g. time-out violation, misconduct). Does not revive players.</p>' +
      '<div class="toss">' + ['A', 'B'].map((s) => '<button class="toss-btn" style="--tc:' + Store.teamColor(sideTeam(m, s)) + '" data-act="techGo" data-s="' + s + '">+1 ' + esc(Store.teamName(sideTeam(m, s))) + '</button>').join('') + '</div>' +
      '<div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button></div>');
  };
  A.techGo = (el) => {
    const m = cur();
    const { entry } = pushEvent(m, { t: 'technical', side: el.dataset.s, points: 1 });
    UI.closeModal();
    UI.refresh();
    UI.beep(880, 90);
    UI.toast(esc(entry.text) + ' → ' + esc(Store.teamName(sideTeam(m, el.dataset.s))), 'good');
  };

  function logHtml(m, S, editable) {
    let h = '<div class="log">';
    const entries = S.log.slice().reverse();
    if (!entries.length) h += '<p class="muted">Nothing yet.</p>';
    entries.forEach((e) => {
      const side = e.side ? sideTeam(m, e.side) : null;
      h += '<div class="log-row' + (e.invalid ? ' invalid' : '') + '" style="--tc:' + (side ? Store.teamColor(side) : '#94a3b8') + '">' +
        '<div class="log-score">' + e.score.A + '–' + e.score.B + '</div>' +
        '<div class="log-body"><div class="log-text">' + esc(e.text) + ' ' + ptsLabel(m, e) + e.tags.map((t) => '<span class="chip tag">' + esc(t) + '</span>').join('') + '</div>' +
        (e.detail.length ? '<div class="muted small">' + e.detail.map(esc).join(' · ') + '</div>' : '') +
        '<div class="muted tiny">' + KEngine.periodLabel(e.half, S.cfg) + (e.clock != null && e.half <= S.cfg.halves ? ' · ' + UI.fmtClock(e.clock * 1000) + ' left' : '') + '</div></div>' +
        (editable ? '<button class="iconbtn sm danger" data-act="delEvent" data-i="' + e.i + '" aria-label="Delete entry">' + UI.icon('trash') + '</button>' : '') +
        '</div>';
    });
    h += '</div>';
    return h;
  }
  A.openLog = () => {
    const m = cur();
    const S = Store.state(m);
    UI.modal('<h2>Match log</h2><p class="muted small">Made a mistake earlier? Delete that entry and everything after it is recalculated.</p>' + logHtml(m, S, true) +
      '<div class="modal-actions"><button class="btn primary" data-act="closeModal">Close</button></div>', { cls: 'wide' });
  };
  A.delEvent = async (el) => {
    const m = cur();
    const i = Number(el.dataset.i);
    const S = Store.state(m);
    const e = S.log[i];
    const ok = await UI.confirm('Delete this entry?', esc(e.text) + '<br><br>Score and players after it will be recalculated.', 'Delete entry', true);
    if (!ok) return A.openLog();
    m.events.splice(i, 1);
    Store.touch(m);
    Store.save();
    resetLS(m);
    UI.refresh();
    const S2 = Store.state(m);
    const bad = S2.log.filter((x) => x.invalid).length;
    if (bad) UI.toast(bad + ' later entr' + (bad === 1 ? 'y no longer fits' : 'ies no longer fit') + ' (shown in red in the log). Check them.', 'bad', 5000);
    A.openLog();
  };

  A.openMore = () => {
    const m = cur();
    const S = Store.state(m);
    const last = S.half >= S.cfg.halves;
    let h = '<h2>More</h2><div class="menu-list">';
    if (S.half < S.cfg.halves) h += '<button class="menu-item" data-act="nextHalf">⏭ End ' + KEngine.periodLabel(S.half, S.cfg) + ' → start ' + KEngine.periodLabel(S.half + 1, S.cfg) + '</button>';
    h += '<button class="menu-item strong" data-act="endMatch">🏁 Finish match</button>';
    h += '<button class="menu-item" data-act="editClock">⏱ Set clock time</button>';
    h += '<button class="menu-item" data-act="openAdjust">± Correct the score</button>';
    h += '<button class="menu-item" data-act="openCorrect">🔧 Correct who is on the mat (revive / mark out)</button>';
    h += '<a class="menu-item" href="#/m/' + m.id + '/summary" data-act="closeModalNav">📊 Live scorecard &amp; stats</a>';
    h += '</div><div class="modal-actions"><button class="btn ghost" data-act="closeModal">Close</button></div>';
    UI.modal(h);
  };
  A.openAdjust = () => {
    const m = cur();
    UI.modal('<h2>Correct the score</h2><p class="muted small">Only use this for fixing mistakes. Prefer Undo or deleting the wrong entry in the Log.</p>' +
      ['A', 'B'].map((s) => '<div class="adj-row"><span class="grow">' + UI.teamDot(sideTeam(m, s), 12) + ' ' + esc(Store.teamName(sideTeam(m, s))) + '</span><button class="btn" data-act="adjGo" data-s="' + s + '" data-v="-1">−1</button><button class="btn" data-act="adjGo" data-s="' + s + '" data-v="1">+1</button></div>').join('') +
      '<div class="modal-actions"><button class="btn primary" data-act="closeModal">Done</button></div>');
  };
  A.adjGo = (el) => {
    const m = cur();
    pushEvent(m, { t: 'adjust', side: el.dataset.s, points: Number(el.dataset.v) });
    UI.refresh();
    UI.toast('Score corrected', 'warn', 1200);
  };
  A.openCorrect = () => {
    const m = cur();
    const S = Store.state(m);
    let h = '<h2>Correct mat</h2><p class="muted small">Tap a player on the mat to mark them OUT, or an out player to put them back. (No points change.)</p>';
    ['A', 'B'].forEach((s) => {
      h += '<h3>' + UI.teamDot(sideTeam(m, s), 12) + ' ' + esc(Store.teamName(sideTeam(m, s))) + '</h3>' +
        '<div class="st-label">On mat</div><div class="pchips">' + S.mat[s].map((p) => pchip(m, p, true, 'corrOut')).join('') + '</div>' +
        '<div class="st-label">Out</div><div class="pchips">' + (S.out[s].length ? S.out[s].map((p) => pchip(m, p, false, 'corrIn')).join('') : '<span class="muted small">none</span>') + '</div>';
    });
    h += '<div class="modal-actions"><button class="btn primary" data-act="closeModal">Done</button></div>';
    UI.modal(h);
  };
  A.corrOut = (el) => {
    const m = cur();
    pushEvent(m, { t: 'markOut', side: m.players[el.dataset.pid].side, player: el.dataset.pid });
    resetLS(m);
    UI.refresh();
    A.openCorrect();
  };
  A.corrIn = (el) => {
    const m = cur();
    pushEvent(m, { t: 'revive', side: m.players[el.dataset.pid].side, player: el.dataset.pid });
    resetLS(m);
    UI.refresh();
    A.openCorrect();
  };

  A.nextHalf = async () => {
    const m = cur();
    const S = Store.state(m);
    UI.closeModal();
    const next = S.half + 1;
    const ok = await UI.confirm('Start ' + KEngine.periodLabel(next, S.cfg) + '?', 'Score: ' + esc(Store.teamName(m.teamA)) + ' ' + S.score.A + ' – ' + S.score.B + ' ' + esc(Store.teamName(m.teamB)) + '. Teams keep their players on mat; the other team raids first.', 'Start');
    if (!ok) return;
    pauseClock(m);
    pushEvent(m, { t: 'period', half: next });
    m.clock = { remaining: S.cfg.halfMinutes * 60000, running: false, startedAt: 0 };
    Store.save();
    resetLS(m);
    UI.refresh();
    UI.banner(KEngine.periodLabel(next, S.cfg), '#334155');
  };

  A.endMatch = async () => {
    const m = cur();
    UI.closeModal();
    const S = Store.state(m);
    const r = KEngine.result(m, S);
    const nA = esc(Store.teamName(m.teamA));
    const nB = esc(Store.teamName(m.teamB));
    if (!r.winner && isKnockout(m)) {
      UI.modal('<h2>It’s a tie! ' + r.main.A + ' – ' + r.main.B + (r.hasTB ? ' (TB ' + r.tb.A + '–' + r.tb.B + ')' : '') + '</h2><p class="muted">' + ((tourOf(m).stages.find((x) => x.id === m.stageId) || {}).type === 'knockout' ? 'A knockout match needs a winner.' : 'In this tournament every tied match is decided by a tie-breaker.') + '</p><div class="menu-list">' +
        (!r.hasTB ? '<button class="menu-item strong" data-act="startTB">⚔️ Play tie-breaker (5 raids each)</button>' : '') +
        '<button class="menu-item" data-act="pickWinner" data-s="A">🏆 ' + nA + ' wins (golden raid / toss)</button>' +
        '<button class="menu-item" data-act="pickWinner" data-s="B">🏆 ' + nB + ' wins (golden raid / toss)</button>' +
        '</div><div class="modal-actions"><button class="btn ghost" data-act="closeModal">Keep playing</button></div>');
      return;
    }
    const body = nA + ' <b>' + r.main.A + '</b> – <b>' + r.main.B + '</b> ' + nB + (r.hasTB ? ' (tie-breaker ' + r.tb.A + '–' + r.tb.B + ')' : '') + '<br>' +
      (r.winner ? '🏆 ' + esc(Store.teamName(sideTeam(m, r.winner))) + ' win' : 'Match tied');
    const ok = await UI.confirm('Finish match?', body, 'Finish match');
    if (!ok) return;
    finalize(m);
  };
  A.startTB = () => {
    const m = cur();
    const S = Store.state(m);
    UI.closeModal();
    pauseClock(m);
    pushEvent(m, { t: 'period', half: S.cfg.halves + 1 });
    resetLS(m);
    UI.refresh();
    UI.banner('TIE-BREAKER', '#7c3aed');
  };
  A.pickWinner = (el) => {
    const m = cur();
    m.manualWinner = el.dataset.s;
    UI.closeModal();
    finalize(m);
  };

  function finalize(m) {
    pauseClock(m);
    const S = Store.state(m);
    const r = KEngine.result(m, S);
    m.status = 'completed';
    m.completedAt = Date.now();
    m.result = {
      scoreA: r.main.A,
      scoreB: r.main.B,
      tbA: r.tb.A,
      tbB: r.tb.B,
      hasTB: r.hasTB,
      winner: r.winner,
      winnerTeam: r.winner ? sideTeam(m, r.winner) : null,
      by: r.by,
    };
    const t = tourOf(m);
    if (t) {
      KTour.resolveSlots(Store.data, t);
      t.updatedAt = Date.now();
    }
    Store.save();
    stopTicker();
    UI.go('#/m/' + m.id + '/summary');
    if (r.winner) UI.banner('🏆 ' + esc(Store.teamName(sideTeam(m, r.winner))) + ' WIN!', Store.teamColor(sideTeam(m, r.winner)));
    else UI.banner('MATCH TIED', '#334155');
  }

  /* ================= SUMMARY ================= */
  function renderSummary(m) {
    const S = Store.state(m);
    const r = KEngine.result(m, S);
    const done = m.status === 'completed';
    const t = tourOf(m);
    let h = UI.topbar('Scorecard', done ? backHref(m) : '#/m/' + m.id, '<button class="iconbtn" data-act="print" aria-label="Print">' + UI.icon('print') + '</button>');
    h += '<main class="wrap summary" style="--ca:' + Store.teamColor(m.teamA) + ';--cb:' + Store.teamColor(m.teamB) + '">';
    h += '<div class="print-title">' + (t ? esc(t.name) + ' · ' : '') + esc(m.code) + (m.round ? ' · ' + esc(m.round) : '') + ' · ' + UI.fmtDate(m.startedAt) + '</div>';
    const winner = done && m.result ? m.result.winner : null;
    if (m.quick && m.result) {
      ['A', 'B'].forEach((s) => (r.main[s] = m.result['score' + s]));
      r.hasTB = !!m.result.hasTB;
      r.tb = { A: m.result.tbA || 0, B: m.result.tbB || 0 };
    }
    h += '<div class="final-card">';
    ['A', 'B'].forEach((s, i) => {
      const id = sideTeam(m, s);
      h += (i === 1 ? '<div class="fc-mid">' + (done ? 'FINAL' : '<span class="chip live"><span class="pulse"></span>LIVE</span>') + (r.hasTB ? '<small>TB ' + r.tb.A + '–' + r.tb.B + '</small>' : '') + '</div>' : '') +
        '<div class="fc-team' + (winner === s ? ' win' : '') + '" style="--tc:' + Store.teamColor(id) + '"><span class="team-badge" style="background:' + Store.teamColor(id) + '">' + esc(Store.teamShort(id)) + '</span>' +
        '<div class="fc-name">' + esc(Store.teamName(id)) + '</div><div class="fc-score">' + r.main[s] + '</div>' + (winner === s ? '<div class="fc-win">🏆 Winner</div>' : '') + '</div>';
    });
    h += '</div>';
    if (done && !winner) h += '<p class="center muted">Match tied</p>';
    if (done && m.result && m.result.by === 'manual') h += '<p class="center muted small">Winner decided by tie-breaker / golden raid</p>';
    if (m.quick) {
      h += '<div class="card center"><p>Only the final score was entered for this match, so there are no raid-by-raid stats.</p></div>';
      h += '<div class="row-wrap center mt noprint"><a class="btn primary" href="' + backHref(m) + '">' + (t ? 'Back to tournament' : 'Home') + '</a></div></main>';
      return h;
    }

    // breakdown
    const circ = S.ctx.circle;
    const rows = circ ? [['Raid points', 'raid'], ['Stop points', 'tackle'], ['Fouls & other', 'extra']] : [['Raid points', 'raid'], ['Tackle points', 'tackle'], ['All-out points', 'allOut'], ['Extras', 'extra']];
    h += '<div class="card"><h3>Points breakdown</h3><table class="cmp"><tbody>';
    rows.forEach(([l, k]) => (h += cmpRow(l, S.breakdown.A[k], S.breakdown.B[k])));
    if (!circ) {
      h += cmpRow('All-outs inflicted', S.allOutsSuffered.B, S.allOutsSuffered.A);
      h += cmpRow('Super raids', S.superRaids.A, S.superRaids.B);
      h += cmpRow('Super tackles', S.superTackles.A, S.superTackles.B);
    }
    h += cmpRow('Raids', S.raidCount.A, S.raidCount.B);
    h += '</tbody></table></div>';

    // top performers
    const all = Object.entries(S.players).filter(([pid]) => m.players[pid] && S.played[pid]).map(([pid, st]) => ({ pid, st, side: m.players[pid].side }));
    const best = (f) => all.slice().sort((a, b) => f(b.st) - f(a.st))[0];
    const br = best((s) => s.raidPoints);
    const bd = best((s) => s.tacklePoints);
    const bt = best((s) => s.raidPoints + s.tacklePoints);
    h += '<div class="perf">';
    [['⚡ Best raider', br, (s) => s.raidPoints + ' raid pts'], [circ ? '🛡 Best stopper (jaafi)' : '🛡 Best defender', bd, (s) => s.tacklePoints + (circ ? (s.tacklePoints === 1 ? ' stop' : ' stops') : ' tackle pts')], ['⭐ Most valuable', bt, (s) => s.raidPoints + s.tacklePoints + ' total pts']].forEach(([l, p, f]) => {
      if (!p || !f(p.st).match(/^[1-9]/)) return;
      h += '<div class="card perf-card" style="--tc:' + Store.teamColor(sideTeam(m, p.side)) + '"><div class="muted small">' + l + '</div><div class="perf-name">' + esc(KEngine.pname(m, p.pid)) + '</div><div class="muted small">' + esc(Store.teamName(sideTeam(m, p.side))) + '</div><div class="perf-val">' + f(p.st) + '</div></div>';
    });
    h += '</div>';

    // worm
    if (S.timeline.length > 2) h += '<div class="card"><h3>Score progression</h3>' + worm(m, S) + '</div>';

    // player tables
    ['A', 'B'].forEach((s) => {
      const id = sideTeam(m, s);
      const ps = S.squad[s].filter((pid) => m.players[pid]);
      if (circ) {
        h += '<div class="card table-card"><h3>' + UI.teamDot(id, 12) + ' ' + esc(Store.teamName(id)) + '</h3><div class="table-scroll"><table class="standings ptable"><thead><tr>' +
          '<th class="l">Player</th><th>Raids</th><th title="Points scored raiding">Raid pts</th><th title="Raids stopped or no touch">Failed raids</th><th title="Stops made / tried">Stops</th><th>Total</th></tr></thead><tbody>' +
          ps.map((pid) => {
            const st = stat(S, pid);
            return '<tr class="' + (S.played[pid] ? '' : 'dnp') + '"><td class="l">' + esc(KEngine.pname(m, pid)) + (st.yellow ? ' 🟨' : '') + (st.red ? ' 🟥' : '') + (S.played[pid] ? '' : ' <span class="muted tiny">did not play</span>') + '</td>' +
              '<td>' + st.raids + '</td><td><b>' + st.raidPoints + '</b></td><td>' + st.unsuccessfulRaids + '</td><td><b>' + st.tacklePoints + '</b>/' + st.tackleAttempts + '</td><td><b>' + (st.raidPoints + st.tacklePoints) + '</b></td></tr>';
          }).join('') + '</tbody></table></div></div>';
        return;
      }
      h += '<div class="card table-card"><h3>' + UI.teamDot(id, 12) + ' ' + esc(Store.teamName(id)) + '</h3><div class="table-scroll"><table class="standings ptable"><thead><tr>' +
        '<th class="l">Player</th><th title="Raids">Raids</th><th title="Successful / Empty / Unsuccessful">S/E/U</th><th title="Touch points">Touch</th><th title="Bonus points">Bonus</th><th title="Raid points">Raid pts</th>' +
        '<th title="Successful tackles / attempts">Tackles</th><th title="Tackle points">Tkl pts</th><th title="Times out">Out</th><th>Total</th></tr></thead><tbody>';
      ps.forEach((pid) => {
        const st = stat(S, pid);
        const played = S.played[pid];
        const tot = st.raidPoints + st.tacklePoints;
        h += '<tr class="' + (played ? '' : 'dnp') + '"><td class="l">' + esc(KEngine.pname(m, pid)) +
          (st.raidPoints >= 10 ? ' <span class="chip st">S10</span>' : '') + (st.tacklePoints >= 5 ? ' <span class="chip bonus">H5</span>' : '') +
          (st.yellow ? ' 🟨' : '') + (st.red ? ' 🟥' : '') + (played ? '' : ' <span class="muted tiny">did not play</span>') + '</td>' +
          '<td>' + st.raids + '</td><td>' + st.successfulRaids + '/' + st.emptyRaids + '/' + st.unsuccessfulRaids + '</td><td>' + st.touchPoints + '</td><td>' + st.bonusPoints + '</td><td><b>' + st.raidPoints + '</b></td>' +
          '<td>' + st.successfulTackles + '/' + st.tackleAttempts + '</td><td><b>' + st.tacklePoints + '</b></td><td>' + st.timesOut + '</td><td><b>' + tot + '</b></td></tr>';
      });
      h += '</tbody></table></div></div>';
    });

    h += '<div class="card"><h3>Play by play</h3>' + logHtml(m, S, false) + '</div>';
    h += '<div class="row-wrap center mt noprint">';
    if (!done) h += '<a class="btn primary" href="#/m/' + m.id + '">‹ Back to live scoring</a>';
    else {
      h += '<a class="btn primary" href="' + backHref(m) + '">' + (t ? 'Back to tournament' : 'Home') + '</a>';
      h += '<button class="btn ghost" data-act="reopenMatch" data-id="' + m.id + '">✎ Re-open to fix scoring</button>';
    }
    h += '<button class="btn ghost" data-act="print">' + UI.icon('print') + ' Print / PDF</button></div>';
    h += '</main>';
    return h;
  }
  function cmpRow(label, a, b) {
    const tot = a + b || 1;
    return '<tr><td class="cv">' + a + '</td><td class="cl"><div>' + label + '</div><div class="cbar"><i class="ca" style="width:' + (a / tot) * 100 + '%"></i><i class="cb" style="width:' + (b / tot) * 100 + '%"></i></div></td><td class="cv">' + b + '</td></tr>';
  }
  function worm(m, S) {
    const T = S.timeline;
    const W = 600;
    const H = 180;
    const pad = 24;
    const maxY = Math.max(5, ...T.map((p) => Math.max(p.A, p.B)));
    const x = (i) => pad + (i / (T.length - 1)) * (W - pad * 2);
    const y = (v) => H - pad - (v / maxY) * (H - pad * 2);
    const line = (s) => T.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[s]).toFixed(1)).join(' ');
    let grid = '';
    for (let v = 0; v <= maxY; v += Math.max(5, Math.ceil(maxY / 4 / 5) * 5)) grid += '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="grid"/><text x="2" y="' + (y(v) + 4) + '" class="axis">' + v + '</text>';
    // half markers
    let halves = '';
    S.log.forEach((e) => {
      if (e.t === 'period') {
        const idx = T.findIndex((p) => p.i > e.i);
        if (idx > 0) halves += '<line x1="' + x(idx - 0.5) + '" x2="' + x(idx - 0.5) + '" y1="' + pad + '" y2="' + (H - pad) + '" class="half"/>';
      }
    });
    return '<svg class="worm" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + grid + halves +
      '<path d="' + line('A') + '" stroke="' + Store.teamColor(m.teamA) + '" />' +
      '<path d="' + line('B') + '" stroke="' + Store.teamColor(m.teamB) + '" /></svg>' +
      '<div class="legend">' + ['A', 'B'].map((s) => '<span>' + UI.teamDot(sideTeam(m, s)) + esc(Store.teamName(sideTeam(m, s))) + '</span>').join('') + '</div>';
  }

  A.print = () => window.print();
  A.reopenMatch = async (el) => {
    const m = getMatch(el.dataset.id);
    const t = tourOf(m);
    const later = t ? Store.tournamentMatches(t.id).filter((x) => x.status !== 'scheduled' && [x.slotA, x.slotB].some((s) => s && s.matchId === m.id)) : [];
    const ok = await UI.confirm('Re-open this match?', 'You can fix entries and finish it again.' + (later.length ? '<br><b>Warning:</b> a later knockout match using this result has already started.' : ''), 'Re-open');
    if (!ok) return;
    m.status = 'live';
    delete m.result;
    delete m.manualWinner;
    if (!m.clock) m.clock = { remaining: 0, running: false };
    if (t) KTour.resolveSlots(Store.data, t);
    Store.save();
    UI.go('#/m/' + m.id);
  };

  // keyboard shortcuts on live screen (for laptops)
  document.addEventListener('keydown', (e) => {
    if (UI.route.name !== 'm' || document.getElementById('modal')) return;
    const m = cur();
    if (!m || m.status !== 'live' || UI.route.params[1]) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      A.undo();
    } else if (e.key === ' ' && e.target === document.body) {
      e.preventDefault();
      A.clockToggle();
    } else if (e.key === 'Escape' && LS && LS.step === 'raid') {
      A.cancelRaid();
    }
  });
})();

/* Quick result: enter only the final score (no live scoring) */
(function () {
  'use strict';
  const { esc } = UI;
  const A = UI.actions;
  A.quickResult = (el) => {
    const m = Store.data.matches[el.dataset.id];
    UI.closeModal();
    const nA = esc(Store.teamName(m.teamA));
    const nB = esc(Store.teamName(m.teamB));
    UI.modal(
      '<h2>Enter final score</h2><p class="muted small">For a match that was not scored raid by raid. Counts in the table, but has no player stats.</p>' +
        '<div class="qr-grid"><label>' + nA + '<input class="input big" type="number" min="0" inputmode="numeric" id="qrA" autofocus></label>' +
        '<label>' + nB + '<input class="input big" type="number" min="0" inputmode="numeric" id="qrB"></label></div>' +
        '<div class="field mt" id="qrTie" hidden><label>Tied — who won the tie-breaker?</label><div class="seg">' +
        '<button data-act="qrWin" data-s="A">' + nA + '</button><button data-act="qrWin" data-s="B">' + nB + '</button><button class="on" data-act="qrWin" data-s="">Nobody (draw)</button></div></div>' +
        '<div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="qrSave" data-id="' + m.id + '">Save result</button></div>',
      {
        onMount: (box) =>
          box.addEventListener('input', () => {
            const a = box.querySelector('#qrA').value;
            const b = box.querySelector('#qrB').value;
            box.querySelector('#qrTie').hidden = !(a !== '' && a === b);
          }),
      }
    );
  };
  A.qrWin = (el) => {
    el.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
  };
  A.qrSave = (el) => {
    const m = Store.data.matches[el.dataset.id];
    const a = parseInt(document.getElementById('qrA').value, 10);
    const b = parseInt(document.getElementById('qrB').value, 10);
    if (isNaN(a) || isNaN(b)) return UI.toast('Enter both scores', 'bad');
    let winner = a > b ? 'A' : b > a ? 'B' : null;
    let by = 'normal';
    if (!winner) {
      const on = document.querySelector('#qrTie .on');
      winner = on && on.dataset.s ? on.dataset.s : null;
      if (winner) by = 'manual';
    }
    UI.setQuickResult(m, a, b, winner, by);
    UI.closeModal();
    UI.refresh();
    UI.toast('Result saved', 'good');
  };
  UI.setQuickResult = (m, a, b, winner, by) => {
    m.quick = true;
    m.events = [];
    m.status = 'completed';
    m.completedAt = Date.now();
    m.result = { scoreA: a, scoreB: b, tbA: 0, tbB: 0, hasTB: false, winner, winnerTeam: winner ? m['team' + winner] : null, by: by || 'normal' };
    Store.touch(m);
    const t = m.tournamentId && Store.data.tournaments[m.tournamentId];
    if (t) {
      KTour.resolveSlots(Store.data, t);
      t.updatedAt = Date.now();
    }
    Store.save();
  };
})();
