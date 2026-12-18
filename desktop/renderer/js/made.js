/* What the teacher made — worksheet units, tests and practice sets (and read-aloud dictations kept from before
 * Practice replaced them) — and the one way to open, close and delete them. Each maker (Worksheets, Test Maker,
 * Practice) tells this module what it has open; the
 * Library, Home, the makers' own lists and account sync all go through here. So a deleted item is closed
 * in its maker at once, is never saved back by a late edit, and can be brought back with Undo. */
import { getAllSavedSessions, deleteSavedSession } from "../app.js";
import { readJSON, writeJSON } from "./bridge.js";
import { state, emit } from "./state.js";
import { actions } from "./actions.js";
import { toast, confirmDialog, icon, esc, hasOpenDialog } from "./ui.js";

export const SAVES_KEY = "lingo_maker_saves";
export const DOCS_KEY = "vm_studio_docs_v1";
const OPEN_KEY = "vm_open_docs_v1";
const MAX_DOCS = 300;

export const KIND_NAME = { unit: "worksheet unit", test: "test", practice: "practice set", dictation: "dictation" };
/** The screen each kind opens on, and the screens that belong to its maker. */
const HOME_VIEW = { unit: "preview", test: "tests", practice: "practice" };
export const MAKER_VIEWS = { unit: ["setup", "words", "exercises", "preview"], test: ["tests"], practice: ["practice"] };

/**
 * kind → { openId(): string|null, open(id): boolean, close(reason): void, reveal?(), busy?(): boolean, unsaved?(): boolean,
 *          enter?(keep): void, precious?(): boolean, edited?(): boolean, discard?(): void }
 * open() only loads the item into the maker (no navigation); reveal() shows the open item's paper again;
 * close() empties the maker (the item stays saved). enter(keep): the teacher came into the maker from another
 * screen — its start screen, unless keep (an item was just opened there, or Lingo is writing). precious(): work
 * that is not saved anywhere (a word list, tuned parts) that Close would throw away. edited(): the open (saved) item
 * has changes that are not in the Library yet (new words or exercises the sheets weren't remade with). discard(): end the making
 * (the draft goes) and show the start screen.
 */
const makers = {};
/** Ids deleted in this run: a late save (an AI reply that lands after the delete) must not bring them back. */
const deleted = new Set();

export function registerMaker(kind, api) { makers[kind] = api; }
export const openId = (kind) => makers[kind]?.openId() || null;
export const isOpen = (kind, id) => !!id && openId(kind) === id;
/** The item a maker has open as it is now (its own copy when it says, else the saved one), or null. */
export const openItem = (kind) => makers[kind]?.current?.() || findMade(kind, openId(kind));

/* ── Tests and practice sets (synced item by item, js/sync/registry.js) ── */
export function recentDocs(kind) {
  return (readJSON(DOCS_KEY, []) || []).filter((d) => d && (!kind || d.kind === kind));
}
export function saveDoc(doc) {
  if (!doc?.id) return false;
  const saved = recentDocs();
  const all = saved.filter((d) => d.id !== doc.id);
  // Deleted (and not put back by Undo or a restored backup): a late save doesn't bring it back.
  if (deleted.has(doc.id) && all.length === saved.length) return false;
  all.unshift({ ...doc, savedAt: new Date().toISOString() });
  // Everything made is kept (the Library lists it); only the very oldest go past 300.
  writeJSON(DOCS_KEY, all.slice(0, MAX_DOCS));
  return true;
}
function removeDoc(id) { writeJSON(DOCS_KEY, recentDocs().filter((d) => d.id !== id)); }
function putBackDoc(doc) {
  const all = [doc, ...recentDocs().filter((d) => d.id !== doc.id)];
  writeJSON(DOCS_KEY, all.sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0)).slice(0, MAX_DOCS));
}
function putBackUnit(unit) {
  const all = [unit, ...(getAllSavedSessions() || []).filter((s) => s.id !== unit.id)];
  localStorage.setItem(SAVES_KEY, JSON.stringify(all.sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0))));
}

export function findMade(kind, id) {
  if (!id) return null;
  if (kind === "unit") return (getAllSavedSessions() || []).find((s) => s.id === id) || null;
  return recentDocs(kind).find((d) => d.id === id) || null;
}

/* ── The open test / dictation survives a restart, like the open worksheet unit (state.sessionId) ── */
export function rememberOpen(kind, id) {
  const o = { ...(readJSON(OPEN_KEY, {}) || {}) };
  if (id) o[kind] = id; else delete o[kind];
  writeJSON(OPEN_KEY, o);
}
export const rememberedOpen = (kind) => (readJSON(OPEN_KEY, {}) || {})[kind] || null;

/** What a card calls an item: its title, or the kind. */
export function madeTitle(kind, item) {
  if (!item) return KIND_NAME[kind];
  if (kind === "unit") return item.label || "Worksheet unit";
  return item.meta?.title || (kind === "test" ? "Test" : kind === "practice" ? "Practice set" : "Read-aloud dictation");
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const busyNow = (kind) => {
  if (!makers[kind]?.busy?.()) return false;
  toast("Lingo is still writing — please wait a moment.", "warn");
  return true;
};

/** Open a saved item in its maker and go there. */
export async function openMade(kind, id, { view = HOME_VIEW[kind], quiet = false } = {}) {
  const item = findMade(kind, id);
  if (!item) {
    toast(`That ${KIND_NAME[kind]} isn’t in your library any more.`, "warn");
    reconcile();
    emit("library");
    return false;
  }
  const m = makers[kind];
  if (!m) return false;
  if (!isOpen(kind, id)) {
    if (busyNow(kind)) return false;
    if (m.unsaved?.()) {
      const ok = await confirmDialog({
        title: `Open “${madeTitle(kind, item)}”?`,
        body: "The word list you are working on hasn’t been turned into worksheets yet, so it isn’t in your library.",
        okLabel: "Open it", tone: "brand", iconName: "file",
      });
      if (!ok) return false;
    }
    if (!m.open(id)) { toast(`That ${KIND_NAME[kind]} couldn’t be opened.`, "error"); return false; }
    if (!quiet) toast(`Opened “${madeTitle(kind, item)}”.`, "ok", { ms: 2200 });
  } else m.reveal?.();
  holdMaker(kind);
  actions.go(view, { force: true });
  emit("library");
  return true;
}

/**
 * There is no "open / closed" for the teacher to think about: what a maker shows is open while the teacher works in
 * it, and leaving the maker's screens closes it (it is saved, in the Library). Opening it again opens it. Called on
 * every screen change; a maker still writing (an AI reply on its way) keeps its item until the teacher comes back.
 */
export function leaveView(from, to) {
  let changed = false;
  for (const [kind, views] of Object.entries(MAKER_VIEWS)) {
    // Changes not in the Library yet keep the item open too: the start screen offers to continue it.
    if (!views.includes(from) || views.includes(to) || !openId(kind) || makers[kind]?.busy?.() || makers[kind]?.edited?.()) continue;
    makers[kind].close("left");
    changed = true;
  }
  if (changed) emit("library");
}

/* ── Start screens and Close ──
 * Every maker opens on a start screen when the teacher comes to it from another screen; an item opened from the
 * Library or Home, a plan from the assistant, or Lingo still writing go straight to the maker instead. */
const held = new Set();
/** The next time the teacher comes into this maker, show the maker (an item was just opened there), not its start screen. */
export function holdMaker(kind) { held.add(kind); }
/** Called by the shell when the screen changes to one of a maker's screens. */
export function enterMaker(kind, fromOutside) {
  const keep = held.delete(kind);
  if (!fromOutside) return;
  makers[kind]?.enter?.(keep || !!makers[kind]?.busy?.());
}

/** A maker's "draft": that the teacher is making one (and on which step), kept across restarts. */
const DRAFT_KEY = "vm_maker_drafts_v1";
export function markDraft(kind, step) {
  const all = { ...(readJSON(DRAFT_KEY, {}) || {}) };
  if (step == null) { if (!(kind in all)) return; delete all[kind]; }
  else { if (all[kind]?.step === step) return; all[kind] = { step, at: new Date().toISOString() }; }
  writeJSON(DRAFT_KEY, all);
}
export const draftMark = (kind) => (readJSON(DRAFT_KEY, {}) || {})[kind] || null;

/**
 * The header's Close: ends making this item, whatever step the teacher is on, and shows the maker's start screen.
 * Something saved (open from the Library, or just written) is put away — it stays in the Library, with
 * "Open again". Work that is saved nowhere (a word list, tuned parts) is thrown away only after asking.
 */
export async function closeMaking(kind) {
  const m = makers[kind];
  if (!m || busyNow(kind)) return false;
  const id = openId(kind);
  if (id && m.edited?.()) {
    const ok = await confirmDialog({
      title: `Close this ${KIND_NAME[kind]}?`,
      body: kind === "unit"
        ? "You changed the words or the exercises after these sheets were made. The sheets in your Library don’t have those changes yet, so closing drops them."
        : "You changed parts that haven’t been written again yet. The test in your Library doesn’t have those changes, so closing drops them.",
      okLabel: "Close and drop the changes", cancelLabel: "Keep working", tone: "brand", iconName: "x",
    });
    if (!ok) return false;
  }
  if (!id && m.precious?.()) {
    const ok = await confirmDialog({
      title: `Close this ${KIND_NAME[kind]}?`,
      body: kind === "unit"
        ? "These words haven’t been turned into worksheets yet, so they aren’t in your library. Closing clears them."
        : `It hasn’t been written yet, so it isn’t in your library. Closing clears what you set up for it.`,
      okLabel: "Close it", cancelLabel: "Keep working", tone: "brand", iconName: "x",
    });
    if (!ok) return false;
  }
  if (id) closeMade(kind);
  m.discard?.();
  return true;
}

/** Close what a maker has open (Ctrl+N / New unit): it stays in the Library, and the maker starts again. */
export function closeMade(kind) {
  const id = openId(kind);
  if (!id || busyNow(kind)) return false;
  const title = madeTitle(kind, findMade(kind, id));
  makers[kind].close("closed");
  emit("library");
  toast(`Closed “${title}” — it is in your Library.`, "info", { ms: 4200, actions: [{ label: "Open again", run: () => openMade(kind, id, { quiet: true }) }] });
  return true;
}

/**
 * Delete a saved item, wherever the teacher asked from. If it is open, its maker is emptied first.
 * Undo puts it back (and opens it again if it was open).
 */
export async function deleteMade(kind, id, { confirm = true } = {}) {
  const item = findMade(kind, id);
  if (!item) { reconcile(); emit("library"); return false; }
  const wasOpen = isOpen(kind, id);
  if (wasOpen && busyNow(kind)) return false;
  const what = KIND_NAME[kind];
  if (confirm) {
    const ok = await confirmDialog({
      title: `Delete this ${what}?`,
      body: `“${madeTitle(kind, item)}” will be removed from your library${wasOpen ? " and closed" : ""}.`,
      okLabel: `Delete ${what}`,
    });
    if (!ok) return false;
  }
  deleted.add(id);
  if (wasOpen) makers[kind].close("deleted");
  if (kind === "unit") deleteSavedSession(id); else removeDoc(id);
  emit("library");
  toast(`${cap(what)} deleted.`, "info", { ms: 6000, actions: [{ label: "Undo", run: () => undoDelete(kind, item, wasOpen) }] });
  return true;
}

function undoDelete(kind, item, reopen) {
  deleted.delete(item.id);
  if (kind === "unit") putBackUnit(item); else putBackDoc(item);
  // Bring it back into its maker only when that maker hasn't moved on to something else meanwhile.
  if (reopen && !openId(kind) && !makers[kind]?.busy?.() && makers[kind]?.open(item.id)) {
    if (MAKER_VIEWS[kind].includes(state.view)) actions.go(HOME_VIEW[kind], { force: true });
  }
  emit("library");
  toast(`“${madeTitle(kind, item)}” is back.`, "ok", { ms: 2400 });
}

/** A maker whose open item is no longer saved (deleted on another computer, a restore…) is emptied. */
export function reconcile({ remote = false, changed = {} } = {}) {
  let closed = 0;
  for (const kind of Object.keys(makers)) {
    const id = openId(kind);
    if (!id) continue;
    const key = kind === "unit" ? SAVES_KEY : DOCS_KEY;
    if (findMade(kind, id)) {
      // Changed on another computer: the maker shows that version now (later when Lingo is still writing here).
      if (remote && (changed[key] || []).includes(id)) reloadOpen(kind, id);
      continue;
    }
    if (makers[kind].busy?.()) continue;
    makers[kind].close("gone");
    closed++;
    if (remote) toast(`The open ${KIND_NAME[kind]} was deleted on another computer, so it was closed.`, "info", { ms: 5000 });
  }
  return closed;
}

/** Waiting reloads, kind → id: an item that changed elsewhere while its maker was busy. */
const waiting = {};
function reloadOpen(kind, id) {
  const m = makers[kind];
  if (!m?.reload || openId(kind) !== id) { delete waiting[kind]; return; }
  // Lingo writing, or an editor open on its paper: after that (what wins is then in the library, and is shown).
  const later = () => m.busy?.() || hasOpenDialog();
  if (later()) {
    if (waiting[kind] === id) return;
    waiting[kind] = id;
    const retry = () => { if (waiting[kind] !== id) return; if (later()) { setTimeout(retry, 1500); return; } delete waiting[kind]; reloadOpen(kind, id); };
    setTimeout(retry, 1500);
    return;
  }
  delete waiting[kind];
  if (m.reload(id)) toast(`This ${KIND_NAME[kind]} was changed on another computer — you see the new version.`, "info", { ms: 4500 });
}

/**
 * The right end of a maker's header, the same in all three makers.
 * Something open: "Saved" (it is in the Library; every change is kept), Delete, and Close (puts it away —
 * it stays in the Library — and the maker starts again from Step 1).
 * Nothing open but work in progress (draft: a Worksheets word list not yet made into sheets): Start over.
 * The tips open downwards: above, the top bar would cover them.
 */
export function makerActsHtml(kind, { open, draft = false }) {
  const what = KIND_NAME[kind];
  const close = (tip) => `<button type="button" class="btn btn-ghost btn-sm mk-close" data-mk-close data-tip="${tip}" data-tip-pos="bottom-end" aria-label="Close this ${what}">${icon("x", "i-sm")}<span>Close</span></button>`;
  if (open) {
    return `<span class="mk-saved" data-tip="Saved in your Library — every change is kept" data-tip-pos="bottom">${icon("check", "i-xs")}<span>Saved</span></span>
    <button type="button" class="icon-btn sm danger mk-del" data-mk-del data-tip="Delete this ${what}" data-tip-pos="bottom-end" aria-label="Delete this ${what}">${icon("trash", "i-sm")}</button>
    ${close(`Close this ${what} and go back to the start — it stays in your Library`)}`;
  }
  return close(draft ? `Stop making this ${what} and go back to the start — what you set up is cleared` : `Stop making this ${what} and go back to the start`);
}
