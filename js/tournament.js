/* Tournament logic: fixtures (round robin / knockout / PKL playoffs),
 * standings, and automatic filling of knockout slots.
 */
(function (root) {
  'use strict';

  let counter = 0;
  function uid(prefix) {
    counter = (counter + 1) % 1e6;
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + counter.toString(36);
  }

  const DEFAULT_POINTS = { win: 5, tie: 3, closeLoss: 1, loss: 0, closeMargin: 7 };

  /* ---------- Fixture generation ---------- */

  function roundRobin(ids, legs) {
    const t = ids.slice();
    if (t.length < 2) return [];
    if (t.length % 2) t.push(null);
    const n = t.length;
    const rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        const a = t[i];
        const b = t[n - 1 - i];
        if (a !== null && b !== null) pairs.push(i === 0 && r % 2 ? [b, a] : [a, b]);
      }
      rounds.push(pairs);
      t.splice(1, 0, t.pop());
    }
    if (legs === 2) return rounds.concat(rounds.map((ps) => ps.map(([a, b]) => [b, a])));
    return rounds;
  }

  function seedPositions(P) {
    let arr = [1, 2];
    while (arr.length < P) {
      const len = arr.length * 2;
      const next = [];
      arr.forEach((s) => next.push(s, len + 1 - s));
      arr = next;
    }
    return arr.slice(0, P);
  }

  function roundName(teamsLeft) {
    if (teamsLeft === 2) return 'Final';
    if (teamsLeft === 4) return 'Semi-finals';
    if (teamsLeft === 8) return 'Quarter-finals';
    return 'Round of ' + teamsLeft;
  }
  function roundCode(teamsLeft) {
    if (teamsLeft === 2) return 'F';
    if (teamsLeft === 4) return 'SF';
    if (teamsLeft === 8) return 'QF';
    return 'R' + teamsLeft + '-';
  }

  /** sources: ordered by seed. Returns array of partial match objects. */
  function buildKnockout(sources, opts) {
    opts = opts || {};
    const N = sources.length;
    const matches = [];
    if (N < 2) return matches;
    let P = 1;
    while (P < N) P *= 2;
    const pos = seedPositions(P);
    let slots = pos.map((seed) => (seed <= N ? sources[seed - 1] : null));
    let teamsLeft = P;
    let roundIndex = 0;
    let semis = [];
    while (slots.length > 1) {
      const next = [];
      let k = 0;
      const rname = roundName(teamsLeft);
      for (let i = 0; i < slots.length; i += 2) {
        const a = slots[i];
        const b = slots[i + 1];
        if (a && b) {
          k++;
          const code = teamsLeft === 2 ? 'F' : roundCode(teamsLeft) + k;
          const m = { id: uid('m'), round: rname, roundIndex, code, slotA: a, slotB: b };
          matches.push(m);
          if (teamsLeft === 4) semis.push(m);
          next.push({ kind: 'winner', matchId: m.id });
        } else {
          next.push(a || b); // bye
        }
      }
      slots = next;
      teamsLeft /= 2;
      roundIndex++;
    }
    if (opts.thirdPlace && semis.length === 2) {
      const fin = matches[matches.length - 1];
      matches.splice(matches.length - 1, 0, {
        id: uid('m'),
        round: 'Third place',
        roundIndex: fin.roundIndex,
        code: '3P',
        slotA: { kind: 'loser', matchId: semis[0].id },
        slotB: { kind: 'loser', matchId: semis[1].id },
      });
    }
    return matches;
  }

  /** PKL style playoffs for 6 qualifiers (ranks 1..6). */
  function buildPKLPlayoffs(s) {
    const e1 = { id: uid('m'), round: 'Eliminators', roundIndex: 0, code: 'E1', slotA: s[2], slotB: s[5] };
    const e2 = { id: uid('m'), round: 'Eliminators', roundIndex: 0, code: 'E2', slotA: s[3], slotB: s[4] };
    const sf1 = { id: uid('m'), round: 'Semi-finals', roundIndex: 1, code: 'SF1', slotA: s[0], slotB: { kind: 'winner', matchId: e1.id } };
    const sf2 = { id: uid('m'), round: 'Semi-finals', roundIndex: 1, code: 'SF2', slotA: s[1], slotB: { kind: 'winner', matchId: e2.id } };
    const f = {
      id: uid('m'), round: 'Final', roundIndex: 2, code: 'F',
      slotA: { kind: 'winner', matchId: sf1.id }, slotB: { kind: 'winner', matchId: sf2.id },
    };
    return [e1, e2, sf1, sf2, f];
  }

  /** PKL 2025 (Season 12) play-offs for 8 qualifiers: 9 matches. */
  function buildPKL8Playoffs(s) {
    const W = (m) => ({ kind: 'winner', matchId: m.id });
    const L = (m) => ({ kind: 'loser', matchId: m.id });
    const mk = (code, round, roundIndex, a, b) => ({ id: uid('m'), code, round, roundIndex, slotA: a, slotB: b });
    const pi1 = mk('PI1', 'Play-ins', 0, s[4], s[7]);
    const pi2 = mk('PI2', 'Play-ins', 0, s[5], s[6]);
    const e1 = mk('E1', 'Eliminator 1 & Mini-qualifier', 1, W(pi1), W(pi2));
    const mq = mk('MQ', 'Eliminator 1 & Mini-qualifier', 1, s[2], s[3]);
    const e2 = mk('E2', 'Eliminator 2 & Qualifier 1', 2, L(mq), W(e1));
    const q1 = mk('Q1', 'Eliminator 2 & Qualifier 1', 2, s[0], s[1]);
    const e3 = mk('E3', 'Eliminator 3', 3, W(mq), W(e2));
    const q2 = mk('Q2', 'Qualifier 2', 4, L(q1), W(e3));
    const f = mk('F', 'Final', 5, W(q1), W(q2));
    return [pi1, pi2, e1, mq, e2, q1, e3, q2, f];
  }

  function newMatch(t, stage, extra) {
    return Object.assign(
      {
        id: uid('m'),
        tournamentId: t ? t.id : null,
        stageId: stage ? stage.id : null,
        groupId: null,
        round: '',
        roundIndex: 0,
        code: '',
        teamA: null,
        teamB: null,
        slotA: null,
        slotB: null,
        status: 'scheduled',
        events: [],
        createdAt: Date.now(),
      },
      extra || {}
    );
  }

  function addLeagueStage(data, t, opts) {
    const stage = {
      id: uid('st'),
      type: 'league',
      name: opts.name || 'League',
      legs: opts.legs || 1,
      groups: opts.groups.map((g, gi) => ({
        id: uid('g'),
        name: g.name || (opts.groups.length > 1 ? 'Group ' + String.fromCharCode(65 + gi) : 'League'),
        teamIds: g.teamIds.slice(),
      })),
    };
    t.stages.push(stage);
    let mNo = countStageMatches(data, t) + 1;
    // interleave groups round by round so the schedule is fair
    const perGroup = stage.groups.map((g) => roundRobin(g.teamIds, stage.legs));
    const maxRounds = Math.max(0, ...perGroup.map((r) => r.length));
    for (let r = 0; r < maxRounds; r++) {
      perGroup.forEach((rounds, gi) => {
        (rounds[r] || []).forEach(([a, b]) => {
          const m = newMatch(t, stage, {
            groupId: stage.groups[gi].id,
            round: 'Round ' + (r + 1),
            roundIndex: r,
            code: 'M' + mNo++,
            teamA: a,
            teamB: b,
          });
          data.matches[m.id] = m;
        });
      });
    }
    return stage;
  }

  function addKnockoutStage(data, t, opts) {
    const stage = { id: uid('st'), type: 'knockout', name: opts.name || 'Knockout' };
    t.stages.push(stage);
    let partial;
    if (opts.style === 'pkl' && opts.sources.length === 6) partial = buildPKLPlayoffs(opts.sources);
    else if (opts.style === 'pkl8' && opts.sources.length === 8) partial = buildPKL8Playoffs(opts.sources);
    else partial = buildKnockout(opts.sources, { thirdPlace: opts.thirdPlace });
    partial.forEach((p) => {
      const m = newMatch(t, stage, p);
      m.id = p.id;
      data.matches[m.id] = m;
    });
    resolveSlots(data, t);
    return stage;
  }

  function countStageMatches(data, t) {
    return Object.values(data.matches).filter((m) => m.tournamentId === t.id).length;
  }

  /** Cross-over qualifier order for groups -> knockout. */
  function groupQualifierSources(stage, perGroup) {
    const G = stage.groups.length;
    const src = (g, r) => ({ kind: 'rank', stageId: stage.id, groupId: stage.groups[g].id, rank: r });
    if (G === 2 && perGroup === 2) return { list: [src(0, 1), src(1, 2), src(1, 1), src(0, 2)], ordered: true };
    if (G === 4 && perGroup === 2)
      return {
        list: [src(0, 1), src(1, 2), src(1, 1), src(0, 2), src(2, 1), src(3, 2), src(3, 1), src(2, 2)],
        ordered: true,
      };
    // general: seeds by rank then group
    const list = [];
    for (let r = 1; r <= perGroup; r++) for (let g = 0; g < G; g++) list.push(src(g, r));
    return { list, ordered: false };
  }

  /** Build knockout from explicit pairs order (a1,b1,a2,b2,...) — pairs play each other in round 1. */
  function buildFromPairs(list) {
    // Re-order so that buildKnockout's seeding produces exactly these pairs:
    // simplest: construct round 1 manually and then chain.
    const matches = [];
    let teamsLeft = list.length;
    let slots = list.slice();
    let roundIndex = 0;
    let semis = [];
    while (slots.length > 1) {
      const next = [];
      let k = 0;
      for (let i = 0; i < slots.length; i += 2) {
        k++;
        const code = teamsLeft === 2 ? 'F' : roundCode(teamsLeft) + k;
        const m = { id: uid('m'), round: roundName(teamsLeft), roundIndex, code, slotA: slots[i], slotB: slots[i + 1] };
        matches.push(m);
        if (teamsLeft === 4) semis.push(m);
        next.push({ kind: 'winner', matchId: m.id });
      }
      slots = next;
      teamsLeft /= 2;
      roundIndex++;
    }
    return { matches, semis };
  }

  /** Create a whole tournament structure from a format template. */
  function applyFormat(data, t, f) {
    const ids = t.teamIds.slice();
    if (f.type === 'league') {
      addLeagueStage(data, t, { name: 'League', legs: f.legs, groups: [{ teamIds: ids }] });
    } else if (f.type === 'knockout') {
      addKnockoutStage(data, t, {
        name: 'Knockout',
        sources: ids.map((id) => ({ kind: 'team', teamId: id })),
        thirdPlace: f.thirdPlace,
      });
    } else if (f.type === 'league_ko') {
      const st = addLeagueStage(data, t, { name: 'League', legs: f.legs, groups: [{ teamIds: ids }] });
      const q = Math.min(f.qualifiers, ids.length);
      const sources = [];
      for (let r = 1; r <= q; r++) sources.push({ kind: 'rank', stageId: st.id, groupId: null, rank: r });
      addKnockoutStage(data, t, {
        name: 'Playoffs',
        sources,
        style: f.playoff === 'pkl' && q === 6 ? 'pkl' : f.playoff === 'pkl8' && q === 8 ? 'pkl8' : 'standard',
        thirdPlace: f.thirdPlace,
      });
    } else if (f.type === 'groups_ko') {
      const G = Math.max(2, Math.min(f.groupsCount || 2, Math.floor(ids.length / 2)));
      const groups = [];
      for (let g = 0; g < G; g++) groups.push({ teamIds: [] });
      // snake draft by seed
      ids.forEach((id, i) => {
        const r = Math.floor(i / G);
        const g = r % 2 === 0 ? i % G : G - 1 - (i % G);
        groups[g].teamIds.push(id);
      });
      const st = addLeagueStage(data, t, { name: 'Group stage', legs: f.legs, groups });
      const per = Math.max(1, f.perGroup || 2);
      const qs = groupQualifierSources(st, per);
      const stage = { id: uid('st'), type: 'knockout', name: 'Knockout' };
      t.stages.push(stage);
      let partial;
      const total = qs.list.length;
      const pow2 = total >= 2 && (total & (total - 1)) === 0;
      if (qs.ordered || (pow2 && G * per === total && per === 1)) {
        const built = buildFromPairs(qs.list);
        partial = built.matches;
        if (f.thirdPlace && built.semis.length === 2) {
          const fin = partial[partial.length - 1];
          partial.splice(partial.length - 1, 0, {
            id: uid('m'), round: 'Third place', roundIndex: fin.roundIndex, code: '3P',
            slotA: { kind: 'loser', matchId: built.semis[0].id },
            slotB: { kind: 'loser', matchId: built.semis[1].id },
          });
        }
      } else {
        partial = buildKnockout(qs.list, { thirdPlace: f.thirdPlace });
      }
      partial.forEach((p) => {
        const m = newMatch(t, stage, p);
        m.id = p.id;
        data.matches[m.id] = m;
      });
    }
    resolveSlots(data, t);
  }

  /* ---------- Standings ---------- */

  function stageMatches(data, stage) {
    return Object.values(data.matches)
      .filter((m) => m.stageId === stage.id)
      .sort((a, b) => (a.roundIndex - b.roundIndex) || (a.createdAt - b.createdAt) || codeNum(a.code) - codeNum(b.code));
  }
  function codeNum(c) {
    const n = parseInt(String(c || '').replace(/\D/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }

  function standings(data, t, stage, groupId) {
    const pts = Object.assign({}, DEFAULT_POINTS, (t.settings && t.settings.points) || {});
    const groups = groupId ? stage.groups.filter((g) => g.id === groupId) : stage.groups;
    const rows = {};
    groups.forEach((g) =>
      g.teamIds.forEach((id) => {
        rows[id] = { teamId: id, groupId: g.id, P: 0, W: 0, L: 0, T: 0, SF: 0, SA: 0, SD: 0, Pts: 0, form: [] };
      })
    );
    stageMatches(data, stage).forEach((m) => {
      if (m.status !== 'completed' || !m.result) return;
      if (groupId && m.groupId !== groupId) return;
      const a = rows[m.teamA];
      const b = rows[m.teamB];
      if (!a || !b) return;
      const sa = m.result.scoreA;
      const sb = m.result.scoreB;
      [
        [a, sa, sb],
        [b, sb, sa],
      ].forEach(([r, f, ag]) => {
        r.P++;
        r.SF += f;
        r.SA += ag;
        r.SD = r.SF - r.SA;
        const tbWin = f === ag && m.result.winnerTeam ? (m.result.winnerTeam === r.teamId ? 1 : -1) : 0;
        if (f > ag || tbWin === 1) {
          r.W++;
          r.Pts += pts.win;
          r.form.push('W');
        } else if (f === ag && !tbWin) {
          r.T++;
          r.Pts += pts.tie;
          r.form.push('T');
        } else {
          r.L++;
          r.Pts += ag - f <= pts.closeMargin ? pts.closeLoss : pts.loss; // a tie-breaker loss counts as a close loss
          r.form.push('L');
        }
      });
    });
    const names = (id) => ((data.teams[id] && data.teams[id].name) || '').toLowerCase();
    return Object.values(rows).sort(
      (x, y) => y.Pts - x.Pts || y.SD - x.SD || y.SF - x.SF || y.W - x.W || names(x.teamId).localeCompare(names(y.teamId))
    );
  }

  function stageComplete(data, stage) {
    const ms = stageMatches(data, stage);
    return ms.length > 0 && ms.every((m) => m.status === 'completed');
  }

  /* ---------- Slots ---------- */

  function resolveSource(data, t, src) {
    if (!src) return null;
    if (src.kind === 'team') return src.teamId;
    if (src.kind === 'winner' || src.kind === 'loser') {
      const m = data.matches[src.matchId];
      if (!m || m.status !== 'completed' || !m.result || !m.result.winnerTeam) return null;
      if (src.kind === 'winner') return m.result.winnerTeam;
      return m.result.winnerTeam === m.teamA ? m.teamB : m.teamA;
    }
    if (src.kind === 'rank') {
      const stage = t.stages.find((s) => s.id === src.stageId);
      if (!stage || !stageComplete(data, stage)) return null;
      const rows = standings(data, t, stage, src.groupId);
      const row = rows[src.rank - 1];
      return row ? row.teamId : null;
    }
    return null;
  }

  function resolveSlots(data, t) {
    let changed = false;
    for (let pass = 0; pass < 6; pass++) {
      let c = false;
      Object.values(data.matches).forEach((m) => {
        if (m.tournamentId !== t.id || m.status !== 'scheduled' || m.manualTeams) return;
        ['A', 'B'].forEach((s) => {
          const src = m['slot' + s];
          if (!src) return;
          const v = resolveSource(data, t, src);
          if (v !== m['team' + s]) {
            m['team' + s] = v;
            c = true;
          }
        });
      });
      if (!c) break;
      changed = true;
    }
    return changed;
  }

  function slotLabel(data, t, src) {
    if (!src) return 'TBD';
    if (src.kind === 'team') return (data.teams[src.teamId] && data.teams[src.teamId].name) || 'TBD';
    if (src.kind === 'winner' || src.kind === 'loser') {
      const m = data.matches[src.matchId];
      return (src.kind === 'winner' ? 'Winner ' : 'Loser ') + (m ? m.code || m.round : '?');
    }
    if (src.kind === 'rank') {
      const stage = t.stages.find((s) => s.id === src.stageId);
      if (!stage) return '#' + src.rank;
      if (src.groupId) {
        const g = stage.groups.find((x) => x.id === src.groupId);
        return (g ? g.name : 'Group') + ' #' + src.rank;
      }
      return '#' + src.rank + ' in ' + stage.name;
    }
    return 'TBD';
  }

  function shortSlotLabel(data, t, src) {
    if (!src) return 'TBD';
    if (src.kind === 'rank' && src.groupId) {
      const stage = t.stages.find((s) => s.id === src.stageId);
      const g = stage && stage.groups.find((x) => x.id === src.groupId);
      return (g ? g.name.replace('Group ', '') : '?') + src.rank;
    }
    if (src.kind === 'rank') return '#' + src.rank;
    return slotLabel(data, t, src);
  }

  function formatSummary(n, f) {
    const rr = (k, legs) => ((k * (k - 1)) / 2) * (legs || 1);
    let ko = 0;
    let league = 0;
    if (f.type === 'league') league = rr(n, f.legs);
    else if (f.type === 'knockout') ko = Math.max(0, n - 1) + (f.thirdPlace && n >= 4 ? 1 : 0);
    else if (f.type === 'league_ko') {
      league = rr(n, f.legs);
      const q = Math.min(f.qualifiers, n);
      ko = f.playoff === 'pkl' && q === 6 ? 5 : f.playoff === 'pkl8' && q === 8 ? 9 : Math.max(0, q - 1) + (f.thirdPlace && q >= 4 ? 1 : 0);
    } else if (f.type === 'groups_ko') {
      const G = Math.max(2, Math.min(f.groupsCount || 2, Math.floor(n / 2)));
      for (let g = 0; g < G; g++) {
        const size = Math.floor(n / G) + (g < n % G ? 1 : 0);
        league += rr(size, f.legs);
      }
      const q = G * (f.perGroup || 2);
      ko = Math.max(0, q - 1) + (f.thirdPlace && q >= 4 ? 1 : 0);
    }
    return { league, ko, total: league + ko };
  }

  const Tour = {
    uid, DEFAULT_POINTS, roundRobin, seedPositions, buildKnockout, buildPKLPlayoffs, buildPKL8Playoffs,
    addLeagueStage, addKnockoutStage, applyFormat, newMatch,
    standings, stageMatches, stageComplete, resolveSlots, resolveSource, slotLabel, shortSlotLabel, formatSummary,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Tour;
  else root.KTour = Tour;
})(this);
