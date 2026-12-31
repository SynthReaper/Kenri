"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "../locale-provider";
import { Icon } from "../ui-icon";
import {
  clearVault,
  deleteVaultEnvelope,
  listRegionalBundles,
  listVaultKeys,
} from "../../lib/vault-idb";
import type { CachedRegionalBundle } from "../../lib/regional-bundle";
import { RegionalBundlePanel } from "../regional-bundle-panel";
import { workspaceKey } from "../../lib/cloud-programs";

export default function ProfilePage() {
  const { t } = useI18n();
  const [bundleCount, setBundleCount] = useState(0);
  const [vaultKeys, setVaultKeys] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  async function refreshLocal() {
    try {
      const [bundles, keys] = await Promise.all([
        listRegionalBundles<CachedRegionalBundle>(),
        listVaultKeys(),
      ]);
      setBundleCount(bundles.length);
      setVaultKeys(keys);
    } catch {
      setStatus(t("profile.storage_unavailable"));
    }
  }

  useEffect(() => {
    void refreshLocal();
  }, []);

  return (
    <main id="main" className="shell content">
      <section className="page-hero" aria-labelledby="profile-heading">
        <p className="eyebrow">{t("profile.eyebrow")}</p>
        <h1 id="profile-heading">{t("profile.heading")}</h1>
        <p className="muted">{t("profile.subtitle")}</p>
      </section>

      <div className="profile-hub-grid">
        <article className="panel hub-card">
          <span className="category-icon"><Icon name="shield" /></span>
          <h2>{t("profile.card_check_title")}</h2>
          <p className="muted">{t("profile.card_check_body")}</p>
          <Link className="button primary" href="/screen/">
            {t("home.screen")} <Icon name="arrow" />
          </Link>
        </article>

        <article className="panel hub-card">
          <span className="category-icon"><Icon name="book" /></span>
          <h2>{t("profile.card_browse_title")}</h2>
          <p className="muted">{t("profile.card_browse_body")}</p>
          <Link className="button secondary" href="/programs/">
            {t("home.explore")} <Icon name="arrow" />
          </Link>
        </article>

        {workspaceKey && (
          <article className="panel hub-card">
            <span className="category-icon"><Icon name="check" /></span>
            <h2>{t("profile.card_account_title")}</h2>
            <p className="muted">{t("profile.card_account_body")}</p>
            <Link className="button secondary" href="/workspace/" prefetch={false}>
              {t("catalog.open_workspace")} <Icon name="arrow" />
            </Link>
          </article>
        )}
      </div>

      <section className="panel profile-summary" aria-label={t("profile.summary_aria")}>
        <dl className="workspace-summary-metrics">
          <div>
            <dt>{t("profile.metric_checks")}</dt>
            <dd>{vaultKeys.length}</dd>
          </div>
          <div>
            <dt>{t("profile.metric_bundles")}</dt>
            <dd>{bundleCount}</dd>
          </div>
          <div>
            <dt>{t("profile.metric_telemetry")}</dt>
            <dd>{t("profile.metric_none")}</dd>
          </div>
        </dl>
      </section>

      <section className="panel profile-vault" aria-labelledby="profile-vault-heading">
        <div className="checker-header">
          <div>
            <h2 id="profile-vault-heading">{t("profile.vault_heading")}</h2>
            <p className="muted">{t("profile.vault_subtitle")}</p>
          </div>
          {vaultKeys.length > 0 && (
            confirmClearAll ? (
              <div className="actions">
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    void clearVault()
                      .then(async () => {
                        setConfirmClearAll(false);
                        setConfirmDeleteKey(null);
                        setStatus(t("profile.cleared_all"));
                        await refreshLocal();
                      })
                      .catch(() => {
                        setConfirmClearAll(false);
                        setStatus(t("profile.clear_failed"));
                      });
                  }}
                >
                  {t("profile.confirm_clear")}
                </button>
                <button type="button" className="secondary" onClick={() => setConfirmClearAll(false)}>
                  {t("profile.cancel")}
                </button>
              </div>
            ) : (
              <button type="button" className="secondary" onClick={() => { setConfirmDeleteKey(null); setConfirmClearAll(true); }}>
                {t("profile.clear_vault")}
              </button>
            )
          )}
        </div>
        {status && <p className="checker-message" role="status">{status}</p>}
        {vaultKeys.length === 0 ? (
          <p className="muted">{t("profile.vault_empty")}</p>
        ) : (
          <ul className="workspace-imports">
            {vaultKeys.map((key) => (
              <li key={key}>
                <span><strong>{key}</strong><small className="muted"> · {t("profile.encrypted_locally")}</small></span>
                {confirmDeleteKey === key ? (
                  <div className="actions">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        void deleteVaultEnvelope(key)
                          .then(async () => {
                            setConfirmDeleteKey(null);
                            setStatus(t("profile.removed_check").replace("{key}", key));
                            await refreshLocal();
                          })
                          .catch(() => {
                            setConfirmDeleteKey(null);
                            setStatus(t("profile.remove_failed").replace("{key}", key));
                          });
                      }}
                    >
                      {t("profile.confirm_delete")}
                    </button>
                    <button type="button" className="secondary" onClick={() => setConfirmDeleteKey(null)}>
                      {t("profile.cancel")}
                    </button>
                  </div>
                ) : (
                  <button type="button" className="secondary" onClick={() => { setConfirmClearAll(false); setConfirmDeleteKey(key); }}>
                    {t("profile.delete")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <RegionalBundlePanel />
    </main>
  );
}
