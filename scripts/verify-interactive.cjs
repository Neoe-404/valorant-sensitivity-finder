/* Step 1 interactive verification for valorant-sensitivity-finder.
 * Runs against the static export served at http://127.0.0.1:8471/valorant-sensitivity-finder/
 * Uses playwright-core + the cached chromium build (no downloads).
 * Writes screenshots to docs/verification-screenshots/ and a JSON report to /tmp/vsf-verify/report.json.
 */
const { chromium } = require("playwright-core");
const fs = require("fs");
const path = require("path");

const BASE = "http://127.0.0.1:8471/valorant-sensitivity-finder";
const SHOTS = "/home/hatch/workspace/vsf-optimization/docs/verification-screenshots";
const EXE = "/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome";
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass: !!pass, detail: detail || "" });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Synthetic snapshot only (never real user data). Mirrors the shape validated by isSessionSnapshot. */
function syntheticSnapshot() {
  const metrics = {
    overshootRate: 0.18,
    undershootRate: 0.12,
    missRate: 0.08,
    avgCorrections: 1.4,
    avgTimeToTarget: 512,
    flickAccuracy: 0.92,
  };
  const cand = (sensitivity, round, flick, tracking, micro, overall) => ({
    sensitivity,
    multiplier: sensitivity * 2.4,
    round,
    orderInRound: 0,
    testsCompleted: 3,
    flickScore: flick,
    trackingScore: tracking,
    microScore: micro,
    consistencyScore: 88,
    overallScore: overall,
    confidence: 0.82,
    finished: true,
    metrics,
  });
  const snapshot = {
    id: "verify-seeded-001",
    createdAt: Date.now(),
    settings: { dpi: 800, baseSensitivity: 0.35, mode: "standard" },
    rounds: 2,
    candidates: [
      cand(0.28, 1, 72, 68, 75, 71),
      cand(0.35, 1, 84, 79, 82, 82),
      cand(0.42, 1, 78, 74, 77, 76),
      cand(0.32, 2, 86, 81, 84, 84),
      cand(0.38, 2, 83, 80, 81, 81),
    ],
    recommendation: {
      sensitivity: 0.32,
      rangeMin: 0.28,
      rangeMax: 0.38,
      dpi: 800,
      eDpi: 256,
      confidence: 82,
      confidenceLabel: "High",
      basisCount: 2,
      basis: [0.32, 0.35],
      reason: "Synthetic seeded snapshot for verification only.",
    },
    profile: { flick: 84, tracking: 79, micro: 82, stability: 80, speed: 76, precision: 85 },
    analysis: [
      {
        severity: "good",
        title: "Seeded check",
        text: "Synthetic data for headless verification.",
      },
      {
        severity: "info",
        title: "Flick leads",
        text: "Flick score is the strongest of the three tests.",
      },
    ],
    calibration: {
      avgMoveSpeed: 1200,
      avgClickDelay: 210,
      hitRate: 0.9,
      clicks: 20,
      moveSpeedBasis: "movement",
    },
  };
  const record = {
    id: snapshot.id,
    date: new Date().toISOString(),
    dpi: 800,
    baseSensitivity: 0.35,
    recommendedSensitivity: 0.32,
    rangeMin: 0.28,
    rangeMax: 0.38,
    eDpi: 256,
    flick: 84,
    tracking: 79,
    micro: 82,
    overall: 84,
    confidence: 82,
    confidenceLabel: "High",
    rounds: 2,
    snapshot,
  };
  return { snapshot, record };
}

async function main() {
  const browser = await chromium.launch({ executablePath: EXE, headless: true });
  const consoleErrors = [];
  const failedRequests = [];

  // ---------- Desktop context ----------
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));
  page.on("requestfailed", (r) =>
    failedRequests.push(r.url() + " :: " + (r.failure()?.errorText || "")),
  );

  // 1. Home
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await sleep(600);
  check(
    "home renders hero",
    await page
      .locator("h1")
      .first()
      .isVisible()
      .catch(() => false),
  );
  check(
    "home no horizontal overflow @1440",
    await page.evaluate(() => document.documentElement.scrollWidth <= 1441),
  );
  await page.screenshot({ path: path.join(SHOTS, "v01-home-desktop.png"), fullPage: true });

  // 2. CSP meta present in the live DOM
  const csp = await page.evaluate(() => {
    const m = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    return m ? m.getAttribute("content") : null;
  });
  check("CSP meta present in live DOM", !!csp, csp ? csp.slice(0, 80) + "…" : "missing");

  // 3. Setup page: fill + submit -> /test
  await page.goto(BASE + "/setup/", { waitUntil: "networkidle" });
  await sleep(400);
  const dpiInput = page.locator('input[type="number"]').first();
  await dpiInput.fill("800").catch(() => {});
  const stepper = await page
    .locator("text=Setup")
    .first()
    .isVisible()
    .catch(() => false);
  check("setup page renders (stepper visible)", stepper);
  await page.screenshot({ path: path.join(SHOTS, "v02-setup-desktop.png") });
  // Submit via the primary button on the setup form
  const submitBtn = page.locator("button[type='submit']").first();
  if (await submitBtn.count()) {
    await submitBtn.click();
    await sleep(800);
    check("setup submit navigates to /test", page.url().includes("/test"), page.url());
  } else {
    check("setup submit navigates to /test", false, "no submit button found");
  }

  // 4. Test page: ReadyOverlay (calibration) — settings should be saved from setup
  await sleep(500);
  const readyCta = page.locator("text=开始校准");
  const readyVisible = await readyCta.isVisible().catch(() => false);
  check("test page shows calibration ReadyOverlay", readyVisible, page.url());
  await page.screenshot({ path: path.join(SHOTS, "v03-test-ready.png") });

  // 5. Debug panel (?debug=true)
  await page.goto(BASE + "/test/?debug=true", { waitUntil: "networkidle" });
  await sleep(600);
  const debugVisible = await page
    .locator("text=Debug")
    .first()
    .isVisible()
    .catch(() => false);
  check("debug panel renders with ?debug=true", debugVisible);
  await page.screenshot({ path: path.join(SHOTS, "v04-test-debug.png") });

  // 6. Pointer lock: click "开始校准（锁定鼠标）"
  const lockBtn = page.locator("button:has-text('开始校准')");
  await lockBtn.click().catch((e) => check("click 开始校准", false, String(e)));
  await sleep(4500); // raw attempt (2s timeout) + adjusted fallback
  const lockState = await page.evaluate(() => ({
    locked: !!document.pointerLockElement,
    lockElement: document.pointerLockElement ? document.pointerLockElement.tagName : null,
    lockErrorVisible: !!Array.from(document.querySelectorAll("*")).find(
      (el) => el.textContent && el.textContent.includes("指针锁定失败"),
    ),
    rawWarning: !!Array.from(document.querySelectorAll("*")).find(
      (el) => el.textContent && el.textContent.includes("普通鼠标锁定"),
    ),
  }));
  check("pointer lock acquired in headless Chromium", lockState.locked, JSON.stringify(lockState));
  await page.screenshot({ path: path.join(SHOTS, "v05-test-locked.png") });

  // 7. If locked: mouse movement -> virtual crosshair moves (debug panel values change)
  let moved = false,
    escPaused = false,
    resumed = false;
  if (lockState.locked) {
    const before = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("div")).filter((d) =>
        d.textContent?.startsWith("virtualX"),
      );
      return rows.length ? rows[0].textContent : null;
    });
    await page.mouse.move(720, 450);
    await page.mouse.move(820, 450, { steps: 10 });
    await page.mouse.move(820, 380, { steps: 10 });
    await sleep(700);
    const after = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("div")).filter((d) =>
        d.textContent?.startsWith("virtualX"),
      );
      return rows.length ? rows[0].textContent : null;
    });
    moved = before !== after && after !== null;
    check(
      "mouse.move changes virtualX in debug panel (movementX flows)",
      moved,
      `${before} -> ${after}`,
    );

    // HUD progress: canvas + TopHud present
    const hud = await page
      .locator("text=CALIBRATION")
      .first()
      .isVisible()
      .catch(() => false);
    check("TopHud CALIBRATION visible while running", hud);

    // 8. Esc -> pause overlay (browser exits pointer lock on Esc; app should pause)
    await page.keyboard.press("Escape");
    await sleep(900);
    const pauseVisible = await page
      .locator("text=测试已暂停")
      .isVisible()
      .catch(() => false);
    const lockAfterEsc = await page.evaluate(() => !!document.pointerLockElement);
    escPaused = pauseVisible;
    check("Esc pauses the test (pause overlay)", pauseVisible, `stillLocked=${lockAfterEsc}`);
    await page.screenshot({ path: path.join(SHOTS, "v06-test-paused.png") });

    // 9. Resume from pause
    if (pauseVisible) {
      const resumeBtn = page.locator("button:has-text('恢复测试')");
      if (await resumeBtn.count()) {
        await resumeBtn.click();
        await sleep(3500);
        const relocked = await page.evaluate(() => !!document.pointerLockElement);
        resumed = relocked;
        check("resume re-acquires pointer lock", relocked);
        await page.screenshot({ path: path.join(SHOTS, "v07-test-resumed.png") });
        // Esc again -> pause again
        await page.keyboard.press("Escape");
        await sleep(900);
        const pause2 = await page
          .locator("text=测试已暂停")
          .isVisible()
          .catch(() => false);
        check("Esc pauses again after resume", pause2);
      } else {
        check("resume re-acquires pointer lock", false, "no 恢复测试 button");
      }
    }
  } else {
    check(
      "mouse.move changes virtualX in debug panel (movementX flows)",
      false,
      "skipped: no lock",
    );
    check("TopHud CALIBRATION visible while running", false, "skipped: no lock");
    check("Esc pauses the test (pause overlay)", false, "skipped: no lock");
    check("resume re-acquires pointer lock", false, "skipped: no lock");
    check("Esc pauses again after resume", false, "skipped: no lock");
  }

  // 10. Confirm dialog: exit button (idle/paused, not running) -> Esc cancels, focus restores
  // Ensure we are not running: if paused, Esc already paused; exit button is hidden while running only.
  const exitBtn = page.locator('button[aria-label="退出测试"]');
  const exitVisible = await exitBtn.isVisible().catch(() => false);
  if (exitVisible) {
    await exitBtn.click();
    await sleep(500);
    const dialogVisible = await page
      .locator('[role="alertdialog"]')
      .isVisible()
      .catch(() => false);
    check("exit opens confirm dialog", dialogVisible);
    const focusedCancel = await page.evaluate(() => document.activeElement?.textContent || "");
    check(
      "confirm dialog focuses cancel button on open",
      focusedCancel.includes("取消"),
      `focused=${focusedCancel}`,
    );
    await page.screenshot({ path: path.join(SHOTS, "v08-confirm-dialog.png") });
    // Esc should cancel the dialog. We were already paused when the dialog
    // opened, so the pause overlay must REMAIN (correct: dialog Esc must not
    // resume the test, and AimArena's Esc->pause is a no-op while paused).
    await page.keyboard.press("Escape");
    await sleep(500);
    const dialogGone = !(await page
      .locator('[role="alertdialog"]')
      .isVisible()
      .catch(() => false));
    const pauseStillThere = await page
      .locator("text=测试已暂停")
      .isVisible()
      .catch(() => false);
    const lockAfterDialogEsc = await page.evaluate(() => !!document.pointerLockElement);
    check(
      "Esc cancels confirm dialog, test stays paused (no resume)",
      dialogGone && pauseStillThere && !lockAfterDialogEsc,
      `dialogGone=${dialogGone} pauseVisible=${pauseStillThere} locked=${lockAfterDialogEsc}`,
    );
    const focusRestored = await page.evaluate(
      () =>
        document.activeElement?.getAttribute("aria-label") ||
        document.activeElement?.textContent ||
        "",
    );
    check(
      "focus restored to exit button after dialog Esc",
      focusRestored.includes("退出测试"),
      `focused=${focusRestored}`,
    );
    // Reopen and confirm exit -> navigates to /setup
    await exitBtn.click();
    await sleep(400);
    const confirmBtn = page.locator('[role="alertdialog"] button:has-text("退出")');
    await confirmBtn.click();
    await sleep(800);
    check("confirm exit navigates to /setup", page.url().includes("/setup"), page.url());
  } else {
    check("exit opens confirm dialog", false, "exit button not visible (phase may be running)");
    check("confirm dialog focuses cancel button on open", false, "skipped");
    check("Esc cancels confirm dialog (no pause triggered)", false, "skipped");
    check("focus restored to exit button after dialog Esc", false, "skipped");
    check("confirm exit navigates to /setup", false, "skipped");
  }

  // 11. Seeded results + history (synthetic data only)
  const { snapshot, record } = syntheticSnapshot();
  await page.evaluate(
    ({ snapshot, record }) => {
      localStorage.setItem("vsf:lastSession:v1", JSON.stringify(snapshot));
      localStorage.setItem("vsf:history:v1", JSON.stringify([record]));
    },
    { snapshot, record },
  );
  await page.goto(BASE + "/results/?id=verify-seeded-001", { waitUntil: "networkidle" });
  await sleep(900);
  const recVisible = await page
    .locator("text=0.320")
    .first()
    .isVisible()
    .catch(() => false);
  check("results page renders seeded recommendation", recVisible);
  const candTable = await page
    .locator("text=0.350")
    .first()
    .isVisible()
    .catch(() => false);
  check("results page renders seeded candidate table", candTable);
  const analysisVisible = await page
    .locator("text=表现分析")
    .first()
    .isVisible()
    .catch(() => false);
  check("results page renders analysis section (recomputed from snapshot)", analysisVisible);
  await page.screenshot({ path: path.join(SHOTS, "v09-results-seeded.png"), fullPage: true });
  await page.goto(BASE + "/history/", { waitUntil: "networkidle" });
  await sleep(700);
  const histVisible = await page
    .locator("text=0.320")
    .first()
    .isVisible()
    .catch(() => false);
  check("history page renders seeded record", histVisible);
  await page.screenshot({ path: path.join(SHOTS, "v10-history-seeded.png"), fullPage: true });

  // 12. 404 page
  await page.goto(BASE + "/does-not-exist/", { waitUntil: "networkidle" });
  await sleep(400);
  check(
    "404 page renders",
    (
      await page
        .locator("h1")
        .first()
        .textContent()
        .catch(() => "")
    )?.length > 0,
  );

  // 13. Console errors / failed requests so far.
  // Classify known local-only artifacts separately (do not fail on them):
  // - favicon is an absolute production URL (neoe-404.github.io), so CSP
  //   img-src 'self' blocks it only when served from 127.0.0.1; on the real
  //   GitHub Pages origin it IS 'self'. - ERR_ABORTED document requests are
  //   Playwright navigation supersedes, not app failures.
  const isFaviconCsp = (e) => e.includes("favicon.svg") && e.includes("Content Security Policy");
  // Bare "Failed to load resource ... 404" console lines carry no URL; the
  // only 404s in this run are verified separately from the server log (see
  // the server-404 check at the end): /favicon.ico (local-only fallback when
  // the absolute favicon.svg link is CSP-blocked) and /does-not-exist/ (the
  // intentional 404-page check below).
  const isBare404 = (e) => e.includes("Failed to load resource") && e.includes("404");
  const realConsoleErrors = consoleErrors.filter((e) => !isFaviconCsp(e) && !isBare404(e));
  const faviconCspErrors = consoleErrors.filter(isFaviconCsp);
  const realFailed = failedRequests.filter(
    (u) => !u.includes("favicon.svg") && !u.includes("ERR_ABORTED"),
  );
  check(
    "no console errors on desktop flows (excl. local-only favicon CSP)",
    realConsoleErrors.length === 0,
    realConsoleErrors.slice(0, 5).join(" | "),
  );
  check(
    "no failed requests on desktop flows (excl. favicon + nav aborts)",
    realFailed.length === 0,
    realFailed.slice(0, 5).join(" | "),
  );
  if (faviconCspErrors.length)
    console.log(
      `NOTE  local-only favicon CSP blocks: ${faviconCspErrors.length} (production origin is 'self', so no user impact)`,
    );
  await ctx.close();

  // ---------- Touch-only emulation (390px) ----------
  const tctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  const tpage = await tctx.newPage();
  tpage.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push("touch: " + m.text());
  });
  tpage.on("pageerror", (e) => consoleErrors.push("touch pageerror: " + e.message));
  // seed settings so /test doesn't redirect to /setup
  await tpage.goto(BASE + "/", { waitUntil: "networkidle" });
  await tpage.evaluate(() => {
    localStorage.setItem(
      "vsf:settings:v1",
      JSON.stringify({
        dpi: 800,
        baseSensitivity: 0.35,
        screenWidth: 1920,
        screenHeight: 1080,
        mode: "standard",
        crosshairColor: "#52f485",
      }),
    );
  });
  await tpage.goto(BASE + "/test/", { waitUntil: "networkidle" });
  await sleep(700);
  const blocked = await tpage
    .locator("text=请使用桌面电脑和鼠标完成测试")
    .isVisible()
    .catch(() => false);
  check("touch-only device shows pointer-block page", blocked);
  await tpage.screenshot({ path: path.join(SHOTS, "v11-touch-blocked.png") });
  const overrideBtn = tpage.locator("button:has-text('我有鼠标，继续测试')");
  if (await overrideBtn.count()) {
    await overrideBtn.click();
    await sleep(700);
    const readyAfterOverride = await tpage
      .locator("text=开始校准")
      .isVisible()
      .catch(() => false);
    check("touch override ('我有鼠标，继续测试') enters test flow", readyAfterOverride);
    await tpage.screenshot({ path: path.join(SHOTS, "v12-touch-override.png") });
    // reload keeps override via sessionStorage
    await tpage.reload({ waitUntil: "networkidle" });
    await sleep(600);
    const stillReady = await tpage
      .locator("text=开始校准")
      .isVisible()
      .catch(() => false);
    check("override persists across reload (sessionStorage)", stillReady);
  } else {
    check("touch override ('我有鼠标，继续测试') enters test flow", false, "button not found");
    check("override persists across reload (sessionStorage)", false, "skipped");
  }
  // 390px responsive: home + setup + results, overflow check
  await tpage.goto(BASE + "/", { waitUntil: "networkidle" });
  await sleep(500);
  const overflowHome = await tpage.evaluate(() => document.documentElement.scrollWidth);
  check("home no horizontal overflow @390", overflowHome <= 391, `scrollWidth=${overflowHome}`);
  await tpage.screenshot({ path: path.join(SHOTS, "v13-home-mobile.png"), fullPage: true });
  await tpage.goto(BASE + "/setup/", { waitUntil: "networkidle" });
  await sleep(400);
  const overflowSetup = await tpage.evaluate(() => document.documentElement.scrollWidth);
  check("setup no horizontal overflow @390", overflowSetup <= 391, `scrollWidth=${overflowSetup}`);
  await tpage.screenshot({ path: path.join(SHOTS, "v14-setup-mobile.png"), fullPage: true });
  await tpage.evaluate(
    ({ snapshot, record }) => {
      localStorage.setItem("vsf:lastSession:v1", JSON.stringify(snapshot));
      localStorage.setItem("vsf:history:v1", JSON.stringify([record]));
    },
    { snapshot, record },
  );
  await tpage.goto(BASE + "/results/?id=verify-seeded-001", { waitUntil: "networkidle" });
  await sleep(700);
  const overflowResults = await tpage.evaluate(() => document.documentElement.scrollWidth);
  check(
    "results no horizontal overflow @390",
    overflowResults <= 391,
    `scrollWidth=${overflowResults}`,
  );
  await tpage.screenshot({ path: path.join(SHOTS, "v15-results-mobile.png"), fullPage: true });
  const realTouchErrors = consoleErrors.filter(
    (e) => e.startsWith("touch") && !e.includes("favicon.svg"),
  );
  check(
    "no console errors on touch flows (excl. local-only favicon CSP)",
    realTouchErrors.length === 0,
    realTouchErrors.slice(0, 3).join(" | "),
  );
  await tctx.close();

  await browser.close();
  // Server-log 404 audit: the only 404s must be /favicon.ico (local-only
  // fallback) and /does-not-exist/ (intentional 404-page check).
  let server404s = [];
  try {
    const log = fs.readFileSync("/tmp/vsf-verify/server.log", "utf8");
    server404s = [
      ...new Set(
        log
          .split("\n")
          .filter((l) => l.includes('" 404 '))
          .map((l) => {
            const m = l.match(/"GET ([^ ]+) /);
            return m ? m[1] : l;
          }),
      ),
    ];
  } catch {
    /* server log unavailable; skip */
  }
  const allowed404 = new Set(["/favicon.ico", "/valorant-sensitivity-finder/does-not-exist/"]);
  const unexpected404s = server404s.filter((p) => !allowed404.has(p));
  check(
    "server log: only expected 404s (favicon.ico + intentional 404 page)",
    unexpected404s.length === 0,
    server404s.length ? `404 paths: ${server404s.join(", ")}` : "no 404s logged",
  );
  const report = { when: new Date().toISOString(), results, consoleErrors, failedRequests };
  fs.writeFileSync("/tmp/vsf-verify/report.json", JSON.stringify(report, null, 2));
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n==== ${passed}/${results.length} checks passed ====`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(2);
});
