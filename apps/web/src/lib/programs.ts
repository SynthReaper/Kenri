import data from "./programs.json" with { type: "json" };
import govuk from "./programs.govuk.json" with { type: "json" };

export interface Question {
  label: string;
  hint?: string;
  min?: number;
  max?: number;
}

export interface Check {
  id: string;
  scope: string;
  next: string;
  questions: Record<string, Question | undefined>;
  criteria: Record<string, string | undefined>;
}

export interface Program {
  slug: string;
  title: string;
  region: string;
  category: string;
  categories?: readonly string[];
  authority: string;
  description: string;
  source: string;
  sourceChecked: string;
  apply?: string;
  check?: Check;
}

const curatedPrograms: readonly Program[] = data.programs;
function govukPath(source: string) {
  const url = new URL(source);
  return url.origin === "https://www.gov.uk" ? url.pathname.split("/")[1] : undefined;
}

const curatedGovukPaths = new Set(curatedPrograms.map(({ source }) => govukPath(source)));
export const programs: readonly Program[] = [
  ...curatedPrograms,
  ...govuk.filter(({ source }) => !curatedGovukPaths.has(govukPath(source))),
];
export const updates = data.updates;

export function displayDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}
