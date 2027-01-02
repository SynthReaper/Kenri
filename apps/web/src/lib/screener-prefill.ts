import { SENIOR_INPUT_IDS, type LifeEventProfile } from "./life-event-screener.ts";

export const PREFILL_STORAGE_KEY = "kenri:screener_prefill";

export interface ScreenerPrefill {
  age?: number;
  incomeAmount?: number;
  incomeCurrency?: string;
  student?: boolean;
  senior?: boolean;
}

export interface PrefillableInput {
  id: string;
  type: string;
  currency?: string;
}

function getTabStorage(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function buildPrefillFromProfile(profile: LifeEventProfile): ScreenerPrefill {
  const prefill: ScreenerPrefill = {};
  const ageText = profile.age.trim();
  if (ageText) {
    const parsedAge = Number(ageText);
    if (Number.isInteger(parsedAge) && parsedAge >= 0 && parsedAge <= 130) {
      prefill.age = parsedAge;
    }
  }
  const incomeText = profile.incomeAmount.trim();
  if (incomeText) {
    const parsedIncome = Number(incomeText);
    if (Number.isFinite(parsedIncome) && parsedIncome >= 0) {
      prefill.incomeAmount = Math.trunc(parsedIncome);
      const currency = profile.incomeCurrency.trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(currency)) {
        prefill.incomeCurrency = currency;
      }
    }
  }
  if (profile.student === "yes") prefill.student = true;
  else if (profile.student === "no") prefill.student = false;
  if (profile.senior === "yes") prefill.senior = true;
  else if (profile.senior === "no") prefill.senior = false;
  return prefill;
}

export function saveScreenerPrefill(profile: LifeEventProfile, storage?: Storage): boolean {
  const store = getTabStorage(storage);
  if (!store) return false;
  const payload = buildPrefillFromProfile(profile);
  if (Object.keys(payload).length === 0) {
    try {
      store.removeItem(PREFILL_STORAGE_KEY);
    } catch {
      return false;
    }
    return false;
  }
  try {
    store.setItem(PREFILL_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadScreenerPrefill(storage?: Storage): ScreenerPrefill | null {
  const store = getTabStorage(storage);
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(PREFILL_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ScreenerPrefill>;
    if (!parsed || typeof parsed !== "object") return null;
    const cleaned: ScreenerPrefill = {};
    if (typeof parsed.age === "number" && Number.isInteger(parsed.age) && parsed.age >= 0 && parsed.age <= 130) {
      cleaned.age = parsed.age;
    }
    if (typeof parsed.incomeAmount === "number" && Number.isFinite(parsed.incomeAmount) && parsed.incomeAmount >= 0) {
      cleaned.incomeAmount = Math.trunc(parsed.incomeAmount);
    }
    if (typeof parsed.incomeCurrency === "string" && /^[A-Z]{3}$/.test(parsed.incomeCurrency)) {
      cleaned.incomeCurrency = parsed.incomeCurrency;
    }
    if (typeof parsed.student === "boolean") cleaned.student = parsed.student;
    if (typeof parsed.senior === "boolean") cleaned.senior = parsed.senior;
    return Object.keys(cleaned).length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}

export function clearScreenerPrefill(storage?: Storage): void {
  const store = getTabStorage(storage);
  if (!store) return;
  try {
    store.removeItem(PREFILL_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

const AGE_IDS = new Set(["age", "applicant_age"]);
const INCOME_IDS = new Set(["income", "annual_income", "household_income"]);
const STUDENT_IDS = new Set(["student", "is_student"]);
const SENIOR_IDS = new Set<string>(SENIOR_INPUT_IDS);

export function matchPrefillToInputs(
  prefill: ScreenerPrefill,
  inputs: PrefillableInput[],
): Record<string, number | boolean> {
  const matched: Record<string, number | boolean> = {};
  for (const input of inputs) {
    const key = input.id.trim().toLowerCase();
    if (input.type === "int" && prefill.age !== undefined && AGE_IDS.has(key)) {
      matched[input.id] = prefill.age;
    } else if (input.type === "money" && prefill.incomeAmount !== undefined && INCOME_IDS.has(key)) {
      const inputCurrency = (input.currency ?? "").trim().toUpperCase();
      if (!prefill.incomeCurrency || !inputCurrency || prefill.incomeCurrency === inputCurrency) {
        matched[input.id] = prefill.incomeAmount;
      }
    } else if (input.type === "bool" && prefill.student !== undefined && STUDENT_IDS.has(key)) {
      matched[input.id] = prefill.student;
    } else if (input.type === "bool" && prefill.senior !== undefined && SENIOR_IDS.has(key)) {
      matched[input.id] = prefill.senior;
    }
  }
  return matched;
}
