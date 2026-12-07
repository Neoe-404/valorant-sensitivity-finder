# Verification Checklist — what still needs a real human desktop browser

Branch: `feature/ab-verification` (from `ui/redesign` @ `87cc877`).
Headless verification ran 2026-12-07 (33/33 checks, script
`scripts/verify-interactive.cjs`, screenshots in
`docs/verification-screenshots/`). Headless Chromium can click, move a
synthetic mouse, dispatch Esc, and even acquire pointer lock — but it
cannot prove how any of that _feels_ with a real mouse, a physical
keyboard, or a real touch laptop. The items below are the manual pass
that still has to happen before this branch is trusted for the A/B
step (Step 2).

## What headless DID verify (pass)

| #   | Check                                                                                                         | Result                     |
| --- | ------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1   | Home renders, no horizontal overflow @1440                                                                    | pass                       |
| 2   | CSP `<meta>` present in live DOM on every page                                                                | pass                       |
| 3   | Setup form → submit → navigates to `/test`                                                                    | pass                       |
| 4   | Calibration ReadyOverlay renders                                                                              | pass                       |
| 5   | `?debug=true` shows the debug panel                                                                           | pass                       |
| 6   | Pointer lock acquired in headless Chromium (adjusted input; raw unsupported there)                            | pass (after fix `f4d0f8c`) |
| 7   | Synthetic mouse movement moves the virtual crosshair (debug `virtualX` 720.0 → 756.3)                         | pass                       |
| 8   | TopHud CALIBRATION + progress counter visible while running                                                   | pass                       |
| 9   | Esc pauses the test (pause overlay, lock released)                                                            | pass                       |
| 10  | "恢复测试" re-acquires the lock                                                                               | pass                       |
| 11  | Esc pauses again after resume                                                                                 | pass                       |
| 12  | Exit button opens the confirm dialog, cancel focused on open                                                  | pass                       |
| 13  | Esc in the dialog cancels it and does NOT resume the test                                                     | pass                       |
| 14  | Focus returns to the exit button after dialog Esc                                                             | pass                       |
| 15  | Confirming exit navigates to `/setup`                                                                         | pass                       |
| 16  | Results page renders a seeded snapshot (hero 0.320, range bar, score cards, radar, analysis, candidate table) | pass                       |
| 17  | History page renders the seeded record                                                                        | pass                       |
| 18  | 404 page renders                                                                                              | pass                       |
| 19  | Touch-only emulation shows the pointer-block page                                                             | pass                       |
| 20  | "我有鼠标，继续测试" enters the test flow; override survives reload (sessionStorage)                          | pass                       |
| 21  | No horizontal overflow @390 on home / setup / results                                                         | pass                       |
| 22  | No console errors / failed requests apart from local-only artefacts (see below)                               | pass                       |

Local-only artefacts (not bugs, no user impact on GitHub Pages):

- `favicon.svg` is an absolute production URL, so CSP `img-src 'self'`
  blocks it when the export is served from any other origin (e.g.
  `127.0.0.1`); on `neoe-404.github.io` it _is_ `'self'`. Chrome then
  falls back to `/favicon.ico`, which 404s locally.
- `ERR_ABORTED` document requests in the log are Playwright navigation
  supersedes, not app failures.

## What headless could NOT verify — manual checklist

Do these on a real desktop (Chrome or Edge, real mouse) with the prod
export served locally (`GITHUB_PAGES=true npm run build`, serve `out/`,
or `npm run dev`). Tick each box only after doing it.

### 1. Pointer lock with a real mouse

- [ ] Open `/setup`, keep defaults (800 DPI, 0.350), submit → `/test`.
- [ ] Click "开始校准（锁定鼠标）". The system cursor must disappear
      and the virtual crosshair must follow the mouse 1:1.
- [ ] Move the mouse in a slow circle: the crosshair must track smoothly
      with no lag, jumps, or drift when you stop moving.
- [ ] Check the bottom banner: on a real desktop with raw input it must
      NOT show "当前使用普通鼠标锁定…" (that banner means the adjusted
      fallback is in use — acceptable, but note which path you got).
- [ ] Open `/test?debug=true` and confirm `movementX/Y` change as you
      move, `Phase` reads `running`, and FPS stays near your refresh rate.

### 2. Esc pause / resume

- [ ] While running, press physical Esc once: the pause overlay
      ("测试已暂停") must appear and the system cursor must return.
- [ ] Click "恢复测试": the lock must re-engage without a second click,
      and the run must continue from the same target (calibration: a new
      target is expected — see the overlay copy).
- [ ] Press Esc again immediately after resuming: Chrome enforces a
      ~1.25 s re-lock cooldown after Esc. Confirm the app shows the
      "指针锁定失败…等待约 1 秒后再点击「开始」" hint instead of hanging,
      then that clicking "恢复测试" after a second works.
- [ ] Press Esc while paused: nothing should change (already paused).

### 3. Setup → results full flow (real playthrough)

- [ ] Play through calibration (click all 8 targets), then one full
      round of Flick / Tracking / Micro on quick mode. Confirm the HUD
      progress counter advances (目标 n/8, 跟枪时间) and each test's
      ReadyOverlay shows the right candidate sensitivity.
- [ ] Finish the session: `/results` must show a recommendation hero,
      the candidate table, and the record must appear in `/history`.
- [ ] Reload `/test` mid-session: the "发现上次测试进度" resume card
      must appear; "继续上次测试" must restore the position, and
      "重新开始" must ask for confirmation before discarding.

### 4. Confirm dialogs (Esc / focus behaviour)

- [ ] From the pause overlay, click "退出测试": the dialog must open
      with "取消" focused; pressing Esc must close it and leave the test
      paused; Tab must cycle within the dialog; confirming must navigate
      away (to `/history` from a test, `/setup` from calibration).
- [ ] While the dialog is open, pressing Esc must NOT also pause/resume
      the arena behind it.

### 5. Touch laptop + mouse

- [ ] On a touchscreen laptop with a mouse attached (or by toggling the
      device toolbar to a touch profile AND having a mouse): confirm
      whether `/test` blocks you or lets you in. If it blocks, click
      "我有鼠标，继续测试" and confirm the test starts and locks.
- [ ] Without any mouse (pure touch): confirm the block page appears
      and that starting the test from it is impossible (expected).

### 6. Screen reader

- [ ] With a screen reader (NVDA / VoiceOver), walk home → setup →
      test-ready: headings, the stepper, form labels, and the
      ReadyOverlay CTA must be announced; the canvas has
      `aria-label="瞄准测试区域"`.
- [ ] Open the exit confirm dialog: it must announce as a dialog
      (`alertdialog`) with its title and message.

### 7. CSP in a real browser

- [ ] Open DevTools → Console on every page: no CSP violation reports.
      (Headless already showed the meta tag is present; this checks the
      real GitHub Pages origin, where the absolute favicon URL is
      same-origin.)
- [ ] Open DevTools → Network: no blocked `favicon.svg` on the deployed
      site; no other resource blocked by CSP.

### 8. Keyboard focus order

- [ ] Tab through home → setup → test-ready without a mouse: focus must
      be visible on every control (2px red outline), follow a logical
      order, and never get trapped. The ReadyOverlay CTA has `autoFocus`
      — confirm focus actually lands there on the test page.

## Known issues (found during Step 1)

1. **Fixed — pointer-lock fallback race** (`f4d0f8c`,
   `lib/pointer-lock.ts`): when `unadjustedMovement` is unsupported, the
   raw request's `pointerlockerror` could arrive after the adjusted
   fallback had started, be mistaken for the fallback's own failure, and
   release a lock the browser had just granted. Before the fix the
   headless lock failed 4/4 attempts; after the fix it succeeds 4/4 in
   ~300 ms. Affects any environment without raw input (headless, some
   Linux setups, VMs); real desktop Chrome with raw input takes the raw
   path and never hits it — still verify item 1 above.
2. **Local-only, not fixed** — favicon CSP block + `/favicon.ico` 404
   when the export is served from a non-production origin (see above).
   No user impact on GitHub Pages; would only matter if the site is
   ever hosted on another domain.
