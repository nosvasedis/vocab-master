/* Worksheets Step 1 — "Word families & opposites": what the class learned with the unit's words, like the Test Maker's
 * drawer. Each pair goes into the word's Step 2 field (Family / Opposite / Synonym), so the exercises that use them
 * open up, the smart mix brings one for the class, and Lingo builds those items on them first. No AI here.
 * Mounted into #poolRelations (or the end of #poolCard); it brings no markup of the pool itself. */
import { EXERCISE_LABELS, CLASS_PROFILES } from "../../app.js";
import { $, esc, icon, toast } from "../ui.js";
import { state, emit, on, filledWords, addTaught, removeTaught } from "../state.js";
import { REL_KINDS, parseRelationPair } from "../../studio/word-relations.js";
import { wordListPairs, pairText, relationExercises, taughtCounts } from "../../studio/ws-relations.js";

const ui = { word: "", kind: "derivatives", open: null };
const MAX_LIST = 12;
const KIND_NAME = { derivatives: "Word families", antonyms: "Opposites", synonyms: "Same-meaning words" };

function host() {
  let el = $("poolRelations");
  if (!el) {
    const card = $("poolCard");
    if (!card) return null;
    el = document.createElement("div");
    el.id = "poolRelations";
    card.appendChild(el);
  }
  return el;
}

/** One line per kind: where it goes for this class ("Word formation, Derivative build"), or the class it starts at. */
function routeHtml() {
  const lv = state.profileId;
  const cls = CLASS_PROFILES[lv]?.label || "your class";
  return Object.keys(REL_KINDS).map((k) => {
    const r = relationExercises(k, lv);
    const body = r.fits.length
      ? `${r.fits.map((id) => esc(EXERCISE_LABELS[id] || id)).join(", ")}`
      : `<em>from ${esc(r.later[0]?.range.split("–")[0] || "older classes")}</em> — a stretch for ${esc(cls)}`;
    return `<li class="${r.fits.length ? "" : "later"}"><b>${KIND_NAME[k]}</b><span>${body}</span></li>`;
  }).join("");
}

function render() {
  const el = host();
  if (!el) return;
  const words = filledWords();
  if (!words.length) { el.innerHTML = ""; el._html = ""; return; }
  const pairs = wordListPairs(words, state.rel);
  const mine = pairs.filter((p) => p.mine);
  const list = pairs.filter((p) => !p.mine);
  const counts = taughtCounts(state.rel);
  const taughtN = Object.values(counts).reduce((a, b) => a + b, 0);
  const cur = words.find((w) => w.english.toLowerCase() === ui.word.toLowerCase()) || words[0];
  ui.word = cur.english;
  const kind = REL_KINDS[ui.kind] ? ui.kind : "derivatives";
  const open = ui.open ?? taughtN > 0;
  const chip = (p) => `<span class="word-chip rel${p.mine ? " mine" : ""}" title="${esc(`${REL_KINDS[p.kind].label}${p.mine ? " — your class learned it" : " — in your word list"}`)}"><span>${esc(p.english)}</span><i>${REL_KINDS[p.kind].sign}</i><span>${esc(p.term)}</span>${p.mine ? `<button type="button" class="mk-own-x" data-rel-del data-w="${esc(p.english)}" data-k="${p.kind}" data-t="${esc(p.term)}" aria-label="Remove ${esc(p.term)}">${icon("x", "i-xs")}</button>` : ""}</span>`;
  const html = `<details class="mk-drawer ws-own ws-rel" id="wsRelations"${open ? " open" : ""}>
    <summary class="mk-drawer-sum"><span class="mk-drawer-ico">${icon("layers", "i-xs")}</span><span>Word families &amp; opposites</span><span class="mk-drawer-badge${taughtN ? " has" : ""}">${taughtN ? `${taughtN} your class learned` : pairs.length ? `${pairs.length} in the list` : "Optional"}</span>${icon("chevron-right", "i-xs mk-drawer-chev")}</summary>
    <div class="mk-drawer-body mk-own mk-rel">
      <div class="mk-own-head"><small>Add the families, opposites and same-meaning words your class learned with these words. They go into the word list (Step 2), the exercises that use them come first in Lingo’s mix, and Lingo builds those items on them first.</small></div>
      <ul class="ws-rel-route" aria-label="Where they are used for this class">${routeHtml()}</ul>
      <div class="mk-own-row mk-rel-row">
        <select class="select sm" data-rel-word aria-label="Word">${words.map((w) => `<option value="${esc(w.english)}"${w === cur ? " selected" : ""}>${esc(w.english)}</option>`).join("")}</select>
        <select class="select sm" data-rel-kind aria-label="What to add">${Object.entries(REL_KINDS).map(([k, v]) => `<option value="${k}"${k === kind ? " selected" : ""}>${v.label}</option>`).join("")}</select>
        <input class="input" data-rel-text placeholder="${esc(REL_KINDS[kind].hint)}" aria-label="The word the class learned" autocomplete="off" />
        <button type="button" class="btn btn-secondary" data-rel-add>${icon("plus", "i-sm")}Add</button>
      </div>
      ${mine.length ? `<div class="mk-words mk-own-list">${mine.map(chip).join("")}</div>` : ""}
      ${list.length ? `<div class="mk-words mk-own-list ws-rel-list"><small>In your word list:</small>${list.slice(0, MAX_LIST).map(chip).join("")}${list.length > MAX_LIST ? `<small>+${list.length - MAX_LIST} more in Step 2</small>` : ""}</div>` : ""}
      ${!pairs.length ? `<p class="mk-review-empty">None yet — for example describe → description, push ↔ pull, bug = insect. You can also type a pair straight in (push &lt;-&gt; pull).</p>` : ""}
    </div>
  </details>`;
  if (el._html === html) return;
  // Keep what the teacher is typing across a redraw.
  const typed = el.querySelector("[data-rel-text]");
  const keep = typed && document.activeElement === typed ? typed.value : null;
  el.innerHTML = html;
  el._html = html;
  if (keep != null) { const t = el.querySelector("[data-rel-text]"); t.value = keep; t.focus(); }
}

function add() {
  const el = host();
  const input = el?.querySelector("[data-rel-text]");
  const text = input?.value.trim();
  if (!text) { input?.focus(); return; }
  const words = filledWords();
  const find = (en) => words.find((w) => w.english.trim().toLowerCase() === en.trim().toLowerCase());
  let added = 0;
  let missing = "";
  for (const part of text.split(/\s*[;\n]\s*/).filter(Boolean)) {
    // "push <-> pull" names its own word and kind.
    const pair = parseRelationPair(part);
    if (pair) {
      const w = find(pair.english);
      if (!w) { missing = pair.english; continue; }
      added += addTaught(w.english, pair.kind, pair.terms.join(", "), w);
      continue;
    }
    const w = find(ui.word);
    if (w) added += addTaught(w.english, ui.kind, part, w);
  }
  input.value = "";
  emit("words", "fields");
  if (missing) toast(`“${missing}” isn’t in your word list — add it first.`, "warn", { ms: 3200 });
  else if (!added) toast("Already in the word list for that word.", "info", { ms: 2000 });
  el.querySelector("[data-rel-text]")?.focus();
}

export function initWsRelations() {
  const el = host();
  if (!el) return;
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-rel-add]")) { add(); return; }
    const del = e.target.closest("[data-rel-del]");
    if (del) { removeTaught(del.dataset.w, del.dataset.k, del.dataset.t); emit("words", "fields"); }
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches("[data-rel-text]")) { e.preventDefault(); add(); }
  });
  el.addEventListener("change", (e) => {
    if (e.target.matches("[data-rel-word]")) ui.word = e.target.value;
    else if (e.target.matches("[data-rel-kind]")) {
      ui.kind = e.target.value;
      const t = el.querySelector("[data-rel-text]");
      if (t) t.placeholder = REL_KINDS[ui.kind]?.hint || "";
    }
  });
  el.addEventListener("toggle", (e) => { if (e.target.id === "wsRelations") ui.open = e.target.open; }, true);
  for (const t of ["words", "level", "setup", "fields", "view"]) on(t, () => { if (state.view === "setup") render(); });
  render();
}

export { render as renderWsRelations };

/* The drawer's own few rules (the drawer, rows and chips use the shared maker styles). */
const CSS = `
.ws-rel-route { list-style: none; margin: 0 0 10px; padding: 0; display: grid; gap: 4px; font-size: 12.5px; color: var(--text-2); }
.ws-rel-route li { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
.ws-rel-route b { min-width: 9.5em; color: var(--text); font-weight: 700; }
.ws-rel-route li.later span { color: var(--text-3); }
.ws-rel-list > small { align-self: center; color: var(--text-3); margin-right: 2px; }
.pc-rel.mine { border-color: color-mix(in srgb, var(--mk, var(--brand)) 45%, transparent); background: color-mix(in srgb, var(--mk, var(--brand)) 10%, var(--surface)); }
`;
if (typeof document !== "undefined" && !document.getElementById("ws-rel-css")) {
  const style = document.createElement("style");
  style.id = "ws-rel-css";
  style.textContent = CSS;
  document.head.append(style);
}
