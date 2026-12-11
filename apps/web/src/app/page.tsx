import Link from "next/link";
import { Catalog } from "./catalog";
import { Icon } from "./ui-icon";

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
            <Link className="quiet-link" href="/workspace/">Contribute or review <Icon name="arrow" /></Link>
          </div>
          <p className="hero-meta">Live database directory <span aria-hidden="true">·</span> Local-first Go WebAssembly checks</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          {/* Static export serves an optimized local source. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/community-hero.webp" width="1000" height="750" alt="" fetchPriority="high" />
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

        <section id="checks" className="panel" aria-labelledby="checks-heading">
          <h2 id="checks-heading">Private browser checks</h2>
          <p>
            When a live program in the directory includes a published rulepack, eligibility is evaluated locally in your browser via Go WebAssembly (`kenri.wasm`) with zero answers sent to any server.
          </p>
        </section>

        <section id="updates" className="panel" aria-labelledby="updates-heading">
          <h2 id="updates-heading">Live editorial verification</h2>
          <p>
            All directory entries are submitted, reviewed, and published dynamically through the multi-role workspace with explicit official HTTPS sources and review deadlines.
          </p>
        </section>
      </div>
    </main>
  );
}
