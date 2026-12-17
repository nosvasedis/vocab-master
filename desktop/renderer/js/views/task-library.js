/* Test Maker — the exercise library: every task type of every skill as a card that says what the children do, why,
 * which class it suits and how it looks on paper (a tiny preview), plus the unit's reading texts. Used by the parts
 * step (js/views/tests.js) to change a part's exercise or add a new part. */
import { esc, icon, openDialog } from "../ui.js";
import { TASKS, SKILLS, KINDS, tasksFor, taskFit, defaultTask, secondTask } from "../../studio/tasks.js";
import { taskBlock } from "../../studio/test-builder.js";
import { TEXT_KINDS, wordCount, textUnitWords } from "../../studio/reading-texts.js";
import { WS_TASKS, WS_KINDS, WS_SHEETS, wsTaskFit, wsTasksFor, wsBlock } from "../../studio/worksheet-tasks.js";
import { EXERCISE_LABELS } from "../../app.js";

const LETTERS = "abcd";
const TEST_SKILLS = Object.keys(SKILLS).filter((k) => k !== "dictation");

/** A small paper-like preview of a task, from its sample (TASKS[id].sample, or a worksheet exercise from wsTask). */
export function sampleHtml(taskId, t = TASKS[taskId]) {
  const s = t?.sample;
  if (!s) return "";
  const out = [];
  if (s.audio) out.push(`<div class="tkp-audio">${icon("volume", "i-xs")}<span>${esc(s.audio)}</span></div>`);
  if (s.text) out.push(`<div class="tkp-text">${esc(s.text)}</div>`);
  if (s.bank) out.push(`<div class="tkp-bank">${s.bank.map((w) => `<span>${esc(w)}</span>`).join("")}</div>`);
  if (s.pairs) {
    out.push(`<div class="tkp-pairs"><div>${s.pairs.map(([a], i) => `<span><i>${i + 1}</i>${esc(a)}</span>`).join("")}</div><div>${s.pairs.map((_, i) => `<span><i>${(LETTERS[i] || "").toUpperCase()}</i>${esc(s.pairs[(i + 1) % s.pairs.length][1])}</span>`).join("")}</div></div>`);
  } else if (s.list) {
    out.push(`<div class="tkp-order">${s.list.map((x, i) => `<span><b>${i === 1 ? "1" : ""}</b>${esc(x)}</span>`).join("")}</div>`);
  } else if (t.answer === "open") {
    if (s.pics) out.push(`<div class="tkp-pics">${s.pics.map((p) => `<span>${p}</span>`).join("")}</div>`);
    if (s.q) out.push(`<div class="tkp-q">${esc(s.q)}</div>`);
    if (s.lines) out.push(`<div class="tkp-lines">${s.lines.map((l) => `<span>${esc(l)}</span>`).join("")}</div>`);
  } else {
    const q = s.q ? `<span class="tkp-qt">${esc(s.q)}${s.hint ? ` <em class="tkp-hint">${esc(s.hint)}</em>` : ""}</span>` : "";
    if (s.pics && t.answer === "choice") {
      out.push(`<div class="tkp-q">${q}</div><div class="tkp-pics">${s.pics.map((p, i) => `<span class="${i === s.a ? "on" : ""}">${p}${i === s.a ? "<b>✓</b>" : ""}</span>`).join("")}</div>`);
    } else if (s.pics) {
      out.push(`<div class="tkp-pics one">${s.pics.map((p) => `<span>${p}</span>`).join("")}<div class="tkp-q">${q}<span class="tkp-ans">${esc(s.a)}</span></div></div>`);
    } else if (t.answer === "choice") {
      out.push(`${q ? `<div class="tkp-q">${q}</div>` : ""}<div class="tkp-opts">${s.o.map((o, i) => `<span class="${i === s.a ? "on" : ""}"><b>${LETTERS[i]}</b>${esc(o)}</span>`).join("")}</div>`);
    } else if (t.answer === "tf") {
      out.push(`<div class="tkp-q tkp-tf">${q}<span class="tkp-box">${esc(s.a)}</span></div>`);
    } else {
      out.push(`<div class="tkp-q">${q}<span class="tkp-ans">${esc(s.a)}</span></div>`);
    }
  }
  return `<div class="tkp" data-skill="${esc(t.skill)}">${out.join("")}</div>`;
}

/** The kind and class-fit badges of a task (a worksheet exercise passes its own task and fit). */
export function taskBadges(taskId, levelId, { task = TASKS[taskId], fit = taskFit(taskId, levelId) } = {}) {
  const t = task;
  return `<span class="tk-kind kind-${esc(t.kind)}" data-tip="${esc(KINDS[t.kind]?.hint || "")}">${esc(KINDS[t.kind]?.label || "")}</span>${fit.label ? `<span class="tk-fit fit-${fit.fit}">${fit.fit === "great" ? icon("check", "i-xs") : ""}${esc(fit.label)}</span>` : ""}`;
}

/**
 * "Already in the test · Part 2" — where an exercise is already used (places: ["Part 2", "Part 4"]), so a teacher sees
 * it before adding the same kind again. where: "the test", "the Dictation", "Lingo practice".
 */
export function usedBadge(places, where) {
  if (!places?.length) return "";
  const many = places.length > 1;
  const list = many ? `${places[0].replace(/\s*\d+$/, "")}s ${places.map((p) => p.match(/\d+$/)?.[0] || p).join(", ")}` : places[0];
  return `<span class="tl-used" data-tip="${esc(`${many ? `${places.length} times` : "Once"} in ${where}: ${places.join(", ")}`)}">${icon("layers", "i-xs")}${many ? `${places.length}× ` : ""}Already in ${esc(where)} · ${esc(list)}</span>`;
}

/* ── The picker dialog (Test Maker parts and worksheet exercises share it) ───────────────────────────────
 * Laid out like the makers' choice screens ("How will you dictate?"): a calm card per exercise with its paper
 * specimen on top, the kind as a small coloured mark, the name, what the children do, and one line saying how it
 * suits the class. Exercises that suit the class come first, under their own heading; a search finds any by name,
 * description or what it trains. */

const KIND_ICON = { recognise: "eye", recall: "pencil", create: "sparkles" };
const firstUpper = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");

/**
 * One exercise card. t: the task (TASKS[id] or wsTask(id)); fit: { fit, label }; block: why it can't be used now
 * (or ""); rec: in Lingo's mix / Lingo's pick; recLabel; nowLabel: what the current one says; used: where it already
 * is; where: "the test", …; note: extra HTML from the caller (trusted, already escaped); showId: print the code.
 */
function pickCard(t, { fit, block = "", isCurrent = false, rec = false, recLabel = "Lingo's pick", nowLabel = "Chosen now", used = [], where = "", note = "", showId = false, kinds = KINDS }) {
  const blurb = t.blurb || "";
  const fitPill = fit.label ? `<span class="xp-fit fit-${esc(fit.fit)}">${fit.fit === "great" ? icon("check", "i-xs") : ""}${esc(fit.label)}</span>` : "";
  const cls = ["xp-card", `kind-${t.kind}`, `fit-${fit.fit}`, isCurrent && "current", used.length && "in-use", block && "blocked", rec && "rec"].filter(Boolean).join(" ");
  return `<button type="button" class="${esc(cls)}" data-task="${esc(t.id)}" data-skill="${esc(t.skill)}"${block ? ` aria-disabled="true"` : ""}${isCurrent ? ` aria-current="true"` : ""}>
    <span class="xp-spec">${sampleHtml(t.id, t)}</span>
    ${isCurrent ? `<span class="xp-tick" aria-hidden="true">${icon("check", "i-xs")}</span>` : ""}
    <span class="xp-head">
      <span class="xp-ico" aria-hidden="true">${icon(KIND_ICON[t.kind] || "layers", "i-sm")}</span>
      <span class="xp-names"><small class="xp-kind" data-tip="${esc(kinds[t.kind]?.hint || "")}">${esc(kinds[t.kind]?.label || "")}</small><b class="xp-title">${esc(t.label)}${showId ? ` <small class="xp-id">${esc(t.id)}</small>` : ""}</b></span>
    </span>
    <span class="xp-blurb"${blurb.length > 150 ? ` data-ftip="${esc(blurb)}"` : ""}>${esc(blurb)}</span>
    ${note ? `<span class="xp-note">${note}</span>` : ""}
    <span class="xp-foot">${isCurrent ? `<span class="xp-now">${icon("check", "i-xs")}${esc(nowLabel)}</span>` : ""}${rec ? `<span class="xp-rec">${icon("star", "i-xs")}${esc(recLabel)}</span>` : ""}${fitPill}${usedBadge(used, where)}</span>
    ${block ? `<span class="xp-block">${icon("alert", "i-xs")}${esc(firstUpper(block))}</span>` : ""}
  </button>`;
}

/** Splits a list into what suits the class (Lingo's picks first) and the rest, as headed sections of cards. */
function sectionsHtml(list, { levelName, fitOf, isRec, isCurrent, isBlocked, cardOf, emptyHtml }) {
  if (!list.length) return emptyHtml;
  // The chosen one first, then Lingo's picks; ones the word list can't feed yet go last. Otherwise catalogue order.
  const rank = (t) => (isCurrent(t) ? 0 : isRec(t) ? 1 : isBlocked(t) ? 3 : 2);
  const order = (xs) => xs.map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([t]) => t);
  const great = order(list.filter((t) => fitOf(t).fit === "great"));
  const other = order(list.filter((t) => fitOf(t).fit !== "great"));
  const grid = (xs) => `<div class="xp-grid">${xs.map(cardOf).join("")}</div>`;
  // No class (or every exercise fits): one plain grid, no headings.
  if (!other.length || !great.length || !fitOf(list[0]).label) return grid(order(list));
  return `<section class="xp-sec"><h3>${icon("check-circle", "i-sm")}Great for ${esc(levelName || "your class")}<small>${great.length}</small></h3>${grid(great)}</section>
    <section class="xp-sec xp-sec-more"><h3>${icon("users", "i-sm")}Usually for other classes<small>${other.length}</small></h3><p>A stretch or easy for ${esc(levelName || "your class")} — still yours to choose.</p>${grid(other)}</section>`;
}

const matches = (t, q) => !q || [t.label, t.blurb, t.id, ...(t.trains || [])].join(" ").toLowerCase().includes(q);

/**
 * The shared dialog. tabs: optional [{ key, label, emoji, count, skill }] (the Test Maker's skills); kinds: the kind
 * filter (always shown). list(tab, kind, onlyFit, q) returns the exercises; body(list) the sections.
 */
function openPicker({ title, subtitle, tabs = null, tab: tab0, skillOf, kinds, countFor, levelName, list, body, onPick }) {
  let tab = tab0;
  let kind = "all";
  let onlyFit = false;
  let q = "";
  const tabsHtml = () => (tabs ? tabs().map((t) => `<button type="button" class="xp-tab${t.key === tab ? " active" : ""}" data-tab="${esc(t.key)}" data-skill="${esc(t.skill)}" role="tab" aria-selected="${t.key === tab}"><span class="xp-tab-ico" aria-hidden="true">${t.emoji}</span>${esc(t.label)}<small>${t.count}</small></button>`).join("") : "");
  const kindsHtml = () => {
    const counts = Object.fromEntries(["all", ...Object.keys(kinds)].map((k) => [k, countFor(tab, k, onlyFit)]));
    return [["all", "All"], ...Object.entries(kinds).map(([k, v]) => [k, v.label])].map(([k, label]) => `<button type="button" class="xp-kbtn${k === kind ? " active" : ""}${k === "all" ? "" : ` kind-${k}`}${counts[k] ? "" : " zero"}" data-kind="${k}" aria-pressed="${k === kind}"${k === "all" ? "" : ` data-tip="${esc(kinds[k].hint)}"`}>${k === "all" ? "" : icon(KIND_ICON[k], "i-xs")}${esc(label)}<small>${counts[k]}</small></button>`).join("");
  };
  return openDialog({
    title,
    subtitle,
    iconName: "layers",
    size: "xp-dialog",
    body: `<div class="xp" data-skill="${esc(skillOf(tab))}">
      <div class="xp-bar">
        ${tabs ? `<div class="xp-tabs" role="tablist">${tabsHtml()}</div>` : ""}
        <div class="xp-tools">
          <div class="xp-kinds" role="group" aria-label="What the children do">${kindsHtml()}</div>
          <label class="xp-search">${icon("search", "i-sm")}<input type="search" placeholder="Find an exercise…" aria-label="Find an exercise" data-xp-q /></label>
          <label class="switch sm xp-only"><input type="checkbox" data-only-fit /><span class="track"></span><span class="sw-text">Only for ${esc(levelName || "my class")}</span></label>
        </div>
      </div>
      <div class="xp-results">${body(list(tab, kind, onlyFit, q))}</div>
    </div>`,
    onMount(root, close) {
      const wrap = root.querySelector(".xp");
      const scroller = root.querySelector(".dialog-body");
      const redraw = ({ top = false } = {}) => {
        wrap.dataset.skill = skillOf(tab);
        if (tabs) wrap.querySelector(".xp-tabs").innerHTML = tabsHtml();
        wrap.querySelector(".xp-kinds").innerHTML = kindsHtml();
        wrap.querySelector(".xp-results").innerHTML = body(list(tab, kind, onlyFit, q));
        if (top) scroller.scrollTop = 0;
      };
      root.querySelector("[data-only-fit]").addEventListener("change", (e) => { onlyFit = e.target.checked; redraw(); });
      root.querySelector("[data-xp-q]").addEventListener("input", (e) => { q = e.target.value.trim().toLowerCase(); redraw({ top: true }); });
      wrap.addEventListener("click", (e) => {
        const tb = e.target.closest("[data-tab]");
        if (tb) { tab = tb.dataset.tab; redraw({ top: true }); return; }
        const kb = e.target.closest("[data-kind]");
        if (kb) { kind = kb.dataset.kind; redraw({ top: true }); return; }
        const c = e.target.closest("[data-task]");
        if (!c || c.getAttribute("aria-disabled") === "true") return;
        close();
        onPick?.(c.dataset.task);
      });
      // The clear-all of an empty search.
      wrap.addEventListener("click", (e) => {
        if (!e.target.closest("[data-xp-reset]")) return;
        q = ""; kind = "all"; onlyFit = false;
        root.querySelector("[data-xp-q]").value = "";
        root.querySelector("[data-only-fit]").checked = false;
        redraw({ top: true });
      });
    },
  });
}

const emptyHtml = (what) => `<div class="xp-empty">${icon("search")}<b>No exercise fits these filters</b><span>${what}</span><button type="button" class="btn btn-secondary btn-sm" data-xp-reset>${icon("rotate", "i-sm")}Show every exercise</button></div>`;

/**
 * The Test Maker's library dialog. mode "change" (a part's exercise) or "add" (a new part).
 * onPick(taskId) is called with the chosen task; the dialog closes.
 */
export function openTaskLibrary({ skill, levelId, levelName = "", current = "", src = null, mode = "change", partLabel = "", used = {}, onPick }) {
  const recommended = (k) => [defaultTask(k, levelId), secondTask(k, levelId)];
  const pool = (k, kind, onlyFit, q = "") => tasksFor(k, levelId).filter((t) => (kind === "all" || t.kind === kind) && (!onlyFit || taskFit(t.id, levelId).fit === "great") && matches(t, q));
  let shown = skill || "reading";
  return openPicker({
    title: mode === "add" ? "Add a part" : `Change the exercise${partLabel ? ` · ${partLabel}` : ""}`,
    subtitle: "Choose how this skill is tested. A fair test moves from recognising, to recalling, to creating.",
    tabs: () => TEST_SKILLS.map((k) => ({ key: k, label: SKILLS[k].label, emoji: SKILLS[k].icon, count: tasksFor(k).length, skill: k })),
    tab: shown,
    skillOf: (k) => k,
    kinds: KINDS,
    countFor: (k, kind, onlyFit) => pool(k, kind, onlyFit).length,
    levelName,
    list: (k, kind, onlyFit, q) => { shown = k; return pool(k, kind, onlyFit, q); },
    body: (list) => sectionsHtml(list, {
      levelName,
      fitOf: (t) => taskFit(t.id, levelId),
      isRec: (t) => recommended(shown).includes(t.id),
      isCurrent: (t) => t.id === current,
      isBlocked: (t) => !!(src && taskBlock(t.id, src)),
      cardOf: (t) => pickCard(t, { fit: taskFit(t.id, levelId), block: src ? taskBlock(t.id, src) : "", isCurrent: t.id === current, rec: recommended(shown).includes(t.id), recLabel: "Lingo's pick", nowLabel: "In this part", used: used[t.id] || [], where: "the test" }),
      emptyHtml: emptyHtml(`Nothing in ${esc(SKILLS[shown]?.label.toLowerCase() || "this skill")} matches for ${esc(levelName || "this class")}.`),
    }),
    onPick,
  });
}

/** The reading-text chooser inside a reading part: "Lingo writes a new text" or one of the unit's own texts. */
export function textChooserHtml(partId, texts, chosen, { newNote = "", peek = false } = {}) {
  const sel = texts.find((t) => t.id === chosen) || null;
  const cardFor = (t) => {
    const k = TEXT_KINDS[t.kind] || {};
    const words = textUnitWords(t).length;
    return `<button type="button" class="tx-card${t.id === chosen ? " active" : ""}" data-knob="text" data-val="${esc(t.id)}" data-part-opt="${esc(partId)}" aria-pressed="${t.id === chosen}">
      <span class="tx-kind">${k.icon || ""} ${esc(t.genre)}${texts.some((x) => x.unit !== t.unit) ? ` · U${t.unit}` : ""}</span>
      <b>${esc(t.title)}</b>
      <small>${wordCount(t.text)} words · ${words} unit word${words === 1 ? "" : "s"}</small>
    </button>`;
  };
  return `<div class="tx-pick">
    <div class="tx-cards">
      <button type="button" class="tx-card tx-new${!sel ? " active" : ""}" data-knob="text" data-val="" data-part-opt="${esc(partId)}" aria-pressed="${!sel}"><span class="tx-kind">${icon("sparkles", "i-xs")} New</span><b>Lingo writes a text</b><small>${esc(newNote)}</small></button>
      ${texts.map(cardFor).join("")}
    </div>
    ${sel ? `<div class="tx-preview${peek ? " open" : ""}">
      <button type="button" class="tx-peek" data-peek="${esc(partId)}" aria-expanded="${peek}">${icon(peek ? "eye-off" : "eye", "i-xs")}${peek ? "Hide the text" : `Read “${esc(sel.title)}”`}</button>
      ${peek ? `<div class="tx-body"><h5>${esc(sel.title)}</h5>${sel.text.split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join("")}<div class="tx-words">${textUnitWords(sel).map((w) => `<span>${esc(w)}</span>`).join("")}</div></div>` : ""}
    </div>` : ""}
  </div>`;
}

/* ── Worksheets: the same library for the Dictation and Lingo Launcher exercises ─────────────────── */

/**
 * A worksheet exercise (D01–D29, L01–L13) in the Test Maker's task shape, so the same cards, previews and badges
 * show it: label, skill (its sheet's colour) and how it is answered (for the preview).
 */
export function wsTask(id) {
  const t = WS_TASKS[id];
  if (!t) return null;
  const s = t.sample || {};
  const answer = s.o ? "choice" : t.kind === "create" ? "word" : /^(T|F|Yes|No)$/.test(s.a || "") ? "tf" : "word";
  return { ...t, id, label: EXERCISE_LABELS[id] || id, skill: `ws-${t.sheet}`, answer };
}

/** Kind + class-fit badges of a worksheet exercise. */
export function wsBadges(id, levelId) {
  return taskBadges(id, levelId, { task: wsTask(id), fit: wsTaskFit(id, levelId) });
}

/**
 * The worksheet library dialog: every exercise of one sheet as a card (what the children do, a paper preview, the kind
 * and how well it suits the class). mode "change" (an exercise of the plan) or "add". onPick(id) gets the choice.
 * notes: optional { [id]: html } — a line under an exercise's description (trusted markup, escaped by the caller).
 */
export function openWorksheetLibrary({ sheet = "dictation", levelId, levelName = "", current = "", features = {}, recommended = [], mode = "change", partLabel = "", used = {}, notes = {}, onPick }) {
  const where = sheet === "dictation" ? "the Dictation" : "Lingo practice";
  const sh = WS_SHEETS[sheet];
  const pool = (kind, onlyFit, q = "") => wsTasksFor(sheet, levelId).map((t) => wsTask(t.id)).filter((t) => (kind === "all" || t.kind === kind) && (!onlyFit || wsTaskFit(t.id, levelId).fit === "great") && matches(t, q));
  return openPicker({
    title: mode === "add" ? `Add a ${sheet === "dictation" ? "Dictation" : "Lingo practice"} exercise` : `Change the exercise${partLabel ? ` · ${partLabel}` : ""}`,
    subtitle: `${sh.icon} ${sh.label} · A good worksheet moves from recognising, to recalling, to using the words.`,
    tab: sheet,
    skillOf: () => `ws-${sheet}`,
    kinds: WS_KINDS,
    countFor: (_t, kind, onlyFit) => pool(kind, onlyFit).length,
    levelName,
    list: (_t, kind, onlyFit, q) => pool(kind, onlyFit, q),
    body: (list) => sectionsHtml(list, {
      levelName,
      fitOf: (t) => wsTaskFit(t.id, levelId),
      isRec: (t) => recommended.includes(t.id),
      isCurrent: (t) => t.id === current,
      isBlocked: (t) => !!wsBlock(t.id, features),
      cardOf: (t) => pickCard(t, { fit: wsTaskFit(t.id, levelId), block: wsBlock(t.id, features), isCurrent: t.id === current, rec: recommended.includes(t.id), recLabel: "In Lingo's mix", nowLabel: "This exercise", used: used[t.id] || [], where, note: notes?.[t.id] || "", showId: true, kinds: WS_KINDS }),
      emptyHtml: emptyHtml(`Nothing on the ${esc(sh.label)} sheet matches for ${esc(levelName || "this class")}.`),
    }),
    onPick,
  });
}
