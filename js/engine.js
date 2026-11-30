/* Kabaddi match engine (PKL rules).
 * Event-sourced: the full match state is recomputed from match.events,
 * which makes undo / deleting a wrong entry always safe.
 */
(function (root) {
  'use strict';

  const DEFAULT_CONFIG = {
    halfMinutes: 20,
    halves: 2,
    raidSeconds: 30,
    playersOnMat: 7,
    maxSubs: 5,
    bonusMinDefenders: 6, // bonus line is live when defence has >= 6 on mat
    superTackleMax: 3, // super tackle when defence has <= 3 on mat
    allOutPoints: 2,
    doOrDieAfter: 2, // after 2 empty raids, the 3rd is do-or-die
    timeoutsPerHalf: 2,
    style: 'pkl', // 'pkl' (mat) or 'circle' (Punjab / circle style)
  };

  // Punjab circle style: 8 a side, one raider vs one stopper, nobody is ever "out".
  // Every raid gives exactly 1 point to one team.
  const CIRCLE_CONFIG = { style: 'circle', playersOnMat: 8, maxSubs: 4, halfMinutes: 20, raidSeconds: 30, halves: 2 };
  const isCircle = (cfg) => !!cfg && cfg.style === 'circle';

  const STAT_KEYS = [
    'raids', 'successfulRaids', 'unsuccessfulRaids', 'emptyRaids',
    'raidPoints', 'touchPoints', 'bonusPoints', 'superRaids',
    'dodRaids', 'dodSuccess',
    'tackleAttempts', 'successfulTackles', 'failedTackles', 'tacklePoints',
    'tackleAssists', 'superTackles',
    'timesOut', 'selfOuts', 'green', 'yellow', 'red',
  ];

  const opp = (s) => (s === 'A' ? 'B' : 'A');

  function blankStats() {
    const o = {};
    STAT_KEYS.forEach((k) => (o[k] = 0));
    return o;
  }

  function pname(match, pid, short) {
    const p = match.players && match.players[pid];
    if (!p) return 'Unknown';
    const num = p.number !== '' && p.number != null ? '#' + p.number + ' ' : '';
    return short ? num + p.name.split(' ')[0] : num + p.name;
  }

  function periodLabel(half, cfg) {
    const halves = (cfg && cfg.halves) || 2;
    if (half > halves) return 'Tie-breaker';
    if (halves === 2) return half === 1 ? '1st Half' : '2nd Half';
    return 'Period ' + half;
  }

  function computeState(match) {
    const cfg = Object.assign({}, DEFAULT_CONFIG, match.config || {});
    const L = match.lineup || {};
    const LA = L.A || { starters: [], subs: [] };
    const LB = L.B || { starters: [], subs: [] };
    const firstRaid = (match.toss && match.toss.firstRaid) || 'A';

    const S = {
      cfg,
      firstRaid,
      score: { A: 0, B: 0 },
      periodScore: { 1: { A: 0, B: 0 } },
      breakdown: {
        A: { raid: 0, tackle: 0, allOut: 0, extra: 0 },
        B: { raid: 0, tackle: 0, allOut: 0, extra: 0 },
      },
      mat: { A: LA.starters.slice(), B: LB.starters.slice() },
      out: { A: [], B: [] },
      suspended: { A: [], B: [] },
      red: { A: [], B: [] },
      squad: {
        A: LA.starters.concat(LA.subs || []),
        B: LB.starters.concat(LB.subs || []),
      },
      played: {}, // pid -> true if they were ever on mat
      nextRaid: firstRaid,
      emptyStreak: { A: 0, B: 0 },
      raidCount: { A: 0, B: 0 },
      raidNo: 0,
      half: 1,
      allOutsSuffered: { A: 0, B: 0 },
      superTackles: { A: 0, B: 0 },
      superRaids: { A: 0, B: 0 },
      subsUsed: { A: 0, B: 0 },
      timeouts: { A: 0, B: 0 },
      timeoutsHalf: { A: 0, B: 0 },
      players: {},
      log: [],
      timeline: [{ i: -1, A: 0, B: 0 }],
    };

    const st = (pid) => {
      if (!S.players[pid]) S.players[pid] = blankStats();
      return S.players[pid];
    };
    ['A', 'B'].forEach((s) => S.squad[s].forEach((p) => st(p)));
    S.mat.A.concat(S.mat.B).forEach((p) => (S.played[p] = true));

    (match.events || []).forEach((ev, i) => {
      const entry = {
        i,
        t: ev.t,
        side: ev.side || null,
        half: S.half,
        clock: ev.clock,
        pts: { A: 0, B: 0 },
        tags: [],
        text: '',
        detail: [],
      };
      try {
        apply(S, ev, entry, st, match);
      } catch (e) {
        entry.invalid = true;
        entry.text = 'Invalid entry (' + e.message + ')';
      }
      entry.score = { A: S.score.A, B: S.score.B };
      S.log.push(entry);
      if (entry.pts.A || entry.pts.B) S.timeline.push({ i, A: S.score.A, B: S.score.B });
    });

    // bench = squad members not currently active
    S.bench = {};
    ['A', 'B'].forEach((s) => {
      const active = new Set(S.mat[s].concat(S.out[s], S.suspended[s], S.red[s]));
      S.bench[s] = S.squad[s].filter((p) => !active.has(p));
    });

    // current raid context
    const R = S.nextRaid;
    const D = opp(R);
    const circ = isCircle(cfg);
    S.ctx = {
      raiding: R,
      defending: D,
      circle: circ,
      doOrDie: !circ && S.emptyStreak[R] >= cfg.doOrDieAfter,
      bonusLive: !circ && S.mat[D].length >= cfg.bonusMinDefenders,
      superTackleOn: !circ && S.mat[D].length <= cfg.superTackleMax && S.mat[D].length > 0,
      emptyStreak: S.emptyStreak[R],
    };
    return S;
  }

  function addPoints(S, side, n, cat, entry) {
    if (!n) return;
    S.score[side] += n;
    S.breakdown[side][cat] += n;
    if (!S.periodScore[S.half]) S.periodScore[S.half] = { A: 0, B: 0 };
    S.periodScore[S.half][side] += n;
    entry.pts[side] += n;
  }

  function removeFrom(arr, pid) {
    const k = arr.indexOf(pid);
    if (k >= 0) {
      arr.splice(k, 1);
      return true;
    }
    return false;
  }

  function putOut(S, side, pid) {
    if (removeFrom(S.mat[side], pid)) {
      S.out[side].push(pid);
      return true;
    }
    return false;
  }

  function revive(S, side, n) {
    const revived = [];
    for (let k = 0; k < n; k++) {
      if (!S.out[side].length) break;
      if (S.mat[side].length >= S.cfg.playersOnMat) break;
      const p = S.out[side].shift();
      S.mat[side].push(p);
      revived.push(p);
    }
    return revived;
  }

  function checkAllOut(S, entry, match) {
    ['A', 'B'].forEach((side) => {
      if (S.mat[side].length === 0 && S.out[side].length > 0) {
        const o = opp(side);
        addPoints(S, o, S.cfg.allOutPoints, 'allOut', entry);
        S.allOutsSuffered[side]++;
        S.mat[side] = S.out[side].slice();
        S.out[side] = [];
        entry.tags.push('ALL OUT');
        entry.allOut = side;
        entry.detail.push('ALL OUT! +' + S.cfg.allOutPoints + ' bonus, all ' + S.mat[side].length + ' players back on mat');
      }
    });
  }

  function apply(S, ev, entry, st, match) {
    const cfg = S.cfg;
    const N = (pid) => pname(match, pid);
    switch (ev.t) {
      case 'raid': {
        if (isCircle(cfg)) {
          circleRaid(S, ev, entry, st, N);
          break;
        }
        const R = ev.side;
        const D = opp(R);
        const raider = ev.raider;
        if (!S.mat[R].includes(raider)) throw new Error('raider not on mat');
        const defCount = S.mat[D].length;
        const bonusAllowed = defCount >= cfg.bonusMinDefenders;
        const superOn = defCount <= cfg.superTackleMax;
        const dod = S.emptyStreak[R] >= cfg.doOrDieAfter;
        S.raidNo++;
        S.raidCount[R]++;
        entry.raidNo = S.raidNo;
        entry.raider = raider;
        entry.dod = dod;
        const rs = st(raider);
        rs.raids++;
        if (dod) rs.dodRaids++;

        const onD = (p) => S.mat[D].includes(p);
        const touched = uniq(ev.touched || []).filter(onD);
        const lineOut = uniq(ev.lineOut || []).filter((p) => onD(p) && !touched.includes(p));
        const failed = uniq(ev.failedTacklers || []).filter(onD);
        const bonus = !!ev.bonus && bonusAllowed;
        let outcome = ev.outcome;
        if (outcome === 'success' && !touched.length && !lineOut.length && !bonus) outcome = 'empty';
        if (outcome === 'empty' && dod) outcome = 'dodFail';
        entry.outcome = outcome;

        failed.forEach((p) => {
          st(p).tackleAttempts++;
          st(p).failedTackles++;
        });
        if (failed.length) entry.detail.push('Tackle missed by ' + failed.map(N).join(', '));

        const head = 'Raid ' + S.raidNo + ' · ' + N(raider) + (dod && outcome !== 'dodFail' ? ' (do-or-die)' : '');

        if (outcome === 'success') {
          const raidPts = touched.length + (bonus ? 1 : 0);
          const before = rs.raidPoints;
          addPoints(S, R, raidPts, 'raid', entry);
          addPoints(S, R, lineOut.length, 'extra', entry);
          rs.touchPoints += touched.length;
          rs.bonusPoints += bonus ? 1 : 0;
          rs.raidPoints += raidPts;
          rs.successfulRaids++;
          if (dod) rs.dodSuccess++;
          if (raidPts >= 3) {
            rs.superRaids++;
            S.superRaids[R]++;
            entry.tags.push('SUPER RAID');
          }
          if (before < 10 && rs.raidPoints >= 10) entry.tags.push('SUPER 10');
          touched.forEach((p) => {
            putOut(S, D, p);
            st(p).timesOut++;
          });
          lineOut.forEach((p) => {
            putOut(S, D, p);
            st(p).timesOut++;
            st(p).selfOuts++;
          });
          const rev = revive(S, R, touched.length + lineOut.length);
          const parts = [];
          if (touched.length) parts.push(touched.length + ' touch');
          if (bonus) parts.push('bonus');
          if (lineOut.length) parts.push(lineOut.length + ' stepped out');
          entry.text = head + ' — ' + parts.join(' + ');
          if (touched.length) entry.detail.push('Out: ' + touched.map(N).join(', '));
          if (lineOut.length) entry.detail.push('Stepped out: ' + lineOut.map(N).join(', '));
          if (rev.length) entry.detail.push('Revived: ' + rev.map(N).join(', '));
          entry.result = 'success';
          S.emptyStreak[R] = 0;
        } else if (outcome === 'tackled') {
          putOut(S, R, raider);
          rs.unsuccessfulRaids++;
          rs.timesOut++;
          if (bonus) {
            addPoints(S, R, 1, 'raid', entry);
            rs.bonusPoints++;
            rs.raidPoints++;
          }
          const pts = superOn ? 2 : 1;
          addPoints(S, D, pts, 'tackle', entry);
          const tacklers = uniq(ev.tacklers || []).filter(onD);
          tacklers.forEach((p, k) => {
            const ts = st(p);
            ts.tackleAttempts++;
            ts.successfulTackles++;
            if (k === 0) {
              const b = ts.tacklePoints;
              ts.tacklePoints += pts;
              if (superOn) ts.superTackles++;
              if (b < 5 && ts.tacklePoints >= 5) entry.tags.push('HIGH 5');
            } else {
              ts.tackleAssists++;
            }
          });
          if (superOn) {
            S.superTackles[D]++;
            entry.tags.push('SUPER TACKLE');
          }
          const rev = revive(S, D, 1);
          entry.text =
            head + ' — TACKLED' + (tacklers.length ? ' by ' + tacklers.map(N).join(' + ') : '') + (bonus ? ' (bonus taken)' : '');
          if (rev.length) entry.detail.push('Revived: ' + rev.map(N).join(', '));
          entry.result = 'tackled';
          S.emptyStreak[R] = 0;
        } else if (outcome === 'empty') {
          rs.emptyRaids++;
          S.emptyStreak[R]++;
          entry.text = head + ' — empty raid';
          entry.result = 'empty';
        } else if (outcome === 'dodFail' || outcome === 'raiderOut') {
          putOut(S, R, raider);
          rs.unsuccessfulRaids++;
          rs.timesOut++;
          if (outcome === 'raiderOut') rs.selfOuts++;
          addPoints(S, D, 1, 'extra', entry);
          const rev = revive(S, D, 1);
          entry.text = head + (outcome === 'dodFail' ? ' — do-or-die failed, raider OUT' : ' — raider OUT (line/lobby)');
          if (rev.length) entry.detail.push('Revived: ' + rev.map(N).join(', '));
          entry.result = 'out';
          S.emptyStreak[R] = 0;
        } else {
          throw new Error('unknown outcome');
        }
        S.nextRaid = D;
        checkAllOut(S, entry, match);
        break;
      }
      case 'technical': {
        const n = Number(ev.points) || 1;
        addPoints(S, ev.side, n, 'extra', entry);
        entry.text = 'Technical point' + (n > 1 ? 's' : '') + ' +' + n + (ev.reason ? ' — ' + ev.reason : '');
        break;
      }
      case 'adjust': {
        const n = Number(ev.points) || 0;
        addPoints(S, ev.side, n, 'extra', entry);
        entry.text = 'Score correction ' + (n > 0 ? '+' : '') + n;
        break;
      }
      case 'sub': {
        const s = ev.side;
        const inP = ev.in;
        const outP = ev.out;
        const active = S.mat[s].concat(S.out[s], S.suspended[s], S.red[s]);
        if (active.includes(inP)) throw new Error('incoming player already playing');
        let done = false;
        ['mat', 'out', 'suspended'].forEach((k) => {
          const arr = S[k][s];
          const idx = arr.indexOf(outP);
          if (idx >= 0) {
            arr[idx] = inP;
            done = true;
          }
        });
        if (!done) throw new Error('outgoing player not active');
        if (!S.squad[s].includes(inP)) S.squad[s].push(inP);
        st(inP);
        S.played[inP] = true;
        S.subsUsed[s]++;
        entry.text = 'Substitution: ' + N(inP) + ' in for ' + N(outP);
        break;
      }
      case 'card': {
        const s = ev.side;
        const p = ev.player;
        const c = ev.color;
        st(p)[c]++;
        if (c === 'yellow') {
          if (removeFrom(S.mat[s], p) || removeFrom(S.out[s], p)) S.suspended[s].push(p);
        } else if (c === 'red') {
          if (removeFrom(S.mat[s], p) || removeFrom(S.out[s], p) || removeFrom(S.suspended[s], p)) S.red[s].push(p);
        }
        entry.text = c[0].toUpperCase() + c.slice(1) + ' card: ' + N(p) + (c === 'yellow' ? ' (suspended)' : c === 'red' ? ' (sent off)' : '');
        entry.tags.push(c.toUpperCase() + ' CARD');
        break;
      }
      case 'return': {
        const s = ev.side;
        if (!removeFrom(S.suspended[s], ev.player)) throw new Error('player not suspended');
        if (S.mat[s].length < cfg.playersOnMat) S.mat[s].push(ev.player);
        else S.out[s].push(ev.player);
        entry.text = N(ev.player) + ' returns from suspension';
        break;
      }
      case 'revive': {
        const s = ev.side;
        if (!removeFrom(S.out[s], ev.player)) throw new Error('player not out');
        S.mat[s].push(ev.player);
        entry.text = 'Correction: ' + N(ev.player) + ' put back on mat';
        break;
      }
      case 'markOut': {
        const s = ev.side;
        if (!putOut(S, s, ev.player)) throw new Error('player not on mat');
        entry.text = 'Correction: ' + N(ev.player) + ' marked out';
        checkAllOut(S, entry, match);
        break;
      }
      case 'timeout': {
        S.timeouts[ev.side]++;
        S.timeoutsHalf[ev.side]++;
        entry.text = 'Time-out';
        break;
      }
      case 'setRaider': {
        S.nextRaid = ev.side;
        entry.text = 'Next raid changed to ' + ev.side;
        break;
      }
      case 'period': {
        S.half = ev.half;
        entry.half = ev.half;
        if (!S.periodScore[S.half]) S.periodScore[S.half] = { A: 0, B: 0 };
        S.nextRaid = ev.half % 2 === 0 ? opp(S.firstRaid) : S.firstRaid;
        if (ev.firstRaid) S.nextRaid = ev.firstRaid;
        S.emptyStreak = { A: 0, B: 0 };
        S.timeoutsHalf = { A: 0, B: 0 };
        entry.text = periodLabel(ev.half, cfg) + ' started';
        break;
      }
      default:
        throw new Error('unknown event ' + ev.t);
    }
  }

  /* Circle style raid: outcome is
   *  'point'   raider touched and got back       → +1 raiding team (failedTacklers = stoppers who tried)
   *  'stopped' one stopper held the raider        → +1 defending team (tacklers = [stopper])
   *  'foul'    stopper foul (2 stoppers, illegal) → +1 raiding team
   *  'noTouch' no touch in time / raider foul     → +1 defending team */
  function circleRaid(S, ev, entry, st, N) {
    const R = ev.side;
    const D = opp(R);
    const raider = ev.raider;
    if (!S.mat[R].includes(raider)) throw new Error('raider not on field');
    const onD = (p) => S.mat[D].includes(p);
    S.raidNo++;
    S.raidCount[R]++;
    entry.raidNo = S.raidNo;
    entry.raider = raider;
    const rs = st(raider);
    rs.raids++;
    const head = 'Raid ' + S.raidNo + ' · ' + N(raider);
    const outcome = ev.outcome;
    entry.outcome = outcome;
    if (outcome === 'point') {
      const tried = uniq(ev.failedTacklers || []).filter(onD);
      tried.forEach((p) => {
        st(p).tackleAttempts++;
        st(p).failedTackles++;
      });
      const before = rs.raidPoints;
      addPoints(S, R, 1, 'raid', entry);
      rs.raidPoints++;
      rs.touchPoints++;
      rs.successfulRaids++;
      if (before < 10 && rs.raidPoints >= 10) entry.tags.push('10 POINTS');
      entry.text = head + ' — point' + (tried.length ? ' (got past ' + tried.map(N).join(', ') + ')' : '');
      entry.result = 'success';
    } else if (outcome === 'stopped') {
      const stopper = uniq(ev.tacklers || []).filter(onD);
      if (stopper.length !== 1) throw new Error('a stop needs exactly one stopper');
      const ts = st(stopper[0]);
      const b = ts.tacklePoints;
      ts.tackleAttempts++;
      ts.successfulTackles++;
      ts.tacklePoints++;
      if (b < 5 && ts.tacklePoints >= 5) entry.tags.push('5 STOPS');
      rs.unsuccessfulRaids++;
      addPoints(S, D, 1, 'tackle', entry);
      entry.text = head + ' — STOPPED by ' + N(stopper[0]);
      entry.result = 'tackled';
    } else if (outcome === 'foul') {
      addPoints(S, R, 1, 'extra', entry);
      rs.successfulRaids++;
      entry.tags.push('FOUL');
      const by = uniq(ev.tacklers || []).filter(onD);
      entry.text = head + ' — stopper foul, point to raider\'s team' + (by.length ? ' (' + by.map(N).join(', ') + ')' : '');
      entry.result = 'success';
    } else if (outcome === 'noTouch') {
      addPoints(S, D, 1, 'extra', entry);
      rs.unsuccessfulRaids++;
      rs.emptyRaids++;
      entry.text = head + ' — no touch / raider foul, point to stoppers';
      entry.result = 'out';
    } else {
      throw new Error('unknown outcome');
    }
    S.nextRaid = D;
  }

  function uniq(a) {
    return Array.from(new Set(a));
  }

  /** Final/current result split into regulation and tie-breaker. */
  function result(match, S) {
    S = S || computeState(match);
    const halves = S.cfg.halves;
    const main = { A: 0, B: 0 };
    const tb = { A: 0, B: 0 };
    let hasTB = false;
    Object.keys(S.periodScore).forEach((k) => {
      const ps = S.periodScore[k];
      if (Number(k) > halves) {
        hasTB = true;
        tb.A += ps.A;
        tb.B += ps.B;
      } else {
        main.A += ps.A;
        main.B += ps.B;
      }
    });
    let winner = null;
    let by = 'normal';
    if (main.A !== main.B) winner = main.A > main.B ? 'A' : 'B';
    else if (hasTB && tb.A !== tb.B) {
      winner = tb.A > tb.B ? 'A' : 'B';
      by = 'tiebreak';
    } else if (match.manualWinner) {
      winner = match.manualWinner;
      by = 'manual';
    }
    return { main, tb, hasTB, total: { A: S.score.A, B: S.score.B }, winner, by, tie: main.A === main.B };
  }

  const Engine = { DEFAULT_CONFIG, CIRCLE_CONFIG, isCircle, STAT_KEYS, computeState, result, pname, periodLabel, opp, blankStats };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.KEngine = Engine;
})(this);
