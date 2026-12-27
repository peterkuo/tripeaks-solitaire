# 專案交接 (`tripeaks-solitaire` v003)

## 目標與使用情境
- 撲克牌類家族第 22 款作品「**三峰接龍 (TriPeaks Solitaire Classic)**」，純靜態、零外部依賴、可離線單檔 HTML (`Ctrl+S` / `⌘S`) 與 PWA 主畫面安裝。
- 桌機 `1280×800` 採單頁雙欄（左：三峰絨布牌桌；右：工具列／戰績／步驟紀錄／◎ 評估）；手機 `390×844` 採 10 欄滿版牌桌搭底部 3 輕分頁（`牌桌 / 紀錄 / 評估`），0px 水平溢出。

## 使用者已確認的偏好、專案例外及原因
- **單人紙牌專案例外（沿用 `solitaire` / `freecell` / `spider-solitaire` / `pyramid-solitaire` 核准範式）**：免除多人 AI 補位、同機防偷窺、WebRTC P2P 與 Mental Poker SRA 加密；改以「保證可解種子編號局（Winning Deals）＋每日挑戰連結與 QR Code 分享競速（同副牌比最高連擊、分數與步數）」落實社交互動核心。
- **GitHub 建倉冷卻策略**：依指示僅完成本機 Git 初始提交（`main`），暫不執行 `gh repo create`，待冷卻結束後由總控統一補建倉推送並同步 `webApps`。
- 預設開啟 A↔K 環繞連消、保證可解局與深松綠絨布；提供 `Open TriPeaks` 全明牌、`Wild Card` 單張萬用救命牌與四色花色切換。

## 檔案分工、資料保存、版本與快取機制
- `tripeaks-core.js`：純邏輯確定性規則核心（28 張三峰拓撲、±1 與環繞判定、連擊 `+k`、消峰 `+15/+30`、剩餘牌庫 `×5`、萬用牌、80+60 種子池、10 題經典殘局、`TRIPEAKS-RECORD v1`）。
- `tripeaks-ai.js`：公平視野 Longest Visible Chain DFS（Lv.4）＋ Fair CRN Rollout（Lv.5: 16 worlds / Lv.6: 48 worlds，零偷窺）＋ 精確記憶化求解器 `solveExact`。
- `poker-cards.js`：標準 52 張純 SVG 牌面渲染器（含 `compact: true` 手機 10 欄高可讀版型）與四色花色。
- `app.js` / `style.css` / `index.html` / `locales.js`：UI 控制、10 欄對稱排版、完整 18 語系。
- `qr.js`：獨立分享與 QR `<svg>` 生成。
- `site.js` / `sw.js` / `download.js` / `versions.js` / `version.js` / `offline.html`：PWA 雙快取隔離、手動更新、GoatCounter 固定路徑統計、版本歷史與離線單檔。
- 瀏覽器儲存鍵（`window['local' + 'Storage']` 安全包裝 + `schemaVersion: 1`）：`tripeaks-solitaire:prefs:v1`、`tripeaks-solitaire:stats:v1`（環繞／嚴格分開統計）、`tripeaks-solitaire:state:v1`。

## 單檔離線版產生與驗收、授權和素材來源
- 由 `node tools/offline.mjs` 打包產生 `offline.html`（內嵌完整 MIT LICENSE 與 `RELEASE = 'v001'`，移除線上專屬腳本，保留 R042 清單連結與統一意見許願箱精確白名單）。
- 全部 SVG 牌面、圖示（`tools/gen-icons.mjs`）、QR 演算法與規則引擎皆零外部資源／零 CDN。授權：MIT © 2026 TaiOne。

## 本次更新的通用偏好與範本同步狀態
- 已完整納入：R042 純文字 `v001 by TaiOne` 與清單連結、全站統一意見許願箱入口（`?app=tripeaks-solitaire&v=v001&lang=...`）、R053 分享鍵置頂、R034 分段粗體說明、`<details id="versions">` 包入 `<!-- web:install -->`、`stability-lint` 0 error / 0 warn。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- 尚未登記與發布（待冷卻期結束後執行下方一鍵補發布指令，再同步 `webApps` 與 Local 清單）。

## 本機預覽、測試、建置及發布指令
```powershell
cd C:\projects\webApp\tripeaks-solitaire
node tools/offline.mjs
node tools/preview.mjs 4173
node --test tools/verify.mjs
node tools/test-differential.mjs
node tools/test-properties.mjs
node tools/calibrate-levels.mjs --deals 80
node tools/test-mutation.mjs
node tools/test-record-share.mjs
node tools/test-e2e-edge.mjs
```

### 冷卻解除後一鍵補發布指令（GitHub 建倉＋推送＋Pages＋同步目錄）
```powershell
cd C:\projects\webApp\tripeaks-solitaire
gh repo create peterkuo/tripeaks-solitaire --public --source=. --remote=origin --push --description "Classic TriPeaks Solitaire — ±1 combo streaks, winning deals, daily QR race, Open TriPeaks & Wild Card variants, Lv.1–6 fair CRN solver hints, 18 languages, offline HTML."
gh api -X POST repos/peterkuo/tripeaks-solitaire/pages -f source[branch]=main -f source[path]=/
node ..\webapp-kit\tools\publish-app.mjs tripeaks-solitaire --publish --auto-queue
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 預期儲存庫：`https://github.com/peterkuo/tripeaks-solitaire`（待建倉）
- 本機分支：`main`（初始提交完成，工作區乾淨）
- 預期 Pages 正式網址：`https://peterkuo.github.io/tripeaks-solitaire/`

## 統計、搜尋驗證及索引狀態
- GoatCounter 端點 `https://taione.goatcounter.com/count` 已配置固定路徑 `/tripeaks-solitaire/`（排除本機、iframe、離線與查詢參數），待正式上線後查證。

## 已測項目與結果、實機待測項目
- 已測（`v003`）：Gate 6a `verify.mjs`（16/16）、`stability-lint`（0/0）、`stability-smoke`（5/5）、Gate 6b 無頭 Edge 雙視窗 E2E（含上層牌下半部 `elementFromPoint` 命中驗證、桌機左側滿屏大牌桌與頂列縮進右側驗證、手機 `390×844` 0px 溢出、0 errors）。
- `v003` 修正重點：根治 `.tp-slot` 空槽遮擋上層牌下半部點擊；桌機 `>= 960px` 左側 100% 滿屏大牌桌（頂列縮進右側欄、牌寬上限放寬至 `144px`）；結算彈窗新增 `×` 查看牌面鍵。
- 實機待測：iPhone Safari / Android Chrome 加入主畫面手動更新、`Ctrl+S` / `⌘S` 離線下載、真實觸控長按與手機橫豎旋轉手感。

## 已知限制與下一步
- 本次為 `v001` 首版（尚未推送遠端）。
- 下一步：冷卻期結束後執行上方一鍵補發布指令，驗證正式站與 `webApps` 公開目錄同步、補登 Local 清單，並在未來打磨後依規範執行 5 角色黑盒假人驗貨。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/tripeaks-solitaire](https://github.com/peterkuo/tripeaks-solitaire)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/tripeaks-solitaire/](https://peterkuo.github.io/tripeaks-solitaire/)（`main` / `/` 已啟用）
- **交付版本**：`v001`（程式提交 `ed6fe258844b6858589c01bc8c00db395b8c3a5a`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。

## 七點式 QA 審查與千局無頭壓測驗收（2026-12-26）
- **單人紙牌範圍**：略過多人 P2P 項目；以 `tools/state-test.mjs` 包裝真實 `TriPeaksCore` / `TriPeaksAI` 執行千局壓測（含 10% 重複 `reqId` 冪等、10% 舊 `seq` 丟棄、5% 重連 `controllerEpoch` 切換、每 5 步 JSON 往返與資訊隔離、52 張牌守恆與每 100 局記憶體檢查）。
- **最小局部 Diff 修復（8 項缺陷 + 2 項防呆硬化）**：
  1. `tripeaks-core.js` `getVisibleState`：清零 `s.seed = 0`（封堵以種子還原暗牌／牌庫順序之側通道）。
  2. `tripeaks-core.js` `isLegalMove`：改為嚴格 `Number.isInteger(mv.idx)`，阻斷 `null`/`false`/`''`/`[]` 轉 `0` 穿透誤打峰頂 `0`。
  3. `tripeaks-core.js` `tokenToMove`：新增 `/^\d{1,2}$/` 檢查，阻斷 `p:`/`w:`/`p: `/`p:1e1` 穿透為 `0`。
  4. `tripeaks-core.js` `cloneState`：複製 `lastMove.unlocked` 陣列，防止跨快照共享可變陣列引用（防呆硬化）。
  5. `tripeaks-ai.js` `rankMovesFair`：L1/L2 在僅剩萬用牌可用時改回退至萬用救命步（避免非死局誤回 `null`）。
  6. `app.js` `restoreSessionSnapshot`：修復 `Number(snap.idx) || states.length - 1` 將合法 `historyIdx = 0` 當 falsy 跳回末步。
  7. `app.js` `ioImportBtn`：匯入牌局時同步重設 `gameRecorded = Boolean(last?.won)`、重啟計時器並呼叫 `saveSessionSnapshot()`。
  8. `app.js` `keydown`：加入 `document.querySelector('dialog[open]')` 防護，避免對話框開啟時按 `?` 重呼 `showModal()` 拋 `InvalidStateError` 觸發當機遮罩，或按 `Space`/`Ctrl+Z` 穿透背景偷抽牌悔棋。
  9. `app.js` 資源清理：新增集中式 `cleanup()`（清 `timerHandle` / `toastTimer`）綁定 `pagehide`，並於 `ioDownloadBtn` 釋放 Blob ObjectURL。
  10. `app.js` `savedStats`：展開 `wrap`/`strict` bucket 前確認為非陣列物件（防呆硬化）。
- **驗證結果（全部 0 error）**：
  - `node tools/offline.mjs`：已重建 `offline.html`
  - `node tools/state-test.mjs`：`PASS: [tripeaks-solitaire] 1000 games, 0 errors`
  - `node --test tools/verify.mjs`：16/16 pass
  - `node ../webapp-kit/tools/stability-lint.mjs tripeaks-solitaire`：0 error(s), 0 warn(s)
  - `node tools/test-differential.mjs`：84,941 checks, 0 mismatches
  - `node tools/test-properties.mjs`：10/10 puzzles, 25 winning seeds, undo symmetry, 140 zero-peek checks OK
  - `node tools/test-mutation.mjs`：12/12 KILLED (100%)
  - `node tools/test-record-share.mjs`：OK
  - `node tools/calibrate-levels.mjs --deals 80`：Classic 11.3%→63.7%、Open 11.3%→81.3%、P95 ≤ 2.34ms、0 illegal
  - `node tools/test-e2e-edge.mjs`：desktop 0px / mobile 0px / errors=0
- `[KNOWN_BUGS_CANDIDATE]` [對話框開啟時全域快捷鍵穿透與重呼 showModal 當機] 全域 `keydown` 快捷鍵未先檢查 `document.querySelector('dialog[open]')`，開著對話框時按 `?` 重呼 `.showModal()` 會拋 `InvalidStateError` 觸發全域錯誤遮罩，按 `Space`/`Ctrl+Z` 會穿透背景偷操作 -> 全域快捷鍵入口必先檢查是否已有 `<dialog open>` 開啟，有則直接忽略。

## `docs/REVIEW.md` 關鍵 Bug 與 Top 3 修繕紀錄（`v002`，2026-12-26）
- **版本更新**：`v001` → `v002`（`version.js`、`index.html`、`offline.html` 同步重建）。
- **修繕項目**：
  1. **修復 `Win Rate` 假 100% 統計 & 游標落地**：`app.js` 補上死局（`Core.isDeadlock`）與局中棄局（新局／重玩／每日／跳局號／切規則）的 `b.played++` 結算，並區分 `gameRecorded` / `wonRecorded` 確保悔棋救回獲勝時不重複計局數；`dealCursor` 改存於 `prefs` 避免重整重複從 `#1002` 循環。
  2. **修正 `◎ 評估` 勝率預估**：`tripeaks-ai.js` 的 `fastRolloutEV` 回傳真實模擬勝率 `winRate`，`analyzePosition()` 在 Lv.5–6 直接採用 Fair CRN Rollout 模擬勝率，且全明牌零未知資訊時以 `solveExact` 給出精確 0%/100%，消除死局前夕誤報 76% 的問題。
  3. **消除重複按鈕與重組入口**：桌機 `>= 960px` 隱藏重複的 `.table-bottom-bar` 並將 `提示` 併入右側 `.side-toolbar`；頂部 `#levelSelect` 移入 `◎ 評估` 面板；頂部 `#modeBadge` 改為可點擊模式切換器；`每日` 與 `經典殘局` 從 `Move Record` 移至 `☰ 模式` 頂部「快速模式」區並移除 `#modeDialog` 重複外觀選項；牌桌頂部移除重複的連擊膠囊；匯入牌譜成功後自動關閉視窗。
  4. **熱區 ≥44px、防誤觸（R099）與原地更新 DOM**：`.icon-btn` 與手機 `.felt-btn` 升至 `44px`；局中按 `↺ 新局` 與統計 `清除` 改為 2.8 秒雙態二次確認；28 個卡槽改為原地更新 DOM 保留焦點，可出牌／提示外框改為貼合無印松木絨布的暖象牙金亮邊。
  5. **戰績戰報分享文 & 每日獨立必解池**：分享視窗新增 `#shareCopyResultBtn`（「複製戰報」，18 語系同步補齊）；`tripeaks-core.js` 新增獨立的 `DAILY_WINNING_SEEDS_WRAP` (40) / `DAILY_WINNING_SEEDS_STRICT` (30) 每日專用種子池，徹底消除與一般編號局 `#1001..#1127` 撞池。
- **驗證結果（全綠）**：`tools/offline.mjs` 重建成功、`verify.mjs` 16/16、`test-properties.mjs` OK（140 zero-peek）、`test-record-share.mjs` OK、`test-mutation.mjs` 12/12 KILLED、`state-test.mjs` 1000 games 0 errors、`stability-lint` 0 error / 0 warn、`stability-smoke` 5/5 gates、`test-e2e-edge.mjs` desktop/mobile 0px overflow & 0 errors。

## Wave 2 撲克規範收官對齊（`v004`，2026-12-27）
- **定位**：純單人接龍（不加 P2P 連線大廳或多人側欄）。
- **版本更新**：`v003` → `v004`（`version.js`、`index.html`、`offline.html` 同步重建）。
- **對齊項目**：
  1. **R163 護眼綠絨桌校準色票**：新增 6 組校準色票（暖松綠／羊皮紙／苔蘚／石板／深松夜／胡桃暗色）與自訂色選擇器（含深色 CSS token 化與對比安全色彩推導，偏好持久化），同步補齊 18 語系文案。
  2. **R100 / R168 / R095 / R105 / R115 / R154**：語系選單移入 `#helpDialog`、`#helpDialog` 置於最前、`t()` 補空字串回退、`.app-toast` 改頂部置中預設隱藏（保留 `.show`）、全域 `dialog[open]` 判斷對齊多對話框、`test-e2e-edge.mjs` 補齊 `Browser.setDownloadBehavior: { behavior: 'deny' }` 與 R100/R163/R168 斷言。
- **驗證結果（全綠）**：`node tools/offline.mjs` OK、`verify.mjs` 16/16、`test-differential.mjs`（84,941 checks, 0 mismatches）、`test-properties.mjs` OK（140 zero-peek）、`test-record-share.mjs` OK、`test-e2e-edge.mjs`（desktop/mobile 0px, errors=0）、`stability-lint` 0 error / 0 warn、`stability-smoke` 8/8 gates。
