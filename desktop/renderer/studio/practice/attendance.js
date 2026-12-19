/** Legacy sets used [] for the whole roster; new sets also record the selection mode. */
export function attendance(who = {}) {
  const ids = Array.isArray(who.ids) ? who.ids : [];
  return { ids, attendance: who.attendance === "picked" || (who.attendance !== "all" && ids.length) ? "picked" : "all" };
}
export function presentIds(who, cls) {
  const selection = attendance(who), picked = new Set(selection.ids);
  return (cls?.players || []).map((p) => p.id).filter((id) => selection.attendance === "all" || picked.has(id));
}
export function attendanceIssue(who, cls) {
  if (!["players", "teams"].includes(who.mode)) return "";
  const n = presentIds(who, cls).length;
  if (!n) return "Choose at least one child who is here, or switch to Whole class.";
  return who.mode === "teams" && n < 2 ? "Choose at least two children for Teams, or switch to Take turns." : "";
}
