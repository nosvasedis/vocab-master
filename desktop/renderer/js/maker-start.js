/* The start screen of each maker (Worksheets, Test Maker, Read-aloud dictation): what the teacher sees first on
 * coming to it. One click on a class starts a new one; a draft can be continued (or closed); the latest saved
 * ones open again. The markup is built from plain data, so the screen is the same in all three makers. */
import { CLASS_PROFILES } from "../app.js";
import { classArt } from "./class-art.js";
import { icon, esc } from "./html.js";

/** A class's colour (the same as state.js: --lvl-a … --lvl-e). */
const lvlColor = (id) => (CLASS_PROFILES[id] ? `var(--lvl-${id[0].toLowerCase()})` : "");

/** What each maker is, in the teacher's words. */
export const START_COPY = {
  unit: {
    name: "Worksheets", badge: "file", art: "maker-worksheets.png", noun: "worksheet unit",
    title: "Make a new worksheet unit",
    lead: "A Lingo Launcher study sheet and a Dictation sheet for one unit, ready to print, edit and play on the board.",
    perks: ["The unit’s own words, with Greek and word families", "Exercises that fit the class", "Print, PDF, Word and classroom games"],
    steps: ["Class & unit", "Words", "Exercises", "Your sheets"],
    recentTitle: "Your latest worksheet units",
  },
  test: {
    name: "Test Maker", badge: "clipboard", art: "maker-tests.png", noun: "test",
    title: "Make a new test",
    lead: "A printable test from a coursebook unit or a grammar point, with listening read aloud by the app.",
    perks: ["Listening, reading, vocabulary, grammar & writing", "Version B and a teacher’s pack with the answers", "Print, PDF, Word or the projector"],
    steps: ["Class & content", "Parts", "Finish", "Your test"],
    recentTitle: "Your latest tests",
  },
  dictation: {
    name: "Read-aloud dictation", badge: "mic", art: "maker-dictation.png", noun: "dictation",
    title: "Make a new dictation",
    lead: "You (or the app) read it aloud, the class writes it down: classic, gapped, running, dictogloss or picture.",
    perks: ["Sentences built around the unit’s words", "Read aloud with time to write", "A student sheet, a teacher copy and wall strips"],
    steps: ["Words", "Style", "Sentences", "Finish", "Your dictation"],
    recentTitle: "Your latest dictations",
  },
};

const when = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 7 ? `${days} days ago` : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

/**
 * The start screen.
 * levelId: the class used last (it is marked and has the focus first).
 * draft: null, or { title, sub, step (0-based), saved (an item open from the Library or just written), levelId }.
 * recent: [{ id, title, sub, meta, levelId, savedAt }] (newest first; up to six are shown).
 */
export function startHtml(kind, { levelId = "", draft = null, recent = [] } = {}) {
  const c = START_COPY[kind];
  const profiles = Object.values(CLASS_PROFILES);
  const last = CLASS_PROFILES[levelId] ? levelId : "";
  const step = draft ? Math.max(0, Math.min(c.steps.length - 1, Number(draft.step) || 0)) : 0;
  const resume = draft ? `
    <section class="ms-resume" style="--lvl:${lvlColor(draft.levelId) || "var(--mk)"}" aria-label="Pick up where you left off">
      <span class="ms-resume-ico">${icon(draft.saved ? "check" : "pencil")}</span>
      <div class="ms-resume-t">
        <small>${draft.saved ? "Open now" : "Pick up where you left off"}</small>
        <b>${esc(draft.title || `Your ${c.noun}`)}</b>
        ${draft.sub ? `<span>${esc(draft.sub)}</span>` : ""}
        <span class="ms-resume-steps" aria-label="Step ${step + 1} of ${c.steps.length}: ${esc(c.steps[step])}">${c.steps.map((_, i) => `<i class="${i < step ? "done" : i === step ? "on" : ""}"></i>`).join("")}<em>Step ${step + 1} of ${c.steps.length} · ${esc(c.steps[step])}</em></span>
      </div>
      <div class="ms-resume-acts">
        <button type="button" class="btn btn-primary" data-start="continue">${draft.saved ? "Open it" : "Continue"}${icon("arrow-right", "i-sm")}</button>
        <button type="button" class="btn btn-ghost" data-start="discard" data-tip="${draft.saved ? "Put it away — it stays in your Library" : "Clear what you set up and start again"}" data-tip-pos="bottom">${icon("x", "i-sm")}<span>Close it</span></button>
      </div>
    </section>` : "";
  const classes = profiles.map((p) => {
    const on = p.id === last;
    return `<button type="button" class="ms-class${on ? " last" : ""}" data-start-class="${esc(p.id)}" style="--lvl:${lvlColor(p.id) || "var(--brand)"}" tabindex="${on || (!last && p === profiles[0]) ? 0 : -1}" aria-label="Start a new ${esc(c.noun)} for ${esc(p.label)}${on ? " (the class you used last)" : ""}">
      <span class="ms-class-art">${classArt(p.id)}</span>
      <span class="ms-class-t"><b>${esc(p.label)}</b><small>CEFR ${esc(p.cefr)}</small></span>
      ${on ? `<span class="ms-class-last">Last time</span>` : ""}
      <span class="ms-class-go" aria-hidden="true">${icon("arrow-right", "i-sm")}</span>
    </button>`;
  }).join("");
  const shown = recent.slice(0, 6);
  const recentHtml = shown.length ? `
    <section class="ms-recent" aria-label="${esc(c.recentTitle)}">
      <header class="ms-sec-head"><h3>${icon("clock", "i-sm")}${esc(c.recentTitle)}</h3><button type="button" class="btn btn-ghost btn-sm" data-start="library">All in your Library${icon("arrow-right", "i-sm")}</button></header>
      <div class="ms-recent-grid">${shown.map((r) => `
        <button type="button" class="ms-card" data-start-open="${esc(r.id)}" style="--lvl:${lvlColor(r.levelId) || "var(--brand)"}">
          <span class="ms-card-lvl">${esc((CLASS_PROFILES[r.levelId]?.label || "?").charAt(0))}</span>
          <span class="ms-card-t"><b>${esc(r.title || START_COPY[kind].noun)}</b>${r.sub ? `<span>${esc(r.sub)}</span>` : ""}
            <small>${esc([r.meta, when(r.savedAt)].filter(Boolean).join(" · "))}</small></span>
        </button>`).join("")}
      </div>
    </section>` : "";
  return `
  <div class="ms" data-kind="${kind}">
    <section class="ms-hero">
      <div class="ms-hero-copy">
        <span class="ms-kicker"><span class="mk-badge">${icon(c.badge)}</span>${esc(c.name)} · ${c.steps.length} steps</span>
        <h1>${esc(c.title)}</h1>
        <p>${esc(c.lead)}</p>
        <ul class="ms-perks">${c.perks.map((t) => `<li>${icon("check", "i-xs")}${esc(t)}</li>`).join("")}</ul>
      </div>
      <figure class="ms-hero-art" aria-hidden="true"><img src="./assets/studio/${c.art}" alt="" decoding="async" /></figure>
    </section>
    ${resume}
    <section class="ms-new" aria-labelledby="msNew-${kind}">
      <header class="ms-sec-head"><div><h2 id="msNew-${kind}">${draft ? "Or start a new one — who is it for?" : "Who is it for?"}</h2><p>Choose the class to begin. You can change anything on the way.</p></div></header>
      <div class="ms-classes" role="group" aria-label="Class">${classes}</div>
      <footer class="ms-new-foot">
        <ol class="ms-steps" aria-label="The steps">${c.steps.map((s, i) => `<li><span>${i + 1}</span>${esc(s)}</li>`).join("")}</ol>
        <button type="button" class="btn btn-ghost btn-sm ms-ask" data-start="assistant">${icon("sparkles", "i-sm")}<span>Or describe it to Lingo</span></button>
      </footer>
    </section>
    ${recentHtml}
  </div>`;
}

/**
 * Clicks and arrow keys on a start screen. host is wired once; handlers:
 * { onNew(levelId), onContinue(), onDiscard(), onOpen(id), onLibrary(), onAssistant() }.
 */
export function wireStart(host, h) {
  host.addEventListener("click", (e) => {
    const cls = e.target.closest("[data-start-class]");
    if (cls) { h.onNew(cls.dataset.startClass); return; }
    const open = e.target.closest("[data-start-open]");
    if (open) { h.onOpen(open.dataset.startOpen); return; }
    const a = e.target.closest("[data-start]")?.dataset.start;
    if (a === "continue") h.onContinue();
    if (a === "discard") h.onDiscard();
    if (a === "library") h.onLibrary();
    if (a === "assistant") h.onAssistant();
  });
  host.addEventListener("keydown", (e) => {
    const cur = e.target.closest?.("[data-start-class]");
    if (!cur || !["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const all = [...host.querySelectorAll("[data-start-class]")];
    const i = all.indexOf(cur);
    const next = e.key === "Home" ? all[0] : e.key === "End" ? all[all.length - 1]
      : all[(i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length];
    all.forEach((b) => { b.tabIndex = b === next ? 0 : -1; });
    next.focus();
  });
}
