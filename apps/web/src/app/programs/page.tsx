"use client";

import Link from "next/link";
import { Catalog } from "../catalog";
import { useI18n } from "../locale-provider";
import { Icon } from "../ui-icon";

export default function ProgramsPage() {
  const { t } = useI18n();

  return (
    <main id="main" className="shell content">
      <section className="page-hero" aria-labelledby="browse-heading">
        <p className="eyebrow">{t("programs.eyebrow")}</p>
        <h1 id="browse-heading">{t("browse.heading")}</h1>
        <p className="muted">{t("browse.subtitle")}</p>
        <div className="actions">
          <Link className="button primary" href="/screen/">
            {t("home.screen")} <Icon name="arrow" />
          </Link>
          <Link className="quiet-link" href="/profile/">
            {t("programs.profile_link")} <Icon name="arrow" />
          </Link>
        </div>
      </section>
      <Catalog />
    </main>
  );
}
