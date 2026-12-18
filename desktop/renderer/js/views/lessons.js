/* Lessons — the curated lesson library: pick a book, a unit, a lesson; teach it or play its words. */
import { CPP_BOOKS } from "../../app.js";
import { $, esc, icon, toast } from "../ui.js";
import { BOOK_COLORS } from "../state.js";
import { readJSON, writeJSON } from "../bridge.js";
import { loadCatalog, loadArt } from "../../lesson/lesson.js";
import { onePicture } from "../../lesson/wordmatch.js";
import { lingoBadge } from "../../lesson/lingo-art.js";
import { downloadAllForOffline, offlineStatus } from "../../arcade/voice.js";
import { picUrl } from "../pics.js";

const SECTION_NAMES = { BQ: "Big Question", A: "Part A", B: "Part B" };
const SECTION_SHORT = { BQ: "BQ", A: "Part A", B: "Part B" };
const SECTION_ICONS = { BQ: "❓", A: "📗", B: "📘" };
/** The book tab is this screen's own choice, remembered (never taken from Worksheets). */
const BOOK_KEY = "vm_lessons_book_v1";
let book = null;
let query = "";
let sectionFilter = "all";
let handlers = { teach: () => {}, games: () => {}, live: () => {} };

export function initLessons({ teach, games, live }) {
  handlers = { teach, games, live: live || (() => {}) };
  $("lessonsView").addEventListener("input", (e) => {
    if (e.target.id !== "lsnSearch") return;
    query = e.target.value.trim().toLowerCase();
    filterUnitCards();
  });
  $("lessonsView").addEventListener("click", async (e) => {
    if (e.target.closest("[data-lsn-reset]")) {
      query = "";
      sectionFilter = "all";
      const inp = $("lsnSearch");
      if (inp) inp.value = "";
      syncSectionTabs();
      filterUnitCards();
      return;
    }
    const sec = e.target.closest("[data-lsn-sec]");
    if (sec) {
      sectionFilter = sec.dataset.lsnSec;
      syncSectionTabs();
      filterUnitCards();
      return;
    }
    const jump = e.target.closest("[data-lsn-jump]");
    if (jump) {
      const card = document.querySelector(`#lsnGrid .lsn-unit[data-unit="${jump.dataset.lsnJump}"]`);
      if (card) {
        if (card.classList.contains("hidden")) {
          query = "";
          const inp = $("lsnSearch");
          if (inp) inp.value = "";
          filterUnitCards();
        }
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        card.classList.remove("lsn-pulse");
        void card.offsetWidth;
        card.classList.add("lsn-pulse");
        setTimeout(() => card.classList.remove("lsn-pulse"), 1100);
      }
      return;
    }
    const off = e.target.closest("[data-offline]");
    if (off) {
      off.disabled = true;
      const label = off.querySelector("span");
      const res = await downloadAllForOffline((d, t) => { label.textContent = `Downloading voices… ${Math.round((d / t) * 100)}%`; });
      label.textContent = res.failed ? `Saved ${res.done - res.failed} of ${res.total} — try again for the rest` : "Voices saved — lessons work offline";
      off.classList.toggle("done", !res.failed);
      off.disabled = false;
      return;
    }
    const tab = e.target.closest("[data-book]");
    if (tab) { book = tab.dataset.book; query = ""; sectionFilter = "all"; writeJSON(BOOK_KEY, book); renderLessons(); return; }
    const act = e.target.closest("[data-lesson-act]");
    if (!act) return;
    const id = act.closest("[data-lesson]")?.dataset.lesson;
    if (!id) return;
    if (act.dataset.lessonAct === "teach") handlers.teach(id);
    if (act.dataset.lessonAct === "games") handlers.games(id);
    if (act.dataset.lessonAct === "live") handlers.live(id);
  });
}

function syncSectionTabs() {
  document.querySelectorAll("#lessonsView [data-lsn-sec]").forEach((b) => {
    const on = b.dataset.lsnSec === sectionFilter;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
}

export async function renderLessons() {
  const host = $("lessonsView");
  const cat = await loadCatalog();
  const art = await loadArt();
  const lessons = cat.lessons || [];
  if (!CPP_BOOKS[book]) { const saved = readJSON(BOOK_KEY, ""); book = CPP_BOOKS[saved] ? saved : "CPP1"; }
  const bookDef = CPP_BOOKS[book];
  const units = Object.keys(bookDef.units).map(Number).filter((u) => u >= 1).sort((a, b) => a - b);
  const total = lessons.length;
  // Two children with their grandma between them (real proportions in lesson.css).
  const cast = ["c-mia-child", "c-grandma-eleni-elder", "c-leo-child"].map((id) => picUrl(id)).filter(Boolean);

  host.innerHTML = `
    <div class="lsn-hero">
      <div class="lsn-hero-text">
        <span class="lsn-kicker">${lingoBadge("lingo-badge lsn-kicker-owl")} Primary Path · ${total} story lessons</span>
        <h2>Teach a unit like a story</h2>
        <p>Lingo narrates each lesson on the projector: new words with pictures, an illustrated story, quick checks, a game and a speaking task. Three short lessons for every unit.</p>
        <ol class="lsn-steps">
          <li><b>1</b><span>Pick a unit below</span></li>
          <li><b>2</b><span>Press <em>Teach</em>, go full screen</span></li>
          <li><b>3</b><span>Move on with <kbd>→</kbd> or a clicker</span></li>
        </ol>
        <button type="button" class="lsn-offline" data-offline title="Store every recorded voice on this computer so lessons also work without internet">${icon("download", "i-sm")}<span>Save voices for offline use</span></button>
      </div>
      <div class="lsn-hero-art" aria-hidden="true">
        <span class="lsn-hill"></span>
        ${cast.map((src, i) => `<img class="lsn-cast c${i}" src="${esc(src)}" alt="" draggable="false">`).join("")}
      </div>
    </div>

    <div class="lsn-deck">
      <div class="lsn-tabs" role="tablist" aria-label="Coursebooks">
        ${Object.values(CPP_BOOKS).map((b, idx) => {
          const bCount = lessons.filter((l) => l.bookId === b.id).length;
          const bUnits = Object.keys(b.units).map(Number).filter((u) => u >= 1).length;
          const active = b.id === book;
          return `<button type="button" role="tab" aria-selected="${active}" class="lsn-tab${active ? " on" : ""}" data-book="${b.id}" style="--book:${BOOK_COLORS[b.id]}">
            <span class="lsn-spine" aria-hidden="true">${idx + 1}</span>
            <span class="lsn-tab-copy">
              <b>${esc(b.title.replace("Cambridge Primary Paths", "Primary Path"))}</b>
              <small><em class="lsn-cefr">${esc(b.cefr)}</em><span>${bUnits} units${bCount ? ` · ${bCount} lessons` : ""}</span></small>
            </span>
            ${active ? `<span class="lsn-tab-check" aria-hidden="true">${icon("check", "i-xs")}</span>` : ""}
          </button>`;
        }).join("")}
      </div>

      <div class="lsn-ribbon">
        <div class="lsn-sec-seg" role="group" aria-label="Lesson part filter">
          ${[
            ["all", "All parts", ""],
            ["BQ", "Big Question", "❓"],
            ["A", "Part A", "📗"],
            ["B", "Part B", "📘"],
          ].map(([k, lbl, ico]) => `<button type="button" class="${sectionFilter === k ? "on" : ""}" data-lsn-sec="${k}" aria-pressed="${sectionFilter === k}">${ico ? `<span>${ico}</span>` : ""}${lbl}</button>`).join("")}
        </div>
        <div class="lsn-jumps" role="navigation" aria-label="Jump to unit">
          <span class="lsn-jump-lbl">Units</span>
          ${units.map((u) => `<button type="button" class="lsn-jump" data-lsn-jump="${u}" title="Unit ${u}: ${esc(bookDef.units[u].title)}">${u}</button>`).join("")}
        </div>
        <div class="input-group lsn-search">
          ${icon("search", "i-sm")}
          <input class="input sm" id="lsnSearch" type="search" value="${esc(query)}" placeholder="Find a unit or topic…" autocomplete="off" aria-label="Find a unit or topic" />
        </div>
      </div>
    </div>

    <div class="lsn-grid" id="lsnGrid">
      ${units.map((u) => {
        const info = bookDef.units[u];
        const mine = ["BQ", "A", "B"].map((s) => lessons.find((l) => l.bookId === book && l.unit === u && l.section === s));
        const hero = onePicture(mine.find((l) => l?.hero)?.hero) || "📚";
        const heroImg = art.units?.[`${book}-U${u}`];
        const hay = `unit ${u} ${info.title} ${mine.filter(Boolean).map((l) => l.title).join(" ")}`.toLowerCase();
        return `<article class="lsn-unit${heroImg ? " has-art" : ""}" data-unit="${u}" data-search="${esc(hay)}" style="--book:${BOOK_COLORS[book]}">
          <div class="lsn-unit-stage">
            ${heroImg ? `<img class="lsn-art" src="./assets/art/${esc(heroImg)}" alt="" loading="lazy">` : `<div class="lsn-art-fallback" aria-hidden="true"></div>`}
            <div class="lsn-stage-scrim" aria-hidden="true"></div>
            <span class="lsn-unit-ribbon">Unit ${u}</span>
            <span class="lsn-stage-emoji" aria-hidden="true">${esc(hero)}</span>
            <div class="lsn-stage-title"><h3>${esc(info.title)}</h3></div>
          </div>
          <div class="lsn-list">
            ${mine.map((l, k) => {
              const s = ["BQ", "A", "B"][k];
              if (!l) return `<div class="lsn-row empty" data-sec="${s}"><span class="lsn-sec-pill s-${s}">${SECTION_ICONS[s]} ${SECTION_SHORT[s]}</span><span class="lsn-name"><b>${SECTION_NAMES[s]}</b><small>Not written yet</small></span></div>`;
              return `<div class="lsn-row" data-lesson="${esc(l.id)}" data-sec="${s}">
                <div class="lsn-row-top">
                  <span class="lsn-sec-pill s-${s}">${SECTION_ICONS[s]} ${SECTION_SHORT[s]}</span>
                  <div class="lsn-row-meta">
                    <span>${l.focusCount}&nbsp;words</span>
                    <span>${l.durationMin}&nbsp;min</span>
                    ${l.status !== "approved" ? `<em class="lsn-badge ${esc(l.status)}">${esc(l.status)}</em>` : ""}
                  </div>
                </div>
                <div class="lsn-row-main">
                  <b class="lsn-row-title" title="${esc(l.title)}">${esc(l.title)}</b>
                  <div class="lsn-acts">
                    <button type="button" class="lsn-pill-btn live" data-lesson-act="live" aria-label="Live quiz for ${esc(l.title)}" title="Live quiz: this lesson's questions in Lingo Live"><span>🎯</span><b>Live</b></button>
                    <button type="button" class="lsn-pill-btn games" data-lesson-act="games" aria-label="Play arcade games for ${esc(l.title)}" title="Play arcade games with these words">${icon("gamepad", "i-xs")}<b>Games</b></button>
                    <button type="button" class="btn btn-primary btn-sm lsn-teach-btn" data-lesson-act="teach">${icon("play", "i-xs")}Teach</button>
                  </div>
                </div>
              </div>`;
            }).join("")}
          </div>
        </article>`;
      }).join("")}
    </div>
    <div class="empty lsn-nomatch hidden" id="lsnNoMatch"><div class="empty-art">${icon("search")}</div><h3>No matching units</h3><p>Try another unit number, part filter or topic.</p><button type="button" class="btn btn-secondary btn-sm" data-lsn-reset>${icon("rotate", "i-sm")}Show all units</button></div>
    ${total ? "" : `<p class="lsn-empty">No lessons found. Run <code>node scripts/lessons/draft-lessons.mjs --book CPP1 --unit 1</code> to create some.</p>`}`;
  filterUnitCards();
  showOfflineState();
}

function filterUnitCards() {
  const cards = document.querySelectorAll("#lsnGrid .lsn-unit");
  let shown = 0;
  cards.forEach((c) => {
    const matchText = !query || (c.dataset.search || "").includes(query);
    c.querySelectorAll(".lsn-row").forEach((r) => {
      r.classList.toggle("hidden", sectionFilter !== "all" && r.dataset.sec !== sectionFilter);
    });
    c.classList.toggle("hidden", !matchText);
    if (matchText) shown++;
  });
  const empty = $("lsnNoMatch");
  if (empty) empty.classList.toggle("hidden", shown > 0 || !cards.length);
}

/** The offline button says whether every voice is already on this computer. */
async function showOfflineState() {
  const btn = document.querySelector("#lessonsView [data-offline]");
  if (!btn || btn.disabled) return;
  try {
    const { cached, total } = await offlineStatus();
    if (total && cached >= total) { btn.classList.add("done"); btn.querySelector("span").textContent = "Voices saved — lessons work offline"; }
  } catch { /* cache unavailable: keep the button */ }
}

export function lessonsToast(err) { toast(`Couldn't open the lesson: ${err.message}`, "error"); }
