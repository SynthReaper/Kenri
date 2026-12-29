"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { triggerBlobDownload } from "../../../lib/download";
import { encodeQrMatrix, qrMatrixToSvgPath } from "../../../lib/qr-encode.mjs";
import type { WasmDecision } from "../../../lib/wasm-engine";
import {
  generateReceiptKeyPair, signEligibilityReceipt, exportReceiptPublicKeyJwk,
} from "../../../../../../packages/consent/receipts.mjs";
import {
  encryptForRecipient, importECDHPublicKeyJwk,
} from "../../../../../../packages/consent/sharing.mjs";
import {
  serializeEligibilityReceipt,
  encodeReceiptFragment,
} from "../../../../../../packages/packet/eligibility_receipt.mjs";
import {
  MANUAL_COPY_HINT_KEY, clearManualCopyHint, createRevisionGuard, tryWriteClipboard,
} from "../../../lib/receipt-capabilities";
import { receiptVerifyUrl } from "../../../lib/caseworker-keys";
import { ReceiptVerifier } from "../../receipt-verifier";
import { useI18n } from "../../locale-provider";

function downloadReceipt(json: string) {
  triggerBlobDownload("kenri-eligibility-receipt.json", "application/json", json);
}

// Two separate flows with progressive disclosure: "Create & share" for the applicant,
// "Verify a receipt" (shared with the standalone /verify/ page) for whoever checks it.
export function EligibilityReceiptPanel({ decision }: { decision?: WasmDecision }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [receiptJson, setReceiptJson] = useState("");
  const [signerKey, setSignerKey] = useState("");
  const [messageKey, setMessageKey] = useState("");
  const [caseworkerKey, setCaseworkerKey] = useState("");
  const [encryptedPayload, setEncryptedPayload] = useState("");
  const [shareMessageKey, setShareMessageKey] = useState("");
  // Text the user must copy by hand when the clipboard API is missing or blocked.
  // A new object per failed attempt, so a repeated failure selects the text again.
  const [manualCopy, setManualCopy] = useState<{ text: string; attempt: number } | null>(null);
  // Drops clipboard results that finish after the receipt changed or a newer copy started.
  const [copyGuard] = useState(createRevisionGuard);
  const manualCopyRef = useRef<HTMLTextAreaElement | null>(null);
  const encryptedFieldRef = useRef<HTMLTextAreaElement | null>(null);
  const encryptRevision = useRef(0);

  useEffect(() => {
    if (!manualCopy) return;
    manualCopyRef.current?.focus();
    manualCopyRef.current?.select();
  }, [manualCopy]);

  const qrPayload = useMemo(() => {
    if (!receiptJson.trim()) return null;
    try {
      const fragment = encodeReceiptFragment(receiptJson);
      // Shared links and QR codes open the standalone verifier, not this program page.
      return receiptVerifyUrl(fragment, typeof window === "undefined" ? null : window.location?.origin);
    } catch {
      return null;
    }
  }, [receiptJson]);

  const qrResult = useMemo(() => {
    if (!qrPayload) return { svg: null, errorKey: "" };
    try {
      const { size, modules } = encodeQrMatrix(qrPayload);
      return { svg: { size, path: qrMatrixToSvgPath(modules) }, errorKey: "" };
    } catch {
      return { svg: null, errorKey: "receipt.qr_too_large" };
    }
  }, [qrPayload]);

  function invalidateEncryptedPayload() {
    encryptRevision.current += 1;
    setEncryptedPayload("");
    setShareMessageKey("");
  }

  function clearManualCopy() {
    copyGuard.invalidate();
    setManualCopy(null);
    setMessageKey(clearManualCopyHint);
  }

  async function copyWithFallback(text: string, successKey: string) {
    const attempt = copyGuard.next();
    const copied = await tryWriteClipboard(text);
    if (!copyGuard.isCurrent(attempt)) return;
    if (copied) {
      setManualCopy(null);
      setMessageKey(successKey);
      return;
    }
    setManualCopy({ text, attempt });
    setMessageKey(MANUAL_COPY_HINT_KEY);
  }

  async function exportReceipt() {
    if (!decision) return;
    setBusy(true);
    setMessageKey("");
    clearManualCopy();
    invalidateEncryptedPayload();
    try {
      // Ephemeral, non-extractable private key stays inside this browser tab.
      // It does NOT make the check an official, issuer-verified determination.
      const pair = await generateReceiptKeyPair();
      const signed = await signEligibilityReceipt(pair.privateKey, decision);
      const publicJwk = await exportReceiptPublicKeyJwk(pair.publicKey);
      const json = serializeEligibilityReceipt(signed, publicJwk);
      setReceiptJson(json);
      setSignerKey(JSON.stringify(publicJwk));
      downloadReceipt(json);
      setMessageKey("receipt.exported_msg");
    } catch {
      setMessageKey("receipt.export_failed");
    } finally {
      setBusy(false);
    }
  }

  async function copyReceipt() {
    await copyWithFallback(receiptJson, "receipt.copied_msg");
  }

  async function copyFragmentLink() {
    if (!qrPayload) return;
    await copyWithFallback(qrPayload, "receipt.fragment_copied");
  }

  async function encryptForCaseworker() {
    const revision = ++encryptRevision.current;
    setBusy(true);
    setShareMessageKey("");
    setEncryptedPayload("");
    try {
      const trimmed = caseworkerKey.trim();
      if (!trimmed) {
        setShareMessageKey("receipt.caseworker_key_missing");
        return;
      }
      const jwk = JSON.parse(trimmed) as JsonWebKey;
      const recipientKey = await importECDHPublicKeyJwk(jwk);
      const source = receiptJson.trim()
        ? JSON.parse(receiptJson)
        : await (async () => {
          if (!decision) {
            throw new Error("No decision available to sign");
          }
          const pair = await generateReceiptKeyPair();
          const signed = await signEligibilityReceipt(pair.privateKey, decision);
          const publicJwk = await exportReceiptPublicKeyJwk(pair.publicKey);
          const json = serializeEligibilityReceipt(signed, publicJwk);
          if (revision === encryptRevision.current) {
            setReceiptJson(json);
            setSignerKey(JSON.stringify(publicJwk));
          }
          return JSON.parse(json);
        })();
      const envelope = await encryptForRecipient(recipientKey, source);
      if (revision !== encryptRevision.current) {
        return;
      }
      setEncryptedPayload(JSON.stringify(envelope, null, 2));
      setShareMessageKey("receipt.encrypted_ok");
    } catch {
      if (revision !== encryptRevision.current) {
        return;
      }
      setShareMessageKey("receipt.encrypt_failed");
    } finally {
      setBusy(false);
    }
  }

  async function copyEncrypted() {
    if (await tryWriteClipboard(encryptedPayload)) {
      setShareMessageKey("receipt.encrypted_copied");
      return;
    }
    // The encrypted payload is already shown in a read-only field; select it for a manual copy.
    setShareMessageKey("receipt.copy_failed");
    encryptedFieldRef.current?.focus();
    encryptedFieldRef.current?.select();
  }

  function downloadEncrypted() {
    triggerBlobDownload("kenri-encrypted-receipt.json", "application/json", encryptedPayload);
  }

  return (
    <details className="panel" open={panelOpen} onToggle={(event) => setPanelOpen(event.currentTarget.open)}>
      <summary>{t("receipt.summary")}</summary>
      <p className="muted">{t("receipt.description")}</p>
      <details className="receipt-section">
        <summary>{t("receipt.create_heading")}</summary>
        <div className="actions">
          <button type="button" className="secondary" disabled={busy || !decision} onClick={() => void exportReceipt()}>{t("receipt.export")}</button>
          <button type="button" className="secondary" disabled={!receiptJson || busy} onClick={() => void copyReceipt()}>{t("receipt.copy_qr")}</button>
          <button type="button" className="secondary" disabled={!qrPayload || busy} onClick={() => void copyFragmentLink()}>{t("receipt.copy_fragment")}</button>
        </div>
        {qrResult.svg && (
          <div className="qr-preview">
            <p className="muted">{t("receipt.qr_heading")}</p>
            <svg
              role="img"
              aria-label={t("receipt.qr_alt")}
              width={192}
              height={192}
              viewBox={`-4 -4 ${qrResult.svg.size + 8} ${qrResult.svg.size + 8}`}
              shapeRendering="crispEdges"
            >
              <rect x={-4} y={-4} width={qrResult.svg.size + 8} height={qrResult.svg.size + 8} fill="#ffffff" />
              <path d={qrResult.svg.path} fill="#000000" />
            </svg>
          </div>
        )}
        {qrResult.errorKey && (
          <p className="muted" role="status">{t(qrResult.errorKey)}</p>
        )}
        {signerKey && (
          <details>
            <summary>{t("receipt.view_key")}</summary>
            <p className="muted">{t("receipt.verify_key_note")}</p>
            <textarea aria-label={t("receipt.view_key")} readOnly value={signerKey} rows={3} />
          </details>
        )}
        <p role="status">{messageKey ? t(messageKey) : ""}</p>
        {manualCopy && (
          <label className="question">
            {t("receipt.copy_manual_label")}
            <textarea
              ref={manualCopyRef}
              readOnly
              value={manualCopy.text}
              rows={4}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
        )}
        <h3>{t("receipt.encrypt_heading")}</h3>
        <p className="muted">{t("receipt.encrypt_description")}</p>
        <label className="question">
          {t("receipt.caseworker_key_label")}
          <textarea
            value={caseworkerKey}
            onChange={(event) => {
              setCaseworkerKey(event.target.value);
              invalidateEncryptedPayload();
            }}
            rows={3}
            autoComplete="off"
          />
        </label>
        <div className="actions">
          <button type="button" className="secondary" disabled={busy || !caseworkerKey.trim() || (!receiptJson.trim() && !decision)} onClick={() => void encryptForCaseworker()}>
            {t("receipt.encrypt_button")}
          </button>
          <button type="button" className="secondary" disabled={!encryptedPayload || busy} onClick={() => void copyEncrypted()}>
            {t("receipt.copy_encrypted")}
          </button>
          <button type="button" className="secondary" disabled={!encryptedPayload || busy} onClick={downloadEncrypted}>
            {t("receipt.download_encrypted")}
          </button>
        </div>
        {encryptedPayload && (
          <label className="question">
            {t("receipt.encrypted_label")}
            <textarea ref={encryptedFieldRef} aria-label={t("receipt.encrypted_label")} readOnly value={encryptedPayload} rows={6} />
          </label>
        )}
        <p role="status">{shareMessageKey ? t(shareMessageKey) : ""}</p>
      </details>
      <details className="receipt-section" open={verifyOpen} onToggle={(event) => setVerifyOpen(event.currentTarget.open)}>
        <summary>{t("receipt.verify_section")}</summary>
        <p className="muted">
          <Link href="/verify/" prefetch={false}>{t("receipt.open_verify_page")}</Link>
        </p>
        <ReceiptVerifier onFragmentLoaded={() => { setPanelOpen(true); setVerifyOpen(true); }} />
      </details>
    </details>
  );
}
