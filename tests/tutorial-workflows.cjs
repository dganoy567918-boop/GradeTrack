const assert = require("node:assert/strict");
const { capture } = require("./theme-workflows.cjs");

const titles = ["Welcome to GradeTrack", "Set up your subject", "Enter your actual scores",
  "Haven’t taken your final exam?", "Predict or reveal your grade", "Plan ahead with confidence"];

async function checkTutorial(browser, url, width, theme) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme: theme,
    reducedMotion: width <= 390 ? "reduce" : "no-preference" });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const el = s => page.locator(s);
  const click = s => el(s).click();
  const next = () => click("#tutorial-next");
  const skip = () => click(".tutorial-skip");
  const start = async () => { await click("#help-toggle"); await click("#tutorial-launch"); };
  const go = async n => { await start(); for (let i = 1; i < n; i++) await next(); };
  const copy = () => el("#tutorial-instructions").innerText();
  const snapshot = () => page.evaluate(() => Array.from(document.querySelectorAll("#subject-tools select, #view input, #view select"), e => [e.id, e.value, e.checked]));
  try {
    await page.goto(url);
    await click("#welcome-tutorial");
    await skip();
    assert.equal(await el("#worksheet-title").evaluate(e => document.activeElement === e), true);
    assert.match(await el(".score-intro").innerText(), /maximum points/);
    assert.match(await el(".score-category-hint").innerText(), /Leave it blank/);
    const original = await snapshot();
    const targets = [null, ".subject-toolbar", ".score-row", ".score-category:has(.score-category-hint) .score-points", "#recorded-overview", ".plan-navigation"];
    await start();
    for (let i = 0; i < titles.length; i++) {
      assert.equal(await el("#tutorial-step-title").innerText(), titles[i]);
      assert.equal(await el("#tutorial-progress").innerText(), "Step " + (i + 1) + " of 6");
      assert.equal(await el("#tutorial-meter").evaluate(e => e.value), i + 1);
      assert.ok(await el("#tutorial-step-title").evaluate(e => e === document.activeElement));
      assert.equal(await el("#grade-reveal-dialog[open]").count(), 0);
      const card = await el("#tutorial-card").boundingBox();
      assert.ok(card.x >= 0 && card.y >= 0 && card.x + card.width <= width + 1 && card.y + card.height <= 845);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const spot = await el("#tutorial-spotlight").boundingBox();
      if (targets[i]) {
        const target = await el(targets[i]).first().boundingBox();
        assert.ok(spot && target && Math.abs(spot.x - target.x) <= 5 && Math.abs(spot.y - target.y) <= 5, titles[i]);
        assert.ok(card.x >= spot.x + spot.width || card.x + card.width <= spot.x ||
          card.y >= spot.y + spot.height || card.y + card.height <= spot.y, "Card covers " + titles[i]);
      } else assert.equal(spot, null);
      if (i === 2) assert.match(await copy(), /Illustrative example: 20 out of 30 using Base 15 gives 71.67%/);
      if (i === 4) assert.match(await copy(), /Go to missing field/);
      if (i === 5) assert.equal(await el("#tutorial-next").innerText(), "Finish");
      await capture(page, "onboarding-" + (i + 1));
      if (i < 5) await next();
    }
    for (let i = 4; i >= 0; i--) {
      await click("#tutorial-back");
      assert.equal(await el("#tutorial-step-title").innerText(), titles[i]);
    }
    for (let i = 0; i < 6; i++) await next();
    assert.equal(await el("#tutorial-dialog[open]").count(), 0);
    assert.deepEqual(await snapshot(), original);
    assert.ok(await el("#help-toggle").evaluate(e => e === document.activeElement));

    if (width === 320 && theme === "dark") {
      for (let step = 1; step <= 6; step++) { await go(step); await skip(); assert.deepEqual(await snapshot(), original); }
      await page.setViewportSize({ width, height: 320 });
      await go(3);
      await el("#tutorial-inspect").press("Enter");
      assert.ok(await el("#tutorial-step-copy").isHidden());
      assert.equal(await el("#tutorial-inspect").innerText(), "Show instructions");
      await el("#tutorial-inspect").press("Space");
      assert.ok(await el("#tutorial-step-copy").isVisible());
      await page.keyboard.press("Escape");
      assert.ok(await el("#help-toggle").evaluate(e => e === document.activeElement));
    }
    if (width === 1280 && theme === "light") {
      await click("#help-toggle");
      await click('[data-action="sample"]');
      const sample = await snapshot();
      await go(3);
      assert.match(await copy(), /20 out of 30.*Base 15.*71.67%/);
      await page.keyboard.press("Escape");
      assert.deepEqual(await snapshot(), sample);
      await click("#view-plan");
      const trial = el('[data-group="trial"][data-key="earned"]').first();
      await trial.fill("12");
      const simulation = await snapshot();
      await go(6);
      await next();
      assert.deepEqual(await snapshot(), simulation);
      await click("#view-scores");
      assert.deepEqual(await snapshot(), sample);

      await click("#subject-tools summary");
      await click('#subject-tools [data-view="settings"]');
      await el("#setting-base").fill("0");
      await el('select[data-key="kind"]').filter({ has: el('option[value="final"]:checked') }).selectOption("other");
      const settings = await snapshot();
      await go(3);
      assert.match(await copy(), /20 out of 30.*Base 0.*66.67%/);
      await next();
      assert.match(await copy(), /no Final Exam category/);
      await skip();
      assert.deepEqual(await snapshot(), settings);
      await click("#view-scores");
      const earned = el('.score-category [data-key="earned"]').first();
      await earned.fill("0");
      await go(3);
      assert.match(await copy(), /0 out of 30.*Base 0.*0.00%/);
      await skip();
      assert.equal(await earned.inputValue(), "0");
      await earned.fill("31");
      await go(3);
      assert.match(await copy(), /Illustrative example/);
      await skip();
      assert.equal(await earned.inputValue(), "31");
      assert.equal(await earned.getAttribute("aria-invalid"), "true");
    }
    assert.deepEqual(errors, []);
    console.log("PASS onboarding " + theme + " " + width + "px");
  } finally { await page.close(); }
}

module.exports = { checkTutorial };
