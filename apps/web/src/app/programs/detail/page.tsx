"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { displayDate } from "../../../lib/programs";
import { fetchLiveProgramById, saveProgramHref, toCheckFromLive, workspaceKey, type LiveProgram } from "../../../lib/cloud-programs";
import programsData from "../../../lib/programs.json";
import { CategoryIcon, Icon } from "../../ui-icon";
import { EligibilityCheck } from "./eligibility-check";

export default function ProgramDetailPage() {
  const [program, setProgram] = useState<LiveProgram | null>();
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id") ?? params.get("slug") ?? "";
    if (!id) {
      setProgram(null);
      return;
    }
    const controller = new AbortController();
    void fetchLiveProgramById(id, controller.signal)
      .then((row) => {
        if (controller.signal.aborted) return;
        if (row) {
          setProgram(row);
          return;
        }
        const bundled = programsData.programs.find((p) => p.slug === id);
        if (bundled?.check) {
          setProgram({
            id: bundled.slug,
            slug: bundled.slug,
            title: bundled.title,
            region: bundled.region,
            category: bundled.category,
            authority: bundled.authority,
            description: bundled.description,
            source: bundled.source,
            published_at: bundled.sourceChecked,
            questions_spec: bundled.check.questions as unknown as LiveProgram["questions_spec"],
            rulepack_spec: { id: bundled.check.id, criteria: Object.entries(bundled.check.criteria).map(([cid, description]) => ({ id: cid, description })) },
          });
          return;
        }
        setProgram(null);
      })
      .catch((err: Error) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);

  if (program === undefined && !error) {
    return (
      <main id="main" className="shell detail">
        <Link className="back-link" href="/#browse"><Icon name="back" /> All programs</Link>
        <p role="status">Loading program details…</p>
      </main>
    );
  }

  if (error || !program) {
    return (
      <main id="main" className="shell detail">
        <Link className="back-link" href="/#browse"><Icon name="back" /> All programs</Link>
        <section className="panel">
          <h1>Program not found</h1>
          <p>{error || "This listing may have been withdrawn or the link is incomplete."}</p>
        </section>
      </main>
    );
  }

  const check = toCheckFromLive(program);
  return (
    <main id="main" className="shell detail">
      <Link className="back-link" href="/#browse"><Icon name="back" /> All programs</Link>
      <section className="detail-intro">
        <div className="detail-meta"><CategoryIcon category={program.category} /><p className="eyebrow">{program.region} <span aria-hidden="true">·</span> {program.category}</p></div>
        <h1>{program.title}</h1>
        <p>{program.description}</p>
        {workspaceKey && <Link className="button secondary detail-save" href={saveProgramHref(`published-${program.id}`)} prefetch={false}>Save for later</Link>}
      </section>
      <div className={check ? "detail-grid" : "detail-grid guidance-only"}>
        {check && <EligibilityCheck key={program.id} program={program.slug ?? program.id} check={check} inlineRulepack={program.rulepack_spec} />}
        <aside className="panel guidance" aria-labelledby="guidance-heading">
          <span className="guidance-icon"><Icon name="book" /></span>
          <h2 id="guidance-heading">Official guidance</h2>
          {check && <p>{check.scope}</p>}
          <p>{check?.next ?? `Use ${program.authority} to check up-to-date requirements and how to get support.`}</p>
          <a className="official-link" href={program.source} rel="noreferrer">Read the guidance from {program.authority} <Icon name="external" /></a>
          <p className="source-date">Published <time dateTime={program.published_at.slice(0, 10)}>{displayDate(program.published_at.slice(0, 10))}</time></p>
        </aside>
      </div>
    </main>
  );
}
