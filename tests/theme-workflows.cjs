const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

async function capture(page, name) {
  const directory = process.env.THEME_SCREENSHOTS;
  if (!directory) return;
  await fs.mkdir(directory, { recursive: true });
  const theme = await page.locator("html").getAttribute("data-theme");
  const file = name + "-" + page.viewportSize().width + "-" + theme + ".png";
  await page.screenshot({ path: path.join(directory, file) });
}

async function checkPreferenceFallbacks(browser, url) {
  for (const mode of ["invalid", "blocked", "unsupported"]) {
    const page = await browser.newPage({ colorScheme: "dark" });
    try {
      await page.addInitScript(mode => {
        if (mode === "invalid") localStorage.setItem("gradetrack-theme", "blue");
        if (mode === "blocked") Object.defineProperty(window, "localStorage", {
          get() { throw new DOMException("Blocked", "SecurityError"); }
        });
        if (mode === "unsupported") window.matchMedia = undefined;
      }, mode);
      await page.goto(url);
      const first = mode === "unsupported" ? "light" : "dark";
      assert.equal(await page.locator("html").getAttribute("data-theme"), first);
      await page.locator("#welcome-scores").click();
      await page.locator("#theme-toggle").click();
      assert.notEqual(await page.locator("html").getAttribute("data-theme"), first);
      assert.ok(await page.locator("#subject-switch").isVisible());
    } finally { await page.close(); }
  }
  console.log("PASS invalid preference, unavailable storage, and missing media-query support");
}

// Measure sRGB colors from rendered elements, including inherited text and transparent surfaces.
async function contrast(locator, property = "color", outside = false) {
  return locator.first().evaluate((element, { property, outside }) => {
    function luminance(rgb) {
      const [r, g, b] = rgb.match(/[\d.]+/g).map(Number).map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return r * 0.2126 + g * 0.7152 + b * 0.0722;
    }
    let surface = outside ? element.parentElement : element;
    while (getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)") surface = surface.parentElement;
    const a = luminance(getComputedStyle(element)[property]);
    const b = luminance(getComputedStyle(surface).backgroundColor);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, { property, outside });
}

async function checkGuidedScreens(page) {
  const el = selector => page.locator(selector);
  await el("#help-toggle").click();
  await el("#tutorial-launch").click();
  await el("#tutorial-next").click();
  assert.ok(await contrast(el(".tutorial-step h3")) >= 4.5);
  await capture(page, "tutorial");
  await el(".tutorial-skip").click();
  await el("#subject-tools summary").click();
  await el('[data-action="rename"]').click();
  assert.ok(await contrast(el("#subject-name")) >= 4.5);
  await capture(page, "subject");
  await el('[data-action="cancel-dialog"]').click();
  await el("#subject-tools summary").click();
  await el('#subject-tools [data-view="settings"]').click();
  assert.ok(await contrast(el("#setting-base")) >= 4.5);
  await capture(page, "settings");
  await el("#view-scores").click();
}

async function checkThemes(browser, url, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme: "light", reducedMotion: "reduce" });
  page.setDefaultTimeout(6000);
  const el = selector => page.locator(selector);
  const toggle = el("#theme-toggle");
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at " + width);
  try {
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await el("html").getAttribute("data-theme"), "light");
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    if (width === 390) {
      await capture(page, "welcome");
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
      await capture(page, "welcome");
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    }
    await el("#welcome-scores").click();
    await el('[data-action="new-subject"]').click();
    await el("#subject-name").fill("Theme test");
    await el("#subject-submit").click();
    const subject = await el("#subject-switch").inputValue();
    const earned = el('.score-category [data-key="earned"]').first();
    const total = el('.score-category [data-key="total"]').first();
    const summary = el(".score-category > summary").first();
    if (!await earned.isVisible()) await summary.click();
    await total.fill("10");
    await earned.fill("8");
    await earned.press("Tab");

    for (const theme of ["light", "dark"]) {
      if (theme === "dark") {
        await toggle.focus();
        await page.keyboard.press("Enter");
      }
      assert.equal(await el("html").getAttribute("data-theme"), theme);
      assert.equal(await toggle.getAttribute("aria-label"), theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
      assert.ok(await el(theme === "dark" ? ".theme-sun" : ".theme-moon").isVisible());
      assert.ok(!await el(theme === "dark" ? ".theme-moon" : ".theme-sun").isVisible());
      assert.equal(await el("#subject-switch").inputValue(), subject);
      assert.equal(await earned.inputValue(), "8");
      assert.match(await el(".category-progress").first().innerText(), /83.00%/);
      const [logo, button, help, header] = await Promise.all([".brand","#theme-toggle","#help-toggle",".masthead-inner"].map(s => el(s).boundingBox()));
      assert.ok(logo.x < button.x && logo.x + logo.width <= button.x);
      assert.ok(Math.abs(help.x - button.x - button.width - 8) < 1);
      assert.ok(button.width >= 44 && button.height >= 44 && button.height === help.height && button.y === help.y);
      assert.ok(Math.abs(logo.x - header.x - (header.x + header.width - help.x - help.width)) < 1);
      const ratios = {};
      for (const selector of ["#subject-switch",'[data-action="new-subject"]',".score-category-name",".weight-label",".category-progress",".assessment-grade strong",".row-grade-details summary",".button.add-assessment",".grade-note",".score-status.passing",".reveal-launch"]) {
        ratios[selector] = await contrast(el(selector));
        assert.ok(ratios[selector] >= 4.5, selector + " text ratio " + ratios[selector]);
      }
      for (const selector of ["#subject-switch",".score-points input",".button.add-assessment","#theme-toggle"]) {
        const ratio = await contrast(el(selector), "borderTopColor", true);
        assert.ok(ratio >= 3, selector + " boundary ratio " + ratio);
        ratios[selector + " border"] = ratio;
      }
      await earned.fill("0");
      assert.ok(await contrast(el(".score-status.error")) >= 4.5);
      await earned.fill("8");
      assert.equal(await el(".assessment-grade").first().evaluate(e => getComputedStyle(e).backgroundColor),
        theme === "dark" ? "rgb(56, 37, 47)" : "rgb(249, 237, 241)");
      assert.equal(await el(".assessment-grade-summary").first().evaluate(e => getComputedStyle(e).backgroundColor), "rgba(0, 0, 0, 0)");
      await page.evaluate(() => window.scrollTo(0, 0));
      await fits();
      await capture(page, "scores");
      await el("#recorded-overview").scrollIntoViewIfNeeded();
      await capture(page, "adaptive");
      await el("#view-plan").click();
      await fits();
      await capture(page, "plan");
      await el("#view-scores").click();
      await el("#help-toggle").click();
      await el("#feedback-launch").click();
      await fits();
      assert.ok(await contrast(el("#feedback-privacy")) >= 4.5);
      assert.ok(await contrast(el("#feedback-submit")) >= 4.5);
      assert.ok(await contrast(el("#feedback-message"), "borderTopColor", true) >= 3);
      await capture(page, "feedback");
      await el("#feedback-close").click();
      await page.waitForFunction(() => document.activeElement.id === "help-toggle");
      if (width === 390) await checkGuidedScreens(page);
      if (width === 1280) console.log(theme, Object.fromEntries(Object.entries(ratios).map(([k,v]) => [k, +v.toFixed(2)])));
    }
    await page.emulateMedia({ colorScheme: "dark" });
    await el("#help-toggle").click();
    await page.keyboard.press("Shift+Tab");
    assert.ok(await toggle.evaluate(e => e === document.activeElement && e.matches(":focus-visible") && getComputedStyle(e).outlineStyle !== "none"));
    await page.keyboard.press("Space");
    assert.equal(await el("html").getAttribute("data-theme"), "light");
    assert.ok(await el("#help-options").evaluate(e => e.open));
    await page.reload();
    assert.equal(await el("html").getAttribute("data-theme"), "light");
    assert.deepEqual(await page.evaluate(() => Object.entries(localStorage)), [["gradetrack-theme", "light"]]);
    assert.equal(await el("#subject-switch option").count(), 1);
    console.log("PASS themes at " + width + "px");
  } finally { await page.close(); }
}

module.exports = { capture, checkPreferenceFallbacks, checkThemes };
