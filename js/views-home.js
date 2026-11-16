/* Home, Teams, Team editor, Backup */
(function () {
  'use strict';
  const { esc } = UI;
  const A = UI.actions;

  function topbar(title, back, right) {
    return (
      '<header class="topbar">' +
      (back ? '<a class="iconbtn" href="' + back + '" aria-label="Back">' + UI.icon('back') + '</a>' : '<span class="logo">🤼</span>') +
      '<h1>' + title + '</h1>' +
      '<div class="topbar-right">' + (right || '') + '</div></header>'
    );
  }
  UI.topbar = topbar;

  /* ================= HOME ================= */
  UI.views.home = {
    render() {
      const d = Store.data;
      const tours = Object.values(d.tournaments).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
      const live = Store.liveMatches();
      const quick = Object.values(d.matches)
        .filter((m) => !m.tournamentId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 6);

      let h = topbar('Kabaddi Scorer', null, '<button class="iconbtn" data-act="openSettings" aria-label="Settings">' + UI.icon('gear') + '</button>');
      h += '<main class="wrap">';

      live.forEach((m) => {
        const S = Store.state(m);
        h +=
          '<a class="live-banner" href="#/m/' + m.id + '"><span class="pulse"></span><b>LIVE</b> ' +
          esc(Store.teamName(m.teamA)) + ' <b>' + S.score.A + ' – ' + S.score.B + '</b> ' + esc(Store.teamName(m.teamB)) +
          '<span class="go">Resume ›</span></a>';
      });

      h +=
        '<div class="hero-actions">' +
        '<a class="hero-btn primary" href="#/new">' + UI.icon('trophy') + '<span>New Tournament</span></a>' +
        '<a class="hero-btn" href="#/quick">' + UI.icon('bolt') + '<span>Quick Match</span></a>' +
        '<a class="hero-btn" href="#/teams">' + UI.icon('users') + '<span>Teams &amp; Players</span></a>' +
        '</div>';

      h += '<h2 class="section">Tournaments</h2>';
      if (!tours.length) {
        h +=
          '<div class="empty"><p>No tournaments yet.</p><p class="muted">Create one, or load a demo to see how everything works.</p>' +
          '<div class="row-wrap center"><button class="btn" data-act="loadDemo">Load small demo (4 teams)</button><button class="btn primary" data-act="loadPKL">🏆 Load PKL Season 12 (2025)</button></div></div>';
      } else {
        h += '<div class="cards">';
        tours.forEach((t) => {
          const ms = Store.tournamentMatches(t.id);
          const done = ms.filter((m) => m.status === 'completed').length;
          const champ = championOf(t);
          h +=
            '<a class="card tour-card" href="#/t/' + t.id + '">' +
            '<div class="tour-title">' + esc(t.name) + '</div>' +
            '<div class="muted small">' + t.teamIds.length + ' teams · ' + done + '/' + ms.length + ' matches played</div>' +
            '<div class="progress"><i style="width:' + (ms.length ? (done / ms.length) * 100 : 0) + '%"></i></div>' +
            (champ ? '<div class="champ">🏆 ' + esc(Store.teamName(champ)) + '</div>' : '') +
            '</a>';
        });
        h += '</div>';
      }

      if (quick.length) {
        h += '<h2 class="section">Quick matches</h2><div class="list">';
        quick.forEach((m) => h += matchRow(m));
        h += '</div>';
      }

      h +=
        '<h2 class="section">Backup</h2><div class="card row-wrap">' +
        '<p class="muted small grow">Everything is saved automatically on this device. Download a backup file now and then to keep it safe or move it to another device.</p>' +
        '<button class="btn" data-act="exportData">' + UI.icon('save') + ' Download backup</button>' +
        '<label class="btn ghost">Restore from file<input type="file" accept=".json,application/json" data-change="importData" hidden></label>' +
        '</div>';
      h += '</main>';
      return h;
    },
  };

  function championOf(t) {
    const ms = Store.tournamentMatches(t.id);
    const fin = ms.find((m) => m.code === 'F' && m.status === 'completed');
    if (fin && fin.result) return fin.result.winnerTeam;
    return null;
  }
  UI.championOf = championOf;

  function matchRow(m, opts) {
    opts = opts || {};
    const t = m.tournamentId ? Store.data.tournaments[m.tournamentId] : null;
    const lab = (s) => (m['team' + s] ? Store.teamName(m['team' + s]) : t ? KTour.slotLabel(Store.data, t, m['slot' + s]) : 'TBD');
    let score = '';
    let status = '';
    if (m.status === 'completed' && m.result) {
      score = '<b>' + m.result.scoreA + '</b><span>–</span><b>' + m.result.scoreB + '</b>';
      status = '<span class="chip done">Final' + (m.result.by === 'tiebreak' ? ' (TB)' : '') + '</span>';
    } else if (m.status === 'live') {
      const S = Store.state(m);
      score = '<b>' + S.score.A + '</b><span>–</span><b>' + S.score.B + '</b>';
      status = '<span class="chip live"><span class="pulse"></span>LIVE</span>';
    } else {
      score = '<span class="vs">vs</span>';
      status = m.teamA && m.teamB ? '<span class="chip">Upcoming</span>' : '<span class="chip muted">Waiting</span>';
    }
    const href = matchHref(m);
    const wA = m.result && m.result.winnerTeam && m.result.winnerTeam === m.teamA;
    const wB = m.result && m.result.winnerTeam && m.result.winnerTeam === m.teamB;
    return (
      '<div class="match-row' + (m.status === 'live' ? ' is-live' : '') + '">' +
      '<a class="mr-main" href="' + href + '">' +
      '<span class="mr-code">' + esc(m.code || '') + '</span>' +
      '<span class="mr-team a' + (wA ? ' win' : '') + (m.teamA ? '' : ' tbd') + '">' + esc(lab('A')) + (m.teamA ? UI.teamDot(m.teamA) : '') + '</span>' +
      '<span class="mr-score">' + score + '</span>' +
      '<span class="mr-team b' + (wB ? ' win' : '') + (m.teamB ? '' : ' tbd') + '">' + (m.teamB ? UI.teamDot(m.teamB) : '') + esc(lab('B')) + '</span>' +
      '<span class="mr-status">' + status + '</span></a>' +
      (opts.menu ? '<button class="iconbtn sm" data-act="matchMenu" data-id="' + m.id + '" aria-label="Match options">' + UI.icon('more') + '</button>' : '') +
      '</div>'
    );
  }
  UI.matchRow = matchRow;

  function matchHref(m) {
    if (m.status === 'completed') return '#/m/' + m.id + '/summary';
    if (m.status === 'live') return '#/m/' + m.id;
    return '#/m/' + m.id + '/setup';
  }
  UI.matchHref = matchHref;

  A.exportData = () => {
    const d = new Date();
    const name = 'kabaddi-backup-' + d.toISOString().slice(0, 10) + '.json';
    UI.download(name, Store.exportJSON());
    Store.data.settings.lastBackup = Date.now();
    Store.save();
    UI.toast('Backup downloaded ✓', 'good');
  };
  A.importData = async (el) => {
    const f = el.files && el.files[0];
    if (!f) return;
    const text = await f.text();
    const ok = await UI.confirm('Restore backup?', 'This replaces ALL data on this device with the data in “' + esc(f.name) + '”.', 'Replace & restore', true);
    if (!ok) return;
    try {
      Store.importJSON(text);
      UI.toast('Backup restored ✓', 'good');
      UI.go('#/');
      UI.render();
    } catch (e) {
      UI.toast('Could not restore: ' + esc(e.message), 'bad', 4000);
    }
  };

  A.openSettings = () => {
    const s = Store.data.settings;
    UI.modal(
      '<h2>Settings</h2>' +
        '<div class="field"><label>Theme</label><div class="seg">' +
        ['auto', 'light', 'dark'].map((t) => '<button class="' + ((s.theme || 'auto') === t ? 'on' : '') + '" data-act="setTheme" data-v="' + t + '">' + t[0].toUpperCase() + t.slice(1) + '</button>').join('') +
        '</div></div>' +
        '<div class="field"><label>Sounds (raid timer, clock)</label><div class="seg">' +
        '<button class="' + (s.sound !== false ? 'on' : '') + '" data-act="setSound" data-v="1">On</button>' +
        '<button class="' + (s.sound === false ? 'on' : '') + '" data-act="setSound" data-v="0">Off</button></div></div>' +
        '<div class="field"><label>Text size</label><div class="seg">' +
        ['normal', 'large'].map((t) => '<button class="' + ((s.textSize || 'normal') === t ? 'on' : '') + '" data-act="setTextSize" data-v="' + t + '">' + t[0].toUpperCase() + t.slice(1) + '</button>').join('') +
        '</div></div>' +
        '<hr><div class="row-wrap"><button class="btn ghost" data-act="loadDemo">Load small demo</button><button class="btn ghost" data-act="loadPKL">Load PKL Season 12 (2025)</button></div><div class="mt"></div>' +
        '<button class="btn danger ghost" data-act="wipeAll">Delete all data</button>' +
        '<div class="modal-actions"><button class="btn primary" data-act="closeModal">Done</button></div>'
    );
  };
  A.closeModal = () => UI.closeModal();
  A.setTheme = (el) => {
    Store.data.settings.theme = el.dataset.v;
    Store.save();
    UI.applyTheme();
    A.openSettings();
  };
  A.setSound = (el) => {
    Store.data.settings.sound = el.dataset.v === '1';
    Store.save();
    A.openSettings();
  };
  A.setTextSize = (el) => {
    Store.data.settings.textSize = el.dataset.v;
    Store.save();
    UI.applyTheme();
    A.openSettings();
  };
  A.wipeAll = async () => {
    const ok = await UI.confirm('Delete ALL data?', 'All teams, tournaments and matches on this device will be removed. Download a backup first if unsure.', 'Delete everything', true);
    if (!ok) return;
    const theme = Store.data.settings;
    Store.data = { version: 1, teams: {}, tournaments: {}, matches: {}, settings: theme };
    Store.save();
    UI.go('#/');
  };
  UI.applyTheme = () => {
    const s = Store.data.settings;
    const th = s.theme || 'auto';
    if (th === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', th);
    document.documentElement.classList.toggle('large-text', s.textSize === 'large');
  };

  /* ================= TEAMS ================= */
  UI.views.teams = {
    render() {
      const teams = Object.values(Store.data.teams).sort((a, b) => a.name.localeCompare(b.name));
      let h = topbar('Teams & Players', '#/', '<button class="btn primary sm" data-act="newTeam">' + UI.icon('plus') + ' New team</button>');
      h += '<main class="wrap">';
      if (!teams.length) {
        h += '<div class="empty"><p>No teams yet.</p><button class="btn primary" data-act="newTeam">' + UI.icon('plus') + ' Create your first team</button></div>';
      }
      h += '<div class="cards">';
      teams.forEach((t) => {
        h +=
          '<a class="card team-card" href="#/team/' + t.id + '" style="--tc:' + t.color + '">' +
          '<span class="team-badge" style="background:' + t.color + '">' + esc(t.short || Store.makeShort(t.name)) + '</span>' +
          '<div><div class="tour-title">' + esc(t.name) + '</div><div class="muted small">' + t.players.length + ' players</div></div></a>';
      });
      h += '</div></main>';
      return h;
    },
  };

  A.newTeam = async () => {
    const name = await UI.prompt('Team name', '', { placeholder: 'e.g. Patna Pirates', ok: 'Create' });
    if (!name || !name.trim()) return;
    const t = Store.newTeam(name.trim());
    Store.save();
    UI.go('#/team/' + t.id);
  };

  /* ================= TEAM EDITOR ================= */
  const ROLES = { raider: 'Raider', defender: 'Defender', all: 'All-rounder' };
  UI.ROLES = ROLES;

  UI.views.team = {
    render(id) {
      const t = Store.team(id);
      if (!t) return topbar('Team not found', '#/teams') + '<main class="wrap"><p>Team not found.</p></main>';
      const back = UI.returnTo || '#/teams';
      let h = topbar(esc(t.name), back);
      h += '<main class="wrap narrow">';
      h +=
        '<div class="card">' +
        '<div class="field"><label>Team name</label><input class="input big" value="' + esc(t.name) + '" data-change="teamField" data-f="name" data-id="' + t.id + '"></div>' +
        '<div class="grid2"><div class="field"><label>Short name (3 letters)</label><input class="input" maxlength="4" value="' + esc(t.short) + '" data-change="teamField" data-f="short" data-id="' + t.id + '"></div>' +
        '<div class="field"><label>Colour</label><div class="swatches">' +
        Store.TEAM_COLORS.map((c) => '<button class="sw' + (t.color === c ? ' on' : '') + '" style="background:' + c + '" data-act="teamColor" data-c="' + c + '" data-id="' + t.id + '" aria-label="colour ' + c + '"></button>').join('') +
        '</div></div></div></div>';

      h += '<div class="section-row"><h2 class="section">Players (' + t.players.length + ')</h2>' +
        '<div class="row-wrap"><button class="btn sm" data-act="bulkPlayers" data-id="' + t.id + '">Paste a list</button>' +
        (t.players.length ? '' : '<button class="btn sm" data-act="numberedPlayers" data-id="' + t.id + '">Add 12 numbered players</button>') + '</div></div>';

      h += '<div class="card players-edit">';
      if (!t.players.length) h += '<p class="muted">No players yet. Add them below — jersey number and name.</p>';
      t.players.forEach((p, i) => {
        h +=
          '<div class="prow">' +
          '<input class="input num" inputmode="numeric" placeholder="#" value="' + esc(p.number) + '" data-change="playerField" data-f="number" data-id="' + t.id + '" data-pid="' + p.id + '">' +
          '<input class="input grow" placeholder="Player name" value="' + esc(p.name) + '" data-change="playerField" data-f="name" data-id="' + t.id + '" data-pid="' + p.id + '">' +
          '<select class="input role" data-change="playerField" data-f="role" data-id="' + t.id + '" data-pid="' + p.id + '">' +
          Object.entries(ROLES).map(([k, v]) => '<option value="' + k + '"' + (p.role === k ? ' selected' : '') + '>' + v + '</option>').join('') +
          '</select>' +
          '<button class="iconbtn sm" data-act="movePlayer" data-dir="-1" data-id="' + t.id + '" data-pid="' + p.id + '" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
          '<button class="iconbtn sm danger" data-act="delPlayer" data-id="' + t.id + '" data-pid="' + p.id + '" aria-label="Remove">' + UI.icon('trash') + '</button>' +
          '</div>';
      });
      h +=
        '<form class="prow add" data-submit="addPlayer" data-id="' + t.id + '">' +
        '<input class="input num" name="number" inputmode="numeric" placeholder="#" value="' + nextNumber(t) + '">' +
        '<input class="input grow" name="name" placeholder="New player name" autocomplete="off">' +
        '<select class="input role" name="role">' + Object.entries(ROLES).map(([k, v]) => '<option value="' + k + '"' + (k === 'all' ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' +
        '<button class="btn primary">' + UI.icon('plus') + ' Add</button></form>';
      h += '</div>';
      h += '<p class="muted small">Tip: the first 7 players are picked as the starting seven by default. Use ▲ to reorder.</p>';
      h += '<div class="danger-zone"><button class="btn danger ghost" data-act="delTeam" data-id="' + t.id + '">' + UI.icon('trash') + ' Delete team</button></div>';
      h += '</main>';
      return h;
    },
    after() {
      const f = document.querySelector('form.prow.add input[name=name]');
      if (f && UI._focusAdd) {
        f.focus();
        UI._focusAdd = false;
      }
    },
  };

  function nextNumber(t) {
    const nums = t.players.map((p) => parseInt(p.number, 10)).filter((n) => !isNaN(n));
    return nums.length ? Math.max(...nums) + 1 : 1;
  }

  A.teamField = (el) => {
    const t = Store.team(el.dataset.id);
    const v = el.value.trim();
    if (el.dataset.f === 'name' && !v) return;
    t[el.dataset.f] = el.dataset.f === 'short' ? v.toUpperCase() : v;
    if (el.dataset.f === 'name' && !t.shortEdited) t.short = Store.makeShort(v);
    if (el.dataset.f === 'short') t.shortEdited = true;
    Store.save();
    UI.refresh();
  };
  A.teamColor = (el) => {
    Store.team(el.dataset.id).color = el.dataset.c;
    Store.save();
    UI.refresh();
  };
  A.playerField = (el) => {
    const t = Store.team(el.dataset.id);
    const p = t.players.find((x) => x.id === el.dataset.pid);
    if (!p) return;
    p[el.dataset.f] = el.value.trim();
    Store.save();
  };
  A.addPlayer = (form) => {
    const t = Store.team(form.dataset.id);
    const name = form.name.value.trim();
    if (!name) {
      form.name.focus();
      return;
    }
    Store.newPlayer(t, name, form.number.value.trim(), form.role.value);
    Store.save();
    UI._focusAdd = true;
    UI.refresh();
  };
  A.delPlayer = async (el) => {
    const t = Store.team(el.dataset.id);
    const p = t.players.find((x) => x.id === el.dataset.pid);
    const ok = await UI.confirm('Remove ' + esc(p.name) + '?', 'Past match records keep their name.', 'Remove', true);
    if (!ok) return;
    t.players = t.players.filter((x) => x.id !== p.id);
    Store.save();
    UI.refresh();
  };
  A.movePlayer = (el) => {
    const t = Store.team(el.dataset.id);
    const i = t.players.findIndex((x) => x.id === el.dataset.pid);
    const j = i + Number(el.dataset.dir);
    if (j < 0 || j >= t.players.length) return;
    [t.players[i], t.players[j]] = [t.players[j], t.players[i]];
    Store.save();
    UI.refresh();
  };
  A.numberedPlayers = (el) => {
    const t = Store.team(el.dataset.id);
    for (let i = 1; i <= 12; i++) Store.newPlayer(t, 'Player ' + i, i, 'all');
    Store.save();
    UI.refresh();
  };
  A.bulkPlayers = (el) => {
    const t = Store.team(el.dataset.id);
    UI.modal(
      '<h2>Paste players</h2><p class="muted small">One player per line. Start with the jersey number if you have it, e.g.<br><code>7 Pardeep Narwal</code><br><code>11 Fazel Atrachali</code></p>' +
        '<textarea class="input" rows="10" id="bulkText" autofocus></textarea>' +
        '<div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="bulkSave" data-id="' + t.id + '">Add players</button></div>'
    );
  };
  A.bulkSave = (el) => {
    const t = Store.team(el.dataset.id);
    const lines = document.getElementById('bulkText').value.split('\n').map((l) => l.trim()).filter(Boolean);
    let n = 0;
    lines.forEach((l) => {
      const m = l.match(/^#?(\d+)[\s.,:-]+(.+)$/);
      if (m) Store.newPlayer(t, m[2].trim(), m[1], guessRole(m[2]));
      else Store.newPlayer(t, l, '', 'all');
      n++;
    });
    Store.save();
    UI.closeModal();
    UI.toast(n + ' players added', 'good');
    UI.refresh();
  };
  function guessRole(s) {
    if (/\(r\)|raider/i.test(s)) return 'raider';
    if (/\(d\)|defender/i.test(s)) return 'defender';
    return 'all';
  }
  A.delTeam = async (el) => {
    const t = Store.team(el.dataset.id);
    const used = Object.values(Store.data.tournaments).filter((x) => x.teamIds.includes(t.id));
    if (used.length) {
      UI.toast('This team is part of “' + esc(used[0].name) + '”. Remove the tournament first.', 'bad', 4000);
      return;
    }
    const ok = await UI.confirm('Delete ' + esc(t.name) + '?', 'This cannot be undone.', 'Delete', true);
    if (!ok) return;
    delete Store.data.teams[t.id];
    Store.save();
    UI.go('#/teams');
  };
})();
