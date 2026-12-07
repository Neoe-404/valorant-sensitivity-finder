# UI Redesign Screenshots

Taken 2026-12-07 with Playwright (chromium headless shell) against the
static export (`GITHUB_PAGES=true npm run build`, served locally).
Desktop 1440×900, mobile 390×844.

- `01-home-desktop.png` — full home page (hero, steps, demo bento, why).
- `02-home-mobile.png` — home hero on mobile.
- `03-setup-desktop.png`, `04-setup-mobile.png` — setup form.
- `05-test-ready-desktop.png` — test page, calibration ReadyOverlay
  (settings seeded in localStorage; no pointer lock in headless mode).
- `06-results-empty-desktop.png` — results page with no saved result.
- `07-history-empty-desktop.png`, `08-history-empty-mobile.png` —
  history empty state.
- `09-home-demo-desktop.png` — home demo bento close-up.
- `10-home-why-desktop.png` — home "why not copy pros" section.
- `11-results-populated-desktop.png` — results page with a SEEDED
  snapshot/history record (synthetic data, localStorage only, never
  committed). Note: the analysis panel shows one item because
  `analyzeResult` recomputes analysis from the seeded snapshot.
- `12-history-populated-desktop.png` — history with the same seeded record.

No real user data was used; the seeded record existed only in the
headless browser's localStorage.
