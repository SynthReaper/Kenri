import type { LiveProgram } from "./cloud-programs";
import type { WasmDecision } from "./wasm-engine";

export type ScreenFn = (
  rulepacks: unknown[],
  jurisdiction: string,
  answers: Record<string, unknown>,
  asOf: string,
) => WasmDecision[] | null;

export type EvaluateFn = (
  rulepack: unknown,
  answers: Record<string, unknown>,
  asOf: string,
) => WasmDecision | null;

export type IncomeBand = "" | "under_16k" | "16_25k" | "25_45k" | "45_90k" | "over_90k";
export type TriAnswer = "" | "yes" | "no";
export type LifeEventId =
  | ""
  | "turning_75"
  | "older_adult"
  | "student"
  | "low_income"
  | "new_parent";

export interface LifeEventProfile {
  region: string;
  age: string;
  incomeBand: IncomeBand;
  student: TriAnswer;
  senior: TriAnswer;
  lifeEvent: LifeEventId;
}

export interface ScreenableQuestion {
  label: string;
  hint?: string;
}

export interface ScreenableProgram {
  id: string;
  slug?: string | null;
  title: string;
  region: string;
  category: string;
  authority: string;
  questions: Record<string, ScreenableQuestion | undefined>;
  rulepack: Record<string, unknown>;
}

export interface MissingInput {
  id: string;
  label: string;
}

export interface ScreenedScheme {
  program: ScreenableProgram;
  decision: WasmDecision;
  missing: MissingInput[];
}

export interface ScreenGroups {
  eligible: ScreenedScheme[];
  needs_info: ScreenedScheme[];
  ineligible: ScreenedScheme[];
  not_in_force: ScreenedScheme[];
}

export const EMPTY_PROFILE: LifeEventProfile = {
  region: "",
  age: "",
  incomeBand: "",
  student: "",
  senior: "",
  lifeEvent: "",
};

export const INCOME_BAND_VALUES: Record<Exclude<IncomeBand, "">, number> = {
  under_16k: 12000,
  "16_25k": 20000,
  "25_45k": 35000,
  "45_90k": 60000,
  over_90k: 100000,
};

const JURISDICTION_TO_REGION: Record<string, string> = {
  UK: "United Kingdom",
  GB: "United Kingdom",
  GBR: "United Kingdom",
  CA: "Canada",
  CAN: "Canada",
  US: "United States",
  USA: "United States",
  IN: "India",
  IND: "India",
  EU: "European Union",
  ZA: "South Africa",
  ZAF: "South Africa",
  SG: "Singapore",
  SGP: "Singapore",
  AU: "Australia",
  AUS: "Australia",
  BR: "Brazil",
  BRA: "Brazil",
};

const AGE_INPUT_IDS = ["age", "applicant_age"] as const;
const INCOME_INPUT_IDS = [
  "annual_family_income",
  "annual_income",
  "income",
  "family_income",
] as const;
const STUDENT_INPUT_IDS = [
  "enrolled",
  "student",
  "is_student",
  "currently_enrolled",
] as const;

const OUTCOMES = new Set(["eligible", "ineligible", "needs_info", "not_in_force"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function humanizeIdentifier(value: string): string {
  const text = value.replace(/[_-]+/g, " ").trim();
  if (!text) return value;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function titleFromSlug(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function localScreeningDate(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

export function jurisdictionToRegion(jurisdiction: string): string {
  const code = jurisdiction.trim().toUpperCase();
  return JURISDICTION_TO_REGION[code] ?? jurisdiction.trim();
}

export function schemeIdOf(program: ScreenableProgram): string {
  return typeof program.rulepack.id === "string" && program.rulepack.id
    ? program.rulepack.id
    : program.id;
}

export function applyLifeEventPreset(
  profile: LifeEventProfile,
  lifeEvent: LifeEventId,
): LifeEventProfile {
  const next = { ...profile, lifeEvent };
  if (lifeEvent === "turning_75") {
    return { ...next, age: "75", senior: "yes" };
  }
  if (lifeEvent === "older_adult") {
    return { ...next, senior: "yes", age: next.age.trim() || "65" };
  }
  if (lifeEvent === "student") {
    return { ...next, student: "yes" };
  }
  if (lifeEvent === "low_income") {
    return { ...next, incomeBand: "under_16k" };
  }
  return next;
}

export function parseProfileAge(profile: LifeEventProfile): number | undefined {
  const raw = profile.age.trim();
  if (raw) {
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 130) {
      throw new Error("Please enter a whole age between 0 and 130.");
    }
    return parsed;
  }
  if (profile.senior === "yes") return 65;
  return undefined;
}

/**
 * Maps the shared in-tab profile onto common rulepack input IDs.
 * Scheme-specific questions stay unanswered so the engine can return needs_info.
 */
export function profileToSharedAnswers(
  profile: LifeEventProfile,
): Record<string, boolean | number> {
  const answers: Record<string, boolean | number> = {};
  const age = parseProfileAge(profile);
  if (age !== undefined) {
    for (const id of AGE_INPUT_IDS) answers[id] = age;
  }
  if (profile.incomeBand) {
    const amount = INCOME_BAND_VALUES[profile.incomeBand];
    for (const id of INCOME_INPUT_IDS) answers[id] = amount;
  }
  if (profile.student === "yes" || profile.student === "no") {
    const enrolled = profile.student === "yes";
    for (const id of STUDENT_INPUT_IDS) answers[id] = enrolled;
  }
  return answers;
}

export function declaredRulepackInputs(
  rulepack: Record<string, unknown>,
): Array<{ id: string; type: string }> {
  if (!Array.isArray(rulepack.inputs)) return [];
  const inputs: Array<{ id: string; type: string }> = [];
  for (const item of rulepack.inputs) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id) continue;
    inputs.push({
      id: item.id,
      type: typeof item.type === "string" ? item.type : "",
    });
  }
  return inputs;
}

export function mapProfileToRulepackInputs(
  profile: LifeEventProfile,
  rulepack: Record<string, unknown>,
): Record<string, boolean | number> {
  const shared = profileToSharedAnswers(profile);
  const mapped: Record<string, boolean | number> = {};
  for (const input of declaredRulepackInputs(rulepack)) {
    if (!Object.hasOwn(shared, input.id)) continue;
    const value = shared[input.id];
    if (input.type === "bool" && typeof value === "boolean") mapped[input.id] = value;
    else if ((input.type === "int" || input.type === "money") && typeof value === "number") {
      mapped[input.id] = value;
    } else if (!input.type) {
      mapped[input.id] = value;
    }
  }
  return mapped;
}

export function programMatchesSelectedRegion(
  program: ScreenableProgram,
  selectedRegion: string,
): boolean {
  const selected = selectedRegion.trim();
  if (!selected) return true;
  if (regionsMatch(program.region, selected)) return true;

  const jurisdiction =
    typeof program.rulepack.jurisdiction === "string"
      ? program.rulepack.jurisdiction
      : "";
  if (!jurisdiction) return false;
  return regionsMatch(jurisdictionToRegion(jurisdiction), selected) ||
    regionsMatch(jurisdiction, selected);
}

function regionsMatch(left: string, right: string): boolean {
  const a = left.trim().toLowerCase();
  const b = right.trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  const leftRegion = jurisdictionToRegion(left).toLowerCase();
  const rightRegion = jurisdictionToRegion(right).toLowerCase();
  return leftRegion === rightRegion;
}

function liveProgramHasCheck(program: LiveProgram): boolean {
  const rulepack = program.rulepack_spec;
  const questions = program.questions_spec;
  return Boolean(
    rulepack &&
      typeof rulepack.id === "string" &&
      rulepack.id &&
      questions &&
      typeof questions === "object" &&
      !Array.isArray(questions) &&
      Object.keys(questions).length > 0,
  );
}

export function toScreenableFromLive(program: LiveProgram): ScreenableProgram | null {
  if (!liveProgramHasCheck(program) || !program.rulepack_spec) return null;
  return {
    id: program.id,
    slug: program.slug,
    title: program.title,
    region: program.region,
    category: program.category,
    authority: program.authority,
    questions: program.questions_spec ?? {},
    rulepack: program.rulepack_spec,
  };
}

export function toScreenableFromBuiltin(
  slug: string,
  entry: unknown,
): ScreenableProgram | null {
  if (!isRecord(entry) || !isRecord(entry.rulepack)) return null;
  const rulepack = entry.rulepack;
  if (typeof rulepack.id !== "string" || !rulepack.id) return null;
  const jurisdiction =
    typeof rulepack.jurisdiction === "string" ? rulepack.jurisdiction : "";
  const questions: Record<string, ScreenableQuestion> = {};
  for (const input of declaredRulepackInputs(rulepack)) {
    questions[input.id] = { label: humanizeIdentifier(input.id) };
  }
  return {
    id: slug,
    slug,
    title: titleFromSlug(slug),
    region: jurisdictionToRegion(jurisdiction) || jurisdiction,
    category: "",
    authority: typeof rulepack.authority === "string" ? rulepack.authority : "",
    questions,
    rulepack,
  };
}

export function mergeScreenablePrograms(
  live: readonly ScreenableProgram[],
  builtin: readonly ScreenableProgram[],
): ScreenableProgram[] {
  const merged: ScreenableProgram[] = [];
  const seen = new Set<string>();
  for (const program of [...live, ...builtin]) {
    const key = schemeIdOf(program);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(program);
  }
  return merged;
}

export function missingInputsFor(
  program: ScreenableProgram,
  decision: WasmDecision,
): MissingInput[] {
  return (decision.missing_inputs ?? []).map((id) => ({
    id,
    label: program.questions[id]?.label?.trim() || humanizeIdentifier(id),
  }));
}

export function groupScreenedSchemes(items: readonly ScreenedScheme[]): ScreenGroups {
  const groups: ScreenGroups = {
    eligible: [],
    needs_info: [],
    ineligible: [],
    not_in_force: [],
  };
  for (const item of items) {
    if (item.decision.outcome === "eligible") groups.eligible.push(item);
    else if (item.decision.outcome === "needs_info") groups.needs_info.push(item);
    else if (item.decision.outcome === "ineligible") groups.ineligible.push(item);
    else groups.not_in_force.push(item);
  }
  return groups;
}

function isWasmDecision(value: unknown): value is WasmDecision {
  return (
    isRecord(value) &&
    typeof value.scheme_id === "string" &&
    typeof value.outcome === "string" &&
    OUTCOMES.has(value.outcome)
  );
}

export function screenProgramsLocally(
  programs: readonly ScreenableProgram[],
  profile: LifeEventProfile,
  asOf: string,
  screen: ScreenFn,
  evaluate?: EvaluateFn,
): ScreenGroups {
  const matching = programs.filter((program) =>
    programMatchesSelectedRegion(program, profile.region),
  );
  if (matching.length === 0) {
    return groupScreenedSchemes([]);
  }

  const shared = profileToSharedAnswers(profile);
  const screened = screen(
    matching.map((program) => program.rulepack),
    "",
    shared,
    asOf,
  );

  const decisions = new Map<string, WasmDecision>();
  if (screened) {
    for (const decision of screened) {
      if (isWasmDecision(decision)) decisions.set(decision.scheme_id, decision);
    }
  } else if (evaluate) {
    for (const program of matching) {
      const decision = evaluate(
        program.rulepack,
        mapProfileToRulepackInputs(profile, program.rulepack),
        asOf,
      );
      if (decision && isWasmDecision(decision)) {
        decisions.set(decision.scheme_id, decision);
      }
    }
  }

  if (decisions.size === 0) {
    throw new Error("The local screening engine could not return results.");
  }

  const items: ScreenedScheme[] = [];
  for (const program of matching) {
    const decision = decisions.get(schemeIdOf(program));
    if (!decision) continue;
    items.push({
      program,
      decision,
      missing: missingInputsFor(program, decision),
    });
  }
  return groupScreenedSchemes(items);
}

export function regionsFromPrograms(programs: readonly ScreenableProgram[]): string[] {
  return [...new Set(programs.map((program) => program.region).filter(Boolean))].sort(
    (left, right) => left.localeCompare(right),
  );
}
