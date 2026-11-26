(() => {
  "use strict";

  let lastId = 0;
  const id = () => String(++lastId);
  const row = (name, earned = "", total = "") => ({ id: id(), name, earned, total });
  const category = (name, weight, kind = "other", rows = []) => ({
    id: id(), name, weight, kind, mode: "equal", rows,
  });

  function subject(name, sample = false) {
    const exams = sample
      ? category("Exams 1–7", "35", "exam", [
          row("Exam 1", "20", "30"), row("Exam 2", "22", "30"), row("Exam 3", "18", "30"),
          row("Exam 4", "29", "50"), row("Exam 5", "11", "25"), row("Exam 6", "17", "25"),
          row("Exam 7"),
        ])
      : category("Exams", "35", "exam", [row("Exam 1")]);

    const categories = [
      exams,
      category("Final Exam", "35", "final", [row("Final Exam")]),
      category("Quizzes, Assignments, Plates", "10", "other", [row("Coursework 1")]),
      category("Boardwork, Seatwork, Oral Recitation", "20", "other", [row("Participation 1")]),
    ];

    const combined = sample ? {
      enabled: false,
      replaces: categories.slice(2).map(item => item.id),
      group: {
        ...category("Combined participation", "30", "other", [row("Participation contribution")]),
        mode: "contribution",
      },
    } : null;

    const { scalePresets, presetScale } = window.GradeTrackGrading;
    return {
      id: id(), name, sample, base: "15", target: "75", categories, combined,
      scaleEnabled: true, scalePreset: "um",
      scales: Object.fromEntries(scalePresets.map(({ id }) => [id, presetScale(id)])),
      revealEstimates: {},
      revealedGradeKey: null,
      revealedScenarioKey: null,
      trials: {}, useZero: false, prediction: { rowId: "", total: null, expected: "", uniform: false, count: "", perQuestion: "" },
    };
  }

  function activeCategories(current) {
    if (!current.combined?.enabled) return current.categories;
    return [...current.categories.filter(item => !current.combined.replaces.includes(item.id)), current.combined.group];
  }

  function allRows(current) {
    return [...current.categories, ...(current.combined ? [current.combined.group] : [])].flatMap(item => item.rows);
  }

  const activeScale = current => current.scales[current.scalePreset];

  window.GradeTrackSubjects = { row, category, subject, activeCategories, allRows, activeScale };
})();
