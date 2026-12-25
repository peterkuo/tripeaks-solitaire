// Gate 1: Independent Reference Model Differential Verification
// Re-implements TriPeaks Solitaire rules from scratch without sharing production helpers.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const Core = createRequire(import.meta.url)('../tripeaks-core.js');

const REF_CHILDREN = [
  [3, 4], [5, 6], [7, 8],
  [9, 10], [10, 11], [12, 13], [13, 14], [15, 16], [16, 17],
  [18, 19], [19, 20], [20, 21], [21, 22], [22, 23], [23, 24], [24, 25], [25, 26], [26, 27]
];

const refFace = id => id % 13;
const refAdj = (a, b, wrap) => {
  const d = Math.abs(refFace(a) - refFace(b));
  return d === 1 || (wrap && d === 12);
};
const refExposed = (tab, i) => {
  if (i < 0 || i > 27 || tab[i] === -1) return false;
  if (i >= 18) return true;
  return tab[REF_CHILDREN[i][0]] === -1 && tab[REF_CHILDREN[i][1]] === -1;
};

function refIsLegal(st, mv) {
  if (st.won) return false;
  if (mv.type === 'draw') return st.stock.length > 0;
  if (mv.type === 'play') {
    if (!Number.isInteger(mv.idx) || mv.idx < 0 || mv.idx > 27) return false;
    const c = st.tableau[mv.idx];
    const top = st.waste.length ? st.waste[st.waste.length - 1] : -1;
    return c >= 0 && top >= 0 && refExposed(st.tableau, mv.idx) && refAdj(c, top, st.rules.wrap);
  }
  if (mv.type === 'wild') {
    return Boolean(st.rules.wild && st.wildsLeft > 0 && Number.isInteger(mv.idx) && st.tableau[mv.idx] >= 0 && refExposed(st.tableau, mv.idx));
  }
  return false;
}

function refApply(st, mv) {
  const n = JSON.parse(JSON.stringify(st));
  let delta = 0;
  if (mv.type === 'draw') {
    n.waste.push(n.stock.pop());
    n.streak = 0;
  } else {
    const card = n.tableau[mv.idx];
    n.tableau[mv.idx] = -1;
    n.faceUp[mv.idx] = false;
    n.waste.push(card);
    if (mv.type === 'wild') n.wildsLeft--;
    n.streak++;
    if (n.streak > n.maxStreak) n.maxStreak = n.streak;
    delta = n.streak;
    for (let i = 0; i < 18; i++) {
      if (n.tableau[i] >= 0 && refExposed(n.tableau, i)) n.faceUp[i] = true;
    }
    let mask = 0;
    for (let p = 0; p < 3; p++) if (n.tableau[p] === -1) mask |= (1 << p);
    const fresh = mask & ~n.peaksClearedMask;
    for (let p = 0; p < 3; p++) if (fresh & (1 << p)) delta += 15;
    n.peaksClearedMask = mask;
    if (n.tableau.every(c => c === -1)) {
      n.won = true;
      delta += 15 + n.stock.length * 5;
    }
  }
  n.moves++;
  const raw = n.score + delta;
  n.score = raw <= 0 ? 0 : raw;
  return n;
}

const RULE_SETS = [
  { wrap: true, dealMode: 'random', open: false, wild: false },
  { wrap: false, dealMode: 'random', open: false, wild: false },
  { wrap: true, dealMode: 'random', open: true, wild: true },
  { wrap: false, dealMode: 'random', open: true, wild: true }
];

let checks = 0;
const rng = Core.mulberry32(20261225);

for (let i = 0; i < 300; i++) {
  const rules = RULE_SETS[i % RULE_SETS.length];
  let prod = Core.createGame({ seed: 3001 + i * 17, rules });
  let ref = JSON.parse(JSON.stringify(prod));

  for (let step = 0; step < 60; step++) {
    const all = [
      ...prod.tableau.filter(c => c !== -1),
      ...prod.stock, ...prod.waste, ...prod.removed
    ];
    assert.equal(all.length, 52);
    assert.equal(new Set(all).size, 52);

    const legal = Core.getLegalMoves(prod);
    for (const mv of legal) {
      assert.equal(refIsLegal(ref, mv), true, `legal mismatch ${JSON.stringify(mv)}`);
      checks++;
    }

    // Random illegal/valid probes
    for (let k = 0; k < 4; k++) {
      const idx = Math.floor(rng() * 28);
      const probe = k === 0 ? { type: 'play', idx } : k === 1 ? { type: 'wild', idx } : k === 2 ? { type: 'draw' } : { type: 'play', idx: 29 };
      assert.equal(Core.isLegalMove(prod, probe), refIsLegal(ref, probe), `probe mismatch ${JSON.stringify(probe)}`);
      checks++;
    }

    if (!legal.length || prod.won) break;
    const mv = legal[Math.floor(rng() * legal.length)];
    prod = Core.applyMove(prod, mv);
    ref = refApply(ref, mv);
    assert.deepEqual(prod.tableau, ref.tableau);
    assert.deepEqual(prod.faceUp, ref.faceUp);
    assert.deepEqual(prod.stock, ref.stock);
    assert.deepEqual(prod.waste, ref.waste);
    assert.equal(prod.wildsLeft, ref.wildsLeft);
    assert.equal(prod.streak, ref.streak);
    assert.equal(prod.maxStreak, ref.maxStreak);
    assert.equal(prod.peaksClearedMask, ref.peaksClearedMask);
    assert.equal(prod.score, ref.score);
    assert.equal(Object.is(prod.score, -0), false);
    assert.equal(prod.moves, ref.moves);
    assert.equal(prod.won, ref.won);
    checks++;
  }
}

console.log(`PASS differential: 300 deals × 4 rule sets, ${checks} checks, 0 mismatches`);
