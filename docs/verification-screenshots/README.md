# Interactive Verification Screenshots

Taken 2026-12-07 with headless Chromium (Playwright, `playwright-core` +
cached Chromium build) against the static export
(`GITHUB_PAGES=true npm run build`, served locally on 127.0.0.1:8471).
Desktop 1440×900, mobile 390×844. Reproducible via
`scripts/verify-interactive.cjs` (needs `playwright-core` and a Chromium
build; paths at the top of that file are machine-specific).

- `v01-home-desktop.png` — home page, full page.
- `v02-setup-desktop.png` — setup form.
- `v03-test-ready.png` — test page, calibration ReadyOverlay.
- `v04-test-debug.png` — same, with `?debug=true` debug panel.
- `v05-test-locked.png` — calibration running under pointer lock
  (headless: adjusted input, hence the "普通鼠标锁定" warning banner;
  virtualX moved 720.0 → 756.3 on synthetic mouse movement).
- `v06-test-paused.png` — Esc pause overlay ("测试已暂停").
- `v07-test-resumed.png` — running again after "恢复测试".
- `v08-confirm-dialog.png` — exit confirm dialog (cancel focused).
- `v09-results-seeded.png` — results page with a SEEDED snapshot
  (synthetic data only, localStorage, never committed; recommendation
  0.320, 5 candidates, recomputed analysis + radar).
- `v10-history-seeded.png` — history page with the same seeded record.
- `v11-touch-blocked.png` — touch-only emulation (iPhone UA, 390px):
  pointer-block page.
- `v12-touch-override.png` — after "我有鼠标，继续测试": ReadyOverlay.
- `v13-home-mobile.png`, `v14-setup-mobile.png`,
  `v15-results-mobile.png` — 390px layouts, no horizontal overflow
  (scrollWidth 390 on all three).

No real user data was used; the seeded record existed only in the
headless browser's localStorage.

## What headless could NOT verify

See `VERIFICATION_CHECKLIST.md` in the repo root: real-mouse pointer
lock feel, physical-Esc behaviour, real touch-laptop media queries,
screen-reader behaviour, and the raw-input (unadjustedMovement) path —
headless Chromium does not support raw input, so every headless lock
here used the adjusted fallback (the path fixed in commit `f4d0f8c`).
