/* Classes, students and teams — the one store for the whole app (2026-12-18).
   Settings → "Students & teams" edits it; Lingo Arcade (and the Lesson Player's games, and Practice) only read it,
   plus the quick classroom actions (who is away today, shuffle the teams). Records keep the shape the arcade has
   always saved (arcade/players.js newClass), so old classes and their ids carry on:
     { id, name, players: [{ id, name, avatar?, color? }], teamCount, assign: { playerId: teamIndex },
       teamNames: [], teamCrests?: [...], levelId?: "A_SENIOR"… }
   Player ids never change: other stores (Practice progress, turn history) are keyed by them.
   Turn history (vm_turns_v1): { [classId]: { at: { playerId: when they last had a turn }, team: next team to start } },
   so turns stay fair from one game to the next and from one lesson to the next (arcade/players.js createPlay).
   Both keys sync with the account (js/sync/registry.js). DOM-free apart from the change event; tested in Node. */
import { newClass, addPlayers, parseNames, fillTeams, balanceTeams, TEAM_PRESETS } from "../arcade/players.js";

export const ROSTER_KEY = "vm_classes";
export const TURNS_KEY = "vm_turns_v1";
export const CURRENT_KEY = "vm_arcade_class";
/** The class levels a class list can belong to (the ids Settings → My classes uses). */
export const CLASS_LEVELS = [
  { id: "A_SENIOR", label: "A Senior" },
  { id: "B_SENIOR", label: "B Senior" },
  { id: "C_SENIOR", label: "C Senior" },
  { id: "D_SENIOR", label: "D Senior" },
  { id: "E_SENIOR", label: "E Senior" },
];
export const CHANGE_EVENT = "vm-roster-changed";

const storage = () => globalThis.localStorage;
function read(key, fallback) {
  try { const raw = storage()?.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function write(key, value) {
  try { storage()?.setItem(key, JSON.stringify(value)); } catch { /* storage full or unavailable */ }
}
function emit(detail) {
  try { globalThis.dispatchEvent?.(new CustomEvent(CHANGE_EVENT, { detail })); } catch { /* no DOM (tests) */ }
}

const valid = (c) => c && typeof c.id === "string" && Array.isArray(c.players);
/** A stored class, repaired where an older version or a sync left a gap (never changes ids). */
function tidy(c) {
  c.name = String(c.name || "My class").slice(0, 30);
  c.players = c.players.filter((p) => p && p.id && p.name);
  c.teamCount = Math.max(2, Math.min(4, Number(c.teamCount) || 2));
  if (!c.assign || typeof c.assign !== "object") c.assign = {};
  if (!Array.isArray(c.teamNames)) c.teamNames = [];
  if (c.levelId && !CLASS_LEVELS.some((l) => l.id === c.levelId)) delete c.levelId;
  return c;
}

/** Every saved class, in the teacher's order. */
export function loadClasses() {
  const list = read(ROSTER_KEY, []);
  return Array.isArray(list) ? list.filter(valid).map(tidy) : [];
}
export function saveClasses(list, { quiet = false } = {}) {
  write(ROSTER_KEY, list.filter(valid));
  if (!quiet) emit({ key: ROSTER_KEY });
}
export const getClass = (id) => loadClasses().find((c) => c.id === id) || null;
/** Save one class (added at the end when it is new). */
export function saveClass(cls, o) {
  const list = loadClasses();
  const i = list.findIndex((c) => c.id === cls.id);
  if (i >= 0) list[i] = cls; else list.push(cls);
  saveClasses(list, o);
  return cls;
}
/** Apply a scoped change to the latest local/synced record. Never recreate a removed class. */
export function updateClass(id, mutate, options) {
  const list = loadClasses();
  const cls = list.find((c) => c.id === id);
  if (!cls || mutate(cls) === false) return null;
  saveClasses(list, options);
  return cls;
}
export function deleteClass(id) {
  saveClasses(loadClasses().filter((c) => c.id !== id));
  const turns = read(TURNS_KEY, {});
  if (turns && turns[id]) { delete turns[id]; write(TURNS_KEY, turns); }
  if (currentClassId() === id) setCurrentClassId(loadClasses()[0]?.id || "");
}
/** A new class (optionally with names and a level), saved and made the current one. */
export function createClass(name, { names = [], levelId = "" } = {}) {
  const cls = newClass(name || `Class ${loadClasses().length + 1}`, parseNames(Array.isArray(names) ? names.join("\n") : names));
  if (CLASS_LEVELS.some((l) => l.id === levelId)) cls.levelId = levelId;
  fillTeams(cls, cls.players.map((p) => p.id), cls.teamCount);
  saveClass(cls);
  setCurrentClassId(cls.id);
  return cls;
}
/** Add typed or pasted names to a class; new children join the smallest team. Returns the new ids. */
export function addNames(cls, text) {
  const ids = addPlayers(cls, parseNames(text));
  fillTeams(cls, cls.players.map((p) => p.id), cls.teamCount || 2);
  return ids;
}
export function removePlayer(cls, id) {
  cls.players = cls.players.filter((p) => p.id !== id);
  delete cls.assign[id];
}
export function renamePlayer(cls, id, name) {
  const clean = String(name || "").replace(/\s+/g, " ").trim().slice(0, 24);
  const p = cls.players.find((x) => x.id === id);
  if (!p || !clean) return false;
  if (cls.players.some((x) => x.id !== id && x.name.toLowerCase() === clean.toLowerCase())) return false;
  p.name = clean;
  return true;
}
/** 2–4 teams: everyone is spread again, evenly and at random. */
export function setTeamCount(cls, n, rnd) {
  cls.teamCount = Math.max(2, Math.min(4, Number(n) || 2));
  balanceTeams(cls, cls.players.map((p) => p.id), cls.teamCount, rnd);
}
export const shuffleTeams = (cls, ids = null, rnd) => balanceTeams(cls, ids || cls.players.map((p) => p.id), cls.teamCount || 2, rnd);
export const teamName = (cls, i) => cls?.teamNames?.[i] || TEAM_PRESETS[i]?.name || `Team ${i + 1}`;
export const levelLabel = (id) => CLASS_LEVELS.find((l) => l.id === id)?.label || "";

/** The class the games use (the one last chosen in the arcade or in Settings). */
export function currentClassId() {
  try { return storage()?.getItem(CURRENT_KEY) || ""; } catch { return ""; }
}
export function setCurrentClassId(id) {
  try { storage()?.setItem(CURRENT_KEY, id || ""); } catch { /* ignore */ }
}

/* ── Turn history ─────────────────────────────────────────────────── */
function turnsOf(classId) {
  const all = read(TURNS_KEY, {});
  const t = all && typeof all === "object" ? all[classId] : null;
  return { all: all && typeof all === "object" ? all : {}, t: t && typeof t === "object" ? t : {} };
}
/** { playerId: when they last had a turn } for a class. */
export function turnHistory(classId) {
  const { t } = turnsOf(classId);
  return t.at && typeof t.at === "object" ? { ...t.at } : {};
}
/** A child has had a turn (called by the arcade for every turn taken). */
export function recordTurn(classId, playerId, at = Date.now()) {
  if (!classId || !playerId) return;
  const { all, t } = turnsOf(classId);
  all[classId] = { ...t, at: { ...(t.at || {}), [playerId]: at } };
  write(TURNS_KEY, all);
}
/** The team that starts the next game (0 when none yet); each game started moves it on. */
export function nextStartTeam(classId) {
  const n = Number(turnsOf(classId).t.team);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}
export function advanceStartTeam(classId) {
  if (!classId) return;
  const { all, t } = turnsOf(classId);
  all[classId] = { ...t, team: nextStartTeam(classId) + 1 };
  write(TURNS_KEY, all);
}

/**
 * Hear about any change to the classes: saved here, in another window, or arriving by account sync.
 * Returns an unsubscribe function.
 */
export function onRosterChange(fn) {
  const w = globalThis;
  if (!w.addEventListener) return () => {};
  const mine = () => fn();
  const other = (e) => { if (e.key === ROSTER_KEY) fn(); };
  const synced = (e) => { if ((e.detail?.keys || []).includes(ROSTER_KEY)) fn(); };
  w.addEventListener(CHANGE_EVENT, mine);
  w.addEventListener("storage", other);
  w.addEventListener("vm-sync-changed", synced);
  return () => {
    w.removeEventListener(CHANGE_EVENT, mine);
    w.removeEventListener("storage", other);
    w.removeEventListener("vm-sync-changed", synced);
  };
}
