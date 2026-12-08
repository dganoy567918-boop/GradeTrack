// Run with Node and Playwright available on NODE_PATH. Set BROWSER_CHANNEL for a system browser.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const url = pathToFileURL(path.resolve(__dirname, "../dist/index.html")).href;

const { checkThemes, checkPreferenceFallbacks, capture } = require("./theme-workflows.cjs");

const { checkTutorial } = require("./tutorial-workflows.cjs");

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
  const checkTourResult = async expected => {
    if (width !== 1280) return;
    await click("#help-toggle");
    await click("#tutorial-launch");
    for (let step = 1; step < 5; step++) await click("#tutorial-next");
    assert.match(await text("#tutorial-instructions"), expected);
    assert.doesNotMatch(await text("#tutorial-instructions"), /76[.]20%/);
    await closed();
    await page.keyboard.press("Escape");
  };
  const record = async () => {
    for (const [name, score] of [["Exam 1", "8"], ["Coursework 1", "9"], ["Participation 1", "7"], ["Final Exam", "6"]]) {
      const category = el(".score-category").filter({ has: page.getByLabel("Assessment name for " + name, { exact: true }) });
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
      if (width === 1280) await capture(page, "countdown");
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
    if (width === 1280) await capture(page, "reveal");
    await click("#grade-reveal-back");
    await closed();
    return result;
  };
  try {
    await page.goto(url);
    await click("#welcome-scores");
    const overview = el("#recorded-overview");
    assert.equal(await el(".score-predictor, .score-summary, #predict-total").count(), 0);
    const titles = await el(".score-category-name").allTextContents();
    assert.deepEqual(titles.slice(0, 3), ["Exams", "Quizzes, Assignments, Plates", "Boardwork, Seatwork, Oral Recitation"]);
    assert.match(titles[3], /^Final Exam/);
    assert.ok(await el(".score-category-hint").isVisible());
    for (const weight of await el(".score-category .weight-label").all()) {
      assert.ok(await weight.evaluate(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects().length === 1;
      }), "Category weight fits on one line");
    }
    const column = await el(".score-layout").boundingBox();
    const firstBox = await el(".score-category").first().boundingBox();
    assert.ok(Math.abs(firstBox.width - column.width) < 2);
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
    await checkTourResult(/Reveal final grade to see your completed course grade/);
    const lastBox = await el(".score-category").last().boundingBox();
    assert.ok((await overview.boundingBox()).y >= lastBox.y + lastBox.height);
    assert.match(await overview.innerText(), /ready to reveal/);
    assert.doesNotMatch(await overview.ariaSnapshot(), /76\.20%/);
    await fits();
    assert.match(await text(".category-progress"), /83.00%/);
    const finalCategory = el(".score-category").filter({ has: el(".score-category-hint") });
    const finalEarned = finalCategory.locator('[data-key="earned"]');
    const finalTotal = finalCategory.locator('[data-key="total"]');
    await finalEarned.fill("");
    await finalTotal.fill("");
    await checkTourResult(/Choose View final exam target/);
    await action("show-target").click();
    assert.match(await overview.innerText(), /% raw/);
    assert.equal(await active(), "score-reveal-title");
    await closed();
    await checkTourResult(/Choose Review assumptions/);
    await menu("settings");
    await el("#setting-target").fill("100");
    await click("#view-scores");
    assert.match(await overview.innerText(), /unreachable/i);
    await menu("settings");
    await el("#setting-target").fill("25");
    await click("#view-scores");
    assert.match(await overview.innerText(), /zero points/);
    await menu("settings");
    await el("#setting-target").fill("75");
    await click("#view-scores");
    await finalTotal.fill("10");
    assert.match(await overview.innerText(), /10 pts/);
    assert.match(await overview.innerText(), /whole points/);
    await finalEarned.fill("0");
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    await finalEarned.fill("");
    assert.match(await overview.innerText(), /10 pts/);
    await action("review-target").click();
    assert.equal(await active(), "predict-total");
    assert.equal(await el("#predict-total").inputValue(), "10");
    await click("#view-scores");
    await finalEarned.fill("6");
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
    await click("#theme-toggle");
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    assert.doesNotMatch(await overview.ariaSnapshot(), /76\.20%/);
    const value = await reveal(el("#reveal-submit"), true);
    assert.match(value, /76\.20%/);
    assert.equal(await active(), "reveal-submit");
    await click("#theme-toggle");
    assert.equal(await text("#reveal-submit"), "View final grade");
    await checkTourResult(/View final grade to see your completed course grade/);
    assert.equal(await reveal(el("#reveal-submit"), false), value);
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
    await el("#predict-total").fill("");
    assert.equal(await el("#predict-total").inputValue(), "");
    await el("#predict-expected").focus();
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
    await finalEarned.fill("");
    assert.equal(await el("#reveal-submit").count(), 0);
    assert.doesNotMatch(await overview.ariaSnapshot(), /76[.]20%/);
    await finalEarned.fill("6");
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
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
    assert.equal(await action("show-target").count(), 0);
    await record();
    await click("#view-plan");
    assert.match(await action("reveal-scenario").innerText(), /Reveal/);
    await el("#subject-switch").selectOption(firstSubject);
    assert.equal(await text("#reveal-submit"), "View final grade");
    const coursework = el(".score-category").filter({ hasText: "Quizzes, Assignments, Plates" }).locator('[data-key="earned"]');
    await coursework.fill("");
    const estimate = el('[data-group="reveal-estimate"]');
    assert.match(await overview.innerText(), /whole-category estimate/);
    assert.ok((await overview.boundingBox()).y >= (await estimate.boundingBox()).y + (await estimate.boundingBox()).height);
    await guidance.click();
    assert.equal(await active(), await coursework.getAttribute("id"));
    await estimate.fill("91.5"); // Same category grade as the recorded 9/10.
    await estimate.press("Tab");
    await closed();
    assert.match(await text("#recorded-overview"), /Projected final grade/);
    await checkTourResult(/projected grade using estimated coursework/);
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    await finalEarned.fill("");
    if (await action("show-target").count()) await action("show-target").click();
    assert.match(await overview.innerText(), /whole-category estimates for Quizzes/);
    const targetValue = await overview.locator(".projection-grade").innerText();
    await action("review-target").click();
    assert.equal(await el("#prediction-results .projection-grade").innerText(), targetValue);
    await click("#view-scores");
    await finalEarned.fill("6");
    await coursework.fill("9");
    assert.equal(await text("#reveal-submit"), "Reveal final grade");
    await action("remove-row").first().click();
    assert.match(await overview.innerText(), /Add an assessment in Written exams/);
    await guidance.click();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.action), "add-row");
    await click("#view-plan");
    await click("#view-predictor");
    const missing = page.getByRole("button", { name: "Written exams needs an assessment" });
    const category = await missing.getAttribute("data-category");
    await missing.focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.category), category);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.action), "add-row");
    assert.ok(await el("button:focus").isVisible());
    await fits();

    await menu("settings");
    const finalType = el('select[data-key="kind"]').filter({ has: el('option[value="final"]:checked') });
    const finalId = await finalType.getAttribute("data-category");
    await el(`#cat-${finalId}-name`).fill("End-of-term assessment");
    await click("#view-scores");
    assert.match(await el(".score-category-name").last().innerText(), /End-of-term assessment/);
    await menu("settings");
    await finalType.selectOption("other");
    await click("#view-scores");
    assert.equal(await el(".score-category-hint").count(), 0);
    assert.equal(await el(".score-category-name").nth(1).innerText(), "End-of-term assessment");
    assert.equal(await action("show-target").count(), 0);

    if (width === 320) await click("#theme-toggle");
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
    for (const theme of ["light", "dark"]) {
      await Promise.all([1280, 768, 390, 320].map(width => checkTutorial(browser, url, width, theme)));
    }
    await checkPreferenceFallbacks(browser, url);
    await Promise.all([1280, 768, 390, 320].map(width => checkThemes(browser, url, width)));
    await Promise.all([1280, 390, 320].map(width => check(browser, width)));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
