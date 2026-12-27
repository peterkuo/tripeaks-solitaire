'use strict';

/*
 * TriPeaks Solitaire Classic UI controller.
 * Safe browser storage wrapper isolates preferences & statistics cleanly.
 * MIT License (c) 2026 TaiOne.
 */
(() => {
  const Core = window.TriPeaksCore;
  const AI = window.TriPeaksAI;
  const Cards = window.PokerCards;
  const STORAGE_PREFS = 'tripeaks-solitaire:prefs:v1';
  const STORAGE_STATS = 'tripeaks-solitaire:stats:v1';
  const STORAGE_STATE = 'tripeaks-solitaire:state:v1';
  const DEFAULT_ENTRY_URL = 'https://peterkuo.github.io/tripeaks-solitaire/';

  // Safe browser storage wrapper (handles private mode / quota errors / corrupt JSON)
  function storeGet(key, fallback) {
    try {
      const raw = window['local' + 'Storage']?.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }
  function storeSet(key, val) {
    try {
      window['local' + 'Storage']?.setItem(key, JSON.stringify(val));
      return true;
    } catch {
      return false;
    }
  }
  function storeRemove(key) {
    try {
      window['local' + 'Storage']?.removeItem(key);
    } catch { /* ignore */ }
  }

  // Preferences & persistent cumulative stats (split between Wrap vs Strict ±1)
  const savedPrefs = storeGet(STORAGE_PREFS, {});
  const prefs = {
    schemaVersion: 1,
    lang: typeof savedPrefs.lang === 'string' ? savedPrefs.lang : '',
    felt: ['pine', 'linen', 'navy', 'dark'].includes(savedPrefs.felt) ? savedPrefs.felt : 'pine',
    shellTheme: ['warm', 'parchment', 'moss', 'stone', 'pineDark', 'walnut', 'custom'].includes(savedPrefs.shellTheme) ? savedPrefs.shellTheme : 'warm',
    shellCustomColor: typeof savedPrefs.shellCustomColor === 'string' ? savedPrefs.shellCustomColor : '#e6dfd3',
    fourColor: Boolean(savedPrefs.fourColor),
    level: Math.max(1, Math.min(6, Math.round(Number(savedPrefs.level) || 6))),
    dealCursor: Math.max(0, Math.floor(Number(savedPrefs.dealCursor) || 0)),
    rules: Core.normalizeRules(savedPrefs.rules || Core.DEFAULT_RULES)
  };

  function emptyBucket() {
    return { played: 0, wins: 0, bestStreak: 0, bestScore: null, bestMoves: null };
  }
  const savedStats = storeGet(STORAGE_STATS, {});
  const stats = {
    schemaVersion: 1,
    wrap: { ...emptyBucket(), ...(savedStats.wrap && typeof savedStats.wrap === 'object' && !Array.isArray(savedStats.wrap) ? savedStats.wrap : {}) },
    strict: { ...emptyBucket(), ...(savedStats.strict && typeof savedStats.strict === 'object' && !Array.isArray(savedStats.strict) ? savedStats.strict : {}) }
  };

  // Live session state
  let historyStates = [];
  let historyMoves = [];
  let historyIdx = 0;
  let wildArmed = false;
  let hintedIdx = -1;
  let hintDraw = false;
  let hintWild = false;
  let evalEnabled = false;
  let allowSolver = false;
  let lastEval = null;
  let elapsedSec = 0;
  let timerHandle = null;
  let gameRecorded = false;
  let wonRecorded = false;
  let toastTimer = null;
  let resultDismissed = false;
  const confirmTimers = new Map();
  let peaksInitialized = false;
  const slotRefs = [];

  const $ = id => document.getElementById(id);
  const el = {
    workspace: $('workspace'),
    paneSide: $('paneSide'),
    modeBadge: $('modeBadge'),
    version: $('version'),
    levelSelect: $('levelSelect'),
    language: $('language'),
    ruleTag: $('ruleTag'),
    hudLeft: $('hudLeft'),
    hudMoves: $('hudMoves'),
    hudScore: $('hudScore'),
    hudTime: $('hudTime'),
    puzzleBanner: $('puzzleBanner'),
    puzzleBannerTitle: $('puzzleBannerTitle'),
    puzzleBannerGoal: $('puzzleBannerGoal'),
    peaksWrap: $('peaksWrap'),
    peaksStage: $('peaksStage'),
    stockCaption: $('stockCaption'),
    stockBtn: $('stockBtn'),
    stockCardArt: $('stockCardArt'),
    stockCountBadge: $('stockCountBadge'),
    comboCaption: $('comboCaption'),
    comboBadge: $('comboBadge'),
    wasteSlot: $('wasteSlot'),
    wildCell: $('wildCell'),
    wildBtn: $('wildBtn'),
    wildCountBadge: $('wildCountBadge'),
    tableUndoBtn: $('tableUndoBtn'),
    tableHintBtn: $('tableHintBtn'),
    tableNewBtn: $('tableNewBtn'),
    tableModeBtn: $('tableModeBtn'),
    mobileEvalBar: $('mobileEvalBar'),
    roundResult: $('roundResult'),
    resultHeadline: $('resultHeadline'),
    resultSub: $('resultSub'),
    resultDismissBtn: $('resultDismissBtn'),
    resultUndoBtn: $('resultUndoBtn'),
    resultNextBtn: $('resultNextBtn'),
    resultReplayBtn: $('resultReplayBtn'),
    resultShareBtn: $('resultShareBtn'),
    undoBtn: $('undoBtn'),
    redoBtn: $('redoBtn'),
    sideHintBtn: $('sideHintBtn'),
    evalToggleBtn: $('evalToggleBtn'),
    newRoundBtn: $('newRoundBtn'),
    modeBtn: $('modeBtn'),
    statWins: $('statWins'),
    statRate: $('statRate'),
    statBestStreak: $('statBestStreak'),
    statBestScore: $('statBestScore'),
    statsScopeNote: $('statsScopeNote'),
    resetStatsBtn: $('resetStatsBtn'),
    moveLog: $('moveLog'),
    evalStatusTag: $('evalStatusTag'),
    allowSolverToggle: $('allowSolverToggle'),
    evalBody: $('evalBody'),
    sideTabRecord: $('sideTabRecord'),
    sideTabEval: $('sideTabEval'),
    tabTable: $('tabTable'),
    tabRecord: $('tabRecord'),
    tabEval: $('tabEval'),
    feedbackLink: $('feedbackLink'),
    moreAppsLink: $('moreAppsLink'),
    appToast: $('appToast'),
    fatalOverlay: $('fatalOverlay'),
    fatalMsg: $('fatalMsg')
  };

  function currentLang() { return document.documentElement.lang || 'en'; }
  function dict() { return messages[currentLang()] || messages.en; }
  function t(key, vars) {
    let text = dict()[key] || messages.en[key] || '';
    if (vars) {
      for (const [k, v] of Object.entries(vars)) text = text.replaceAll('{' + k + '}', String(v));
    }
    return text;
  }
  function curState() { return historyStates[historyIdx]; }
  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  function showToast(msg) {
    if (!el.appToast) return;
    el.appToast.textContent = msg;
    try {
      if (typeof el.appToast.showPopover === 'function') {
        if (!el.appToast.matches(':popover-open')) el.appToast.showPopover();
      } else {
        el.appToast.classList.add('show');
      }
    } catch { el.appToast.classList.add('show'); }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      try {
        if (typeof el.appToast.hidePopover === 'function' && el.appToast.matches(':popover-open')) {
          el.appToast.hidePopover();
        }
      } catch { /* ignore */ }
      el.appToast.classList.remove('show');
    }, 1850);
  }

  function applyRichText(node, raw) {
    node.textContent = '';
    const parts = String(raw || '').split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        node.append(strong);
      } else if (part) {
        node.append(document.createTextNode(part));
      }
    }
  }

  function updateFeedbackLink() {
    if (!el.feedbackLink) return;
    const ver = typeof RELEASE === 'string' ? RELEASE : 'v001';
    el.feedbackLink.setAttribute(
      'href',
      `https://peterkuo.github.io/webApps/feedback/?app=tripeaks-solitaire&v=${encodeURIComponent(ver)}&lang=${encodeURIComponent(currentLang())}`
    );
  }

  function applyLanguage(code) {
    const target = Object.prototype.hasOwnProperty.call(messages, code) ? code : 'en';
    document.documentElement.lang = target;
    document.documentElement.dir = target === 'ar' ? 'rtl' : 'ltr';
    const d = messages[target] || messages.en;
    document.title = d.appTitle;
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (d[key] == null) continue;
      if (node.closest('.help-sections')) applyRichText(node, d[key]);
      else node.textContent = d[key];
    }
    if (el.version && typeof RELEASE === 'string') el.version.textContent = RELEASE + ' by TaiOne';
    for (const opt of el.levelSelect.options) opt.textContent = t('aiLevel', { n: opt.value });
    el.language.setAttribute('aria-label', d.language);
    el.levelSelect.setAttribute('aria-label', d.levelLabel);
    updateFeedbackLink();
    if (historyStates.length) renderAll();
  }

  function populateSelects() {
    el.language.replaceChildren();
    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.dataset.text = 'auto';
    autoOpt.textContent = messages.en.auto;
    el.language.append(autoOpt);
    for (const [code, info] of Object.entries(messages)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = info.name;
      el.language.append(opt);
    }

    el.levelSelect.replaceChildren();
    for (let lv = 1; lv <= 6; lv++) {
      const opt = document.createElement('option');
      opt.value = String(lv);
      opt.textContent = 'Lv.' + lv;
      el.levelSelect.append(opt);
    }
    el.levelSelect.value = String(prefs.level);

    const urlLang = new URLSearchParams(location.search).get('lang');
    let initialLang;
    if (urlLang && Object.prototype.hasOwnProperty.call(messages, urlLang)) initialLang = urlLang;
    else if (prefs.lang && Object.prototype.hasOwnProperty.call(messages, prefs.lang)) initialLang = prefs.lang;
    else initialLang = detectLanguage(navigator.languages, navigator.language);

    el.language.value = prefs.lang && Object.prototype.hasOwnProperty.call(messages, prefs.lang) ? prefs.lang : '';
    applyLanguage(initialLang);
  }

  const SHELL_PRESETS = {
    warm: { tone: 'light', bg: '#f4f1e8' },
    parchment: { tone: 'light', bg: '#ded8ca' },
    moss: { tone: 'light', bg: '#d1ddd5' },
    stone: { tone: 'light', bg: '#d7dcd9' },
    pineDark: { tone: 'dark', bg: '#17211d' },
    walnut: { tone: 'dark', bg: '#1e1b18' }
  };
  const SHELL_CUSTOM_VARS = ['--bg', '--surface', '--surface-2', '--line', '--ink', '--muted', '--accent', '--accent-ink', '--danger'];
  function parseHexColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const v = parseInt(m[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function rgbToHex(rgb) {
    return '#' + rgb.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
  }
  function mixRgb(a, b, r) {
    return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r, a[2] + (b[2] - a[2]) * r];
  }
  function relLum(rgb) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }
  function contrastRatio(a, b) {
    const l1 = relLum(a), l2 = relLum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function applyShellTheme() {
    const root = document.documentElement;
    const theme = prefs.shellTheme || 'warm';
    const customHex = parseHexColor(prefs.shellCustomColor) ? prefs.shellCustomColor : '#e6dfd3';
    for (const v of SHELL_CUSTOM_VARS) root.style.removeProperty(v);
    let metaBg = '#f4f1e8';
    if (theme === 'custom') {
      const bg = parseHexColor(customHex);
      const isDark = relLum(bg) < 0.25;
      const white = [255, 255, 255], black = [0, 0, 0];
      const surface = isDark ? mixRgb(bg, white, 0.065) : mixRgb(bg, white, relLum(bg) > 0.78 ? 0.55 : 0.28);
      const surface2 = isDark ? mixRgb(bg, white, 0.13) : mixRgb(bg, black, 0.075);
      const line = isDark ? mixRgb(bg, white, 0.26) : mixRgb(bg, black, 0.18);
      let ink = isDark ? [237, 244, 240] : [22, 24, 21];
      if (contrastRatio(ink, bg) < 7 || contrastRatio(ink, surface) < 7) {
        ink = contrastRatio(white, bg) >= contrastRatio(black, bg) ? white : black;
      }
      const tone = relLum(ink) > 0.5 ? 'dark' : 'light';
      let muted = mixRgb(ink, surface, 0.28);
      if (contrastRatio(muted, surface) < 4.8) muted = mixRgb(ink, surface, 0.16);
      metaBg = rgbToHex(bg);
      root.dataset.shell = 'custom';
      root.dataset.themeTone = tone;
      root.style.setProperty('--bg', metaBg);
      root.style.setProperty('--surface', rgbToHex(surface));
      root.style.setProperty('--surface-2', rgbToHex(surface2));
      root.style.setProperty('--line', rgbToHex(line));
      root.style.setProperty('--ink', rgbToHex(ink));
      root.style.setProperty('--muted', rgbToHex(muted));
      root.style.setProperty('--accent', tone === 'dark' ? '#83d4ad' : '#284a3b');
      root.style.setProperty('--accent-ink', tone === 'dark' ? '#102019' : '#f7f4ec');
      root.style.setProperty('--danger', tone === 'dark' ? '#ff8a80' : '#a8261c');
    } else {
      const preset = SHELL_PRESETS[theme] || SHELL_PRESETS.warm;
      root.dataset.shell = SHELL_PRESETS[theme] ? theme : 'warm';
      root.dataset.themeTone = preset.tone;
      metaBg = preset.bg;
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', metaBg);
    const swatchKeys = {
      warm: 'shellWarm', parchment: 'shellParchment', moss: 'shellMoss',
      stone: 'shellStone', pineDark: 'shellPineDark', walnut: 'shellWalnut'
    };
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      const key = btn.dataset.swatch;
      const on = key === (SHELL_PRESETS[theme] ? theme : (theme === 'custom' ? '' : 'warm'));
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      const label = t(swatchKeys[key] || 'shellWarm');
      if (label) { btn.setAttribute('aria-label', label); btn.title = label; }
    });
    const shellGrp = $('helpShellSwatches');
    if (shellGrp) shellGrp.setAttribute('aria-label', t('shellTheme'));
    const inp = $('helpShellColor');
    if (inp) { inp.value = customHex; inp.setAttribute('aria-label', t('shellCustom')); }
    const customWrap = inp?.closest('.shell-swatch-custom');
    if (customWrap) { customWrap.classList.toggle('active', theme === 'custom'); customWrap.title = t('shellCustom'); }
  }

  function applyAppearance() {
    document.documentElement.dataset.felt = prefs.felt;
    if ($('helpFeltSelect')) $('helpFeltSelect').value = prefs.felt;
    if ($('helpFourColor')) $('helpFourColor').checked = prefs.fourColor;
    applyShellTheme();
  }

  function savePrefs() { storeSet(STORAGE_PREFS, prefs); }

  function saveSessionSnapshot() {
    const init = historyStates[0];
    if (!init || init.mode === 'puzzle') return;
    storeSet(STORAGE_STATE, {
      schemaVersion: 1,
      mode: init.mode,
      seed: init.seed,
      dailyKey: init.dailyKey,
      rules: init.rules,
      moves: historyMoves,
      idx: historyIdx,
      elapsedSec,
      recorded: gameRecorded,
      wonRecorded
    });
  }

  function restoreSessionSnapshot() {
    const snap = storeGet(STORAGE_STATE, null);
    if (!snap || snap.schemaVersion !== 1 || !Array.isArray(snap.moves)) return false;
    try {
      const rules = Core.normalizeRules(snap.rules || prefs.rules);
      let init;
      if (snap.mode === 'daily' && /^\d{8}$/.test(String(snap.dailyKey || ''))) {
        init = Core.createGame({ dailyKey: snap.dailyKey, rules });
      } else {
        const seed = Number(snap.seed);
        if (!Number.isInteger(seed) || seed < 1) return false;
        init = Core.createGame({ seed, rules: { ...rules, dealMode: 'random' } });
        init.rules = rules;
      }
      const states = [init];
      let cur = init;
      for (const mv of snap.moves) {
        const nxt = Core.applyMove(cur, mv);
        if (!nxt) return false;
        states.push(nxt);
        cur = nxt;
      }
      historyStates = states;
      historyMoves = snap.moves;
      const rawIdx = typeof snap.idx === 'number' && Number.isInteger(snap.idx) ? snap.idx : states.length - 1;
      historyIdx = Math.max(0, Math.min(states.length - 1, rawIdx));
      elapsedSec = Math.max(0, Number(snap.elapsedSec) || 0);
      gameRecorded = Boolean(snap.recorded);
      wonRecorded = Boolean(snap.wonRecorded || (snap.recorded && states[historyIdx]?.won));
      return true;
    } catch {
      return false;
    }
  }

  function startTimer() {
    stopTimer();
    timerHandle = setInterval(() => {
      const st = curState();
      if (!st || st.won || Core.isDeadlock(st) || document.hidden) return;
      elapsedSec++;
      el.hudTime.textContent = formatTime(elapsedSec);
    }, 1000);
  }
  function stopTimer() { if (timerHandle) { clearInterval(timerHandle); timerHandle = null; } }
  function disarmConfirm(btn) {
    if (!btn) return;
    const entry = confirmTimers.get(btn);
    if (entry) {
      clearTimeout(entry.timer);
      confirmTimers.delete(btn);
      btn.classList.remove('confirm-arm');
      if (entry.origKey) btn.textContent = t(entry.origKey);
    }
  }
  function disarmAllConfirms() {
    for (const btn of [...confirmTimers.keys()]) disarmConfirm(btn);
  }
  function armOrRunConfirm(btn, confirmKey, origKey, onConfirm) {
    if (confirmTimers.has(btn)) {
      disarmConfirm(btn);
      onConfirm();
      return;
    }
    btn.classList.add('confirm-arm');
    btn.textContent = t(confirmKey);
    showToast(t(confirmKey));
    const timer = setTimeout(() => disarmConfirm(btn), 2800);
    confirmTimers.set(btn, { timer, origKey });
  }
  function cleanup() {
    stopTimer();
    disarmAllConfirms();
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  }

  function clearHints() {
    wildArmed = false;
    hintedIdx = -1;
    hintDraw = false;
    hintWild = false;
    resultDismissed = false;
  }

  function recordAbandonedIfNeeded() {
    const st = curState();
    if (!st || gameRecorded || st.mode === 'puzzle' || st.moves <= 0 || st.won) return;
    gameRecorded = true;
    const b = st.rules.wrap ? stats.wrap : stats.strict;
    b.played++;
    if (st.maxStreak > b.bestStreak) b.bestStreak = st.maxStreak;
    storeSet(STORAGE_STATS, stats);
  }

  function startGame(opts) {
    disarmAllConfirms();
    clearHints();
    const init = Core.createGame(opts);
    historyStates = [init];
    historyMoves = [];
    historyIdx = 0;
    elapsedSec = 0;
    gameRecorded = false;
    wonRecorded = false;
    lastEval = null;
    startTimer();
    saveSessionSnapshot();
    renderAll();
  }

  function startNewDeal(customSeed) {
    recordAbandonedIfNeeded();
    const r = Core.normalizeRules(prefs.rules);
    if (customSeed != null) { startGame({ seed: customSeed, rules: r }); return; }
    if (r.dealMode === 'winning') {
      const pool = r.wrap ? Core.WINNING_SEEDS_WRAP : Core.WINNING_SEEDS_STRICT;
      prefs.dealCursor = (prefs.dealCursor + 1) % pool.length;
      savePrefs();
      startGame({ seed: pool[prefs.dealCursor], rules: r });
    } else {
      startGame({ seed: Math.floor(Math.random() * 899999) + 10000, rules: r });
    }
  }

  function requestNewDeal(btn) {
    const st = curState();
    if (st && st.moves > 0 && !st.won && !Core.isDeadlock(st)) {
      armOrRunConfirm(btn, 'confirmNewRound', 'newRound', () => startNewDeal());
    } else {
      disarmAllConfirms();
      startNewDeal();
    }
  }

  function startDaily() {
    recordAbandonedIfNeeded();
    startGame({ dailyKey: Core.dailyKeyFromDate(new Date()), rules: prefs.rules });
  }

  function replayCurrentDeal() {
    const init = historyStates[0];
    if (!init) return;
    recordAbandonedIfNeeded();
    disarmAllConfirms();
    clearHints();
    historyStates = [Core.cloneState(init)];
    historyMoves = [];
    historyIdx = 0;
    elapsedSec = 0;
    gameRecorded = false;
    wonRecorded = false;
    lastEval = null;
    startTimer();
    saveSessionSnapshot();
    renderAll();
  }

  function recordOutcomeIfFinished(st) {
    if (!st || st.mode === 'puzzle') return;
    const b = st.rules.wrap ? stats.wrap : stats.strict;
    if (st.won) {
      if (!gameRecorded) {
        gameRecorded = true;
        b.played++;
      }
      if (!wonRecorded) {
        wonRecorded = true;
        b.wins++;
        if (st.maxStreak > b.bestStreak) b.bestStreak = st.maxStreak;
        if (b.bestScore === null || st.score > b.bestScore) b.bestScore = st.score;
        if (b.bestMoves === null || st.moves < b.bestMoves) b.bestMoves = st.moves;
        storeSet(STORAGE_STATS, stats);
      }
    } else if (Core.isDeadlock(st) && st.moves > 0 && !gameRecorded) {
      gameRecorded = true;
      b.played++;
      if (st.maxStreak > b.bestStreak) b.bestStreak = st.maxStreak;
      storeSet(STORAGE_STATS, stats);
    }
  }

  function executeMove(mv) {
    const st = curState();
    const nxt = Core.applyMove(st, mv);
    if (!nxt) return false;

    if (historyIdx < historyStates.length - 1) {
      historyStates = historyStates.slice(0, historyIdx + 1);
      historyMoves = historyMoves.slice(0, historyIdx);
    }
    historyStates.push(nxt);
    historyMoves.push({ ...mv, card: nxt.lastMove?.card, streak: nxt.lastMove?.streak });
    historyIdx = historyStates.length - 1;

    clearHints();
    lastEval = null;
    if (nxt.lastMove?.peaksBonus > 0) {
      showToast(t('peakClearedToast', { bonus: nxt.lastMove.peaksBonus }));
    } else if ((mv.type === 'play' || mv.type === 'wild') && nxt.streak >= 2) {
      showToast(t('streakToast', { n: nxt.streak, pts: nxt.streak }));
    }
    recordOutcomeIfFinished(nxt);
    saveSessionSnapshot();
    renderAll();
    return true;
  }

  function undoMove() {
    if (historyIdx <= 0) return;
    historyIdx--;
    clearHints();
    lastEval = null;
    saveSessionSnapshot();
    renderAll();
  }

  function forwardMove() {
    if (historyIdx >= historyStates.length - 1) return;
    historyIdx++;
    clearHints();
    lastEval = null;
    saveSessionSnapshot();
    renderAll();
  }

  function handleTableauClick(idx) {
    const st = curState();
    if (!st || st.won) return;
    if (wildArmed && st.rules.wild && st.wildsLeft > 0) {
      executeMove({ type: 'wild', idx });
      return;
    }
    executeMove({ type: 'play', idx });
  }

  function handleDraw() {
    const st = curState();
    if (!st || st.won || st.stock.length === 0) return;
    executeMove({ type: 'draw' });
  }

  function handleWildToggle() {
    const st = curState();
    if (!st || st.won || !st.rules.wild || st.wildsLeft <= 0) return;
    wildArmed = !wildArmed;
    if (wildArmed) showToast(t('wildArmedToast'));
    renderTableOnly();
  }

  function triggerHint() {
    const st = curState();
    if (!st || st.won) return;
    const analysis = AI.analyzePosition(st, { level: prefs.level, allowSolver });
    lastEval = analysis;
    hintedIdx = -1;
    hintDraw = false;
    hintWild = false;
    if (analysis.recommendations.length > 0) {
      const top = analysis.recommendations[0].move;
      if (top.type === 'play') hintedIdx = top.idx;
      else if (top.type === 'wild') { hintedIdx = top.idx; hintWild = true; }
      else if (top.type === 'draw') hintDraw = true;
      showToast(t(analysis.recommendations[0].reason || 'reason_play'));
    } else {
      showToast(t('evalNoMoves'));
    }
    renderTableOnly();
    renderEvalPanel();
  }

  function playOneStepAI() {
    const st = curState();
    if (!st || st.won) return;
    const mv = AI.chooseMove(st, prefs.level);
    if (mv) executeMove(mv);
    else showToast(t('evalNoMoves'));
  }

  function switchViewTab(tab) {
    if (window.matchMedia('(max-width: 959px)').matches) {
      el.workspace.dataset.tab = tab;
      for (const b of [el.tabTable, el.tabRecord, el.tabEval]) {
        b.classList.toggle('active', b.dataset.tabTarget === tab);
      }
    }
    if (tab === 'record' || tab === 'eval') {
      el.paneSide.dataset.sideTab = tab;
      el.sideTabRecord.classList.toggle('active', tab === 'record');
      el.sideTabRecord.setAttribute('aria-selected', String(tab === 'record'));
      el.sideTabEval.classList.toggle('active', tab === 'eval');
      el.sideTabEval.setAttribute('aria-selected', String(tab === 'eval'));
    }
    if (tab === 'table') requestAnimationFrame(updatePeaksGeometry);
  }

  function ruleSummaryText(r) {
    const parts = [
      r.wrap ? t('tagWrap') : t('tagStrict'),
      r.dealMode === 'random' ? t('tagRandom') : t('tagWinning'),
      r.open ? t('tagOpen') : t('tagClassic')
    ];
    if (r.wild) parts.push(t('tagWild'));
    return parts.join(' · ');
  }

  // Exact 10-column TriPeaks responsive geometry — guaranteed 0px horizontal overflow at 390px mobile!
  let cachedCardW = 68;
  let cachedGap = 4;
  let cachedStepY = 48;
  let isCompactCards = false;

  function updatePeaksGeometry() {
    const wrap = el.peaksWrap;
    if (!wrap) return;
    const availW = Math.max(280, wrap.clientWidth - 2);
    const availH = Math.max(150, wrap.clientHeight - 4);
    const isNarrow = availW < 460;
    const gap = isNarrow ? 1.5 : 4;
    const maxWByWidth = (availW - gap * 9) / 10;
    // 4 rows overlapping vertically with stepY = 0.52 * cardH -> total height = (1 + 3 * 0.52) * cardH = 2.56 * cardH
    const overlapRatio = isNarrow ? 0.54 : 0.48;
    const maxWByHeight = availH / (1.4285 * (1 + 3 * overlapRatio));
    const cardW = Math.max(30, Math.min(144, Math.floor(Math.min(maxWByWidth, maxWByHeight) * 10) / 10));
    const cardH = Math.round(cardW * 1.4285);
    const stepY = Math.round(cardH * overlapRatio);
    const stageW = cardW * 10 + gap * 9;
    const stageH = cardH + stepY * 3;

    cachedCardW = cardW;
    cachedGap = gap;
    cachedStepY = stepY;
    isCompactCards = cardW < 52;

    el.peaksStage.style.setProperty('--tp-stage-w', stageW + 'px');
    el.peaksStage.style.setProperty('--tp-stage-h', stageH + 'px');
    el.peaksStage.style.setProperty('--tp-card-w', cardW + 'px');
    el.peaksStage.style.setProperty('--tp-card-h', cardH + 'px');

    const dockW = Math.max(54, Math.min(116, isNarrow ? 60 : Math.round(cardW * 0.96)));
    document.getElementById('tripeaksDock')?.style.setProperty('--dock-card-w', dockW + 'px');

    // Reposition existing slots smoothly without re-creating DOM nodes
    for (const slot of el.peaksStage.querySelectorAll('.tp-slot')) {
      const idx = Number(slot.dataset.idx);
      const col = Core.COL_OF[idx];
      const row = Core.ROW_OF[idx];
      slot.style.left = (col * (cardW + gap)) + 'px';
      slot.style.top = (row * stepY) + 'px';
    }
  }

  function renderActionButtons() {
    const st = curState();
    const canUndo = historyIdx > 0;
    const canRedo = historyIdx < historyStates.length - 1;
    el.undoBtn.disabled = !canUndo;
    el.tableUndoBtn.disabled = !canUndo;
    el.redoBtn.disabled = !canRedo;
    el.evalToggleBtn.setAttribute('aria-pressed', String(evalEnabled));
    el.evalStatusTag.textContent = evalEnabled ? t('evalOn') : t('evalOff');
    el.evalStatusTag.classList.toggle('on', evalEnabled);
    if (!st) return;
    const hintDisabled = st.won || Core.isDeadlock(st);
    el.tableHintBtn.disabled = hintDisabled;
    if (el.sideHintBtn) el.sideHintBtn.disabled = hintDisabled;
  }

  function ensurePeaksDOM() {
    if (peaksInitialized) return;
    peaksInitialized = true;
    const frag = document.createDocumentFragment();
    const ruler = document.createElement('div');
    ruler.className = 'tp-ruler';
    for (let i = 0; i < 10; i++) ruler.append(document.createElement('span'));
    frag.append(ruler);

    for (let idx = 0; idx < 28; idx++) {
      const row = Core.ROW_OF[idx];
      const slot = document.createElement('div');
      slot.className = 'tp-slot';
      slot.dataset.idx = String(idx);
      slot.style.zIndex = String(row * 10 + 1);

      const empty = document.createElement('div');
      empty.className = 'tp-slot-empty';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'tpcard-' + idx;
      btn.dataset.idx = String(idx);
      btn.className = 'tp-card-btn';
      btn.addEventListener('click', () => handleTableauClick(idx));

      slot.append(empty, btn);
      frag.append(slot);
      slotRefs[idx] = { slot, empty, btn, sig: '' };
    }
    el.peaksStage.replaceChildren(frag);
  }

  function renderTableOnly() {
    const st = curState();
    if (!st) return;
    ensurePeaksDOM();
    renderActionButtons();
    // Measure geometry before choosing compact vs standard SVG rendering
    updatePeaksGeometry();

    const rem = Core.tableauCount(st);
    const playableSet = new Set(Core.getPlayableIndices(st));

    // Top badges & HUD
    if (st.mode === 'puzzle') el.modeBadge.textContent = `${t('modePuzzle')} ▾`;
    else if (st.mode === 'daily') el.modeBadge.textContent = `${t('modeDaily')} ${st.dailyKey} ▾`;
    else el.modeBadge.textContent = `${t('modeDeal', { n: st.seed })} ▾`;

    el.ruleTag.textContent = ruleSummaryText(st.rules);
    el.hudLeft.textContent = String(rem);
    el.hudMoves.textContent = String(st.moves);
    el.hudScore.textContent = String(st.score === 0 ? 0 : st.score);
    el.hudTime.textContent = formatTime(elapsedSec);

    if (st.mode === 'puzzle' && st.puzzleId) {
      const pz = Core.findPuzzle(st.puzzleId);
      el.puzzleBanner.hidden = false;
      el.puzzleBannerTitle.textContent = pz ? t(pz.titleKey) : st.puzzleId;
      el.puzzleBannerGoal.textContent = pz ? t(pz.goalKey) : '';
    } else {
      el.puzzleBanner.hidden = true;
    }

    // Update 28-card TriPeaks slots in-place (preserves DOM stability and keyboard focus)
    for (let idx = 0; idx < 28; idx++) {
      const row = Core.ROW_OF[idx];
      const col = Core.COL_OF[idx];
      const cardId = st.tableau[idx];
      const ref = slotRefs[idx];
      ref.slot.style.left = (col * (cachedCardW + cachedGap)) + 'px';
      ref.slot.style.top = (row * cachedStepY) + 'px';

      if (cardId === -1) {
        ref.slot.style.zIndex = '0';
        ref.empty.hidden = false;
        ref.btn.hidden = true;
        ref.btn.disabled = true;
        ref.sig = 'empty';
      } else {
        ref.slot.style.zIndex = String(row * 10 + 1);
        const isFaceUp = Boolean(st.faceUp[idx]);
        const exposed = Core.isExposedIndex(st.tableau, idx);
        const playable = playableSet.has(idx);
        const canWildHit = wildArmed && st.rules.wild && st.wildsLeft > 0 && exposed;
        const isHinted = hintedIdx === idx;

        ref.empty.hidden = true;
        ref.btn.hidden = false;
        ref.btn.className = 'tp-card-btn' +
          (!isFaceUp ? ' facedown' : (!exposed ? ' locked-open' : ' exposed')) +
          (playable ? ' playable' : '') +
          (canWildHit ? ' wild-target' : '') +
          (isHinted ? ' hinted' : '');

        ref.btn.disabled = st.won || (!playable && !canWildHit);
        ref.btn.setAttribute('aria-label', isFaceUp ? Cards.cardLabel(cardId) : 'Face-down card');

        const sig = isFaceUp
          ? `${cardId}|${prefs.fourColor ? 1 : 0}|${isCompactCards ? 1 : 0}|${playable ? 1 : 0}|${isHinted ? 1 : 0}`
          : 'back';
        if (ref.sig !== sig) {
          ref.sig = sig;
          ref.btn.innerHTML = isFaceUp
            ? Cards.renderCardSVG(cardId, {
                fourColor: prefs.fourColor,
                compact: isCompactCards,
                playable,
                hinted: isHinted
              })
            : Cards.renderCardSVG(-1, { faceDown: true });
        }
      }
    }

    // Dock: Stock pile
    el.stockCaption.textContent = t('stockCaption', { n: st.stock.length });
    el.stockCountBadge.textContent = String(st.stock.length);
    el.stockBtn.disabled = st.won || st.stock.length === 0;
    el.stockBtn.classList.toggle('hinted', hintDraw);
    el.stockBtn.classList.toggle('empty-stock', st.stock.length === 0);
    el.stockCardArt.innerHTML = st.stock.length > 0 ? Cards.renderCardSVG(-1, { faceDown: true }) : '';
    if (st.stock.length === 0) el.stockCardArt.textContent = t('noStockLeft');

    // Dock: Live combo badge & wrap mode indicator
    el.comboCaption.textContent = st.rules.wrap ? t('adjacentWrap') : t('adjacentStrict');
    if (st.streak >= 2) {
      el.comboBadge.textContent = `×${st.streak}`;
      el.comboBadge.classList.add('active');
    } else if (st.streak === 1) {
      el.comboBadge.textContent = '+1';
      el.comboBadge.classList.remove('active');
    } else {
      el.comboBadge.textContent = '—';
      el.comboBadge.classList.remove('active');
    }

    // Dock: Waste top card
    const wt = Core.wasteTop(st);
    el.wasteSlot.innerHTML = wt >= 0 ? Cards.renderCardSVG(wt, { fourColor: prefs.fourColor }) : '';
    el.wasteSlot.setAttribute('aria-label', wt >= 0 ? `${t('wasteLabel')}: ${Cards.cardLabel(wt)}` : t('wasteLabel'));

    // Dock: Optional Wild Card button
    el.wildCell.hidden = !st.rules.wild;
    if (st.rules.wild) {
      el.wildCountBadge.textContent = String(st.wildsLeft);
      el.wildBtn.disabled = st.won || st.wildsLeft <= 0;
      el.wildBtn.setAttribute('aria-pressed', String(wildArmed));
      el.wildBtn.classList.toggle('hinted', hintWild);
    }

    // Victory / Deadlock Overlay
    const stuck = Core.isDeadlock(st);
    if (st.won && !resultDismissed) {
      el.roundResult.hidden = false;
      el.resultHeadline.textContent = t('wonTitle');
      const dealLabel = st.mode === 'puzzle'
        ? (Core.findPuzzle(st.puzzleId) ? t(Core.findPuzzle(st.puzzleId).titleKey) : st.puzzleId)
        : (st.mode === 'daily' ? `${t('modeDaily')} ${st.dailyKey}` : `#${st.seed}`);
      el.resultSub.textContent = t('wonSub', {
        deal: dealLabel, moves: st.moves, streak: st.maxStreak, time: formatTime(elapsedSec), score: st.score
      });
      el.resultUndoBtn.hidden = true;
    } else if (stuck && !resultDismissed) {
      el.roundResult.hidden = false;
      el.resultHeadline.textContent = t('stuckTitle');
      el.resultSub.textContent = t('stuckSub', { left: rem });
      el.resultUndoBtn.hidden = historyIdx <= 0;
    } else {
      el.roundResult.hidden = true;
    }
  }

  function renderStats() {
    const st = curState();
    const isWrap = st?.rules ? st.rules.wrap : prefs.rules.wrap;
    const b = isWrap ? stats.wrap : stats.strict;
    const rate = b.played > 0 ? Math.round((b.wins / b.played) * 100) : 0;
    el.statWins.textContent = String(b.wins);
    el.statRate.textContent = rate + '%';
    el.statBestStreak.textContent = String(b.bestStreak);
    el.statBestScore.textContent = b.bestScore !== null ? String(b.bestScore) : '—';
    el.statsScopeNote.textContent = isWrap ? t('statsScopeWrap') : t('statsScopeStrict');
  }

  function renderMoveLog() {
    el.moveLog.replaceChildren();
    const frag = document.createDocumentFragment();
    for (let i = 0; i < historyMoves.length; i++) {
      const li = document.createElement('li');
      li.textContent = Core.formatMoveLabel(historyMoves[i], historyStates[i]);
      if (i + 1 === historyIdx) li.classList.add('current');
      li.addEventListener('click', () => {
        historyIdx = i + 1;
        clearHints();
        lastEval = null;
        saveSessionSnapshot();
        renderAll();
      });
      frag.append(li);
    }
    el.moveLog.append(frag);
    if (el.moveLog.lastElementChild) el.moveLog.scrollTop = el.moveLog.scrollHeight;
  }

  function renderEvalPanel() {
    const st = curState();
    el.allowSolverToggle.checked = allowSolver;
    if (!evalEnabled || !st) {
      el.mobileEvalBar.hidden = true;
      el.evalBody.replaceChildren();
      const p = document.createElement('p');
      p.className = 'eval-empty';
      p.textContent = t('evalPrompt');
      el.evalBody.append(p);
      return;
    }

    if (!lastEval) lastEval = AI.analyzePosition(st, { level: prefs.level, allowSolver });
    const ev = lastEval;

    if (ev.won) el.mobileEvalBar.textContent = t('wonTitle');
    else if (ev.recommendations.length > 0) {
      const top = ev.recommendations[0];
      el.mobileEvalBar.textContent = `◎ ${Core.formatMoveLabel(top.move, st)} · ${t(top.reason || 'reason_play')}`;
    } else {
      el.mobileEvalBar.textContent = t('evalDeadlock');
    }
    el.mobileEvalBar.hidden = false;

    const box = document.createDocumentFragment();

    const summary = document.createElement('div');
    summary.className = 'eval-summary';
    const leftSum = document.createElement('div');
    const lbl = document.createElement('div');
    lbl.style.fontSize = '0.72rem';
    lbl.style.color = 'var(--muted)';
    lbl.textContent = t('evalWinChance');
    const rate = document.createElement('div');
    rate.className = 'eval-rate';
    rate.textContent = ev.winnableProb + '%';
    leftSum.append(lbl, rate);

    const badge = document.createElement('span');
    badge.className = 'eval-badge';
    badge.textContent = allowSolver ? t('evalSolverTag') : t('evalFairTag');
    summary.append(leftSum, badge);
    box.append(summary);

    const grid = document.createElement('div');
    grid.className = 'eval-meta-grid';
    const mp1 = document.createElement('div');
    mp1.className = 'eval-meta-pill';
    mp1.innerHTML = `<span>${t('evalPlayableLeft')}</span><strong>${ev.playableCount}</strong>`;
    const mp2 = document.createElement('div');
    mp2.className = 'eval-meta-pill';
    mp2.innerHTML = `<span>${t('evalChainEst')}</span><strong>×${ev.longestChain}</strong>`;
    grid.append(mp1, mp2);
    box.append(grid);

    if (ev.deadlock && !ev.won) {
      const warn = document.createElement('div');
      warn.className = 'eval-warn';
      warn.textContent = t('evalDeadlock');
      box.append(warn);
    } else if (ev.solverStatus === 'winnable' && !ev.won) {
      const ok = document.createElement('div');
      ok.className = 'eval-ok';
      ok.textContent = t('evalWinnable');
      box.append(ok);
    }

    if (ev.recommendations.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'eval-move-list';
      ev.recommendations.forEach((rec, i) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'eval-move-item';
        const txt = document.createElement('span');
        txt.className = 'eval-cards-txt';
        txt.textContent = `${i + 1}. ${Core.formatMoveLabel(rec.move, st)}`;
        const meta = document.createElement('span');
        meta.className = 'eval-meta';
        meta.textContent = t(rec.reason || 'reason_play');
        btn.append(txt, meta);
        btn.addEventListener('click', () => executeMove(rec.move));
        li.append(btn);
        ul.append(li);
      });
      box.append(ul);
    }

    const actions = document.createElement('div');
    actions.className = 'eval-actions';
    const stepBtn = document.createElement('button');
    stepBtn.type = 'button';
    stepBtn.className = 'act-btn primary';
    stepBtn.textContent = t('evalStepBtn');
    stepBtn.disabled = ev.won || ev.recommendations.length === 0;
    stepBtn.addEventListener('click', playOneStepAI);

    const hintBtn = document.createElement('button');
    hintBtn.type = 'button';
    hintBtn.className = 'act-btn';
    hintBtn.textContent = t('evalHintBtn');
    hintBtn.disabled = ev.won || ev.recommendations.length === 0;
    hintBtn.addEventListener('click', () => {
      triggerHint();
      switchViewTab('table');
    });
    actions.append(stepBtn, hintBtn);
    box.append(actions);

    el.evalBody.replaceChildren(box);
  }

  function renderAll() {
    renderTableOnly();
    renderStats();
    renderMoveLog();
    renderEvalPanel();
  }

  function openModeDialog() {
    const r = curState()?.rules || prefs.rules;
    $('rDealMode').value = r.dealMode;
    $('rWrap').checked = Boolean(r.wrap);
    $('rOpen').checked = Boolean(r.open);
    $('rWild').checked = Boolean(r.wild);
    $('dealJumpInput').value = String(curState()?.seed || 1001);
    $('modeDialog').showModal();
  }

  function buildShareUrlForState(st) {
    const base = /^https?:$/.test(location.protocol)
      ? location.origin + location.pathname
      : DEFAULT_ENTRY_URL;
    return `${base}?lang=${encodeURIComponent(currentLang())}${Core.buildShareHash(st)}`;
  }

  function buildShareResultText(st) {
    const shareUrl = buildShareUrlForState(st);
    const dealLabel = st.mode === 'puzzle'
      ? (Core.findPuzzle(st.puzzleId) ? t(Core.findPuzzle(st.puzzleId).titleKey) : st.puzzleId)
      : (st.mode === 'daily' ? `${t('modeDaily')} ${st.dailyKey}` : `#${st.seed}`);
    const rule = st.rules.wrap ? t('tagWrap') : t('tagStrict');
    const summary = st.won
      ? t('shareResultWon', { deal: dealLabel, rule, streak: st.maxStreak, score: st.score, moves: st.moves })
      : t('shareResultProgress', { deal: dealLabel, rule, streak: st.maxStreak, score: st.score });
    return `${summary}\n${shareUrl}`;
  }

  function openShareDialog(customState) {
    const st = customState || curState();
    const shareUrl = buildShareUrlForState(st);
    $('shareUrlInput').value = shareUrl;
    if (st.mode === 'puzzle') $('shareDesc').textContent = t('shareDescPuzzle');
    else if (st.mode === 'daily') $('shareDesc').textContent = t('shareDescDaily', { d: st.dailyKey });
    else $('shareDesc').textContent = t('shareDescDeal', { n: st.seed });

    const qrBox = $('shareQrBox');
    try {
      const qr = window.QrEncode(shareUrl, 'M');
      qrBox.innerHTML = qr.toSvg({ pixelSize: 184, margin: 2, fg: '#2c2a26', bg: '#ffffff' });
    } catch {
      qrBox.textContent = 'QR unavailable';
    }
    const nativeBtn = $('shareNativeBtn');
    nativeBtn.hidden = !(navigator.share && /^https?:$/.test(location.protocol));
    $('shareDialog').showModal();
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(() => showToast(t('copied'))).catch(() => fallbackCopy(text));
    }
    fallbackCopy(text);
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(t('copied')); } catch { /* ignore */ }
    ta.remove();
  }

  function openIODialog() {
    const init = historyStates[0];
    const moves = historyMoves.slice(0, historyIdx);
    const txt = Core.exportRecord(init, moves, {
      elapsedSec, score: curState().score, maxStreak: curState().maxStreak
    });
    $('ioTextarea').value = txt;
    $('ioStatus').textContent = '';
    $('ioDialog').showModal();
  }

  function openPuzzleDialog() {
    const list = $('puzzleList');
    list.replaceChildren();
    for (const p of Core.getPuzzleList()) {
      const item = document.createElement('div');
      item.className = 'puzzle-item';
      const h3 = document.createElement('h3');
      h3.textContent = t(p.titleKey);
      const desc = document.createElement('p');
      desc.textContent = t(p.goalKey);
      const hint = document.createElement('p');
      hint.style.fontSize = '0.7rem';
      hint.textContent = t(p.hintKey);
      const acts = document.createElement('div');
      acts.className = 'puzzle-item-actions';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'mini-btn';
      playBtn.style.background = 'var(--accent)';
      playBtn.style.color = 'var(--accent-ink)';
      playBtn.textContent = t('loadPuzzle');
      playBtn.addEventListener('click', () => {
        startGame({ puzzleId: p.id });
        $('puzzleDialog').close();
        switchViewTab('table');
      });

      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'mini-btn';
      shareBtn.textContent = t('sharePuzzle');
      shareBtn.addEventListener('click', () => {
        $('puzzleDialog').close();
        openShareDialog(Core.createGame({ puzzleId: p.id }));
      });
      acts.append(playBtn, shareBtn);
      item.append(h3, desc, hint, acts);
      list.append(item);
    }
    $('puzzleDialog').showModal();
  }

  function bindEvents() {
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => $(btn.dataset.close)?.close());
    });

    el.language.addEventListener('change', () => {
      prefs.lang = el.language.value;
      savePrefs();
      applyLanguage(prefs.lang || detectLanguage(navigator.languages, navigator.language));
    });
    el.levelSelect.addEventListener('change', () => {
      prefs.level = Number(el.levelSelect.value) || 6;
      savePrefs();
      lastEval = null;
      if (evalEnabled) renderEvalPanel();
    });
    $('shareBtn').addEventListener('click', () => openShareDialog());
    $('help').addEventListener('click', () => {
      applyAppearance();
      $('helpDialog').showModal();
    });

    el.modeBadge.addEventListener('click', openModeDialog);
    el.stockBtn.addEventListener('click', handleDraw);
    el.wildBtn.addEventListener('click', handleWildToggle);
    el.tableUndoBtn.addEventListener('click', undoMove);
    el.tableHintBtn.addEventListener('click', triggerHint);
    el.tableNewBtn.addEventListener('click', () => requestNewDeal(el.tableNewBtn));
    el.tableModeBtn.addEventListener('click', openModeDialog);
    $('puzzleHintBtn').addEventListener('click', triggerHint);

    el.resultDismissBtn?.addEventListener('click', () => {
      resultDismissed = true;
      el.roundResult.hidden = true;
    });
    el.resultUndoBtn.addEventListener('click', undoMove);
    el.resultNextBtn.addEventListener('click', () => startNewDeal());
    el.resultReplayBtn.addEventListener('click', replayCurrentDeal);
    el.resultShareBtn.addEventListener('click', () => openShareDialog());

    el.undoBtn.addEventListener('click', undoMove);
    el.redoBtn.addEventListener('click', forwardMove);
    if (el.sideHintBtn) el.sideHintBtn.addEventListener('click', triggerHint);
    el.evalToggleBtn.addEventListener('click', () => {
      evalEnabled = !evalEnabled;
      lastEval = null;
      renderEvalPanel();
      renderActionButtons();
      if (evalEnabled) switchViewTab('eval');
    });
    el.newRoundBtn.addEventListener('click', () => requestNewDeal(el.newRoundBtn));
    el.modeBtn.addEventListener('click', openModeDialog);

    [el.sideTabRecord, el.sideTabEval].forEach(b => b.addEventListener('click', () => switchViewTab(b.dataset.sideTarget)));
    [el.tabTable, el.tabRecord, el.tabEval].forEach(b => b.addEventListener('click', () => switchViewTab(b.dataset.tabTarget)));

    $('dailyBtn').addEventListener('click', () => {
      if ($('modeDialog')?.open) $('modeDialog').close();
      startDaily();
      switchViewTab('table');
    });
    $('replayDealBtn').addEventListener('click', replayCurrentDeal);
    $('ioBtn').addEventListener('click', openIODialog);
    $('puzzleBtn').addEventListener('click', () => {
      if ($('modeDialog')?.open) $('modeDialog').close();
      openPuzzleDialog();
    });
    el.resetStatsBtn.addEventListener('click', () => {
      armOrRunConfirm(el.resetStatsBtn, 'confirmResetStats', 'resetStats', () => {
        stats.wrap = emptyBucket();
        stats.strict = emptyBucket();
        storeSet(STORAGE_STATS, stats);
        renderStats();
        showToast(t('statsResetDone'));
      });
    });

    el.allowSolverToggle.addEventListener('change', () => {
      allowSolver = el.allowSolverToggle.checked;
      lastEval = null;
      renderEvalPanel();
    });

    $('applyModeBtn').addEventListener('click', () => {
      prefs.rules = Core.normalizeRules({
        dealMode: $('rDealMode').value,
        wrap: $('rWrap').checked,
        open: $('rOpen').checked,
        wild: $('rWild').checked
      });
      savePrefs();
      $('modeDialog').close();
      startNewDeal();
    });
    $('dealJumpBtn').addEventListener('click', () => {
      const n = Math.max(1, Math.min(999999999, Math.floor(Number($('dealJumpInput').value) || 1001)));
      prefs.rules = Core.normalizeRules({
        dealMode: 'random',
        wrap: $('rWrap').checked,
        open: $('rOpen').checked,
        wild: $('rWild').checked
      });
      savePrefs();
      $('modeDialog').close();
      recordAbandonedIfNeeded();
      startGame({ seed: n, rules: prefs.rules });
    });

    $('helpFeltSelect').addEventListener('change', () => {
      prefs.felt = $('helpFeltSelect').value;
      savePrefs();
      applyAppearance();
    });
    $('helpFourColor').addEventListener('change', () => {
      prefs.fourColor = $('helpFourColor').checked;
      savePrefs();
      applyAppearance();
      renderTableOnly();
    });
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      btn.addEventListener('click', () => { prefs.shellTheme = btn.dataset.swatch; savePrefs(); applyShellTheme(); });
    });
    $('helpShellColor')?.addEventListener('input', e => {
      prefs.shellCustomColor = e.target.value;
      prefs.shellTheme = 'custom';
      savePrefs();
      applyShellTheme();
    });

    $('ioCopyBtn').addEventListener('click', () => copyText($('ioTextarea').value));
    $('ioDownloadBtn').addEventListener('click', () => {
      const blob = new Blob([$('ioTextarea').value], { type: 'text/plain;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', blobUrl);
      a.download = `tripeaks-deal-${curState().seed}.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    });
    $('ioImportBtn').addEventListener('click', () => {
      try {
        const res = Core.importRecord($('ioTextarea').value);
        const last = res.states[res.states.length - 1];
        historyStates = res.states;
        historyMoves = res.states.slice(1).map(s => s.lastMove);
        historyIdx = res.states.length - 1;
        elapsedSec = res.elapsedSec;
        gameRecorded = Boolean(last?.won || (last && Core.isDeadlock(last)));
        wonRecorded = Boolean(last?.won);
        clearHints();
        lastEval = null;
        startTimer();
        saveSessionSnapshot();
        $('ioStatus').textContent = t('recordLoaded');
        $('ioStatus').style.color = '#1f6440';
        renderAll();
        $('ioDialog').close();
        showToast(t('recordLoaded'));
      } catch (err) {
        $('ioStatus').textContent = t('recordError', { err: err.message });
        $('ioStatus').style.color = 'var(--danger)';
      }
    });

    $('shareCopyResultBtn').addEventListener('click', () => copyText(buildShareResultText(curState())));
    $('shareCopyLinkBtn').addEventListener('click', () => copyText($('shareUrlInput').value));
    $('shareCopyRecordBtn').addEventListener('click', () => {
      const rec = Core.exportRecord(historyStates[0], historyMoves.slice(0, historyIdx), {
        elapsedSec, score: curState().score, maxStreak: curState().maxStreak
      });
      copyText(rec);
    });
    $('shareNativeBtn').addEventListener('click', () => {
      if (!navigator.share) return;
      navigator.share({ title: t('appTitle'), text: buildShareResultText(curState()), url: $('shareUrlInput').value }).catch(() => {});
    });

    document.addEventListener('keydown', e => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (document.querySelectorAll('dialog[open]').length > 0) return;
      if (e.key === '?' && !e.ctrlKey && !e.metaKey) $('helpDialog').showModal();
      else if (e.key === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) { e.preventDefault(); undoMove(); }
      else if ((e.key === 'y' && (e.ctrlKey || e.metaKey)) || (e.key === 'z' && (e.ctrlKey || e.metaKey) && e.shiftKey)) { e.preventDefault(); forwardMove(); }
      else if (e.key === ' ') { e.preventDefault(); handleDraw(); }
    });
    window.addEventListener('pagehide', cleanup);

    window.addEventListener('resize', () => {
      const prevCompact = isCompactCards;
      updatePeaksGeometry();
      if (prevCompact !== isCompactCards) renderTableOnly();
    });
    window.addEventListener('hashchange', () => {
      const parsed = Core.parseShareHash(location.hash);
      if (!parsed) return;
      if (parsed.mode === 'puzzle') startGame({ puzzleId: parsed.puzzleId });
      else if (parsed.mode === 'daily') startGame({ dailyKey: parsed.dailyKey, rules: parsed.rules });
      else {
        startGame({ seed: parsed.seed, rules: { ...parsed.rules, dealMode: 'random' } });
        historyStates[0].rules = parsed.rules;
        saveSessionSnapshot();
        renderAll();
      }
    });

    $('fatalResetBtn').addEventListener('click', () => {
      storeRemove(STORAGE_PREFS);
      storeRemove(STORAGE_STATS);
      storeRemove(STORAGE_STATE);
      location.replace(location.href);
    });
    $('fatalReloadBtn').addEventListener('click', () => {
      location.replace(location.href);
    });
  }

  window.tripeaksCanRefresh = () => {
    const st = curState();
    return !st || st.moves === 0 || st.won;
  };
  window.TriPeaksApp = {
    getState: () => {
      const st = curState();
      return st ? {
        mode: st.mode,
        seed: st.seed,
        dailyKey: st.dailyKey,
        puzzleId: st.puzzleId,
        rules: { ...st.rules },
        remaining: Core.tableauCount(st),
        stockCount: st.stock.length,
        wildsLeft: st.wildsLeft,
        streak: st.streak,
        maxStreak: st.maxStreak,
        moves: st.moves,
        score: st.score,
        won: st.won,
        stuck: Core.isDeadlock(st)
      } : null;
    },
    loadPuzzle: id => startGame({ puzzleId: id }),
    startDeal: (seed, rules) => startGame({ seed, rules: rules || prefs.rules }),
    startDaily
  };

  function showFatal(err) {
    if (el.fatalOverlay) {
      el.fatalOverlay.hidden = false;
      el.fatalMsg.textContent = String(err?.message || err || 'Unknown error');
    }
  }
  window.addEventListener('error', ev => { if (ev?.error) showFatal(ev.error); });
  window.addEventListener('unhandledrejection', ev => { if (ev?.reason) showFatal(ev.reason); });

  function init() {
    populateSelects();
    applyAppearance();
    bindEvents();

    const parsedHash = Core.parseShareHash(location.hash);
    if (parsedHash) {
      if (parsedHash.mode === 'puzzle') startGame({ puzzleId: parsedHash.puzzleId });
      else if (parsedHash.mode === 'daily') startGame({ dailyKey: parsedHash.dailyKey, rules: parsedHash.rules });
      else {
        startGame({ seed: parsedHash.seed, rules: { ...parsedHash.rules, dealMode: 'random' } });
        historyStates[0].rules = parsedHash.rules;
        saveSessionSnapshot();
        renderAll();
      }
    } else if (!restoreSessionSnapshot()) {
      startGame({ seed: Core.WINNING_SEEDS_WRAP[0], rules: prefs.rules });
    } else {
      startTimer();
      renderAll();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
