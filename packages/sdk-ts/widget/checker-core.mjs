export const outcomeLabels = Object.freeze({
  eligible: "Your answers meet the conditions checked here",

  ineligible:
    "Your answers fall outside the conditions checked here",

  needs_info: "More information would help",

  not_in_force:
    "This rule version does not cover today's date",
});

export const resultLabels = Object.freeze([
  "Condition not met",
  "Condition met",
  "Unknown",
]);

export function localDate(date = new Date()) {
  return [
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
  ]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

function isRecord(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

export function validateConfig(config) {
  if (!isRecord(config)) {
    throw new Error("Invalid widget configuration.");
  }

  const { rulepack_spec, questions_spec } = config;

  if (!isRecord(rulepack_spec)) {
    throw new Error("Missing rulepack specification.");
  }

  if (
    typeof rulepack_spec.id !== "string" ||
    !rulepack_spec.id.trim()
  ) {
    throw new Error("Invalid rulepack ID.");
  }

  if (!Array.isArray(rulepack_spec.inputs)) {
    throw new Error("Invalid rulepack inputs.");
  }

  if (!isRecord(questions_spec)) {
    throw new Error("Missing questions specification.");
  }

  const seen = new Set();

  for (const input of rulepack_spec.inputs) {
    if (
      !isRecord(input) ||
      typeof input.id !== "string" ||
      !input.id.trim()
    ) {
      throw new Error("Invalid input identifier.");
    }

    if (seen.has(input.id)) {
      throw new Error("Duplicate input identifier.");
    }

    seen.add(input.id);

    if (!["bool", "int", "date", "money"].includes(input.type)) {
      throw new Error(
        `Unsupported input type: ${input.type}`,
      );
    }

    if (!Object.hasOwn(questions_spec, input.id)) {
      throw new Error("Missing question definition.");
    }

    const question = questions_spec[input.id];

    if (
      !isRecord(question) ||
      typeof question.label !== "string" ||
      !question.label.trim()
    ) {
      throw new Error("Invalid question label.");
    }

    if (
      question.hint !== undefined &&
      typeof question.hint !== "string"
    ) {
      throw new Error("Invalid question hint.");
    }

    for (const bound of ["min", "max"]) {
      if (
        question[bound] !== undefined &&
        !Number.isSafeInteger(question[bound])
      ) {
        throw new Error("Invalid numeric question bound.");
      }
    }

    if (
      question.min !== undefined &&
      question.max !== undefined &&
      question.min > question.max
    ) {
      throw new Error("Invalid question range.");
    }
  }

  return config;
}

export function getReviewDeadline(rulepack) {
  const reviewDue =
    rulepack.provenance?.review_by ??
    rulepack.review_by ??
    rulepack.review_due ??
    "2099-12-31";

  if (
    typeof reviewDue !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(reviewDue)
  ) {
    throw new Error("Invalid review deadline.");
  }

  const parsed = new Date(`${reviewDue}T00:00:00Z`);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== reviewDue
  ) {
    throw new Error("Invalid review deadline.");
  }

  return reviewDue;
}

export function isExpired(rulepack, today = localDate()) {
  return today > getReviewDeadline(rulepack);
}
export function isValidDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}
export function collectAnswers(config, formData) {
  const answers = Object.create(null);

  for (const input of config.rulepack_spec.inputs) {
    const value = formData.get(input.id);

    if (typeof value !== "string" || value === "") {
      continue;
    }

    // Boolean inputs
    if (input.type === "bool") {
      if (value === "yes") {
        answers[input.id] = true;
      } else if (value === "no") {
        answers[input.id] = false;
      }

      continue;
    }

    // Date inputs
    if (input.type === "date") {
      if (!isValidDate(value)) {
        throw new Error("Please enter a valid date.");
      }

      answers[input.id] = value;
      continue;
    }

    // Integer and monetary inputs
    if (input.type === "int" || input.type === "money") {
      const number = Number(value);
      const question = config.questions_spec[input.id];

      if (!Number.isSafeInteger(number)) {
        throw new Error(
          "Please enter a valid whole number.",
        );
      }

      if (
        question.min !== undefined &&
        number < question.min
      ) {
        throw new Error(
          "Answer is below the permitted range.",
        );
      }

      if (
        question.max !== undefined &&
        number > question.max
      ) {
        throw new Error(
          "Answer is above the permitted range.",
        );
      }

      answers[input.id] = number;
      continue;
    }

    throw new Error(
      `Unsupported input type: ${input.type}`,
    );
  }

  return answers;
}

export function evaluateLocal(
  config,
  answers,
  evaluator,
  today = localDate(),
) {
  validateConfig(config);

  if (typeof evaluator !== "function") {
    throw new Error("Eligibility engine is unavailable.");
  }

  if (isExpired(config.rulepack_spec, today)) {
    throw new Error("This rulepack is due for review.");
  }

  const rawResult = evaluator(
    JSON.stringify(config.rulepack_spec),
    JSON.stringify(answers),
    today,
  );

  const decision = JSON.parse(rawResult);

  if (
    !isRecord(decision) ||
    !Object.hasOwn(outcomeLabels, decision.outcome)
  ) {
    throw new Error("Invalid eligibility decision.");
  }

  if (
    !Array.isArray(decision.criteria) ||
    !decision.criteria.every(
      (criterion) =>
        isRecord(criterion) &&
        typeof criterion.id === "string" &&
        [0, 1, 2].includes(criterion.result),
    )
  ) {
    throw new Error("Invalid eligibility criteria.");
  }

  if (
    decision.missing_inputs != null &&
    (
      !Array.isArray(decision.missing_inputs) ||
      !decision.missing_inputs.every(
        (id) => typeof id === "string",
      )
    )
  ) {
    throw new Error("Invalid missing inputs.");
  }

  return decision;
}