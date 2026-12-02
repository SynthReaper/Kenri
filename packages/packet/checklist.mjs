// Client-side document checklist generator from a Kenri Decision.
export function buildChecklist(decision) {
  const items = (decision.verify || []).map((v) => ({
    id: v.id,
    textKey: v.text_key,
    sourceId: v.source_id,
    clause: v.clause,
    checked: false,
  }));

  const lines = [
    `# Document Checklist: ${decision.scheme_id} (${decision.version})`,
    `Outcome: ${decision.outcome} | As of: ${decision.as_of}`,
    '',
    ...items.map((it) => `- [ ] ${it.textKey} (Source: ${it.sourceId}, Clause ${it.clause})`),
  ];

  return {
    schemeId: decision.scheme_id,
    items,
    markdown: lines.join('\n'),
  };
}
