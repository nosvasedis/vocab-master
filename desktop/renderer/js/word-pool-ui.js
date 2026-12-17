/* The word pool, drawn the same way in Worksheets → Step 1 and in the Test Maker / read-aloud dictation's
 * "Which words?": a bar with the size meter, Lingo's pick, a "show" switch and the search; then the unit's words
 * by part (Big Question, Lesson A, Lesson B, Workbook) as an even grid of tiles, each part with its pages, its
 * count and Add all / Clear. Only HTML here: each screen keeps its own choice and handles the clicks
 * (data-pw on a tile, data-pg-all / data-pg-none / data-pg-more / data-pg-fold on a part, data-pool-show,
 * data-pool-smart and data-pool-search in the bar). */
import { esc, icon, plural } from "./ui.js";
import { CLASS_PROFILES } from "../app.js";
import { poolGroups, poolMeter, wordFit, firstMet, GROUP_LABEL, relationRequestCount } from "../studio/word-pool.js";
import { REL_KINDS } from "../studio/word-relations.js";

const key = (s) => String(s || "").trim().toLowerCase();
/** Tiles shown per part before "Show all" (not while searching or showing only the chosen words). */
export const GROUP_PREVIEW = 20;

const bookShort = (bookId) => `PP${String(bookId || "").replace(/\D/g, "")}`;

/** The size meter: a ring with the number, and a line on how it sits for the class. */
export function meterHtml(count, levelId, { noun = "word", suffix = "chosen" } = {}) {
  const m = poolMeter(count, levelId);
  const cls = CLASS_PROFILES[levelId]?.label || "";
  const r = 15;
  const c = 2 * Math.PI * r;
  return `<div class="pool-meter is-${m.status}" role="status" aria-live="polite">
    <span class="pm-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="pm-track" cx="18" cy="18" r="${r}"/><circle class="pm-fill" cx="18" cy="18" r="${r}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - m.pct / 100)).toFixed(1)}"/></svg><b>${m.n}</b></span>
    <span class="pm-text"><b>${esc(`${plural(m.n, noun)} ${suffix}`)}</b><small>${esc(cls && m.status === "good" ? `${m.text} · ${cls} usually ${m.lo}–${m.hi}` : m.text)}</small></span>
  </div>`;
}

/**
 * The bar above the tiles. show: "all" | "chosen" | "picks". smartLabel: the Lingo's pick button's text
 * (or "" for none).
 */
export function barHtml({ count = 0, levelId = "", show = "all", query = "", smartLabel = "Lingo's pick", smartTip = "", suffix = "chosen", searchLabel = "Search the unit’s words" } = {}) {
  const seg = [["all", "All"], ["chosen", "Chosen"], ["picks", "Lingo’s picks"]];
  return `<div class="pool-bar">
    ${meterHtml(count, levelId, { suffix })}
    <div class="pool-tools">
      ${smartLabel ? `<button type="button" class="btn btn-soft btn-sm pool-smart" data-pool-smart data-tip="${esc(smartTip)}">${icon("sparkles", "i-sm")}${esc(smartLabel)}</button>` : ""}
      <div class="pool-show" role="radiogroup" aria-label="Show">${seg.map(([v, t]) => `<button type="button" role="radio" aria-checked="${show === v}" class="${show === v ? "active" : ""}" data-pool-show="${v}">${v === "picks" ? icon("star", "i-xs") : ""}${t}</button>`).join("")}</div>
      <div class="input-group pool-search">${icon("search", "i-sm")}<input class="input sm" type="search" data-pool-search placeholder="Search words or Greek…" value="${esc(query)}" autocomplete="off" aria-label="${esc(searchLabel)}" /></div>
    </div>
  </div>`;
}

/** A word's tile: tick, English, type, Greek, its marks (Lingo's pick, family/opposite, heavy, met before) and page. */
function tileHtml(w, { on, pick, rel, levelId, bookId, unit, idx }) {
  const g = w.source === "wb" ? "wb" : String(w.section || "").toLowerCase();
  const fit = levelId ? wordFit(w, levelId, { bookId: bookId || w.bookId, unit: unit || w.unit }) : { tags: [] };
  const met = fit.tags.includes("met") ? firstMet(w.english) : null;
  const heavy = fit.tags.includes("stretch");
  const page = w.source === "wb" || w.section === "WB" ? w.wbPage || w.page : w.sbPage || w.page;
  const cls = CLASS_PROFILES[levelId]?.label || "the class";
  const notes = [
    pick ? `★ Lingo’s pick for ${cls}` : "",
    rel ? "Has a word family, opposite or same-meaning word" : "",
    heavy ? `Heavy for ${cls}${fit.tags.includes("phrase") ? " (a long phrase)" : fit.tags.includes("abstract") ? " (an abstract meaning)" : ""}` : "",
    met ? `Met before in ${bookShort(met.bookId)} Unit ${met.unit} — a review word` : "",
  ].filter(Boolean);
  const where = `${GROUP_LABEL[w.source === "wb" ? "WB" : w.section] || ""}${page ? ` · ${w.source === "wb" || w.section === "WB" ? "Workbook" : "Student’s Book"} p.${page}` : ""}`;
  const tip = `${w.english}${w.type ? ` (${w.type})` : ""}${w.greek ? ` — ${w.greek}` : ""}\n${where}${notes.length ? `\n${notes.join("\n")}` : ""}\n${on ? "Tap to leave it out" : "Tap to add it"}`;
  return `<button type="button" class="word-chip pool-tile sec-${esc(g)}${on ? " on" : ""}${heavy ? " heavy" : ""}" data-pw="${esc(key(w.english))}" aria-pressed="${on}" title="${esc(tip)}" style="--i:${Math.min(idx, 24)}">
    <span class="wc-box">${icon(on ? "check" : "plus")}</span>
    <span class="pt-word"><span class="pt-en">${esc(w.english)}</span>${w.greek ? `<span class="pt-gr" lang="el">${esc(w.greek)}</span>` : ""}</span>
    <span class="pt-marks">${pick ? `<i class="pt-star" aria-label="Lingo’s pick">★</i>` : ""}${rel ? `<i class="pt-rel" aria-label="Has a family or opposite">⇄</i>` : ""}${heavy ? `<i class="pt-heavy" aria-label="Heavy for this class"></i>` : ""}${met ? `<i class="pt-met" aria-label="Met before">↺</i>` : ""}${page ? `<i class="pt-pg">${w.source === "wb" || w.section === "WB" ? "WB " : ""}${esc(page)}</i>` : ""}</span>
  </button>`;
}

/**
 * The tiles by part. chosen / picks: Sets of lower-case words. rel(w) → true when the word has relations.
 * open: Set of parts showing all their tiles; folded: Set of parts folded away.
 */
export function groupsHtml(words = [], { chosen = new Set(), picks = new Set(), rel = () => false, show = "all", query = "", levelId = "", bookId = "", unit = 0, open = new Set(), folded = new Set(), emptyText = "No words here — turn on more parts or sources above." } = {}) {
  if (!words.length) return `<div class="pool-empty">${icon("filter")}<p>${esc(emptyText)}</p></div>`;
  const q = key(query);
  const match = (w) => !q || key(w.english).includes(q) || String(w.greek || "").toLowerCase().includes(q);
  const keep = (w) => match(w) && (show === "chosen" ? chosen.has(key(w.english)) : show === "picks" ? picks.has(key(w.english)) : true);
  const groups = poolGroups(words);
  const shown = groups.map((g) => ({ ...g, list: g.words.filter(keep) })).filter((g) => g.list.length);
  if (!shown.length) {
    const why = q ? `No word matches “${query}”.` : show === "chosen" ? "No words chosen yet — tap words under All to add them." : "No Lingo’s picks here.";
    return `<div class="pool-empty">${icon("search")}<p>${esc(why)}</p></div>`;
  }
  return shown.map((g) => {
    const id = g.id.toLowerCase();
    const n = g.words.filter((w) => chosen.has(key(w.english))).length;
    const isFolded = folded.has(g.id) && !q;
    const all = q || show !== "all" || open.has(g.id);
    const list = all ? g.list : g.list.slice(0, GROUP_PREVIEW);
    const more = g.list.length - list.length;
    const shownOn = g.list.filter((w) => chosen.has(key(w.english))).length;
    return `<section class="pool-group sec-${esc(id)}${isFolded ? " folded" : ""}" data-pg="${esc(g.id)}">
      <header class="pg-head">
        <button type="button" class="pg-fold" data-pg-fold="${esc(g.id)}" aria-expanded="${!isFolded}" aria-label="${isFolded ? "Show" : "Hide"} ${esc(g.label)}">${icon("chevron-down", "i-xs")}</button>
        <i class="pg-dot"></i><b>${esc(g.label)}</b>${g.pages ? `<small>p. ${esc(g.pages)}</small>` : ""}
        <span class="pg-count${n ? " has" : ""}"><b>${n}</b> / ${g.words.length}</span>
        <span class="pg-acts">
          <button type="button" class="pg-act" data-pg-all="${esc(g.id)}" ${shownOn === g.list.length ? "disabled" : ""}>${q ? "Add these" : "Add all"}</button>
          <button type="button" class="pg-act" data-pg-none="${esc(g.id)}" ${!shownOn ? "disabled" : ""}>Clear</button>
        </span>
      </header>
      ${isFolded ? "" : `<div class="pg-grid">${list.map((w, i) => tileHtml(w, { on: chosen.has(key(w.english)), pick: picks.has(key(w.english)), rel: rel(w), levelId, bookId, unit, idx: i })).join("")}${more > 0 ? `<button type="button" class="pg-more" data-pg-more="${esc(g.id)}">${icon("plus", "i-xs")}Show ${more} more</button>` : ""}</div>`}
    </section>`;
  }).join("");
}

/** The words a part's Add all / Clear acts on: that part's, filtered as on screen. */
export function groupWords(words, groupId, { query = "", show = "all", chosen = new Set(), picks = new Set() } = {}) {
  const q = key(query);
  return poolGroups(words).find((g) => g.id === groupId)?.words.filter((w) => (!q || key(w.english).includes(q) || String(w.greek || "").toLowerCase().includes(q))
    && (show === "chosen" ? chosen.has(key(w.english)) : show === "picks" ? picks.has(key(w.english)) : true)) || [];
}

/** The key under the tiles. */
export function legendHtml(levelId) {
  const cls = CLASS_PROFILES[levelId]?.label || "the class";
  return `<span class="pool-key"><span><i class="pt-star">★</i>Lingo’s pick for ${esc(cls)}</span><span><i class="pt-rel">⇄</i>Family or opposite</span><span><i class="pt-heavy"></i>Heavy for the class</span><span><i class="pt-met">↺</i>Met in an earlier unit</span></span>`;
}

/**
 * Free ideas for word families, opposites and same-meaning words (suggestRelations), and the button that asks Lingo
 * for more. Clicks: data-sp-sugg="i" adds idea i, data-sp-sugg-all adds them all, data-sp-rel-ai asks Lingo (a paid
 * request — only on that press; the text says how many requests it takes). askN: the words Lingo would be asked about.
 */
export function relIdeasHtml(ideas = [], { levelId = "", askN = 0, asking = false, max = 30 } = {}) {
  const lv = CLASS_PROFILES[levelId]?.label || "the class";
  const reqs = relationRequestCount(askN);
  return `<div class="rel-suggest">
    <div class="rel-suggest-head">${icon("bulb", "i-sm")}<b>${ideas.length ? `Ideas for ${esc(lv)}` : "No more free ideas for these words"}</b><small>${ideas.length ? "Free — from the coursebooks and Lingo’s word lists. Tap one to add it." : "Lingo can look further."}</small><span class="spacer"></span>${ideas.length > 1 ? `<button type="button" class="btn btn-ghost btn-sm" data-sp-sugg-all>${icon("plus", "i-xs")}Add all ${ideas.length}</button>` : ""}</div>
    ${ideas.length ? `<div class="mk-words">${ideas.slice(0, max).map((p, i) => `<button type="button" class="word-chip rel sugg${p.known ? "" : " new"}" data-sp-sugg="${i}" title="${esc(`${REL_KINDS[p.kind].label}${p.known ? "" : " — a word the class may not have met yet"}\nTap to add it`)}">${icon("plus", "i-xs")}<span>${esc(p.english)}</span><i>${REL_KINDS[p.kind].sign}</i><span>${esc(p.term)}</span></button>`).join("")}${ideas.length > max ? `<span class="rel-more">+${ideas.length - max} more with Add all</span>` : ""}</div>` : ""}
    ${askN ? `<div class="rel-ai"><small>Lingo can find word families, opposites and same-meaning words for ${plural(askN, "word")}, checked for ${esc(lv)}. ${reqs > 2 ? `Up to ${reqs} Lingo requests` : "One or two Lingo requests"} — nothing is sent until you press the button.</small><button type="button" class="btn btn-magic btn-sm${asking ? " is-loading" : ""}" data-sp-rel-ai ${asking ? "disabled" : ""}>${icon("sparkles", "i-sm")}Ask Lingo</button></div>` : ""}
  </div>`;
}
