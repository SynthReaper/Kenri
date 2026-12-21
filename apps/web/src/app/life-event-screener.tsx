"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { fetchLivePrograms, programDetailHref } from "../lib/cloud-programs";
import {
  EMPTY_PROFILE,
  applyLifeEventPreset,
  localScreeningDate,
  mergeScreenablePrograms,
  regionsFromPrograms,
  screenProgramsLocally,
  toScreenableFromBuiltin,
  toScreenableFromLive,
  type IncomeBand,
  type LifeEventId,
  type LifeEventProfile,
  type ScreenGroups,
  type ScreenableProgram,
  type ScreenedScheme,
  type TriAnswer,
} from "../lib/life-event-screener";
import { groupRegions } from "../lib/region-search";
import { ensureWasmEngine, evaluateWithWasm, screenWithWasm } from "../lib/wasm-engine";
import { useI18n } from "./locale-provider";
import { Icon } from "./ui-icon";

const LIFE_EVENTS: Array<{ id: LifeEventId; labelKey: string }> = [
  { id: "turning_75", labelKey: "screener.life_event_turning_75" },
  { id: "older_adult", labelKey: "screener.life_event_older_adult" },
  { id: "student", labelKey: "screener.life_event_student" },
  { id: "low_income", labelKey: "screener.life_event_low_income" },
  { id: "new_parent", labelKey: "screener.life_event_new_parent" },
];

const INCOME_BANDS: Array<{ id: IncomeBand; labelKey: string }> = [
  { id: "under_16k", labelKey: "screener.income_under_16k" },
  { id: "16_25k", labelKey: "screener.income_16_25k" },
  { id: "25_45k", labelKey: "screener.income_25_45k" },
  { id: "45_90k", labelKey: "screener.income_45_90k" },
  { id: "over_90k", labelKey: "screener.income_over_90k" },
];

const GROUP_ORDER: Array<{
  key: keyof ScreenGroups;
  headingKey: string;
}> = [
  { key: "eligible", headingKey: "screener.group_eligible" },
  { key: "needs_info", headingKey: "screener.group_needs_info" },
  { key: "ineligible", headingKey: "screener.group_ineligible" },
  { key: "not_in_force", headingKey: "screener.group_not_in_force" },
];

function TriField({
  legend,
  name,
  value,
  yesLabel,
  noLabel,
  unknownLabel,
  onChange,
}: {
  legend: string;
  name: string;
  value: TriAnswer;
  yesLabel: string;
  noLabel: string;
  unknownLabel: string;
  onChange: (next: TriAnswer) => void;
}) {
  return (
    <fieldset className="question">
      <legend>{legend}</legend>
      <div className="answer-options">
        {([
          ["yes", yesLabel],
          ["no", noLabel],
          ["", unknownLabel],
        ] as const).map(([option, label]) => (
          <label key={option || "unknown"}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

async function loadScreenablePrograms(signal: AbortSignal): Promise<ScreenableProgram[]> {
  const livePrograms = await fetchLivePrograms(signal).catch(() => []);
  const live = livePrograms
    .map(toScreenableFromLive)
    .filter((program): program is ScreenableProgram => program !== null);

  let builtin: ScreenableProgram[] = [];
  try {
    const response = await fetch("/checks.json", { signal, cache: "no-store" });
    if (response.ok) {
      const payload: unknown = await response.json();
      if (payload && typeof payload === "object" && !Array.isArray(payload)) {
        builtin = Object.entries(payload as Record<string, unknown>)
          .map(([slug, entry]) => toScreenableFromBuiltin(slug, entry))
          .filter((program): program is ScreenableProgram => program !== null);
      }
    }
  } catch {
    builtin = [];
  }

  return mergeScreenablePrograms(live, builtin);
}

function SchemeCard({
  item,
  openLabel,
  missingHeading,
}: {
  item: ScreenedScheme;
  openLabel: string;
  missingHeading: string;
}) {
  return (
    <li className="panel screener-card" data-outcome={item.decision.outcome}>
      <p className="card-meta">
        {item.program.region}
        {item.program.category ? (
          <>
            {" "}
            <span aria-hidden="true">·</span> {item.program.category}
          </>
        ) : null}
      </p>
      <h4>{item.program.title}</h4>
      <p className="card-meta">{item.program.authority}</p>
      {item.missing.length > 0 && (
        <div className="missing-answers">
          <h5>{missingHeading}</h5>
          <ul>
            {item.missing.map((input) => (
              <li key={input.id}>{input.label}</li>
            ))}
          </ul>
        </div>
      )}
      <Link
        className="button secondary"
        href={programDetailHref(item.program.id, "/#screen")}
        prefetch={false}
      >
        {openLabel} <Icon name="arrow" />
      </Link>
    </li>
  );
}

export function LifeEventScreener() {
  const { t } = useI18n();
  const [profile, setProfile] = useState<LifeEventProfile>(EMPTY_PROFILE);
  const [programs, setPrograms] = useState<ScreenableProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [groups, setGroups] = useState<ScreenGroups | null>(null);
  const [evalError, setEvalError] = useState("");
  const [retryTick, setRetryTick] = useState(0);
  const resultsHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);

    Promise.all([
      loadScreenablePrograms(controller.signal),
      ensureWasmEngine(),
    ])
      .then(([loaded, ready]) => {
        if (controller.signal.aborted) return;
        setPrograms(loaded);
        setEngineReady(ready);
        setLoading(false);
        if (!ready) setLoadError(true);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLoadError(true);
        setLoading(false);
      });

    return () => controller.abort("cleanup");
  }, [retryTick]);

  useEffect(() => {
    if (groups) resultsHeading.current?.focus();
  }, [groups]);

  const regions = regionsFromPrograms(programs);
  const groupedRegions = groupRegions(regions);
  const screenedCount = groups
    ? groups.eligible.length +
      groups.needs_info.length +
      groups.ineligible.length +
      groups.not_in_force.length
    : 0;

  function update<K extends keyof LifeEventProfile>(key: K, value: LifeEventProfile[K]) {
    setProfile((current) => ({ ...current, [key]: value, lifeEvent: key === "lifeEvent" ? current.lifeEvent : "" }));
    setGroups(null);
    setEvalError("");
  }

  function chooseLifeEvent(lifeEvent: LifeEventId) {
    setProfile((current) =>
      current.lifeEvent === lifeEvent
        ? { ...current, lifeEvent: "" }
        : applyLifeEventPreset(current, lifeEvent),
    );
    setGroups(null);
    setEvalError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEvalError("");
    setGroups(null);

    if (!engineReady) {
      setEvalError(t("screener.eval_error"));
      return;
    }

    try {
      const next = screenProgramsLocally(
        programs,
        profile,
        localScreeningDate(),
        screenWithWasm,
        evaluateWithWasm,
      );
      setGroups(next);
    } catch (error) {
      setEvalError(error instanceof Error ? error.message : t("screener.eval_error"));
    }
  }

  function clearProfile() {
    setProfile(EMPTY_PROFILE);
    setGroups(null);
    setEvalError("");
  }

  return (
    <div className="screener">
      <form className="panel screener-form" onSubmit={submit}>
        <header className="checker-header">
          <div>
            <h3>{t("screener.form_heading")}</h3>
            <p className="muted">
              <Icon name="shield" /> {t("screener.privacy_note")}
            </p>
          </div>
        </header>

        <div className="popular screener-events" role="group" aria-label={t("screener.life_event_label")}>
          {LIFE_EVENTS.map((event) => (
            <button
              key={event.id}
              type="button"
              aria-pressed={profile.lifeEvent === event.id}
              onClick={() => chooseLifeEvent(event.id)}
            >
              {t(event.labelKey)}
            </button>
          ))}
        </div>

        <div className="screener-fields">
          <label>
            {t("screener.region_label")}
            <select
              value={profile.region}
              onChange={(event) => update("region", event.target.value)}
            >
              <option value="">{t("screener.all_regions")}</option>
              {groupedRegions.map(({ group, regions: groupNames }) => (
                <optgroup key={group} label={group}>
                  {groupNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            {t("screener.age_label")}
            <input
              type="number"
              min={0}
              max={130}
              step={1}
              inputMode="numeric"
              autoComplete="off"
              value={profile.age}
              onChange={(event) => update("age", event.target.value)}
            />
          </label>
          <label>
            {t("screener.income_label")}
            <select
              value={profile.incomeBand}
              onChange={(event) => update("incomeBand", event.target.value as IncomeBand)}
            >
              <option value="">{t("screener.income_none")}</option>
              {INCOME_BANDS.map((band) => (
                <option key={band.id} value={band.id}>
                  {t(band.labelKey)}
                </option>
              ))}
            </select>
            <small>{t("screener.income_hint")}</small>
          </label>
        </div>

        <TriField
          legend={t("screener.student_label")}
          name="student"
          value={profile.student}
          yesLabel={t("checker.yes")}
          noLabel={t("checker.no")}
          unknownLabel={t("checker.not_sure")}
          onChange={(student) => update("student", student)}
        />
        <TriField
          legend={t("screener.senior_label")}
          name="senior"
          value={profile.senior}
          yesLabel={t("checker.yes")}
          noLabel={t("checker.no")}
          unknownLabel={t("checker.not_sure")}
          onChange={(senior) => update("senior", senior)}
        />

        <p className="form-hint">{t("screener.optional_hint")}</p>
        <div className="actions">
          <button className="primary" type="submit" disabled={loading || !engineReady}>
            {t("screener.submit")} <Icon name="arrow" />
          </button>
          <button className="secondary" type="button" onClick={clearProfile}>
            {t("screener.clear")}
          </button>
        </div>

        {loading && (
          <p className="checker-message" role="status">
            {t("screener.loading")}
          </p>
        )}
        {loadError && (
          <div className="checker-message" role="alert">
            <p>{t("screener.load_error")}</p>
            <button
              type="button"
              className="secondary"
              onClick={() => setRetryTick((value) => value + 1)}
            >
              {t("screener.retry")}
            </button>
          </div>
        )}
        {!loading && !loadError && programs.length === 0 && (
          <p className="checker-message" role="status">
            {t("screener.no_programs")}
          </p>
        )}
        {evalError && (
          <p className="checker-message" role="alert">
            {evalError}
          </p>
        )}
      </form>

      <section className="screener-results" aria-live="polite" aria-atomic="false">
        {!groups && (
          <p className="muted screener-placeholder">{t("screener.results_placeholder")}</p>
        )}
        {groups && (
          <>
            <h3 ref={resultsHeading} tabIndex={-1}>
              {t("screener.results_heading")}
            </h3>
            <p className="result-count" role="status">
              {screenedCount} {t("screener.programs_screened")}
            </p>
            {screenedCount === 0 ? (
              <div className="panel empty">
                <h4>{t("screener.empty")}</h4>
              </div>
            ) : (
              GROUP_ORDER.map(({ key, headingKey }) => {
                const items = groups[key];
                if (items.length === 0) return null;
                return (
                  <section
                    key={key}
                    className="screener-group"
                    data-outcome={key}
                    aria-labelledby={`screener-${key}`}
                  >
                    <h4 id={`screener-${key}`}>
                      {t(headingKey)} <span className="tag">{items.length}</span>
                    </h4>
                    <ul className="screener-grid">
                      {items.map((item) => (
                        <SchemeCard
                          key={item.program.id}
                          item={item}
                          openLabel={t("screener.open_checker")}
                          missingHeading={t("screener.missing_heading")}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })
            )}
          </>
        )}
      </section>
    </div>
  );
}
