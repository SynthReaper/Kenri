"use client";

import { ReceiptVerifier } from "../receipt-verifier";
import { useI18n } from "../locale-provider";

// #398: a standalone page for checking an answer-free eligibility receipt, so a
// caseworker does not need to open a program page or run a check first.
// Static route: receipts arrive as a #receipt= fragment, a QR code or pasted JSON.
export default function VerifyPage() {
  const { t } = useI18n();

  return (
    <main id="main" className="shell content">
      <section className="page-hero" aria-labelledby="verify-heading">
        <p className="eyebrow">{t("verify.eyebrow")}</p>
        <h1 id="verify-heading">{t("verify.title")}</h1>
        <p className="muted">{t("verify.intro")}</p>
      </section>
      <section className="panel" aria-labelledby="verify-heading">
        <h2>{t("receipt.verify_heading")}</h2>
        <ReceiptVerifier />
      </section>
    </main>
  );
}
