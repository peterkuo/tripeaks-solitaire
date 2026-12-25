// Gate 4: Isolated Targeted Mutation Testing (12 P0/P1 mutants, must achieve 100% KILLED)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const coreOrig = readFileSync('tripeaks-core.js', 'utf8');
const aiOrig = readFileSync('tripeaks-ai.js', 'utf8');

const MUTANTS = [
  { name: 'M01: break A<->K wrap-around check', file: 'core', find: 'return diff === 1 || (Boolean(wrap) && diff === 12);', rep: 'return diff === 1;' },
  { name: 'M02: allow same-rank elimination (diff=0)', file: 'core', find: 'return diff === 1 || (Boolean(wrap) && diff === 12);', rep: 'return diff <= 1 || (Boolean(wrap) && diff === 12);' },
  { name: 'M03: allow playing locked (covered) card', file: 'core', find: 'return c >= 0 && top >= 0 && isExposedIndex(st.tableau, idx) && isAdjacentCard(c, top, st.rules.wrap);', rep: 'return c >= 0 && top >= 0 && isAdjacentCard(c, top, st.rules.wrap);' },
  { name: 'M04: expose parent with only ONE child cleared', file: 'core', find: 'return tableau[lc] === -1 && tableau[rc] === -1;', rep: 'return tableau[lc] === -1 || tableau[rc] === -1;' },
  { name: 'M05: fail to reset combo streak on stock draw', file: 'core', find: 'next.streak = 0;\n      moveMeta = { type: \'draw\'', rep: 'next.streak = st.streak;\n      moveMeta = { type: \'draw\'' },
  { name: 'M06: break peak clear bonus (+15)', file: 'core', find: 'peaksBonus += 15;\n          clearedCount++;', rep: 'peaksBonus += 0;\n          clearedCount++;' },
  { name: 'M07: break remaining stock bonus (+5 each)', file: 'core', find: 'stockBonus = next.stock.length * 5;', rep: 'stockBonus = 0;' },
  { name: 'M08: allow Wild Card when rule disabled', file: 'core', find: 'if (!st.rules.wild || st.wildsLeft <= 0) return false;', rep: 'if (false) return false;' },
  { name: 'M09: forget to consume wildsLeft on Wild move', file: 'core', find: 'if (mv.type === \'wild\') next.wildsLeft--;', rep: 'if (false) next.wildsLeft--;' },
  { name: 'M10: skip record checksum validation', file: 'core', find: "if (!kv.checksum || fnv1a(bodyLines.join('\\n')) !== kv.checksum.toLowerCase()) {", rep: 'if (false) {' },
  { name: 'M11: leak face-down tableau cards in getVisibleState', file: 'core', find: 'if (s.tableau[i] >= 0 && !s.faceUp[i]) {\n        s.tableau[i] = -2;\n      }', rep: 'if (false) { s.tableau[i] = -2; }' },
  { name: 'M12: break deadlock check when stock empty', file: 'core', find: 'return getPlayableIndices(st).length === 0;', rep: 'return false;' }
];

const work = mkdtempSync(join(tmpdir(), 'tripeaks-mut-'));
let killed = 0;

try {
  const harness = `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    const Core = createRequire(import.meta.url)('./tripeaks-core.js');

    // M01: K <-> A wrap must succeed when wrap=true
    assert.equal(Core.isAdjacentFace(12, 0, true), true);
    assert.equal(Core.isAdjacentFace(0, 12, true), true);

    // M02: same rank must be rejected
    assert.equal(Core.isAdjacentFace(5, 5, true), false);

    // M03: covered card (index 10 covered by 19 & 20) rejected even if adjacent rank
    const g = Core.createGame({ puzzleId: 'pz1-branch-trap' });
    assert.equal(Core.isLegalMove(g, { type: 'play', idx: 10 }), false);
    const gCov = Core.cloneState(g); gCov.tableau[10] = Core.makeCard(1, 5); // 6 adjacent to C5
    assert.equal(Core.isLegalMove(gCov, { type: 'play', idx: 10 }), false);

    // M04: removing only ONE child does not expose parent
    const oneChild = Core.applyMove(g, { type: 'play', idx: 21 });
    assert.equal(Core.isExposedIndex(oneChild.tableau, 11), false);

    // M05: draw resets streak to 0
    const pz6 = Core.createGame({ puzzleId: 'pz6-stock-timing' });
    let s = Core.applyMove(pz6, { type: 'play', idx: 21 });
    assert.equal(s.streak, 1);
    s = Core.applyMove(s, { type: 'draw' });
    assert.equal(s.streak, 0);

    // M06 & M07: clearing a full peak grants +15 (final peak +30) & remaining stock * 5
    const winP = Core.createGame({ puzzleId: 'pz3-eight-chain' });
    let w = winP;
    const seq = [18, 19, 20, 9, 10, 3, 4, 0];
    for (const idx of seq) w = Core.applyMove(w, { type: 'play', idx });
    assert.equal(w.won, true);
    // sum(1..8)=36 + 15 (peak 0) + 15 (final) + 0 stock -> 66
    // Also check peak bonus explicitly on non-final peak (pz10 clears peak 0 first!)
    const p10 = Core.createGame({ puzzleId: 'pz10-grand-crown' });
    let t = p10;
    for (const idx of [10, 3, 4, 0]) t = Core.applyMove(t, { type: 'play', idx });
    assert.equal(t.score, 1 + 2 + 3 + 4 + 15);
    // Check stock bonus
    const sb = Core.cloneState(winP); sb.stock = [Core.makeCard(0, 0), Core.makeCard(0, 1)];
    let ws = sb;
    for (const idx of seq) ws = Core.applyMove(ws, { type: 'play', idx });
    assert.equal(ws.score, 36 + 15 + 15 + 10);

    // M08 & M09: wild disabled rejected; wild consumed decrements wildsLeft
    assert.equal(Core.isLegalMove(g, { type: 'wild', idx: 18 }), false);
    const pz7 = Core.createGame({ puzzleId: 'pz7-wild-rescue' });
    assert.equal(pz7.wildsLeft, 1);
    const afterW = Core.applyMove(pz7, { type: 'wild', idx: 18 });
    assert.equal(afterW.wildsLeft, 0);

    // M10: record checksum rejects tamper
    const rec = Core.exportRecord(pz6, [{ type: 'draw' }], { elapsedSec: 3, score: 0, maxStreak: 0 });
    assert.throws(() => Core.importRecord(rec.replace('elapsed=3', 'elapsed=9')));

    // M11: getVisibleState strictly hides face-down tableau & stock as -2
    const vis = Core.getVisibleState(Core.createGame({ seed: 1001, rules: { wrap: true, dealMode: 'winning', open: false, wild: false } }));
    assert.equal(vis.tableau[0], -2);
    assert.ok(vis.tableau[18] >= 0);
    assert.equal(vis.stock[0], -2);

    // M12: deadlock detected accurately
    const dead = Core.applyMove(g, { type: 'play', idx: 19 });
    let d2 = Core.applyMove(dead, { type: 'play', idx: 18 });
    d2 = Core.applyMove(d2, { type: 'play', idx: 9 });
    assert.equal(Core.isDeadlock(d2), true);
  `;
  writeFileSync(join(work, 'kill.mjs'), harness);

  // Baseline sanity pass
  writeFileSync(join(work, 'tripeaks-core.js'), coreOrig);
  writeFileSync(join(work, 'tripeaks-ai.js'), aiOrig);
  execFileSync(process.execPath, [join(work, 'kill.mjs')], { stdio: 'pipe' });

  for (const m of MUTANTS) {
    const src = (m.file === 'core' ? coreOrig : aiOrig).replaceAll('\r\n', '\n');
    assert.ok(src.includes(m.find), `Snippet missing for ${m.name}`);
    const mutated = src.replace(m.find, m.rep);
    writeFileSync(join(work, 'tripeaks-core.js'), m.file === 'core' ? mutated : coreOrig);
    writeFileSync(join(work, 'tripeaks-ai.js'), m.file === 'ai' ? mutated : aiOrig);
    let died = false;
    try {
      execFileSync(process.execPath, [join(work, 'kill.mjs')], { stdio: 'pipe' });
    } catch {
      died = true;
    }
    assert.equal(died, true, `SURVIVOR: ${m.name}`);
    killed++;
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(`PASS mutation: ${killed}/${MUTANTS.length} KILLED (100%)`);
