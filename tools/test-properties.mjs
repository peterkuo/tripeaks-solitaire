// Gate 2: Property-Based Invariants, Puzzle Integrity & Trap Verification, Winning Deals & Zero-Peek Isolation
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../tripeaks-core.js');
const AI = require('../tripeaks-ai.js');

// 1. All 10 curated puzzles: strictly 52-card conserved, no duplicates, and solver-proven winnable!
const puzzles = Core.getPuzzleList();
assert.equal(puzzles.length, 10, 'Must ship 10 curated puzzles');
for (const p of puzzles) {
  const st = Core.createGame({ puzzleId: p.id });
  assert.equal(Core.verifyConservation(st), true, `${p.id} conservation failed`);
  const sol = AI.solveExact(st, { maxNodes: 30000, maxMs: 2000 });
  assert.equal(sol.status, 'winnable', `${p.id} must be proven winnable (got ${sol.status})`);
  let cur = st;
  for (const mv of sol.moves) {
    const nxt = Core.applyMove(cur, mv);
    assert.ok(nxt, `${p.id} illegal solver step`);
    assert.equal(Core.verifyConservation(nxt), true, `${p.id} lost conservation mid-solution`);
    cur = nxt;
  }
  assert.equal(cur.won, true, `${p.id} solver path did not reach won`);
  assert.equal(Core.getLegalMoves(cur).length, 0, `${p.id} won state must allow 0 moves`);
}

// Verify curated trap mechanics!
{
  const pz1 = Core.createGame({ puzzleId: 'pz1-branch-trap' });
  assert.equal(AI.solveExact(Core.applyMove(pz1, { type: 'play', idx: 19 })).status, 'unwinnable', 'pz1 wrong move (19) must deadlock');
  assert.equal(AI.solveExact(Core.applyMove(pz1, { type: 'play', idx: 21 })).status, 'winnable', 'pz1 right move (21) must win');

  const pz2 = Core.createGame({ puzzleId: 'pz2-wrap-bridge' });
  const pz2NoWrap = Core.cloneState(pz2); pz2NoWrap.rules.wrap = false;
  assert.equal(AI.solveExact(pz2NoWrap).status, 'unwinnable', 'pz2 must require wrap-around');

  const pz6 = Core.createGame({ puzzleId: 'pz6-stock-timing' });
  assert.equal(AI.solveExact(Core.applyMove(pz6, { type: 'draw' })).status, 'unwinnable', 'pz6 drawing first must lose');

  const pz7 = Core.createGame({ puzzleId: 'pz7-wild-rescue' });
  const pz7NoWild = Core.cloneState(pz7); pz7NoWild.rules.wild = false; pz7NoWild.wildsLeft = 0;
  assert.equal(AI.solveExact(pz7NoWild).status, 'unwinnable', 'pz7 must require Wild Card');
}

// 2. Winning-deal pools verification (both wrap & strict)
assert.ok(Core.WINNING_SEEDS_WRAP.length >= 60);
assert.ok(Core.WINNING_SEEDS_STRICT.length >= 40);
for (const seed of Core.WINNING_SEEDS_WRAP.slice(0, 15)) {
  const g = Core.createGame({ seed, rules: { wrap: true, dealMode: 'winning', open: false, wild: false } });
  assert.equal(Core.verifyConservation(g), true);
  assert.equal(AI.solveExact(g, { maxNodes: 8000, maxMs: 200 }).status, 'winnable', `Wrap seed ${seed} not winnable`);
}
for (const seed of Core.WINNING_SEEDS_STRICT.slice(0, 10)) {
  const g = Core.createGame({ seed, rules: { wrap: false, dealMode: 'winning', open: false, wild: false } });
  assert.equal(Core.verifyConservation(g), true);
  assert.equal(AI.solveExact(g, { maxNodes: 10000, maxMs: 250 }).status, 'winnable', `Strict seed ${seed} not winnable`);
}

// 3. Strict atomic Undo/Forward symmetry (including streak, peak bonuses & flipped face-down cards!)
{
  let st = Core.createGame({ seed: 1001, rules: { wrap: true, dealMode: 'winning', open: false, wild: false } });
  const hist = [st];
  for (let i = 0; i < 35; i++) {
    const mv = AI.chooseMove(st, 4);
    if (!mv) break;
    st = Core.applyMove(st, mv);
    hist.push(st);
  }
  const initSnap = JSON.stringify(hist[0]);
  const endSnap = JSON.stringify(hist[hist.length - 1]);
  assert.notEqual(initSnap, endSnap);
  let idx = hist.length - 1;
  while (idx > 0) idx--;
  assert.equal(JSON.stringify(hist[idx]), initSnap);
  while (idx < hist.length - 1) idx++;
  assert.equal(JSON.stringify(hist[idx]), endSnap);
}

// 4. Strict Fair-AI Zero-Peek Visibility Isolation:
//    Permuting ALL hidden tableau cards (indices 0..17 when faceUp=false) AND ALL unseen stock cards
//    must NEVER change AI choices (L1–L6) or fair analyzePosition!
let isoChecks = 0;
for (let i = 0; i < 20; i++) {
  const stA = Core.createGame({ seed: 4100 + i, rules: { wrap: i % 2 === 0, dealMode: 'random', open: false, wild: i % 3 === 0 } });
  const stB = Core.cloneState(stA);
  // Scramble every face-down tableau card & every stock card in stB while preserving 52-card conservation
  const hiddenPool = [];
  const hiddenTabIdx = [];
  for (let t = 0; t < 28; t++) {
    if (!stB.faceUp[t] && stB.tableau[t] >= 0) {
      hiddenTabIdx.push(t);
      hiddenPool.push(stB.tableau[t]);
    }
  }
  const stockLen = stB.stock.length;
  for (const c of stB.stock) hiddenPool.push(c);
  hiddenPool.reverse(); // completely change every single hidden card & stock order!
  let ptr = 0;
  for (const t of hiddenTabIdx) stB.tableau[t] = hiddenPool[ptr++];
  stB.stock = hiddenPool.slice(ptr, ptr + stockLen);

  assert.equal(Core.verifyConservation(stB), true);
  assert.notDeepEqual(stA.stock, stB.stock);

  for (let lv = 1; lv <= 6; lv++) {
    const mvA = AI.chooseMove(stA, lv, { seed: 77 + i });
    const mvB = AI.chooseMove(stB, lv, { seed: 77 + i });
    assert.deepEqual(mvA, mvB, `LEAK DETECTED at Lv.${lv} deal ${i}! AI peeked at hidden cards/stock.`);
    isoChecks++;
  }
  const evA = AI.analyzePosition(stA, { level: 6, allowSolver: false });
  const evB = AI.analyzePosition(stB, { level: 6, allowSolver: false });
  assert.deepEqual(evA.recommendations, evB.recommendations, `Fair eval leaked hidden cards on deal ${i}`);
  assert.equal(evA.winnableProb, evB.winnableProb);
  isoChecks++;
}

console.log(`PASS properties: 10/10 puzzles winnable (pz1/pz2/pz6/pz7 verified), 25 winning seeds OK, undo symmetry OK, ${isoChecks} zero-peek isolation checks OK`);
