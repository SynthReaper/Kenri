"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { programs, type Program } from "../lib/programs";
import { fetchLivePrograms, saveProgramHref, workspaceKey, type LiveProgram } from "../lib/cloud-programs";
import { CategoryIcon, Icon } from "./ui-icon";

type Listing = Program & { cloud?: boolean };
const popular = ["Income & savings", "Health", "Housing", "Education", "Families"];
const pageSize = 9;

interface Filters {
  query: string;
  region: string;
  category: string;
  checksOnly: boolean;
}

const defaults: Filters = { query: "", region: "", category: "", checksOnly: false };

function readFilters(): Filters {
  const params = new URLSearchParams(window.location.search);
  return {
    query: params.get("q") ?? "",
    region: params.get("region") ?? "",
    category: params.get("support") ?? "",
    checksOnly: params.get("private") === "1",
  };
}

export function Catalog() {
  const [filters, setFilters] = useState<Filters>(defaults);
  const [limit, setLimit] = useState(pageSize);
  const [published, setPublished] = useState<LiveProgram[]>([]);
  const [cloudError, setCloudError] = useState(false);
  const grid = useRef<HTMLUListElement>(null);
  const nextFocus = useRef<number | null>(null);

  useEffect(() => {
    const restore = () => { setFilters(readFilters()); setLimit(pageSize); };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchLivePrograms(controller.signal).then(setPublished).catch(() => {
      if (!controller.signal.aborted) setCloudError(true);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (nextFocus.current === null) return;
    grid.current?.querySelectorAll<HTMLAnchorElement>("h3 a")[nextFocus.current]?.focus();
    nextFocus.current = null;
  }, [limit]);

  function change(next: Filters) {
    const url = new URL(window.location.href);
    const entries = { q: next.query, region: next.region, support: next.category, private: next.checksOnly ? "1" : "" };
    for (const [key, value] of Object.entries(entries)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(window.history.state, "", url);
    setFilters(next);
    setLimit(pageSize);
  }

  const { query, region, category, checksOnly } = filters;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const bySource = new Map<string, Listing>(programs.map((program) => [program.source.replace(/\/$/, ""), program]));
  for (const { id, published_at, ...program } of published) {
    const source = program.source.replace(/\/$/, "");
    const existing = bySource.get(source);
    bySource.set(source, {
      ...program, categories: [...new Set([...(existing?.categories ?? (existing ? [existing.category] : [])), program.category])],
      slug: existing?.slug ?? `published-${id}`,
      check: existing?.check, cloud: !existing?.check, sourceChecked: published_at.slice(0, 10),
    });
  }
  const listings = [...bySource.values()];
  const regions = [...new Set(listings.map((program) => program.region).concat(region || []))].sort();
  const categories = [...new Set(listings.flatMap((program) => program.categories ?? [program.category]).concat(category || []))].sort();
  const results = listings.filter((program) => {
    const programCategories = program.categories ?? [program.category];
    const text = [program.title, program.authority, program.region, ...programCategories, program.description].join(" ").toLowerCase();
    return (!region || region === program.region) && (!category || programCategories.includes(category)) &&
      (!checksOnly || program.check) && words.every((word) => text.includes(word));
  });

  return (
    <div className="catalog">
      <div className="filter-panel panel">
        <label className="search-field">Search programs<span className="search-input">
          <Icon name="search" />
          <input type="search" value={query} onChange={(event) => change({ ...filters, query: event.target.value })} placeholder="Dental, housing, scholarships…" />
        </span></label>
        <div className="filters">
          <label>Country or region<select value={region} onChange={(event) => change({ ...filters, region: event.target.value })}>
            <option value="">All regions</option>
            {regions.map((name) => <option key={name}>{name}</option>)}
          </select></label>
          <label>Type of support<select value={category} onChange={(event) => change({ ...filters, category: event.target.value })}>
            <option value="">All types of support</option>
            {categories.map((name) => <option key={name}>{name}</option>)}
          </select></label>
        </div>
        <div className="filter-options">
          <label className="checkbox"><input type="checkbox" checked={checksOnly} onChange={(event) => change({ ...filters, checksOnly: event.target.checked })} /> Private checks only</label>
          {(query || region || category || checksOnly) && <button className="text-button" type="button" onClick={() => change(defaults)}>Clear filters</button>}
        </div>
      </div>
      <div className="catalog-results">
        {cloudError && <p className="checker-message" role="status">Recently published listings could not load. The bundled directory is still available.</p>}
        <div className="popular" role="group" aria-label="Popular support types">
          {popular.map((name) => (
            <button key={name} type="button" aria-pressed={category === name} onClick={() => change({ ...filters, category: category === name ? "" : name })}>{name}</button>
          ))}
        </div>
        <p className="result-count" role="status">{results.length} {results.length === 1 ? "program" : "programs"}</p>
        {results.length === 0 ? (
          <div className="panel empty">
            <CategoryIcon category="" />
            <h3>No programs match these filters</h3>
            <p>Try a different search or browse all programs.</p>
            <button className="secondary" type="button" onClick={() => change(defaults)}>Reset search</button>
          </div>
        ) : (
          <>
            <ul className="program-grid" ref={grid}>
              {results.slice(0, limit).map((program) => (
                <li className="panel program-card" key={program.slug}>
                  <div className="card-top"><CategoryIcon category={category || program.category} /><span className={program.check ? "tag check-tag" : "tag"}>{program.check ? "Private check" : "Official guidance"}</span></div>
                  <p className="card-meta">{program.region} <span aria-hidden="true">·</span> {category || program.category}</p>
                  <h3>{program.cloud
                    ? <a href={program.source} rel="noreferrer">{program.title}</a>
                    : <Link href={`/programs/${program.slug}`} prefetch={false}>{program.title}</Link>}
                  </h3>
                  <p className="card-description">{program.description}</p>
                  <div className="card-actions">
                    {workspaceKey && <Link className="card-save" href={saveProgramHref(program.slug)}
                      aria-label={`Save ${program.title} for later`} prefetch={false}>Save for later</Link>}
                    <span className="card-arrow"><Icon name="arrow" /></span>
                  </div>
                </li>
              ))}
            </ul>
            {results.length > pageSize && (
              <div className="more-results">
                <p>Showing {Math.min(limit, results.length)} of {results.length} programs</p>
                {limit < results.length && <button className="secondary" type="button" onClick={() => {
                  nextFocus.current = limit;
                  setLimit(limit + pageSize);
                }}>Show more programs <Icon name="down" /></button>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
