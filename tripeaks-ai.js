/*
 * TriPeaks Solitaire fair Lv.1–Lv.6 hint engine, Longest Chain DFS & exact memoized solver.
 * Strictly obeys fair visibility: never peeks at face-down tableau cards (-2) or unseen stock (-2).
 * MIT License (c) 2026 TaiOne.
 */
(function (root) {
  'use strict';

  const Core = typeof module !== 'undefined' && module.exports
    ? require('./tripeaks-core.js')
    : root.TriPeaksCore;

  // Compact state key for memoized exact solving
  function stateKey(st) {
    let bits = 0;
    for (let i = 0; i < 28; i++) {
      if (st.tableau[i] !== -1) bits |= (1 << i);
    }
    const top = Core.wasteTop(st);
    const face = top >= 0 ? Core.faceOf(top) : -1;
    return `${bits}|${st.stock.length}|${face}|${st.wildsLeft}`;
  }

  // Exact DFS solver on a fully known state (used for puzzle proof, winning-deal mining & optional full-deck check).
  function solveExact(startState, opts) {
    const o = opts || {};
    const maxNodes = o.maxNodes || 30000;
    const maxMs = o.maxMs || 1500;
    const startMs = Date.now();

    if (startState.won) return { status: 'winnable', moves: [], nodes: 0 };
    if (Core.isDeadlock(startState)) return { status: 'unwinnable', moves: [], nodes: 1 };

    const visited = new Set();
    let nodes = 0;
    let aborted = false;

    function newlyUnlockedCount(tableau, idx) {
      let cnt = 0;
      for (let i = 0; i < 18; i++) {
        if (tableau[i] !== -1 && !Core.isExposedIndex(tableau, i)) {
          const [lc, rc] = Core.CHILDREN[i];
          if ((lc === idx && tableau[rc] === -1) || (rc === idx && tableau[lc] === -1)) cnt++;
        }
      }
      return cnt;
    }

    function moveScore(st, mv) {
      if (mv.type === 'play') {
        const rowBonus = (3 - Core.ROW_OF[mv.idx]) * 18;
        const unlockBonus = newlyUnlockedCount(st.tableau, mv.idx) * 28;
        const peakBonus = mv.idx < 3 ? 60 : 0;
        return 100 + rowBonus + unlockBonus + peakBonus;
      }
      if (mv.type === 'draw') return 20;
      if (mv.type === 'wild') return 5 + newlyUnlockedCount(st.tableau, mv.idx) * 10;
      return 0;
    }

    function dfs(st) {
      if (st.won) return [];
      nodes++;
      if (nodes > maxNodes || (nodes % 256 === 0 && Date.now() - startMs > maxMs)) {
        aborted = true;
        return null;
      }
      const key = stateKey(st);
      if (visited.has(key)) return null;
      visited.add(key);

      const moves = Core.getLegalMoves(st);
      if (!moves.length) return null;

      // Prefer normal plays (unlocking more cards) before draws, and draws before spending Wild Card
      moves.sort((a, b) => moveScore(st, b) - moveScore(st, a));

      for (const mv of moves) {
        const nxt = Core.applyMove(st, mv);
        if (!nxt) continue;
        const sub = dfs(nxt);
        if (sub !== null) return [mv, ...sub];
        if (aborted) return null;
      }
      return null;
    }

    const sol = dfs(startState);
    if (sol !== null) return { status: 'winnable', moves: sol, nodes };
    if (aborted) return { status: 'unknown', moves: [], nodes };
    return { status: 'unwinnable', moves: [], nodes };
  }

  // Count newly exposed (previously blocked) parents when removing tableau card `idx`
  function countNewlyExposed(tableau, idx) {
    let cnt = 0;
    for (let i = 0; i < 18; i++) {
      if (tableau[i] !== -1 && !Core.isExposedIndex(tableau, i)) {
        const [lc, rc] = Core.CHILDREN[i];
        if ((lc === idx && tableau[rc] === -1) || (rc === idx && tableau[lc] === -1)) cnt++;
      }
    }
    return cnt;
  }

  // Fair Bayesian remaining-card counts per face (0..12) from a strictly visible state.
  // Never peeks at hidden (-2) tableau or stock cards: starts from 4 copies each and subtracts known visible cards.
  function unseenFaceCounts(vis) {
    const rem = new Uint8Array(13);
    for (let f = 0; f < 13; f++) rem[f] = 4;
    for (let i = 0; i < 28; i++) {
      if (vis.tableau[i] >= 0) rem[Core.faceOf(vis.tableau[i])]--;
    }
    for (const c of vis.waste) if (c >= 0) rem[Core.faceOf(c)]--;
    for (const c of vis.removed) if (c >= 0) rem[Core.faceOf(c)]--;
    for (const c of vis.stock) if (c >= 0) rem[Core.faceOf(c)]--;
    for (let f = 0; f < 13; f++) if (rem[f] < 0) rem[f] = 0;
    return rem;
  }

  // Count how many exposed/face-up tableau cards share rank or are adjacent to `face`
  function fairBridgeSupport(vis, face, remCounts) {
    const wrap = vis.rules.wrap;
    const prev = wrap ? (face + 12) % 13 : face - 1;
    const next = wrap ? (face + 1) % 13 : face + 1;
    let supp = 0;
    if (prev >= 0 && prev <= 12) supp += remCounts[prev] * 2;
    if (next >= 0 && next <= 12) supp += remCounts[next] * 2;
    // Also count visible face-up cards on tableau adjacent to `face` (potential continuation targets later)
    for (let i = 0; i < 28; i++) {
      const c = vis.tableau[i];
      if (c >= 0 && Core.isAdjacentFace(Core.faceOf(c), face, wrap)) {
        supp += Core.isExposedIndex(vis.tableau, i) ? 4 : 3;
      }
    }
    return supp;
  }

  // Fair visibility Longest Visible Chain DFS:
  // Explores ONLY normal ±1 plays from face-up known cards (never touches hidden -2 cards or stock!).
  // Returns { len, unlocks, peaks, branchBonus, score, path }.
  function longestVisibleChain(visState, firstMove, maxDepth, nodeBudget, level) {
    const nxt0 = Core.applyMove(visState, firstMove);
    if (!nxt0) return { len: 0, unlocks: 0, peaks: 0, branchBonus: 0, score: -9999, path: [] };
    if (nxt0.won) return { len: 1, unlocks: 0, peaks: 1, branchBonus: 99, score: 1000000, path: [firstMove] };

    const initUnlocks = firstMove.type === 'play' || firstMove.type === 'wild'
      ? (nxt0.lastMove?.unlocked?.length || 0)
      : 0;
    const initPeaks = firstMove.idx < 3 ? 1 : 0;
    const lv = level || 4;

    let nodes = 0;
    let best = {
      len: 1,
      unlocks: initUnlocks,
      peaks: initPeaks,
      branchBonus: 0,
      score: evalChainLeaf(nxt0, 1, initUnlocks, initPeaks, visState.rules.wrap),
      path: [firstMove]
    };

    function evalChainLeaf(st, len, unlocks, peaks, wrap) {
      const rem = Core.tableauCount(st);
      const nextPlayable = Core.getPlayableIndices(st).length;
      const top = Core.wasteTop(st);
      const face = top >= 0 ? Core.faceOf(top) : 6;
      const edgePenalty = (!wrap && (face === 0 || face === 12)) ? 18 : 0;

      // Upper-pyramid clearing progress (row 0..2 cards clear faster = higher win rate!)
      let progressBonus = 0;
      let singleBlockerBonus = 0;
      for (let i = 0; i < 18; i++) {
        if (st.tableau[i] === -1) {
          progressBonus += (3 - Core.ROW_OF[i]) * (lv >= 5 ? 34 : 10);
        } else if (lv >= 5 && !Core.isExposedIndex(st.tableau, i)) {
          const [lc, rc] = Core.CHILDREN[i];
          if ((st.tableau[lc] === -1) !== (st.tableau[rc] === -1)) {
            singleBlockerBonus += 14 + (3 - Core.ROW_OF[i]) * 8;
          }
        }
      }

      let bayesianBonus = 0;
      if (lv >= 6) {
        // Count how many hidden or buried cards remain vs unseen deck bridge probability for ending rank
        const remCounts = unseenFaceCounts(st);
        const supp = fairBridgeSupport(st, face, remCounts);
        bayesianBonus = supp * 9;
        // Penalty for leaving a buried known card whose adjacent faces are completely exhausted in the unseen pool!
        for (let i = 0; i < 28; i++) {
          const c = st.tableau[i];
          if (c >= 0 && !Core.isExposedIndex(st.tableau, i)) {
            const cf = Core.faceOf(c);
            const pf = wrap ? (cf + 12) % 13 : cf - 1;
            const nf = wrap ? (cf + 1) % 13 : cf + 1;
            const adjLeft = (pf >= 0 ? remCounts[pf] : 0) + (nf <= 12 ? remCounts[nf] : 0);
            if (adjLeft === 0) bayesianBonus -= 12;
          }
        }
      }

      // Balance chain length vs structural unlocking so AI never sacrifices peak accessibility for 1 dead-end card
      const lenWeight = lv >= 5 ? 92 : 120;
      const unlockWeight = lv >= 5 ? 110 : 65;
      const peakWeight = lv >= 5 ? 210 : 140;
      return len * lenWeight + unlocks * unlockWeight + peaks * peakWeight +
        progressBonus + singleBlockerBonus + bayesianBonus + (28 - rem) * 24 +
        nextPlayable * 20 - edgePenalty;
    }

    function dfs(st, depth, len, unlocks, peaks, path) {
      if (st.won) {
        best = { len, unlocks, peaks, branchBonus: 99, score: 1000000 - depth, path: path.slice() };
        return;
      }
      nodes++;
      if (nodes > nodeBudget || depth >= maxDepth) {
        const sc = evalChainLeaf(st, len, unlocks, peaks, st.rules.wrap);
        if (sc > best.score) best = { len, unlocks, peaks, branchBonus: Core.getPlayableIndices(st).length, score: sc, path: path.slice() };
        return;
      }

      const playable = Core.getPlayableIndices(st);
      if (!playable.length) {
        const sc = evalChainLeaf(st, len, unlocks, peaks, st.rules.wrap);
        if (sc > best.score) best = { len, unlocks, peaks, branchBonus: 0, score: sc, path: path.slice() };
        return;
      }

      // Order children by immediate unlock potential & row height
      playable.sort((a, b) => {
        const ua = countNewlyExposed(st.tableau, a);
        const ub = countNewlyExposed(st.tableau, b);
        if (ub !== ua) return ub - ua;
        return Core.ROW_OF[a] - Core.ROW_OF[b];
      });

      for (const idx of playable) {
        const mv = { type: 'play', idx };
        const child = Core.applyMove(st, mv);
        if (!child) continue;
        const uGain = (child.lastMove?.unlocked?.length || 0);
        const pGain = idx < 3 ? 1 : 0;
        // Branch count bonus when multiple options remain at same node
        path.push(mv);
        dfs(child, depth + 1, len + 1, unlocks + uGain, peaks + pGain, path);
        path.pop();
        if (best.score >= 900000) return;
      }
    }

    if (firstMove.type === 'play' || firstMove.type === 'wild') {
      dfs(nxt0, 1, 1, initUnlocks, initPeaks, [firstMove]);
    }
    return best;
  }

  function rankMovesFair(state, level, opts) {
    const lv = Math.max(1, Math.min(6, Math.round(Number(level) || 6)));
    const vis = Core.getVisibleState(state);
    const allMoves = Core.getLegalMoves(vis);
    if (!allMoves.length) return { ranked: [], solverStatus: null, vis };

    const normalPlays = allMoves.filter(m => m.type === 'play');
    const wildMoves = allMoves.filter(m => m.type === 'wild');
    const drawMove = allMoves.find(m => m.type === 'draw') || null;

    // Exact winning line check for L6 when ALL cards on board & stock are genuinely known (e.g. open endgame with 0 stock)
    let solverStatus = null;
    const anyHidden = vis.tableau.some(c => c === -2) || vis.stock.some(c => c === -2);
    if (lv >= 6 && !anyHidden) {
      const sol = solveExact(vis, { maxNodes: opts?.solverNodes || 18000, maxMs: 360 });
      solverStatus = sol.status;
      if (sol.status === 'winnable' && sol.moves.length > 0) {
        const bestTok = Core.moveToToken(sol.moves[0]);
        const scored = allMoves.map(mv => ({
          move: mv,
          score: Core.moveToToken(mv) === bestTok ? 1000000 : (mv.type === 'play' ? 100 : (mv.type === 'draw' ? 10 : 5)),
          reason: Core.moveToToken(mv) === bestTok ? 'reason_solver_win' : (mv.type === 'draw' ? 'reason_draw' : 'reason_chain'),
          chainLen: mv.type === 'play' ? 1 : 0
        }));
        scored.sort((a, b) => b.score - a.score);
        return { ranked: scored, solverStatus, vis };
      }
    }

    const seed = opts?.seed != null ? Number(opts.seed) : (state.moves * 37 + state.seed);
    const rng = Core.mulberry32(seed + lv * 131);

    // Level 1: Beginner — sometimes misses an available play and draws too early, random pick among plays
    if (lv === 1) {
      const nonWild = allMoves.filter(m => m.type !== 'wild');
      const pool = nonWild.length ? nonWild : allMoves;
      const scored = pool.map(mv => {
        const base = mv.type === 'play' ? 58 : (mv.type === 'wild' ? 50 : 42);
        const reason = mv.type === 'wild' ? 'reason_wild' : (mv.type === 'draw' ? 'reason_draw' : 'reason_play');
        return { move: mv, score: base + (rng() - 0.5) * 60, reason, chainLen: mv.type === 'draw' ? 0 : 1 };
      });
      scored.sort((a, b) => b.score - a.score);
      return { ranked: scored, solverStatus, vis };
    }

    // Level 2: Novice — never draws when a play exists, picks arbitrarily among playable cards
    if (lv === 2) {
      const nonWild = allMoves.filter(m => m.type !== 'wild');
      const pool = nonWild.length ? nonWild : allMoves;
      const scored = pool.map(mv => {
        const base = mv.type === 'play' ? 100 : (mv.type === 'wild' ? 50 : 10);
        const reason = mv.type === 'wild' ? 'reason_wild' : (mv.type === 'draw' ? 'reason_draw' : 'reason_play');
        return { move: mv, score: base + (rng() - 0.5) * 35, reason, chainLen: mv.type === 'draw' ? 0 : 1 };
      });
      scored.sort((a, b) => b.score - a.score);
      return { ranked: scored, solverStatus, vis };
    }

    // Level 3: Intermediate — 1-ply greedy: maximize unlocked cards + peak clears + upper row bias
    if (lv === 3) {
      const scored = [];
      for (const mv of normalPlays) {
        const unlocks = countNewlyExposed(vis.tableau, mv.idx);
        const rowBonus = (3 - Core.ROW_OF[mv.idx]) * 18;
        const peakBonus = mv.idx < 3 ? 65 : 0;
        // Slight penalty for sitting alone on A/K in non-wrap mode
        const face = Core.faceOf(vis.tableau[mv.idx]);
        const edgePen = (!vis.rules.wrap && (face === 0 || face === 12)) ? 10 : 0;
        scored.push({
          move: mv,
          score: 120 + unlocks * 55 + rowBonus + peakBonus - edgePen + (rng() - 0.5) * 8,
          reason: mv.idx < 3 ? 'reason_peak' : (unlocks > 0 ? 'reason_unlock' : 'reason_play'),
          chainLen: 1
        });
      }
      if (drawMove) {
        scored.push({ move: drawMove, score: normalPlays.length ? 15 : 80, reason: 'reason_draw', chainLen: 0 });
      }
      if (!normalPlays.length && !drawMove && wildMoves.length) {
        for (const wm of wildMoves) {
          const unlocks = countNewlyExposed(vis.tableau, wm.idx);
          scored.push({ move: wm, score: 50 + unlocks * 30, reason: 'reason_wild', chainLen: 1 });
        }
      }
      scored.sort((a, b) => b.score - a.score);
      return { ranked: scored, solverStatus, vis };
    }

    // Levels 4, 5, 6:
    //   Lv.4: Longest Visible Chain DFS (depth 7)
    //   Lv.5: Deep Chain DFS + Fair CRN Rollout (16 worlds, zero peeking!)
    //   Lv.6: Full Chain DFS + Fair CRN Rollout (48 worlds, zero peeking!) + exact solve when all cards known
    const maxDepth = lv === 4 ? 7 : (lv === 5 ? 12 : 18);
    const nodeBudget = lv === 4 ? 220 : (lv === 5 ? 600 : 1200);
    const scored = [];

    // Pre-sample shared CRN worlds ONCE outside candidate loop (only for Lv.5/Lv.6, strictly from unseen card pool!)
    let crnWorlds = null;
    if (lv >= 5 && anyHidden) {
      const seen = new Uint8Array(52);
      const hiddenTabIdx = [];
      for (let i = 0; i < 28; i++) {
        const c = vis.tableau[i];
        if (c >= 0) seen[c] = 1;
        else if (c === -2) hiddenTabIdx.push(i);
      }
      for (const c of vis.waste) if (c >= 0) seen[c] = 1;
      for (const c of vis.removed) if (c >= 0) seen[c] = 1;
      const stockLen = vis.stock.length;
      const unseenPool = [];
      for (let id = 0; id < 52; id++) if (!seen[id]) unseenPool.push(id);

      const nWorlds = lv >= 6 ? 48 : 16;
      const wRng = Core.mulberry32((state.seed * 7919 + state.moves * 101 + lv * 17) >>> 0);
      crnWorlds = [];
      for (let w = 0; w < nWorlds; w++) {
        const pool = unseenPool.slice();
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(wRng() * (i + 1));
          const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        }
        const simTab = vis.tableau.slice();
        let ptr = 0;
        for (const idx of hiddenTabIdx) simTab[idx] = pool[ptr++];
        const simStock = pool.slice(ptr, ptr + stockLen);
        crnWorlds.push({ tableau: simTab, stock: simStock });
      }
    }

    function fastRolloutEV(candidateMove) {
      if (!crnWorlds || !crnWorlds.length) return { ev: 0, winRate: null };
      const wrap = vis.rules.wrap;
      let totalVal = 0;
      let wins = 0;
      for (let w = 0; w < crnWorlds.length; w++) {
        const world = crnWorlds[w];
        const tab = world.tableau.slice();
        const stock = world.stock.slice();
        let wasteTopCard = Core.wasteTop(vis);
        let streak = vis.streak;
        let maxStreak = vis.maxStreak;
        let score = vis.score;
        let peaksMask = vis.peaksClearedMask;
        let wildsLeft = vis.wildsLeft;

        // Apply candidateMove
        if (candidateMove.type === 'draw') {
          if (stock.length > 0) wasteTopCard = stock.pop();
          streak = 0;
        } else {
          const c = tab[candidateMove.idx];
          tab[candidateMove.idx] = -1;
          wasteTopCard = c;
          if (candidateMove.type === 'wild') wildsLeft--;
          streak++;
          if (streak > maxStreak) maxStreak = streak;
          score += streak;
          if (candidateMove.idx < 3 && !(peaksMask & (1 << candidateMove.idx))) {
            peaksMask |= (1 << candidateMove.idx);
            score += 15;
          }
        }

        // Fast greedy rollout to completion using exact rule topology (zero object allocations)
        let rem = 0;
        for (let i = 0; i < 28; i++) if (tab[i] !== -1) rem++;
        let safety = 60;
        while (rem > 0 && safety-- > 0) {
          let bestIdx = -1;
          let bestRank = -1;
          const wtFace = wasteTopCard % 13;
          for (let i = 0; i < 28; i++) {
            const c = tab[i];
            if (c < 0) continue;
            if (i < 18) {
              const ch = Core.CHILDREN[i];
              if (tab[ch[0]] !== -1 || tab[ch[1]] !== -1) continue;
            }
            const f = c % 13;
            const d = Math.abs(f - wtFace);
            if (d === 1 || (wrap && d === 12)) {
              // Fast heuristic: prefer peak clear > unlocks > upper row
              let rk = (3 - Core.ROW_OF[i]) * 10 + (i < 3 ? 40 : 0);
              for (let p = 0; p < 18; p++) {
                if (tab[p] >= 0) {
                  const ch = Core.CHILDREN[p];
                  if ((ch[0] === i && tab[ch[1]] === -1) || (ch[1] === i && tab[ch[0]] === -1)) rk += 25;
                }
              }
              if (rk > bestRank) { bestRank = rk; bestIdx = i; }
            }
          }
          if (bestIdx !== -1) {
            wasteTopCard = tab[bestIdx];
            tab[bestIdx] = -1;
            rem--;
            streak++;
            if (streak > maxStreak) maxStreak = streak;
            score += streak;
            if (bestIdx < 3 && !(peaksMask & (1 << bestIdx))) {
              peaksMask |= (1 << bestIdx);
              score += 15;
            }
          } else if (stock.length > 0) {
            wasteTopCard = stock.pop();
            streak = 0;
          } else if (wildsLeft > 0) {
            let wIdx = -1;
            for (let i = 0; i < 28; i++) {
              if (tab[i] >= 0) {
                if (i >= 18 || (tab[Core.CHILDREN[i][0]] === -1 && tab[Core.CHILDREN[i][1]] === -1)) { wIdx = i; break; }
              }
            }
            if (wIdx === -1) break;
            wasteTopCard = tab[wIdx];
            tab[wIdx] = -1;
            wildsLeft--;
            rem--;
            streak++;
            if (streak > maxStreak) maxStreak = streak;
            score += streak;
          } else {
            break;
          }
        }
        const won = rem === 0;
        if (won) {
          wins++;
          score += 15 + stock.length * 5;
        }
        totalVal += (won ? 1000 : 0) + (28 - rem) * 18 + score * 2.2 + maxStreak * 6;
      }
      return { ev: totalVal / crnWorlds.length, winRate: wins / crnWorlds.length };
    }

    for (const mv of normalPlays) {
      const res = longestVisibleChain(vis, mv, maxDepth, nodeBudget, lv);
      let sc = res.score;
      let simWinRate = null;
      if (lv >= 5 && crnWorlds) {
        const ro = fastRolloutEV(mv);
        simWinRate = ro.winRate;
        sc = ro.ev * 10 + res.len * 18 + (res.unlocks * 12) + (mv.idx < 3 ? 40 : 0);
        if (res.score >= 900000) sc += 900000;
      }
      let reason = 'reason_play';
      if (res.score >= 900000) reason = 'reason_win';
      else if (mv.idx < 3) reason = 'reason_peak';
      else if (res.len >= 3) reason = 'reason_chain';
      else if (res.unlocks > 0) reason = 'reason_unlock';
      scored.push({ move: mv, score: sc, reason, chainLen: res.len, simWinRate });
    }

    if (drawMove) {
      let dScore = normalPlays.length ? 10 : 90;
      let simWinRate = null;
      if (lv >= 5 && crnWorlds) {
        const ro = fastRolloutEV(drawMove);
        simWinRate = ro.winRate;
        if (normalPlays.length > 0) {
          // Fair CRN also evaluates whether drawing deliberately preserves bridges (prefers playing unless strongly advantageous)
          dScore = ro.ev * 10 - (lv >= 6 ? 220 : 280);
        }
      }
      scored.push({ move: drawMove, score: dScore, reason: 'reason_draw', chainLen: 0, simWinRate });
    }

    // Evaluate Wild Card rescues strictly when wildsLeft > 0 (prefer saving it until no normal plays,
    // or when it unlocks a 4+ card visible winning chain in Lv.6)
    if (wildMoves.length && (!normalPlays.length || lv >= 6)) {
      let bestWild = null;
      for (const wm of wildMoves) {
        const res = longestVisibleChain(vis, wm, Math.min(maxDepth, 10), Math.min(nodeBudget, 350), lv);
        // Only recommend wild before stock runs out if it immediately wins the whole board!
        const usableNow = !normalPlays.length && !drawMove;
        const winNow = res.score >= 900000;
        if (usableNow || winNow) {
          const wScore = winNow ? 950000 : (usableNow ? 100 + res.score : -100);
          if (!bestWild || wScore > bestWild.score) {
            const simWinRate = (lv >= 5 && crnWorlds) ? fastRolloutEV(wm).winRate : (winNow ? 1 : null);
            bestWild = { move: wm, score: wScore, reason: winNow ? 'reason_win' : 'reason_wild', chainLen: res.len, simWinRate };
          }
        }
      }
      if (bestWild) scored.push(bestWild);
    }

    scored.sort((a, b) => b.score - a.score);
    const crnWinRate = (scored.length && typeof scored[0].simWinRate === 'number') ? scored[0].simWinRate : null;
    return { ranked: scored, solverStatus, vis, crnWinRate };
  }

  function chooseMove(state, level, opts) {
    const { ranked } = rankMovesFair(state, level, opts);
    return ranked.length ? ranked[0].move : null;
  }

  function analyzePosition(state, opts) {
    const o = opts || {};
    const lv = Math.max(1, Math.min(6, Math.round(Number(o.level) || 6)));
    const allowSolver = Boolean(o.allowSolver);
    const rem = Core.tableauCount(state);
    const playableCount = Core.getPlayableIndices(state).length;

    if (state.won) {
      return {
        won: true, deadlock: false, winnableProb: 100, tableauRemaining: 0,
        playableCount: 0, longestChain: 0, recommendations: [], solverStatus: 'winnable', fair: !allowSolver
      };
    }

    const vis = Core.getVisibleState(state);
    const anyHidden = vis.tableau.some(c => c === -2) || vis.stock.some(c => c === -2);
    let solverStatus = null;
    let solverMoves = null;
    if (allowSolver) {
      const sol = solveExact(state, { maxNodes: o.maxNodes || 16000, maxMs: 550 });
      solverStatus = sol.status;
      if (sol.status === 'winnable' && sol.moves.length) solverMoves = sol.moves;
    } else if (!anyHidden) {
      // All cards are genuinely visible (zero hidden info): exact solve is 100% fair and eliminates false probabilities!
      const sol = solveExact(vis, { maxNodes: 8000, maxMs: 220 });
      solverStatus = sol.status;
      if (sol.status === 'winnable' && sol.moves.length) solverMoves = sol.moves;
    }

    const { ranked, solverStatus: fairSol, crnWinRate } = rankMovesFair(state, lv, { solverNodes: 8000 });
    if (!solverStatus && fairSol) solverStatus = fairSol;

    let recommendations;
    if (solverMoves && solverMoves.length) {
      const bestTok = Core.moveToToken(solverMoves[0]);
      recommendations = [
        { move: solverMoves[0], reason: 'reason_solver_win', score: 1000000, chainLen: Math.min(rem, solverMoves.filter(m => m.type !== 'draw').length) },
        ...ranked.filter(r => Core.moveToToken(r.move) !== bestTok).slice(0, 2)
      ];
    } else {
      recommendations = ranked.slice(0, 3);
    }

    const longestChain = recommendations.length ? Math.max(...recommendations.map(r => r.chainLen || 0)) : 0;

    let winnableProb;
    if (solverStatus === 'winnable') winnableProb = 100;
    else if (solverStatus === 'unwinnable' || Core.isDeadlock(state)) winnableProb = 0;
    else if (typeof crnWinRate === 'number') {
      // Use real Fair CRN Rollout win rate instead of a misleading linear formula
      winnableProb = Math.max(0, Math.min(100, Math.round(crnWinRate * 100)));
    } else {
      const stockRatio = state.stock.length / 23;
      const playFactor = Math.min(playableCount, 4) * 7 + Math.min(longestChain, 5) * 5;
      const raw = 12 + stockRatio * 42 + playFactor + (state.rules.wild && state.wildsLeft > 0 ? 12 : 0) + (state.rules.wrap ? 5 : -8);
      winnableProb = Math.max(2, Math.min(92, Math.round(raw)));
    }

    return {
      won: false,
      deadlock: Core.isDeadlock(state) || solverStatus === 'unwinnable',
      winnableProb,
      tableauRemaining: rem,
      playableCount,
      longestChain,
      recommendations,
      solverStatus,
      fair: !allowSolver
    };
  }

  function playAutoGame(startState, level, opts) {
    const o = opts || {};
    const maxSteps = o.maxSteps || 100;
    let st = Core.cloneState(startState);
    let illegal = 0;
    const times = [];

    for (let step = 0; step < maxSteps; step++) {
      if (st.won) break;
      const t0 = performance.now();
      const mv = chooseMove(st, level, { seed: (o.seed || 11) + step * 17 });
      times.push(performance.now() - t0);
      if (!mv) break;
      const nxt = Core.applyMove(st, mv);
      if (!nxt) { illegal++; break; }
      st = nxt;
    }

    return {
      won: st.won,
      cleared: 28 - Core.tableauCount(st),
      remaining: Core.tableauCount(st),
      moves: st.moves,
      score: st.score,
      maxStreak: st.maxStreak,
      illegal,
      times
    };
  }

  const api = {
    solveExact,
    longestVisibleChain,
    rankMovesFair,
    chooseMove,
    analyzePosition,
    playAutoGame
  };

  root.TriPeaksAI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
