import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_PROFILE,
  applyLifeEventPreset,
  groupScreenedSchemes,
  mapProfileToRulepackInputs,
  mergeScreenablePrograms,
  missingInputsFor,
  programMatchesSelectedRegion,
  profileToSharedAnswers,
  screenProgramsLocally,
  toScreenableFromBuiltin,
  toScreenableFromLive,
} from "../src/lib/life-event-screener.ts";

const tvLicence = {
  id: "uk.tv-licensing.over-75",
  jurisdiction: "UK",
  inputs: [
    { id: "age", type: "int" },
    { id: "receives_pension_credit", type: "bool" },
    { id: "partner_receives_pension_credit", type: "bool" },
  ],
};

const pell = {
  id: "us.federal.pell-grant",
  jurisdiction: "US",
  inputs: [
    { id: "annual_family_income", type: "money", currency: "USD" },
    { id: "enrolled", type: "bool" },
  ],
};

const ukProgram = {
  id: "prog-uk",
  title: "Free TV Licence",
  region: "United Kingdom",
  category: "Older adults",
  authority: "TV Licensing",
  questions: {
    age: { label: "How old is the applicant?" },
    receives_pension_credit: { label: "Does the applicant receive Pension Credit?" },
    partner_receives_pension_credit: { label: "Does their partner receive Pension Credit?" },
  },
  rulepack: tvLicence,
};

const usProgram = {
  id: "prog-us",
  title: "Pell Grant",
  region: "United States",
  category: "Education",
  authority: "Federal Student Aid",
  questions: {
    annual_family_income: { label: "Annual family income" },
    enrolled: { label: "Currently enrolled" },
  },
  rulepack: pell,
};

test("life-event presets fill the shared profile without leaving the tab", () => {
  const turning75 = applyLifeEventPreset(EMPTY_PROFILE, "turning_75");
  assert.equal(turning75.age, "75");
  assert.equal(turning75.senior, "yes");

  const student = applyLifeEventPreset(EMPTY_PROFILE, "student");
  assert.equal(student.student, "yes");

  const lowIncome = applyLifeEventPreset(EMPTY_PROFILE, "low_income");
  assert.equal(lowIncome.incomeBand, "under_16k");
});

test("shared profile maps onto declared rulepack inputs only", () => {
  const profile = {
    ...EMPTY_PROFILE,
    age: "76",
    incomeBand: "16_25k",
    student: "yes",
  };

  assert.deepEqual(mapProfileToRulepackInputs(profile, tvLicence), { age: 76 });
  assert.deepEqual(mapProfileToRulepackInputs(profile, pell), {
    annual_family_income: 20000,
    enrolled: true,
  });
  assert.equal(profileToSharedAnswers(profile).age, 76);
});

test("blank profile answers stay omitted so schemes can return needs_info", () => {
  assert.deepEqual(mapProfileToRulepackInputs(EMPTY_PROFILE, tvLicence), {});
  assert.deepEqual(profileToSharedAnswers(EMPTY_PROFILE), {});
});

test("invalid ages are rejected instead of being guessed", () => {
  assert.throws(
    () => profileToSharedAnswers({ ...EMPTY_PROFILE, age: "12.5" }),
    /whole age/,
  );
});

test("region matching accepts catalog names and rulepack jurisdictions", () => {
  assert.equal(programMatchesSelectedRegion(ukProgram, "United Kingdom"), true);
  assert.equal(programMatchesSelectedRegion(ukProgram, "UK"), true);
  assert.equal(programMatchesSelectedRegion(ukProgram, "Canada"), false);
  assert.equal(programMatchesSelectedRegion(usProgram, ""), true);
});

test("live listings take precedence over built-in checks with the same scheme id", () => {
  const live = toScreenableFromLive({
    id: "11111111-1111-4111-8111-111111111111",
    title: "Live TV Licence",
    region: "United Kingdom",
    category: "Older adults",
    authority: "TV Licensing",
    description: "Live listing",
    source: "https://www.tvlicensing.co.uk/",
    published_at: "2026-12-06T00:00:00Z",
    questions_spec: ukProgram.questions,
    rulepack_spec: tvLicence,
  });
  const builtin = toScreenableFromBuiltin("tv-licence", { rulepack: tvLicence });
  assert.ok(live);
  assert.ok(builtin);
  assert.equal(builtin.title, "Tv Licence");
  assert.equal(builtin.questions.age.label, "Age");
  const merged = mergeScreenablePrograms([live], [builtin]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].title, "Live TV Licence");
});

test("screening groups local WASM decisions and surfaces missing inputs per scheme", () => {
  const calls = [];
  const groups = screenProgramsLocally(
    [ukProgram, usProgram],
    { ...EMPTY_PROFILE, region: "United Kingdom", age: "80" },
    "2026-12-21",
    (rulepacks, jurisdiction, answers, asOf) => {
      calls.push({ rulepacks, jurisdiction, answers, asOf });
      return [
        {
          scheme_id: "uk.tv-licensing.over-75",
          version: "0.1.0",
          status: "draft",
          as_of: asOf,
          outcome: "needs_info",
          missing_inputs: ["receives_pension_credit"],
          criteria: [],
          assurance: "self_declared",
          rulepack_digest: "a".repeat(64),
          decision_digest: "b".repeat(64),
        },
      ];
    },
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].jurisdiction, "");
  assert.equal(calls[0].rulepacks.length, 1);
  assert.equal(calls[0].answers.age, 80);
  assert.equal(groups.needs_info.length, 1);
  assert.equal(groups.eligible.length, 0);
  assert.deepEqual(groups.needs_info[0].missing, [
    { id: "receives_pension_credit", label: "Does the applicant receive Pension Credit?" },
  ]);
});

test("screening falls back to per-scheme evaluation when the batch API is unavailable", () => {
  const groups = screenProgramsLocally(
    [usProgram],
    { ...EMPTY_PROFILE, incomeBand: "under_16k", student: "yes" },
    "2026-12-21",
    () => null,
    (_rulepack, answers) => ({
      scheme_id: "us.federal.pell-grant",
      version: "0.1.0",
      status: "draft",
      as_of: "2026-12-21",
      outcome: answers.enrolled === true && answers.annual_family_income === 12000
        ? "eligible"
        : "needs_info",
      missing_inputs: [],
      criteria: [],
      assurance: "self_declared",
      rulepack_digest: "a".repeat(64),
      decision_digest: "b".repeat(64),
    }),
  );

  assert.equal(groups.eligible.length, 1);
  assert.equal(groups.eligible[0].program.title, "Pell Grant");
});

test("missing input labels fall back to a readable field name", () => {
  const missing = missingInputsFor(
    { ...ukProgram, questions: {} },
    {
      scheme_id: "uk.tv-licensing.over-75",
      version: "0.1.0",
      status: "draft",
      as_of: "2026-12-21",
      outcome: "needs_info",
      missing_inputs: ["partner_receives_pension_credit"],
      criteria: [],
      assurance: "self_declared",
      rulepack_digest: "a".repeat(64),
      decision_digest: "b".repeat(64),
    },
  );
  assert.deepEqual(missing, [
    { id: "partner_receives_pension_credit", label: "Partner receives pension credit" },
  ]);
});

test("screening submit path performs no network I/O", () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("screening must not use the network");
  };
  try {
    const groups = screenProgramsLocally(
      [ukProgram],
      { ...EMPTY_PROFILE, age: "80" },
      "2026-12-21",
      () => [
        {
          scheme_id: "uk.tv-licensing.over-75",
          version: "0.1.0",
          status: "draft",
          as_of: "2026-12-21",
          outcome: "needs_info",
          missing_inputs: ["receives_pension_credit", "partner_receives_pension_credit"],
          criteria: [],
          assurance: "self_declared",
          rulepack_digest: "a".repeat(64),
          decision_digest: "b".repeat(64),
        },
      ],
    );
    assert.equal(groups.needs_info.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("grouped results keep eligible, needs_info and ineligible separate", () => {
  const grouped = groupScreenedSchemes([
    {
      program: ukProgram,
      decision: { outcome: "eligible", missing_inputs: [], scheme_id: "a" },
      missing: [],
    },
    {
      program: usProgram,
      decision: { outcome: "ineligible", missing_inputs: [], scheme_id: "b" },
      missing: [],
    },
  ]);
  assert.equal(grouped.eligible.length, 1);
  assert.equal(grouped.ineligible.length, 1);
  assert.equal(grouped.needs_info.length, 0);
});
