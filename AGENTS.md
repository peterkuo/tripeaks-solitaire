# TriPeaks Solitaire Classic (`tripeaks-solitaire`) 專案規範

本專案遵循 `C:\projects\AGENTS.md`、`C:\projects\webApp\AGENTS.md`、`C:\projects\webApp\webapp-kit\AGENTS.md` 與 `C:\projects\webApp\webapp-kit\docs\POKER-GAME-SPEC.md`。

## 專案例外（單人紙牌核准範式）

比照 `solitaire` / `freecell` / `spider-solitaire` / `pyramid-solitaire` 已核准之單人紙牌例外：

- 免除「多人 AI 補位、同機傳玩防偷窺、線上 WebRTC P2P 與 Mental Poker SRA 加密」。
- 改以「**保證可解種子編號局（Winning Deals）＋ 每日挑戰連結與 QR Code 分享競速（同副牌比最高連擊、分數與步數）**」落實社交互動與分享核心。

## 常用指令

- 重建離線單檔：`node tools/offline.mjs`
- 本機預覽準備：`node tools/prepare-preview.mjs`
- 啟動預覽伺服器：`node tools/preview.mjs 4173`
- 6 道品質驗收：
  - Gate 1 差分驗證：`node tools/test-differential.mjs`
  - Gate 2 不變量與零偷窺：`node tools/test-properties.mjs`
  - Gate 3 分級校準：`node tools/calibrate-levels.mjs --deals 80`
  - Gate 4 定向突變：`node tools/test-mutation.mjs`
  - Gate 5 種子／牌譜／分享：`node tools/test-record-share.mjs`
  - Gate 6 靜態與實機驗證：`node --test tools/verify.mjs`、`node ../webapp-kit/tools/stability-lint.mjs tripeaks-solitaire`、`node ../webapp-kit/tools/stability-smoke.mjs tripeaks-solitaire --no-slot`、`node tools/test-e2e-edge.mjs`
- 發布（冷卻解除並建倉後）：`node tools/publish.mjs`
