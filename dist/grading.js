(() => {
  "use strict";

  const UM_SCALE = [
    { minimum: "96", letter: "A", points: "4.0" },
    { minimum: "90", letter: "B+", points: "3.5" },
    { minimum: "85", letter: "B-", points: "3.0" },
    { minimum: "80", letter: "C+", points: "2.5" },
    { minimum: "75", letter: "C-", points: "2.0" },
    { minimum: "0", letter: "F", points: "1.0" },
  ];

  function number(value) {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function nearlyEqual(left, right) {
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
    return Math.abs(left - right) <= 8 * Number.EPSILON * Math.max(1, Math.abs(left), Math.abs(right));
  }

  function meets(value, threshold) {
    return value >= threshold || nearlyEqual(value, threshold);
  }

  function percentage(value) {
    const parsed = number(value);
    return parsed !== null && parsed >= 0 && parsed <= 100 ? parsed : null;
  }

  function validateWeights(categories) {
    const weights = categories.map(category => percentage(category.weight));
    const total = weights.reduce((sum, weight) => sum + (weight ?? 0), 0);
    return {
      weights,
      total,
      valid: weights.every(weight => weight !== null) && nearlyEqual(total, 100),
    };
  }

  function validateScale(scale) {
    if (!Array.isArray(scale) || scale.length === 0) return false;
    const minimums = scale.map(band => percentage(band.minimum));
    return minimums.includes(0)
      && new Set(minimums).size === scale.length
      && scale.every((band, index) => minimums[index] !== null && band.letter.trim() && number(band.points) >= 0 && number(band.points) !== null);
  }

  function equivalency(grade, scale) {
    if (grade === null || !validateScale(scale)) return null;
    const sorted = [...scale].sort((left, right) => Number(right.minimum) - Number(left.minimum));
    return sorted.find(band => meets(grade, Number(band.minimum))) ?? null;
  }

  window.GradeTrackGrading = {
    number, percentage, nearlyEqual, meets, validateWeights, validateScale, equivalency,
    umScale: () => UM_SCALE.map(band => ({ ...band })),
  };
})();
