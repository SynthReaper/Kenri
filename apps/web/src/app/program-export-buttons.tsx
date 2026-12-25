"use client";

import type { LiveProgram } from "../lib/cloud-programs";
import { triggerBlobDownload } from "../lib/download";
import { classifyFreshness, resolveReviewDate } from "../lib/freshness";
import { buildProgramSummaryHtml, buildReviewReminderIcs, exportFilename } from "../lib/program-exports";
import { useI18n } from "./locale-provider";

/** The listing's review date when it is valid and today or later. */
export function upcomingReviewDate(program: LiveProgram): string | null {
  const date = resolveReviewDate(program);
  return classifyFreshness(date).status === "recheck" ? null : date;
}

export function ProgramExportButtons({ program }: { program: LiveProgram }) {
  const { locale, dir, t } = useI18n();
  const reviewDate = upcomingReviewDate(program);

  return (
    <>
      <button
        type="button"
        className="secondary"
        aria-label={`${t("exports.download_summary")}: ${program.title}`}
        onClick={() => triggerBlobDownload(
          exportFilename(program, "summary.html"),
          "text/html;charset=utf-8",
          buildProgramSummaryHtml(program, { t, lang: locale, dir }),
        )}
      >
        {t("exports.download_summary")}
      </button>
      {reviewDate && (
        <button
          type="button"
          className="secondary"
          aria-label={`${t("exports.add_reminder")}: ${program.title}`}
          onClick={() => triggerBlobDownload(
            exportFilename(program, "review.ics"),
            "text/calendar;charset=utf-8",
            buildReviewReminderIcs(program, reviewDate, { t }),
          )}
        >
          {t("exports.add_reminder")}
        </button>
      )}
    </>
  );
}
