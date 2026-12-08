// Resolve appearance before the stylesheet and welcome screen can paint.
(() => {
  const key = "gradetrack-theme";
  const root = document.documentElement;
  const system = window.matchMedia?.("(prefers-color-scheme: dark)");
  let preference;
  try {
    const saved = localStorage.getItem(key);
    if (saved === "light" || saved === "dark") preference = saved;
  } catch { /* Storage may be blocked even when opening a local file. */ }

  function applyTheme() {
    const theme = preference ?? (system?.matches ? "dark" : "light");
    root.dataset.theme = theme;
    const toggle = document.getElementById("theme-toggle");
    if (toggle) {
      const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
      toggle.setAttribute("aria-label", label);
      toggle.title = label;
      document.querySelector('meta[name="theme-color"]').content =
        getComputedStyle(root).getPropertyValue("--header").trim();
    }
  }

  applyTheme();
  system?.addEventListener?.("change", applyTheme);
  document.addEventListener("DOMContentLoaded", () => {
    applyTheme();
    document.getElementById("theme-toggle").addEventListener("click", () => {
      preference = root.dataset.theme === "dark" ? "light" : "dark";
      applyTheme();
      try { localStorage.setItem(key, preference); } catch { /* Keep the choice for this page. */ }
    });
  });
})();
