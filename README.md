# TriPeaks Solitaire Classic

- **Live site (after publish):** https://peterkuo.github.io/tripeaks-solitaire/
- **Public directory:** https://peterkuo.github.io/webApps/
- **Source repository:** https://github.com/peterkuo/tripeaks-solitaire

A minimalist, zero-dependency **TriPeaks Solitaire** web app. Chain unlocked cards **±1 rank** from the waste top card (with **A ↔ K wrap-around** ON by default) to sweep all three mountain peaks!

## Features

- **Classic 4-row 28-card Three Peaks + 24-card stock/waste**: 18 upper cards start face-down and flip open automatically once both cards beneath them are cleared. Exact 10-column symmetry on both desktop and 390×844 mobile portrait (`0px` horizontal overflow, ultra-legible compact card indices, 3 bottom tabs: `Table / Record / Eval`).
- **Combo streaks & peak bonuses**: Consecutive clears earn **+k** (`+1, +2, +3…`); drawing from stock resets the streak. Clearing a peak awards **+15** (final peak **+30** + **+5** per remaining stock card).
- **Guaranteed Winning Deals & rule variants** (`☰ Mode`):
  - **Winning Deals** (default, solver-verified real Fisher-Yates shuffles: 80 wrap seeds + 60 strict non-wrap seeds) vs pure random shuffle.
  - **A ↔ K Wrap-Around** (default ON) vs strict ±1 non-wrap.
  - **Open TriPeaks** (all 28 cards face-up pure strategy mode).
  - **Wild Card Rescue** (optional 1 wild card per deal to clear any unlocked card and keep your streak alive).
  - Full-chain rule sync encoded in `#deal=...&r=...`, `#daily=...&r=...`, `#puzzle=...`, and `TRIPEAKS-RECORD v1`.
- **Unlimited free Undo & Forward** (`↶ Undo │ ↷ Forward`), clickable Move Record jump, and **Replay Deal**.
- **Fair Lv.1–Lv.6 Hint Engine & CRN Solver (`◎ Eval`)**: Strictly zero-peek visibility isolation (never reads face-down tableau cards or stock order). Combines **Longest Visible Chain DFS** (Lv.4), **Fair CRN Rollouts** (Lv.5–6), and exact memoized solving when all cards are known. Shows top-3 moves, visible combo estimate, deadlock alerts, optional full-deck solver check, and **▶ Play 1 Step**.
- **10 classic combo & branching puzzles**: Includes verified trap puzzles (e.g., *Branch Choice Trap*, *Wrap-Around Bridge*, *Stock Timing Test*, *Wild Card Rescue*, and *Grand TriPeaks Crown* 12-card sweep), shareable via URL + QR code.
- **Save / Load records & standalone QR Share**: Export/download `TRIPEAKS-RECORD v1` `.txt` or paste to restore and replay step by step.
- **4 eye-friendly felt themes + 4-color suit mode**, cumulative local stats (separate for Wrap vs Strict), **18 languages**, and **Ctrl+S / ⌘S** standalone offline HTML.

## Add to Home Screen

- **iPhone / iPad (Safari):** Tap **Share → Add to Home Screen → Add**.
- **Android (Chrome):** Tap the **⋮** menu and choose **Install** or **Add to Home screen**, then follow the prompts.

## Updates & Offline Use

- **Browser tabs & public directory:** Check for updates automatically when opened online.
- **Installed home screen app:** Uses manual updates via **?** → **Check for updates and install**; updates apply on next launch.
- **Downloaded `offline.html` (`Ctrl+S` / `⌘S`):** Completely self-contained and fixed to its downloaded version (no automatic updates, no external network calls).

## Privacy & Casual Play

- Purely free, casual entertainment with virtual points only — no real money, deposits, or wagering.
- Game preferences, statistics, and saved sessions stay locally in your browser.
- Public GitHub Pages views are counted anonymously with GoatCounter (`https://taione.goatcounter.com/count`) using the fixed path `/tripeaks-solitaire/` only (no URL parameters, hashes, seeds, or offline visits).

## Author & License

I write under the pen name **TaiOne**, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

Licensed under the [MIT License](./LICENSE). © 2026 TaiOne.

## Development

```sh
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
