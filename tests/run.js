// Run with: node tests/run.js
const assert = require('assert');
const E = require('../js/engine.js');
const T = require('../js/tournament.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (e) {
    console.error('  ✗ ' + name + '\n    ' + e.stack);
    process.exitCode = 1;
  }
}

function mkMatch(n = 7) {
  const players = {};
  const A = [], B = [];
  for (let i = 1; i <= 12; i++) {
    players['a' + i] = { name: 'A' + i, number: i, side: 'A' };
    players['b' + i] = { name: 'B' + i, number: i, side: 'B' };
    (i <= n ? A : null)?.push('a' + i);
    (i <= n ? B : null)?.push('b' + i);
  }
  const subs = (p) => Array.from({ length: 12 - n }, (_, k) => p + (n + k + 1));
  return {
    players,
    lineup: { A: { starters: A, subs: subs('a') }, B: { starters: B, subs: subs('b') } },
    toss: { firstRaid: 'A' },
    events: [],
  };
}
const raid = (m, ev) => { m.events.push(Object.assign({ t: 'raid' }, ev)); return E.computeState(m); };

console.log('Engine');
test('touch points put defenders out, revive later', () => {
  const m = mkMatch();
  let S = raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b1', 'b2'] });
  assert.strictEqual(S.score.A, 2);
  assert.deepStrictEqual(S.out.B, ['b1', 'b2']);
  assert.strictEqual(S.mat.B.length, 5);
  assert.strictEqual(S.nextRaid, 'B');
  // B tackles raider a? -> B gets 1 and revives b1
  S = raid(m, { side: 'B', raider: 'b3', outcome: 'success', touched: ['a2'] });
  assert.deepStrictEqual(S.out.B, ['b2']);
  assert.ok(S.mat.B.includes('b1'));
  assert.deepStrictEqual(S.out.A, ['a2']);
});

test('bonus only counts with >=6 defenders', () => {
  const m = mkMatch();
  let S = raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b1', 'b2'], bonus: true });
  assert.strictEqual(S.score.A, 3);
  assert.ok(S.log[0].tags.includes('SUPER RAID'));
  S = raid(m, { side: 'B', raider: 'b3', outcome: 'empty' });
  // B has 5 on mat: bonus not allowed
  S = raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: [], bonus: true });
  assert.strictEqual(S.score.A, 3);
  assert.strictEqual(S.log[2].outcome, 'empty');
});

test('tackle + super tackle', () => {
  const m = mkMatch();
  let S = raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b1', 'b2', 'b3', 'b4'] });
  assert.strictEqual(S.mat.B.length, 3);
  // A's turn passes; B raids empty
  S = raid(m, { side: 'B', raider: 'b5', outcome: 'empty' });
  S = raid(m, { side: 'A', raider: 'a2', outcome: 'tackled', tacklers: ['b5', 'b6'] });
  assert.strictEqual(S.score.B, 2);
  assert.ok(S.log[2].tags.includes('SUPER TACKLE'));
  assert.strictEqual(S.players.b5.tacklePoints, 2);
  assert.strictEqual(S.players.b6.tackleAssists, 1);
  assert.strictEqual(S.mat.B.length, 4); // revived only 1
  assert.deepStrictEqual(S.out.A, ['a2']);
});

test('all out gives 2 points and revives everyone', () => {
  const m = mkMatch();
  let S = raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b1', 'b2', 'b3', 'b4'] });
  S = raid(m, { side: 'B', raider: 'b5', outcome: 'empty' });
  S = raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b5', 'b6', 'b7'] });
  assert.strictEqual(S.breakdown.A.allOut, 2);
  assert.strictEqual(S.score.A, 4 + 3 + 2);
  assert.strictEqual(S.mat.B.length, 7);
  assert.strictEqual(S.out.B.length, 0);
  assert.strictEqual(S.allOutsSuffered.B, 1);
});

test('do-or-die after two empty raids', () => {
  const m = mkMatch();
  let S = raid(m, { side: 'A', raider: 'a1', outcome: 'empty' });
  S = raid(m, { side: 'B', raider: 'b1', outcome: 'empty' });
  S = raid(m, { side: 'A', raider: 'a1', outcome: 'empty' });
  S = raid(m, { side: 'B', raider: 'b1', outcome: 'empty' });
  assert.strictEqual(S.ctx.doOrDie, true);
  S = raid(m, { side: 'A', raider: 'a1', outcome: 'empty' });
  assert.strictEqual(S.log[4].outcome, 'dodFail');
  assert.strictEqual(S.score.B, 1);
  assert.deepStrictEqual(S.out.A, ['a1']);
  assert.strictEqual(S.emptyStreak.A, 0);
});

test('last raider tackled -> raiding team all out', () => {
  const m = mkMatch(2);
  let S = raid(m, { side: 'A', raider: 'a1', outcome: 'tackled', tacklers: ['b1'] });
  S = raid(m, { side: 'B', raider: 'b1', outcome: 'empty' });
  S = raid(m, { side: 'A', raider: 'a2', outcome: 'tackled', tacklers: ['b2'] });
  // defence had 2 (<=3) so both tackles are super tackles: 2+2, plus all out 2
  assert.strictEqual(S.score.B, 6);
  assert.strictEqual(S.mat.A.length, 2);
});

test('substitution swaps status', () => {
  const m = mkMatch();
  let S = raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b1'] });
  m.events.push({ t: 'sub', side: 'B', out: 'b1', in: 'b8' });
  S = E.computeState(m);
  assert.deepStrictEqual(S.out.B, ['b8']);
  assert.ok(S.bench.B.includes('b1'));
  assert.strictEqual(S.subsUsed.B, 1);
});

test('undo by removing last event restores state', () => {
  const m = mkMatch();
  raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b1', 'b2'] });
  raid(m, { side: 'B', raider: 'b3', outcome: 'tackled', tacklers: ['a1'] });
  m.events.pop();
  const S = E.computeState(m);
  assert.strictEqual(S.score.B, 0);
  assert.strictEqual(S.nextRaid, 'B');
});

test('second half switches first raider; tie-breaker result', () => {
  const m = mkMatch();
  raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b1'] });
  m.events.push({ t: 'period', half: 2 });
  let S = E.computeState(m);
  assert.strictEqual(S.nextRaid, 'B');
  raid(m, { side: 'B', raider: 'b2', outcome: 'success', touched: ['a2'] });
  m.events.push({ t: 'period', half: 3 });
  S = raid(m, { side: 'A', raider: 'a1', outcome: 'success', touched: ['b3'] });
  const r = E.result(m, S);
  assert.strictEqual(r.tie, true);
  assert.strictEqual(r.winner, 'A');
  assert.strictEqual(r.by, 'tiebreak');
});

test('cards: yellow suspends, red removes', () => {
  const m = mkMatch();
  m.events.push({ t: 'card', side: 'A', player: 'a3', color: 'yellow' });
  let S = E.computeState(m);
  assert.strictEqual(S.mat.A.length, 6);
  m.events.push({ t: 'return', side: 'A', player: 'a3' });
  S = E.computeState(m);
  assert.strictEqual(S.mat.A.length, 7);
  m.events.push({ t: 'card', side: 'A', player: 'a3', color: 'red' });
  S = E.computeState(m);
  assert.strictEqual(S.mat.A.length, 6);
  assert.deepStrictEqual(S.red.A, ['a3']);
});

test('invalid events are tolerated', () => {
  const m = mkMatch();
  m.events.push({ t: 'raid', side: 'A', raider: 'zzz', outcome: 'empty' });
  const S = E.computeState(m);
  assert.ok(S.log[0].invalid);
});

console.log('Tournament');
function mkData(n) {
  const data = { teams: {}, tournaments: {}, matches: {} };
  const ids = [];
  for (let i = 1; i <= n; i++) {
    data.teams['t' + i] = { id: 't' + i, name: 'Team ' + i, players: [] };
    ids.push('t' + i);
  }
  const t = { id: 'T', name: 'Cup', teamIds: ids, stages: [], settings: {} };
  data.tournaments.T = t;
  return { data, t };
}
function finish(m, a, b) {
  m.status = 'completed';
  m.result = { scoreA: a, scoreB: b, winnerTeam: a > b ? m.teamA : b > a ? m.teamB : null };
}

test('round robin: every pair once', () => {
  [4, 5, 6, 7].forEach((n) => {
    const ids = Array.from({ length: n }, (_, i) => i);
    const rounds = T.roundRobin(ids, 1);
    const seen = new Set();
    rounds.flat().forEach(([a, b]) => {
      const k = [a, b].sort().join('-');
      assert.ok(!seen.has(k));
      seen.add(k);
    });
    assert.strictEqual(seen.size, (n * (n - 1)) / 2);
  });
});

test('knockout with byes (5 teams)', () => {
  const { data, t } = mkData(5);
  T.applyFormat(data, t, { type: 'knockout' });
  const ms = Object.values(data.matches);
  assert.strictEqual(ms.length, 4);
  const r0 = ms.filter((m) => m.roundIndex === 0);
  assert.strictEqual(r0.length, 1); // 4 v 5
  assert.deepStrictEqual([r0[0].teamA, r0[0].teamB], ['t4', 't5']);
});

test('league + playoffs resolves after league complete', () => {
  const { data, t } = mkData(4);
  T.applyFormat(data, t, { type: 'league_ko', legs: 1, qualifiers: 2 });
  const league = Object.values(data.matches).filter((m) => m.stageId === t.stages[0].id);
  assert.strictEqual(league.length, 6);
  const fin = Object.values(data.matches).find((m) => m.code === 'F');
  assert.strictEqual(fin.teamA, null);
  // t1 wins all, t2 beats t3,t4
  league.forEach((m) => {
    const rank = (id) => Number(id.slice(1));
    rank(m.teamA) < rank(m.teamB) ? finish(m, 30, 20) : finish(m, 20, 30);
  });
  T.resolveSlots(data, t);
  assert.strictEqual(fin.teamA, 't1');
  assert.strictEqual(fin.teamB, 't2');
  const rows = T.standings(data, t, t.stages[0]);
  assert.strictEqual(rows[0].Pts, 15);
});

test('PKL playoffs for 6 qualifiers', () => {
  const { data, t } = mkData(8);
  T.applyFormat(data, t, { type: 'league_ko', legs: 1, qualifiers: 6, playoff: 'pkl' });
  const ko = Object.values(data.matches).filter((m) => m.stageId === t.stages[1].id);
  assert.deepStrictEqual(ko.map((m) => m.code).sort(), ['E1', 'E2', 'F', 'SF1', 'SF2']);
});

test('groups + knockout crossover', () => {
  const { data, t } = mkData(8);
  T.applyFormat(data, t, { type: 'groups_ko', groupsCount: 2, perGroup: 2, legs: 1, thirdPlace: true });
  assert.strictEqual(t.stages[0].groups.length, 2);
  const ko = Object.values(data.matches).filter((m) => m.stageId === t.stages[1].id);
  assert.deepStrictEqual(ko.map((m) => m.code).sort(), ['3P', 'F', 'SF1', 'SF2']);
  assert.strictEqual(T.formatSummary(8, { type: 'groups_ko', groupsCount: 2, perGroup: 2, legs: 1, thirdPlace: true }).total, 12 + 4);
});

test('close loss point', () => {
  const { data, t } = mkData(2);
  T.applyFormat(data, t, { type: 'league', legs: 1 });
  const m = Object.values(data.matches)[0];
  finish(m, 30, 25);
  const rows = T.standings(data, t, t.stages[0]);
  assert.strictEqual(rows[0].Pts, 5);
  assert.strictEqual(rows[1].Pts, 1);
});

test('PKL 2025 playoffs: 8 qualifiers, 9 matches, results flow through', () => {
  const { data, t } = mkData(12);
  T.applyFormat(data, t, { type: 'league_ko', legs: 1, qualifiers: 8, playoff: 'pkl8' });
  const league = Object.values(data.matches).filter((m) => m.stageId === t.stages[0].id);
  league.forEach((m) => {
    const rank = (id) => Number(id.slice(1));
    rank(m.teamA) < rank(m.teamB) ? finish(m, 30, 20) : finish(m, 20, 30);
  });
  T.resolveSlots(data, t);
  const ko = Object.fromEntries(Object.values(data.matches).filter((m) => m.stageId === t.stages[1].id).map((m) => [m.code, m]));
  assert.deepStrictEqual(Object.keys(ko).sort(), ['E1', 'E2', 'E3', 'F', 'MQ', 'PI1', 'PI2', 'Q1', 'Q2']);
  assert.deepStrictEqual([ko.PI1.teamA, ko.PI1.teamB, ko.PI2.teamA, ko.PI2.teamB], ['t5', 't8', 't6', 't7']);
  assert.deepStrictEqual([ko.MQ.teamA, ko.MQ.teamB, ko.Q1.teamA, ko.Q1.teamB], ['t3', 't4', 't1', 't2']);
  // play it out: lower seed wins every time
  const play = (code, winSide) => { const m = ko[code]; winSide === 'A' ? finish(m, 30, 20) : finish(m, 20, 30); T.resolveSlots(data, t); };
  play('PI1', 'B'); play('PI2', 'B'); play('MQ', 'B'); play('Q1', 'B');
  assert.deepStrictEqual([ko.E1.teamA, ko.E1.teamB], ['t8', 't7']);
  play('E1', 'A');
  assert.deepStrictEqual([ko.E2.teamA, ko.E2.teamB], ['t3', 't8']);
  play('E2', 'B');
  assert.deepStrictEqual([ko.E3.teamA, ko.E3.teamB], ['t4', 't8']);
  play('E3', 'B');
  assert.deepStrictEqual([ko.Q2.teamA, ko.Q2.teamB], ['t1', 't8']);
  play('Q2', 'B');
  assert.deepStrictEqual([ko.F.teamA, ko.F.teamB], ['t2', 't8']);
});

test('tie decided by tie-breaker counts as a win in the table', () => {
  const { data, t } = mkData(2);
  t.settings.points = { win: 2, tie: 1, closeLoss: 0, loss: 0, closeMargin: 0 };
  T.applyFormat(data, t, { type: 'league', legs: 1 });
  const m = Object.values(data.matches)[0];
  m.status = 'completed';
  m.result = { scoreA: 30, scoreB: 30, winnerTeam: m.teamB };
  const rows = T.standings(data, t, t.stages[0]);
  assert.strictEqual(rows[0].teamId, m.teamB);
  assert.strictEqual(rows[0].Pts, 2);
  assert.strictEqual(rows[0].W, 1);
  assert.strictEqual(rows[1].Pts, 0);
  assert.strictEqual(rows[1].L, 1);
});

console.log('Circle style');
test('circle: each raid is 1 point, nobody goes out, raids alternate', () => {
  const m = mkMatch(8);
  m.config = Object.assign({}, E.CIRCLE_CONFIG);
  let S = raid(m, { side: 'A', raider: 'a1', outcome: 'point', failedTacklers: ['b2'] });
  assert.deepStrictEqual(S.score, { A: 1, B: 0 });
  assert.strictEqual(S.mat.B.length, 8);
  assert.strictEqual(S.players.b2.failedTackles, 1);
  assert.strictEqual(S.ctx.raiding, 'B');
  assert.strictEqual(S.ctx.bonusLive, false);
  S = raid(m, { side: 'B', raider: 'b1', outcome: 'stopped', tacklers: ['a3'] });
  assert.deepStrictEqual(S.score, { A: 2, B: 0 });
  assert.strictEqual(S.players.a3.tacklePoints, 1);
  assert.strictEqual(S.mat.B.length, 8);
  S = raid(m, { side: 'A', raider: 'a1', outcome: 'foul' });
  assert.deepStrictEqual(S.score, { A: 3, B: 0 });
  S = raid(m, { side: 'B', raider: 'b2', outcome: 'noTouch' });
  assert.deepStrictEqual(S.score, { A: 4, B: 0 });
  S = raid(m, { side: 'A', raider: 'a2', outcome: 'empty' });
  assert.ok(S.log.at(-1).invalid, 'PKL outcomes are rejected in circle style');
});
test('circle: a stop needs exactly one stopper', () => {
  const m = mkMatch(8);
  m.config = { style: 'circle' };
  const S = raid(m, { side: 'A', raider: 'a1', outcome: 'stopped', tacklers: ['b1', 'b2'] });
  assert.ok(S.log.at(-1).invalid);
  assert.deepStrictEqual(S.score, { A: 0, B: 0 });
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
