import { buildDeadlineICS } from "../../../../packages/packet/ics.mjs";
import { buildPrintablePacketHtml } from "../../../../packages/packet/pdf_export.mjs";
import type { LiveProgram } from "./cloud-programs";

type Translate = (key: string) => string;

export const REMINDER_DAYS_BEFORE = [7, 1] as const;

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Documents the authority verifies, from the listing's published rulepack. */
export function verificationDocuments(program: Pick<LiveProgram, "rulepack_spec">): { id: string; label: string }[] {
  const criteria = program.rulepack_spec?.criteria;
  if (!Array.isArray(criteria)) return [];
  return criteria
    .filter((item) => item && typeof item === "object" && typeof item.id === "string" && item.kind === "verify")
    .map((item) => ({
      id: item.id,
      label: trimmed(item.label) || trimmed(item.description) || item.id.replace(/[_-]+/g, " "),
    }));
}

/** Download name built from the public listing slug or id. */
export function exportFilename(program: Pick<LiveProgram, "id" | "slug">, suffix: string): string {
  const name = (program.slug || program.id).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return `kenri-${name || "program"}-${suffix}`;
}

/**
 * Printable summary of a published listing. It takes only the listing, never a
 * decision: an outcome reveals something about the person, and the decision
 * digest is computed over their answers, so a guessable answer could be
 * recovered from it.
 */
export function buildProgramSummaryHtml(
  program: LiveProgram,
  { t, lang, dir }: { t: Translate; lang: string; dir: "ltr" | "rtl" },
): string {
  const id = trimmed(program.rulepack_spec?.id);
  const version = trimmed(program.rulepack_spec?.version);
  return buildPrintablePacketHtml(
    { scheme_id: version && id ? `${id}@${version}` : id, verify: verificationDocuments(program) },
    {
      title: program.title,
      authority: program.authority,
      description: program.description,
      official_url: program.source,
    },
    {
      lang,
      dir,
      labels: {
        documentTitle: t("detail.checklist_eyebrow"),
        scheme: t("detail.rulepack_ref_label"),
        officialSource: t("detail.source_url_label"),
        checklist: t("detail.required_docs_heading"),
        noDocuments: t("detail.default_doc_note"),
        note: t("detail.print_privacy_note"),
      },
    },
  );
}

/** Calendar reminder to re-check the listing on its published review date. */
export function buildReviewReminderIcs(
  program: LiveProgram,
  reviewDate: string,
  { t, now = new Date() }: { t: Translate; now?: Date },
): string {
  return buildDeadlineICS({
    uid: `review-${program.id}@kenri`,
    summary: `${t("exports.reminder_title")}: ${program.title}`,
    description: `${t("exports.reminder_body")}\n${program.authority}`,
    dateISO: reviewDate,
    reminderDaysBefore: REMINDER_DAYS_BEFORE,
    dtStamp: now,
    url: program.source,
  });
}
