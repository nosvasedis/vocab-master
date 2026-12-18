/* Home — Luminous Atelier Bento Studio: integrated sculptural hero command stage,
 * asymmetric 12-column Fluid Bento grid (merging active worksheet unit + makers + classroom launchpad),
 * and recent stationery shelf. */
import { CLASS_PROFILES, CPP_BOOKS, getAllSavedSessions } from "../../app.js";
import { state, filledWords, bookTitle, unitNumber, isCpp, LEVEL_COLORS, on } from "../state.js";
import { isAiReady, getProvider, PROVIDERS } from "../bridge.js";
import { actions } from "../actions.js";
import { $, esc, icon, plural } from "../ui.js";
import { recentDocs } from "./studio-common.js";
import { askAssistant, dailyAssistant } from "./assistant.js";
import { openMade } from "../made.js";
import { art } from "../teacher-art.js";
import { projectorHasContent } from "./projector.js";

let built = false;
let hooks = { newUnit: () => {}, openGames: () => {}, worksheetGames: () => {} };

export function initHome(h) {
  hooks = { ...hooks, ...h };
  on("library", () => { if (built && state.view === "home") renderHome(); });
}

const FLOW = [["setup", "Class & unit"], ["words", "Words"], ["exercises", "Exercises"], ["preview", "Your sheets"]];

function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 5) return "Working late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function currentUnit() {
  const unit = isCpp() ? `Primary Path ${state.cpp.bookId.slice(-1)} · Unit ${state.cpp.unit}` : bookTitle() ? `${bookTitle()}${unitNumber() ? ` · Unit ${unitNumber()}` : ""}` : "";
  const title = isCpp() ? CPP_BOOKS[state.cpp.bookId]?.units?.[state.cpp.unit]?.title || "" : "";
  return { unit, title };
}

function ideas() {
  return [
    { ico: "clipboard", label: "B Senior test · Unit 4", full: "A test for B Senior, Primary Path 2 Unit 4" },
    { ico: "target", label: "A Senior spelling game · Unit 3", full: "A spelling game for A Senior, Unit 3, in teams" },
    { ico: "zap", label: "Present Simple vs Continuous quiz", full: "Present Simple vs Present Continuous quiz · D Senior" },
  ];
}

const when = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 7 ? `${days}d ago` : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

function build() {
  const host = $("homeView");
  host.addEventListener("submit", (e) => {
    if (e.target.id !== "hmAsk") return;
    e.preventDefault();
    const text = $("hmAskText").value.trim();
    if (text) askAssistant(text); else actions.go("assistant");
  });
  host.addEventListener("click", (e) => {
    const b = e.target.closest("[data-hm]");
    if (!b) return;
    const [act, arg] = b.dataset.hm.split(":");
    if (act === "daily") dailyAssistant();
    if (act === "idea") askAssistant(b.dataset.text);
    if (act === "go") actions.go(arg);
    if (act === "new-unit") hooks.newUnit();
    if (act === "games") hooks.openGames();
    if (act === "ws-games") hooks.worksheetGames();
    if (act === "projector") actions.openProjector();
    if (act === "settings") actions.openSettings({ tab: arg || "ai" });
    if (act === "cmd") actions.openCommandPalette?.();
    if (act === "theme") actions.toggleTheme?.();
    if (act === "test" || act === "unit" || act === "practice") openMade(act, arg);
    // Read-aloud dictations are retired: an old one can still be shown on the projector.
    if (act === "dictation") { const item = recentDocs("dictation").find((d) => d.id === arg); if (item) actions.openProjector({ kind: "dictation", id: arg, item }); }
  });
  built = true;
}

function worksheetsBentoCard() {
  const words = filledWords().length;
  const p = CLASS_PROFILES[state.profileId];
  const { unit, title } = currentUnit();
  const hasProgress = !!(words || state.data);
  if (!hasProgress) {
    return `<div class="hm-bento-card hm-bento-ws" data-tone="ws" style="--i:0">
      <div class="hm-ws-copy">
        <div class="hm-card-kicker">
          <span class="hm-card-ico">${icon("file", "i-sm")}</span>
          <span class="hm-pill-tag">4 calm steps</span>
        </div>
        <h3>Worksheets Atelier</h3>
        <p>Craft a complete Lingo Launcher study sheet and paired Dictation from coursebook words or your own brief.</p>
        <div class="hm-ws-acts">
          <button type="button" class="btn btn-primary" data-hm="go:setup">Start a unit${icon("arrow-right", "i-sm")}</button>
          <span class="hm-ws-hint">Primary Path 1–3 or any book</span>
        </div>
      </div>
      <div class="hm-ws-art" aria-hidden="true">
        <img src="./assets/studio/maker-worksheets.png" alt="" decoding="async" />
      </div>
    </div>`;
  }
  const step = state.data ? 3 : words ? 2 : 0;
  const next = state.data ? ["preview", "Open sheets"] : ["exercises", "Continue to exercises"];
  return `<div class="hm-bento-card hm-bento-ws is-active" data-tone="ws" style="--i:0;--lvl:${p ? LEVEL_COLORS[p.id] : "var(--brand)"}">
    <div class="hm-ws-copy">
      <div class="hm-unit-top">
        ${p ? `<span class="hm-unit-lvl">${esc(p.label[0])}</span>` : `<span class="hm-card-ico">${icon("file", "i-sm")}</span>`}
        <div class="hm-unit-title">
          <small>Active Worksheet Unit${p ? ` · ${esc(p.label)}` : ""}</small>
          <b>${esc(unit || "Your unit")}</b>
          ${title ? `<span>${esc(title)}</span>` : ""}
        </div>
        <span class="hm-unit-state${state.data ? " ready" : ""}">${state.data ? `${icon("check", "i-xs")}Ready` : "In progress"}</span>
      </div>
      <ol class="hm-steps">${FLOW.map(([v, l], i) => `<li class="${i < step || (i === step && state.data) ? "done" : i === step ? "now" : ""}"><button type="button" data-hm="go:${v}">${esc(l)}</button></li>`).join("")}</ol>
      <div class="hm-unit-foot">
        <span class="hm-word-count">${plural(words, "word")}</span>
        <span class="spacer"></span>
        <button type="button" class="btn btn-ghost btn-sm" data-hm="new-unit">${icon("plus", "i-sm")}New unit</button>
        ${state.data ? `<button type="button" class="btn btn-accent btn-sm" data-hm="ws-games">${icon("gamepad", "i-sm")}Play games</button>` : ""}
        <button type="button" class="btn btn-primary btn-sm" data-hm="go:${next[0]}">${esc(next[1])}${icon("arrow-right", "i-sm")}</button>
      </div>
    </div>
    <div class="hm-ws-art" aria-hidden="true">
      <img src="./assets/studio/maker-worksheets.png" alt="" decoding="async" />
    </div>
  </div>`;
}

function recentShelf() {
  const docs = recentDocs().map((d) => ({
    at: d.savedAt, kind: d.kind, title: d.meta?.title || ({ test: "Test", practice: "Practice set" }[d.kind] || "Dictation"),
    sub: [d.meta?.subtitle, CLASS_PROFILES[d.meta?.classProfile]?.label].filter(Boolean).join(" · "),
    lvl: d.meta?.classProfile, act: `${d.kind}:${d.id}`, id: d.id,
  }));
  const units = (getAllSavedSessions() || []).slice(0, 4).map((s) => ({
    at: s.savedAt || s.updatedAt || s.createdAt, kind: "unit", title: s.label || "Worksheet unit",
    sub: [s.pageRange ? `pp. ${s.pageRange}` : "", CLASS_PROFILES[s.profileId]?.label].filter(Boolean).join(" · "),
    lvl: s.profileId, act: `unit:${s.id}`, id: s.id,
  }));
  const items = [...docs.slice(0, 6), ...units].sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))).slice(0, 6);
  if (!items.length) {
    return `<div class="hm-shelf-empty">
      <div class="hm-shelf-empty-art"><img src="./assets/studio/empty-library.png" alt="" loading="lazy" /></div>
      <div>
        <b>Your studio shelf is waiting</b>
        <p>Every worksheet unit, test and practice set you make is kept here automatically, ready to print, project or play.</p>
      </div>
    </div>`;
  }
  const kindIco = { test: "clipboard", dictation: "mic", unit: "file", practice: "target" };
  const kindName = { test: "Test", dictation: "Old dictation", unit: "Worksheets", practice: "Practice" };
  return `<div class="hm-shelf-grid">${items.map((it, idx) => `<button type="button" class="hm-doc" data-hm="${esc(it.act)}" data-kind="${it.kind}" style="--i:${idx};--lvl:${it.lvl && LEVEL_COLORS[it.lvl] ? LEVEL_COLORS[it.lvl] : "var(--brand)"}">
      <div class="hm-doc-top">
        <span class="hm-doc-ico">${icon(kindIco[it.kind], "i-sm")}</span>
        <span class="hm-doc-kind">${esc(kindName[it.kind])}</span>
        <small class="hm-when">${esc(when(it.at))}</small>
      </div>
      <b class="hm-doc-title">${esc(it.title)}</b>
      <span class="hm-doc-sub">${esc(it.sub || "Saved in Library")}</span>
    </button>`).join("")}</div>`;
}

export function renderHome() {
  if (!built) build();
  const hello = greeting();
  const today = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const tests = recentDocs("test").length;
  const sets = recentDocs("practice").length;
  const units = (getAllSavedSessions() || []).length;
  const libTotal = units + recentDocs().length;
  const aiReady = isAiReady();
  const aiProvider = PROVIDERS[getProvider()]?.name || "AI";
  const projOk = projectorHasContent();

  $("homeView").innerHTML = `
  <section class="hm-hero" aria-label="Studio welcome and quick assistant">
    <div class="hm-hero-bg" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="hm-hero-grid" aria-hidden="true"></div>

    <div class="hm-hero-bar">
      <div class="hm-bar-left">
        <span class="hm-date">${icon("clock", "i-xs")}${esc(today)}</span>
        <button type="button" class="hm-ai-pill${aiReady ? " on" : " warn"}" data-hm="settings:ai">
          <i aria-hidden="true"></i>
          <span>${aiReady ? `${esc(aiProvider)} ready` : "Connect AI service"}</span>
        </button>
      </div>
      <div class="hm-bar-right">
        <button type="button" class="hm-stats-pill" data-hm="go:library" data-tip="Open saved Library" data-tip-pos="bottom-end">
          <b>${units}</b> units <i>·</i> <b>${tests}</b> tests <i>·</i> <b>${sets}</b> practice sets
        </button>
        <button type="button" class="hm-cmd-pill" data-hm="cmd" aria-label="Quick jump (Ctrl+K)">
          ${icon("search", "i-xs")}<span>Jump to…</span><kbd>Ctrl K</kbd>
        </button>
      </div>
    </div>

    <div class="hm-hero-core">
      <span class="hm-kicker">${icon("sparkles", "i-xs")}Teacher Studio · A–E Senior</span>
      <h1 class="hm-greeting">${esc(hello)}. <em class="hm-hero-em">What shall we craft today?</em></h1>
      <p class="hm-lead">Printable worksheets, 4-skill tests and practice games for every word — crafted in minutes.</p>

      <div class="hm-ask-shell">
        <form class="hm-ask" id="hmAsk">
          <span class="hm-ask-ico" aria-hidden="true">${icon("sparkles")}</span>
          <input id="hmAskText" autocomplete="off" aria-label="Ask Lingo" placeholder="Ask Lingo… “a test for Unit 4, a bit easier”" />
          <button type="submit" class="btn btn-magic">Ask Lingo${icon("arrow-right", "i-sm")}</button>
        </form>
      </div>

      <div class="hm-ideas"><button type="button" class="hm-idea" data-hm="daily">${art("feature-adaptive", { size: 21 })}Today’s teaching</button>${ideas().slice(0,2).map((it) => `<button type="button" class="hm-idea" data-hm="idea" data-text="${esc(it.full)}">${icon(it.ico, "i-xs")}<span>${esc(it.label)}</span></button>`).join("")}</div>
    </div>
  </section>

  <section class="hm-bento" aria-label="Studio workspace">
    ${worksheetsBentoCard()}

    <button type="button" class="hm-bento-card hm-bento-test" data-hm="go:tests" data-tone="test" style="--i:1">
      <div class="hm-card-media">
        <img src="./assets/studio/maker-tests.png" alt="" loading="lazy" />
        <span class="hm-pill-tag">A + B · ≈ 1 min</span>
      </div>
      <div class="hm-card-body">
        <div class="hm-card-kicker"><span class="hm-card-ico">${icon("clipboard", "i-sm")}</span><h3>Test Maker</h3></div>
        <p>Listening, reading, vocabulary, grammar &amp; writing with answer key and teacher’s pack.</p>
        <div class="hm-micro-tags"><span>Listening</span><span>Reading</span><span>Grammar</span><span>Writing</span></div>
        <span class="hm-card-go">Build a test ${icon("arrow-right", "i-sm")}</span>
      </div>
    </button>

    <button type="button" class="hm-bento-card hm-bento-dict" data-hm="go:practice" data-tone="dict" style="--i:2">
      <div class="hm-card-media">
        <img src="./assets/studio/maker-practice.svg" alt="" loading="lazy" />
        <span class="hm-pill-tag">22 kinds · Trophies</span>
      </div>
      <div class="hm-card-body">
        <div class="hm-card-kicker"><span class="hm-card-ico">${icon("target", "i-sm")}</span><h3>Practice</h3></div>
        <p>Spelling, meaning, listening and arcade rounds — on their own, in turns, in teams or as a whole class.</p>
        <span class="hm-card-go">Start practising ${icon("arrow-right", "i-sm")}</span>
      </div>
    </button>

    <button type="button" class="hm-bento-card hm-bento-ai" data-hm="go:assistant" data-tone="ai" style="--i:3">
      <div class="hm-card-media">
        <img src="./assets/studio/maker-assistant.png" alt="" loading="lazy" />
        <span class="hm-pill-tag">EN / ΕΛ · AI</span>
      </div>
      <div class="hm-card-body">
        <div class="hm-card-kicker"><span class="hm-card-ico">${icon("sparkles", "i-sm")}</span><h3>Teacher assistant</h3></div>
        <p>Describe your lesson in English or Greek. Lingo drafts an editable plan and builds the sheets for you.</p>
        <span class="hm-card-go">Ask Lingo ${icon("arrow-right", "i-sm")}</span>
      </div>
    </button>

    <div class="hm-bento-class" aria-label="In class tools">
      <button type="button" class="hm-quick" data-hm="go:lessons" data-tone="lesson" style="--i:4">
        <span class="hm-quick-ico">${icon("graduation", "i-sm")}</span>
        <div><b>Lessons</b><small>Animated story units</small></div>
        ${icon("chevron-right", "i-xs")}
      </button>
      <button type="button" class="hm-quick" data-hm="games" data-tone="games" style="--i:5">
        <span class="hm-quick-ico">${icon("gamepad", "i-sm")}</span>
        <div><b>Lingo Arcade</b><small>5 smartboard games</small></div>
        ${icon("chevron-right", "i-xs")}
      </button>
      <button type="button" class="hm-quick" data-hm="projector" data-tone="proj" style="--i:6" ${projOk ? "" : "disabled"}>
        <span class="hm-quick-ico">${icon("monitor", "i-sm")}</span>
        <div><b>Projector mode</b><small>${projOk ? "Reveal answers live" : "Make a sheet first"}</small></div>
        ${icon("chevron-right", "i-xs")}
      </button>
    </div>
  </section>

  <section class="hm-shelf">
    <header>
      <h3>Recent in your studio</h3>
      <button type="button" class="btn btn-ghost btn-sm" data-hm="go:library">${icon("library", "i-sm")}Library (${libTotal})${icon("arrow-right", "i-xs")}</button>
    </header>
    ${recentShelf()}
  </section>`;
}
