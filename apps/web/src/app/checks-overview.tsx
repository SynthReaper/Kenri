"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { displayDate } from "../lib/programs";
import { programDetailHref } from "../lib/cloud-programs";
import programsData from "../lib/programs.json";
import { Icon } from "./ui-icon";

interface CheckManifestEntry {
  rulepack: {
    id: string;
    version?: string;
    status: string;
    jurisdiction?: string;
    inputs: Array<{ id: string; type: string }>;
  };
  review_due: string;
}

const programMetaBySlug = new Map(
  programsData.programs.map((p) => [p.slug, p]),
);

export function ChecksOverview() {
  const [entries, setEntries] = useState<Array<{ slug: string; entry: CheckManifestEntry }>>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/checks.json", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : {}))
      .then((data: Record<string, CheckManifestEntry>) => {
        if (controller.signal.aborted) return;
        const list = Object.entries(data ?? {}).map(([slug, entry]) => ({ slug, entry }));
        setEntries(list);
        setLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="checks-overview-stack">
      <section id="checks" className="panel" aria-labelledby="checks-heading">
        <div className="section-heading">
          <h2 id="checks-heading">Verified private checks</h2>
          <p>
            Run local Go WebAssembly eligibility checks directly in your browser. Zero answers or personal identifiers leave this tab.
          </p>
        </div>
        {!loaded ? (
          <p role="status">Loading verified local checkers…</p>
        ) : entries.length === 0 ? (
          <p>No compiled checkers are currently bundled.</p>
        ) : (
          <ul className="program-grid">
            {entries.map(({ slug, entry }) => {
              const meta = programMetaBySlug.get(slug);
              return (
                <li className="panel program-card" key={slug}>
                  <div className="card-top">
                    <span className="tag check-tag">{entry.rulepack.status}</span>
                    <span className="tag">{entry.rulepack.inputs.length} questions</span>
                  </div>
                  <p className="card-meta">
                    {meta?.region ?? entry.rulepack.jurisdiction ?? "Global"}{" "}
                    <span aria-hidden="true">·</span>{" "}
                    {meta?.category ?? "Public support"}
                  </p>
                  <h3>
                    <Link href={programDetailHref(slug)} prefetch={false}>
                      {meta?.title ?? entry.rulepack.id}
                    </Link>
                  </h3>
                  <p className="card-description">
                    {meta?.description ?? `Local rulepack ${entry.rulepack.id} (${entry.rulepack.version ?? "0.1.0"}).`}
                  </p>
                  <div className="card-actions">
                    <span className="muted">Rulepack {entry.rulepack.id}</span>
                    <span className="card-arrow"><Icon name="arrow" /></span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="updates" className="panel" aria-labelledby="updates-heading">
        <div className="section-heading">
          <h2 id="updates-heading">Rulepack verification &amp; review schedule</h2>
          <p>
            Every bundled checker carries an explicit review deadline so outdated criteria are flagged before they mislead applicants.
          </p>
        </div>
        {entries.length > 0 && (
          <ul className="workspace-imports">
            {entries.map(({ slug, entry }) => {
              const meta = programMetaBySlug.get(slug);
              return (
                <li key={slug}>
                  <span>
                    <Link href={programDetailHref(slug)} prefetch={false}>
                      {meta?.title ?? entry.rulepack.id}
                    </Link>
                    <small> · {meta?.authority ?? entry.rulepack.id}</small>
                  </span>
                  <span className="tag">
                    Review by <time dateTime={entry.review_due}>{displayDate(entry.review_due)}</time>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
