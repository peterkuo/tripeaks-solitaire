// Gate 3: L1–L6 Fair AI & CRN Rollout Monotonic Calibration Gate
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../tripeaks-core.js');
const AI = require('../tripeaks-ai.js');

const argDeals = process.argv.indexOf('--deals');
const count = argDeals !== -1 && process.argv[argDeals + 1]
  ? Math.min(Core.WINNING_SEEDS_WRAP.length, Number(process.argv[argDeals + 1]))
  : Core.WINNING_SEEDS_WRAP.length;

const winSeeds = Core.WINNING_SEEDS_WRAP.slice(0, count);

function bench(seeds, openMode) {
  const rows = [];
  for (let lv = 1; lv <= 6; lv++) {
    let wins = 0, sumScore = 0, sumStreak = 0, sumCleared = 0, illegal = 0;
    const times = [];
    for (const seed of seeds) {
      const st = Core.createGame({ seed, rules: { wrap: true, dealMode: 'winning', open: openMode, wild: false } });
      const res = AI.playAutoGame(st, lv, { maxSteps: 90, seed: seed + 13 });
      if (res.won) wins++;
      sumScore += res.score;
      sumStreak += res.maxStreak;
      sumCleared += res.cleared;
      illegal += res.illegal;
      for (const t of res.times) times.push(t);
    }
    times.sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)] || 0;
    rows.push({
      lv, wins, total: seeds.length,
      winRate: wins / seeds.length,
      avgCleared: sumCleared / seeds.length,
      avgStreak: sumStreak / seeds.length,
      avgScore: sumScore / seeds.length,
      illegal, p95
    });
    const limitMs = lv <= 5 ? 400 : 1000;
    assert.equal(illegal, 0, `open=${openMode} L${lv} had ${illegal} illegal moves`);
    assert.ok(p95 <= limitMs, `open=${openMode} L${lv} P95=${p95.toFixed(2)}ms exceeded ${limitMs}ms`);
  }
  return rows;
}

const classicRows = bench(winSeeds, false);
const openRows = bench(winSeeds, true);

console.log(`=== TriPeaks Classic Winning Deals (n=${winSeeds.length}, wrap=true, open=false) ===`);
for (const r of classicRows) {
  console.log(`  L${r.lv}: wins=${r.wins}/${r.total} (${(r.winRate * 100).toFixed(1)}%) avgClr=${r.avgCleared.toFixed(2)}/28 avgStk=${r.avgStreak.toFixed(2)} avgScr=${r.avgScore.toFixed(1)} illegal=${r.illegal} p95=${r.p95.toFixed(2)}ms`);
}
console.log(`=== TriPeaks Open Mode Winning Deals (n=${winSeeds.length}, wrap=true, open=true) ===`);
for (const r of openRows) {
  console.log(`  L${r.lv}: wins=${r.wins}/${r.total} (${(r.winRate * 100).toFixed(1)}%) avgClr=${r.avgCleared.toFixed(2)}/28 avgStk=${r.avgStreak.toFixed(2)} avgScr=${r.avgScore.toFixed(1)} illegal=${r.illegal} p95=${r.p95.toFixed(2)}ms`);
}

// Monotonic non-decreasing wins & significant L6-L1 gap on both Classic & Open modes
for (let i = 1; i < classicRows.length; i++) {
  assert.ok(classicRows[i].wins >= classicRows[i - 1].wins,
    `Classic non-monotonic wins: L${i + 1}(${classicRows[i].wins}) < L${i}(${classicRows[i - 1].wins})`);
}
for (let i = 1; i < openRows.length; i++) {
  assert.ok(openRows[i].wins >= openRows[i - 1].wins,
    `Open non-monotonic wins: L${i + 1}(${openRows[i].wins}) < L${i}(${openRows[i - 1].wins})`);
}
assert.ok(classicRows[5].winRate - classicRows[0].winRate >= 0.40, 'Classic L6 must beat L1 by >=40pp');
assert.ok(openRows[5].winRate - openRows[0].winRate >= 0.60, 'Open L6 must beat L1 by >=60pp');
assert.ok(openRows[5].avgScore > openRows[0].avgScore + 60, 'Open L6 avgScore must dwarf L1');
assert.ok(classicRows[5].avgStreak > classicRows[0].avgStreak + 1.5, 'Classic L6 avgStreak must exceed L1');

console.log('PASS calibrate-levels: monotonic L1–L6 curve (classic + open), zero illegal moves, all P95 within budget');
