/* Practice — where everything is kept.
 *  • Practice sets: in the Library with the tests (vm_studio_docs_v1, kind "practice"; js/made.js) — they sync.
 *  • Children and teams: the Lingo Arcade's classes (vm_classes), so the same names, animals and team crests are
 *    used in both. A class can be tied to a level (cls.levelId) so the right one comes up first.
 *  • Each child's progress (experience, trophies, the words they know): vm_practice_progress_v1, one field per
 *    player id (no names) — it syncs. "class:<id>" is the whole class's record.
 *  • History of the rounds played (names and scores): vm_practice_history_v1, this computer only, like the game
 *    results; each round is also kept with the game results (vm_game_results_v1), which Today's teaching reads. */
import { readJSON, writeJSON } from "../bridge.js";
import { cleanRecord } from "../../studio/practice/score.js";
import { recentDocs, saveDoc, findMade } from "../made.js";

export const PROGRESS_KEY = "vm_practice_progress_v1";
export const HISTORY_KEY = "vm_practice_history_v1";
export const PREFS_KEY = "vm_practice_prefs_v1";
export const SOURCE_KEY = "vm_practice_source_v1";
const HISTORY_MAX = 200;

/* ── Classes (shared with the Arcade) ── */
export function loadClasses() {
  const list = readJSON("vm_classes", []);
  return Array.isArray(list) ? list.filter((c) => c && c.id && Array.isArray(c.players)) : [];
}
export function saveClasses(list) { writeJSON("vm_classes", list); }
export function saveClass(cls) {
  const list = loadClasses();
  const i = list.findIndex((c) => c.id === cls.id);
  if (i >= 0) list[i] = cls; else list.push(cls);
  saveClasses(list);
  return cls;
}
export function deleteClass(id) { saveClasses(loadClasses().filter((c) => c.id !== id)); }
/** The class to show first for a level: the one tied to it, else the one used last, else the first. */
export function classFor(levelId, lastId = "") {
  const list = loadClasses();
  return list.find((c) => c.levelId === levelId && c.id === lastId) || list.find((c) => c.levelId === levelId) || list.find((c) => c.id === lastId) || list[0] || null;
}

/* ── Progress ── */
export function allProgress() {
  const v = readJSON(PROGRESS_KEY, {});
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
export const progressOf = (id) => cleanRecord(allProgress()[id]);
export function saveProgress(id, record) {
  const all = allProgress();
  all[id] = record;
  writeJSON(PROGRESS_KEY, all);
}
export const classRecordId = (classId) => `class:${classId || "guest"}`;

/* ── History ── */
export function history() {
  const v = readJSON(HISTORY_KEY, []);
  return Array.isArray(v) ? v.filter((h) => h && h.id) : [];
}
export function addHistory(entry) {
  writeJSON(HISTORY_KEY, [entry, ...history().filter((h) => h.id !== entry.id)].slice(0, HISTORY_MAX));
}
export function removeHistory(id) { writeJSON(HISTORY_KEY, history().filter((h) => h.id !== id)); }

/* ── Sets (in the Library) ── */
export const practiceSets = () => recentDocs("practice");
export const findSet = (id) => findMade("practice", id);
export function saveSet(set) { return saveDoc(set); }
/** A play of a set: kept on the set (its best score and when it was played, for class memory). */
export function notePlay(setId, play) {
  const set = findSet(setId);
  if (!set) return;
  const plays = [...(set.plays || []), play].slice(-30);
  saveDoc({ ...set, plays, best: Math.max(set.best || 0, play.score || 0) });
}

/* ── Settings ── */
export const loadPrefs = () => readJSON(PREFS_KEY, {}) || {};
export function savePrefs(patch) { writeJSON(PREFS_KEY, { ...loadPrefs(), ...patch }); }
