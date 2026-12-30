// Tolerant loaders for content/writing/*.json (v1–v3+). Accepts a bare array or an object wrapping one
// (lines / entries / barks / codex / items / data), skips malformed entries, dedupes ids (last wins),
// lower-cases speakers/triggers, and keeps unknown fields. Missing files simply yield no lines.
export interface WritingLine { id: string; text: string; speaker?: string; trigger?: string; type?: string; sourceRef?: string; [k: string]: unknown }
export function normalizeWriting(raw: unknown, label = 'writing'): { lines: WritingLine[]; warnings: string[] } {
  const warnings: string[] = []; let arr: unknown = raw;
  if (arr && !Array.isArray(arr) && typeof arr === 'object') { const o = arr as Record<string, unknown>; arr = o.lines ?? o.entries ?? o.barks ?? o.codex ?? o.items ?? o.data ?? Object.values(o).find(Array.isArray); }
  if (!Array.isArray(arr)) return { lines: [], warnings: [`${label}: no array of entries found`] };
  const byId = new Map<string, WritingLine>();
  arr.forEach((e, i) => {
    if (!e || typeof e !== 'object') { warnings.push(`${label}[${i}]: not an object`); return; }
    const o = e as Record<string, unknown>; const text = typeof o.text === 'string' ? o.text : typeof o.line === 'string' ? o.line : typeof o.body === 'string' ? o.body : null;
    const id = typeof o.id === 'string' ? o.id : null; if (!id || !text) { warnings.push(`${label}[${i}]: missing id or text`); return; }
    const low = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : undefined);
    if (byId.has(id)) warnings.push(`${label}: duplicate id ${id} (last wins)`);
    byId.set(id, { ...o, id, text, speaker: low(o.speaker), trigger: low(o.trigger), type: low(o.type) });
  });
  return { lines: [...byId.values()], warnings };
}
