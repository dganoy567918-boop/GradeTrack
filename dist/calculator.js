(() => {
  "use strict";

  const { number, percentage, nearlyEqual, meets, validateWeights } = window.GradeTrackGrading;
  const emptyValue = value => value === "" || value === null || value === undefined;

  function assess(input, base, directWeight = null) {
    const direct = directWeight !== null;
    const total = direct ? directWeight : number(input.total);
    const earned = number(input.earned);
    const errors = {};

    if (!direct && !emptyValue(input.total) && (total === null || total <= 0)) {
      errors.total = "Total points must be greater than 0.";
    }
    if (!emptyValue(input.earned)) {
      if (earned === null || earned < 0) errors.earned = "Enter a score of 0 or more.";
      else if (total !== null && total >= 0 && earned > total) errors.earned = "The score is higher than the total points.";
      if (!direct && emptyValue(input.total)) errors.total = "Enter the total points for this assessment.";
    }

    const valid = !Object.keys(errors).length && earned !== null && total > 0;
    const ratio = valid ? earned / total : null;
    return {
      valid, earned, total, errors,
      raw: ratio === null ? null : ratio * 100,
      adjusted: ratio === null || (!direct && base === null) ? null : direct ? ratio * 100 : base + (100 - base) * ratio,
    };
  }

  function effectiveInput(row, trial, useZero, direct) {
    const earned = trial?.earned ?? row.earned;
    const total = trial?.total ?? row.total;
    return { earned: useZero && emptyValue(earned) && (direct || number(total) > 0) ? 0 : earned, total };
  }

  function summarize(category, weight, base, target, trials, useZero) {
    const direct = category.mode === "contribution";
    const rows = category.rows.map(row => ({
      id: row.id,
      ...assess(effectiveInput(row, trials[row.id], useZero, direct), base, direct ? weight ?? 0 : null),
    }));
    const recorded = rows.filter(row => row.valid);
    const ready = recorded.filter(row => row.adjusted !== null);
    const complete = rows.length > 0 && ready.length === rows.length;
    let average = null;
    let coverage = 0;
    let contribution = null;

    if (direct && ready.length && weight !== null) {
      average = ready[0].adjusted;
      coverage = weight;
      contribution = ready[0].earned;
      ready[0].contribution = contribution;
    } else if (ready.length && base !== null) {
      const byPoints = category.mode === "points";
      // Normalize by the largest total before summation to keep ratios finite.
      const unit = byPoints ? ready.reduce((largest, row) => Math.max(largest, row.total), 0) : 1;
      const meanWeight = row => byPoints ? row.total / unit : 1;
      const recordedWeight = ready.reduce((sum, row) => sum + meanWeight(row), 0);
      average = ready.reduce((sum, row) => sum + row.adjusted * (meanWeight(row) / recordedWeight), 0);

      if (weight !== null && (!byPoints || rows.every(row => row.total > 0 && !row.errors.total))) {
        const planUnit = byPoints ? rows.reduce((largest, row) => Math.max(largest, row.total), 0) : 1;
        const planWeight = row => byPoints ? row.total / planUnit : 1;
        const allotted = rows.reduce((sum, row) => sum + planWeight(row), 0);
        coverage = ready.reduce((sum, row) => sum + weight * (planWeight(row) / allotted), 0);
        contribution = ready.reduce((sum, row) => {
          row.contribution = (row.adjusted / 100) * weight * (planWeight(row) / allotted);
          return sum + row.contribution;
        }, 0);
      }
    }

    const passing = target === null ? null : ready.filter(row => meets(row.adjusted, target)).length;
    return {
      id: category.id, weight, average, coverage, contribution, complete, rows,
      completed: recorded.length,
      passing,
      below: passing === null ? null : ready.length - passing,
    };
  }

  function evaluate(subject, trials = {}, useZero = false) {
    const base = percentage(subject.base);
    const target = percentage(subject.target);
    const weights = validateWeights(subject.categories);
    const categories = subject.categories.map((category, index) =>
      summarize(category, weights.weights[index], base, target, trials, useZero));
    const scoreCategories = categories.filter(category => category.contribution !== null);
    const coverage = weights.valid ? scoreCategories.reduce((sum, category) => sum + category.coverage, 0) : 0;
    const weighted = weights.valid && scoreCategories.length
      ? scoreCategories.reduce((sum, category) => sum + category.contribution, 0) : null;
    const complete = base !== null && weights.valid
      && categories.every(category => category.weight === 0 || category.complete);
    const exams = categories.filter((category, index) => subject.categories[index].kind === "exam");
    const examRows = exams.flatMap(category => category.rows);
    const examGrades = examRows.filter(row => row.adjusted !== null);
    const examCategoriesWithScores = exams.filter(category => category.average !== null);
    const examAverage = examCategoriesWithScores.length
      ? examCategoriesWithScores.reduce((sum, category) => sum + category.average * category.completed, 0) / examGrades.length
      : null;
    const examPassing = target === null || base === null ? null : examGrades.filter(row => meets(row.adjusted, target)).length;
    return {
      base, target, weights, categories, coverage, weighted, complete,
      current: coverage > 0 ? (weighted / coverage) * 100 : null,
      course: complete ? weighted : null,
      exams: {
        average: examAverage, completed: examRows.filter(row => row.valid).length, total: examRows.length,
        passing: examPassing, below: examPassing === null ? null : examGrades.length - examPassing,
      },
    };
  }

  function questionPlan(total, options) {
    if (!options.uniform) return { enabled: false };
    const countInput = number(options.count);
    const valueInput = number(options.perQuestion);
    const errors = {};
    if (!emptyValue(options.count) && (!Number.isSafeInteger(countInput) || countInput <= 0)) {
      errors.count = "Enter a positive whole number.";
    }
    if (!emptyValue(options.perQuestion) && (valueInput === null || valueInput <= 0)) {
      errors.perQuestion = "Enter points greater than 0.";
    }
    if (total === null || total <= 0 || Object.keys(errors).length) return { enabled: true, errors };
    if (countInput === null && valueInput === null) {
      errors.count = "Enter a question count or points per question.";
      return { enabled: true, errors };
    }
    const estimated = valueInput === null ? countInput : total / valueInput;
    const count = countInput ?? Math.round(estimated);
    if (!Number.isSafeInteger(count) || count <= 0 || !nearlyEqual(estimated, count)) {
      errors.perQuestion = "Question count × points per question must match the final total.";
      return { enabled: true, errors };
    }
    const value = valueInput ?? total / count;
    if (value <= 0) {
      errors.perQuestion = "Use a larger final total or fewer questions.";
      return { enabled: true, errors };
    }
    return { enabled: true, count, value, errors };
  }

  function predict(subject, options, trials = {}, useZero = false) {
    const category = subject.categories.find(item => item.rows.some(row => row.id === options.rowId));
    const total = number(options.total);
    const question = questionPlan(total, options);
    const errors = { ...question.errors };
    if (!emptyValue(options.total) && (total === null || total <= 0)) errors.total = "Total final exam points must be greater than 0.";
    const expected = emptyValue(options.expected) ? null : number(options.expected);
    if (!emptyValue(options.expected) && (expected === null || expected < 0 || (total > 0 && expected > total))) {
      errors.expected = "Enter an expected final exam score between 0 and the total final exam points.";
    }
    const pending = (reason, extra = {}) => ({ state: "pending", reason, errors, ...extra });
    if (!category || category.mode === "contribution") return pending("Choose a final assessment in Grading settings or from the list.");
    if (errors.total) return pending(errors.total);
    // A unit interval represents the raw ratio when the row's weight is independent of its total.
    const unit = total ?? 1;

    const at = earned => evaluate(subject, { ...trials, [options.rowId]: { earned, total: unit } }, useZero);
    const low = at(0);
    const high = at(unit);
    if (low.base === null || low.target === null || !low.weights.valid) {
      return pending("Enter valid grading settings and make sure category weights total 100%.");
    }
    if (!low.complete) {
      const missing = low.categories.filter(item => item.weight > 0 && !item.complete);
      return pending("Complete the remaining assessment assumptions to calculate your target.", {
        missing: missing.map(item => item.id), missingRows: missing.flatMap(item => item.rows.filter(row => !row.valid)),
      });
    }

    if (total === null && category.mode === "points" && category.rows.length > 1) {
      return pending("Enter the final exam total in Plan Ahead. Its points determine its share of this category.");
    }
    const projectedExpected = total !== null && expected !== null && !errors.expected ? at(expected).course : null;
    const info = { low: low.course, high: high.course, total, target: low.target, errors, projectedExpected };
    if (meets(low.course, low.target)) {
      return { ...info, state: "secured", adjusted: low.base, raw: 0, minimum: total === null ? null : 0,
        projected: low.course, correct: question.count ? 0 : null, mistakes: question.count ?? null };
    }

    const gain = high.course - low.course;
    const ratio = gain > 0 ? (low.target - low.course) / gain : null;
    const adjusted = ratio === null ? null : low.base + (100 - low.base) * ratio;
    const raw = ratio === null ? null : ratio * 100;
    const minimum = ratio === null || total === null ? null : ratio * total;
    if (!meets(high.course, low.target)) {
      return { ...info, state: "impossible", adjusted: Number.isFinite(adjusted) ? adjusted : null,
        raw: Number.isFinite(raw) ? raw : null, minimum: Number.isFinite(minimum) ? minimum : null,
        projected: high.course, correct: null, mistakes: null };
    }

    if (total === null) return { ...info, state: "reachable", raw: Math.min(raw, 100),
      adjusted: Math.min(adjusted, 100), minimum: null, minimumAttainable: null, correct: null, mistakes: null };

    let correct = null;
    if (question.count) {
      const required = Math.min(ratio, 1) * question.count;
      const nearest = Math.round(required);
      correct = nearlyEqual(required, nearest) ? nearest : Math.ceil(required);
    }
    const feasibleMinimum = Math.min(minimum, total);
    const minimumAttainable = correct === null ? feasibleMinimum : total * (correct / question.count);
    return {
      ...info, state: "reachable", adjusted: Math.min(adjusted, 100), raw: Math.min(raw, 100),
      minimum: feasibleMinimum, minimumAttainable, projected: at(minimumAttainable).course,
      correct, mistakes: correct === null ? null : question.count - correct,
    };
  }

  window.GradeTrackCalculator = { assess, evaluate, predict };
})();
