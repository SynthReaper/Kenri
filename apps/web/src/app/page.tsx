import Link from "next/link";
import { Catalog } from "./catalog";
import { ChecksOverview } from "./checks-overview";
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
        <ChecksOverview />
      </div>
    </main>
  );
}
