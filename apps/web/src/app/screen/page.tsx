"use client";

import Link from "next/link";
import { LifeEventScreener } from "../life-event-screener";
import { useI18n } from "../locale-provider";
import { Icon } from "../ui-icon";

export default function ScreenPage() {
  const { t } = useI18n();

  return (
    <main id="main" className="shell content">
      <section className="page-hero" aria-labelledby="screen-heading">
        <p className="eyebrow">{t("screen.eyebrow")}</p>
        <h1 id="screen-heading">{t("screener.heading")}</h1>
        <p className="muted">{t("screener.subtitle")}</p>
        <div className="actions">
          <Link className="button secondary" href="/programs/">
            {t("home.explore")} <Icon name="arrow" />
          </Link>
          <Link className="quiet-link" href="/profile/">
            {t("screen.profile_link")} <Icon name="arrow" />
          </Link>
        </div>
      </section>
      <LifeEventScreener />
    </main>
  );
}
