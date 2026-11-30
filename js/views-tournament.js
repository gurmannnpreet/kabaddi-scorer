/* New tournament wizard, tournament dashboard, quick match */
(function () {
  'use strict';
  const { esc } = UI;
  const A = UI.actions;

  /* ================= NEW TOURNAMENT ================= */
  let W = null;
  function resetWizard() {
    W = {
      name: '',
      teamIds: [],
      format: { type: 'league_ko', legs: 1, qualifiers: 4, playoff: 'standard', groupsCount: 2, perGroup: 2, thirdPlace: false },
      cfg: { halfMinutes: 20, raidSeconds: 30, style: 'pkl' },
      points: Object.assign({}, KTour.DEFAULT_POINTS),
      leagueTiebreak: false,
    };
  }

  const FORMATS = {
    league: { title: 'League', sub: 'Round robin — every team plays every other team', icon: '🔁' },
    knockout: { title: 'Knockout', sub: 'Lose and you are out. Byes added automatically', icon: '⚔️' },
    league_ko: { title: 'League + Playoffs', sub: 'Round robin, then top teams play knockouts (PKL style)', icon: '🏆' },
    groups_ko: { title: 'Groups + Knockout', sub: 'Teams split into groups, group toppers go to knockouts', icon: '🧩' },
  };

  UI.views.new = {
    render() {
      if (!W) resetWizard();
      const teams = Object.values(Store.data.teams).sort((a, b) => a.name.localeCompare(b.name));
      W.teamIds = W.teamIds.filter((id) => Store.team(id));
      const n = W.teamIds.length;
      const f = W.format;

      let h = UI.topbar('New Tournament', '#/');
      h += '<main class="wrap narrow">';

      // 1. name
      h += '<section class="step"><div class="step-n">1</div><div class="step-body"><h2>Tournament name</h2>' +
        '<input class="input big" id="tName" placeholder="e.g. Village Kabaddi Cup 2026" value="' + esc(W.name) + '" data-input="wName"></div></section>';

      // 2. teams
      h += '<section class="step"><div class="step-n">2</div><div class="step-body"><h2>Teams <span class="pill">' + n + ' selected</span></h2>' +
        '<p class="muted small">Tap to select. The order you tap is the seeding (1st tap = seed 1).</p><div class="team-pick">';
      teams.forEach((t) => {
        const idx = W.teamIds.indexOf(t.id);
        h += '<button class="team-chip' + (idx >= 0 ? ' on' : '') + '" data-act="wToggleTeam" data-id="' + t.id + '" style="--tc:' + t.color + '">' +
          (idx >= 0 ? '<span class="seed">' + (idx + 1) + '</span>' : '<span class="seed empty"></span>') +
          '<span class="tc-name">' + esc(t.name) + '</span><span class="muted small">' + t.players.length + 'p</span></button>';
      });
      h += '</div>' +
        '<form class="row-wrap mt" data-submit="wAddTeam"><input class="input grow" name="name" placeholder="Add a new team by name" autocomplete="off"><button class="btn">' + UI.icon('plus') + ' Add team</button></form>' +
        '<div class="row-wrap mt small"><button class="btn ghost sm" data-act="wSelectAll">Select all</button><button class="btn ghost sm" data-act="wShuffle">Shuffle seeds</button>' +
        '<button class="btn ghost sm" data-act="wQuickTeams">+ Add several blank teams</button></div>' +
        '</div></section>';

      // 3. format
      h += '<section class="step"><div class="step-n">3</div><div class="step-body"><h2>Format</h2><div class="format-grid">';
      Object.entries(FORMATS).forEach(([k, v]) => {
        h += '<button class="format-card' + (f.type === k ? ' on' : '') + '" data-act="wFormat" data-v="' + k + '"><span class="fi">' + v.icon + '</span><b>' + v.title + '</b><span class="muted small">' + v.sub + '</span></button>';
      });
      h += '</div><div class="format-opts">';
      if (f.type !== 'knockout') {
        h += optSeg('League matches', 'legs', [[1, 'Play once'], [2, 'Home & away (twice)']], f.legs);
      }
      if (f.type === 'groups_ko') {
        const maxG = Math.max(2, Math.floor(n / 2));
        h += optSeg('Number of groups', 'groupsCount', [2, 3, 4].filter((g) => g <= maxG || g === 2).map((g) => [g, g + ' groups']), f.groupsCount);
        h += optSeg('Teams going to knockout from each group', 'perGroup', [[1, 'Top 1'], [2, 'Top 2'], [4, 'Top 4']], f.perGroup);
      }
      if (f.type === 'league_ko') {
        const qs = [[2, 'Top 2 → Final'], [4, 'Top 4 → Semis'], ['6pkl', 'Top 6 → PKL 2019-24 playoffs'], ['8qf', 'Top 8 → Quarters'], ['8pkl', 'Top 8 → PKL 2025 playoffs']].filter((q) => parseInt(q[0], 10) <= Math.max(n, 2));
        const cur = f.qualifiers === 6 ? '6pkl' : f.qualifiers === 8 ? (f.playoff === 'pkl8' ? '8pkl' : '8qf') : f.qualifiers;
        h += optSeg('Who qualifies for playoffs', 'qualifiers', qs, cur);
      }
      if (f.type !== 'league') {
        h += optSeg('Third place match', 'thirdPlace', [[false, 'No'], [true, 'Yes']], f.thirdPlace);
      }
      h += '</div>';
      if (n >= 2) {
        const s = KTour.formatSummary(n, f);
        h += '<div class="summary-box">📋 <b>' + s.total + ' matches</b> in total' + (s.league && s.ko ? ' (' + s.league + ' league + ' + s.ko + ' knockout)' : '') + '</div>';
        if (f.type === 'groups_ko') {
          const G = Math.max(2, Math.min(f.groupsCount, Math.floor(n / 2)));
          if (G * f.perGroup > n) h += '<div class="warn">Not enough teams for that many qualifiers.</div>';
        }
      }
      h += '</div></section>';

      // 4. rules
      h += '<section class="step"><div class="step-n">4</div><div class="step-body"><h2>Match rules</h2>' +
        UI.styleSeg(W.cfg.style, 'wStyle', '') +
        '<div class="grid3 mt">' +
        numField('Minutes per half', 'cfg.halfMinutes', W.cfg.halfMinutes) +
        numField('Raid time (sec)', 'cfg.raidSeconds', W.cfg.raidSeconds) +
        '</div>' + (W.format.type !== 'knockout' ? '<div class="field mt"><label>If a league match is tied</label><div class="seg">' +
          '<button class="' + (!W.leagueTiebreak ? 'on' : '') + '" data-act="wOpt" data-k="leagueTiebreak" data-v="false">It stays a tie</button>' +
          '<button class="' + (W.leagueTiebreak ? 'on' : '') + '" data-act="wOpt" data-k="leagueTiebreak" data-v="true">Tie-breaker decides a winner (PKL 2025)</button></div></div>' : '') +
        '<details class="mt"><summary>League points (PKL default: 5 / 3 / 1 / 0)</summary><div class="grid3 mt">' +
        numField('Win', 'points.win', W.points.win) +
        numField('Tie', 'points.tie', W.points.tie) +
        numField('Close loss', 'points.closeLoss', W.points.closeLoss) +
        numField('Close loss margin (≤)', 'points.closeMargin', W.points.closeMargin) +
        numField('Loss', 'points.loss', W.points.loss) +
        '</div></details></div></section>';

      h += '<div class="sticky-cta"><button class="btn primary xl" data-act="wCreate"' + (n < 2 ? ' disabled' : '') + '>Create tournament ›</button></div>';
      h += '</main>';
      return h;
    },
  };

  function optSeg(label, key, opts, cur) {
    return '<div class="field"><label>' + label + '</label><div class="seg">' +
      opts.map(([v, l]) => '<button class="' + (String(cur) === String(v) ? 'on' : '') + '" data-act="wOpt" data-k="' + key + '" data-v="' + v + '">' + l + '</button>').join('') +
      '</div></div>';
  }
  function numField(label, key, v) {
    return '<div class="field"><label>' + label + '</label><input class="input" type="number" min="0" inputmode="numeric" value="' + v + '" data-change="wNum" data-k="' + key + '"></div>';
  }

  A.wName = (el) => (W.name = el.value);
  A.wToggleTeam = (el) => {
    const id = el.dataset.id;
    const i = W.teamIds.indexOf(id);
    if (i >= 0) W.teamIds.splice(i, 1);
    else W.teamIds.push(id);
    UI.refresh();
  };
  A.wAddTeam = (form) => {
    const name = form.name.value.trim();
    if (!name) return;
    const t = Store.newTeam(name);
    Store.save();
    W.teamIds.push(t.id);
    UI.refresh();
    const inp = document.querySelector('[data-submit="wAddTeam"] input');
    inp && inp.focus();
  };
  A.wSelectAll = () => {
    Object.keys(Store.data.teams).forEach((id) => !W.teamIds.includes(id) && W.teamIds.push(id));
    UI.refresh();
  };
  A.wShuffle = () => {
    for (let i = W.teamIds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [W.teamIds[i], W.teamIds[j]] = [W.teamIds[j], W.teamIds[i]];
    }
    UI.refresh();
  };
  A.wQuickTeams = async () => {
    const v = await UI.prompt('How many teams to add?', '4', { type: 'number', ok: 'Add' });
    const n = parseInt(v, 10);
    if (!n || n < 1 || n > 32) return;
    const base = Object.keys(Store.data.teams).length;
    for (let i = 1; i <= n; i++) {
      const t = Store.newTeam('Team ' + (base + i));
      W.teamIds.push(t.id);
    }
    Store.save();
    UI.toast(n + ' teams added. Add players later from Teams, or before each match.', 'good', 3500);
    UI.refresh();
  };
  A.wFormat = (el) => {
    W.format.type = el.dataset.v;
    UI.refresh();
  };
  A.wStyle = (el) => {
    W.cfg.style = el.dataset.v;
    UI.refresh();
  };
  A.wOpt = (el) => {
    let v = el.dataset.v;
    if (v === 'true' || v === 'false') v = v === 'true';
    else if (!isNaN(Number(v))) v = Number(v);
    W.format[el.dataset.k] = v;
    if (el.dataset.k === 'qualifiers') {
      const raw = el.dataset.v;
      W.format.qualifiers = parseInt(raw, 10);
      W.format.playoff = raw === '6pkl' ? 'pkl' : raw === '8pkl' ? 'pkl8' : 'standard';
    }
    if (el.dataset.k === 'leagueTiebreak') {
      W.leagueTiebreak = v;
      delete W.format.leagueTiebreak;
    }
    UI.refresh();
  };
  A.wNum = (el) => {
    const [obj, k] = el.dataset.k.split('.');
    W[obj][k] = Math.max(0, Number(el.value) || 0);
  };
  A.wCreate = () => {
    const name = (document.getElementById('tName').value || '').trim() || 'Kabaddi Tournament';
    if (W.teamIds.length < 2) return UI.toast('Select at least 2 teams', 'bad');
    const f = Object.assign({}, W.format);
    if (f.type === 'league_ko') f.qualifiers = Math.min(f.qualifiers, W.teamIds.length);
    const t = {
      id: Store.uid('T'),
      name,
      teamIds: W.teamIds.slice(),
      stages: [],
      format: f,
      settings: {
        matchConfig: Object.assign(W.cfg.style === 'circle' ? Object.assign({}, KEngine.CIRCLE_CONFIG) : {}, { halfMinutes: W.cfg.halfMinutes || 20, raidSeconds: W.cfg.raidSeconds || 30 }),
        points: Object.assign({}, W.points),
        leagueTiebreak: !!W.leagueTiebreak,
      },
      createdAt: Date.now(),
    };
    Store.data.tournaments[t.id] = t;
    KTour.applyFormat(Store.data, t, f);
    Store.save();
    resetWizard();
    UI.toast('Tournament created 🎉', 'good');
    UI.go('#/t/' + t.id);
  };

  /* ================= TOURNAMENT DASHBOARD ================= */
  const TABS = [
    ['matches', 'Matches'],
    ['table', 'Table'],
    ['bracket', 'Bracket'],
    ['stats', 'Stats'],
    ['teams', 'Teams'],
    ['settings', 'Settings'],
  ];

  UI.views.t = {
    render(id, tab) {
      const t = Store.data.tournaments[id];
      if (!t) return UI.topbar('Not found', '#/') + '<main class="wrap"><p>Tournament not found.</p></main>';
      if (KTour.resolveSlots(Store.data, t)) Store.save();
      tab = tab || 'matches';
      const hasLeague = t.stages.some((s) => s.type === 'league');
      const hasKO = t.stages.some((s) => s.type === 'knockout');
      const tabs = TABS.filter(([k]) => (k !== 'table' || hasLeague) && (k !== 'bracket' || hasKO));
      UI.returnTo = '#/t/' + id + '/' + tab;

      let h = UI.topbar(esc(t.name), '#/');
      h += '<nav class="tabs">' + tabs.map(([k, l]) => '<a href="#/t/' + id + '/' + k + '" class="' + (k === tab ? 'on' : '') + '">' + l + '</a>').join('') + '</nav>';
      h += '<main class="wrap">';
      const champ = UI.championOf(t);
      if (champ) {
        h += '<div class="champion-card" style="--tc:' + Store.teamColor(champ) + '"><span class="big-trophy">🏆</span><div><div class="muted small">CHAMPIONS</div><div class="champ-name">' + esc(Store.teamName(champ)) + '</div></div></div>';
      }
      if (tab === 'matches') h += renderMatches(t);
      else if (tab === 'table') h += renderTable(t);
      else if (tab === 'bracket') h += renderBracket(t);
      else if (tab === 'stats') h += renderStats(t);
      else if (tab === 'teams') h += renderTeams(t);
      else if (tab === 'settings') h += renderSettings(t);
      h += '</main>';
      return h;
    },
  };

  function renderMatches(t) {
    let h = '';
    const all = Store.tournamentMatches(t.id);
    const next = all
      .filter((m) => m.status !== 'completed' && m.teamA && m.teamB)
      .sort((a, b) => (a.status === 'live' ? -1 : 0) - (b.status === 'live' ? -1 : 0) || stageIdx(t, a) - stageIdx(t, b) || a.roundIndex - b.roundIndex || num(a.code) - num(b.code))[0];
    if (next) {
      const live = next.status === 'live';
      h += '<a class="next-match" href="' + UI.matchHref(next) + '">' +
        '<div class="muted small">' + (live ? '🔴 LIVE NOW' : 'NEXT MATCH') + ' · ' + esc(next.code) + ' · ' + esc(next.round) + '</div>' +
        '<div class="nm-teams"><span>' + UI.teamDot(next.teamA, 14) + esc(Store.teamName(next.teamA)) + '</span><span class="vs">vs</span><span>' + UI.teamDot(next.teamB, 14) + esc(Store.teamName(next.teamB)) + '</span></div>' +
        '<span class="btn primary">' + (live ? 'Continue scoring ›' : 'Start match ›') + '</span></a>';
    }
    t.stages.forEach((stage) => {
      const ms = KTour.stageMatches(Store.data, stage);
      const done = ms.filter((m) => m.status === 'completed').length;
      h += '<div class="section-row"><h2 class="section">' + esc(stage.name) + ' <span class="pill">' + done + '/' + ms.length + '</span></h2>' +
        '<button class="btn ghost sm" data-act="addMatch" data-t="' + t.id + '" data-s="' + stage.id + '">' + UI.icon('plus') + ' Match</button></div>';
      const groupsById = {};
      (stage.groups || []).forEach((g) => (groupsById[g.id] = g));
      let lastRound = null;
      h += '<div class="list">';
      ms.forEach((m) => {
        if (m.round !== lastRound) {
          h += '<div class="round-head">' + esc(m.round || 'Matches') + '</div>';
          lastRound = m.round;
        }
        h += UI.matchRow(m, { menu: true });
      });
      if (!ms.length) h += '<p class="muted">No matches in this stage.</p>';
      h += '</div>';
    });
    h += '<div class="row-wrap mt"><button class="btn" data-act="addStage" data-t="' + t.id + '">' + UI.icon('plus') + ' Add stage (league / knockout)</button></div>';
    return h;
  }
  function stageIdx(t, m) {
    return t.stages.findIndex((s) => s.id === m.stageId);
  }
  function num(c) {
    const n = parseInt(String(c || '').replace(/\D/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }

  function renderTable(t) {
    let h = '';
    const pts = Object.assign({}, KTour.DEFAULT_POINTS, t.settings.points || {});
    t.stages.filter((s) => s.type === 'league').forEach((stage) => {
      h += '<h2 class="section">' + esc(stage.name) + '</h2>';
      // which ranks qualify?
      const qualRanks = {};
      Object.values(Store.data.matches).forEach((m) => {
        if (m.tournamentId !== t.id) return;
        ['slotA', 'slotB'].forEach((k) => {
          const s = m[k];
          if (s && s.kind === 'rank' && s.stageId === stage.id) qualRanks[(s.groupId || 'all') + ':' + s.rank] = true;
        });
      });
      stage.groups.forEach((g) => {
        const rows = KTour.standings(Store.data, t, stage, stage.groups.length > 1 ? g.id : null);
        h += '<div class="card table-card">' + (stage.groups.length > 1 ? '<h3>' + esc(g.name) + '</h3>' : '') +
          '<div class="table-scroll"><table class="standings"><thead><tr><th>#</th><th class="l">Team</th><th>P</th><th>W</th><th>L</th><th>T</th><th>+/-</th><th class="hide-sm">For</th><th class="hide-sm">Agst</th><th class="hide-sm">Form</th><th>Pts</th></tr></thead><tbody>';
        rows.forEach((r, i) => {
          const q = qualRanks[(stage.groups.length > 1 ? g.id : 'all') + ':' + (i + 1)];
          h += '<tr class="' + (q ? 'q' : '') + '"><td>' + (i + 1) + '</td><td class="l team-cell">' + UI.teamDot(r.teamId) + esc(Store.teamName(r.teamId)) + '</td>' +
            '<td>' + r.P + '</td><td>' + r.W + '</td><td>' + r.L + '</td><td>' + r.T + '</td><td>' + (r.SD > 0 ? '+' : '') + r.SD + '</td>' +
            '<td class="hide-sm">' + r.SF + '</td><td class="hide-sm">' + r.SA + '</td>' +
            '<td class="hide-sm form">' + r.form.slice(-5).map((x) => '<i class="f' + x + '">' + x + '</i>').join('') + '</td>' +
            '<td><b>' + r.Pts + '</b></td></tr>';
        });
        h += '</tbody></table></div></div>';
      });
      h += '<p class="muted small">Points: Win ' + pts.win + ' · Tie ' + pts.tie + ' · Loss by ≤' + pts.closeMargin + ' = ' + pts.closeLoss + ' · Loss ' + pts.loss + '. Highlighted rows qualify.</p>';
    });
    return h;
  }

  function renderBracket(t) {
    let h = '';
    t.stages.filter((s) => s.type === 'knockout').forEach((stage) => {
      const ms = KTour.stageMatches(Store.data, stage);
      const rounds = [];
      ms.forEach((m) => {
        let r = rounds.find((x) => x.idx === m.roundIndex && (m.code === '3P') === x.third);
        if (!r) {
          r = { idx: m.roundIndex, name: m.round, third: m.code === '3P', ms: [] };
          rounds.push(r);
        }
        r.ms.push(m);
      });
      rounds.sort((a, b) => a.idx - b.idx || (a.third ? 1 : -1));
      h += '<h2 class="section">' + esc(stage.name) + '</h2><div class="bracket">';
      rounds.forEach((r) => {
        h += '<div class="br-col"><div class="br-head">' + esc(r.name) + '</div><div class="br-matches">';
        r.ms.forEach((m) => {
          const side = (s) => {
            const id = m['team' + s];
            const win = m.result && m.result.winnerTeam && m.result.winnerTeam === id;
            const sc = m.status === 'completed' && m.result ? m.result['score' + s] : m.status === 'live' ? Store.state(m).score[s] : '';
            return '<div class="br-team' + (win ? ' win' : '') + (id ? '' : ' tbd') + '">' + (id ? UI.teamDot(id) : '') +
              '<span>' + esc(id ? Store.teamName(id) : KTour.slotLabel(Store.data, t, m['slot' + s])) + '</span><b>' + sc + '</b></div>';
          };
          h += '<a class="br-match" href="' + UI.matchHref(m) + '"><span class="br-code">' + esc(m.code) + (m.status === 'live' ? ' · LIVE' : '') + '</span>' + side('A') + side('B') + '</a>';
        });
        h += '</div></div>';
      });
      h += '</div>';
    });
    return h;
  }

  /* ----- stats ----- */
  function aggregate(t) {
    const players = {};
    const teams = {};
    t.teamIds.forEach((id) => (teams[id] = { teamId: id, raid: 0, tackle: 0, allOut: 0, extra: 0, allOutsInflicted: 0, allOutsConceded: 0, superTackles: 0, superRaids: 0, played: 0 }));
    Store.tournamentMatches(t.id).forEach((m) => {
      if (m.status === 'scheduled' || !m.events.length) return;
      const S = Store.state(m);
      ['A', 'B'].forEach((s) => {
        const tid = m['team' + s];
        const T = teams[tid] || (teams[tid] = { teamId: tid, raid: 0, tackle: 0, allOut: 0, extra: 0, allOutsInflicted: 0, allOutsConceded: 0, superTackles: 0, superRaids: 0, played: 0 });
        const b = S.breakdown[s];
        T.raid += b.raid;
        T.tackle += b.tackle;
        T.allOut += b.allOut;
        T.extra += b.extra;
        T.allOutsConceded += S.allOutsSuffered[s];
        T.allOutsInflicted += S.allOutsSuffered[s === 'A' ? 'B' : 'A'];
        T.superTackles += S.superTackles[s];
        T.superRaids += S.superRaids[s];
        if (m.status === 'completed') T.played++;
      });
      Object.entries(S.players).forEach(([pid, st]) => {
        const info = m.players[pid];
        if (!info) return;
        if (!S.played[pid]) return;
        const P = players[pid] || (players[pid] = { pid, name: info.name, number: info.number, teamId: m['team' + info.side], matches: 0, super10: 0, high5: 0, ...KEngine.blankStats() });
        P.matches++;
        KEngine.STAT_KEYS.forEach((k) => (P[k] += st[k]));
        if (st.raidPoints >= 10) P.super10++;
        if (st.tacklePoints >= 5) P.high5++;
      });
    });
    return { players: Object.values(players), teams: Object.values(teams) };
  }
  UI.aggregateTournament = aggregate;

  const BOARDS = [
    ['total', 'Most points', (p) => p.raidPoints + p.tacklePoints, (p) => 'R ' + p.raidPoints + ' · T ' + p.tacklePoints],
    ['raid', 'Top raiders', (p) => p.raidPoints, (p) => p.successfulRaids + '/' + p.raids + ' successful raids · ' + p.super10 + ' Super 10s'],
    ['tackle', 'Top defenders', (p) => p.tacklePoints, (p) => p.successfulTackles + '/' + p.tackleAttempts + ' tackles · ' + p.high5 + ' High 5s'],
    ['super10', 'Super 10s', (p) => p.super10, (p) => p.raidPoints + ' raid pts'],
    ['high5', 'High 5s', (p) => p.high5, (p) => p.tacklePoints + ' tackle pts'],
    ['superRaids', 'Super raids', (p) => p.superRaids, (p) => p.raidPoints + ' raid pts'],
    ['superTackles', 'Super tackles', (p) => p.superTackles, (p) => p.tacklePoints + ' tackle pts'],
  ];
  let statBoard = 'total';

  function renderStats(t) {
    const agg = aggregate(t);
    if (!agg.players.length) return '<div class="empty"><p>No stats yet.</p><p class="muted">Stats appear as soon as matches are scored.</p></div>';
    let h = '<div class="seg scroll mb">' + BOARDS.map(([k, l]) => '<button class="' + (statBoard === k ? 'on' : '') + '" data-act="statBoard" data-v="' + k + '">' + l + '</button>').join('') + '</div>';
    const b = BOARDS.find((x) => x[0] === statBoard);
    const rows = agg.players.map((p) => ({ p, v: b[2](p) })).filter((r) => r.v > 0).sort((x, y) => y.v - x.v || x.p.matches - y.p.matches).slice(0, 20);
    h += '<div class="card leaderboard">';
    if (!rows.length) h += '<p class="muted">Nobody yet.</p>';
    rows.forEach((r, i) => {
      h += '<div class="lb-row"><span class="lb-rank r' + (i + 1) + '">' + (i + 1) + '</span>' +
        '<span class="lb-num" style="background:' + Store.teamColor(r.p.teamId) + '">' + esc(r.p.number) + '</span>' +
        '<div class="grow"><div class="lb-name">' + esc(r.p.name) + '</div><div class="muted small">' + esc(Store.teamName(r.p.teamId)) + ' · ' + r.p.matches + ' match' + (r.p.matches === 1 ? '' : 'es') + ' · ' + b[3](r.p) + '</div></div>' +
        '<span class="lb-val">' + r.v + '</span></div>';
    });
    h += '</div>';

    h += '<h2 class="section">Team stats</h2><div class="card table-card"><div class="table-scroll"><table class="standings"><thead><tr><th class="l">Team</th><th>Raid</th><th>Tackle</th><th>All-out pts</th><th>Extras</th><th>All-outs inflicted</th><th>All-outs conceded</th><th>Super tackles</th></tr></thead><tbody>';
    agg.teams.sort((a, b) => b.raid + b.tackle + b.allOut + b.extra - (a.raid + a.tackle + a.allOut + a.extra)).forEach((T) => {
      h += '<tr><td class="l team-cell">' + UI.teamDot(T.teamId) + esc(Store.teamName(T.teamId)) + '</td><td>' + T.raid + '</td><td>' + T.tackle + '</td><td>' + T.allOut + '</td><td>' + T.extra + '</td><td>' + T.allOutsInflicted + '</td><td>' + T.allOutsConceded + '</td><td>' + T.superTackles + '</td></tr>';
    });
    h += '</tbody></table></div></div>';
    return h;
  }
  A.statBoard = (el) => {
    statBoard = el.dataset.v;
    UI.refresh();
  };

  function renderTeams(t) {
    let h = '<div class="cards">';
    t.teamIds.forEach((id) => {
      const tm = Store.team(id);
      if (!tm) return;
      h += '<a class="card team-card" href="#/team/' + id + '" style="--tc:' + tm.color + '"><span class="team-badge" style="background:' + tm.color + '">' + esc(tm.short || Store.makeShort(tm.name)) + '</span>' +
        '<div><div class="tour-title">' + esc(tm.name) + '</div><div class="muted small">' + tm.players.length + ' players' + (tm.players.length < 7 ? ' · <span class="warn-text">needs at least 7</span>' : '') + '</div></div></a>';
    });
    h += '</div><p class="muted small mt">Tap a team to edit its players.</p>';
    return h;
  }

  function renderSettings(t) {
    const c = t.settings.matchConfig || {};
    const p = Object.assign({}, KTour.DEFAULT_POINTS, t.settings.points || {});
    let h = '<div class="card narrow-card">' +
      '<div class="field"><label>Tournament name</label><input class="input big" value="' + esc(t.name) + '" data-change="tSet" data-k="name" data-t="' + t.id + '"></div>' +
      UI.styleSeg(c.style || 'pkl', 'tStyle', ' data-t="' + t.id + '"') +
      '<div class="grid3 mt">' +
      tNum('Minutes per half', 'matchConfig.halfMinutes', c.halfMinutes || 20, t) +
      tNum('Raid time (sec)', 'matchConfig.raidSeconds', c.raidSeconds || 30, t) +
      '</div><h3 class="mt">League points</h3><div class="grid3">' +
      tNum('Win', 'points.win', p.win, t) + tNum('Tie', 'points.tie', p.tie, t) + tNum('Close loss', 'points.closeLoss', p.closeLoss, t) +
      tNum('Close loss margin (≤)', 'points.closeMargin', p.closeMargin, t) + tNum('Loss', 'points.loss', p.loss, t) +
      '</div><div class="field mt"><label>If a league match is tied</label><div class="seg">' +
      '<button class="' + (!t.settings.leagueTiebreak ? 'on' : '') + '" data-act="tTiebreak" data-t="' + t.id + '" data-v="0">It stays a tie</button>' +
      '<button class="' + (t.settings.leagueTiebreak ? 'on' : '') + '" data-act="tTiebreak" data-t="' + t.id + '" data-v="1">Tie-breaker decides a winner</button></div></div>' +
      '<p class="muted small">Rule changes apply to matches that have not started yet. Points changes update the table immediately.</p></div>';
    const leagueLeft = Store.tournamentMatches(t.id).filter((m) => m.status === 'scheduled' && m.teamA && m.teamB && (t.stages.find((s) => s.id === m.stageId) || {}).type === 'league').length;
    h += '<div class="card narrow-card"><h3>Practice helper</h3><p class="muted small">Fill the remaining league matches with random final scores, so you can jump straight to the playoffs and try them out. ' +
      'Don\'t use this in a real tournament.</p><button class="btn" data-act="simLeague" data-t="' + t.id + '"' + (leagueLeft ? '' : ' disabled') + '>🎲 Fill ' + leagueLeft + ' league matches with random results</button></div>';
    h += '<div class="danger-zone"><button class="btn danger ghost" data-act="delTournament" data-t="' + t.id + '">' + UI.icon('trash') + ' Delete tournament</button></div>';
    return h;
  }
  function tNum(label, key, v, t) {
    return '<div class="field"><label>' + label + '</label><input class="input" type="number" min="0" inputmode="numeric" value="' + v + '" data-change="tSet" data-k="' + key + '" data-t="' + t.id + '"></div>';
  }
  A.tStyle = (el) => {
    const t = Store.data.tournaments[el.dataset.t];
    const c = (t.settings.matchConfig = t.settings.matchConfig || {});
    if (el.dataset.v === 'circle') Object.assign(c, { style: 'circle', playersOnMat: 8, maxSubs: 4 });
    else {
      c.style = 'pkl';
      delete c.playersOnMat;
      delete c.maxSubs;
    }
    t.updatedAt = Date.now();
    Store.save();
    UI.toast('Saved — applies to matches not started yet', 'good', 1500);
    UI.refresh();
  };
  A.tSet = (el) => {
    const t = Store.data.tournaments[el.dataset.t];
    const k = el.dataset.k;
    if (k === 'name') {
      if (el.value.trim()) t.name = el.value.trim();
    } else {
      const [o, f] = k.split('.');
      t.settings[o] = t.settings[o] || {};
      t.settings[o][f] = Math.max(0, Number(el.value) || 0);
    }
    t.updatedAt = Date.now();
    Store.save();
    UI.toast('Saved', 'good', 1000);
  };
  A.tTiebreak = (el) => {
    const t = Store.data.tournaments[el.dataset.t];
    t.settings.leagueTiebreak = el.dataset.v === '1';
    Store.save();
    UI.refresh();
  };
  A.simLeague = async (el) => {
    const t = Store.data.tournaments[el.dataset.t];
    const ok = await UI.confirm('Fill league with random results?', 'Every unplayed league match gets a random final score. You can reset any match later from its ⋯ menu.', 'Fill results');
    if (!ok) return;
    const ms = Store.tournamentMatches(t.id).filter((m) => m.status === 'scheduled' && m.teamA && m.teamB && (t.stages.find((s) => s.id === m.stageId) || {}).type === 'league');
    const rnd = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
    ms.forEach((m) => {
      const a = rnd(22, 48);
      let b = rnd(22, 48);
      if (Math.random() < 0.06) b = a;
      let w = a > b ? 'A' : b > a ? 'B' : null;
      if (!w && t.settings.leagueTiebreak) w = Math.random() < 0.5 ? 'A' : 'B';
      UI.setQuickResult(m, a, b, w, a === b && w ? 'manual' : 'normal');
    });
    UI.toast(ms.length + ' results filled. Playoffs are ready!', 'good', 3000);
    UI.go('#/t/' + t.id + '/table');
  };
  A.delTournament = async (el) => {
    const t = Store.data.tournaments[el.dataset.t];
    const ok = await UI.confirm('Delete “' + esc(t.name) + '”?', 'All its matches and scores will be deleted. Teams are kept.', 'Delete tournament', true);
    if (!ok) return;
    Store.deleteTournament(t.id);
    Store.save();
    UI.go('#/');
  };

  /* ----- match menu ----- */
  A.matchMenu = (el) => {
    const m = Store.data.matches[el.dataset.id];
    const t = Store.data.tournaments[m.tournamentId];
    const title = esc(m.code) + ' · ' + esc(m.teamA ? Store.teamName(m.teamA) : KTour.slotLabel(Store.data, t, m.slotA)) + ' vs ' + esc(m.teamB ? Store.teamName(m.teamB) : KTour.slotLabel(Store.data, t, m.slotB));
    let h = '<h2>' + title + '</h2><div class="menu-list">';
    if (m.teamA && m.teamB) h += '<a class="menu-item" href="' + UI.matchHref(m) + '" data-act="closeModalNav">▶ ' + (m.status === 'completed' ? 'View scorecard' : m.status === 'live' ? 'Continue scoring' : 'Start match') + '</a>';
    if (m.status === 'scheduled' && m.teamA && m.teamB) h += '<button class="menu-item" data-act="quickResult" data-id="' + m.id + '">✎ Enter final score only (no live scoring)</button>';
    if (m.status === 'scheduled') h += '<button class="menu-item" data-act="setTeams" data-id="' + m.id + '">⇄ Choose teams for this match</button>';
    if (m.status !== 'scheduled') h += '<button class="menu-item" data-act="resetMatch" data-id="' + m.id + '">↺ Reset match (clear all scoring)</button>';
    h += '<button class="menu-item danger" data-act="deleteMatch" data-id="' + m.id + '">🗑 Delete match</button>';
    h += '</div><div class="modal-actions"><button class="btn ghost" data-act="closeModal">Close</button></div>';
    UI.modal(h);
  };
  A.closeModalNav = (el) => {
    UI.closeModal();
    location.hash = el.getAttribute('href');
  };
  A.setTeams = (el) => {
    const m = Store.data.matches[el.dataset.id];
    const t = Store.data.tournaments[m.tournamentId];
    const opts = (cur) => '<option value="">— choose —</option>' + t.teamIds.map((id) => '<option value="' + id + '"' + (id === cur ? ' selected' : '') + '>' + esc(Store.teamName(id)) + '</option>').join('');
    UI.modal(
      '<h2>Teams for ' + esc(m.code) + '</h2>' +
        '<div class="field"><label>Team A</label><select class="input big" id="stA">' + opts(m.teamA) + '</select></div>' +
        '<div class="field"><label>Team B</label><select class="input big" id="stB">' + opts(m.teamB) + '</select></div>' +
        (m.slotA || m.slotB ? '<label class="check"><input type="checkbox" id="stAuto"> Go back to automatic (' + esc(KTour.slotLabel(Store.data, t, m.slotA)) + ' vs ' + esc(KTour.slotLabel(Store.data, t, m.slotB)) + ')</label>' : '') +
        '<div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="saveTeams" data-id="' + m.id + '">Save</button></div>'
    );
  };
  A.saveTeams = () => {
    const id = document.querySelector('[data-act="saveTeams"]').dataset.id;
    const m = Store.data.matches[id];
    const t = Store.data.tournaments[m.tournamentId];
    const auto = document.getElementById('stAuto');
    if (auto && auto.checked) {
      m.manualTeams = false;
      KTour.resolveSlots(Store.data, t);
    } else {
      const a = document.getElementById('stA').value || null;
      const b = document.getElementById('stB').value || null;
      if (a && a === b) return UI.toast('Pick two different teams', 'bad');
      m.teamA = a;
      m.teamB = b;
      m.manualTeams = true;
    }
    Store.save();
    UI.closeModal();
    UI.refresh();
  };
  A.resetMatch = async (el) => {
    const m = Store.data.matches[el.dataset.id];
    UI.closeModal();
    const ok = await UI.confirm('Reset this match?', 'All raids and the result will be cleared.', 'Reset', true);
    if (!ok) return;
    m.events = [];
    m.status = 'scheduled';
    delete m.result;
    delete m.lineup;
    delete m.clock;
    delete m.manualWinner;
    Store.touch(m);
    const t = Store.data.tournaments[m.tournamentId];
    if (t) KTour.resolveSlots(Store.data, t);
    Store.save();
    UI.refresh();
  };
  A.deleteMatch = async (el) => {
    const m = Store.data.matches[el.dataset.id];
    UI.closeModal();
    const ok = await UI.confirm('Delete this match?', 'This cannot be undone.', 'Delete', true);
    if (!ok) return;
    delete Store.data.matches[m.id];
    Store.save();
    UI.refresh();
  };

  /* ----- add match / stage ----- */
  A.addMatch = (el) => {
    const t = Store.data.tournaments[el.dataset.t];
    const stage = t.stages.find((s) => s.id === el.dataset.s);
    const opts = '<option value="">— choose —</option>' + t.teamIds.map((id) => '<option value="' + id + '">' + esc(Store.teamName(id)) + '</option>').join('');
    const groupSel = stage.groups && stage.groups.length > 1 ? '<div class="field"><label>Group</label><select class="input" id="amG">' + stage.groups.map((g) => '<option value="' + g.id + '">' + esc(g.name) + '</option>').join('') + '</select></div>' : '';
    UI.modal(
      '<h2>Add match to ' + esc(stage.name) + '</h2>' +
        '<div class="field"><label>Team A</label><select class="input big" id="amA">' + opts + '</select></div>' +
        '<div class="field"><label>Team B</label><select class="input big" id="amB">' + opts + '</select></div>' + groupSel +
        '<div class="field"><label>Round name</label><input class="input" id="amR" value="' + (stage.type === 'knockout' ? 'Extra match' : 'Extra round') + '"></div>' +
        '<div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="saveAddMatch" data-t="' + t.id + '" data-s="' + stage.id + '">Add match</button></div>'
    );
  };
  A.saveAddMatch = (el) => {
    const t = Store.data.tournaments[el.dataset.t];
    const stage = t.stages.find((s) => s.id === el.dataset.s);
    const a = document.getElementById('amA').value;
    const b = document.getElementById('amB').value;
    if (!a || !b || a === b) return UI.toast('Pick two different teams', 'bad');
    const g = document.getElementById('amG');
    const count = Store.tournamentMatches(t.id).length;
    const existing = KTour.stageMatches(Store.data, stage);
    const m = KTour.newMatch(t, stage, {
      teamA: a,
      teamB: b,
      manualTeams: true,
      round: document.getElementById('amR').value.trim() || 'Extra',
      roundIndex: existing.length ? Math.max(...existing.map((x) => x.roundIndex)) + 1 : 0,
      code: 'M' + (count + 1),
      groupId: g ? g.value : stage.groups ? stage.groups[0].id : null,
    });
    Store.data.matches[m.id] = m;
    Store.save();
    UI.closeModal();
    UI.refresh();
  };

  let AS = null;
  A.addStage = (el) => {
    const t = Store.data.tournaments[el.dataset.t];
    AS = { t: t.id, type: 'knockout', mode: 'rank', teams: [], legs: 1, from: (t.stages.filter((s) => s.type === 'league').slice(-1)[0] || {}).id, topN: 4, third: false, name: '' };
    renderAddStage();
  };
  function renderAddStage() {
    const t = Store.data.tournaments[AS.t];
    const leagues = t.stages.filter((s) => s.type === 'league');
    let h = '<h2>Add a stage</h2>' +
      '<div class="field"><label>Type</label><div class="seg"><button class="' + (AS.type === 'league' ? 'on' : '') + '" data-act="asSet" data-k="type" data-v="league">League (round robin)</button><button class="' + (AS.type === 'knockout' ? 'on' : '') + '" data-act="asSet" data-k="type" data-v="knockout">Knockout</button></div></div>' +
      '<div class="field"><label>Stage name</label><input class="input" id="asName" placeholder="' + (AS.type === 'league' ? 'e.g. Super 6' : 'e.g. Playoffs') + '" value="' + esc(AS.name) + '" data-input="asName"></div>';
    if (AS.type === 'knockout' && leagues.length) {
      h += '<div class="field"><label>Teams come from</label><div class="seg"><button class="' + (AS.mode === 'rank' ? 'on' : '') + '" data-act="asSet" data-k="mode" data-v="rank">League table</button><button class="' + (AS.mode === 'pick' ? 'on' : '') + '" data-act="asSet" data-k="mode" data-v="pick">I will pick</button></div></div>';
    } else AS.mode = 'pick';
    if (AS.type === 'knockout' && AS.mode === 'rank') {
      h += '<div class="field"><label>Stage</label><select class="input" data-change="asFrom">' + leagues.map((s) => '<option value="' + s.id + '"' + (s.id === AS.from ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') + '</select></div>' +
        '<div class="field"><label>Top teams</label><div class="seg">' + [2, 4, 6, 8].map((n) => '<button class="' + (AS.topN === n ? 'on' : '') + '" data-act="asSet" data-k="topN" data-v="' + n + '">Top ' + n + (n === 6 ? ' (PKL)' : '') + '</button>').join('') + '</div></div>';
    } else {
      h += '<div class="field"><label>Teams (tap in seed order)</label><div class="team-pick">' + t.teamIds.map((id) => {
        const i = AS.teams.indexOf(id);
        return '<button class="team-chip' + (i >= 0 ? ' on' : '') + '" data-act="asTeam" data-id="' + id + '" style="--tc:' + Store.teamColor(id) + '">' + (i >= 0 ? '<span class="seed">' + (i + 1) + '</span>' : '<span class="seed empty"></span>') + '<span class="tc-name">' + esc(Store.teamName(id)) + '</span></button>';
      }).join('') + '</div></div>';
    }
    if (AS.type === 'league') h += '<div class="field"><label>Matches</label><div class="seg"><button class="' + (AS.legs === 1 ? 'on' : '') + '" data-act="asSet" data-k="legs" data-v="1">Play once</button><button class="' + (AS.legs === 2 ? 'on' : '') + '" data-act="asSet" data-k="legs" data-v="2">Twice</button></div></div>';
    if (AS.type === 'knockout') h += '<div class="field"><label>Third place match</label><div class="seg"><button class="' + (!AS.third ? 'on' : '') + '" data-act="asSet" data-k="third" data-v="0">No</button><button class="' + (AS.third ? 'on' : '') + '" data-act="asSet" data-k="third" data-v="1">Yes</button></div></div>';
    h += '<div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="asSave">Create stage</button></div>';
    UI.modal(h);
  }
  A.asName = (el) => (AS.name = el.value);
  A.asFrom = (el) => (AS.from = el.value);
  A.asSet = (el) => {
    let v = el.dataset.v;
    if (['topN', 'legs'].includes(el.dataset.k)) v = Number(v);
    if (el.dataset.k === 'third') v = v === '1';
    AS[el.dataset.k] = v;
    renderAddStage();
  };
  A.asTeam = (el) => {
    const i = AS.teams.indexOf(el.dataset.id);
    if (i >= 0) AS.teams.splice(i, 1);
    else AS.teams.push(el.dataset.id);
    renderAddStage();
  };
  A.asSave = () => {
    const t = Store.data.tournaments[AS.t];
    const name = AS.name.trim();
    if (AS.type === 'league') {
      if (AS.teams.length < 2) return UI.toast('Pick at least 2 teams', 'bad');
      KTour.addLeagueStage(Store.data, t, { name: name || 'League ' + (t.stages.length + 1), legs: AS.legs, groups: [{ teamIds: AS.teams, name: name || 'League' }] });
    } else {
      let sources;
      if (AS.mode === 'rank') {
        const st = t.stages.find((s) => s.id === AS.from);
        const n = Math.min(AS.topN, st.groups.reduce((a, g) => a + g.teamIds.length, 0));
        sources = [];
        for (let r = 1; r <= n; r++) sources.push({ kind: 'rank', stageId: st.id, groupId: null, rank: r });
      } else {
        if (AS.teams.length < 2) return UI.toast('Pick at least 2 teams', 'bad');
        sources = AS.teams.map((id) => ({ kind: 'team', teamId: id }));
      }
      KTour.addKnockoutStage(Store.data, t, { name: name || 'Knockout', sources, style: sources.length === 6 && AS.mode === 'rank' ? 'pkl' : 'standard', thirdPlace: AS.third });
    }
    Store.save();
    UI.closeModal();
    UI.toast('Stage added', 'good');
    UI.refresh();
  };

  /* ================= QUICK MATCH ================= */
  let QM = { a: null, b: null, style: 'pkl' };
  UI.views.quick = {
    render() {
      const teams = Object.values(Store.data.teams).sort((a, b) => a.name.localeCompare(b.name));
      let h = UI.topbar('Quick Match', '#/');
      h += '<main class="wrap narrow"><p class="muted">A single friendly match, not part of a tournament.</p>' + UI.styleSeg(QM.style, 'qmStyle', '');
      ['a', 'b'].forEach((k, i) => {
        h += '<h2 class="section">Team ' + (i + 1) + '</h2><div class="team-pick">';
        teams.forEach((t) => {
          const on = QM[k] === t.id;
          const dis = QM[k === 'a' ? 'b' : 'a'] === t.id;
          h += '<button class="team-chip' + (on ? ' on' : '') + '" data-act="qmPick" data-k="' + k + '" data-id="' + t.id + '" style="--tc:' + t.color + '"' + (dis ? ' disabled' : '') + '><span class="seed ' + (on ? '' : 'empty') + '">' + (on ? '✓' : '') + '</span><span class="tc-name">' + esc(t.name) + '</span></button>';
        });
        h += '<button class="team-chip add" data-act="qmNew" data-k="' + k + '">' + UI.icon('plus') + ' New team</button></div>';
      });
      h += '<div class="sticky-cta"><button class="btn primary xl" data-act="qmGo"' + (QM.a && QM.b ? '' : ' disabled') + '>Next: pick players ›</button></div></main>';
      return h;
    },
  };
  A.qmStyle = (el) => {
    QM.style = el.dataset.v;
    UI.refresh();
  };
  A.qmPick = (el) => {
    QM[el.dataset.k] = el.dataset.id;
    UI.refresh();
  };
  A.qmNew = async (el) => {
    const name = await UI.prompt('Team name', '', { ok: 'Create' });
    if (!name || !name.trim()) return;
    const t = Store.newTeam(name.trim());
    Store.save();
    QM[el.dataset.k] = t.id;
    UI.refresh();
  };
  A.qmGo = () => {
    const m = KTour.newMatch(null, null, { teamA: QM.a, teamB: QM.b, code: 'Friendly', round: 'Quick match' });
    if (QM.style === 'circle') m.config = Object.assign({}, KEngine.CIRCLE_CONFIG);
    Store.data.matches[m.id] = m;
    Store.save();
    QM = { a: null, b: null, style: QM.style };
    UI.go('#/m/' + m.id + '/setup');
  };

  /* ================= PKL SEASON 12 PRESET ================= */
  A.loadPKL = async () => {
    UI.closeModal();
    const P = window.KPresets && window.KPresets.pkl12;
    if (!P) return UI.toast('Preset not available', 'bad');
    const existing = Object.values(Store.data.tournaments).find((t) => t.preset === 'pkl12');
    if (existing) {
      const again = await UI.confirm('PKL Season 12 is already loaded', 'Load another fresh copy? (Teams are reused.)', 'Load another copy');
      if (!again) return UI.go('#/t/' + existing.id);
    }
    const ids = {};
    P.teams.forEach((pt) => {
      let tm = Object.values(Store.data.teams).find((x) => x.preset === 'pkl12' && x.name === pt.name);
      if (!tm) {
        tm = Store.newTeam(pt.name);
        tm.preset = 'pkl12';
        tm.short = pt.short;
        tm.shortEdited = true;
        tm.color = pt.color;
        pt.players.forEach(([name, role], i) => Store.newPlayer(tm, name, i + 1, role));
      }
      ids[pt.name] = tm.id;
    });
    const t = {
      id: Store.uid('T'),
      name: 'PKL Season 12 (2025)',
      preset: 'pkl12',
      teamIds: P.teams.map((pt) => ids[pt.name]),
      stages: [],
      format: { type: 'league_ko', qualifiers: 8, playoff: 'pkl8' },
      settings: {
        matchConfig: { halfMinutes: 20, raidSeconds: 30 },
        points: { win: 2, tie: 1, closeLoss: 0, loss: 0, closeMargin: 0 },
        leagueTiebreak: true,
      },
      createdAt: Date.now(),
    };
    Store.data.tournaments[t.id] = t;
    // league stage with the real schedule
    const league = { id: Store.uid('st'), type: 'league', name: 'League stage', legs: 1, groups: [{ id: Store.uid('g'), name: 'League', teamIds: t.teamIds.slice() }] };
    t.stages.push(league);
    let lastDate = null;
    let day = 0;
    P.fixtures.forEach(([a, b, date], i) => {
      if (date !== lastDate) {
        day++;
        lastDate = date;
      }
      const m = KTour.newMatch(t, league, { groupId: league.groups[0].id, round: 'Day ' + day + ' · ' + date, roundIndex: day - 1, code: 'M' + (i + 1), teamA: ids[a], teamB: ids[b], createdAt: Date.now() + i });
      Store.data.matches[m.id] = m;
    });
    const sources = [];
    for (let r = 1; r <= 8; r++) sources.push({ kind: 'rank', stageId: league.id, groupId: null, rank: r });
    KTour.addKnockoutStage(Store.data, t, { name: 'Playoffs', sources, style: 'pkl8' });
    Store.save();
    UI.toast('PKL Season 12 loaded: 12 teams, 108 league matches + 9 playoff matches', 'good', 3500);
    UI.go('#/t/' + t.id);
  };

  /* ================= DEMO ================= */
  A.loadDemo = () => {
    UI.closeModal();
    const names = [
      ['Punjab Panthers', ['Gurpreet Singh', 'Harjit Sandhu', 'Manpreet Gill', 'Jaskaran Brar', 'Amandeep Dhillon', 'Sukhwinder Sidhu', 'Rajveer Mann', 'Navdeep Sohal', 'Kulwinder Bains', 'Parminder Grewal', 'Lovepreet Virk', 'Sandeep Cheema']],
      ['Haryana Hawks', ['Vikas Malik', 'Sunil Kumar', 'Ravinder Hooda', 'Ajay Dahiya', 'Naveen Rathi', 'Mohit Sangwan', 'Deepak Dalal', 'Ashu Phogat', 'Rohit Jakhar', 'Sombir Tomar', 'Pawan Sehrawat', 'Monu Goyat']],
      ['Delhi Dabangs', ['Arjun Rawat', 'Karan Bisht', 'Sahil Negi', 'Yash Chauhan', 'Rahul Bhati', 'Aman Tyagi', 'Nitin Rana', 'Vishal Mavi', 'Pankaj Nagar', 'Sachin Baisla', 'Tarun Kasana', 'Ankit Bidhuri']],
      ['Bengal Tigers', ['Sourav Das', 'Arindam Roy', 'Tanmoy Ghosh', 'Subho Mondal', 'Rajib Sarkar', 'Bikash Paul', 'Amit Dey', 'Pritam Saha', 'Debashis Bose', 'Ranjit Kar', 'Sujoy Nandi', 'Abhijit Pal']],
    ];
    const ids = names.map(([n, ps]) => {
      const t = Store.newTeam(n);
      ps.forEach((p, i) => Store.newPlayer(t, p, i + 1, i < 3 ? 'raider' : i < 7 ? 'defender' : 'all'));
      return t.id;
    });
    const t = { id: Store.uid('T'), name: 'Demo Kabaddi League', teamIds: ids, stages: [], format: { type: 'league_ko', legs: 1, qualifiers: 2 }, settings: { matchConfig: { halfMinutes: 20, raidSeconds: 30 }, points: Object.assign({}, KTour.DEFAULT_POINTS) }, createdAt: Date.now() };
    Store.data.tournaments[t.id] = t;
    KTour.applyFormat(Store.data, t, t.format);
    Store.save();
    UI.toast('Demo tournament loaded', 'good');
    UI.go('#/t/' + t.id);
  };
})();
