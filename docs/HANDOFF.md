# 專案交接 (`tripeaks-solitaire` v001)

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
- 已測：Gate 1 差分（84,941 checks）、Gate 2 不變量／10 題庫／140 zero-peek、Gate 3 L1–L6 單調校準（Classic 11.3%→63.7%、Open 11.3%→81.3%、P95 ≤ 2.07ms）、Gate 4 突變測試（12/12 KILLED）、Gate 5 種子／每日／牌譜／篡改防護、Gate 6a `verify.mjs`（16/16）、`stability-lint`（0/0）、`stability-smoke`（5/5）、Gate 6b 無頭 Edge 雙視窗 E2E（desktop 0px, mobile 0px / 10cols=35px / stageR=379 / pz10 ×12 / qr-svg 184×184 / errors=0）。
- 實機待測：iPhone Safari / Android Chrome 加入主畫面手動更新、`Ctrl+S` / `⌘S` 離線下載、真實觸控長按與手機橫豎旋轉手感。

## 已知限制與下一步
- 本次為 `v001` 首版（尚未推送遠端）。
- 下一步：冷卻期結束後執行上方一鍵補發布指令，驗證正式站與 `webApps` 公開目錄同步、補登 Local 清單，並在未來打磨後依規範執行 5 角色黑盒假人驗貨。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/tripeaks-solitaire](https://github.com/peterkuo/tripeaks-solitaire)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/tripeaks-solitaire/](https://peterkuo.github.io/tripeaks-solitaire/)（`main` / `/` 已啟用）
- **交付版本**：`v001`（程式提交 `ed6fe258844b6858589c01bc8c00db395b8c3a5a`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。
