/* Persistence (localStorage) + data helpers */
(function () {
  'use strict';
  const KEY = 'kabaddi-scorer-v1';

  const TEAM_COLORS = ['#e4572e', '#2e86de', '#20bf6b', '#8854d0', '#f7b731', '#eb3b5a', '#0fb9b1', '#4b6584', '#fa8231', '#a5b1c2', '#3867d6', '#26de81'];

  function blank() {
    return { version: 1, teams: {}, tournaments: {}, matches: {}, settings: { theme: 'auto' } };
  }

  const Store = {
    data: blank(),
    TEAM_COLORS,
    load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) this.data = Object.assign(blank(), JSON.parse(raw));
      } catch (e) {
        console.error(e);
        alert('Could not read saved data. Starting fresh (your old data is still kept in a backup slot).');
        try {
          localStorage.setItem(KEY + '-corrupt-' + Date.now(), localStorage.getItem(KEY));
        } catch (_) {}
      }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    },
    save() {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data));
        return true;
      } catch (e) {
        console.error(e);
        window.UI && UI.toast('⚠️ Could not save! Storage may be full — export a backup.', 'bad', 5000);
        return false;
      }
    },
    uid: (p) => KTour.uid(p),

    team(id) {
      return this.data.teams[id];
    },
    teamName(id) {
      const t = this.data.teams[id];
      return t ? t.name : 'TBD';
    },
    teamShort(id) {
      const t = this.data.teams[id];
      if (!t) return 'TBD';
      return t.short || t.name.slice(0, 3).toUpperCase();
    },
    teamColor(id) {
      const t = this.data.teams[id];
      return (t && t.color) || '#94a3b8';
    },
    newTeam(name) {
      const used = Object.values(this.data.teams).map((t) => t.color);
      const color = TEAM_COLORS.find((c) => !used.includes(c)) || TEAM_COLORS[Object.keys(this.data.teams).length % TEAM_COLORS.length];
      const t = { id: this.uid('t'), name: name || 'New Team', short: '', color, players: [], createdAt: Date.now() };
      t.short = makeShort(t.name);
      this.data.teams[t.id] = t;
      return t;
    },
    newPlayer(team, name, number, role) {
      const p = { id: this.uid('p'), name: name || 'Player', number: number == null ? '' : number, role: role || 'all' };
      team.players.push(p);
      return p;
    },
    tournamentMatches(tid) {
      return Object.values(this.data.matches).filter((m) => m.tournamentId === tid);
    },
    liveMatches() {
      return Object.values(this.data.matches).filter((m) => m.status === 'live');
    },
    deleteTournament(tid) {
      this.tournamentMatches(tid).forEach((m) => delete this.data.matches[m.id]);
      delete this.data.tournaments[tid];
    },

    exportJSON() {
      return JSON.stringify(this.data, null, 1);
    },
    importJSON(text) {
      const d = JSON.parse(text);
      if (!d || typeof d !== 'object' || !d.teams || !d.matches || !d.tournaments) throw new Error('Not a Kabaddi Scorer backup file');
      this.data = Object.assign(blank(), d);
      this.save();
    },
  };

  function makeShort(name) {
    const words = String(name).trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
    return String(name).slice(0, 3).toUpperCase();
  }
  Store.makeShort = makeShort;

  /* cache computed match states */
  const cache = new Map();
  Store.state = function (m) {
    const key = m.id + ':' + m.events.length + ':' + (m._rev || 0);
    const c = cache.get(m.id);
    if (c && c.key === key) return c.S;
    const S = KEngine.computeState(m);
    cache.set(m.id, { key, S });
    return S;
  };
  Store.touch = function (m) {
    m._rev = (m._rev || 0) + 1;
  };

  window.Store = Store;
})();
