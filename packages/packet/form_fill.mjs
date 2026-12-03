// Declarative profile-to-form field mapper (ADR-0007 / §7.3).
export function mapProfileToForm(template, profile, decision) {
  const mapped = {};
  const missing = [];
  for (const [formField, spec] of Object.entries(template.fields || {})) {
    const val = profile?.[spec.from];
    if (val === undefined || val === null || val === '') {
      if (spec.required) missing.push(spec.from);
    } else {
      mapped[formField] = val;
    }
  }
  return {
    schemeId: template.scheme_id,
    decisionDigest: decision?.decision_digest || null,
    fields: mapped,
    missing,
  };
}
