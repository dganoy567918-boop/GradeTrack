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
    sheet: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',
    compare: '<path d="M4 20h16M7 16V9m5 7V4m5 12v-5"/>',
    settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="var(--icon-fill,white)"/><circle cx="15" cy="17" r="2" fill="var(--icon-fill,white)"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    flask: '<path d="M9 4h6m-5 0v7l-5 7a1 1 0 0 0 1 2h12a1 1 0 0 0 1-2l-5-7V4M8 15h8"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>',
    book: '<path d="M5 4h13v16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2m-2 13a2 2 0 0 1 2-2h12M8 8h6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.2 1-1.2 1.8m0 3h.01"/>',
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
  let activeId = subjects[0].id;
  let view = "scores";
  let editingSubject = false;
  let announceTimer;
  const tutorialDialog = $("#tutorial-dialog");
  const canShowTutorial = typeof tutorialDialog?.showModal === "function";
  const tutorialSteps = [
    {
      title: "Set up a subject",
      view: "scores",
      target: '[data-action="new-subject"]',
      copy: "The <strong>Add subject</strong> button next to My subjects creates a worksheet for another class. Give each subject its own name so you can switch between them.",
    },
    {
      title: "Configure grading",
      view: "settings",
      target: "#setting-target",
      copy: "In <strong>Grading settings</strong>, enter the passing threshold from your syllabus. Set the weights under <strong>Assessment categories</strong> below so they add up to 100%.",
    },
    {
      title: "Enter a score",
      view: "scores",
      target: ".score-table tbody tr",
      fallback: '[data-action="add-row"]',
      copy: "In <strong>Scores</strong>, put the points you got in <strong>Earned</strong> and the maximum points in <strong>Possible</strong>. For example, 18 out of 25 is 72% raw and 76.20% with the default Base 15.",
      fallbackCopy: "Use <strong>Add assessment</strong> in the worksheet to create a score row. If your subject has no categories, add one in <strong>Grading settings</strong> first.",
    },
    {
      title: "Read your results",
      view: "scores",
      target: "#recorded-overview",
      copy: "<strong>Recorded results</strong> shows your current grade based on the work you entered. Leave unfinished assessments blank.",
    },
    {
      title: "Try a What-if score",
      view: "simulation",
      target: ".trial-row",
      fallback: "#tutorial-what-if-empty",
      copy: "Enter an estimate in the highlighted row to see how it could affect your grade. Your worksheet changes only if you select <strong>Apply to recorded scores</strong>.",
      fallbackCopy: "Add an assessment in <strong>Scores</strong> first. Then return to <strong>What-if</strong> to try an expected score.",
    },
    {
      title: "Find your final exam target",
      view: "predictor",
      target: "#predict-total",
      copy: "Enter the <strong>Final exam total points</strong> and any remaining expected scores. GradeTrack shows the minimum score you need to reach your passing threshold.",
    },
  ];
  let tutorialStepIndex = 0;
  let tutorialOrigin;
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

  function numeric({ id, label, value, group, key, data = "", placeholder = "", visible = true, integer = false }) {
    return `<div class="field">
      <label class="${visible ? "" : "sr-only"}" for="${id}">${esc(label)}</label>
      <input id="${id}" type="number" inputmode="${integer ? "numeric" : "decimal"}" step="${integer ? "1" : "any"}"
        value="${esc(value)}" placeholder="${esc(placeholder)}" data-group="${group}" data-key="${key}" ${data}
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

  function renderSidebar() {
    $("#subject-nav").innerHTML = `<div class="subject-list">${subjects.map(subject => `
      <button type="button" class="subject-link" data-action="select-subject" data-id="${subject.id}"
        ${view !== "compare" && activeId === subject.id ? 'aria-current="page"' : ""}>
        ${icon("sheet")}<span>${esc(subject.name)}</span>
      </button>`).join("")}</div>
      <div class="mobile-subject"><label class="sr-only" for="subject-switch">Switch subjects</label>
        <select id="subject-switch">${subjects.map(subject => `<option value="${subject.id}"${selected(activeId === subject.id)}>${esc(subject.name)}</option>`).join("")}</select>
      </div>`;
    $("#side-actions").innerHTML = `
      <button class="side-link" type="button" id="compare-button" data-action="view" data-view="compare" ${view === "compare" ? 'aria-current="page"' : ""}>
        ${icon("compare")}Compare subjects
      </button>
      <button class="side-link sample-link" type="button" data-action="sample" aria-label="Load Sample Calculus 1 Scenario">${icon("book")}
        <span class="desktop-action">Load Sample Calculus 1 Scenario</span><span class="mobile-action" aria-hidden="true">Load sample</span>
      </button>
      ${canShowTutorial ? `<button class="side-link" type="button" id="tutorial-launch" data-action="start-tutorial" aria-haspopup="dialog">
        ${icon("help")}How to use GradeTrack
      </button>` : ""}`;
  }

  function renderHeader(subject) {
    if (view === "compare") {
      $("#workspace-header").innerHTML = `<div class="workspace-heading">
        <div><h1 tabindex="-1">Compare subjects</h1><p>Review recorded grades and assessment progress across subjects.</p></div>
        ${button("view", "Back to scores", { data: ' data-view="scores"' })}
      </div>`;
      return;
    }

    const tabs = [
      ["scores", "Scores", "sheet"], ["simulation", "What-if", "flask"], ["predictor", "Final exam target", "target"],
    ];
    $("#workspace-header").innerHTML = `<div class="workspace-heading">
      <div><h1 tabindex="-1">${esc(subject.name)}</h1><p id="subject-facts"></p></div>
      ${button("view", "Grading settings", { id: "settings-button", icon: "settings",
        className: view === "settings" ? "marked" : "", data: ` data-view="settings"${view === "settings" ? ' aria-current="page"' : ""}` })}
      </div>
      <nav class="view-nav" aria-label="Subject workspace">
        ${tabs.map(([key, label, symbol]) => `<button type="button" data-action="view" data-view="${key}" id="view-${key}"
          ${view === key ? 'aria-current="page"' : ""}>${icon(symbol)}${label}</button>`).join("")}
      </nav>`;
  }

  function assessmentTable(category) {
    const title = nameOf(category, "Untitled category");
    const direct = category.mode === "contribution";
    const data = `data-category="${category.id}"`;
    const rows = category.rows.map(row => {
      const name = nameOf(row, "Untitled assessment");
      const scope = `data-row="${row.id}"`;
      if (direct) return `<div class="direct-field">
        ${numeric({ id: `actual-${row.id}-earned`, label: "Weighted points earned", value: row.earned, group: "actual", key: "earned", data: scope, placeholder: "—" })}
        <span class="direct-cap">out of ${esc(category.weight)} weighted points</span>
        <span id="row-${row.id}-status"></span>
      </div>`;
      return `<tr role="row" id="row-${row.id}">
        <th scope="row" role="rowheader" class="assessment-name">
          <label class="sr-only" for="name-${row.id}">Assessment name for ${esc(name)}</label>
          <input id="name-${row.id}" class="name-input" value="${esc(row.name)}" maxlength="80" placeholder="Assessment name"
            data-group="row-name" ${scope} autocomplete="off">
        </th>
        <td role="cell" class="earned-cell">${numeric({ id: `actual-${row.id}-earned`, label: `Earned points for ${name}`, value: row.earned, group: "actual", key: "earned", data: scope, placeholder: "—", visible: false })}</td>
        <td role="cell" class="total-cell">${numeric({ id: `actual-${row.id}-total`, label: `Possible points for ${name}`, value: row.total, group: "actual", key: "total", data: scope, placeholder: "—", visible: false })}</td>
        <td role="cell" class="metric-cell raw-cell"><span class="mobile-label">Raw</span><span id="row-${row.id}-raw"></span></td>
        <td role="cell" class="metric-cell adjusted-cell"><span class="mobile-label">Adjusted</span><strong id="row-${row.id}-adjusted"></strong></td>
        <td role="cell" class="status-cell"><span id="row-${row.id}-status"></span></td>
        <td role="cell" class="row-actions">${removeButton("remove-row", `Remove ${name}`, `${data} ${scope}`)}</td>
      </tr>`;
    }).join("");
    return `<section class="assessment-section" aria-labelledby="category-${category.id}">
      <header class="category-heading">
        <div><h3 id="category-${category.id}">${esc(title)}</h3>
        <p>${direct ? "Direct contribution" : category.mode === "points" ? "Weighted by possible points" : "Equal weight per assessment"}</p></div>
        <span class="weight-label">${grading.percentage(category.weight) === null ? "Weight needed" : `${esc(category.weight)}% weight`}</span>
      </header>
      ${direct ? rows : category.rows.length ? `<table class="score-table" role="table" aria-labelledby="category-${category.id}">
        <colgroup><col class="name-col"><col class="points-col"><col class="points-col"><col class="metric-col"><col class="metric-col"><col class="status-col"><col class="action-col"></colgroup>
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">Assessment</th><th scope="col" role="columnheader">Earned</th>
          <th scope="col" role="columnheader">Possible</th><th scope="col" role="columnheader">Raw</th>
          <th scope="col" role="columnheader">Adjusted</th><th scope="col" role="columnheader">Status</th>
          <th scope="col" role="columnheader"><span class="sr-only">Actions</span></th>
        </tr></thead><tbody role="rowgroup">${rows}</tbody>
      </table>` : '<p class="category-empty">Add an assessment to enter scores for this category.</p>'}
      <footer class="category-footer">
        ${direct ? "" : button("add-row", "+ Add assessment", { className: "text-button", data })}
        <span class="category-metric" id="category-${category.id}-result"></span>
      </footer>
    </section>`;
  }

  function renderScores(subject) {
    return `<div class="ledger-layout">
      <section class="panel scores-column" aria-labelledby="worksheet-title">
        <header class="panel-heading"><h2 id="worksheet-title" tabindex="-1">Score worksheet</h2>
          <p>Enter your earned and possible points. Grades update as you type.</p>
        </header>
        ${model.activeCategories(subject).map(assessmentTable).join("") || '<p class="panel-body">Add a category in Grading settings to start entering scores.</p>'}
      </section>
      <aside class="ledger-aside" aria-label="Recorded results and progress">
        <section id="recorded-overview" class="recorded-overview"></section>
        <div id="recorded-details" class="recorded-details"></div>
      </aside>
    </div>`;
  }

  function bandMarkup(grade, subject) {
    if (!subject.scaleEnabled) return "";
    const band = grading.equivalency(grade, subject.scale);
    return band ? `<span class="band">${esc(band.letter)} · ${esc(band.points)}</span>` : "";
  }

  function recordedMarkup(result, subject) {
    const available = result.current !== null;
    const grade = result.complete ? result.course : result.current;
    const label = result.complete ? "Course grade" : "Current recorded grade";
    let note = "Enter a score to see your recorded grade.";
    if (!result.weights.valid) note = "Set category weights to 100% in Grading settings.";
    else if (result.base === null) note = "Set a valid grading base in Grading settings.";
    else if (available && !result.complete) note = `Based on ${compact(result.coverage)}% of course weight.`;
    else if (result.complete) note = result.target === null ? "All weighted assessments recorded."
      : grading.meets(grade, result.target) ? "Meets the passing target." : "Below the passing target.";
    else if (result.categories.some(category => category.average !== null)) note = "Enter all possible points to assign course weight.";
    return `<header><h2>Recorded results</h2>${icon("sheet")}</header>
      <p class="grade-label">${label}</p>
      <div class="grade-line"><strong>${percent(grade)}</strong>${bandMarkup(grade, subject)}</div>
      <p class="grade-note">${note}</p>
      <div class="recorded-target"><span>Passing target</span><strong>${result.target === null ? "—" : `${compact(result.target)}%`}</strong></div>`;
  }

  function detailsMarkup(result, subject) {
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
        ${model.activeCategories(subject).map((category, index) => `<div><dt>${esc(nameOf(category, "Untitled category"))}</dt><dd>${result.weights.valid ? contribution(result.categories[index].contribution) : "—"}</dd></div>`).join("")}
        <div class="total-line"><dt>Recorded total</dt><dd>${contribution(result.weighted)}</dd></div>
      </dl>
      <p class="panel-note">Contributions are shown in percentage points (pp).</p>
    </section>`;
  }

  function statusMarkup(row, target) {
    if (Object.keys(row.errors).length) return '<span class="score-status error">Check score</span>';
    if (row.adjusted === null) {
      return row.total > 0 || row.earned !== null ? '<span class="score-status quiet">Incomplete</span>'
        : '<span class="score-status quiet">Unrecorded</span>';
    }
    if (target === null) return '<span class="score-status quiet">Recorded</span>';
    return grading.meets(row.adjusted, target) ? '<span class="score-status passing">Passed</span>'
      : '<span class="score-status error">Below passing</span>';
  }

  function writeScores(result, subject) {
    $("#recorded-overview").innerHTML = recordedMarkup(result, subject);
    $("#recorded-details").innerHTML = detailsMarkup(result, subject);
    for (const category of result.categories) {
      const progress = category.contribution === null || !result.weights.valid ? ""
        : ` · ${contribution(category.contribution)} recorded`;
      setText($(`#category-${category.id}-result`), category.average === null ? "" : `${percent(category.average)} category average${progress}`);
      for (const row of category.rows) {
        setText($(`#row-${row.id}-raw`), percent(row.raw));
        const adjusted = $(`#row-${row.id}-adjusted`);
        setText(adjusted, percent(row.adjusted));
        if (adjusted && row.contribution !== null && row.contribution !== undefined && result.weights.valid) {
          adjusted.insertAdjacentHTML("beforeend", `<small class="row-contribution" title="Recorded course contribution">${contribution(row.contribution)}</small>`);
        }
        $(`#row-${row.id}-status`).innerHTML = statusMarkup(row, result.target);
        inputError(`actual-${row.id}-earned`, row.errors.earned);
        inputError(`actual-${row.id}-total`, row.errors.total);
      }
    }
  }

  function renderSettings(subject) {
    const categories = model.activeCategories(subject);
    return `<div class="settings-layout">
      <section class="panel">
        <header class="panel-heading"><h2>Grading settings</h2><p>These settings apply to ${esc(subject.name)}.</p></header>
        <div class="panel-body settings-group">
          <div class="form-grid">
            ${numeric({ id: "setting-base", label: "Grading base (%)", value: subject.base, group: "setting", key: "base" })}
            ${numeric({ id: "setting-target", label: "Passing threshold (%)", value: subject.target, group: "setting", key: "target" })}
          </div>
          <p class="formula">Adjusted grade = Base + (100 − Base) × (Earned ÷ Possible)</p>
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
            <span>Use the provisional University of Mindanao grading scale</span></label>
              <p class="panel-note">Each band starts at its exact minimum. Classification uses full precision, before rounding for display.</p>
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
    return `<div class="scale-editor">
      ${subject.scale.map((band, index) => `<div class="scale-row">
        ${numeric({ id: `scale-${index}-minimum`, label: "Minimum %", value: band.minimum, group: "scale", key: "minimum", data: `data-index="${index}"` })}
        <div class="field"><label for="scale-${index}-letter">Letter</label><input id="scale-${index}-letter" maxlength="12" value="${esc(band.letter)}" data-group="scale" data-key="letter" data-index="${index}"></div>
        ${numeric({ id: `scale-${index}-points`, label: "Point grade", value: band.points, group: "scale", key: "points", data: `data-index="${index}"` })}
      </div>`).join("")}
      <p class="field-error" id="scale-error" role="status"></p>
      ${button("reset-scale", "Reset scale", { className: "small" })}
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
    setText($("#scale-error"), subject.scaleEnabled && !grading.validateScale(subject.scale)
      ? "Use unique minimums from 0 to 100, including 0. Enter a letter and nonnegative point grade for every band." : "");
  }

  function trialGroups(subject, omit = "") {
    return model.activeCategories(subject).map(category => {
      const direct = category.mode === "contribution";
      const rows = category.rows.filter(row => row.id !== omit);
      if (!rows.length) return "";
      return `<section class="trial-category">
        <header class="category-heading"><h3>${esc(nameOf(category, "Untitled category"))}</h3>
          <span class="weight-label">${grading.percentage(category.weight) === null ? "Weight needed" : `${esc(category.weight)}% weight`}</span></header>
        ${rows.map(row => {
          const data = `data-row="${row.id}"`;
          const name = nameOf(row, "Untitled assessment");
          const recorded = row.earned !== "" ? `Recorded ${esc(row.earned)} / ${esc(direct ? category.weight : row.total || "—")}` : "Unrecorded";
          return `<div class="trial-row">
            <div class="trial-name"><strong>${esc(name)}</strong><span>${recorded}</span></div>
            ${numeric({ id: `trial-${row.id}-earned`, label: direct ? "Weighted points" : "Expected earned", value: subject.trials[row.id]?.earned, group: "trial", key: "earned", data, placeholder: row.earned || "—" })}
            ${direct ? `<span class="trial-limit">of ${esc(category.weight)} weighted points</span>`
              : numeric({ id: `trial-${row.id}-total`, label: "Possible points", value: subject.trials[row.id]?.total, group: "trial", key: "total", data, placeholder: row.total || "—" })}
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
        <section class="panel"><header class="panel-heading"><h2>What-if simulator</h2>
          <p>Try expected scores. Blank fields use any recorded values.</p></header>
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

  function projectionMarkup(result, recorded, subject, changed) {
    const pending = !result.weights.valid ? "Category weights must total 100%."
      : result.base === null ? "Enter a valid grading base in Grading settings."
      : "Enter expected scores for the remaining weighted assessments.";
    const note = result.course === null ? pending
      : result.target === null ? "Set a passing threshold to classify this projection."
        : grading.meets(result.course, result.target) ? "Passing projection" : "Below-passing projection";
    return `<h2>Projected course grade</h2>
      <div class="projection-grade"><strong>${percent(result.course)}</strong>${bandMarkup(result.course, subject)}</div>
      <p>${note}</p>
      <dl class="summary-list">
        <div><dt>Current recorded grade</dt><dd>${percent(recorded.current)}</dd></div>
        <div><dt>Passing target</dt><dd>${result.target === null ? "—" : `${compact(result.target)}%`}</dd></div>
        ${changed ? "" : '<div><dt>Hypothetical scores</dt><dd>None entered</dd></div>'}
      </dl>`;
  }

  function predictionSetup(subject) {
    const selectable = model.activeCategories(subject)
      .filter(category => category.mode !== "contribution")
      .flatMap(category => category.rows.map(row => ({ row, category })));
    const chosen = selectable.find(item => item.row.id === subject.prediction.rowId)
      ?? selectable.find(item => item.category.kind === "final");
    const total = subject.prediction.total ?? subject.trials[chosen?.row.id]?.total ?? chosen?.row.total ?? "";
    return { selectable, options: { ...subject.prediction, rowId: chosen?.row.id ?? "", total } };
  }

  function renderPredictor(subject) {
    const { selectable, options } = predictionSetup(subject);
    const field = (key, label, extra = {}) => numeric({
      id: `predict-${key}`, label, value: options[key], group: "predict", key, ...extra,
    });
    return `<div class="ledger-layout planning-layout">
      <div class="scores-column">
        <section class="panel">
          <header class="panel-heading"><h2>What Score Do I Need to Pass?</h2>
            <p>Set the final exam total and provide expected scores for any remaining assessments.</p></header>
          <div class="panel-body settings-group">
            <div class="form-grid">
              <div class="field"><label for="predict-rowId">Final assessment</label>
                <select id="predict-rowId" data-group="predict" data-key="rowId">
                  <option value=""${selected(!options.rowId)}${selectable.some(item => item.category.kind === "final") ? " disabled" : ""}>Choose an assessment</option>
                  ${selectable.map(({ row, category }) => `<option value="${row.id}"${selected(row.id === options.rowId)}>${esc(nameOf(row, "Untitled assessment"))} · ${esc(nameOf(category, "Untitled category"))}</option>`).join("")}
                </select></div>
              ${numeric({ id: "setting-target", label: "Passing threshold (%)", value: subject.target, group: "setting", key: "target" })}
              ${field("total", "Final exam total points")}
              ${field("expected", "Expected final score (optional)")}
            </div>
            <label class="checkbox"><input type="checkbox" data-group="predict" data-key="uniform"${checked(options.uniform)}>
              <span>Questions are uniformly weighted</span></label>
            ${options.uniform ? `<div class="form-grid uniform-fields">
              ${field("count", "Number of questions", { integer: true })}
              ${field("perQuestion", "Points per question (optional)")}
              </div><p class="panel-note">Enter a question count, points per question, or both.</p>` : ""}
          </div>
          <div class="panel-body predictor-assumptions">
            <h3>Remaining assessment assumptions</h3>
            <p>Blank fields use recorded scores when available. Expected values are shared with What-if.</p>
            ${zeroControl(subject)}
          </div>
          <div class="trial-groups">${trialGroups(subject, options.rowId)}</div>
        </section>
      </div>
      <aside class="ledger-aside" aria-label="Final exam prediction">
        <section class="panel projection-overview" id="prediction-results"></section>
      </aside>
    </div>`;
  }

  function predictionMarkup(result, categories) {
    const heading = "<h2>Final exam target</h2>";
    if (result.state === "pending") {
      const missing = result.missing?.map(id => nameOf(categories.find(item => item.id === id), "Untitled category"));
      return `${heading}<div class="projection-grade"><strong>—</strong></div><p>${result.reason}</p>
        ${missing?.length ? `<p class="panel-note">Needs scores or assumptions for ${esc(missing.join(", "))}.</p>` : ""}`;
    }
    const notes = {
      secured: "Your target is met even with zero points on the final, under these assumptions.",
      impossible: "The passing target is unreachable under these assumptions, even with full points on the final.",
      reachable: "Minimum score under the assumptions entered.",
    };
    const score = result.correct > 0 ? String(Number(result.minimumAttainable.toPrecision(15)))
      : minimum(result.minimum, result.total);
    const status = result.state === "impossible" ? "Unreachable" : `${score}<small> / ${esc(result.total)} pts</small>`;
    return `${heading}<div class="projection-grade"><strong>${status}</strong></div><p>${notes[result.state]}</p>
      <dl class="summary-list">
        <div><dt>Required adjusted grade</dt><dd>${percent(result.adjusted)}</dd></div>
        <div><dt>Required raw percentage</dt><dd>${percent(result.raw)}</dd></div>
        ${(result.state === "impossible" && result.minimum !== null) || result.correct > 0 ? `<div><dt>Required raw points</dt><dd>${minimum(result.minimum, result.total)}</dd></div>` : ""}
        ${result.correct === null ? "" : `<div><dt>Minimum correct answers</dt><dd>${result.correct}</dd></div>
          <div><dt>Maximum mistakes</dt><dd>${result.mistakes}</dd></div>`}
        <div><dt>${result.state === "impossible" ? "Best possible course grade" : "Projected course grade at minimum"}</dt><dd>${percent(result.projected)}</dd></div>
        ${result.projectedExpected === null ? "" : `<div><dt>Projected at expected score</dt><dd>${percent(result.projectedExpected)}</dd></div>`}
      </dl>`;
  }

  function compareMarkup() {
    return `<section class="panel compare-panel" aria-label="Subject comparison">
      <div class="compare-labels" aria-hidden="true"><span>Subject</span><span>Recorded grade</span><span>Exam average</span><span>Exams recorded</span><span>Passing target</span></div>
      ${subjects.map(subject => {
        const result = calculator.evaluate(calculations(subject));
        return `<div class="compare-row">
          <div>${button("select-subject", esc(subject.name), { className: "text-button", data: ` data-id="${subject.id}"` })}
            <span class="compare-status">${result.complete ? "Complete" : "In progress"}</span></div>
          <div><span class="compare-metric-label">Recorded grade</span><strong>${percent(result.current)}</strong></div>
          <div><span class="compare-metric-label">Exam average</span>${percent(result.exams.average)}</div>
          <div><span class="compare-metric-label">Exams recorded</span>${result.exams.completed} of ${result.exams.total}</div>
          <div><span class="compare-metric-label">Passing target</span>${result.target === null ? "—" : `${compact(result.target)}%`}</div>
        </div>`;
      }).join("")}
    </section>`;
  }

  function refresh(isEditing = false) {
    const subject = current();
    const config = calculations(subject);
    const recorded = calculator.evaluate(config);
    const base = recorded.base === null ? "Set grading base" : `Base ${compact(recorded.base)}`;
    const target = recorded.target === null ? "Set passing target" : `${compact(recorded.target)}% passing target`;
    setText($("#subject-facts"), `${base} · ${target}`);
    if (view === "scores") {
      writeScores(recorded, subject);
      if (isEditing) announce(recorded.current === null ? "No recorded course grade yet."
        : `Current recorded grade ${percent(recorded.current)}.`, 420);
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
      $("#projection-overview").innerHTML = projectionMarkup(trial, recorded, subject, changed);
      const ready = visibleTrials.filter(row => subject.trials[row.id]);
      const entered = calculator.evaluate(config, subject.trials).categories.flatMap(category => category.rows);
      $("#apply-trials").disabled = !ready.length || ready.some(row => !entered.find(item => item.id === row.id).valid);
      $("#projection-details").innerHTML = trial.weights.valid && trial.weighted !== null ? `<section class="panel compact-panel">
        <h2>Scenario contributions</h2><dl class="summary-list">${config.categories.map((category, index) =>
          `<div><dt>${esc(nameOf(category, "Untitled category"))}</dt><dd>${contribution(trial.categories[index].contribution)}</dd></div>`).join("")}</dl>
        <p class="panel-note">Shown in percentage points (pp).</p></section>` : "";
      if (isEditing) announce(trial.course === null ? "Projection needs more scores." : `Projected course grade ${percent(trial.course)}.`, 420);
    } else {
      const result = calculator.predict(config, predictionSetup(subject).options, subject.trials, subject.useZero);
      $("#prediction-results").innerHTML = predictionMarkup(result, config.categories);
      ["total", "expected", "count", "perQuestion"].forEach(key => inputError(`predict-${key}`, result.errors[key]));
      inputError("setting-target", recorded.target === null ? "Enter a percentage from 0 to 100." : "");
      if (isEditing) announce(result.state === "pending" ? result.reason : result.state === "impossible" ? "Passing target is unreachable."
        : `Minimum final score ${minimum(result.minimum, result.total)} points.`, 420);
    }
  }

  function renderTutorialStep() {
    const step = tutorialSteps[tutorialStepIndex];
    if (view !== step.view) {
      view = step.view;
      render();
    }
    setText($("#tutorial-progress"), `Step ${tutorialStepIndex + 1} of ${tutorialSteps.length}`);
    setText($("#tutorial-step-title"), step.title);
    $("#tutorial-step-copy").innerHTML = step.fallbackCopy && !$(step.target) ? step.fallbackCopy : step.copy;
    $(".tutorial-step", tutorialDialog).scrollTop = 0;
    $("#tutorial-back").disabled = tutorialStepIndex === 0;
    setText($("#tutorial-next"), tutorialStepIndex === tutorialSteps.length - 1 ? "Done" : "Next");
  }

  function layoutTutorial() {
    if (!tutorialDialog?.open) return;
    const step = tutorialSteps[tutorialStepIndex];
    const element = $(step.target) ?? (step.fallback ? $(step.fallback) : null) ?? $("#worksheet-title");
    const target = element?.closest(".field") ?? element;
    const spotlight = $("#tutorial-spotlight");
    const card = $("#tutorial-card");
    if (!target) {
      spotlight.hidden = true;
      tutorialDialog.dataset.placement = "bottom";
      return;
    }

    const edge = 12;
    const gap = 16;
    const { clientWidth: width, clientHeight: height } = tutorialDialog;
    let bounds = target.getBoundingClientRect();
    const spaceLeft = bounds.left - gap - edge;
    const spaceRight = width - bounds.right - gap - edge;
    const sideSpace = Math.max(spaceLeft, spaceRight);
    const side = width >= 960 && sideSpace >= 280;
    tutorialDialog.dataset.placement = side ? "side" : "bottom";
    if (side) {
      const cardWidth = Math.min(384, sideSpace);
      const cardLeft = spaceRight >= spaceLeft ? bounds.right + gap : bounds.left - gap - cardWidth;
      card.style.setProperty("--tutorial-card-width", `${cardWidth}px`);
      card.style.setProperty("--tutorial-card-left", `${cardLeft}px`);
    }

    const limit = side ? height - edge : Math.max(edge, card.offsetTop - gap);
    document.body.style.setProperty("--tutorial-scroll-room", side ? "0px" : `${height - limit}px`);
    if (bounds.top < edge || bounds.bottom > limit) {
      const top = bounds.height > limit - edge ? edge : (edge + limit - bounds.height) / 2;
      window.scrollBy(0, bounds.top - top);
      bounds = target.getBoundingClientRect();
    }
    if (side) {
      const top = Math.max(edge, Math.min(bounds.top, height - edge - card.offsetHeight));
      card.style.setProperty("--tutorial-card-top", `${top}px`);
    }

    const left = Math.max(4, bounds.left - 4);
    const top = Math.max(4, bounds.top - 4);
    const right = Math.min(width - 4, bounds.right + 4);
    const bottom = Math.min(limit + 4, bounds.bottom + 4);
    spotlight.hidden = left >= right || top >= bottom;
    if (!spotlight.hidden) {
      Object.assign(spotlight.style, {
        left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px`,
      });
    }
  }

  function openTutorial(launcher) {
    if (!canShowTutorial || tutorialDialog.open) return;
    tutorialOrigin = { view, scrollX: window.scrollX, scrollY: window.scrollY, launcherId: launcher?.id };
    tutorialStepIndex = 0;
    renderTutorialStep();
    tutorialDialog.showModal();
    layoutTutorial();
    $("#tutorial-step-title").focus({ preventScroll: true });
  }

  function closeTutorial() {
    const origin = tutorialOrigin;
    tutorialDialog.close();
    document.body.style.removeProperty("--tutorial-scroll-room");
    $("#tutorial-spotlight").hidden = true;
    if (view !== origin.view) {
      view = origin.view;
      render();
    }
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

  function render(focus = "") {
    const subject = current();
    renderSidebar();
    renderHeader(subject);
    const views = { scores: renderScores, simulation: renderSimulation, predictor: renderPredictor, settings: renderSettings, compare: compareMarkup };
    $("#view").innerHTML = views[view](subject);
    if (view !== "compare") refresh();
    if (focus) $(focus)?.focus();
  }

  function navigate(next, focus = "") {
    view = next;
    render(focus || (["scores", "simulation", "predictor"].includes(next) ? `#view-${next}` : "#workspace-header h1"));
  }

  function selectSubject(id, focus = "#workspace-header h1") {
    if (!subjects.some(subject => subject.id === id)) return;
    activeId = id;
    navigate("scores", focus);
  }

  function showSubjectDialog(edit) {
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
      render("#workspace-header h1");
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
    const control = event.target.closest("button[data-action]");
    if (!control) return;
    const subject = current();
    const { action, id, category: categoryId, row: rowId } = control.dataset;
    switch (action) {
      case "start-tutorial": openTutorial(control); break;
      case "skip-tutorial": closeTutorial(); break;
      case "tutorial-back": changeTutorialStep(-1); break;
      case "tutorial-next": changeTutorialStep(1); break;
      case "new-subject": showSubjectDialog(false); break;
      case "rename": showSubjectDialog(true); break;
      case "cancel-dialog": $("#subject-dialog").close(); break;
      case "select-subject": selectSubject(id); break;
      case "view": navigate(control.dataset.view, control.id && control.dataset.view !== "compare" ? `#${control.id}` : ""); break;
      case "sample": {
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
        render(`#name-${row.id}`);
        $(`#name-${row.id}`).select();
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
      case "reset-scale": subject.scale = grading.umScale(); render('[data-action="reset-scale"]'); break;
      case "reset-trials":
        subject.trials = {};
        subject.useZero = false;
        render('[data-action="reset-trials"]');
        announce("Simulation reset.");
        break;
      case "apply-trials": applyTrials(subject); break;
    }
  });

  document.addEventListener("input", event => {
    const control = event.target;
    const { group, key, row: rowId, category: categoryId, index } = control.dataset;
    if (!group || control.matches("select, [type=checkbox]")) return;
    const value = control.validity?.badInput ? "invalid" : control.value;
    const subject = current();
    switch (group) {
      case "setting": subject[key] = value; break;
      case "category": subject.categories.find(item => item.id === categoryId)[key] = value; break;
      case "scale": subject.scale[index][key] = value; break;
      case "predict":
        subject.prediction.rowId = predictionSetup(subject).options.rowId;
        subject.prediction[key] = value;
        break;
      case "row-name": {
        const row = model.allRows(subject).find(item => item.id === rowId);
        row.name = value;
        const name = nameOf(row, "Untitled assessment");
        setText($(`label[for="name-${rowId}"]`), `Assessment name for ${name}`);
        setText($(`label[for="actual-${rowId}-earned"]`), `Earned points for ${name}`);
        setText($(`label[for="actual-${rowId}-total"]`), `Possible points for ${name}`);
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
    refresh(true);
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
  });

  render();
  document.dispatchEvent(new Event("gradetrack:ready"));

  const welcome = $("#welcome");
  if (welcome?.open) {
    welcome.addEventListener("close", () => openTutorial(), { once: true });
  } else {
    openTutorial();
  }
})();
