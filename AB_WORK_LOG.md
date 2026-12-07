# A/B Verification Work Log

Branch: `feature/ab-verification` (from `ui/redesign` @ `87cc877`).
Goal: verify the app in a real browser first, then build the blinded
A/B retest (Step 2), then forward raw mouse increments to
Flick/Calibration with threshold recalibration (Step 3). Never push to
main; never push to origin unless a plain `git push` works without
credentials.

## Step 1 — Real-browser verification (2026-12-07)

### Baseline (before any change)

- `npm run check`: PASS — lint + typecheck + 342 unit tests (22 files).
- `GITHUB_PAGES=true npm run build`: PASS — 7/7 static pages.
- `npm run bundle-size`: PASS — 1192.1 KiB total, within budget.

### What was done

- Interactive Playwright pass (headless Chromium, `playwright-core` +
  cached Chromium build) against the prod export served locally on
  `127.0.0.1:8471` under the `/valorant-sensitivity-finder` basePath.
  Harness: `scripts/verify-interactive.cjs` (33 checks, run twice).
  Screenshots: `docs/verification-screenshots/` (`v01`–`v15`) +
  `README.md` there. Manual checklist:
  `VERIFICATION_CHECKLIST.md`.
- Flows covered: home → setup → test-ready → pointer lock →
  mouse-movement → HUD → Esc pause/resume → confirm dialogs
  (Esc/focus) → exit; touch-only block page + "我有鼠标，继续测试"
  override (+ reload persistence); `/test?debug=true` debug panel;
  CSP meta in live DOM; 390px responsive (home/setup/results, no
  horizontal overflow); results + history with a seeded synthetic
  snapshot in localStorage (synthetic data only, never real user data);
  404 page; console-error / failed-request audit.

### Check / build results (after fix)

- `npm run check`: PASS — 343 tests (22 files), +1 new regression test.
- `GITHUB_PAGES=true npm run build`: PASS.
- `npm run bundle-size`: PASS.
- Playwright: **33/33 checks pass, twice in a row.** Pointer lock
  probe: 4/4 locks in ~300 ms (was 0/4 before the fix).

### Bugs found and fixed

1. **Pointer-lock fallback killed by a late raw-input error event**
   (commit `f4d0f8c`, one fix, one commit).
   - Before: `acquirePointerLock` tried raw input first
     (`unadjustedMovement: true`); when the browser rejected it, the
     raw request's `pointerlockerror` event could arrive _after_ the
     adjusted fallback attempt had already attached its own document
     listeners. The fallback mistook the stale error for its own
     failure, returned `null`, and `usePointerLock` released a lock
     the browser had just granted. Symptom in headless Chromium:
     "指针锁定失败，测试尚未开始" on every start (0/4 attempts;
     first full run passed once by race luck). Any environment
     without raw input hits this (headless, some Linux setups, VMs);
     desktop Chrome with raw input takes the raw path and never
     triggers it.
   - After: `lib/pointer-lock.ts` yields one macrotask
     (`setTimeout(0)`) between the failed raw attempt and the
     adjusted attempt, so the stale error dispatches while no
     attempt listeners are attached and is dropped. Transient
     activation lasts ~5 s, so the 0 ms wait does not affect the
     lock. Lock now succeeds 4/4 in ~300 ms in headless.
   - Tests: new regression test in `tests/pointer-lock.test.ts`
     ("does not let a late raw-input error kill the adjusted
     fallback") — verified it **fails on the old code** (1 failed / 10) and **passes with the fix** (10/10). No scoring, sensitivity
     math, or test items touched.
   - No other bugs found. Two local-only artefacts noted, not fixed
     (no production impact): absolute `favicon.svg` URL is CSP-blocked
     when the export is served from a non-production origin (on
     `neoe-404.github.io` it is `'self'`), and Chrome then 404s on
     `/favicon.ico`; `ERR_ABORTED` document requests are Playwright
     navigation supersedes.

### Test expectations changed

- `tests/pointer-lock.test.ts`: 9 → 10 tests (one new regression test
  above). No other test expectations changed.
- Verification harness expectations corrected during the run (harness
  bugs, not app bugs): the Esc-dialog check now expects the pause
  overlay to _remain_ (the test was already paused when the dialog
  opened); the results-analysis check now looks for the "表现分析"
  section heading, because the results page recomputes analysis from
  the snapshot instead of showing seeded text.

### Files changed

- `lib/pointer-lock.ts` — macrotask flush between raw and adjusted
  attempts (+ comment).
- `tests/pointer-lock.test.ts` — +1 regression test.
- `scripts/verify-interactive.cjs` — the 33-check Playwright harness
  (new; machine-specific Chromium paths noted at its top).
- `docs/verification-screenshots/` — `v01`–`v15.png` + `README.md`.
- `VERIFICATION_CHECKLIST.md` — headless pass/fail table + manual
  checklist for a real human desktop browser.

### Still needs human verification

Everything in `VERIFICATION_CHECKLIST.md` § "What headless could NOT
verify": real-mouse pointer lock feel + raw-input path, physical Esc
pause/resume (incl. the ~1.25 s re-lock cooldown), a full real
setup→results playthrough, confirm-dialog Esc/focus behaviour, touch
laptop + mouse, screen reader, CSP on the real GitHub Pages origin,
keyboard focus order. Headless cannot prove any of these.

## Step 2 — Blinded A/B verification (2026-12-07)

### What was done

- New blinded A/B retest after search, per `~/workspace/vsf-next-version-plan.md`.
  Flow: results page → "开始盲测复测" → `/ab-test?id=<snapshotId>` →
  12 items (2 rounds × 2 arms × 3 tests: Flick / Tracking / Micro) →
  back to results with a verdict. A = original sensitivity, B =
  recommended value; the UI shows only "方案 A / 方案 B" during the
  test and reveals the mapping only on the results page.
- Interleaving: fixed **ABBA** order (round 1: A then B; round 2: B then
  A — `AB_ARM_ORDER` in `lib/ab-verification.ts`). Each arm is tested
  once first and once second, so warm-up and fatigue affect both arms
  equally. Both arms in the same round share one scene plan
  (`scenePlanFor(snapshotId, round - 1)`), so target layouts, distance
  combinations and the tracking trajectory are identical — same
  difficulty by construction.
- Verdict (`analyzeABRounds` in `lib/ab-verification.ts`), from the two
  rounds' overall diffs (B − A):
  - consistent direction and mean diff ≥ threshold → **try（建议尝试）**;
  - close, or B worse → **keep（建议保留原值）**;
  - rounds disagree in direction and at least one |diff| ≥ threshold →
    **uncertain（暂不确定，建议复测）**. Noise-level disagreement
    (max |diff| < threshold) is "keep", not "uncertain".
  - Results page shows per-item diffs (Flick / Tracking / Micro /
    overall, two-column A vs B table) plus a one-line benefit-vs-cost
    summary, e.g. "建议先保留原值。候选值跟枪更稳（+6.2），但甩枪更慢
    （−4.1），两次复测没有显示出一致的综合优势。"
- Provisional threshold: **`AB_PROVISIONAL_MIN_ADVANTAGE = 5`** (overall
  points, single constant in `lib/ab-verification.ts`). Reasoning from
  existing reliability data: the search treats a top-gap < 2 overall
  points as "胜负未分", so a meaningful advantage must exceed 2; the
  Split-half flag is a > 20-point Flick half-difference, which at the
  Flick overall weight (33.53%) is ≈ 6.7 overall points of within-test
  swing from one item alone. 5 sits between the two: above the
  search-level undecided line, still within single-item noise scale —
  hence provisional. The two-round same-sign consistency requirement is
  the main guard against a fluke round. Retune by changing the one
  constant after small-scale pilot data on normal between-day variance;
  the verdict logic does not need to change.
- No scoring-weight change, no new test items, no search change. Arm
  overall scores reuse the exact `computePenalties` +
  `computeOverallScore` formula from `SensitivitySearch.completeCandidate`.
  Scenes are the existing Flick/Tracking/Micro components, unchanged.
- History: `SessionSnapshot.abVerification` (optional; `HistoryRecord`
  carries it via its embedded snapshot). `saveABVerification(id, …)`
  attaches the result to the existing record in place (no new record,
  recommendation and scores untouched) and syncs `lastSession` when it
  is the same snapshot. Validation (`isABVerification`, wired into
  `isSessionSnapshot`) accepts old snapshots without the field, so old
  records still import; malformed verifications are rejected. Export /
  import round-trips through the snapshot automatically.
- Blinding enforcement: `ABTestPosition` carries only `armLabel`
  ("方案 A"/"方案 B") and multipliers — no sensitivity, eDPI or cm/360°
  value anywhere in the test UI (TopHud eDPI is now optional and omitted
  here; ReadyOverlay copy contains no numbers). The arm→sensitivity
  mapping lives only in `ABTestRun` memory until `result()` builds the
  `ABVerification`. Tested: position objects are asserted to contain no
  sensitivity field/value.
- A/B progress is in-memory only (12 items, short); quitting mid-way
  restarts from scratch (the quit dialog says so). If saving the result
  fails (storage full/disabled), the done screen shows the verdict and
  summary inline instead of silently losing it.
- Results page: `ABVerificationSection` — start card before verification
  (with a "推荐值与原值相同，无需盲测" note when they are equal), verdict
  hero + per-item table + pilot note after. Step 02 in "下一步" now
  points at the blinded retest. History list rows show a
  "盲测：建议尝试 / 建议保留原值 / 暂不确定" badge when verified.
- UI: matches the redesign (Oswald/Inter/JetBrains Mono, 2px corners,
  Valorant red #FF4655 / dark #0F1923, `panel-featured` / `btn-primary` /
  `eyebrow` tokens). No new colors or components styles introduced.

### Check / build results

- `npm run check`: PASS — lint + typecheck + **372 tests (24 files)**,
  up from 343. New: 21 tests in `tests/ab-verification.test.ts`
  (verdict cases, per-item diffs, tradeoff/summary text, validation
  compat, `saveABVerification`), 8 in `tests/ab-test-run.test.ts`
  (ABBA walk, no sensitivity leakage, shared plan per round, rejection
  of out-of-order results, try/keep/uncertain end-to-end with real
  scoring). No existing test expectations changed.
- `GITHUB_PAGES=true npm run build`: PASS — 8/8 static pages, including
  new `/ab-test`.
- `npm run bundle-size`: PASS — 1238.6 KiB total (was 1192.1 KiB,
  +46.5 KiB for the new route), within budget.

### Pre-existing toolchain fix (separate commit, not Step 2 logic)

- `npm run check` failed on this checkout before any Step 2 change
  (verified identical failure on the stashed baseline):
  `eslint-config-next@16.3.6` registers `eslint-plugin-react-hooks`
  via `.default`, but the lockfile-pinned `eslint-plugin-react-hooks@7.1.1`
  has no `.default` export, so the plugin registered as `undefined`
  and ESLint errored "could not find plugin react-hooks".
  Fix in `eslint.config.mjs`: explicitly register the plugin
  (`plugins: { "react-hooks": reactHooks }`), which overrides the broken
  registration. This also surfaced 3 pre-existing `no-require-imports`
  errors in Step 1's `scripts/verify-interactive.cjs` (a local CommonJS
  harness, where `require` is correct); `scripts/**` is now in
  `globalIgnores` with a comment. No app code was changed for lint.
- Noted, not fixed (out of scope): README's "评分与置信度口径" still
  lists the pre-Round-7 weights (Flick 30% / Tracking 30% / Micro 25% /
  Consistency 15%); the code since Round 7 is 33.53% / 33.53% / 27.94% /
  5%. That line predates Step 2 and is left for a docs pass.

### Test expectations changed

- `tests/ab-verification.test.ts`: new (21 tests). `tests/ab-test-run.test.ts`: new (8 tests).
- Total: 343 → 372 tests. No existing test expectations changed.

### Files changed

- `lib/ab-verification.ts` — verdict logic, ABBA order, provisional
  threshold constant, tradeoff/summary text (new).
- `lib/ab-test-run.ts` — `ABTestRun` session state machine (new).
- `types/sensitivity.ts` — `ABArm` / `ABVerdict` / `ABArmScores` /
  `ABRoundResult` / `ABItemDiffs` / `ABVerification`;
  `SessionSnapshot.abVerification?`.
- `types/index.ts` — export the new AB types.
- `lib/validation.ts` — `isABVerification` (+ round/arm-score helpers),
  wired into `isSessionSnapshot` as an optional field.
- `lib/storage.ts` — `saveABVerification(id, verification)`.
- `lib/test-run.ts` — `resolveSceneKind` exported for reuse by
  `ABTestRun` (one word; no behaviour change).
- `hooks/useABVerificationSession.ts` — A/B session hook (new).
- `components/test/ABSession.tsx` — blinded arena UI (new).
- `components/test/TopHud.tsx` — `eDpi` now optional (omitted when blinded).
- `components/results/ABVerificationSection.tsx` — results verdict/start
  section (new).
- `app/ab-test/page.tsx` — `/ab-test?id=…` route (new).
- `app/results/page.tsx` — renders the section; step 02 copy updated.
- `app/history/page.tsx` — A/B verdict badge in list rows.
- `README.md` — usage step 5 + "盲测复测（A/B 验证）" section with the
  provisional-threshold reasoning and pilot note.
- `eslint.config.mjs` — react-hooks plugin registration fix + `scripts/**`
  ignore (pre-existing toolchain fix, see above).

### Still needs human verification

- Full real-browser A/B playthrough: pointer lock, Esc pause/resume,
  and the 12-item flow on desktop; confirm no sensitivity value is
  visible anywhere during the test (HUD, ReadyOverlay, pause overlay,
  debug panel), and that the results page reveals the mapping only after
  completion. (Headless Playwright was not re-run for Step 2; the
  Step 1 harness covers the search flow, not the A/B flow.)
- Pilot data: run the A/B retest on two different days with the same
  sensitivities and check whether verdicts agree; use the observed
  between-day spread to retune `AB_PROVISIONAL_MIN_ADVANTAGE` (single
  constant). Until then the threshold is provisional, as the UI note says.
- Decide the pilot size: how many same-person retests before the
  threshold is considered calibrated (suggested: at least 3–5 A/B
  sessions on different days).
- The A/B flow reuses the current window size for its sensitivity
  scaling; resizing mid-test triggers the arena-size restart path
  (current item restarts, completed items kept in memory) — same
  behaviour as the search flow, but not human-tested for A/B yet.
- `npm run check` now passes, but only after the eslint plugin fix
  above; if the toolchain is reinstalled from the lockfile the fix
  should still hold (it does not depend on install state).

## Step 3 — Raw mouse increments to Flick/Calibration (2026-12-07)

### What was done

- **The bug (Round 5 follow-up, now closed):** `hooks/useActiveTest.ts`
  dropped `rawDx`/`rawDy` when registering the active test's
  `onPointerMove`, so on the event path Flick's `recordPath` and
  Calibration's `noteFirstMove` never saw raw counts and fell back to
  the 12 virtual-px threshold. The frame path already carried raw
  (`f.rawDx`/`f.rawDy`), but it almost never fired for Flick — the
  event path had already moved the cursor, so `sampleFrame`'s position
  guard skipped `recordPath`. In production, first-move detection was
  effectively virtual-px-only and sensitivity-dependent.
- **The fix (commit `64452d2`):** `useActiveTest` now forwards
  `rawDx`/`rawDy` to the scene's `onPointerMove`. Both Flick and
  Calibration already accepted the parameters; no signature change
  was needed in either component. Tracking/Micro also receive the
  extra arguments and ignore them (their handlers take three params).
- **The dedupe trap (the real work of this step):**
  `AimArena.advanceCursor()` delivers the same increments *twice*
  per tick — once per sample via `onPointerMove`, once as the frame
  aggregate in `f.rawDx`/`f.rawDy`. Forwarding raw naively would
  have counted every increment twice and halved the effective
  threshold to ~8 counts. Two dedupes, one per component:
  - **Flick:** already safe — `sampleFrame` only calls `recordPath`
    when the position changed, and the event path has already
    updated `pathX`/`pathY` to the frame's cursor position, so the
    frame aggregate is skipped. Added a comment marking the guard as
    the dedupe; no logic change.
  - **Calibration:** NOT safe — its `onFrame` called `noteFirstMove`
    with the frame aggregate unconditionally, so the same increments
    would be added twice. New per-target `eventRawSeen` flag: set in
    `onPointerMove` when raw arrives; `onFrame` skips `noteFirstMove`
    entirely once set. While the flag is set the frame path also does
    not fall back to virtual px — that would reintroduce the
    sensitivity-dependent bias the raw threshold exists to remove.
    The flag is reset per target in `spawnTarget` and in `onReset`.
    The frame path still uses raw when it is the *only* delivery
    (e.g. movement buffered before the test registered, which arrives
    with samples undefined), so raw detection genuinely works on both
    paths.
- No scoring-weight change, no new test items, no search change. The
  A/B flow reuses the same Flick/Tracking/Micro components, so it
  gets the forwarded increments automatically; no A/B code touched.
  UI redesign untouched.

### Threshold decision: KEPT at 16 counts (with numbers)

- Old vs new, computed from `virtualSensitivityScale` at 1920×1080
  (px/count = sens × 0.07 × 1920 / 103):
  | sensitivity | old event path (12 virtual px) | new event path |
  | --- | --- | --- |
  | 0.2 | 46.0 counts | 16 counts |
  | 0.4 | 23.0 counts | 16 counts |
  | 0.8 | 11.5 counts | 16 counts |
  | 1.6 | 5.7 counts | 16 counts |
- The old event path judged candidates at wildly different amounts
  of physical movement (5.7–46 counts); the new path judges all of
  them at exactly 16 counts — the same criterion the frame path
  already used. Forwarding therefore *removes* a cross-candidate
  bias rather than shifting a global calibration: measured reaction
  times will get shorter at low sensitivities (16 vs 46 counts) and
  longer at high sensitivities (16 vs 5.7 counts), and will now be
  stamped at the crossing event's timestamp instead of the next
  frame's (up to ~1 frame earlier). That is the intended fix, not a
  reason to move the threshold.
- 16 counts ≈ 0.51 mm @800DPI, still far above 1–2 counts of sensor
  noise, and its physical meaning is independent of the delivery
  path. With the dedupes above, the effective threshold is exactly
  16 real counts on both paths (proven by the new tests, which fail
  without the fix — see below). No principled basis for any other
  value, so `REACTION_RAW_COUNT_THRESHOLD` stays 16 and
  `REACTION_VIRTUAL_PX_THRESHOLD` stays 12 as the no-raw fallback.
  The reasoning is recorded in the `REACTION_*` comment in
  `components/tests/shared.ts`.
- One known edge, unchanged from before: if the cursor is clamped
  at the arena edge, event samples carry raw counts but zero virtual
  displacement, so `onPointerMove`'s position guard skips
  `recordPath` and those counts are not accumulated (the virtual
  fallback has the same blind spot). It takes the cursor sitting
  exactly at an edge at spawn and moving further outward; left as
  is — fixing it would change `pathSampleCount` accounting.

### Check / build results

- `npm run check`: PASS — lint + typecheck + **375 tests (24 files)**,
  up from 372. No existing test expectations changed.
- `GITHUB_PAGES=true npm run build`: PASS — 8/8 static pages,
  including `/ab-test`.
- `npm run bundle-size`: PASS — 1238.8 KiB total (was 1238.6 KiB,
  +0.2 KiB), within budget.

### Negative controls (tests proven to catch the bugs)

- With only the `useActiveTest` fix reverted (stashed): the Flick
  dedupe test fails with `reactionTime: 50` (virtual fallback at
  click) instead of 30; the Calibration dedupe test fails with
  `avgMoveSpeed: 0` (no raw on the event path, 10 virtual px never
  trips the fallback) instead of 500.
- With only the Calibration `eventRawSeen` fix reverted (wrapper
  kept): the Calibration dedupe test fails with `avgMoveSpeed ≈ 294`
  (first move detected at spawn+16 from double-counted 9+9 counts,
  34 ms pure move time) instead of 500. This is the ~8-count
  effective threshold the dedupe exists to prevent.

### Test expectations changed

- `tests/test-scenes.test.ts`: 26 → 29 tests (+3, all in the
  existing file; the `frame()` helper gained optional
  `rawDx`/`rawDy`).
  - Flick: "detects the first move from event raw counts without
    double-counting the frame aggregate" — 9-count event + duplicate
    9-count frame aggregate + 9-count event → `reactionTime: 30`,
    `timeToTarget: 50` (would be 16 if double-counted, 50 if raw
    were still dropped).
  - Flick: "falls back to the 12 virtual-px threshold when event
    samples carry no raw increments" — 15px event move, no raw →
    `reactionTime: 10`, `timeToTarget: 25`.
  - Calibration: "counts each raw increment once when events and the
    frame aggregate carry the same movement" — same 9+9+9 pattern →
    `avgClickDelay: 50`, `avgMoveSpeed: 500` (would be ≈294 if
    double-counted, 0 if raw were still dropped).
- `tests/test-scene-utils.test.ts`: unchanged — it pins
  `REACTION_RAW_COUNT_THRESHOLD` at 16, which still holds.
- Prettier: the five touched files were already `prettier --check`
  failures at HEAD (pre-existing drift; the repo notes 71 files
  predate the Prettier pass), so no format pass was applied — the
  diff is kept to the semantic change only (106+/6−).

### Files changed

- `hooks/useActiveTest.ts` — forward `rawDx`/`rawDy` in
  `onPointerMove` (1 line; the actual fix).
- `components/tests/CalibrationTest.tsx` — `eventRawSeen` flag
  (field + `spawnTarget`/`onReset` resets + `onPointerMove` sets it
  + `onFrame` skips `noteFirstMove` when set) and updated header
  comment (the old "重复计数最多让判定提前一帧" note was wrong
  once raw is forwarded).
- `components/tests/FlickTest.tsx` — comment only: the
  `sampleFrame` position guard is the raw dedupe.
- `components/tests/shared.ts` — `REACTION_*` comment documents
  the Step 3 dedupe and why 16 is kept, with the old/new numbers.
- `tests/test-scenes.test.ts` — `frame()` raw params + 3 tests above.

### Still needs human verification

- Real-browser playthrough of a Flick + Calibration session with a
  physical mouse: confirm reaction times look sane (slightly earlier
  at low sensitivity, slightly later at high sensitivity, versus
  before) and that no `firstMoveTime` anomalies appear in
  `/test?debug=true`. Headless/unit tests prove single-counting in
  the component logic, but only a real mouse proves the production
  event/frame interleaving matches the test model (in particular
  that `advanceCursor`'s sample loop and the rAF tick order the way
  the tests assume).
- Same check inside an A/B retest (`/ab-test`): the components are
  shared, so no separate code path exists, but the blinded flow has
  not been human-tested with the new detection yet.
- The Step 1/2 items in this log's earlier "Still needs human
  verification" sections are unchanged by Step 3.
