/* Worksheets from the Agent Bridge joining the saved units (pure: tests run it in Node). */

/** Merges incoming units into the saved ones (newest first). Pure: returns the new list and the ids that came in. */
export function mergeAgentUnits(saved, incoming) {
  const units = (incoming || []).filter((s) => s && /^ws_[\w-]+$/.test(s.id || "") && s.data && s.form);
  const byId = new Map((saved || []).map((s) => [s.id, s]));
  units.forEach((s) => byId.set(s.id, { ...s, savedAt: s.sentAt || s.savedAt }));
  const merged = [...byId.values()].sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));
  return { merged, ids: units.map((s) => s.id), since: units.reduce((m, s) => (s.sentAt && s.sentAt > m ? s.sentAt : m), "") };
}
