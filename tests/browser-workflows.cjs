// Run with Node and Playwright available on NODE_PATH. Set BROWSER_CHANNEL for a system browser.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const url = pathToFileURL(path.resolve(__dirname, "../dist/index.html")).href;

async function check(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: width === 320 ? "reduce" : "no-preference" });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => d.accept());
  const el = selector => page.locator(selector);
  const action = name => el('[data-action="' + name + '"]');
  const click = selector => el(selector).click();
  const text = selector => el(selector).innerText();
  const active = () => page.evaluate(() => document.activeElement.id);
  const closed = async () => assert.equal(await el("#grade-reveal-dialog[open]").count(), 0);
  const fits = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow at " + width);
  const menu = async dest => {
    await click("#subject-tools summary");
    await click('#subject-tools [data-view="' + dest + '"]');
  };
  const record = async () => {
    const cats = el(".score-category");
    for (const [i, score] of ["8", "6", "9", "7"].entries()) {
      const category = cats.nth(i);
      if (!(await category.evaluate(c => c.open))) await category.locator(":scope > summary").click();
      await category.locator('[data-key="total"]').fill("10");
      const field = category.locator('[data-key="earned"]');
      await field.fill(score);
      await field.press("Enter");
      await field.press("Tab");
      await closed();
    }
  };
  const reveal = async (button, first) => {
    if (first) {
      await button.evaluate(b => b.addEventListener("click", () => {
        window.revealStarted = performance.now();
      }, { once: true }));
    }
    await button.click();
    if (first) {
      await el("#grade-reveal-wait").waitFor();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Tab");
      assert.equal(await active(), "grade-reveal-wait");
      assert.equal(await el("#grade-reveal-result").innerHTML(), "");
      await page.waitForTimeout(2450);
      assert.ok(await el("#grade-reveal-wait").isVisible());
    } else assert.ok(!(await el("#grade-reveal-wait").isVisible()));
    await el("#grade-reveal-value").waitFor();
    if (first) assert.ok(await page.evaluate(() => performance.now() - window.revealStarted >= 3000));
    const result = await text("#grade-reveal-value");
    await click("#grade-reveal-back");
    await closed();
    return result;
  };
  try {
    await page.goto(url);
    await click("#welcome-scores");
    const overview = el("#recorded-overview");
    const targetBox = await el(".score-summary .score-predictor").boundingBox();
    const firstBox = await el(".score-category").first().boundingBox();
    if (width <= 390) assert.ok(targetBox.y + targetBox.height <= firstBox.y);
    else assert.ok(targetBox.x >= firstBox.x + firstBox.width);
    const guidance = overview.locator('[data-action="focus-reveal-input"]');
    assert.match(await overview.innerText(), /exam score for Exam 1/);
    assert.equal(await el("#reveal-submit").count(), 0);
    await guidance.focus();
    await page.keyboard.press("Enter");
    const earned = el('[data-group="actual"][data-key="earned"]').first();
    assert.equal(await active(), await earned.getAttribute("id"));
    await earned.fill("0");
    assert.match(await overview.innerText(), /total exam points for Exam 1/);
    await guidance.click();
    assert.equal(await active(), await el('[data-group="actual"][data-key="total"]').first().getAttribute("id"));
    await record();
    const lastBox = await el(".score-category").last().boundingBox();
    assert.ok((await overview.boundingBox()).y >= lastBox.y + lastBox.height);
    assert.match(await overview.innerText(), /ready to reveal/);
    assert.doesNotMatch(await overview.ariaSnapshot(), /76\.20%/);
    await fits();
    assert.match(await text(".category-progress"), /83.00%/);
    assert.equal(await el("#predict-total").inputValue(), "10");
    assert.match(await text("#predict-total-source"), /recorded/);
    assert.match(await text("#prediction-results"), /10 pts/);
    await click("#view-plan");
    await click("#view-predictor");
    await fits();
    assert.match(await text("#prediction-results"), /10 pts/);
    await click(".prediction-details summary");
    assert.doesNotMatch(await el("#prediction-results").textContent(), /76\.20%/);
    assert.doesNotMatch(await el("#view").ariaSnapshot(), /76\.20%/);
    await el("#predict-expected").fill("8");
    assert.match(await action("reveal-scenario").innerText(), /Reveal/);
    assert.match(await reveal(action("reveal-scenario"), true), /82.15%/);
    await el("#predict-expected").fill("9");
    assert.match(await action("reveal-scenario").innerText(), /Reveal/);
    await click("#view-simulation");
    const trial = el('[data-group="trial"][data-key="earned"]').first();
    await trial.fill("11");
    assert.doesNotMatch(await text("#projection-overview"), /76\.20%/);
    await trial.fill("");
    await menu("compare");
    assert.match(await text(".compare-row"), /Reveal in Scores/);
    await click("#view-scores");
    const value = await reveal(el("#reveal-submit"), true);
    assert.match(value, /76\.20%/);
    assert.equal(await active(), "reveal-submit");
    await click("#view-plan");
    assert.match(await action("reveal-scenario").innerText(), /View/);
    assert.equal(await reveal(action("reveal-scenario"), false), value);
    const trials = el('[data-group="trial"][data-key="earned"]');
    await trials.nth(0).fill("7");
    await trials.nth(1).fill("7"); // Same overall grade, different inputs.
    assert.match(await action("reveal-scenario").innerText(), /Reveal/);
    assert.equal(await reveal(action("reveal-scenario"), true), value);
    await trials.nth(0).fill("6");
    await trials.nth(0).fill("7");
    assert.match(await action("reveal-scenario").innerText(), /Reveal/);
    await el('[data-group="trial"][data-key="total"]').nth(1).fill("15");
    await click("#view-predictor");
    assert.match(await text("#prediction-results"), /estimated scores/);
    assert.equal(await el("#predict-total").inputValue(), "15");
    assert.match(await text("#predict-total-source"), /simulated/);
    await el("#predict-total").fill("25");
    assert.match(await text("#prediction-results"), /25 pts/);
    await click("#view-scores");
    assert.equal(await el("#predict-total").inputValue(), "25");
    await el("#predict-total").fill("");
    assert.equal(await el("#predict-total").inputValue(), "");
    await click("#score-prediction-assumptions");
    await el("#view-predictor").waitFor();
    assert.equal(await el("#predict-total").inputValue(), "15");
    await click("#view-scores");
    const score = el('[data-group="actual"][data-key="earned"]').first();
    await score.fill("7");
    await score.press("Tab");
    await closed();
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    await score.fill("8");
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    await reveal(el("#reveal-submit"), true);
    await menu("settings");
    await el('[data-group="setting"][data-key="base"]').fill("0");
    await click("#view-scores");
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    await menu("settings");
    await el('[data-group="setting"][data-key="base"]').fill("15");
    await el('[data-group="category"][data-key="name"]').first().fill("Written exams");
    await click("#view-scores");
    await reveal(el("#reveal-submit"), true);
    const firstSubject = await el("#subject-switch").inputValue();
    await action("new-subject").click();
    await el("#subject-name").fill("Second subject");
    await click("#subject-submit");
    assert.equal(await el("#predict-total").inputValue(), "");
    await record();
    await click("#view-plan");
    assert.match(await action("reveal-scenario").innerText(), /Reveal/);
    await el("#subject-switch").selectOption(firstSubject);
    assert.equal(await text("#reveal-submit"), "View final grade");
    const coursework = el('[data-group="actual"][data-key="earned"]').nth(2);
    await coursework.fill("");
    const estimate = el('[data-group="reveal-estimate"]');
    assert.match(await overview.innerText(), /whole-category estimate/);
    assert.ok((await overview.boundingBox()).y >= (await estimate.boundingBox()).y + (await estimate.boundingBox()).height);
    await guidance.click();
    assert.equal(await active(), await estimate.getAttribute("id"));
    await estimate.fill("91.5"); // Same category grade as the recorded 9/10.
    await estimate.press("Tab");
    await closed();
    assert.match(await text("#recorded-overview"), /Projected final grade/);
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    await coursework.fill("9");
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    await action("remove-row").first().click();
    assert.match(await overview.innerText(), /Add an assessment in Written exams/);
    await guidance.click();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.action), "add-row");
    await click("#score-prediction-assumptions");
    const missing = page.getByRole("button", { name: "Written exams needs an assessment" });
    const category = await missing.getAttribute("data-category");
    await missing.focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.category), category);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.action), "add-row");
    assert.ok(await el("button:focus").isVisible());
    await fits();

    let sends = 0;
    await page.route("https://formspree.io/f/xbgowabv", async route => {
      const req = route.request();
      const data = await new Response(req.postDataBuffer(), {
        headers: { "content-type": req.headers()["content-type"] }
      }).formData();
      assert.deepEqual([...data.keys()].sort(), ["_gotcha", "category", "message"]);
      assert.equal(data.get("message"), "Local integration test");
      sends++;
      await route.fulfill({ status: sends === 1 ? 503 : 200, json: { ok: sends > 1 } });
    });
    await click("#help-toggle");
    await click("#feedback-launch");
    await el("#feedback-category").selectOption({ index: 1 });
    await el("#feedback-message").fill("Local integration test");
    await click("#feedback-submit");
    await page.waitForFunction(() => document.querySelector("#feedback-status").textContent.includes("still here"));
    assert.equal(await el("#feedback-message").inputValue(), "Local integration test");
    await click("#feedback-submit");
    await page.waitForFunction(() => document.querySelector("#feedback-status").textContent.includes("accepted"));
    assert.equal(sends, 2);
    assert.deepEqual(errors, []);
    console.log("PASS browser workflows at " + width + "px");
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
  try {
    await Promise.all([1280, 390, 320].map(width => check(browser, width)));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
