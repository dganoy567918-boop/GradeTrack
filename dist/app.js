(() => {
  "use strict";

  const grading = window.GradeTrackGrading;
  const calculator = window.GradeTrackCalculator;
  const model = window.GradeTrackSubjects;
  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const icons = {
    compare: '<path d="M4 20h16M7 16V9m5 7V4m5 12v-5"/>',
    settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="var(--icon-fill,white)"/><circle cx="15" cy="17" r="2" fill="var(--icon-fill,white)"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
  };
  const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  const percent = value => value === null || value === undefined ? "—" : `${value.toFixed(2)}%`;
  const compact = value => value === null || value === undefined ? "—" : Number(value.toFixed(6)).toString();
  const contribution = value => value === null || value === undefined ? "—" : `${value.toFixed(2)} pp`;
  const minimum = (value, total) => {
    if (value === null || value === undefined) return "—";
    if (grading.nearlyEqual(value, total)) return String(total);
    if (total < 0.01 || value > Number.MAX_SAFE_INTEGER / 100) return String(value);
    const scaled = value * 100;
    const nearest = Math.round(scaled);
    const rounded = (grading.nearlyEqual(scaled, nearest) ? nearest : Math.ceil(scaled)) / 100;
    return value < total && rounded >= total ? String(total) : rounded.toFixed(2);
  };
  const nameOf = (item, fallback) => item.name.trim() || fallback;
  const checked = value => value ? " checked" : "";
  const selected = value => value ? " selected" : "";
  const setText = (element, value) => { if (element && element.textContent !== value) element.textContent = value; };

  const subjects = [model.subject("My subject")];
  const scoreDisclosures = new Map();
  const openedTargets = new WeakMap();
  let activeId = subjects[0].id;
  let view = "scores";
  let editingSubject = false;
  let announceTimer;
  const tutorialDialog = $("#tutorial-dialog");
  const canShowTutorial = typeof tutorialDialog?.showModal === "function";
  const gradeRevealDialog = $("#grade-reveal-dialog");
  const canShowGradeReveal = typeof gradeRevealDialog?.showModal === "function";
  const reduceRevealMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: true };
  const revealAudio = window.GradeTrackRevealAudio;
  const revealDuration = 3000;
  const planningViews = ["simulation", "predictor"];
  let gradeRevealStage = "closed";
  let revealTimer;
  let revealFrame;
  let revealDeadline;
  let revealSecond;
  let gradeRevealSnapshot;
  let gradeRevealOrigin;
  const tutorialSteps = [
    {
      title: "Welcome to GradeTrack",
      describe: () => ({
        copy: "Calculate your grades, find out what score you need to pass, and explore possible academic results.",
        note: "No account required. Your scores are not saved after refreshing or closing the page.",
      }),
    },
    {
      title: "Set up your subject", view: "scores",
      describe: () => ({
        target: $(".subject-toolbar"),
        copy: "Create or select a subject. Open Grading settings from Subject options to verify that your grading base, passing threshold, and category weights match your syllabus.",
        note: "Different subjects may use different grading systems.",
      }),
    },
    { title: "Enter your actual scores", view: "scores", describe: tutorialScore },
    { title: "Haven’t taken your final exam?", view: "scores", describe: tutorialFinal },
    { title: "Predict or reveal your grade", view: "scores", describe: tutorialResult },
    {
      title: "Plan ahead with confidence", view: "simulation",
      describe: () => ({
        target: $(".plan-navigation"),
        copy: "Use Plan ahead to try estimated scores or review your final exam requirements. The predictor also lets you enter a total and plan for equally weighted questions.",
        note: "Hypothetical scores stay separate unless you choose Apply to recorded scores and confirm.",
      }),
    },
  ];
  let tutorialStepIndex = 0;
  let tutorialOrigin;
  let tutorialAnchor;
  const current = () => subjects.find(subject => subject.id === activeId);
  const calculations = subject => ({ ...subject, categories: model.activeCategories(subject) });

  function announce(message, delay = 0) {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => setText($("#announcer"), message), delay);
  }

  function button(action, text, options = {}) {
    return `<button type="button" class="button ${options.className ?? ""}" data-action="${action}"
      ${options.id ? ` id="${options.id}"` : ""}${options.data ?? ""}
    >${options.icon ? icon(options.icon) : ""}${text}</button>`;
  }

  function removeButton(action, label, data) {
    return `<button class="icon-button remove" type="button" data-action="${action}" ${data}
      aria-label="${esc(label)}" title="${esc(label)}">${icon("x")}</button>`;
  }

  function numeric({ id, label, value, group, key, data = "", placeholder = "", context = "", integer = false }) {
    return `<div class="field">
      <label for="${id}">${esc(label)}</label>
      <input id="${id}" type="number" inputmode="${integer ? "numeric" : "decimal"}" step="${integer ? "1" : "any"}"
        value="${esc(value)}" placeholder="${esc(placeholder)}" data-group="${group}" data-key="${key}" ${data}
        ${context ? `aria-label="${esc(label)} for ${esc(context)}"` : ""}
        aria-describedby="${id}-error" autocomplete="off">
      <p class="field-error" id="${id}-error"></p>
    </div>`;
  }

  function inputError(id, message = "") {
    const control = $(`#${id}`);
    if (!control) return;
    setText($(`#${id}-error`), message);
    if (message) control.setAttribute("aria-invalid", "true");
    else control.removeAttribute("aria-invalid");
  }

  function renderSubjectTools() {
    $("#subject-tools").innerHTML = `<div class="subject-toolbar">
      <div class="field subject-picker">
        <label for="subject-switch">Subject</label>
        <select id="subject-switch">${subjects.map(subject => `<option value="${subject.id}"${selected(activeId === subject.id)}>${esc(subject.name)}</option>`).join("")}</select>
      </div>
      <div class="subject-actions">
        ${button("new-subject", "Add subject")}
        <details class="action-disclosure">
          <summary class="button">Subject options</summary>
          <div class="action-panel">
            ${button("view", "Grading settings", { data: ' data-view="settings"', icon: "settings" })}
            ${button("view", "Compare subjects", { data: ' data-view="compare"', icon: "compare" })}
            ${button("rename", "Rename subject")}
            ${button("remove-subject", "Remove subject", { className: "danger" })}
          </div>
        </details>
      </div>
    </div>`;
  }

  function renderHeader() {
    const planning = planningViews.includes(view);
    const navButton = (id, destination, label, active) =>
      `<button type="button" id="${id}" data-action="view" data-view="${destination}"${active ? ' aria-current="page"' : ""}>${label}</button>`;
    $("#workspace-header").innerHTML = `
      <nav class="view-nav" aria-label="Calculator">
        ${navButton("view-scores", "scores", "Scores", view === "scores")}
        ${navButton("view-plan", planning ? view : "simulation", "Plan ahead", planning)}
      </nav>
      ${planning ? `<nav class="plan-navigation" aria-label="Planning tools">
        ${navButton("view-simulation", "simulation", "Try different scores", view === "simulation")}
        ${navButton("view-predictor", "predictor", "Find the score I need on the final", view === "predictor")}
      </nav>` : ""}
      ${view === "compare" ? '<h1 class="view-title" tabindex="-1">Compare subjects</h1>' : ""}`;
  }

  function assessmentAddLabel(category) {
    if (category.kind === "exam") return "Add exam assessment";
    if (category.kind === "final") return "Add final exam assessment";
    const name = category.name.trim();
    if (name.toLowerCase() === "coursework") return "Add coursework assessment";
    return name ? `Add assessment to ${name}` : "Add assessment";
  }

  const assessmentLabels = {
    exam: { score: "Exam score", total: "Total exam points" },
    final: { score: "Final exam score", total: "Total final exam points" },
    coursework: { score: "Coursework score", total: "Total coursework points" },
    other: { score: "Score", total: "Total points" },
  };

  function assessmentScoreLabels(category) {
    const coursework = category.kind === "other" && category.name.trim().toLowerCase() === "coursework";
    return assessmentLabels[coursework ? "coursework" : category.kind] ?? assessmentLabels.other;
  }

  function weightBadge(weight) {
    const label = grading.percentage(weight) === null ? "Weight needed" : `${weight}% weight`;
    return `<span class="weight-label">${esc(label)}</span>`;
  }

  function scoreCategory(category, initiallyOpen = false) {
    const title = nameOf(category, "Untitled category");
    const direct = category.mode === "contribution";
    const data = `data-category="${category.id}"`;
    const disclosure = `category-${category.id}`;
    const labels = assessmentScoreLabels(category);
    const rows = category.rows.map(row => {
      const name = nameOf(row, "Untitled assessment");
      const scope = `data-row="${row.id}"`;
      if (direct) return `<div class="direct-field">
        ${numeric({ id: `actual-${row.id}-earned`, label: "Weighted points earned", context: name, value: row.earned, group: "actual", key: "earned", data: scope, placeholder: "—" })}
        <span class="direct-cap">out of ${esc(category.weight)} weighted points</span>
        <span id="row-${row.id}-status"></span>
      </div>`;
      return `<div class="score-row" id="row-${row.id}">
        <div class="score-row-heading">
          <label class="sr-only" for="name-${row.id}">Assessment name for ${esc(name)}</label>
          <input id="name-${row.id}" class="name-input" value="${esc(row.name)}" maxlength="80" placeholder="Assessment name"
            data-group="row-name" ${scope} ${data} autocomplete="off">
          ${removeButton("remove-row", `Remove ${name}`, `${data} ${scope}`)}
        </div>
        <div class="score-points">
          ${numeric({ id: `actual-${row.id}-earned`, label: labels.score, context: name, value: row.earned, group: "actual", key: "earned", data: scope, placeholder: "—" })}
          ${numeric({ id: `actual-${row.id}-total`, label: labels.total, context: name, value: row.total, group: "actual", key: "total", data: scope, placeholder: "—" })}
        </div>
        <div class="assessment-grade">
          <div class="assessment-grade-summary">
            <span>Grade for this assessment</span>
            <span class="assessment-status" id="row-${row.id}-status"></span>
          </div>
          <strong id="row-${row.id}-adjusted"></strong>
        </div>
        <details class="row-grade-details" data-score-disclosure="grade-${row.id}"${scoreDisclosures.get(`grade-${row.id}`) ? " open" : ""}>
          <summary>Grade details<span class="sr-only"> for <span id="grade-details-name-${row.id}">${esc(name)}</span></span></summary>
          <div class="grade-details-content">
            <div class="raw-grade"><span>Raw percentage</span> <strong id="row-${row.id}-raw"></strong></div>
            <p id="row-${row.id}-formula"></p>
            <p id="row-${row.id}-contribution" hidden></p>
          </div>
        </details>
      </div>`;
    }).join("");
    return `<details class="panel score-category" data-score-disclosure="${disclosure}"${(scoreDisclosures.get(disclosure) ?? initiallyOpen) ? " open" : ""}>
      <summary>
        <span class="score-category-name">${esc(title)}${category.kind === "final"
          ? '<small class="score-category-hint">Haven’t received your final score? Leave it blank to find out what you need to pass.</small>' : ""}</span>
        <span class="score-category-meta">
          ${weightBadge(category.weight)}
          <span class="recorded-count" id="category-${category.id}-count"></span>
        </span>
      </summary>
      ${category.kind === "exam" ? `<p class="category-progress" id="category-${category.id}-progress"></p>` : ""}
      ${!direct && category.rows.length > 1 ? `<div class="category-quick-add">${button("add-row", esc(assessmentAddLabel(category)), { className: "small", icon: "plus", data })}</div>` : ""}
      ${rows || '<p class="panel-body">Add an assessment to enter scores for this category.</p>'}
      ${direct ? "" : `<div class="category-footer">${button("add-row", `<span>${esc(assessmentAddLabel(category))}</span>`,
        { className: "add-assessment", icon: "plus", data })}</div>`}
    </details>`;
  }

  function renderScores(subject) {
    const categories = model.activeCategories(subject);
    const [first, ...other] = [...categories.filter(c => c.kind !== "final"), ...categories.filter(c => c.kind === "final")];
    return `<div class="score-layout">
      <header class="score-intro"><h1 id="worksheet-title" tabindex="-1">Enter scores</h1>
        <p>Enter the points you earned and the maximum points available. Your assessment grade updates automatically.</p>
      </header>
      <div class="score-entry">
        ${first ? scoreCategory(first, true) : '<p class="panel panel-body">Add a category in Grading settings to start entering scores.</p>'}
        ${other.length ? `<div class="score-extra">${other.map(category => scoreCategory(category)).join("")}</div>` : ""}
        <section id="score-reveal-estimates" class="panel score-reveal-estimates" aria-labelledby="score-estimates-title" hidden></section>
        <section id="recorded-overview" class="recorded-overview" aria-labelledby="score-reveal-title" hidden></section>
      </div>
      <details class="panel course-breakdown" data-score-disclosure="course-${subject.id}"${scoreDisclosures.get(`course-${subject.id}`) ? " open" : ""}>
        <summary>Course breakdown</summary>
        <div id="recorded-details"></div>
      </details>
    </div>`;
  }

  function bandMarkup(grade, subject) {
    if (!subject.scaleEnabled) return "";
    const band = grading.equivalency(grade, model.activeScale(subject));
    if (!band) return "";
    const label = `${band.letter} · ${band.points}`;
    const description = band.description?.trim();
    return `<span class="band">${esc(description ? `${label} · ${description}` : label)}</span>`;
  }

  function missingCard(message, action, data) {
    return `<header><h2 id="score-reveal-title">Complete your scores</h2></header><p class="grade-note">${esc(message)}</p>
      ${button(action, "Go to missing field", { className: "reveal-launch", data })}`;
  }

  function scoreRevealMarkup(subject, recorded, reveal) {
    if (reveal.settingsIssue) {
      let focus = recorded.base === null ? "#setting-base" : "#setting-target";
      if (!recorded.weights.valid) {
        const category = recorded.categories.find(item => item.weight === null) ?? recorded.categories[0];
        focus = category ? `#cat-${category.id}-weight` : "[data-action='add-category']";
      }
      return missingCard(reveal.settingsIssue, "view", ` data-view="settings" data-focus="${focus}"`);
    }
    const { chosen, options } = predictionSetup(subject);
    const awaitingFinal = chosen && chosen.row.earned === "" && Number(chosen.category.weight) > 0;
    if (!awaitingFinal && reveal.ready && canShowGradeReveal) {
      const estimated = reveal.estimates.length > 0;
      const note = estimated ? "Your projected final grade includes estimated coursework."
        : "All required scores are recorded. Your final course grade is ready to reveal.";
      return `<header><h2 id="score-reveal-title">${estimated ? "Projected final grade" : "Final course grade"}</h2></header>
        ${reveal.revealed ? "" : `<p class="grade-note">${note}</p>`}
        ${button("open-grade-reveal", reveal.revealed ? "View final grade" : "Reveal final grade", {
          id: "reveal-submit", className: "reveal-launch", data: ' aria-haspopup="dialog"',
        })}`;
    }

    let missing = reveal.missingScore;
    if (awaitingFinal) {
      const actual = recorded.categories.find(category => category.id === chosen.category.id).rows.find(row => row.id === options.rowId);
      if (actual.errors.total) return missingCard(actual.errors.total, "focus-reveal-input", ` data-focus="#actual-${options.rowId}-total"`);
      const result = finalTarget(subject, reveal, options);
      if (result.state !== "pending") {
        if (openedTargets.get(subject) === options.rowId) {
          return predictionMarkup(result, subject, true) + button("review-target", "Review assumptions", { className: "reveal-launch" });
        }
        return `<header><h2 id="score-reveal-title">Final exam target</h2></header>
          <p class="grade-note">Find out what score you need on your final exam to pass.</p>
          ${button("show-target", "View final exam target", { className: "reveal-launch" })}
          <p class="grade-note">No actual final exam score required.</p>`;
      }
      if (!result.missing?.length) return missingCard(result.reason, "review-target", ' data-focus="#predict-total"');
      const category = model.activeCategories(subject).find(item => result.missing.includes(item.id));
      const row = result.missingRows.find(item => category.rows.some(r => r.id === item.id));
      missing = { category, row };
      if (row && subject.trials[row.id]) {
        const key = row.errors.total || (row.earned !== null && !row.total) ? "total" : "earned";
        const name = nameOf(category.rows.find(r => r.id === row.id), "Assessment");
        return missingCard(`Check the ${key === "total" ? "total points" : "expected score"} for ${name} in Plan Ahead.`,
          "review-target", ` data-focus="#trial-${row.id}-${key}"`);
      }
    }
    const estimate = reveal.estimates.find(entry => entry.estimate === null && (!missing || entry.category.id === missing.category.id));
    if (estimate && estimate.input !== "") return missingCard(
      `Enter an estimate from 0 to 100 for ${nameOf(estimate.category, "this category")}.`,
      "focus-reveal-input", ` data-focus="#reveal-estimate-${estimate.category.id}"`);
    if (!missing && estimate) {
      const category = estimate.category;
      const actual = recorded.categories.find(c => c.id === category.id);
      missing = { category, row: actual.rows.find(row => !row.valid) };
    }
    if (!missing) return "";
    const { category, row } = missing;
    const title = nameOf(category, "this category");
    if (!row) return missingCard(`Add an assessment in ${title}.`, "focus-reveal-input",
      ` data-focus="[data-action='add-row'][data-category='${category.id}']"`);
    const key = row.errors.total ? "total" : "earned";
    const field = category.mode === "contribution" ? "weighted points earned"
      : assessmentScoreLabels(category)[key === "earned" ? "score" : "total"].toLowerCase();
    const assessment = category.rows.find(item => item.id === row.id);
    const alternative = estimate?.category.id === category.id ? " You can also enter a whole-category estimate below the assessments." : "";
    return missingCard(`Check the ${field} for ${nameOf(assessment, "this assessment")} in ${title}.${alternative}`,
      "focus-reveal-input", ` data-focus="#actual-${row.id}-${key}"`);
  }

  function detailsMarkup(result, subject, hideFinalResult) {
    const exams = result.exams;
    return `<section class="panel compact-panel">
      <h2>Exam progress</h2>
      <dl class="summary-list">
        <div><dt>Exam average</dt><dd>${percent(exams.average)}</dd></div>
        <div><dt>Completed</dt><dd>${exams.completed} of ${exams.total}</dd></div>
        <div><dt>Remaining</dt><dd>${exams.total - exams.completed}</dd></div>
        <div><dt>Passed / Below passing</dt><dd>${exams.passing ?? "—"} / ${exams.below ?? "—"}</dd></div>
      </dl>
    </section>
    <section class="panel compact-panel">
      <h2>Weighted contribution</h2>
      <dl class="summary-list weights-list">
        ${model.activeCategories(subject).map((category, index) => {
          const recorded = result.categories[index];
          const average = recorded.average === null ? "" : `Average ${percent(recorded.average)}`;
          return `<div><dt>${esc(nameOf(category, "Untitled category"))}<small>${average}</small></dt><dd>${result.weights.valid ? contribution(recorded.contribution) : "—"}</dd></div>`;
        }).join("")}
        ${hideFinalResult ? "" : `<div class="total-line"><dt>Recorded total</dt><dd>${contribution(result.weighted)}</dd></div>`}
      </dl>
      <p class="panel-note">Contributions are shown in percentage points (pp).</p>
    </section>`;
  }

  function assessmentStatus(grade, target) {
    if (target === null) return { label: "Recorded", tone: "quiet" };
    return grading.meets(grade, target)
      ? { label: "Passed", tone: "passing" }
      : { label: "Below passing", tone: "error" };
  }

  function statusMarkup(row, target) {
    if (Object.keys(row.errors).length) return '<span class="score-status error">Check score</span>';
    if (row.adjusted === null) {
      return row.total > 0 || row.earned !== null ? '<span class="score-status quiet">Incomplete</span>'
        : '<span class="score-status quiet">Unrecorded</span>';
    }
    const { label, tone } = assessmentStatus(row.adjusted, target);
    return `<span class="score-status ${tone}">${label}</span>`;
  }

  function writeScores(result, subject, reveal) {
    const hideFinalResult = reveal.complete;
    const overview = $("#recorded-overview");
    const markup = scoreRevealMarkup(subject, result, reveal);
    overview.innerHTML = markup;
    overview.hidden = !markup;
    $("#recorded-details").innerHTML = detailsMarkup(result, subject, hideFinalResult);
    if (canShowGradeReveal) writeScoreEstimates(reveal.estimates);
    for (const category of result.categories) {
      setText($(`#category-${category.id}-count`), `${category.completed} of ${category.rows.length} recorded`);
      setText($(`#category-${category.id}-progress`), `Recorded exam average ${percent(category.average)}`);
      for (const row of category.rows) {
        setText($(`#row-${row.id}-raw`), percent(row.raw));
        setText($(`#row-${row.id}-adjusted`), percent(row.adjusted));
        setText($(`#row-${row.id}-formula`), result.base === null ? "Set the grading base in Grading settings."
          : `Grade = base + (100 − base) × (score ÷ total points). This subject uses Base ${compact(result.base)}.`);
        const weighted = $(`#row-${row.id}-contribution`);
        if (weighted) {
          weighted.hidden = !result.weights.valid || row.contribution == null;
          if (!weighted.hidden) setText(weighted, `Course contribution: ${contribution(row.contribution)}`);
        }
        const status = $(`#row-${row.id}-status`);
        status.innerHTML = status.classList.contains("assessment-status") && row.adjusted === null
          ? "" : statusMarkup(row, result.target);
        inputError(`actual-${row.id}-earned`, row.errors.earned);
        inputError(`actual-${row.id}-total`, row.errors.total);
      }
    }
  }

  function renderSettings(subject) {
    const categories = model.activeCategories(subject);
    return `<div class="settings-layout">
      <section class="panel">
        <header class="panel-heading"><h1 class="view-title" tabindex="-1">Grading settings</h1><p>For ${esc(subject.name)}, match the grading base, passing threshold, and category weights to your syllabus.</p></header>
        <div class="panel-body settings-group">
          <div class="form-grid">
            ${numeric({ id: "setting-base", label: "Grading base (%)", value: subject.base, group: "setting", key: "base" })}
            ${numeric({ id: "setting-target", label: "Passing threshold (%)", value: subject.target, group: "setting", key: "target" })}
          </div>
          <p class="formula">Adjusted grade = Base + (100 − Base) × (Score ÷ Total points)</p>
        </div>
        <div class="panel-body settings-group">
          <div class="section-head"><div><h3>Assessment categories</h3><p>Weights must total 100%.</p></div>
            ${button("add-category", "+ Add category", { className: "small" })}
          </div>
          ${subject.combined ? `<label class="checkbox"><input type="checkbox" data-group="combined"${checked(subject.combined.enabled)}>
            <span>Use one combined participation contribution (${esc(subject.combined.group.weight)} weighted points)</span></label>
            <p class="panel-note">This replaces the two participation categories in calculations. Their scores are kept for when you switch back.</p>` : ""}
          <div class="category-settings">
            ${categories.map(category => {
              const direct = category.mode === "contribution";
              const data = `data-category="${category.id}"`;
              if (direct) return `<div class="combined-setting"><strong>${esc(category.name)}</strong><span>${esc(category.weight)}%</span></div>`;
              return `<div class="category-controls">
                <div class="field category-name"><label for="cat-${category.id}-name">Category name</label>
                  <input id="cat-${category.id}-name" value="${esc(category.name)}" maxlength="80" autocomplete="off"
                    data-group="category" data-key="name" ${data} placeholder="Category name"></div>
                ${numeric({ id: `cat-${category.id}-weight`, label: "Weight (%)", value: category.weight, group: "category", key: "weight", data })}
                <div class="field"><label for="cat-${category.id}-kind">Assessment type</label>
                  <select id="cat-${category.id}-kind" data-group="category" data-key="kind" ${data}>
                    <option value="exam"${selected(category.kind === "exam")}>Exams</option>
                    <option value="final"${selected(category.kind === "final")}>Final exam</option>
                    <option value="other"${selected(category.kind === "other")}>Other</option>
                  </select></div>
                <div class="field"><label for="cat-${category.id}-mode">Aggregation</label>
                  <select id="cat-${category.id}-mode" data-group="category" data-key="mode" ${data}>
                    <option value="equal"${selected(category.mode === "equal")}>Equal weight</option>
                    <option value="points"${selected(category.mode === "points")}>Points-weighted</option>
                  </select></div>
                ${removeButton("remove-category", `Remove ${nameOf(category, "category")}`, data)}
              </div>`;
            }).join("")}
          </div>
          <p id="weight-total" class="weight-total" role="status"></p>
        </div>
        <div class="panel-body settings-group">
          <h3>Grade equivalency</h3>
          <label class="checkbox"><input type="checkbox" data-group="scale-toggle"${checked(subject.scaleEnabled)}>
            <span>Show letter and point grades</span></label>
          ${subject.scaleEnabled ? scaleEditor(subject) : ""}
        </div>
      </section>
      <aside class="panel compact-panel manage-panel">
        <h2>Manage subject</h2>
        ${button("rename", "Rename subject")}
        ${button("remove-subject", "Remove subject", { className: "danger" })}
      </aside>
    </div>`;
  }

  function scaleEditor(subject) {
    const hasDescriptions = subject.scalePreset === "fivePoint";
    return `<div class="scale-editor${hasDescriptions ? " scale-editor-described" : ""}">
      <div class="field scale-preset">
        <label for="grade-scale">Grade scale</label>
        <select id="grade-scale" data-group="scale-preset">
          ${grading.scalePresets.map(({ id, label }) => `<option value="${id}"${selected(id === subject.scalePreset)}>${esc(label)}</option>`).join("")}
        </select>
      </div>
      <p class="panel-note">The default is the provisional University of Mindanao scale. Grade bands use the percentage before rounding.</p>
      ${model.activeScale(subject).map((band, index) => `<div class="scale-row">
        ${numeric({ id: `scale-${index}-minimum`, label: "Minimum %", value: band.minimum, group: "scale", key: "minimum", data: `data-index="${index}"` })}
        <div class="field"><label for="scale-${index}-letter">Letter</label><input id="scale-${index}-letter" maxlength="12" value="${esc(band.letter)}" data-group="scale" data-key="letter" data-index="${index}"></div>
        ${numeric({ id: `scale-${index}-points`, label: "Point grade", value: band.points, group: "scale", key: "points", data: `data-index="${index}"` })}
        ${hasDescriptions ? `<div class="field scale-description">
          <label for="scale-${index}-description">Description</label>
          <input id="scale-${index}-description" maxlength="80" value="${esc(band.description)}" data-group="scale" data-key="description" data-index="${index}">
        </div>` : ""}
      </div>`).join("")}
      <p class="field-error" id="scale-error" role="status"></p>
      ${button("reset-scale", "Reset selected scale", { className: "small" })}
    </div>`;
  }

  function writeSettings(result, subject) {
    const rangeError = "Enter a percentage from 0 to 100.";
    inputError("setting-base", result.base === null ? rangeError : "");
    inputError("setting-target", result.target === null ? rangeError : "");
    result.categories.forEach(category => inputError(`cat-${category.id}-weight`, category.weight === null ? rangeError : ""));
    const total = $("#weight-total");
    total.classList.toggle("invalid", !result.weights.valid);
    setText(total, result.weights.valid ? "Total weight 100%" : `Total weight ${compact(result.weights.total)}%. Enter valid weights that add up to 100%.`);
    setText($("#scale-error"), subject.scaleEnabled && !grading.validateScale(model.activeScale(subject))
      ? "Use unique minimums from 0 to 100, including 0. Enter a letter and nonnegative point grade for every band." : "");
  }

  function trialGroups(subject, omit = "", filter = "all") {
    const recorded = calculator.evaluate(calculations(subject));
    return model.activeCategories(subject).map(category => {
      const direct = category.mode === "contribution";
      const results = recorded.categories.find(item => item.id === category.id);
      const rows = category.rows.filter(row => {
        if (row.id === omit) return false;
        const result = results.rows.find(item => item.id === row.id);
        const review = result.valid && result.adjusted !== null && !subject.trials[row.id];
        return filter === "all" || (filter === "review" ? review : !review);
      });
      if (!rows.length) return "";
      const labels = assessmentScoreLabels(category);
      const expectedLabel = direct ? "Weighted points" : `Expected ${labels.score.toLowerCase()}`;
      return `<section class="trial-category">
        <header class="category-heading"><h3>${esc(nameOf(category, "Untitled category"))}</h3>
          ${weightBadge(category.weight)}</header>
        ${rows.map(row => {
          const data = `data-row="${row.id}"`;
          const name = nameOf(row, "Untitled assessment");
          const recorded = row.earned !== "" ? `Recorded ${esc(row.earned)} / ${esc(direct ? category.weight : row.total || "—")}` : "Unrecorded";
          return `<div class="trial-row">
            <div class="trial-name"><strong>${esc(name)}</strong><span>${recorded}</span></div>
            ${numeric({ id: `trial-${row.id}-earned`, label: expectedLabel, context: name, value: subject.trials[row.id]?.earned, group: "trial", key: "earned", data, placeholder: row.earned || "—" })}
            ${direct ? `<span class="trial-limit">of ${esc(category.weight)} weighted points</span>`
              : numeric({ id: `trial-${row.id}-total`, label: labels.total, context: name, value: subject.trials[row.id]?.total, group: "trial", key: "total", data, placeholder: row.total || "—" })}
          </div>`;
        }).join("")}
      </section>`;
    }).join("");
  }

  function zeroControl(subject) {
    return `<label class="checkbox"><input type="checkbox" data-group="use-zero"${checked(subject.useZero)}>
      <span>Assume zero for blank scores with known totals</span></label>`;
  }

  function renderSimulation(subject) {
    return `<div class="ledger-layout planning-layout">
      <div class="scores-column">
        <section class="panel"><header class="panel-heading"><h1 class="view-title" tabindex="-1">Try different scores</h1>
          <p>Try expected scores here. Blank fields use recorded values. Your worksheet changes only when you apply and confirm.</p></header>
          <div class="trial-groups">${trialGroups(subject) || '<p class="panel-body" id="tutorial-what-if-empty">Add assessments in the score worksheet to run a simulation.</p>'}</div>
          <div class="panel-body planning-controls">${zeroControl(subject)}
            <div class="button-group">${button("reset-trials", "Reset simulation")}${button("apply-trials", "Apply to recorded scores", { id: "apply-trials", className: "primary" })}</div>
          </div>
        </section>
      </div>
      <aside class="ledger-aside" aria-label="Simulated results">
        <section class="panel projection-overview" id="projection-overview"></section>
        <div id="projection-details"></div>
      </aside>
    </div>`;
  }

  function resultKey(subject, result, estimates = new Map()) {
    return JSON.stringify([
      result.base, result.target, subject.scaleEnabled ? model.activeScale(subject) : null,
      model.activeCategories(subject).flatMap((category, index) => {
        const effective = result.categories[index];
        return effective.weight > 0 ? [[category.id, category.mode, effective.weight,
          estimates.has(category.id) ? estimates.get(category.id) : effective.rows.map(row => [row.id, row.earned, row.total])]] : [];
      }),
    ]);
  }

  function scenarioRevealed(subject, key) {
    return subject.revealedGradeKey === key || subject.revealedScenario?.key === key;
  }

  function scenarioRevealMarkup(subject, result) {
    const revealed = scenarioRevealed(subject, resultKey(subject, result));
    return `<p>${revealed ? "This scenario has been revealed." : "Your projected final grade is ready to reveal."}</p>
      ${button("reveal-scenario", revealed ? "View projected grade" : "Reveal projected grade", { data: ' aria-haspopup="dialog"', className: "primary" })}`;
  }

  function projectionMarkup(result, recorded, subject, changed, reveal) {
    const pending = !result.weights.valid ? "Category weights must total 100%."
      : result.base === null ? "Enter a valid grading base in Grading settings."
      : "Enter expected scores for the remaining weighted assessments.";
    const note = result.course === null ? pending
      : result.target === null ? "Set a passing threshold to classify this projection."
        : grading.meets(result.course, result.target) ? "Passing projection" : "Below-passing projection";
    if (result.course !== null && result.target === null) {
      return "<h2>Projected course grade</h2><p>Set a valid passing threshold in Grading settings to reveal this scenario.</p>";
    }
    if (result.course !== null && result.target !== null
      && !scenarioRevealed(subject, resultKey(subject, result))) {
      return `<h2>Projected course grade</h2>${scenarioRevealMarkup(subject, result)}`;
    }
    return `<h2>Projected course grade</h2>
      <div class="projection-grade"><strong>${percent(result.course)}</strong>${bandMarkup(result.course, subject)}</div>
      <p>${note}</p>
      <dl class="summary-list">
        <div><dt>Current recorded grade</dt><dd>${reveal.complete && !reveal.revealed ? "Reveal in Scores" : percent(recorded.current)}</dd></div>
        <div><dt>Passing target</dt><dd>${result.target === null ? "—" : `${compact(result.target)}%`}</dd></div>
        ${changed ? "" : '<div><dt>Hypothetical scores</dt><dd>None entered</dd></div>'}
      </dl>
      ${result.course !== null && result.target !== null ? scenarioRevealMarkup(subject, result) : ""}`;
  }

  function predictionSetup(subject) {
    const selectable = model.activeCategories(subject)
      .filter(category => category.mode !== "contribution")
      .flatMap(category => category.rows.map(row => ({ row, category })));
    const chosen = selectable.find(item => item.row.id === subject.prediction.rowId)
      ?? selectable.find(item => item.category.kind === "final");
    const custom = subject.prediction.total;
    const trial = subject.trials[chosen?.row.id]?.total;
    const total = custom ?? trial ?? chosen?.row.total ?? "";
    const source = !total ? "Enter the total points on the final." : custom != null ? "Using your custom prediction total."
      : trial != null ? "Using the simulated final exam total." : "Using the recorded final exam total.";
    return { selectable, chosen, source, options: { ...subject.prediction, rowId: chosen?.row.id ?? "", total } };
  }

  function syncPredictionTotal(subject) {
    const input = $("#predict-total");
    const { source, options } = predictionSetup(subject);
    if (document.activeElement !== input && input.value !== String(options.total)) input.value = options.total;
    setText($("#predict-total-source"), source);
    input.setAttribute("aria-describedby", "predict-total-error predict-total-source");
  }

  document.addEventListener("focusout", event => {
    if (event.target.id === "predict-total" && current().prediction.total == null) {
      event.target.value = predictionSetup(current()).options.total;
    }
  });

  function revealSetup(subject, config, recorded) {
    let missingScore = null;
    const estimates = config.categories.flatMap((category, index) => {
      const { weight, rows, completed } = recorded.categories[index];
      if (!(weight > 0) || (rows.length > 0 && completed === rows.length)) return [];
      if (category.kind !== "other") {
        missingScore ??= { category, row: rows.find(row => !row.valid) };
        return [];
      }
      const input = subject.revealEstimates[category.id] ?? "";
      return [{ category, weight, input, estimate: grading.percentage(input) }];
    });
    const settingsIssue = !recorded.weights.valid ? "Category weights must total 100%."
      : recorded.base === null ? "Enter a grading base from 0 to 100."
      : recorded.target === null ? "Enter a passing threshold from 0 to 100." : "";
    const complete = recorded.weights.valid && recorded.base !== null && !missingScore
      && estimates.every(entry => entry.estimate !== null);
    const ready = complete && !settingsIssue;
    const estimateValues = new Map(estimates.map(entry => [entry.category.id, entry.estimate]));
    // Only inputs used for this result can invalidate it. Recorded rows that are
    // covered by a whole-category estimate and categories with zero weight are excluded.
    const key = ready ? resultKey(subject, recorded, estimateValues) : null;
    return {
      complete, ready, key, missingScore,
      estimates: recorded.weights.valid ? estimates : [],
      settingsIssue,
      revealed: ready && subject.revealedGradeKey === key,
    };
  }

  function writeScoreEstimates(estimates) {
    const panel = $("#score-reveal-estimates");
    const categories = estimates.map(entry => entry.category.id).join(" ");
    // Keep the estimate fields mounted while the student types in them.
    if (panel.dataset.categories !== categories) {
      panel.dataset.categories = categories;
      panel.innerHTML = estimates.length ? `
        <h2 id="score-estimates-title">Estimate unfinished coursework</h2>
        <p class="panel-note">Optional. Enter an adjusted grade for the whole category, including any work you’ve already recorded in it.</p>
        <div class="score-estimate-fields">${estimates.map(({ category, input }) => numeric({
          id: `reveal-estimate-${category.id}`,
          label: `${nameOf(category, "Untitled category")} estimate (%)`, value: input,
          group: "reveal-estimate", key: "grade", data: `data-category="${category.id}"`,
        })).join("")}</div>` : "";
    }
    panel.hidden = !estimates.length;
    for (const { category, input, estimate } of estimates) {
      inputError(`reveal-estimate-${category.id}`, input !== "" && estimate === null ? "Enter a percentage from 0 to 100." : "");
    }
  }

  function withEstimates(config, estimates) {
    // The estimate is already adjusted. Treat it as a direct weighted contribution
    // in this calculation so it receives the configured weight without a second Base adjustment.
    const estimatedCategories = new Map(estimates.map(entry => [
      entry.category.id,
      { ...entry.category, mode: "contribution", rows: [
        { id: entry.category.id, earned: entry.weight * (entry.estimate / 100) },
      ] },
    ]));
    return { ...config, categories: config.categories.map(category => estimatedCategories.get(category.id) ?? category) };
  }

  function targetEstimates(subject, reveal, rowId) {
    return reveal.estimates.filter(({ category, estimate }) => estimate !== null
      && !category.rows.some(row => row.id === rowId || subject.trials[row.id]));
  }

  function finalTarget(subject, reveal, options) {
    const estimates = targetEstimates(subject, reveal, options.rowId);
    const config = withEstimates(calculations(subject), estimates);
    const result = calculator.predict(config, options, subject.trials, subject.useZero);
    return { ...result, estimates };
  }

  function openGradeReveal(subject, origin = $("#reveal-submit")) {
    if (view !== "scores" || !canShowGradeReveal || gradeRevealDialog.open) return;
    const config = calculations(subject);
    const recorded = calculator.evaluate(config);
    const { ready, estimates, key, revealed } = revealSetup(subject, config, recorded);
    if (!ready) return;

    const projection = estimates.length ? calculator.evaluate(withEstimates(config, estimates)) : recorded;
    const estimated = estimates.length > 0;
    presentGradeReveal(subject, config, projection, key, estimated, origin, revealed);
  }

  function openScenarioReveal(origin) {
    const subject = current();
    const config = calculations(subject);
    const result = scenarioResult(subject);
    if (!canShowGradeReveal || gradeRevealDialog.open || result.course === null || result.target === null) return;
    const key = resultKey(subject, result);
    presentGradeReveal(subject, config, result, key, true, origin, scenarioRevealed(subject, key), true);
  }

  function scenarioResult(subject, source = view) {
    const { options } = predictionSetup(subject);
    const trials = source === "simulation" ? subject.trials : {
      ...subject.trials, [options.rowId]: { earned: options.expected, total: options.total },
    };
    const config = calculations(subject);
    if (source === "simulation") return calculator.evaluate(config, trials, subject.useZero);
    const reveal = revealSetup(subject, config, calculator.evaluate(config));
    return calculator.evaluate(withEstimates(config, targetEstimates(subject, reveal, options.rowId)), trials, subject.useZero);
  }

  function presentGradeReveal(subject, config, projection, key, estimated, origin, revealed, scenario = false) {
    gradeRevealSnapshot = {
      subject, grade: projection.course, target: projection.target, estimated, key, scenario,
      categories: projection.categories.map((category, index) => ({
        name: nameOf(config.categories[index], "Untitled category"),
        weight: category.weight, average: category.average, contribution: category.contribution,
      })),
    };
    gradeRevealOrigin = origin;
    announce("");
    setText($("#grade-reveal-title"), scenario ? "Projected final grade ready" : "Final grade ready");
    setText($("#grade-reveal-back"), scenario ? (view === "simulation" ? "Back to simulation" : "Back to prediction") : "Back to scores");
    gradeRevealDialog.showModal();
    if (revealed) showGradeReveal();
    else startGradeReveal();
  }

  function setGradeRevealStage(stage) {
    gradeRevealStage = stage;
    $("#grade-reveal-wait").hidden = stage !== "countdown";
    $("#grade-reveal-result").hidden = $("#grade-reveal-details").hidden
      = $("#grade-reveal-back").hidden = stage !== "result";
    $("#grade-reveal-breakdown").hidden = $("#grade-breakdown-back").hidden = stage !== "breakdown";
  }

  function startGradeReveal() {
    if (gradeRevealStage !== "closed" || !gradeRevealDialog.open) return;
    revealAudio?.unlock();
    revealAudio?.prepareCelebration();
    setGradeRevealStage("countdown");
    revealSecond = 0;
    revealDeadline = performance.now() + revealDuration;
    $("#grade-reveal-wait").focus({ preventScroll: true });
    runGradeRevealTimer();
    if (gradeRevealStage === "countdown") runGradeRevealFrame();
  }

  function updateGradeReveal() {
    if (gradeRevealStage !== "countdown") return 0;
    const remaining = revealDeadline - performance.now();
    if (remaining <= 0) {
      showGradeReveal();
      return 0;
    }
    const second = Math.ceil(remaining / 1000);
    if (revealSecond !== second) {
      revealSecond = second;
      const numeral = $("#grade-reveal-count");
      setText(numeral, String(second));
      if (!reduceRevealMotion.matches) {
        try {
          numeral.animate?.(
            [{ opacity: .74, transform: "scale(.97)" }, { opacity: 1, transform: "scale(1)" }],
            { duration: 145, easing: "ease-out" },
          );
        } catch {
          // A decorative transition can fail while the countdown continues.
        }
      }
      revealAudio?.play("tick");
    }
    if (!reduceRevealMotion.matches) {
      $("#grade-reveal-progress").style.strokeDashoffset = String(1 - remaining / revealDuration);
    }
    return remaining;
  }

  function runGradeRevealTimer() {
    try {
      const remaining = updateGradeReveal();
      if (remaining > 0) {
        const nextSecond = remaining - (Math.ceil(remaining / 1000) - 1) * 1000;
        revealTimer = setTimeout(runGradeRevealTimer, Math.max(1, nextSecond));
      }
    } catch {
      revealTimer = setTimeout(() => showGradeReveal(true), Math.max(0, revealDeadline - performance.now()));
    }
  }

  function runGradeRevealFrame() {
    try {
      if (updateGradeReveal() > 0) revealFrame = requestAnimationFrame(runGradeRevealFrame);
    } catch {
      // The boundary timer still owns completion if frame scheduling fails.
    }
  }

  function revealMetrics(grade, target) {
    const passing = grading.meets(grade, target);
    const equal = grading.nearlyEqual(grade, target);
    const distance = Math.abs(grade - target);
    let digits = 2;
    while (!equal && digits < 6 && (grade.toFixed(digits) === target.toFixed(digits) || !Number(distance.toFixed(digits)))) {
      digits++;
    }
    const gradeText = `${grade.toFixed(digits)}%`;
    const targetText = `${target.toFixed(digits)}%`;
    const amount = distance.toFixed(digits);
    const margin = equal ? "Exactly at the passing threshold."
      : `${Number(amount) ? amount : "Less than 0.000001"} percentage points ${passing ? "above" : "below"} the passing requirement.`;
    return { passing, gradeText, targetText, margin };
  }

  function showGradeReveal(fallback = false) {
    if (!gradeRevealDialog.open || !["closed", "countdown"].includes(gradeRevealStage)) return;
    clearTimeout(revealTimer);
    cancelAnimationFrame(revealFrame);
    const { subject, grade, target, estimated, key, scenario } = gradeRevealSnapshot;
    const firstReveal = scenario ? !scenarioRevealed(subject, key) : subject.revealedGradeKey !== key;
    const { passing, gradeText, targetText, margin } = revealMetrics(grade, target);
    const outcome = passing ? (estimated ? "Projected pass" : "Passed")
      : (estimated ? "Projected below passing" : "Below passing");
    const result = $("#grade-reveal-result");
    if (!fallback) {
      try {
        result.classList.toggle("is-passing", passing);
        result.classList.toggle("is-below", !passing);
        result.classList.toggle("reveal-motion", firstReveal);
        result.innerHTML = `
          ${passing && firstReveal ? `<div class="reveal-confetti" aria-hidden="true">${"<span></span>".repeat(8)}</div>` : ""}
          <h3 id="grade-reveal-outcome" tabindex="-1" aria-describedby="grade-reveal-value grade-reveal-target grade-reveal-margin">
            ${passing ? '<svg class="reveal-check" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path pathLength="1" d="m5 12 4 4 10-10"/></svg>' : ""}
            ${outcome}
          </h3>
          <div class="grade-line" id="grade-reveal-value"><strong>${gradeText}</strong>${bandMarkup(grade, subject)}</div>
          <p id="grade-reveal-target">Passing target <strong>${targetText}</strong></p>
          <p class="panel-note" id="grade-reveal-margin">${margin}</p>`;
      } catch {
        fallback = true;
      }
    }
    if (fallback) {
      const message = document.createElement("p");
      message.id = "grade-reveal-outcome";
      message.tabIndex = -1;
      message.textContent = `${outcome}. Grade ${gradeText}. Passing target ${targetText}. ${margin}`;
      result.replaceChildren(message);
      result.classList.remove("reveal-motion");
      revealAudio?.stop();
    }
    setText($("#grade-reveal-title"), estimated ? "Your projected final course grade" : "Your final course grade");
    if (scenario && firstReveal) subject.revealedScenario = { key, source: view };
    if (!scenario) subject.revealedGradeKey = key;
    setGradeRevealStage("result");
    if (!scenario) setText($("#reveal-submit"), "View final grade");
    $("#grade-reveal-outcome").focus({ preventScroll: true });
    if (firstReveal && !fallback) {
      if (passing) revealAudio?.celebrate();
      else revealAudio?.play("below");
    }
  }

  function openGradeBreakdown() {
    if (gradeRevealStage !== "result") return;
    revealAudio?.stop();
    const { categories, grade, target } = gradeRevealSnapshot;
    const { gradeText, targetText } = revealMetrics(grade, target);
    $("#grade-reveal-breakdown").innerHTML = `
      <h3 id="grade-breakdown-title" tabindex="-1">Grade breakdown</h3>
      <ul class="reveal-category-list">${categories.map(category => `<li>
        <h4>${esc(category.name)}</h4>
        <dl class="grade-breakdown-metrics">
          <div><dt>Weight</dt><dd>${compact(category.weight)}%</dd></div>
          <div><dt>Adjusted grade</dt><dd>${percent(category.average)}</dd></div>
          <div><dt>Contribution</dt><dd>${category.weight === 0 ? "0.00 pp" : contribution(category.contribution)}</dd></div>
        </dl>
      </li>`).join("")}</ul>
      <dl class="grade-breakdown-total">
        <div><dt>Overall grade</dt><dd>${gradeText}</dd></div>
        <div><dt>Passing target</dt><dd>${targetText}</dd></div>
      </dl>`;
    $("#grade-reveal-result").classList.remove("reveal-motion");
    setGradeRevealStage("breakdown");
    $("#grade-breakdown-title").focus();
  }

  function closeGradeBreakdown() {
    if (gradeRevealStage !== "breakdown") return;
    setGradeRevealStage("result");
    $("#grade-reveal-details").focus();
  }

  function closeGradeReveal() {
    if (!gradeRevealDialog.open || !["result", "breakdown"].includes(gradeRevealStage)) return;
    revealAudio?.stop();
    $("#grade-reveal-result").replaceChildren();
    $("#grade-reveal-breakdown").replaceChildren();
    setGradeRevealStage("closed");
    gradeRevealDialog.close();
    refresh();
    const returnTo = gradeRevealOrigin?.isConnected ? gradeRevealOrigin
      : $('[data-action="reveal-scenario"]') || $("#reveal-submit");
    gradeRevealOrigin = null;
    gradeRevealSnapshot = null;
    returnTo?.focus({ preventScroll: true });
  }

  gradeRevealDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeGradeReveal();
  });
  gradeRevealDialog.addEventListener("keydown", event => {
    if (gradeRevealStage === "countdown" && event.key === "Tab") {
      event.preventDefault();
      $("#grade-reveal-wait").focus({ preventScroll: true });
    }
  });
  reduceRevealMotion.addEventListener?.("change", event => {
    if (event.matches) $("#grade-reveal-count").getAnimations?.().forEach(animation => animation.cancel());
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) revealAudio?.stop();
    else if (gradeRevealStage === "countdown") {
      clearTimeout(revealTimer);
      runGradeRevealTimer();
    }
  });
  window.addEventListener("pagehide", () => revealAudio?.stop());
  const revealSound = $("#reveal-sound");
  revealAudio?.setEnabled(revealSound.checked);
  revealSound.addEventListener("change", event => {
    const enabled = event.target.checked;
    revealAudio?.setEnabled(enabled);
    if (enabled) revealAudio?.unlock();
    setText($("#reveal-sound-state"), enabled ? "On" : "Off");
  });


  function renderPredictor(subject) {
    const { selectable, options } = predictionSetup(subject);
    const field = (key, label, extra = {}) => numeric({
      id: `predict-${key}`, label, value: options[key], group: "predict", key, ...extra,
    });
    const review = trialGroups(subject, options.rowId, "review");
    return `<div class="ledger-layout planning-layout">
      <div class="scores-column">
        <section class="panel">
          <header class="panel-heading"><h1 class="view-title" tabindex="-1">Find the score I need on the final</h1>
            <p>Recorded scores are included. Add estimates for any remaining assessments.</p></header>
          <div class="panel-body settings-group">
            <div class="form-grid">
              <div>${field("total", "Total final exam points")}<p class="panel-note" id="predict-total-source"></p></div>
              ${field("expected", "Expected final exam score (optional)")}
            </div>
            <details class="prediction-options" data-score-disclosure="prediction-options-${subject.id}">
              <summary>Advanced prediction options</summary>
              <div class="form-grid">
                <div class="field"><label for="predict-rowId">Final assessment</label>
                  <select id="predict-rowId" data-group="predict" data-key="rowId">
                    <option value=""${selected(!options.rowId)}${selectable.some(item => item.category.kind === "final") ? " disabled" : ""}>Choose an assessment</option>
                    ${selectable.map(({ row, category }) => `<option value="${row.id}"${selected(row.id === options.rowId)}>${esc(nameOf(row, "Untitled assessment"))} · ${esc(nameOf(category, "Untitled category"))}</option>`).join("")}
                  </select></div>
                ${numeric({ id: "setting-target", label: "Passing threshold (%)", value: subject.target, group: "setting", key: "target" })}
              </div>
              <label class="checkbox"><input type="checkbox" data-group="predict" data-key="uniform"${checked(options.uniform)}>
                <span>Each question is worth the same number of points</span></label>
              ${options.uniform ? `<div class="form-grid uniform-fields">
                ${field("count", "Number of questions", { integer: true })}
                ${field("perQuestion", "Points per question (optional)")}
                </div><p class="panel-note">Enter a question count, points per question, or both.</p>` : ""}
              ${zeroControl(subject)}
            </details>
          </div>
          <div class="panel-body predictor-assumptions">
            <h3>Remaining assessment assumptions</h3>
            <p>Blank fields use recorded scores. Estimates are shared with Try different scores.</p>
            ${button("focus-prediction", "View final exam target", { className: "text-button" })}
          </div>
          <div class="trial-groups">${trialGroups(subject, options.rowId, "needed") || '<p class="panel-body">All other assessments have recorded scores.</p>'}</div>
          ${review ? `<details class="review-recorded" data-score-disclosure="prediction-recorded-${subject.id}">
            <summary>Review recorded scores</summary>${review}</details>` : ""}
        </section>
      </div>
      <aside class="ledger-aside" aria-label="Final exam prediction">
        <section class="panel projection-overview" id="prediction-results" tabindex="-1"></section>
      </aside>
    </div>`;
  }

  function predictionNeeds(subject, result) {
    return model.activeCategories(subject).filter(category => result.missing?.includes(category.id)).flatMap(category => {
      const rows = result.missingRows.filter(row => category.rows.some(item => item.id === row.id));
      if (!rows.length) return [button("find-add-assessment", esc(nameOf(category, "Category")) + " needs an assessment", {
        className: "text-button", data: ` data-id="${subject.id}" data-category="${category.id}"`,
      })];
      return rows.map(row => {
        const name = nameOf(category.rows.find(item => item.id === row.id), "Assessment");
        const key = row.errors.total || !(row.total > 0) ? "total" : "earned";
        return button("focus-assumption", esc(name) + (key === "total" ? " — enter total points" : " — enter a score"), {
          className: "text-button", data: ` data-row="${row.id}" data-key="${key}"`,
        });
      });
    }).join("");
  }

  function predictionMarkup(result, subject, compactCard = false) {
    const heading = compactCard ? '<h2 id="score-reveal-title" tabindex="-1">Score needed to pass</h2>' : "<h2>Final exam target</h2>";
    if (result.state === "pending") {
      const needs = predictionNeeds(subject, result);
      return `${heading}<p>${esc(result.reason)}</p>${needs ? `<div class="prediction-needs">${needs}</div>` : ""}`;
    }
    const { options, source } = predictionSetup(subject);
    const conditional = model.activeCategories(subject).some(category => Number(category.weight) > 0
      && category.rows.some(row => {
        const trial = subject.trials[row.id];
        if (row.id === options.rowId) return subject.prediction.total == null && trial?.total != null;
        return trial != null || (subject.useZero && row.earned === "");
      }));
    const notes = {
      secured: "Your target is met even with zero points on the final, under these assumptions.",
      impossible: "The passing target is unreachable under these assumptions, even with full points on the final.",
      reachable: "Minimum score under the assumptions entered.",
    };
    const score = result.correct > 0 ? minimum(result.minimumAttainable, result.total)
      : minimum(result.minimum, result.total);
    const status = result.state === "impossible" ? "Unreachable" : result.total === null ? `${minimum(result.raw, 100)}% raw` : `${score}<small> / ${esc(result.total)} pts</small>`;
    const whole = grading.nearlyEqual(result.minimum, Math.round(result.minimum)) ? Math.round(result.minimum) : Math.ceil(result.minimum);
    const pointNote = result.total === null ? "Enter total final exam points in Plan Ahead to convert a raw percentage into points."
      : result.state === "reachable" && result.correct == null && whole !== result.minimum
        ? (whole <= result.total ? `At least ${whole} points if scores are awarded in whole points.` : "Reaching this target requires fractional points.") : "";
    const estimatedNames = result.estimates.map(({ category }) => esc(nameOf(category, "Coursework"))).join(", ");
    const expected = !compactCard && result.projectedExpected !== null ? scenarioResult(subject) : null;
    return `${heading}<div class="projection-grade"><strong>${status}</strong></div><p>${notes[result.state]}${conditional ? " Based on your estimated scores." : ""}</p>
      <p>Passing threshold ${compact(result.target)}%. ${estimatedNames ? `Includes whole-category estimates for ${estimatedNames}.` : conditional ? "" : "Based on recorded coursework."}</p>
      ${pointNote ? `<p>${pointNote}</p>` : ""}
      ${result.total !== null ? `<p>${esc(source)}</p>` : ""}
      ${result.correct == null ? "" : `<p>Minimum correct answers <strong>${result.correct}</strong> · Maximum mistakes <strong>${result.mistakes}</strong></p>`}
      ${compactCard ? "" : `<details class="prediction-details"><summary>Target calculation details</summary><dl class="summary-list">
        <div><dt>Required adjusted grade</dt><dd>${percent(result.adjusted)}</dd></div>
        <div><dt>Required raw percentage</dt><dd>${result.raw === null ? "—" : minimum(result.raw, Math.max(100, result.raw)) + "%"}</dd></div>
        ${(result.state === "impossible" && result.minimum !== null) || result.correct > 0 ? `<div><dt>Required raw points</dt><dd>${minimum(result.minimum, result.total)}</dd></div>` : ""}
      </dl></details>
      ${expected?.course != null && expected?.target != null ? scenarioRevealMarkup(subject, expected) : ""}`}`;
  }

  function compareMarkup() {
    return `<section class="panel compare-panel" aria-label="Subject comparison">
      <div class="compare-labels" aria-hidden="true"><span>Subject</span><span>Recorded grade</span><span>Exam average</span><span>Exams recorded</span><span>Passing target</span></div>
      ${subjects.map(subject => {
        const config = calculations(subject);
        const result = calculator.evaluate(config);
        const reveal = revealSetup(subject, config, result);
        const grade = reveal.complete && !reveal.revealed ? "Reveal in Scores" : percent(result.current);
        return `<div class="compare-row">
          <div>${button("select-subject", esc(subject.name), { className: "text-button", data: ` data-id="${subject.id}"` })}
            <span class="compare-status">${result.complete ? "Complete" : "In progress"}</span></div>
          <div><span class="compare-metric-label">Recorded grade</span><strong>${grade}</strong></div>
          <div><span class="compare-metric-label">Exam average</span>${percent(result.exams.average)}</div>
          <div><span class="compare-metric-label">Exams recorded</span>${result.exams.completed} of ${result.exams.total}</div>
          <div><span class="compare-metric-label">Passing target</span>${result.target === null ? "—" : `${compact(result.target)}%`}</div>
        </div>`;
      }).join("")}
    </section>`;
  }

  function refresh(isEditing = false, editingRowId) {
    const subject = current();
    const config = calculations(subject);
    const recorded = calculator.evaluate(config);
    const reveal = revealSetup(subject, config, recorded);
    if (!reveal.revealed) subject.revealedGradeKey = null;
    if (subject.revealedScenario) {
      const scenario = scenarioResult(subject, subject.revealedScenario.source);
      if (scenario.course === null || resultKey(subject, scenario) !== subject.revealedScenario.key) {
        subject.revealedScenario = null;
      }
    }
    if (isEditing) {
      clearTimeout(announceTimer);
      setText($("#announcer"), "");
    }
    if (view === "predictor") syncPredictionTotal(subject);
    if (view === "scores") {
      const wasReady = Boolean($("#reveal-submit"));
      writeScores(recorded, subject, reveal);
      if (isEditing) {
        const editedRow = recorded.categories.flatMap(category => category.rows).find(row => row.id === editingRowId);
        if ($("#reveal-submit") && !reveal.revealed && !wasReady) announce("Final grade ready to reveal.");
        else if (editedRow?.adjusted != null) {
          const outcome = recorded.target === null ? "" : ` ${assessmentStatus(editedRow.adjusted, recorded.target).label}.`;
          announce(`Grade for this assessment ${percent(editedRow.adjusted)}.${outcome}`, 420);
        } else if (editedRow || !reveal.ready) announce("");
      }
      return reveal;
    }
    if (view === "settings") writeSettings(recorded, subject);
    if (view !== "simulation" && view !== "predictor") return;

    const trial = calculator.evaluate(config, subject.trials, subject.useZero);
    const changed = Object.keys(subject.trials).length > 0;
    const visibleTrials = trial.categories.flatMap(category => category.rows);
    for (const row of visibleTrials) {
      inputError(`trial-${row.id}-earned`, row.errors.earned);
      inputError(`trial-${row.id}-total`, row.errors.total);
    }

    if (view === "simulation") {
      $("#projection-overview").innerHTML = projectionMarkup(trial, recorded, subject, changed, reveal);
      const ready = visibleTrials.filter(row => subject.trials[row.id]);
      const entered = calculator.evaluate(config, subject.trials).categories.flatMap(category => category.rows);
      $("#apply-trials").disabled = !ready.length || ready.some(row => !entered.find(item => item.id === row.id).valid);
      const hiddenScenario = trial.course !== null
        && (trial.target === null || !scenarioRevealed(subject, resultKey(subject, trial)));
      $("#projection-details").innerHTML = !hiddenScenario && trial.weights.valid && trial.weighted !== null ? `<section class="panel compact-panel">
        <h2>Scenario contributions</h2><dl class="summary-list">${config.categories.map((category, index) =>
          `<div><dt>${esc(nameOf(category, "Untitled category"))}</dt><dd>${contribution(trial.categories[index].contribution)}</dd></div>`).join("")}</dl>
        <p class="panel-note">Shown in percentage points (pp).</p></section>` : "";
      if (isEditing) announce(trial.course === null ? "Projection needs more scores." : hiddenScenario
        ? (trial.target === null ? "Set a passing threshold to reveal this scenario." : "Projected grade ready to reveal.")
        : `Projected course grade ${percent(trial.course)}.`, 420);
    } else {
      const result = finalTarget(subject, reveal, predictionSetup(subject).options);
      $("#prediction-results").innerHTML = predictionMarkup(result, subject);
      ["total", "expected", "count", "perQuestion"].forEach(key => inputError(`predict-${key}`, result.errors[key]));
      inputError("setting-target", recorded.target === null ? "Enter a percentage from 0 to 100." : "");
      if (isEditing) announce(result.state === "pending" ? result.reason : result.state === "impossible" ? "Passing target is unreachable."
        : result.total === null ? `Required raw final exam score ${minimum(result.raw, 100)}%.` : `Minimum final score ${minimum(result.minimum, result.total)} points.`, 420);
    }
  }

  function tutorialScore() {
    const categories = model.activeCategories(current()).filter(c => c.kind !== "final" && c.mode !== "contribution");
    const category = categories.find(c => c.kind === "exam" && c.rows.length)
      ?? categories.find(c => c.rows.length) ?? categories[0];
    const row = category?.rows[0];
    if (!row) return {
      target: category ? $(`[data-action="add-row"][data-category="${category.id}"]`) : $(".score-intro"),
      copy: category ? `Use the add button in ${nameOf(category, "this category")} to create an assessment before entering points.`
        : "There is no ordinary score row in this subject. Use Subject options and Grading settings to review its categories.",
      note: "Scores is for results you have actually received.",
    };
    const base = grading.percentage(current().base);
    const result = calculator.assess(row, base);
    return {
      target: $(`#row-${row.id}`),
      copy: result.adjusted === null
        ? "Enter the points you earned and the total possible points for this assessment. GradeTrack calculates its grade automatically."
        : `${nameOf(row, "This assessment")} has a recorded score of ${result.earned} out of ${result.total}. Using Base ${base}, its assessment grade is ${percent(result.adjusted)}.`,
      note: result.adjusted === null ? "Illustrative example: 20 out of 30 using Base 15 gives 71.67%." : "Enter actual results here. Try hypothetical scores in Plan ahead.",
    };
  }

  function tutorialFinal() {
    const categories = model.activeCategories(current());
    const chosen = predictionSetup(current()).chosen;
    const category = chosen?.category.kind === "final" ? chosen.category : categories.find(c => c.kind === "final");
    if (!category) return {
      target: $(".score-intro"),
      copy: "This subject has no Final Exam category. You can review its assessment types in Subject options → Grading settings.",
      note: "Use the categories in your syllabus.",
    };
    const row = chosen?.category === category ? chosen.row : category.rows[0];
    const target = row && $(`#actual-${row.id}-earned`);
    return {
      target: target?.closest(".score-points, .direct-field") ?? $(`[data-score-disclosure="category-${category.id}"] > summary`),
      copy: !row ? "Your Final Exam category is at the end of Scores. It has no assessment yet."
        : row.earned === "" ? "Leave your Final Exam score blank if you haven’t received it yet. You don’t need to invent a score to find out what you need to pass."
        : "Your Final Exam score field already has an entry. Leave it in place. For an upcoming final, leave the score blank until you receive it.",
      note: "Zero means zero points earned. A blank means the result is pending."
        + (category.mode === "contribution" ? "" : " You can enter the total if you know it."),
    };
  }

  function tutorialResult() {
    const card = $("#recorded-overview");
    const action = $(".reveal-launch", card);
    let copy = "The result card appears below the assessments when guidance or a result is available.";
    if (action?.dataset.action === "open-grade-reveal") {
      const kind = $("h2", card).textContent === "Projected final grade" ? "projected grade using estimated coursework" : "completed course grade";
      copy = `Choose ${action.textContent.trim()} to see your ${kind}.`;
    } else if (action?.dataset.action === "show-target") {
      copy = "Choose View final exam target to see the score you need to pass under the current inputs. You can check it before receiving your final exam score.";
    } else if (action?.dataset.action === "review-target" && $(".projection-grade", card)) {
      copy = "This card shows the final exam score you need under the current assumptions. Choose Review assumptions to inspect them in Plan ahead.";
    } else if (action) {
      copy = `${$(".grade-note", card).textContent} Choose ${action.textContent.trim()} to review it. When ready, use View final exam target before the exam or Reveal final grade after recording all required scores.`;
    }
    return { target: card.hidden ? null : card, copy,
      note: "Only a new actual or projected final course grade uses the three-second Signature Reveal. Exam targets are available immediately." };
  }

  function renderTutorialStep() {
    const step = tutorialSteps[tutorialStepIndex];
    if (step.view && view !== step.view) {
      view = step.view;
      render();
    }
    const { target, copy, note } = step.describe();
    tutorialAnchor = target;
    const category = target?.closest(".score-category");
    if (category) category.open = true;
    setText($("#tutorial-progress"), `Step ${tutorialStepIndex + 1} of ${tutorialSteps.length}`);
    $("#tutorial-meter").value = tutorialStepIndex + 1;
    setText($("#tutorial-step-title"), step.title);
    setText($("#tutorial-step-copy"), copy);
    setText($("#tutorial-note"), note);
    tutorialDialog.classList.remove("inspecting");
    $("#tutorial-inspect").hidden = true;
    $("#tutorial-inspect").setAttribute("aria-expanded", "true");
    setText($("#tutorial-inspect"), "Show highlighted area");
    $(".tutorial-step", tutorialDialog).scrollTop = 0;
    $("#tutorial-back").disabled = tutorialStepIndex === 0;
    setText($("#tutorial-next"), tutorialStepIndex === tutorialSteps.length - 1 ? "Finish" : "Next");
    tutorialResize?.disconnect();
    tutorialResize?.observe($("#tutorial-card"));
    if (target) tutorialResize?.observe(target);
  }

  function tutorialBounds(target) {
    const box = target.getBoundingClientRect();
    if (!target.matches(".subject-toolbar, .plan-navigation")) return box;
    // These toolbars fill the page width. Highlight just the controls they contain.
    const right = Math.max(...Array.from(target.children, child => child.getBoundingClientRect().right));
    return new DOMRect(box.left, box.top, right - box.left, box.height);
  }

  function layoutTutorial() {
    if (!tutorialDialog?.open) return;
    const target = tutorialAnchor;
    const spotlight = $("#tutorial-spotlight");
    const card = $("#tutorial-card");
    if (!target?.isConnected || !target.getClientRects().length) {
      spotlight.hidden = true;
      tutorialDialog.dataset.placement = "center";
      return;
    }
    const edge = 12, gap = 12;
    const { clientWidth: width, clientHeight: height } = tutorialDialog;
    let bounds = tutorialBounds(target);
    const rightSpace = width - bounds.right - gap - edge;
    const leftSpace = bounds.left - gap - edge;
    const side = Math.max(leftSpace, rightSpace) >= 288;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    tutorialDialog.dataset.placement = "anchored";
    const cardWidth = Math.min(384, side ? Math.max(leftSpace, rightSpace) : width - 2 * edge);
    card.style.setProperty("--tutorial-card-width", `${cardWidth}px`);
    const inspect = $("#tutorial-inspect");
    const inspecting = tutorialDialog.classList.contains("inspecting");
    inspect.hidden = !inspecting && (side || bounds.height + card.offsetHeight + gap + edge * 2 <= height);
    const cardHeight = card.offsetHeight;
    const above = !side && bounds.top > height - bounds.bottom && bounds.top >= cardHeight + gap + edge;
    const minY = above ? edge + cardHeight + gap : edge;
    const maxY = side || above ? height - edge : height - edge - gap - cardHeight;
    document.body.style.setProperty("--tutorial-scroll-room", side ? "0px" : `${cardHeight + gap + edge}px`);
    const desiredTop = clamp(bounds.top, minY, maxY - bounds.height);
    if (Math.abs(bounds.top - desiredTop) > 1) window.scrollBy({ top: bounds.top - desiredTop, behavior: "instant" });
    bounds = tutorialBounds(target);
    const left = side ? (rightSpace >= leftSpace ? bounds.right + gap : bounds.left - gap - cardWidth)
      : (bounds.left + bounds.right - cardWidth) / 2;
    const top = side ? bounds.top : above ? bounds.top - gap - cardHeight : bounds.bottom + gap;
    card.style.setProperty("--tutorial-card-left", `${clamp(left, edge, width - edge - cardWidth)}px`);
    card.style.setProperty("--tutorial-card-top", `${clamp(top, edge, height - edge - cardHeight)}px`);
    const x = Math.max(3, bounds.left - 3), y = Math.max(3, bounds.top - 3);
    const right = Math.min(width - 3, bounds.right + 3), bottom = Math.min(height - 3, bounds.bottom + 3);
    spotlight.hidden = right <= x || bottom <= y;
    Object.assign(spotlight.style, { left: x + "px", top: y + "px", width: (right - x) + "px", height: (bottom - y) + "px" });
  }

  const tutorialResize = window.ResizeObserver && new ResizeObserver(layoutTutorial);
  $("#tutorial-inspect").addEventListener("click", event => {
    const inspecting = tutorialDialog.classList.toggle("inspecting");
    setText(event.currentTarget, inspecting ? "Show instructions" : "Show highlighted area");
    event.currentTarget.setAttribute("aria-expanded", String(!inspecting));
    layoutTutorial();
  });

  function openTutorial(launcher) {
    if (!canShowTutorial || tutorialDialog.open) return;
    tutorialOrigin = { view, scrollX: window.scrollX, scrollY: window.scrollY, launcherId: launcher?.id,
      disclosures: Array.from(document.querySelectorAll("#view details"), item => item.open) };
    tutorialStepIndex = 0;
    renderTutorialStep();
    tutorialDialog.showModal();
    layoutTutorial();
    $("#tutorial-step-title").focus({ preventScroll: true });
  }

  function closeTutorial() {
    const origin = tutorialOrigin;
    tutorialResize?.disconnect();
    tutorialDialog.close();
    document.body.style.removeProperty("--tutorial-scroll-room");
    $("#tutorial-spotlight").hidden = true;
    view = origin.view;
    render();
    document.querySelectorAll("#view details").forEach((item, i) => { item.open = origin.disclosures[i] ?? item.open; });
    window.scrollTo(origin.scrollX, origin.scrollY);
    const launcher = origin.launcherId && document.getElementById(origin.launcherId);
    (launcher || $("#worksheet-title") || $("#main")).focus({ preventScroll: true });
    tutorialOrigin = null;
  }

  function changeTutorialStep(offset) {
    const next = tutorialStepIndex + offset;
    if (next < 0) return;
    if (next === tutorialSteps.length) {
      closeTutorial();
      return;
    }
    tutorialStepIndex = next;
    renderTutorialStep();
    layoutTutorial();
    $("#tutorial-step-title").focus({ preventScroll: true });
  }

  tutorialDialog?.addEventListener("cancel", event => {
    event.preventDefault();
    closeTutorial();
  });
  window.addEventListener("resize", layoutTutorial);

  function focusControl(selector) {
    const control = $(selector);
    if (!control) return;
    for (let parent = control.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === "DETAILS") parent.open = true;
    }
    control.focus();
  }

  function render(focus = "") {
    const subject = current();
    renderSubjectTools();
    renderHeader();
    const views = { scores: renderScores, simulation: renderSimulation, predictor: renderPredictor,
      settings: renderSettings, compare: compareMarkup };
    $("#view").innerHTML = views[view](subject);
    for (const detail of document.querySelectorAll("details[data-score-disclosure]")) {
      if (scoreDisclosures.has(detail.dataset.scoreDisclosure)) detail.open = scoreDisclosures.get(detail.dataset.scoreDisclosure);
    }
    announce("");
    if (view !== "compare") refresh();
    if (focus) focusControl(focus);
  }

  function navigate(next, focus = "") {
    if (gradeRevealStage === "countdown") return;
    closeGradeReveal();
    view = next;
    render(focus || (next === "scores" || planningViews.includes(next) ? `#view-${next}` : ".view-title"));
  }

  function selectSubject(id, focus = "#worksheet-title") {
    if (!subjects.some(subject => subject.id === id)) return;
    activeId = id;
    navigate("scores", focus);
  }

  function showSubjectDialog(edit) {
    document.querySelectorAll(".subject-actions .action-disclosure[open]").forEach(detail => { detail.open = false; });
    editingSubject = edit;
    setText($("#subject-dialog-title"), edit ? "Rename subject" : "Add a subject");
    setText($("#subject-submit"), edit ? "Rename subject" : "Add subject");
    setText($("#subject-name-error"), "");
    $("#subject-name").value = edit ? current().name : "";
    $("#subject-name").setAttribute("aria-describedby", "subject-name-error");
    $("#subject-dialog").showModal();
    $("#subject-name").select();
  }

  function resetPredictionSelection(subject, rowId = "") {
    openedTargets.delete(subject);
    Object.assign(subject.prediction, { rowId, total: null, expected: "", count: "", perQuestion: "" });
  }

  $("#subject-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = $("#subject-name").value.trim();
    if (!name) {
      setText($("#subject-name-error"), "Enter a subject name.");
      $("#subject-name").focus();
      return;
    }
    $("#subject-dialog").close();
    if (editingSubject) {
      current().name = name;
      render("#subject-switch");
    } else {
      const subject = model.subject(name);
      subjects.push(subject);
      selectSubject(subject.id, `#actual-${subject.categories[0].rows[0].id}-earned`);
    }
  });

  function removeCategory(subject, id) {
    const category = subject.categories.find(item => item.id === id);
    if (!category) return;
    if (category.rows.some(row => row.earned !== "" || row.total !== "")
      && !window.confirm(`Remove ${nameOf(category, "this category")} and its scores?`)) return;
    category.rows.forEach(row => { delete subject.trials[row.id]; });
    delete subject.revealEstimates[id];
    if (category.rows.some(row => row.id === subject.prediction.rowId)) resetPredictionSelection(subject);
    subject.categories = subject.categories.filter(item => item.id !== id);
    render('[data-action="add-category"]');
  }

  function removeRow(subject, categoryId, rowId) {
    const category = subject.categories.find(item => item.id === categoryId);
    if (!category) return;
    const row = category.rows.find(item => item.id === rowId);
    if ((row.earned !== "" || row.total !== "" || subject.trials[rowId])
      && !window.confirm(`Remove ${nameOf(row, "this assessment")} and its scores?`)) return;
    category.rows = category.rows.filter(row => row.id !== rowId);
    delete subject.trials[rowId];
    if (subject.prediction.rowId === rowId) resetPredictionSelection(subject);
    render(`[data-action="add-row"][data-category="${categoryId}"]`);
    announce("Assessment removed.");
  }

  function applyTrials(subject) {
    const rows = model.activeCategories(subject).flatMap(category => category.rows)
      .filter(row => subject.trials[row.id]);
    if (!rows.length || !window.confirm("Apply the expected scores you entered to the recorded worksheet?")) return;
    rows.forEach(row => {
      Object.assign(row, subject.trials[row.id]);
      delete subject.trials[row.id];
    });
    navigate("scores");
    announce("Expected scores applied to the recorded worksheet.");
  }

  document.addEventListener("click", event => {
    if (event.target.closest("#theme-toggle")) return;
    for (const options of document.querySelectorAll(".action-disclosure[open]")) {
      if (!options.contains(event.target)) options.open = false;
    }
    const control = event.target.closest("button[data-action]");
    if (!control) return;
    const subject = current();
    const { action, id, category: categoryId, row: rowId } = control.dataset;
    switch (action) {
      case "start-tutorial":
        $("#help-options").open = false;
        openTutorial($("#help-toggle"));
        break;
      case "skip-tutorial": closeTutorial(); break;
      case "tutorial-back": changeTutorialStep(-1); break;
      case "tutorial-next": changeTutorialStep(1); break;
      case "new-subject": showSubjectDialog(false); break;
      case "rename": showSubjectDialog(true); break;
      case "cancel-dialog": $("#subject-dialog").close(); break;
      case "open-grade-reveal": openGradeReveal(subject); break;
      case "reveal-scenario": openScenarioReveal(control); break;
      case "find-add-assessment":
        if (id === subject.id) navigate("scores", `[data-action="add-row"][data-category="${categoryId}"]`);
        break;
      case "focus-assumption": focusControl(`#trial-${rowId}-${control.dataset.key}`); break;
      case "show-target":
        openedTargets.set(subject, predictionSetup(subject).options.rowId);
        refresh();
        focusControl("#score-reveal-title");
        break;
      case "review-target": navigate("predictor", control.dataset.focus || "#predict-total"); break;
      case "focus-reveal-input": focusControl(control.dataset.focus); break;
      case "focus-prediction": focusControl("#prediction-results"); break;
      case "open-grade-breakdown": openGradeBreakdown(); break;
      case "close-grade-breakdown": closeGradeBreakdown(); break;
      case "close-grade-reveal": closeGradeReveal(); break;
      case "select-subject": selectSubject(id); break;
      case "view": navigate(control.dataset.view, control.dataset.focus || (control.id.startsWith("view-") ? `#${control.id}` : "")); break;
      case "sample": {
        $("#help-options").open = false;
        const existing = subjects.find(item => item.sample);
        const sample = existing ?? model.subject("Calculus 1", true);
        if (!existing) subjects.push(sample);
        selectSubject(sample.id);
        announce(existing ? "Sample Calculus 1 opened." : "Sample Calculus 1 loaded with six recorded exams.");
        break;
      }
      case "remove-subject": {
        if (!window.confirm(`Remove ${subject.name} and its scores from this session?`)) return;
        subjects.splice(subjects.indexOf(subject), 1);
        if (!subjects.length) subjects.push(model.subject("My subject"));
        selectSubject(subjects[0].id);
        break;
      }
      case "add-row": {
        const category = subject.categories.find(item => item.id === categoryId);
        let sequence = category.rows.length + 1;
        const prefix = category.kind === "exam" ? "Exam" : category.kind === "final" ? "Final exam" : "Assessment";
        while (category.rows.some(row => row.name === `${prefix} ${sequence}`)) sequence++;
        const row = model.row(`${prefix} ${sequence}`);
        category.rows.push(row);
        scoreDisclosures.set(`category-${categoryId}`, true);
        render(`#actual-${row.id}-earned`);
        break;
      }
      case "remove-row": removeRow(subject, categoryId, rowId); break;
      case "add-category": {
        const category = model.category("New category", "0", "other", [model.row("Assessment 1")]);
        subject.categories.push(category);
        render(`#cat-${category.id}-name`);
        $(`#cat-${category.id}-name`).select();
        break;
      }
      case "remove-category": removeCategory(subject, categoryId); break;
      case "reset-scale":
        subject.scales[subject.scalePreset] = grading.presetScale(subject.scalePreset);
        render('[data-action="reset-scale"]');
        break;
      case "reset-trials":
        subject.trials = {};
        subject.useZero = false;
        render('[data-action="reset-trials"]');
        announce("Simulation reset.");
        break;
      case "apply-trials": applyTrials(subject); break;
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const options = event.target.closest(".action-disclosure[open]");
    if (!options) return;
    options.open = false;
    $("summary", options).focus();
  });

  document.addEventListener("toggle", event => {
    const detail = event.target;
    const key = detail.dataset?.scoreDisclosure;
    if (key && detail.isConnected && !tutorialOrigin) scoreDisclosures.set(key, detail.open);
  }, true);

  document.addEventListener("input", event => {
    const control = event.target;
    const { group, key, row: rowId, category: categoryId, index } = control.dataset;
    if (!group || control.matches("select, [type=checkbox]")) return;
    const value = control.validity?.badInput ? "invalid" : control.value;
    const subject = current();
    switch (group) {
      case "setting": subject[key] = value; break;
      case "category": subject.categories.find(item => item.id === categoryId)[key] = value; break;
      case "scale": model.activeScale(subject)[index][key] = value; break;
      case "reveal-estimate": subject.revealEstimates[categoryId] = value; break;
      case "predict":
        subject.prediction.rowId = predictionSetup(subject).options.rowId;
        subject.prediction[key] = key === "total" && value === "" ? null : value;
        break;
      case "row-name": {
        const category = subject.categories.find(item => item.id === categoryId);
        const row = category.rows.find(item => item.id === rowId);
        const labels = assessmentScoreLabels(category);
        row.name = value;
        const name = nameOf(row, "Untitled assessment");
        setText($(`label[for="name-${rowId}"]`), `Assessment name for ${name}`);
        $(`#actual-${rowId}-earned`).setAttribute("aria-label", `${labels.score} for ${name}`);
        $(`#actual-${rowId}-total`).setAttribute("aria-label", `${labels.total} for ${name}`);
        setText($(`#grade-details-name-${rowId}`), name);
        const remove = $(`[data-action="remove-row"][data-row="${rowId}"]`);
        remove.setAttribute("aria-label", `Remove ${name}`);
        remove.title = `Remove ${name}`;
        return;
      }
      case "actual": model.allRows(subject).find(item => item.id === rowId)[key] = value; break;
      case "trial": {
        const override = subject.trials[rowId] ??= {};
        if (value === "") delete override[key];
        else override[key] = value;
        if (!Object.keys(override).length) delete subject.trials[rowId];
        break;
      }
      default: return;
    }
    refresh(true, rowId);
  });

  document.addEventListener("change", event => {
    const control = event.target;
    const { group, key, category: categoryId } = control.dataset;
    const subject = current();
    if (control.id === "subject-switch") return selectSubject(control.value, "#subject-switch");
    if (!control.matches("select, [type=checkbox]")) return;
    if (group === "category") subject.categories.find(item => item.id === categoryId)[key] = control.value;
    else if (group === "combined") {
      subject.combined.enabled = control.checked;
      render('[data-group="combined"]');
    } else if (group === "scale-toggle") {
      subject.scaleEnabled = control.checked;
      render('[data-group="scale-toggle"]');
    } else if (group === "scale-preset") {
      subject.scalePreset = control.value;
      render("#grade-scale");
    } else if (group === "use-zero") {
      subject.useZero = control.checked;
      refresh(true);
    } else if (group === "predict") {
      if (key === "rowId") resetPredictionSelection(subject, control.value);
      else {
        subject.prediction.rowId = predictionSetup(subject).options.rowId;
        subject.prediction.uniform = control.checked;
      }
      render(`[data-group="predict"][data-key="${key}"]`);
    }
    if (group === "category") refresh(true);
  });

  render();
  $("#help-options").hidden = false;
  $("#tutorial-launch").hidden = !canShowTutorial;
  document.dispatchEvent(new Event("gradetrack:ready"));

  const welcome = $("#welcome");
  const startWelcomeTutorial = () => {
    if (welcome.returnValue !== "scores") openTutorial();
  };
  if (welcome?.open) {
    welcome.addEventListener("close", startWelcomeTutorial, { once: true });
  } else if (welcome) {
    startWelcomeTutorial();
  }
})();
