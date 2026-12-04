// Client-side printable/PDF-ready packet summary generator (#61).
export function buildPrintablePacket(decision, mappedForm) {
  return {
    title: `Kenri Application Packet — ${decision.scheme_id}`,
    decisionDigest: decision.decision_digest,
    outcome: decision.outcome,
    fields: mappedForm?.fields || {},
    verifyItems: decision.verify || [],
  };
}
