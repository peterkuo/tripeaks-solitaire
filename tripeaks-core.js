/*
 * TriPeaks Solitaire pure deterministic rules engine (Zero DOM, Zero external deps).
 * Card ID: 0..51 where suit = Math.floor(id / 13) (0=C,1=D,2=H,3=S), face = id % 13 (0=A..12=K).
 * Tableau sentinel values:
 *   >= 0 : face-up known card
 *   -1   : empty slot (card already cleared)
 *   -2   : face-down hidden card (only inside getVisibleState() for strict fair-AI isolation)
 * MIT License (c) 2026 TaiOne.
 */
(function (root) {
  'use strict';

  const SUIT_CODES = ['C', 'D', 'H', 'S'];
  const SUIT_SYMBOLS = ['♣', '♦', '♥', '♠'];
  const FACE_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  // Exact 28-card TriPeaks geometry (4 rows: 3 + 6 + 9 + 10 = 28) on a 10-column coordinate basis (0..9)
  const ROW_OF = [
    0, 0, 0,
    1, 1, 1, 1, 1, 1,
    2, 2, 2, 2, 2, 2, 2, 2, 2,
    3, 3, 3, 3, 3, 3, 3, 3, 3, 3
  ];

  const COL_OF = [
    1.5, 4.5, 7.5,
    1.0, 2.0, 4.0, 5.0, 7.0, 8.0,
    0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5,
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9
  ];

  // Each upper card (0..17) is covered by exactly two child cards beneath it
  const CHILDREN = [
    [3, 4], [5, 6], [7, 8],
    [9, 10], [10, 11], [12, 13], [13, 14], [15, 16], [16, 17],
    [18, 19], [19, 20], [20, 21], [21, 22], [22, 23], [23, 24], [24, 25], [25, 26], [26, 27]
  ];

  function suitOf(id) { return (id / 13) | 0; }
  function faceOf(id) { return id % 13; }
  function makeCard(suit, face) { return suit * 13 + face; }

  function cardCode(id) {
    if (id < 0 || id > 51) return '??';
    return SUIT_CODES[suitOf(id)] + FACE_LABELS[faceOf(id)];
  }

  function cardLabel(id) {
    if (id < 0 || id > 51) return '?';
    return SUIT_SYMBOLS[suitOf(id)] + FACE_LABELS[faceOf(id)];
  }

  function parseCard(str) {
    if (typeof str !== 'string') return -1;
    const s = str.trim().toUpperCase().replace('♣', 'C').replace('♦', 'D').replace('♥', 'H').replace('♠', 'S');
    if (s.length < 2) return -1;
    const sc = SUIT_CODES.indexOf(s[0]);
    if (sc !== -1) {
      const f = FACE_LABELS.indexOf(s.slice(1));
      if (f !== -1) return makeCard(sc, f);
    }
    const scEnd = SUIT_CODES.indexOf(s[s.length - 1]);
    if (scEnd !== -1) {
      const f = FACE_LABELS.indexOf(s.slice(0, -1));
      if (f !== -1) return makeCard(scEnd, f);
    }
    return -1;
  }

  function isAdjacentFace(faceA, faceB, wrap) {
    if (faceA < 0 || faceA > 12 || faceB < 0 || faceB > 12) return false;
    const diff = Math.abs(faceA - faceB);
    return diff === 1 || (Boolean(wrap) && diff === 12);
  }

  function isAdjacentCard(cardA, cardB, wrap) {
    if (cardA < 0 || cardB < 0) return false;
    return isAdjacentFace(faceOf(cardA), faceOf(cardB), wrap);
  }

  // Deterministic PRNG (Mulberry32)
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  function shuffledDeck(seed) {
    const deck = [];
    for (let i = 0; i < 52; i++) deck.push(i);
    const rng = mulberry32(seed);
    for (let i = 51; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    return deck;
  }

  // Rules & full-chain URL/Record encoding: r=w.w.0.0 (wrap.dealMode.open.wild)
  const DEFAULT_RULES = Object.freeze({
    wrap: true,          // A <-> K wrap-around (default ON)
    dealMode: 'winning', // 'winning' | 'random'
    open: false,         // Open TriPeaks (all 28 face-up pure strategy)
    wild: false          // 1 optional Wild Card rescue per deal (off by default)
  });

  function normalizeRules(input) {
    const r = input || {};
    const wrap = r.wrap === undefined ? true : Boolean(r.wrap === true || r.wrap === 1 || r.wrap === '1' || r.wrap === 'w');
    const dealMode = r.dealMode === 'random' ? 'random' : 'winning';
    const open = Boolean(r.open === true || r.open === 1 || r.open === '1');
    const wild = Boolean(r.wild === true || r.wild === 1 || r.wild === '1');
    return { wrap, dealMode, open, wild };
  }

  function encodeRules(rules) {
    const r = normalizeRules(rules);
    return `${r.wrap ? 'w' : 's'}.${r.dealMode === 'random' ? 'r' : 'w'}.${r.open ? '1' : '0'}.${r.wild ? '1' : '0'}`;
  }

  function decodeRules(str) {
    if (typeof str !== 'string') return { ...DEFAULT_RULES };
    const parts = str.trim().split('.');
    if (parts.length !== 4) return { ...DEFAULT_RULES };
    const [wp, dm, op, wd] = parts;
    if (!['w', 's'].includes(wp) || !['w', 'r'].includes(dm) || !['0', '1'].includes(op) || !['0', '1'].includes(wd)) {
      return { ...DEFAULT_RULES };
    }
    return {
      wrap: wp === 'w',
      dealMode: dm === 'r' ? 'random' : 'winning',
      open: op === '1',
      wild: wd === '1'
    };
  }

  // Verified winning deal seed pools (mined by offline exact solver on real Fisher-Yates shuffles).
  let WINNING_SEEDS_WRAP = [1001,1002,1003,1004,1005,1007,1008,1009,1010,1011,1012,1013,1015,1017,1018,1019,1022,1024,1025,1026,1027,1028,1029,1030,1031,1032,1033,1034,1035,1036,1038,1041,1042,1043,1044,1045,1046,1047,1049,1050,1051,1052,1053,1054,1056,1057,1058,1059,1060,1061,1062,1064,1065,1066,1067,1068,1070,1071,1072,1073,1074,1075,1076,1077,1078,1079,1080,1081,1085,1086,1088,1090,1091,1092,1093,1095,1096,1097,1099,1100];
  let WINNING_SEEDS_STRICT = [1001,1002,1008,1009,1010,1011,1012,1017,1018,1022,1024,1025,1026,1029,1030,1031,1032,1034,1035,1041,1042,1043,1044,1045,1046,1049,1050,1056,1057,1058,1059,1060,1061,1062,1067,1068,1071,1072,1075,1076,1081,1082,1086,1088,1090,1091,1092,1093,1096,1097,1105,1110,1111,1114,1117,1118,1121,1124,1125,1127];
  // Separate solver-verified daily pools so Daily Challenge never collides with regular #1001..#1127 deals.
  const DAILY_WINNING_SEEDS_WRAP = [50001,50002,50003,50004,50005,50006,50007,50008,50009,50010,50012,50013,50014,50015,50016,50017,50018,50020,50021,50022,50023,50024,50025,50026,50028,50029,50030,50032,50033,50035,50036,50037,50038,50040,50041,50042,50044,50045,50046,50048];
  const DAILY_WINNING_SEEDS_STRICT = [60006,60010,60011,60012,60014,60020,60022,60024,60026,60029,60034,60035,60036,60038,60041,60045,60046,60050,60054,60056,60057,60058,60060,60061,60062,60065,60066,60068,60071,60072];

  function resolveDealSeed(requestedSeed, rules) {
    const r = normalizeRules(rules);
    const raw = Math.max(1, Math.min(999999999, Math.floor(Number(requestedSeed) || 1001)));
    if (r.dealMode === 'winning') {
      const pool = r.wrap ? WINNING_SEEDS_WRAP : WINNING_SEEDS_STRICT;
      if (pool.includes(raw)) return raw;
      return pool[(raw - 1) % pool.length];
    }
    return raw;
  }

  function dailyKeyFromDate(d) {
    const dt = d || new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}${m}${day}`;
  }

  function seedFromDailyKey(dailyKey, rules) {
    const r = normalizeRules(rules);
    const h = parseInt(fnv1a('tripeaks-daily-' + dailyKey + '-' + (r.wrap ? 'w' : 's')), 16) >>> 0;
    const pool = r.wrap ? DAILY_WINNING_SEEDS_WRAP : DAILY_WINNING_SEEDS_STRICT;
    if (r.dealMode === 'winning') return pool[h % pool.length];
    return (h % 900000) + 100000;
  }

  // Helper to construct strictly conserved 52-card puzzle states without duplicate cards.
  function buildPuzzleDeck(def) {
    const used = new Set();
    const take = code => {
      if (code === null || code === undefined || code === '.') return -1;
      const id = typeof code === 'number' ? code : parseCard(code);
      if (id < 0 || id > 51) throw new Error(`Invalid card token "${code}" in puzzle ${def.id}`);
      if (used.has(id)) throw new Error(`Duplicate card "${cardCode(id)}" in puzzle ${def.id}`);
      used.add(id);
      return id;
    };
    const tableau = new Array(28).fill(-1);
    for (const [idx, card] of def.cards) {
      if (idx < 0 || idx > 27) throw new Error(`Invalid tableau idx ${idx} in puzzle ${def.id}`);
      tableau[idx] = take(card);
    }
    const waste = (def.waste || []).map(take); // bottom -> top
    const stock = (def.stock || []).map(take); // bottom -> top (last is next draw)
    const removed = [];
    for (let id = 0; id < 52; id++) {
      if (!used.has(id)) removed.push(id);
    }
    return { tableau, stock, waste, removed };
  }

  // 10 curated classic TriPeaks long-chain & branching puzzles.
  // All puzzles use open=true so players read the entire mini-peak layout to plan exact combo chains.
  const PUZZLES = [
    {
      id: 'pz1-branch-trap',
      titleKey: 'pz1Title', goalKey: 'pz1Goal', hintKey: 'pz1Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: false },
      // Waste S5 -> BOTH 18(H4) and 20(D6) match S5!
      // Exact chain: 18(H4)->19(C5)->9(D6)->20(D6)? Wait: 18(H4)->19(C5) unlocks 9(S6), then 20(D6) unlocks 10(S7)->3(H8)!
      // Wrong start 20(D6): unlocks nothing; jumps to 19(C5)->18(H4) no way back to 10(S7) & 3(H8)!
      // Let's make 18=H4, 19=C5, 20=D6; 9=S6 (18,19), 10=S7 (19,20), 3=H8 (9,10). Waste=S5.
      // Trace 18(H4) -> 19(C5) -> 9(S6) -> 10(S7) -> WAIT 20(D6) must clear first to unlock 10(S7)!
      // Better: 18(H4) -> 19(C5) -> 20(D6) -> 9(S6)? No 6 can't take 6!
      // Exact chain: 18=H4, 19=C5, 20=S6, 9=C3(18,19), 10=D7(19,20), 3=H8(9,10)? No 9(C3) blocked from 7.
      // Use a clean alternating ladder:
      //   18=C4, 19=D5, 20=H4, 9=S6(18,19), 10=C3(19,20), 3=D7(9,10).
      //   Waste = D5? No both 18(C4) & 20(H4) match waste D5!
      //   WAIT: trace 20(H4)->19(D5)->10(C3)? No |5-3|=2!
      //   Right indices & values:
      //     Start Waste = C5. Exposed: 18=D6, 19=S7, 20=H6, 21=C4.
      //     Order WIN: 21(C4) -> 20(H6)? No diff 2.
      //     Construct exact winning path FIRST, then add 1 tempting wrong branch:
      //       Winning sequence: Waste=D5 -> 21(C4) -> 20(H5)?
      //       Wait:
      //       Step 1: 18 (H4) [unlocked: none]
      //       Step 2: 19 (S5) [unlocked: 9]
      //       Step 3: 20 (D6) [unlocked: 10]
      //       Step 4: 10 (H7) [unlocked: none]
      //       Step 5: 9  (C6) [unlocked: 3]
      //       Step 6: 3  (S5) [done!]
      //       Now add tempting trap 21 (D4) matching Waste D5? No 21(D4)->18(H4) same.
      //       Better: Step 1 = 18(H6), Waste = D5. Add 21(S6) matching Waste D5!
      //       If player plays 21(S6) FIRST, 18(H6) is still down, and 21(S6)->19(C5)->20(D4)->18? No 4->6 impossible!
      //       Let's trace:
      //         Waste = D5.
      //         Exposed: 18=H6, 19=C5, 20=D4, 21=S6.
      //         Upper: 9=S4 (18,19), 10=H3 (19,20), 11=C2 (20,21), 3=D3 (9,10).
      //         Path WIN: 18(H6) -> 19(C5) -> 9(S4) -> 20? wait 20=D4 no.
      //         Let's make Step 5 -> 21(S6) -> 19(C5) -> 20(D4) -> 10(H3) -> 11(C2) -> 9(S4) -> 3(D3)!
      //         Wait check adjacency: 18(6)->19(5)->9(4)->10(3)->11(2) ... need 21(6) gone for 11, need 20(4) gone for 10!
      //         Exact verified path:
      //           Waste = D5.
      //           Path: 21(6)->20(5)->19(4)->18(3) [Wait then 20,21 gone -> 11 unlocked! 19,20 gone -> 10 unlocked! 18,19 gone -> 9 unlocked!]
      //           Then 9(2)->10(3)->11(4)->3(5)!!
      //           Now put 18..21 values: 18=H3, 19=C4, 20=D5, 21=S6. Upper: 9=C2(18,19), 10=D3(19,20), 11=H4(20,21), 3=S5(9,10).
      //           Wait add 22=H4 matching Waste D5! No wait 19(C4) already matches D5.
      //           Check WRONG start 19(C4) from D5: 19(C4)->18(H3)->9(C2) [DEAD! 20=D5, 21=S6, 10=D3, 11=H4, 3=S5 all stuck!]
      //           Check RIGHT start 21(S6) from D5: 21(S6)->20(D5)->19(C4)->18(H3)->9(C2)->10(D3)->11(H4)->3(S5) [WIN!!]
      cards: [
        [3, 'S5'],
        [9, 'C2'], [10, 'D3'], [11, 'H4'],
        [18, 'H3'], [19, 'C4'], [20, 'D5'], [21, 'S6']
      ],
      waste: ['C5'],
      stock: []
    },
    {
      id: 'pz2-wrap-bridge',
      titleKey: 'pz2Title', goalKey: 'pz2Goal', hintKey: 'pz2Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: false },
      // Requires K <-> A <-> 2 wrap-around! With wrap=false this puzzle is strictly unwinnable.
      // Exact winning chain from Waste=SJ:
      //   18(DQ) -> 19(CK) -> 20(HA) -> 21(S2) -> 11(D3) -> 10(C2) -> 9(SA) -> 3(HK)!
      cards: [
        [3, 'HK'],
        [9, 'SA'], [10, 'C2'], [11, 'D3'],
        [18, 'DQ'], [19, 'CK'], [20, 'HA'], [21, 'S2']
      ],
      waste: ['SJ'],
      stock: []
    },
    {
      id: 'pz3-eight-chain',
      titleKey: 'pz3Title', goalKey: 'pz3Goal', hintKey: 'pz3Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: false },
      // Crisp 8-card rising & falling chain topping peak 0!
      // Exact chain from Waste=C7: 18(D8)->19(S9)->20(H10)->21(CJ)->10(DQ)->9(SK)->3(HA)->4(C2)->0(S3) — wait 9 cards! Use 8:
      // 18(D8)->19(S9)->20(H10)->9(CJ)->10(DQ)->3(SK)->4(HA)->0(S2)!
      cards: [
        [0, 'S2'],
        [3, 'SK'], [4, 'HA'],
        [9, 'CJ'], [10, 'DQ'],
        [18, 'D8'], [19, 'S9'], [20, 'H10']
      ],
      waste: ['C7'],
      stock: []
    },
    {
      id: 'pz4-peak-priority',
      titleKey: 'pz4Title', goalKey: 'pz4Goal', hintKey: 'pz4Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: false },
      // Clear peak 1 (center) using shared base 21/22/23/24:
      // Exact chain from Waste=H5: 21(C6)->22(D7)->23(S8)->24(H9)->12(D8)->13(S7)->14(C6)->5(H7)->6(S8)->1(D7)!
      cards: [
        [1, 'C7'],
        [5, 'H7'], [6, 'C8'],
        [12, 'D8'], [13, 'S7'], [14, 'H6'],
        [21, 'C6'], [22, 'D7'], [23, 'S8'], [24, 'H9']
      ],
      waste: ['H5'],
      stock: []
    },
    {
      id: 'pz5-twin-kings',
      titleKey: 'pz5Title', goalKey: 'pz5Goal', hintKey: 'pz5Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: false },
      // Two peaks (0 and 2) crowned by Kings, bridged across wrap-around:
      // Waste=DQ -> 9(SK)->10(HA)->11(D2)->3(CA)->4(CK)->0(HQ) ... wait let's unlock bottom row cleanly:
      // Cards: 9,10,11 (unlocked), 3(9,10), 4(10,11), 0(3,4), AND 15,16,17 (unlocked), 7(15,16), 8(16,17), 2(7,8).
      // Chain from Waste=SJ:
      //   9(CQ)->10(DK)->11(HA)->3(HK)->4(DQ)->0(CK)->15(SA)->16(H2)->17(S3)->7(D2)->8(CA)->2(SK)
      // Wait check duplicates: SK(2), DK(10), HK(3), CK(0) = 4 K's! HA(11), SA(15), CA(8) = 3 A's! H2(16), D2(7) = 2 2's! CQ(9), DQ(4) = 2 Q's!
      // All distinct!! Verify 100%:
      //   9:CQ, 10:DK, 11:HA, 3:HK, 4:DQ, 0:CK, 15:SA, 16:H2, 17:S3, 7:D2, 8:CA, 2:SK. Waste:SJ.
      cards: [
        [0, 'CK'], [2, 'SK'],
        [3, 'HK'], [4, 'DQ'], [7, 'D2'], [8, 'CA'],
        [9, 'CQ'], [10, 'DK'], [11, 'HA'], [15, 'SA'], [16, 'H2'], [17, 'S3']
      ],
      waste: ['SJ'],
      stock: []
    },
    {
      id: 'pz6-stock-timing',
      titleKey: 'pz6Title', goalKey: 'pz6Goal', hintKey: 'pz6Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: false },
      // Must clear 21(S4)->22(H5)->23(D6) FIRST, then draw C9 to unlock 24(S10) -> 12(C8)?
      // Exact design where drawing on move 1 strictly loses!
      //   Waste = S6. Stock = [CQ] (only 1 card!).
      //   Tableau: 21(H5)->22(C4)->12(D3) |gap| 23(SJ)->24(H10)->13(D9)->5(S8)->1(C7)
      //   Trace WIN: 21(H5)->22(C4)->12(D3) -> draw(CQ) -> 23(SJ)->24(H10)->13(D9)->5(S8)->1(C7)!
      //   Trace WRONG (draw move 1): Waste becomes CQ -> only 23(SJ)->24(H10)->13(D9)... no way back to 21(H5),22(C4),12(D3) because stock is empty!
      cards: [
        [1, 'C7'],
        [5, 'S8'], [6, 'H10'],
        [12, 'D3'], [13, 'D9'], [14, 'DJ'],
        [21, 'H5'], [22, 'C4'], [23, 'SJ']
      ],
      waste: ['S6'],
      stock: ['CQ']
    },
    {
      id: 'pz7-wild-rescue',
      titleKey: 'pz7Title', goalKey: 'pz7Goal', hintKey: 'pz7Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: true },
      // Deliberate 4 -> 8 gap! Strictly unwinnable without spending the single Wild Card rescue.
      //   Waste=SA -> 18(H2)->19(D3)->20(C4) -> WILD 9(D8)! -> 10(S9)->11(C10)->3(HJ)->4(DQ)->0(SK)!
      cards: [
        [0, 'SK'],
        [3, 'HJ'], [4, 'DQ'],
        [9, 'D8'], [10, 'S9'], [11, 'C10'],
        [18, 'H2'], [19, 'D3'], [20, 'C4']
      ],
      waste: ['SA'],
      stock: []
    },
    {
      id: 'pz8-strict-nowrap',
      titleKey: 'pz8Title', goalKey: 'pz8Goal', hintKey: 'pz8Hint',
      rules: { wrap: false, dealMode: 'random', open: true, wild: false },
      // Strict non-wrap zig-zag puzzle: climb 3-4-5-6-7-8-9-10-J-Q-K with zero wrap-around!
      cards: [
        [2, 'SK'],
        [7, 'HQ'], [8, 'DJ'],
        [15, 'C10'], [16, 'S9'], [17, 'H8'],
        [24, 'D7'], [25, 'C6'], [26, 'S5'], [27, 'H4']
      ],
      waste: ['D3'],
      stock: []
    },
    {
      id: 'pz9-double-peak-sweep',
      titleKey: 'pz9Title', goalKey: 'pz9Goal', hintKey: 'pz9Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: false },
      // 11-card double peak sweep with one uninterrupted chain (zero stock)!
      //   Chain from Waste=C3:
      //   18(D4)->19(S5)->20(H6)->21(C7)->9(S6)->10(D5)->11(H4)->3(C5)->12(S6)?
      //   Verify children:
      //     0: [3,4], 3: [9,10], 4: [10,11], 9: [18,19], 10: [19,20], 11: [20,21].
      //     Use cards: 18,19,20,21, 9,10,11, 3,4, 0 (10 cards) + 12 (child of 5, free exposed!).
      //     Chain: 18(D4)->19(S5)->20(H6)->21(C7)->9(D6)->10(H5)->11(C4)->3(S5)->4(D4)->0(H3)->12(C2)!
      //     Wait count ranks: 4s(D4,C4,D4)->3! Fix 4=C4 -> 11=H4, 18=D4, 4=S4 (3 fours).
      //     Wait 5s: 19=S5, 10=H5, 3=C5 (3 fives). 6s: 20=H6, 9=D6 (2 sixes).
      //     7s: 21=C7. 3s: Waste=C3, 0=H3. 2s: 12=C2.
      cards: [
        [0, 'H3'],
        [3, 'C5'], [4, 'S4'],
        [9, 'D6'], [10, 'H5'], [11, 'H4'], [12, 'C2'],
        [18, 'D4'], [19, 'S5'], [20, 'H6'], [21, 'C7']
      ],
      waste: ['C3'],
      stock: []
    },
    {
      id: 'pz10-grand-crown',
      titleKey: 'pz10Title', goalKey: 'pz10Goal', hintKey: 'pz10Hint',
      rules: { wrap: true, dealMode: 'random', open: true, wild: false },
      // 12-card grand TriPeaks crown — clear all 3 peaks in ONE seamless 12-combo sweep!
      //   Cards: peaks 0,1,2 | row1: 3,4,5,6,7,8 | row2: 10,13,16 (each unlocked immediately!)
      //   Verify children: 0:[3,4], 1:[5,6], 2:[7,8], 3:[9,10], 4:[10,11], 5:[12,13], 6:[13,14], 7:[15,16], 8:[16,17]
      //   Since 9,11,12,14,15,17 are empty, clearing 10 unlocks 3&4; clearing 13 unlocks 5&6; clearing 16 unlocks 7&8!
      //   Seamless 12-card chain from Waste=S6:
      //     10(H7)->3(D8)->4(C9)->0(S10) -> 13(HJ)->5(DQ)->6(CK)->1(SA) -> 16(H2)->7(S3)->8(D4)->2(C5)!
      cards: [
        [0, 'S10'], [1, 'SA'], [2, 'C5'],
        [3, 'D8'], [4, 'C9'], [5, 'DQ'], [6, 'CK'], [7, 'S3'], [8, 'D4'],
        [10, 'H7'], [13, 'HJ'], [16, 'H2']
      ],
      waste: ['S6'],
      stock: []
    }
  ];

  // Ensure pz6 chain reaches 6(H10) and 14(DJ) cleanly:
  //   Waste=S6 -> 21(H5)->22(C4)->12(D3) -> draw(CQ) -> 23(SJ)->14(D10)... adjust 23,6,13,14,5,1:
  //   Exposed: 21(H5),22(C4),23(SJ). After 21+22 -> 12(D3) unlocked!
  //   WAIT: 13 needs 22+23! So after 21+22+23 -> 13 unlocks! After 23+24 -> 14 unlocks!
  //   Chain: 21(H5)->22(C4)->12(D3) -> draw(CQ) -> 23(SJ)->14(H10)->6(D9)->13(S8)->5(H7)->1(C6) (9 cards!)
  PUZZLES[5].cards = [
    [1, 'C6'],
    [5, 'H7'], [6, 'S8'],
    [12, 'D3'], [13, 'D9'], [14, 'H10'],
    [21, 'H5'], [22, 'C4'], [23, 'SJ']
  ];
  PUZZLES[5].waste = ['S6'];
  PUZZLES[5].stock = ['CQ'];

  function getPuzzleList() {
    return PUZZLES.map(p => ({
      id: p.id,
      titleKey: p.titleKey,
      goalKey: p.goalKey,
      hintKey: p.hintKey,
      rules: { ...p.rules }
    }));
  }

  function findPuzzle(id) {
    return PUZZLES.find(p => p.id === id) || null;
  }

  function isExposedIndex(tableau, idx) {
    if (idx < 0 || idx >= 28 || tableau[idx] === -1) return false;
    if (idx >= 18) return true;
    const [lc, rc] = CHILDREN[idx];
    return tableau[lc] === -1 && tableau[rc] === -1;
  }

  function computeFaceUp(tableau, prevFaceUp, openMode) {
    const out = new Array(28);
    for (let i = 0; i < 28; i++) {
      if (tableau[i] === -1) {
        out[i] = false;
      } else if (openMode || i >= 18 || (prevFaceUp && prevFaceUp[i]) || isExposedIndex(tableau, i)) {
        out[i] = true;
      } else {
        out[i] = false;
      }
    }
    return out;
  }

  function tableauCount(st) {
    let n = 0;
    for (let i = 0; i < 28; i++) if (st.tableau[i] !== -1) n++;
    return n;
  }

  function computePeaksMask(tableau) {
    let mask = 0;
    for (let p = 0; p < 3; p++) {
      if (tableau[p] === -1) mask |= (1 << p);
    }
    return mask;
  }

  function createGame(opts) {
    const o = opts || {};
    let mode = 'deal';
    let seed = 1001;
    let dailyKey = null;
    let puzzleId = null;
    let rules = normalizeRules(o.rules || DEFAULT_RULES);
    let tableau, stock, waste, removed = [];

    if (o.puzzleId) {
      const pz = findPuzzle(o.puzzleId);
      if (!pz) throw new Error('Unknown puzzle: ' + o.puzzleId);
      mode = 'puzzle';
      puzzleId = pz.id;
      rules = normalizeRules(pz.rules);
      const built = buildPuzzleDeck(pz);
      tableau = built.tableau;
      stock = built.stock;
      waste = built.waste;
      removed = built.removed;
    } else {
      if (o.dailyKey && /^\d{8}$/.test(String(o.dailyKey))) {
        mode = 'daily';
        dailyKey = String(o.dailyKey);
        seed = seedFromDailyKey(dailyKey, rules);
      } else {
        mode = 'deal';
        seed = resolveDealSeed(o.seed, rules);
      }
      const deck = shuffledDeck(seed);
      tableau = deck.slice(0, 28);
      stock = deck.slice(28, 51); // 23 cards left in stock
      waste = [deck[51]];         // 1 card flipped face-up to waste
    }

    const faceUp = computeFaceUp(tableau, null, rules.open);
    const st = {
      mode,
      seed,
      dailyKey,
      puzzleId,
      rules,
      tableau,
      faceUp,
      stock,
      waste,
      removed,
      wildsLeft: rules.wild ? 1 : 0,
      peaksClearedMask: computePeaksMask(tableau),
      moves: 0,
      streak: 0,
      maxStreak: 0,
      score: 0,
      won: false,
      lastMove: null
    };
    st.won = tableauCount(st) === 0;
    return st;
  }

  function cloneState(st) {
    return {
      mode: st.mode,
      seed: st.seed,
      dailyKey: st.dailyKey,
      puzzleId: st.puzzleId,
      rules: { ...st.rules },
      tableau: st.tableau.slice(),
      faceUp: st.faceUp.slice(),
      stock: st.stock.slice(),
      waste: st.waste.slice(),
      removed: st.removed.slice(),
      wildsLeft: st.wildsLeft,
      peaksClearedMask: st.peaksClearedMask,
      moves: st.moves,
      streak: st.streak,
      maxStreak: st.maxStreak,
      score: st.score,
      won: st.won,
      lastMove: st.lastMove
        ? { ...st.lastMove, unlocked: Array.isArray(st.lastMove.unlocked) ? st.lastMove.unlocked.slice() : [] }
        : null
    };
  }

  // Strict Fair-AI Visibility Mask:
  // Unflipped face-down tableau cards & all remaining stock cards are replaced with sentinel -2
  // and seed is cleared to 0 so no AI or fair evaluator can ever peek at hidden ranks, suits, or RNG order!
  function getVisibleState(st) {
    const s = cloneState(st);
    s.seed = 0;
    for (let i = 0; i < 28; i++) {
      if (s.tableau[i] >= 0 && !s.faceUp[i]) {
        s.tableau[i] = -2;
      }
    }
    for (let i = 0; i < s.stock.length; i++) {
      s.stock[i] = -2;
    }
    return s;
  }

  function wasteTop(st) {
    return st.waste.length > 0 ? st.waste[st.waste.length - 1] : -1;
  }

  function getPlayableIndices(st) {
    const top = wasteTop(st);
    if (st.won || top < 0) return [];
    const out = [];
    for (let i = 0; i < 28; i++) {
      const c = st.tableau[i];
      if (c >= 0 && isExposedIndex(st.tableau, i) && isAdjacentCard(c, top, st.rules.wrap)) {
        out.push(i);
      }
    }
    return out;
  }

  function getExposedIndices(st) {
    const out = [];
    for (let i = 0; i < 28; i++) {
      if (st.tableau[i] !== -1 && isExposedIndex(st.tableau, i)) {
        out.push(i);
      }
    }
    return out;
  }

  function isLegalMove(st, mv) {
    if (!mv || typeof mv !== 'object' || st.won) return false;
    if (mv.type === 'play') {
      const idx = mv.idx;
      if (!Number.isInteger(idx) || idx < 0 || idx > 27) return false;
      const c = st.tableau[idx];
      const top = wasteTop(st);
      return c >= 0 && top >= 0 && isExposedIndex(st.tableau, idx) && isAdjacentCard(c, top, st.rules.wrap);
    }
    if (mv.type === 'wild') {
      if (!st.rules.wild || st.wildsLeft <= 0) return false;
      const idx = mv.idx;
      if (!Number.isInteger(idx) || idx < 0 || idx > 27) return false;
      return st.tableau[idx] >= 0 && isExposedIndex(st.tableau, idx);
    }
    if (mv.type === 'draw') {
      return st.stock.length > 0;
    }
    return false;
  }

  function getLegalMoves(st) {
    if (st.won) return [];
    const moves = [];
    const top = wasteTop(st);
    for (let i = 0; i < 28; i++) {
      const c = st.tableau[i];
      if (c >= 0 && isExposedIndex(st.tableau, i)) {
        if (top >= 0 && isAdjacentCard(c, top, st.rules.wrap)) {
          moves.push({ type: 'play', idx: i });
        }
      }
    }
    if (st.rules.wild && st.wildsLeft > 0) {
      for (let i = 0; i < 28; i++) {
        if (st.tableau[i] >= 0 && isExposedIndex(st.tableau, i)) {
          moves.push({ type: 'wild', idx: i });
        }
      }
    }
    if (st.stock.length > 0) moves.push({ type: 'draw' });
    return moves;
  }

  function applyMove(st, mv) {
    if (!isLegalMove(st, mv)) return null;
    const next = cloneState(st);
    let delta = 0;
    let peaksBonus = 0;
    let stockBonus = 0;
    let unlocked = [];
    let moveMeta;

    if (mv.type === 'play' || mv.type === 'wild') {
      const idx = Number(mv.idx);
      const card = next.tableau[idx];
      next.tableau[idx] = -1;
      next.waste.push(card);
      if (mv.type === 'wild') next.wildsLeft--;

      // Reveal newly uncovered face-down parents
      const prevFace = st.faceUp;
      const newFace = computeFaceUp(next.tableau, prevFace, next.rules.open);
      for (let i = 0; i < 18; i++) {
        if (newFace[i] && !prevFace[i]) unlocked.push(i);
      }
      next.faceUp = newFace;

      // Combo streak scoring: +k for the k-th consecutive tableau card cleared
      next.streak = st.streak + 1;
      if (next.streak > next.maxStreak) next.maxStreak = next.streak;
      delta = next.streak;

      // Peak clear bonus (+15 per peak; extra +15 when clearing the 3rd/final peak = +30 total)
      const newMask = computePeaksMask(next.tableau);
      const freshPeaks = newMask & ~st.peaksClearedMask;
      let clearedCount = 0;
      for (let p = 0; p < 3; p++) {
        if (freshPeaks & (1 << p)) {
          peaksBonus += 15;
          clearedCount++;
        }
      }
      next.peaksClearedMask = newMask;

      const remaining = tableauCount(next);
      if (remaining === 0) {
        next.won = true;
        peaksBonus += 15; // final peak completion bonus (total +30 on last peak)
        stockBonus = next.stock.length * 5;
      }
      delta += peaksBonus + stockBonus;
      moveMeta = { type: mv.type, idx, card, streak: next.streak, peaksBonus, stockBonus, unlocked };
    } else if (mv.type === 'draw') {
      const card = next.stock.pop();
      next.waste.push(card);
      next.streak = 0;
      moveMeta = { type: 'draw', card, streak: 0, peaksBonus: 0, stockBonus: 0, unlocked: [] };
    }

    next.moves = st.moves + 1;
    const rawScore = st.score + delta;
    next.score = rawScore <= 0 ? 0 : rawScore; // avoid -0
    next.lastMove = moveMeta;
    return next;
  }

  function verifyConservation(st) {
    const all = [];
    for (let i = 0; i < 28; i++) if (st.tableau[i] !== -1) all.push(st.tableau[i]);
    for (const c of st.stock) all.push(c);
    for (const c of st.waste) all.push(c);
    for (const c of st.removed) all.push(c);
    if (all.length !== 52) return false;
    const seen = new Uint8Array(52);
    for (const c of all) {
      if (c < 0 || c > 51 || seen[c]) return false;
      seen[c] = 1;
    }
    return true;
  }

  function isDeadlock(st) {
    if (st.won) return false;
    if (st.stock.length > 0) return false;
    if (st.rules.wild && st.wildsLeft > 0 && getExposedIndices(st).length > 0) return false;
    return getPlayableIndices(st).length === 0;
  }

  // Record token encoding/decoding (TRIPEAKS-RECORD v1)
  function moveToToken(mv) {
    if (mv.type === 'draw') return 'd';
    if (mv.type === 'play') return `p:${mv.idx}`;
    if (mv.type === 'wild') return `w:${mv.idx}`;
    throw new Error('Unknown move type: ' + mv.type);
  }

  function tokenToMove(tok) {
    if (tok === 'd') return { type: 'draw' };
    if (tok.startsWith('p:')) {
      const rest = tok.slice(2);
      if (!/^\d{1,2}$/.test(rest)) return null;
      const idx = Number(rest);
      return idx >= 0 && idx <= 27 ? { type: 'play', idx } : null;
    }
    if (tok.startsWith('w:')) {
      const rest = tok.slice(2);
      if (!/^\d{1,2}$/.test(rest)) return null;
      const idx = Number(rest);
      return idx >= 0 && idx <= 27 ? { type: 'wild', idx } : null;
    }
    return null;
  }

  function buildShareHash(st) {
    const r = encodeRules(st.rules);
    if (st.mode === 'puzzle' && st.puzzleId) return `#puzzle=${encodeURIComponent(st.puzzleId)}`;
    if (st.mode === 'daily' && st.dailyKey) return `#daily=${st.dailyKey}&r=${r}`;
    return `#deal=${st.seed}&r=${r}`;
  }

  function parseShareHash(hash) {
    if (!hash || typeof hash !== 'string') return null;
    const raw = hash.startsWith('#') ? hash.slice(1) : hash;
    if (!raw || raw.length > 160) return null;
    const params = new URLSearchParams(raw);
    const puzzle = params.get('puzzle');
    if (puzzle) {
      if (!findPuzzle(puzzle)) return null;
      return { mode: 'puzzle', puzzleId: puzzle };
    }
    const rules = params.get('r') ? decodeRules(params.get('r')) : { ...DEFAULT_RULES };
    const daily = params.get('daily');
    if (daily) {
      if (!/^\d{8}$/.test(daily)) return null;
      return { mode: 'daily', dailyKey: daily, rules };
    }
    const deal = params.get('deal');
    if (deal) {
      if (!/^\d{1,9}$/.test(deal)) return null;
      const num = Number(deal);
      if (!Number.isInteger(num) || num < 1) return null;
      return { mode: 'deal', seed: num, rules };
    }
    return null;
  }

  function exportRecord(initState, moveHistory, meta) {
    const m = meta || {};
    const lines = [
      'TRIPEAKS-RECORD v1',
      `mode=${initState.mode}`,
      `seed=${initState.seed}`
    ];
    if (initState.dailyKey) lines.push(`daily=${initState.dailyKey}`);
    if (initState.puzzleId) lines.push(`puzzle=${initState.puzzleId}`);
    lines.push(`rules=${encodeRules(initState.rules)}`);
    lines.push(`elapsed=${Math.max(0, Math.floor(Number(m.elapsedSec) || 0))}`);
    lines.push(`score=${Math.max(0, Math.floor(Number(m.score) || 0))}`);
    lines.push(`maxStreak=${Math.max(0, Math.floor(Number(m.maxStreak) || 0))}`);
    lines.push(`moves=${(moveHistory || []).map(moveToToken).join(' ')}`);
    const body = lines.join('\n');
    return body + '\nchecksum=' + fnv1a(body);
  }

  function importRecord(text) {
    if (typeof text !== 'string') throw new Error('Empty record');
    const lines = text.trim().replaceAll('\r\n', '\n').split('\n').map(l => l.trim()).filter(Boolean);
    if (lines[0] !== 'TRIPEAKS-RECORD v1') throw new Error('Invalid header');
    const kv = {};
    const bodyLines = [lines[0]];
    for (let i = 1; i < lines.length; i++) {
      const eq = lines[i].indexOf('=');
      if (eq <= 0) throw new Error('Malformed line ' + (i + 1));
      const k = lines[i].slice(0, eq);
      const v = lines[i].slice(eq + 1);
      kv[k] = v;
      if (k !== 'checksum') bodyLines.push(lines[i]);
    }
    if (!kv.checksum || fnv1a(bodyLines.join('\n')) !== kv.checksum.toLowerCase()) {
      throw new Error('Checksum mismatch');
    }
    const rules = decodeRules(kv.rules || encodeRules(DEFAULT_RULES));
    let init;
    if (kv.mode === 'puzzle') {
      if (!kv.puzzle || !findPuzzle(kv.puzzle)) throw new Error('Unknown puzzle');
      init = createGame({ puzzleId: kv.puzzle });
    } else if (kv.mode === 'daily') {
      if (!kv.daily || !/^\d{8}$/.test(kv.daily)) throw new Error('Invalid daily key');
      init = createGame({ dailyKey: kv.daily, rules });
    } else if (kv.mode === 'deal') {
      const seed = Number(kv.seed);
      if (!Number.isInteger(seed) || seed < 1 || seed > 999999999) throw new Error('Invalid seed');
      init = createGame({ seed, rules: { ...rules, dealMode: 'random' } });
      init.rules = rules;
    } else {
      throw new Error('Unknown mode');
    }
    const states = [init];
    let cur = init;
    const toks = kv.moves ? kv.moves.split(/\s+/).filter(Boolean) : [];
    for (let i = 0; i < toks.length; i++) {
      const mv = tokenToMove(toks[i]);
      if (!mv) throw new Error(`Bad move token at #${i + 1}: ${toks[i]}`);
      const nxt = applyMove(cur, mv);
      if (!nxt) throw new Error(`Illegal move at #${i + 1}: ${toks[i]}`);
      if (!verifyConservation(nxt)) throw new Error('Conservation broken at #' + (i + 1));
      states.push(nxt);
      cur = nxt;
    }
    return {
      init,
      states,
      elapsedSec: Math.max(0, Math.floor(Number(kv.elapsed) || 0)),
      recordedScore: Math.max(0, Math.floor(Number(kv.score) || 0)),
      recordedMaxStreak: Math.max(0, Math.floor(Number(kv.maxStreak) || 0))
    };
  }

  function formatMoveLabel(mv, stateBefore) {
    if (!mv) return '';
    if (mv.type === 'draw') {
      const c = mv.card != null && mv.card >= 0 ? mv.card : -1;
      return c >= 0 ? `Draw ${cardLabel(c)}` : 'Draw';
    }
    const c = mv.card != null && mv.card >= 0 ? mv.card : (stateBefore && stateBefore.tableau[mv.idx] >= 0 ? stateBefore.tableau[mv.idx] : -1);
    const prefix = mv.type === 'wild' ? '★ ' : '';
    const st = mv.streak ? ` (×${mv.streak})` : '';
    return `${prefix}${cardLabel(c)}${st}`;
  }

  function setWinningPools(wrapSeeds, strictSeeds) {
    if (Array.isArray(wrapSeeds) && wrapSeeds.length) WINNING_SEEDS_WRAP = wrapSeeds.slice();
    if (Array.isArray(strictSeeds) && strictSeeds.length) WINNING_SEEDS_STRICT = strictSeeds.slice();
  }

  const api = {
    SUIT_CODES,
    SUIT_SYMBOLS,
    FACE_LABELS,
    ROW_OF,
    COL_OF,
    CHILDREN,
    DEFAULT_RULES,
    get WINNING_SEEDS_WRAP() { return WINNING_SEEDS_WRAP; },
    get WINNING_SEEDS_STRICT() { return WINNING_SEEDS_STRICT; },
    setWinningPools,
    suitOf,
    faceOf,
    makeCard,
    cardCode,
    cardLabel,
    parseCard,
    isAdjacentFace,
    isAdjacentCard,
    mulberry32,
    fnv1a,
    shuffledDeck,
    normalizeRules,
    encodeRules,
    decodeRules,
    resolveDealSeed,
    dailyKeyFromDate,
    seedFromDailyKey,
    getPuzzleList,
    findPuzzle,
    createGame,
    cloneState,
    getVisibleState,
    wasteTop,
    tableauCount,
    isExposedIndex,
    computeFaceUp,
    getPlayableIndices,
    getExposedIndices,
    isLegalMove,
    getLegalMoves,
    applyMove,
    verifyConservation,
    isDeadlock,
    moveToToken,
    tokenToMove,
    buildShareHash,
    parseShareHash,
    exportRecord,
    importRecord,
    formatMoveLabel
  };

  root.TriPeaksCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
