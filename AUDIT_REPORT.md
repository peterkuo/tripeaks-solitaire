# TriPeaks Solitaire Classic (`tripeaks-solitaire` v001) — 6 道品質驗收報告

- **驗收日期**：2026-12-25
- **版本**：`v001`（本機初始提交，暫緩 `gh repo create` 遵守 GitHub 建倉冷卻策略）
- **專案例外**：沿用 `solitaire` / `freecell` / `spider-solitaire` / `pyramid-solitaire` 已核准之單人紙牌例外（免除多人 AI 補位、同機防偷窺、WebRTC P2P 與 Mental Poker SRA 加密；改以保證可解種子局＋每日挑戰連結與 QR 競速落實社交互動）。

## 驗收總表

| 閘門 | 指令／工具 | 結果 | 關鍵證據 |
| --- | --- | --- | --- |
| Gate 1 獨立差分驗證 | `node tools/test-differential.mjs` | **PASS** | 300 副牌 × 4 組規則變體，**84,941 checks，0 mismatches** |
| Gate 2 不變量／題庫／零偷窺 | `node tools/test-properties.mjs` | **PASS** | 10/10 經典題庫 52 張守恆且 solver 證實可解（`pz1` 陷阱、`pz2` 必環繞、`pz6` 不可首抽、`pz7` 必萬用皆驗證）；25 副可解種子池驗證；原子 Undo/Forward 對稱；**140 次 zero-peek 隔離檢查零外洩** |
| Gate 3 L1–L6 分級校準 | `node tools/calibrate-levels.mjs --deals 80` | **PASS** | Classic 暗牌與 Open 全明牌雙模式皆嚴格單調遞增、零非法移動、P95 遠低於門檻（見下表） |
| Gate 4 定向突變測試 | `node tools/test-mutation.mjs` | **PASS** | **12/12 KILLED (100%)** |
| Gate 5 種子／每日／分享／牌譜 | `node tools/test-record-share.mjs` | **PASS** | 種子可重現、每日挑戰一致、`#deal/#daily/#puzzle` + `r=` 全鏈路規則同步、惡意輸入防呆、`TRIPEAKS-RECORD v1` 匯出匯入與 FNV-1a 防竄改全過 |
| Gate 6a 靜態規範與快取 | `node --test tools/verify.mjs` | **PASS** | **16/16 pass**（18 語系、無重複 id、禁用重做/讓子/`location.reload`/CDN、R042＋許願箱精確白名單、SW 本地快取、歷史版本、GoatCounter 隔離、QR 呼叫規範、JS 語法） |
| Gate 6b 穩定性快篩 | `stability-lint.mjs` / `stability-smoke.mjs --no-slot` | **PASS** | `stability-lint`: **0 error(s), 0 warn(s)**；`stability-smoke`: **5/5 gates** |
| Gate 6c 實機無頭 Edge E2E | `node tools/test-e2e-edge.mjs` | **PASS** | desktop(`1280×800`)=**0px**、mobile(`390×844`)=**0px**（10 欄=`35px`, `stageR=379`, 3 分頁保留步數）、`pz10-win(×12)`=OK、`qr-svg=184×184`、wild/open/undo/fwd/io/deeplink/`de`/`ar`(RTL)/`offline.html`(`file://`)=OK、**errors=0** |

## Gate 3：L1–L6 校準數據（Winning Deals, `n=80`, `wrap=true`）

### 經典暗牌模式（`open=false`）
| 等級 | 勝場／勝率 | 平均消牌 | 平均最高連擊 | 平均得分 | 非法步 | P95 耗時 |
| --- | --- | --- | --- | --- | --- | --- |
| L1 | 9/80 (11.3%) | 23.60/28 | 5.25 | 68.1 | 0 | 0.01ms |
| L2 | 38/80 (47.5%) | 26.70/28 | 6.49 | 114.1 | 0 | 0.00ms |
| L3 | 46/80 (57.5%) | 27.11/28 | 6.89 | 127.5 | 0 | 0.01ms |
| L4 | 47/80 (58.8%) | 27.19/28 | 7.53 | 132.9 | 0 | 0.02ms |
| L5 (CRN 16w) | 49/80 (61.3%) | 26.94/28 | 6.72 | 122.9 | 0 | 0.81ms |
| L6 (CRN 48w) | 51/80 (63.7%) | 27.35/28 | 7.33 | 132.1 | 0 | 2.07ms |

### 全明牌策略模式（`open=true`）
| 等級 | 勝場／勝率 | 平均消牌 | 平均最高連擊 | 平均得分 | 非法步 | P95 耗時 |
| --- | --- | --- | --- | --- | --- | --- |
| L1 | 9/80 (11.3%) | 23.60/28 | 5.25 | 68.1 | 0 | 0.00ms |
| L2 | 38/80 (47.5%) | 26.70/28 | 6.49 | 114.1 | 0 | 0.00ms |
| L3 | 46/80 (57.5%) | 27.11/28 | 6.89 | 127.5 | 0 | 0.00ms |
| L4 | 47/80 (58.8%) | 26.86/28 | 7.99 | 137.4 | 0 | 0.03ms |
| L5 (CRN 16w) | 65/80 (81.3%) | 27.59/28 | 7.75 | 146.5 | 0 | 0.66ms |
| L6 (CRN 48w) | 65/80 (81.3%) | 27.65/28 | 7.97 | 157.3 | 0 | 1.91ms |

## 未驗／待實機項目
- 實體 iPhone Safari / Android Chrome 之主畫面獨立安裝、手動更新、`Ctrl+S` / `⌘S` 離線單檔下載、真實觸控連消手感。
- GitHub 遠端建倉、Pages 部署、GoatCounter 實站入帳與 `webApps` 公開目錄同步（待冷卻解除後執行 `docs/HANDOFF.md` 內的一鍵補發布指令）。
