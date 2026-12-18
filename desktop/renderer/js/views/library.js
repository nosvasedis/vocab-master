/* Library — everything the teacher has made: worksheet units, unit tests and practice sets (and read-aloud
 * dictations made before Practice replaced them: they can still be shown on the projector or deleted), with tabs,
 * search, a class filter, open / delete, and backup & restore of all of it. Opening and deleting go through
 * js/made.js, so the maker that has an item open is told at once. */
import { CLASS_PROFILES, getAllSavedSessions } from "../../app.js";
import { $, esc, icon, plural, toast, timeAgo } from "../ui.js";
import { emit, on, LEVEL_COLORS } from "../state.js";
import { actions } from "../actions.js";
import { readJSON, writeJSON } from "../bridge.js";
import { recentDocs, openMade, deleteMade, reconcile, SAVES_KEY, DOCS_KEY } from "../made.js";
import { SKILLS, DICTATION_STYLES } from "../../studio/tasks.js";
import { openProjector } from "./projector.js";
import { wsSheetsOf } from "../../studio/worksheet-tasks.js";

const KINDS = [
  ["all", "Everything", "library"],
  ["unit", "Worksheets", "file"],
  ["test", "Tests", "clipboard"],
  ["practice", "Practice", "target"],
];
// Read-aloud dictation was retired (Practice took its place); its tab shows only while old ones are kept.
const OLD = ["dictation", "Old dictations", "mic"];
let kind = "all";
let layout = "grid";

export function initLibrary() {
  $("libSearch").addEventListener("input", renderLibrary);
  $("libLevel").addEventListener("change", renderLibrary);
  $("libSort")?.addEventListener("change", renderLibrary);
  $("btnLibNew")?.addEventListener("click", () => actions.go("setup"));
  $("libViewSeg")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-lib-view]");
    if (!b) return;
    layout = b.dataset.libView;
    $("libViewSeg").querySelectorAll("[data-lib-view]").forEach((el) => {
      const on = el.dataset.libView === layout;
      el.classList.toggle("on", on);
      el.setAttribute("aria-pressed", String(on));
    });
    $("libraryGrid").classList.toggle("is-list", layout === "list");
  });
  $("libTabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lib-kind]");
    if (!b) return;
    kind = b.dataset.libKind;
    renderLibrary();
  });
  $("btnBackup").addEventListener("click", exportBackup);
  $("btnRestore").addEventListener("click", () => $("restoreInput").click());
  $("restoreInput").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) importBackup(f);
    e.target.value = "";
  });
  $("libraryGrid").addEventListener("click", (e) => {
    if (e.target.closest("[data-lib-reset]")) {
      kind = "all";
      $("libSearch").value = "";
      $("libLevel").value = "";
      if ($("libSort")) $("libSort").value = "newest";
      renderLibrary();
      return;
    }
    const card = e.target.closest("[data-id]");
    const btn = e.target.closest("[data-act]");
    if (!card || !btn) return;
    const { id, type } = card.dataset;
    if (btn.dataset.act === "open") openMade(type, id);
    if (btn.dataset.act === "play") actions.playPractice?.(id);
    if (btn.dataset.act === "practise") {
      const it = allItems().find((x) => x.type === type && x.id === id);
      if (it) actions.startPractice?.({ levelId: it.level, words: practiceWordsOf(it), title: `${it.title} · Practice` });
    }
    if (btn.dataset.act === "words") openMade("unit", id, { view: "words" });
    if (btn.dataset.act === "delete") deleteMade(type, id);
    if (btn.dataset.act === "project") {
      const item = allItems().find((x) => x.type === type && x.id === id)?.raw;
      if (item) openProjector({ kind: type, id, item });
    }
  });
  on("library", () => { renderLibrary(); updateLibraryCount(); });
}

/** " · Dictation only" / " · Lingo Launcher only" for a unit made with one of the two sheets. */
function oneSheet(data) {
  const sheets = wsSheetsOf(data);
  return sheets.length === 1 ? ` · ${sheets[0] === "dictation" ? "Dictation" : "Lingo Launcher"} only` : "";
}

/** Everything saved, newest first: { type, id, savedAt, level, title, sub, words, raw }. */
function allItems() {
  const units = (getAllSavedSessions() || []).map((s) => ({
    type: "unit", id: s.id, savedAt: s.savedAt, level: s.profileId, title: s.label, raw: s,
    sub: `${CLASS_PROFILES[s.profileId]?.label || s.profileId || ""} · Group ${s.data?.meta?.teachingGroup || 1}${s.pageRange ? ` · p. ${s.pageRange}` : ""}${oneSheet(s.data)}`,
    words: (s.data?.lingoLauncher?.vocabulary || []).map((v) => v.english).filter(Boolean),
  }));
  const docs = recentDocs().map((d) => ({
    type: ["dictation", "practice"].includes(d.kind) ? d.kind : "test", id: d.id, savedAt: d.savedAt || d.createdAt, level: d.meta?.classProfile, raw: d,
    title: d.kind === "dictation" ? `${DICTATION_STYLES[d.sections?.[0]?.style]?.label || "Read-aloud"} dictation` : d.meta?.title || (d.kind === "practice" ? "Practice set" : "Test"),
    sub: `${CLASS_PROFILES[d.meta?.classProfile]?.label || ""} · Group ${d.meta?.teachingGroup || 1}${d.meta?.label || d.meta?.subtitle ? ` · ${d.meta.label || d.meta.subtitle}` : ""}`,
    words: (d.focusWords || []).map((w) => w.english).filter(Boolean),
  }));
  return [...units, ...docs].sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));
}

/** The words of a unit or a test, with their Greek, for a practice set. */
function practiceWordsOf(it) {
  if (it.type === "unit") return (it.raw.data?.lingoLauncher?.vocabulary || []).filter((v) => v.english).map((v) => ({ english: v.english, greek: v.greek || "" }));
  return (it.raw.focusWords || []).filter((w) => w.english).map((w) => ({ english: w.english, greek: w.greek || "" }));
}

export function updateLibraryCount() {
  const n = (getAllSavedSessions() || []).length + recentDocs().length;
  $("libraryCount").textContent = n;
  $("libraryCount").classList.toggle("hidden", !n);
}

function cardHtml(it, i) {
  const p = CLASS_PROFILES[it.level];
  const base = `class="lib-card" data-id="${esc(it.id)}" data-type="${it.type}" style="--lvl:${LEVEL_COLORS[it.level] || "var(--brand)"};animation-delay:${Math.min(i, 12) * 35}ms"`;
  const kindChip = { unit: [icon("file", "i-xs"), "Worksheet unit"], test: [icon("clipboard", "i-xs"), "Test"], dictation: [icon("mic", "i-xs"), "Read-aloud dictation"], practice: [icon("target", "i-xs"), "Practice"] }[it.type];
  const top = `<div class="lib-top">
      <span class="lc-letter" title="${esc(p?.label || "")}">${esc((p?.label || "?").charAt(0))}</span>
      <div class="lib-title">
        <span class="lib-kind ${it.type}">${kindChip[0]}${kindChip[1]}</span>
        <strong title="${esc(it.title)}">${esc(it.title)}</strong>
        <span class="lib-sub">${esc(it.sub)}</span>
      </div>
    </div>`;
  const words = it.words.length ? `<div class="lib-words">${it.words.slice(0, 7).map((w) => `<span>${esc(w)}</span>`).join("")}${it.words.length > 7 ? `<span data-more>+${it.words.length - 7}</span>` : ""}</div>` : "";
  let meta;
  if (it.type === "unit") {
    meta = `<span>${plural(it.words.length, "word")}</span>`;
  } else if (it.type === "test") {
    const secs = it.raw.sections || [];
    const skills = [...new Set(secs.map((s) => SKILLS[s.skill]?.icon).filter(Boolean))].join(" ");
    meta = `<span>${plural(secs.length, "part")} · ${esc(it.raw.meta?.points || "")} pts</span>${skills ? `<span>${skills}</span>` : ""}${it.raw.versionB ? `<span class="badge">A + B</span>` : ""}`;
  } else if (it.type === "practice") {
    const plays = it.raw.plays?.length || 0;
    meta = `<span>${plural(it.raw.types?.length || 0, "exercise kind")}</span><span>${plays ? `played ${plural(plays, "time")} · best ${it.raw.best || 0}` : "not played yet"}</span>${it.raw.ai ? `<span class="badge">Lingo</span>` : ""}`;
  } else {
    const sec = it.raw.sections?.[0] || {};
    meta = `<span>${plural(sec.sentences?.length || 0, "sentence")}</span><span class="badge" data-tip="Read-aloud dictation was replaced by Practice: show it on the projector, or delete it">Retired</span>`;
  }
  const practise = it.words.length >= 4 ? `<button type="button" class="icon-btn" data-act="practise" data-tip="Practise these words (games and exercises)" aria-label="Practise these words">${icon("target", "i-sm")}</button>` : "";
  const actionsHtml = it.type === "unit"
    ? `<button type="button" class="btn btn-primary btn-sm" data-act="open">${icon("eye", "i-sm")}Open</button><button type="button" class="btn btn-ghost btn-sm" data-act="words" data-tip="Edit the word list">${icon("list", "i-sm")}Words</button>`
    : it.type === "practice" ? `<button type="button" class="btn btn-primary btn-sm" data-act="play">${icon("play", "i-sm")}Play</button><button type="button" class="btn btn-ghost btn-sm" data-act="open" data-tip="Change the words, exercises or players">${icon("sliders", "i-sm")}Change</button>`
      : it.type === "dictation" ? "" : `<button type="button" class="btn btn-primary btn-sm" data-act="open">${icon("eye", "i-sm")}Open</button>`;
  const project = it.type === "practice" ? "" : `<button type="button" class="icon-btn" data-act="project" data-tip="Show it on the projector" aria-label="Show on the projector">${icon("monitor", "i-sm")}</button>`;
  return `<article ${base}>${top}${words}
      <div class="lib-meta">${meta}<span class="lib-when">${icon("clock", "i-xs")}${esc(timeAgo(it.savedAt))}</span></div>
      <div class="lib-actions">${actionsHtml}<span class="spacer"></span>${it.type === "practice" ? "" : practise}${project}<button type="button" class="icon-btn danger" data-act="delete" data-tip="Delete" aria-label="Delete">${icon("trash", "i-sm")}</button></div>
    </article>`;
}

export function renderLibrary() {
  const all = allItems();
  const q = $("libSearch").value.trim().toLowerCase();
  const lvl = $("libLevel").value;
  const sort = $("libSort")?.value || "newest";
  const count = (k) => (k === "all" ? all.length : all.filter((x) => x.type === k).length);
  const summary = $("libSummary");
  if (summary) {
    if (!all.length) {
      summary.textContent = "Every worksheet unit, test and practice set you make is saved here automatically.";
    } else {
      const parts = [
        count("unit") && plural(count("unit"), "worksheet unit"),
        count("test") && plural(count("test"), "test"),
        count("practice") && plural(count("practice"), "practice set"),
        count("dictation") && plural(count("dictation"), "old dictation"),
      ].filter(Boolean);
      const last = all[0]?.savedAt ? ` · last saved ${timeAgo(all[0].savedAt)}` : "";
      summary.textContent = `${parts.join(", ")} on this computer${last}.`;
    }
  }
  if (kind === "dictation" && !count("dictation")) kind = "all";
  $("libTabs").innerHTML = [...KINDS, ...(count("dictation") ? [OLD] : [])].map(([k, label, ico]) => `<button type="button" class="lib-tab${kind === k ? " active" : ""}" data-lib-kind="${k}" aria-pressed="${kind === k}">${icon(ico, "i-sm")}${label}<small>${count(k)}</small></button>`).join("");
  $("libraryGrid").classList.toggle("is-list", layout === "list");
  const list = all.filter((it) => {
    if (kind !== "all" && it.type !== kind) return false;
    if (lvl && it.level !== lvl) return false;
    if (!q) return true;
    return `${it.title} ${it.sub} ${it.words.join(" ")}`.toLowerCase().includes(q);
  });
  if (sort === "oldest") list.sort((a, b) => new Date(a.savedAt || 0) - new Date(b.savedAt || 0));
  else if (sort === "az") list.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base" }));
  const grid = $("libraryGrid");
  if (!all.length) {
    grid.innerHTML = `<div class="empty" style="grid-column:1/-1">
      <div class="lib-empty-art"><img src="./assets/studio/empty-library.png" alt="" loading="lazy" /></div>
      <h3>Your library is empty</h3>
      <p>Every worksheet unit, test and practice set you make is saved here automatically.</p>
      <button type="button" class="btn btn-primary" data-lib-new>${icon("plus", "i-sm")}Create your first unit</button>
    </div>`;
    grid.querySelector("[data-lib-new]").addEventListener("click", () => actions.go("setup"));
    return;
  }
  if (!list.length) {
    grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="empty-art">${icon("search")}</div><h3>Nothing matches</h3><p>Try another search, class or tab.</p><button type="button" class="btn btn-secondary btn-sm" data-lib-reset>${icon("rotate", "i-sm")}Reset filters</button></div>`;
    return;
  }
  grid.innerHTML = list.map(cardHtml).join("");
}

function exportBackup() {
  const sessions = getAllSavedSessions() || [];
  const docs = recentDocs();
  if (!sessions.length && !docs.length) { toast("Nothing to back up yet.", "warn"); return; }
  const blob = new Blob([JSON.stringify({ app: "Vocab Master", version: 4, exportedAt: new Date().toISOString(), sessions, docs }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Vocab-Master-Backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast(`Backing up ${[sessions.length && plural(sessions.length, "unit"), docs.length && plural(docs.length, "test or practice set", "tests and practice sets")].filter(Boolean).join(" and ")}…`, "ok");
}

function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || "{}"));
      const incoming = (Array.isArray(parsed) ? parsed : parsed.sessions || []).filter((s) => s && s.id && s.data && s.form);
      const docs = (Array.isArray(parsed.docs) ? parsed.docs : []).filter((d) => d && d.id && ["test", "dictation", "practice"].includes(d.kind));
      if (!incoming.length && !docs.length) { toast("Nothing to restore in that file.", "error"); return; }
      if (incoming.length) {
        const byId = new Map((getAllSavedSessions() || []).map((s) => [s.id, s]));
        incoming.forEach((s) => byId.set(s.id, s));
        const merged = [...byId.values()].sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));
        localStorage.setItem(SAVES_KEY, JSON.stringify(merged));
      }
      if (docs.length) {
        const byId = new Map((readJSON(DOCS_KEY, []) || []).map((d) => [d.id, d]));
        docs.forEach((d) => byId.set(d.id, d));
        writeJSON(DOCS_KEY, [...byId.values()].sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0)).slice(0, 300));
      }
      reconcile();
      emit("library");
      toast(`Restored ${[incoming.length && plural(incoming.length, "unit"), docs.length && plural(docs.length, "test or practice set", "tests and practice sets")].filter(Boolean).join(" and ")}.`, "ok");
    } catch (err) {
      toast(`That file couldn't be read: ${err.message}`, "error");
    }
  };
  reader.readAsText(file);
}
