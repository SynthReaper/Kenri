import Link from "next/link";
import { Catalog } from "./catalog";
import { CategoryIcon, Icon } from "./ui-icon";
import { displayDate, programs, updates } from "../lib/programs";

const checks = programs.filter((program) => program.check);
const regions = new Set(programs.map((program) => program.region)).size;

export default function HomePage() {
  return (
    <main id="main">
      <section className="hero shell" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow">Public benefits directory</p>
          <h1 id="hero-title">Find support<br /> for <em>real life.</em></h1>
          <p>Find public benefits, scholarships and services for your circumstances. Where a private check is available, your answers stay in your browser.</p>
          <div className="hero-actions">
            <a className="button primary" href="#browse">Explore programs <Icon name="arrow" /></a>
            <a className="quiet-link" href="#checks">See private checks <Icon name="down" /></a>
          </div>
          <p className="hero-meta">Bundled directory <span aria-hidden="true">·</span> <strong>{programs.length}</strong> programs across <strong>{regions}</strong> regions</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          {/* Static export serves an optimized local source. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/community-hero.webp" width="1000" height="750" alt="" fetchPriority="high" />
        </div>
      </section>

      <section id="checks" className="check-band" aria-labelledby="checks-heading">
        <div className="shell check-band-inner">
          <div className="section-heading">
            <h2 id="checks-heading">Check your eligibility</h2>
            <p>Explore the conditions before going to the issuing agency.</p>
          </div>
          <ul className="featured-grid">
            {checks.map((program) => (
              <li key={program.slug} className="featured-card">
                <CategoryIcon category={program.category} />
                <p className="card-meta">{program.region}</p>
                <h3><Link href={`/programs/${program.slug}`}>{program.title}</Link></h3>
                <Icon name="arrow" />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="shell content">
        <section id="browse" aria-labelledby="browse-heading">
          <div className="section-heading">
            <h2 id="browse-heading">Browse programs</h2>
            <p>Search by name, region or the kind of help you need.</p>
          </div>
          <Catalog />
        </section>

        <section id="updates" className="updates" aria-labelledby="updates-heading">
          <div className="section-heading">
            <h2 id="updates-heading">Official updates</h2>
            <p>Selected announcements and guidance from issuing agencies.</p>
          </div>
          <div className="update-grid">
            {updates.map((update) => (
              <article className="panel update" key={update.source}>
                <p className="source-date">Source checked <time dateTime={update.date}>{displayDate(update.date)}</time></p>
                <h3><Link href={`/programs/${update.slug}`}>{update.title}</Link></h3>
                <p>{update.summary}</p>
                <a href={update.source} rel="noreferrer">Read the official update <Icon name="external" /></a>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
