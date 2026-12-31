"use client";

import Link from "next/link";
import { useI18n } from "./locale-provider";
import { Icon } from "./ui-icon";

export function HomeContent({ showWorkspace }: { showWorkspace: boolean }) {
  const { t } = useI18n();

  return (
    <>
      <section className="hero shell" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow">{t("home.eyebrow")}</p>
          <h1 id="hero-title">
            {t("home.title_prefix")}<br /> <em>{t("home.title_emphasis")}</em>
          </h1>
          <p>{t("home.subtitle")}</p>
          <div className="hero-actions">
            <Link className="button primary" href="/screen/">{t("home.screen")} <Icon name="arrow" /></Link>
            <Link className="quiet-link" href="/programs/">{t("home.explore")} <Icon name="arrow" /></Link>
            <Link className="quiet-link" href="/profile/">{t("home.my_profile")} <Icon name="arrow" /></Link>
          </div>
          <p className="hero-meta">
            {t("home.meta_live")} <span aria-hidden="true">·</span> {t("home.meta_wasm")}
          </p>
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
            <h2 id="checks-heading">{t("checks.heading")}</h2>
            <p>{t("checks.subtitle")}</p>
          </div>
          <ul className="featured-grid">
            <li className="featured-card">
              <Icon name="shield" />
              <p className="card-meta">{t("home.feature_privacy_meta")}</p>
              <h3><Link href="/screen/">{t("home.feature_privacy_title")}</Link></h3>
              <p className="card-meta">{t("home.feature_privacy_body")}</p>
            </li>
            <li className="featured-card">
              <Icon name="check" />
              <p className="card-meta">{t("home.feature_logic_meta")}</p>
              <h3><Link href="/programs/">{t("home.feature_logic_title")}</Link></h3>
              <p className="card-meta">{t("home.feature_logic_body")}</p>
            </li>
            <li className="featured-card">
              <Icon name="book" />
              <p className="card-meta">{t("home.feature_citations_meta")}</p>
              <h3><a href="#updates">{t("home.feature_citations_title")}</a></h3>
              <p className="card-meta">{t("home.feature_citations_body")}</p>
            </li>
          </ul>
        </div>
      </section>

      <div className="shell content">
        <section className="how-it-works" aria-labelledby="how-heading">
          <div className="section-heading">
            <p className="eyebrow">{t("home.how_eyebrow")}</p>
            <h2 id="how-heading">{t("home.how_heading")}</h2>
          </div>
          <ol className="steps-grid">
            <li className="panel step-card">
              <span className="step-num" aria-hidden="true">01</span>
              <h3>{t("home.step1_title")}</h3>
              <p className="muted">{t("home.step1_body")}</p>
            </li>
            <li className="panel step-card">
              <span className="step-num" aria-hidden="true">02</span>
              <h3>{t("home.step2_title")}</h3>
              <p className="muted">{t("home.step2_body")}</p>
            </li>
            <li className="panel step-card">
              <span className="step-num" aria-hidden="true">03</span>
              <h3>{t("home.step3_title")}</h3>
              <p className="muted">{t("home.step3_body")}</p>
            </li>
          </ol>
        </section>

        <section id="browse" className="home-hub-section" aria-labelledby="browse-heading">
          <div className="section-heading">
            <p className="eyebrow">{t("home.hub_eyebrow")}</p>
            <h2 id="browse-heading">{t("home.hub_heading")}</h2>
            <p>{t("home.hub_subtitle")}</p>
          </div>
          <div className="profile-hub-grid">
            <article id="screen" className="panel hub-card" aria-labelledby="screen-heading">
              <span className="category-icon"><Icon name="shield" /></span>
              <h3 id="screen-heading">{t("home.hub_screener_title")}</h3>
              <p className="muted">{t("home.hub_screener_body")}</p>
              <Link className="button primary" href="/screen/">{t("home.hub_screener_cta")} <Icon name="arrow" /></Link>
            </article>
            <article className="panel hub-card">
              <span className="category-icon"><Icon name="search" /></span>
              <h3>{t("home.hub_directory_title")}</h3>
              <p className="muted">{t("home.hub_directory_body")}</p>
              <Link className="button secondary" href="/programs/">{t("home.hub_directory_cta")} <Icon name="arrow" /></Link>
            </article>
            <article className="panel hub-card">
              <span className="category-icon"><Icon name="check" /></span>
              <h3>{t("home.hub_profile_title")}</h3>
              <p className="muted">{t("home.hub_profile_body")}</p>
              <Link className="button secondary" href="/profile/">{t("home.hub_profile_cta")} <Icon name="arrow" /></Link>
            </article>
          </div>
        </section>

        <section id="updates" className="updates" aria-labelledby="updates-heading">
          <div className="section-heading">
            <h2 id="updates-heading">{t("updates.heading")}</h2>
            <p>{t("updates.subtitle")}</p>
          </div>
          <div className="update-grid">
            <article className="panel update">
              <p className="card-meta">{t("home.update_workflow_meta")}</p>
              <h3>{showWorkspace
                ? <Link href="/workspace/" prefetch={false}>{t("home.update_workflow_title")}</Link>
                : t("home.update_workflow_title")}</h3>
              <p className="muted">{t("home.update_workflow_body")}</p>
              {showWorkspace
                ? <Link href="/workspace/" prefetch={false}>{t("catalog.open_workspace")} <Icon name="arrow" /></Link>
                : <a href="#checks">{t("nav.private_checks")} <Icon name="arrow" /></a>}
            </article>
            <article className="panel update">
              <p className="card-meta">{t("home.update_spec_meta")}</p>
              <h3><a href="https://github.com/SynthReaper/Kenri" rel="noreferrer">{t("home.update_spec_title")}</a></h3>
              <p className="muted">{t("home.update_spec_body")}</p>
              <a href="https://github.com/SynthReaper/Kenri/issues" rel="noreferrer">{t("footer.roadmap")} <Icon name="external" /></a>
            </article>
          </div>
        </section>
      </div>
    </>
  );
}
