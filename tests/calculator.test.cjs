const assert = require("node:assert/strict");
const { before, test } = require("node:test");

let grading;
let calc;
let model;

before(() => {
  global.window = {};
  require("../dist/grading.js");
  require("../dist/calculator.js");
  require("../dist/subjects.js");
  grading = window.GradeTrackGrading;
  calc = window.GradeTrackCalculator;
  model = window.GradeTrackSubjects;
});

function close(actual, expected, precision = 1e-10) {
  assert.equal(typeof actual, "number");
  assert.ok(Math.abs(actual - expected) < precision, `Expected ${expected}, got ${actual}`);
}

function setupSample() {
  const subject = model.subject("Calculus 1", true);
  subject.combined.enabled = true;
  const categories = model.activeCategories(subject);
  const exam = categories[0].rows[6];
  const final = categories[1].rows[0];
  const participation = categories[2].rows[0];
  const config = { ...subject, categories };
  const trials = {
    [exam.id]: { earned: "30", total: "30" },
    [final.id]: { earned: "17", total: "20" },
    [participation.id]: { earned: "20" },
  };
  return { subject, config, exam, final, participation, trials };
}

test("Calculus 1 regression keeps Exam 7 unrecorded and preserves all six adjusted grades", () => {
  const { config } = setupSample();
  const recorded = calc.evaluate(config);
  assert.equal(recorded.exams.completed, 6);
  assert.equal(recorded.exams.total, 7);
  assert.equal(recorded.exams.passing, 1);
  assert.equal(recorded.exams.below, 5);
  assert.equal(recorded.complete, false);
  assert.equal(recorded.course, null);
  assert.deepEqual(recorded.categories[0].rows.map(row => row.adjusted?.toFixed(2) ?? null),
    ["71.67", "77.33", "66.00", "64.30", "52.40", "72.80", null]);
  close(recorded.categories[0].rows[0].raw, 66.66666666666667);
  close(recorded.exams.average, 404.5 / 6);
  assert.equal(recorded.exams.average.toFixed(2), "67.42");
});

test("perfect Exam 7, 17/20 final, and 20 direct points project 75.7625% without changing recorded input", () => {
  const { config, exam, final, participation, trials } = setupSample();
  const projected = calc.evaluate(config, trials);
  close(projected.exams.average, 72.07142857142857);
  close(projected.categories[0].contribution, 25.225);
  close(projected.categories[1].average, 87.25);
  close(projected.categories[1].contribution, 30.5375);
  close(projected.categories[2].contribution, 20);
  assert.equal(projected.weights.total, 100);
  close(projected.course, 75.7625);
  assert.equal(projected.course.toFixed(2), "75.76");
  assert.equal(grading.meets(projected.course, projected.target), true);
  assert.equal(exam.earned, "");
  assert.equal(final.earned, "");
  assert.equal(participation.earned, "");
  assert.equal(calc.evaluate(config).course, null);
});

test("final predictor distinguishes missing assumptions, a reachable target, an impossible target, and a secured target", () => {
  const { config, final, trials } = setupSample();
  const options = { rowId: final.id, total: "20", uniform: true, count: "20", expected: "17" };
  assert.equal(calc.predict(config, options).state, "pending");
  const predicted = calc.predict(config, options, trials);
  assert.equal(predicted.state, "reachable");
  close(predicted.adjusted, (75 - 25.225 - 20) / 0.35);
  close(predicted.minimum, (((75 - 25.225 - 20) / 0.35) - 15) / 85 * 20);
  assert.equal(predicted.correct, 17);
  assert.equal(predicted.mistakes, 3);
  assert.equal(predicted.minimumAttainable, 17);
  close(predicted.projectedExpected, 75.7625);
  assert.ok(predicted.projected > 75);
  const impossible = calc.predict({ ...config, target: "100" }, options, trials);
  assert.equal(impossible.state, "impossible");
  assert.ok(impossible.raw > 100);
  assert.ok(impossible.minimum > 20);
  const secured = calc.predict({ ...config, target: "50" }, options, trials);
  assert.equal(secured.state, "secured");
  assert.equal(secured.correct, 0);
  assert.equal(secured.mistakes, 20);
});

test("predictor handles zero-gain finals, exact boundaries, and invalid question plans", () => {
  const subject = model.subject("Physics");
  const finalCategory = subject.categories.find(category => category.kind === "final");
  finalCategory.weight = "100";
  subject.categories = [finalCategory];
  const final = finalCategory.rows[0];
  const options = { rowId: final.id, total: "30", uniform: true, count: "15", perQuestion: "2" };
  const perfect = calc.predict({ ...subject, base: "0", target: "100" }, options);
  assert.equal(perfect.correct, 15);
  close(perfect.raw, 100);
  const secured = calc.predict({ ...subject, base: "100", target: "100" }, options);
  assert.equal(secured.state, "secured");
  const perQuestionOnly = calc.predict({ ...subject, base: "0", target: "80" }, { ...options, count: "" });
  assert.equal(perQuestionOnly.correct, 12);
  const mismatch = calc.predict(subject, { ...options, perQuestion: "3", expected: "31" });
  assert.ok(mismatch.errors.perQuestion);
  assert.ok(mismatch.errors.expected);
  assert.equal(mismatch.correct, null);
});

test("weights and custom aggregation use valid planned totals and accept different assessment sizes", () => {
  const subject = model.subject("Physics");
  const a = model.row("Exam A", "10", "10");
  const b = model.row("Exam B", "0", "30");
  subject.categories = [{ ...subject.categories[0], weight: "100", rows: [a, b] }];
  close(calc.evaluate(subject).course, 57.5);
  subject.categories[0].mode = "points";
  close(calc.evaluate(subject).course, 36.25);
  b.earned = "";
  close(calc.evaluate(subject).weighted, 25);
  b.total = "";
  assert.equal(calc.evaluate(subject).weighted, null);
  assert.equal(calc.evaluate(subject).exams.average, 100);
  subject.categories[0].weight = "85";
  assert.equal(calc.evaluate(subject).weights.valid, false);
  assert.equal(calc.evaluate(subject).course, null);
});

test("base 0, fractional grades, incomplete fields, and invalid scores stay distinguishable", () => {
  assert.equal(calc.assess({ earned: "0.5", total: "2" }, 0).adjusted, 25);
  assert.equal(calc.assess({ earned: "0.5", total: "2" }, 30).adjusted, 47.5);
  assert.equal(calc.assess({ earned: "20", total: "30" }, 15).adjusted.toFixed(2), "71.67");
  assert.equal(calc.assess({ earned: "5", total: "5" }, 15).adjusted, 100);
  for (const [earned, total, error] of [["-1", "10", "earned"], ["11", "10", "earned"],
    ["1", "0", "total"], ["1", "-10", "total"], ["1", "", "total"], ["Infinity", "3", "earned"]]) {
    const result = calc.assess({ earned, total }, 15);
    assert.equal(result.valid, false);
    assert.equal(result.adjusted, null);
    assert.ok(result.errors[error]);
  }
  assert.equal(calc.assess({ earned: "", total: "20" }, 15).adjusted, null);
  assert.equal(calc.assess({ earned: "31" }, 15, 30).valid, false);
});

test("zero assumptions are opt-in, and incomplete totals remain unrecorded", () => {
  const { config, participation, trials } = setupSample();
  delete trials[participation.id];
  assert.equal(calc.evaluate(config, trials).course, null);
  close(calc.evaluate(config, trials, true).course, 55.7625);
  assert.equal(calc.evaluate(config, {}, true).course, null);
});

test("provisional grade bands use configurable minimums without display rounding", () => {
  const bands = grading.umScale();
  assert.equal(grading.equivalency(74.999, bands).letter, "F");
  assert.equal(grading.equivalency(75, bands).letter, "C-");
  assert.equal(grading.equivalency(95.999, bands).letter, "B+");
  assert.equal(grading.equivalency(96, bands).letter, "A");
  assert.equal(grading.meets(74.999, 75), false);
  bands[4].minimum = "74.25";
  assert.equal(grading.equivalency(74.25, bands).letter, "C-");
  bands[0].minimum = bands[1].minimum;
  assert.equal(grading.validateScale(bands), false);
});

test("the optional 1.00–5.00 scale uses the supplied grade bands before rounding", () => {
  const bands = grading.presetScale("fivePoint");
  const expected = [
    [96, "A+", "1.00", "Excellent"],
    [94, "A", "1.25", "Superior"],
    [91, "A-", "1.50", "Very Good"],
    [89, "B+", "1.75", "Good"],
    [86, "B", "2.00", "Very Satisfactory"],
    [83, "B-", "2.25", "High Average"],
    [80, "C+", "2.50", "Average"],
    [77, "C", "2.75", "Fair"],
    [75, "C-", "3.00", "Pass"],
    [70, "D", "4.00", "Conditional"],
    [0, "F", "5.00", "Failing"],
  ];
  assert.equal(grading.validateScale(bands), true);
  assert.equal(bands.length, expected.length);
  expected.forEach(([minimum, letter, points, description], index) => {
    const band = grading.equivalency(minimum, bands);
    assert.deepEqual(band, { minimum: String(minimum), letter, points, description });
    if (minimum > 0) {
      assert.equal(grading.equivalency(minimum - 0.001, bands).points, expected[index + 1][2]);
    }
  });
  assert.equal(grading.equivalency(100, bands).points, "1.00");
});

test("subjects get independent configuration, trial scores, and grade bands", () => {
  const left = model.subject("Left");
  const right = model.subject("Right");
  left.categories[0].rows[0].earned = "6";
  left.trials[left.categories[0].rows[0].id] = { earned: "10" };
  assert.equal(left.scalePreset, "um");
  assert.deepEqual(model.activeScale(left), grading.umScale());
  model.activeScale(left)[0].minimum = "98";
  left.scalePreset = "fivePoint";
  assert.equal(model.activeScale(left)[0].minimum, "96");
  model.activeScale(left)[0].description = "Custom description";
  left.scalePreset = "um";
  assert.equal(model.activeScale(left)[0].minimum, "98");
  assert.notEqual(left.categories[0].rows[0].id, right.categories[0].rows[0].id);
  assert.equal(right.categories[0].rows[0].earned, "");
  assert.deepEqual(right.trials, {});
  assert.equal(right.scalePreset, "um");
  assert.equal(model.activeScale(right)[0].minimum, "96");
  right.scalePreset = "fivePoint";
  assert.equal(model.activeScale(right)[0].description, "Excellent");
});

test("new subjects start with two separately weighted coursework categories", () => {
  const subject = model.subject("Physics");
  const categories = model.activeCategories(subject);
  assert.deepEqual(categories.map(({ name, weight }) => [name, weight]), [
    ["Exams", "35"],
    ["Final Exam", "35"],
    ["Quizzes, Assignments, Plates", "10"],
    ["Boardwork, Seatwork, Oral Recitation", "20"],
  ]);
  assert.equal(calc.evaluate(subject).weights.valid, true);
  const scores = [["18", "25"], ["18", "25"], ["8", "10"], ["9", "10"]];
  categories.forEach(({ rows }, index) => {
    assert.equal(rows.length, 1);
    assert.equal(rows[0].earned, "");
    assert.equal(rows[0].total, "");
    const [earned, total] = scores[index];
    Object.assign(rows[0], { earned, total });
  });
  close(calc.evaluate(subject).course, 79.94);
});

test("a raw target without a total agrees with a known total for independent row weights", () => {
  const { config, final, trials } = setupSample();
  const options = { rowId: final.id, total: "" };
  for (const mode of ["equal", "points"]) {
    config.categories[1].mode = mode;
    const percentOnly = calc.predict(config, options, trials);
    const known = calc.predict(config, { ...options, total: "37.5" }, trials);
    assert.equal(percentOnly.state, "reachable");
    assert.equal(percentOnly.total, null);
    assert.equal(percentOnly.minimum, null);
    close(percentOnly.raw, known.minimum / known.total * 100);
    assert.equal(calc.predict(config, { ...options, total: "0" }, trials).state, "pending");
  }
  config.categories[1].rows.push(model.row("Second final", "8", "10"));
  assert.match(calc.predict(config, options, trials).reason, /points determine its share/);
  assert.equal(calc.predict(config, { ...options, total: "20" }, trials).state, "reachable");
});

test("presentation order preserves the sample result, prediction, IDs, and combined participation", () => {
  const { config, final, trials } = setupSample();
  const reordered = { ...config, categories: [config.categories[0], config.categories[2], config.categories[1]] };
  close(calc.evaluate(reordered, trials).course, 75.7625);
  const options = { rowId: final.id, total: 20 };
  close(calc.predict(reordered, options, trials).minimum, calc.predict(config, options, trials).minimum);
  assert.deepEqual(calc.evaluate(config, trials).categories.map(c => c.id), config.categories.map(c => c.id));
});

test("percentage-only targets distinguish secured, impossible and missing coursework", () => {
  const { config, final, trials } = setupSample();
  const options = { rowId: final.id, total: "" };
  assert.equal(calc.predict({ ...config, target: "50" }, options, trials).state, "secured");
  assert.equal(calc.predict({ ...config, target: "100" }, options, trials).state, "impossible");
  assert.ok(calc.predict(config, options).missingRows.length > 0);
});
