// Gate 6: Real Headless Microsoft Edge CDP Dual-Viewport E2E & Button Liveness Audit
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAllowedPreviewFile } from './preview.mjs';

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
];
const BROWSER = EDGE_PATHS.find(p => existsSync(p));
if (!BROWSER) throw new Error('No Chromium/Edge binary found for E2E.');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml'
};

function startStaticServer(rootDir) {
  const server = createServer(async (req, res) => {
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    const file = p === '/' ? 'index.html' : p.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(join(rootDir, file));
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(data);
        return;
      } catch { /* fallthrough */ }
    }
    res.writeHead(404).end();
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('Eval error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

const wait = ms => new Promise(r => setTimeout(r, ms));
const rootDir = resolve('.');
const { server, url } = await startStaticServer(rootDir);
const userData = mkdtempSync(join(tmpdir(), 'tripeaks-edge-'));
const debugPort = 9442 + Math.floor(Math.random() * 350);
const proc = spawn(BROWSER, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${userData}`,
  'about:blank'
], { stdio: 'ignore' });

const openClients = [];

async function getJSON(u) {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(u); if (r.ok) return r.json(); } catch { /* retry */ }
    await wait(150);
  }
  throw new Error('CDP endpoint timeout: ' + u);
}

async function openTab(targetUrl) {
  const res = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(targetUrl)}`, { method: 'PUT' });
  const info = await res.json();
  const c = new CDPClient(info.webSocketDebuggerUrl);
  openClients.push(c);
  await c.ready;
  await c.send('Runtime.enable');
  await c.send('Page.enable');
  await c.send('Network.enable');
  try { await c.send('Browser.setDownloadBehavior', { behavior: 'deny' }); } catch { /* ignore */ }
  return { client: c, id: info.id };
}

try {
  await getJSON(`http://127.0.0.1:${debugPort}/json/version`);
  const errors = [];

  function watchErrors(client, label) {
    client.ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(`[${label}] exception: ${m.params?.exceptionDetails?.text}`);
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        errors.push(`[${label}] console.error: ${JSON.stringify(m.params.args)}`);
      }
    });
  }

  // ---- 1. Desktop 1280x800 dual-pane ----
  const desk = await openTab(url + '?lang=zh-TW');
  watchErrors(desk.client, 'desktop');
  await desk.client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await wait(800);

  const dInfo = await desk.client.eval(`(() => {
    const tbl = document.querySelector('.pane-table')?.getBoundingClientRect();
    const topbar = document.querySelector('.topbar')?.getBoundingClientRect();
    const card0 = document.querySelector('#peaksStage .tp-slot')?.getBoundingClientRect();
    return {
      lang: document.documentElement.lang,
      version: document.getElementById('version')?.textContent,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      hasSide: getComputedStyle(document.querySelector('.pane-side')).display !== 'none',
      mobileTabsHidden: getComputedStyle(document.querySelector('.mobile-tabs')).display === 'none',
      cardSvgs: document.querySelectorAll('#peaksStage svg.pcard-svg').length,
      undoText: document.getElementById('undoBtn')?.textContent,
      fwdText: document.getElementById('redoBtn')?.textContent,
      moreAppsHref: document.getElementById('moreAppsLink')?.getAttribute('href'),
      feedbackHref: document.getElementById('feedbackLink')?.getAttribute('href'),
      tableTop: Math.round(tbl?.top || 999),
      topbarRightOfTable: Boolean(tbl && topbar && topbar.left >= tbl.right - 2),
      desktopCardW: Math.round(card0?.width || 0),
      langInHeader: Boolean(document.querySelector('header #language')),
      langInHelp: Boolean(document.querySelector('#helpDialog #language')),
      helpFirstDialog: document.querySelector('dialog')?.id === 'helpDialog',
      swatchesCount: document.querySelectorAll('#helpShellSwatches .shell-swatch').length
    };
  })()`);
  assert.equal(dInfo.langInHeader, false, 'R100: #language must not stay in header!');
  assert.equal(dInfo.langInHelp, true, 'R100: #language must live inside #helpDialog!');
  assert.equal(dInfo.helpFirstDialog, true, 'R168: #helpDialog must be first <dialog>!');
  assert.equal(dInfo.swatchesCount, 6, 'R163: 6 eye-care swatches required!');
  const darkTone = await desk.client.eval(`(() => {
    document.getElementById('helpDialog').showModal();
    document.querySelector('#helpShellSwatches [data-swatch="pineDark"]').click();
    const tone = document.documentElement.dataset.themeTone;
    document.querySelector('#helpShellSwatches [data-swatch="warm"]').click();
    document.getElementById('helpDialog').close();
    return tone;
  })()`);
  assert.equal(darkTone, 'dark', 'R163: pineDark must set data-theme-tone=dark!');
  assert.equal(dInfo.lang, 'zh-TW');
  assert.match(dInfo.version, /^v\d{3,} by TaiOne$/);
  assert.equal(dInfo.overflow, false, 'Desktop horizontal overflow!');
  assert.equal(dInfo.hasSide, true, 'Desktop dual-pane missing!');
  assert.equal(dInfo.mobileTabsHidden, true, 'Mobile tabs must be hidden on desktop!');
  assert.equal(dInfo.cardSvgs, 28, 'Initial Three Peaks must render 28 cards');
  assert.match(dInfo.undoText, /悔棋/);
  assert.match(dInfo.fwdText, /前進/);
  assert.doesNotMatch(dInfo.fwdText, /重做/);
  assert.equal(dInfo.moreAppsHref, 'https://peterkuo.github.io/webApps/');
  assert.match(dInfo.feedbackHref, /^https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?app=tripeaks-solitaire/);
  assert.ok(dInfo.tableTop <= 24, `Desktop left table must extend to top (got top=${dInfo.tableTop}px)`);
  assert.equal(dInfo.topbarRightOfTable, true, 'Desktop topbar must be tucked into right sidebar');
  assert.ok(dInfo.desktopCardW >= 82, `Desktop cards should scale up to fill table (got ${dInfo.desktopCardW}px)`);

  // Hit-testing regression: ensure empty lower slots NEVER block clicks on the lower half of unlocked upper cards!
  await desk.client.eval(`window.TriPeaksApp.loadPuzzle('pz10-grand-crown')`);
  await wait(160);
  // Play card 10 (unlocks row-1 cards 3 & 4, whose lower halves overlap empty row-2 slots 9, 10, 11)
  await desk.client.eval(`document.getElementById('tpcard-10').click()`);
  await wait(120);
  const hitCheck = await desk.client.eval(`(() => {
    const btn = document.getElementById('tpcard-3');
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width * 0.5;
    const y = r.top + r.height * 0.82; // lower 82% where empty row-2 slot sits!
    const hit = document.elementFromPoint(x, y);
    return { hitId: hit?.id || hit?.closest?.('button')?.id || '', ok: hit === btn || btn.contains(hit) };
  })()`);
  assert.equal(hitCheck.ok, true, `Lower half of unlocked upper card tpcard-3 was blocked by ${hitCheck.hitId}!`);
  // Reload default deal #1001 for subsequent stock/undo/eval checks
  await desk.client.eval(`window.TriPeaksApp.startDeal(1001)`);
  await wait(150);

  // Draw stock card, undo -> forward symmetry
  await desk.client.eval(`document.getElementById('stockBtn').click()`);
  await wait(120);
  assert.equal(await desk.client.eval(`window.TriPeaksApp.getState().moves`), 1);
  assert.equal(await desk.client.eval(`window.TriPeaksApp.getState().stockCount`), 22);
  await desk.client.eval(`document.getElementById('undoBtn').click()`);
  await wait(100);
  assert.equal(await desk.client.eval(`window.TriPeaksApp.getState().moves`), 0);
  assert.equal(await desk.client.eval(`window.TriPeaksApp.getState().stockCount`), 23);
  await desk.client.eval(`document.getElementById('redoBtn').click()`);
  await wait(100);
  assert.equal(await desk.client.eval(`window.TriPeaksApp.getState().moves`), 1);

  // Enable Eval ("◎ 評估") -> recommendations render
  await desk.client.eval(`document.getElementById('evalToggleBtn').click()`);
  await wait(300);
  const recCnt = await desk.client.eval(`document.querySelectorAll('#evalBody .eval-move-item').length`);
  assert.ok(recCnt >= 1, 'Eval must populate recommendations');

  // Share Dialog QR <svg> check
  await desk.client.eval(`document.getElementById('shareBtn').click()`);
  await wait(220);
  const qrCheck = await desk.client.eval(`(() => {
    const svg = document.querySelector('#shareQrBox svg');
    if (!svg) return { ok: false };
    const r = svg.getBoundingClientRect();
    return { ok: r.width >= 100 && r.height >= 100 && !!svg.querySelector('path'), w: r.width, h: r.height };
  })()`);
  assert.equal(qrCheck.ok, true, 'QR <svg> must render visibly');
  await desk.client.eval(`document.getElementById('shareDialog').close()`);

  // Mode dialog toggle Wild Card & Open TriPeaks
  await desk.client.eval(`document.getElementById('modeBtn').click()`);
  await wait(120);
  await desk.client.eval(`document.getElementById('rWild').checked = true; document.getElementById('rOpen').checked = true; document.getElementById('applyModeBtn').click();`);
  await wait(220);
  assert.equal(await desk.client.eval(`!document.getElementById('wildCell').hidden`), true, 'Wild button must appear when enabled');
  assert.equal(await desk.client.eval(`window.TriPeaksApp.getState().wildsLeft`), 1);
  assert.equal(await desk.client.eval(`document.querySelectorAll('#peaksStage .tp-card-btn.facedown').length`), 0, 'Open mode must show all 28 face-up');

  // Load pz10-grand-crown and win 12-card seamless combo via solver / eval buttons!
  await desk.client.eval(`window.TriPeaksApp.loadPuzzle('pz10-grand-crown')`);
  await wait(180);
  await desk.client.eval(`document.getElementById('allowSolverToggle').checked = true; document.getElementById('allowSolverToggle').dispatchEvent(new Event('change'));`);
  await wait(200);
  for (let i = 0; i < 14; i++) {
    const won = await desk.client.eval(`window.TriPeaksApp.getState().won`);
    if (won) break;
    await desk.client.eval(`document.querySelector('#evalBody .eval-move-item')?.click()`);
    await wait(90);
  }
  const p10State = await desk.client.eval(`window.TriPeaksApp.getState()`);
  assert.equal(p10State.won, true, 'Must win pz10-grand-crown via eval moves');
  assert.equal(p10State.maxStreak, 12, 'pz10 must achieve 12-card combo streak');
  assert.equal(await desk.client.eval(`!document.getElementById('roundResult').hidden`), true);

  // Record Export -> Paste Import roundtrip via #ioDialog
  await desk.client.eval(`document.getElementById('ioBtn').click()`);
  await wait(150);
  const recTxt = await desk.client.eval(`document.getElementById('ioTextarea').value`);
  assert.match(recTxt, /^TRIPEAKS-RECORD v1/);
  await desk.client.eval(`document.getElementById('ioImportBtn').click()`);
  await wait(200);
  assert.equal(await desk.client.eval(`window.TriPeaksApp.getState().won`), true);
  await desk.client.eval(`document.getElementById('ioDialog').close()`);

  // Puzzle dialog check (10 items)
  await desk.client.eval(`document.getElementById('puzzleBtn').click()`);
  await wait(150);
  assert.equal(await desk.client.eval(`document.querySelectorAll('#puzzleList .puzzle-item').length`), 10);
  await desk.client.eval(`document.getElementById('puzzleDialog').close()`);

  // Deep link #daily=20261225&r=s.r.1.1
  const dl = await openTab(url + '?lang=zh-TW#daily=20261225&r=s.r.1.1');
  watchErrors(dl.client, 'deeplink');
  await wait(450);
  const dlState = await dl.client.eval(`window.TriPeaksApp.getState()`);
  assert.equal(dlState.dailyKey, '20261225');
  assert.equal(dlState.rules.wrap, false);
  assert.equal(dlState.rules.dealMode, 'random');
  assert.equal(dlState.rules.open, true);
  assert.equal(dlState.rules.wild, true);

  // ---- 2. Mobile 390x844 full-viewport 10-col TriPeaks + 3 tabs + 0px horizontal overflow ----
  const mob = await openTab(url + '?lang=zh-TW');
  watchErrors(mob.client, 'mobile');
  await mob.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await wait(700);

  const mInfo = await mob.client.eval(`(() => {
    const baseCards = [...document.querySelectorAll('#peaksStage .tp-slot')].filter(el => Number(el.dataset.idx) >= 18);
    const widths = baseCards.map(el => Math.round(el.getBoundingClientRect().width));
    const stageRect = document.getElementById('peaksStage')?.getBoundingClientRect();
    return {
      overflowTable: document.documentElement.scrollWidth - window.innerWidth,
      baseCount: widths.length,
      baseMinW: widths.length ? Math.min(...widths) : 0,
      stageRight: Math.round(stageRect?.right || 0),
      tabCount: document.querySelectorAll('.mobile-tabs .tab-btn').length
    };
  })()`);
  assert.equal(mInfo.baseCount, 10, 'Bottom row must have 10 cards');
  assert.equal(mInfo.tabCount, 3, 'Mobile must have 3 lightweight tabs');
  assert.ok(mInfo.overflowTable <= 0, `Mobile table overflow: ${mInfo.overflowTable}px`);
  assert.ok(mInfo.baseMinW >= 34, `Mobile 10-col cards too narrow: ${mInfo.baseMinW}px`);
  assert.ok(mInfo.stageRight <= 390, `Stage right exceeds 390px: ${mInfo.stageRight}`);

  // Tab switch preserves game state
  await mob.client.eval(`document.getElementById('stockBtn').click()`);
  await wait(120);
  await mob.client.eval(`document.getElementById('tabRecord').click()`);
  await wait(150);
  assert.ok((await mob.client.eval(`document.documentElement.scrollWidth - window.innerWidth`)) <= 0, 'Mobile record tab overflow');
  await mob.client.eval(`document.getElementById('tabEval').click()`);
  await wait(150);
  assert.ok((await mob.client.eval(`document.documentElement.scrollWidth - window.innerWidth`)) <= 0, 'Mobile eval tab overflow');
  await mob.client.eval(`document.getElementById('tabTable').click()`);
  await wait(150);
  assert.equal(await mob.client.eval(`window.TriPeaksApp.getState().moves`), 1, 'Tab switch must preserve moves');

  // Extreme RTL (ar) & German (de) zero overflow check on mobile
  for (const lang of ['de', 'ar']) {
    const lt = await openTab(url + '?lang=' + lang);
    watchErrors(lt.client, lang);
    await lt.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await wait(450);
    const ov = await lt.client.eval(`document.documentElement.scrollWidth - window.innerWidth`);
    assert.ok(ov <= 0, `Mobile ${lang} overflow: ${ov}px`);
    if (lang === 'ar') assert.equal(await lt.client.eval(`document.documentElement.dir`), 'rtl');
  }

  // Standalone offline.html via file://
  const offUrl = 'file:///' + join(rootDir, 'offline.html').replaceAll('\\', '/');
  const off = await openTab(offUrl);
  watchErrors(off.client, 'offline');
  await wait(500);
  assert.equal(await off.client.eval(`document.querySelectorAll('#peaksStage svg.pcard-svg').length`), 28);
  assert.equal(await off.client.eval(`document.getElementById('moreAppsLink')?.getAttribute('href')`), 'https://peterkuo.github.io/webApps/');
  assert.match(await off.client.eval(`document.getElementById('feedbackLink')?.getAttribute('href')`), /^https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?app=tripeaks-solitaire/);

  assert.equal(errors.length, 0, 'Browser errors:\n' + errors.join('\n'));
  console.log(`PASS e2e-edge: desktop(1280x800)=0px, mobile(390x844)=${mInfo.overflowTable}px (10cols=${mInfo.baseMinW}px, stageR=${mInfo.stageRight}, 3tabs), pz10-win(×12)=OK, qr-svg=${qrCheck.w}x${qrCheck.h}, wild/open/undo/fwd/io/deeplink/de/ar/offline=OK, errors=0`);
} catch (err) {
  console.error('FAIL e2e-edge:', err?.stack || err);
  process.exitCode = 1;
} finally {
  for (const c of openClients) c.close();
  try { proc.kill('SIGKILL'); } catch { /* ignore */ }
  try { server.closeAllConnections?.(); } catch { /* ignore */ }
  server.close();
  await wait(250);
  try { rmSync(userData, { recursive: true, force: true }); } catch { /* ignore */ }
}
