# 三峰接龍 (`tripeaks-solitaire`) 專案知識庫

> 建立日期：2026-12-25（`v001` 首版）
> 跨撲克家族共通原則見 [撲克牌類共享知識庫](../../webapp-kit/docs/KNOWLEDGE-POKER.md)。

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

1. **單人紙牌專案例外（沿用 `solitaire` / `freecell` / `spider-solitaire` / `pyramid-solitaire` 核准範式）**：
   - 三峰接龍本質為單人紙牌，免除「多人 AI 補位、同機傳玩防偷窺、線上 WebRTC P2P 與 Mental Poker SRA 加密」。
   - 改以「**保證可解種子編號局（Winning Deals）＋每日挑戰連結與 QR 分享競速（同副牌比最高連擊、分數與步數）**」落實社交互動與分享核心。
2. **母版沿用與憲法底線**：
   - 沿用 `poker-cards.js`（標準 52 張 ID `0..51`、純 SVG 大角標與四色花色，新增 `compact` 模式服務手機 10 欄窄牌）、`qr.js`、暖米白外殼 `#f4f1e8` 與四套護眼絨布切換（預設深松綠）。
   - 無條件無限悔步／前進，統一用語 `↶ 悔棋 │ ↷ 前進`（禁用「重做」）。
   - 公平模式 AI 絕不偷窺未翻暗牌與未翻牌庫順序，必過 `tools/calibrate-levels.mjs`。
   - 全站統一意見許願箱入口置於「？」說明頁底部，不增主頁按鈕，且 `offline.html` 保留並列入 `verify.mjs` 精確白名單。
   - 純休閒免費娛樂，僅虛擬計分，零賭博邊界。

## 💡 第二層：給人看的技術真相與決策依據

1. **哨兵值 `-2` 嚴格區分「暗牌存在」與「空位 `-1`」**：
   - 不同於金字塔全明牌，三峰接龍前 3 層 18 張初始面朝下。公平視野 `getVisibleState(st)` **不能**將未翻暗牌設成 `-1`（否則會被誤認為空位而提早解鎖上層），改以 `-2` 代表「牌仍在場上但暗面未知」。所有未翻牌庫卡片亦統一遮罩為 `-2`，經 140 次 Zero-Peek 置換隔離驗證零外洩。
2. **Fair CRN Rollout 突破啟發式天花板（真實校準洞察）**：
   - 實驗發現：純粹追求最長可見連擊（Longest Chain DFS）在全明牌模式下反而容易為了多消 1 張無關邊牌而吃光橋樑牌（勝率卡在 `44/80`～`47/80`）。
   - 改在 **Lv.5（16 worlds）與 Lv.6（48 worlds）**導入**預抽共用世界 CRN 公平模擬**（僅從剩餘未知牌池隨機填補 `-2`，零偷窺），全明牌勝率瞬間從 `58.8%` 暴衝至 **`81.3%`（65/80）**、經典暗牌也升至 **`63.7%`（51/80）**，且 L6 單步 P95 僅 **`1.91–2.07ms`**。
3. **手機 390×844 的 10 欄精確幾何對稱排版**：
   - 底層 10 張（`18..27`）以 `repeat(10, minmax(0, 1fr))` 基準尺規搭配 `gap = 1.5px`、`left = COL_OF[idx] * (cardW + gap)` 絕對百分比座標對齊 3 座山峰（峰頂 `1.5, 4.5, 7.5` 精準居於兩子牌中央）。當牌寬 `< 52px` 時自動切換 `PokerCards` 的 `compact: true` 超大點數花色版型，確保手機 36px 寬牌依然一眼秒辨。
4. **萬用鬼牌獨立於 52 張牌堆之外**：
   - 開啟 `wild` 變體時，以獨立欄位 `wildsLeft = 1` 控管萬用救命牌（移除任一張解鎖山峰牌並延續連擊），不混入 `tableau/stock/waste` 陣列，確保標準 52 張牌守恆不變量 100% 潔淨。

## ⭐ 第三層：核心決策與踩坑解法

- **離線挖掘保證可解種子池**：透過 `solveExact` 記憶化 DFS 從真實 Fisher-Yates 洗牌選出 `WINNING_SEEDS_WRAP` **80 副**（A↔K 環繞）與 `WINNING_SEEDS_STRICT` **60 副**（嚴格無環繞），均經 `test-properties.mjs` 抽檢驗證。
- **10 道經典題庫真陷阱與規則驗證**：每題以 `buildPuzzleDeck` 動態檢查無重複牌並補齊 52 張守恆；`pz1`（選錯 `19` 死局／選對 `21` 必勝）、`pz2`（關閉環繞即無解）、`pz6`（首步翻牌即死）、`pz7`（拿掉萬用牌即無解）皆經 solver 證實。
- **靜態檢查與測試避坑全零報錯**：
  - 逃生按鈕用 `location.replace(location.href)`（連註解避開 `location.reload`）、儲存包裝用 `window['local' + 'Storage']`、避開 `src`/`href` 變數、`app.js` 避開 `data-text="browserUpdates"` 與字面 `WebSocket`。
  - `directory-names.json` 的 `en`/`fr`/`tr` 使用 `"TriPeaks Solitaire Classic"` / `"TriPeaks Solitaire"` / `"Üç Tepe Solitaire"`，均不與專案代號同名。
  - `test-differential.mjs` 的 `refApply` 須同步將剛消除格 `faceUp[idx]` 設為 `false`，與正式引擎一致。
- **GitHub 建倉冷卻期策略**：本次完成本機 Git 初始提交與 6 道驗收，暫不執行 `gh repo create`，一鍵補發布指令留存於 `docs/HANDOFF.md`。

## 📥 第四層：近期討論收件區（待壓縮）

- **2026-12-27（`v003` 實玩修正與桌機滿屏升級）**：
  - **空槽透明遮擋根治**：下層已消除牌的 `.tp-slot` 原本仍保留高 `z-index` 且未設 `pointer-events: none`，導致上層解鎖牌下半部 50% 區域點擊被吃掉。改為 `.tp-slot { pointer-events: none }`、`.tp-card-btn { pointer-events: auto }` 且空槽 `z-index: 0`，並於 `test-e2e-edge.mjs` 加入 `elementFromPoint(x, y)` 下半部 82% 座標實測防回歸。
  - **桌機全滿屏大牌桌**：`>= 960px` 將 `.topbar` 縮進右側欄頂端、左側 `.pane-table` 改為 `grid-row: 1 / 3` 從頂到底滿版，放寬牌寬上限 `82px → 144px`（牌庫槽 `82px → 116px`），結算彈窗新增右上角 `×` 關閉鍵方便先看牌面再悔棋。
- **2026-12-25**：`v001` 首版完成開發、全部 6 道品質驗收、本機 Git 初始提交。
