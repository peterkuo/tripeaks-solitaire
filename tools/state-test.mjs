// 1,000-game headless state machine, invariant, idempotency, ordering, reconnect & memory stress test.
// Imports shared invariants directly from webapp-kit without modifying production code.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Invariants, runStressTest } from '../../webapp-kit/tools/shared-invariants.mjs';

const require = createRequire(import.meta.url);
const Core = require('../tripeaks-core.js');
const AI = require('../tripeaks-ai.js');

const PUZZLE_IDS = Core.getPuzzleList().map(p => p.id);
const RULE_VARIANTS = [
  { wrap: true, dealMode: 'winning', open: false, wild: false },
  { wrap: false, dealMode: 'winning', open: false, wild: false },
  { wrap: true, dealMode: 'random', open: false, wild: true },
  { wrap: false, dealMode: 'random', open: true, wild: true },
  { wrap: true, dealMode: 'random', open: true, wild: false },
  { wrap: false, dealMode: 'random', open: false, wild: true }
];

const MAX_SEEN_REQ_IDS = 64;
const ALLOWED_PHASES = ['playing', 'won', 'deadlock'];

function phaseOf(core) {
  if (core.won) return 'won';
  if (Core.isDeadlock(core)) return 'deadlock';
  return 'playing';
}

function makeEnvelope(core, prev = null) {
  const phase = phaseOf(core);
  return {
    phase,
    isRoundActive: phase === 'playing',
    seq: prev ? prev.seq + 1 : 1,
    controllerEpoch: prev ? prev.controllerEpoch : 1,
    seenReqIds: prev ? prev.seenReqIds.slice(-MAX_SEEN_REQ_IDS) : [],
    moveHistory: prev ? prev.moveHistory.slice() : [],
    initCore: prev ? prev.initCore : Core.cloneState(core),
    core
  };
}

function rememberReqId(list, reqId) {
  const next = list.slice();
  next.push(reqId);
  if (next.length > MAX_SEEN_REQ_IDS) next.shift();
  return next;
}

const adapter = {
  createGame(seed) {
    const slot = seed % 20;
    let core;
    if (slot < 3) {
      core = Core.createGame({ puzzleId: PUZZLE_IDS[seed % PUZZLE_IDS.length] });
    } else if (slot === 3) {
      const day = String(1 + (seed % 28)).padStart(2, '0');
      core = Core.createGame({ dailyKey: `202612${day}`, rules: RULE_VARIANTS[seed % RULE_VARIANTS.length] });
    } else {
      const rules = RULE_VARIANTS[seed % RULE_VARIANTS.length];
      core = Core.createGame({ seed: 1001 + seed, rules });
    }
    return makeEnvelope(core, null);
  },

  isGameOver(state) {
    return state.phase !== 'playing';
  },

  getCurrentActor() {
    return 0;
  },

  getTotalResources(state) {
    const c = state.core;
    let tabCount = 0;
    for (let i = 0; i < 28; i++) if (c.tableau[i] !== -1) tabCount++;
    return tabCount + c.stock.length + c.waste.length + c.removed.length;
  },

  generateRandomAction(state, _actorId, rngSeed) {
    const legal = Core.getLegalMoves(state.core);
    assert.ok(legal.length > 0, `Non-terminal state (${state.phase}) has zero legal moves`);
    // Mix AI-guided moves (Lv.1-4) and uniform random legal moves to reach wins, deadlocks, and wild rescues
    if (rngSeed % 5 === 0) {
      const lv = (rngSeed % 4) + 1;
      const aiMove = AI.chooseMove(state.core, lv, { seed: rngSeed });
      assert.ok(aiMove !== null, `AI Lv.${lv} returned null on non-terminal state`);
      assert.equal(Core.isLegalMove(state.core, aiMove), true, `AI Lv.${lv} returned illegal move`);
      return { move: aiMove, epoch: state.controllerEpoch };
    }
    const rng = Core.mulberry32(rngSeed);
    const chosen = legal[Math.floor(rng() * legal.length)];
    return { move: chosen, epoch: state.controllerEpoch };
  },

  applyAction(state, action) {
    // [#2 Race Condition / 冪等性] Check reqId before terminal/move checks
    if (action.reqId && state.seenReqIds.includes(action.reqId)) {
      return state;
    }
    // [#9 P2P/網路亂序] Discard stale seq packets
    if (typeof action.seq === 'number' && action.seq < state.seq) {
      return state;
    }
    // [#3 真人/AI 切換] Discard stale controllerEpoch actions
    if (typeof action.epoch === 'number' && action.epoch < state.controllerEpoch) {
      return state;
    }
    if (state.phase !== 'playing') {
      return state;
    }

    const nextCore = Core.applyMove(state.core, action.move);
    if (!nextCore) return state;

    const nextEnv = makeEnvelope(nextCore, state);
    if (action.reqId) nextEnv.seenReqIds = rememberReqId(nextEnv.seenReqIds, action.reqId);
    nextEnv.moveHistory.push(action.move);
    return nextEnv;
  },

  simulateReconnectTakeover(state) {
    // Simulate disconnect/reconnect handoff: bump controllerEpoch & roundtrip pure JSON snapshot
    const restored = adapter.deserialize(adapter.serialize(state));
    restored.controllerEpoch = state.controllerEpoch + 1;
    restored.seq = state.seq + 1;
    // Verify stale pre-reconnect epoch action is ignored
    const legal = Core.getLegalMoves(restored.core);
    if (legal.length > 0) {
      const before = adapter.serialize(restored);
      const stale = adapter.applyAction(restored, {
        move: legal[0],
        epoch: state.controllerEpoch,
        reqId: `stale_ep_${restored.seq}`
      });
      assert.equal(adapter.serialize(stale), before, 'Stale controllerEpoch action was not discarded');
    }
    return restored;
  },

  serialize(state) {
    return JSON.stringify(state);
  },

  deserialize(raw) {
    return JSON.parse(raw);
  },

  sanitizeStateForPlayer(state) {
    const rawVis = Core.getVisibleState(state.core);
    // Strict TriPeaks-specific mask check: seed cleared to 0, face-down tableau & all stock cards MUST be -2
    assert.equal(rawVis.seed, 0, '[#8] getVisibleState leaked seed');
    for (let i = 0; i < 28; i++) {
      if (!rawVis.faceUp[i] && rawVis.tableau[i] !== -1) {
        assert.equal(rawVis.tableau[i], -2, `[#8] getVisibleState leaked hidden tableau[${i}]=${rawVis.tableau[i]}`);
      }
    }
    for (let i = 0; i < rawVis.stock.length; i++) {
      assert.equal(rawVis.stock[i], -2, `[#8] getVisibleState leaked stock[${i}]=${rawVis.stock[i]}`);
    }
    // Map TriPeaks hidden sentinel (-2) to -1 strictly for shared-invariants.mjs checkInfoIsolation compatibility
    return {
      phase: state.phase,
      seq: state.seq,
      controllerEpoch: state.controllerEpoch,
      seed: rawVis.seed,
      stockCount: rawVis.stock.length,
      stock: rawVis.stock.map(c => (c === -2 ? -1 : c)),
      tableau: rawVis.tableau,
      faceUp: rawVis.faceUp,
      waste: rawVis.waste,
      rules: rawVis.rules,
      wildsLeft: rawVis.wildsLeft,
      moves: rawVis.moves,
      streak: rawVis.streak,
      maxStreak: rawVis.maxStreak,
      score: rawVis.score,
      won: rawVis.won
    };
  },

  deriveUIState(state) {
    const c = state.core;
    return {
      remaining: Core.tableauCount(c),
      stockCount: c.stock.length,
      playableCount: Core.getPlayableIndices(c).length,
      streak: c.streak,
      maxStreak: c.maxStreak,
      moves: c.moves,
      score: c.score,
      wildsLeft: c.wildsLeft,
      won: c.won,
      stuck: Core.isDeadlock(c)
    };
  },

  checkCustomInvariants(state) {
    const c = state.core;
    assert.equal(Core.verifyConservation(c), true, '52-card conservation broken');
    assert.equal(Number.isInteger(c.score) && c.score >= 0 && !Object.is(c.score, -0), true, 'Invalid score value');
    assert.equal(Number.isInteger(c.streak) && c.streak >= 0, true, 'Invalid streak value');
    assert.equal(c.maxStreak >= c.streak, true, 'maxStreak < streak');
    assert.equal(c.wildsLeft >= 0 && c.wildsLeft <= (c.rules.wild ? 1 : 0), true, 'Invalid wildsLeft');
    assert.equal(c.phase === undefined, true, 'Core state unexpectedly mutated with envelope phase');

    // Verify Undo/Forward + initState record replay symmetry on terminal states (sampled 1/25 games)
    if (state.phase !== 'playing' && c.seed % 25 === 0) {
      const rec = Core.exportRecord(state.initCore, state.moveHistory, {
        elapsedSec: c.moves * 2,
        score: c.score,
        maxStreak: c.maxStreak
      });
      const parsed = Core.importRecord(rec);
      const end = parsed.states[parsed.states.length - 1];
      assert.deepEqual(end.tableau, c.tableau, 'Record replay tableau mismatch');
      assert.deepEqual(end.stock, c.stock, 'Record replay stock mismatch');
      assert.deepEqual(end.waste, c.waste, 'Record replay waste mismatch');
      assert.equal(end.score, c.score, 'Record replay score mismatch');
      assert.equal(end.won, c.won, 'Record replay won mismatch');
    }
  },

  cleanup(state) {
    state.seenReqIds = [];
    state.moveHistory = [];
    state.initCore = null;
  }
};

// Direct boundary assertions for bugs guarded by KNOWN_BUGS.md #8 / #20
{
  const g = Core.createGame({ puzzleId: 'pz10-grand-crown' });
  const exposedZero = Core.createGame({ puzzleId: 'pz10-grand-crown' });
  exposedZero.tableau[3] = -1;
  exposedZero.tableau[4] = -1;
  exposedZero.waste = [Core.makeCard(0, 8)]; // 9 adjacent to S10 at peak 0
  assert.equal(Core.isLegalMove(exposedZero, { type: 'play', idx: 0 }), true);
  for (const bad of [null, false, '', [], '0', NaN, Infinity, -1, 28, 1.5]) {
    assert.equal(Core.isLegalMove(exposedZero, { type: 'play', idx: bad }), false, `isLegalMove penetrated by ${String(bad)}`);
  }
  const gw = Core.createGame({ puzzleId: 'pz7-wild-rescue' });
  gw.tableau[3] = -1;
  gw.tableau[4] = -1;
  for (const bad of [null, false, '', [], '0']) {
    assert.equal(Core.isLegalMove(gw, { type: 'wild', idx: bad }), false, `wild isLegalMove penetrated by ${String(bad)}`);
  }
  for (const badTok of ['p:', 'p: ', 'w:', 'w: ', 'p:1e1', 'p:+0', 'p:0x0', 'p:-0', 'p:28']) {
    assert.equal(Core.tokenToMove(badTok), null, `tokenToMove accepted bad token "${badTok}"`);
  }
  assert.equal(Core.getVisibleState(g).seed, 0, 'getVisibleState must zero seed');

  // Verify L1/L2 still return a legal wild move when only wild moves remain
  const wildOnly = Core.createGame({ puzzleId: 'pz7-wild-rescue' });
  wildOnly.tableau[18] = Core.makeCard(0, 6); // 7 not adj to SA
  wildOnly.tableau[19] = Core.makeCard(0, 6);
  wildOnly.tableau[20] = Core.makeCard(0, 6);
  assert.equal(Core.isDeadlock(wildOnly), false);
  for (let lv = 1; lv <= 6; lv++) {
    const mv = AI.chooseMove(wildOnly, lv, { seed: 42 });
    assert.ok(mv && mv.type === 'wild', `AI Lv.${lv} failed to return wild rescue when only wild remains`);
  }
}

runStressTest(adapter, {
  games: 1000,
  maxActionsPerGame: 120,
  baseSeed: 2026,
  allowedStates: ALLOWED_PHASES,
  maxHeapGrowthMB: 50,
  label: 'tripeaks-solitaire'
});
