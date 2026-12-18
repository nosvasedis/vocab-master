/* Settings → My classes: one visual panel per class (A–E Senior) and group (1–3).
 * Same storage contract as before (TEACHING_KEY; "<level>" / "<level>:<group>" preference records and
 * "<level>:group" for the active group), saved only when the dialog's Save is pressed. */
import { BANDS, OPTIONS, groupFor, classKey, TEACHING_KEY, teachingFor, cleanPreferences, readTeaching } from "../studio/teaching.js";
import { esc } from "./ui.js";
import { art, classArtFile } from "./teacher-art.js";

const LEVELS = Object.keys(BANDS);
const STANDARD = cleanPreferences();
const FIELD = { support: "Support", goal: "Practice style", focus: "Language focus", theme: "Preferred context", help: "Instruction language" };

/** Support runs from more help to more challenge, so it reads as a scale. */
const SUPPORT_ORDER = ["guided", "balanced", "stretch"];
const SUPPORT_NOTE = {
  guided: "Short frames, concrete clues, one step at a time.",
  balanced: "An easy start, then varied independent practice.",
  stretch: "New situations and simple inference, same level.",
};
const early = (lvl) => lvl === "A_SENIOR" || lvl === "B_SENIOR";
function goalNote(lvl, goal) {
  if (goal === "cambridge") return early(lvl) ? "Movers-style scenes and short exchanges." : lvl === "E_SENIOR" ? "Preliminary-style purpose, messages and opinions." : "Key-style notices, plans and short messages.";
  if (goal === "michigan") return early(lvl) ? "Foundations: short exchanges about familiar things." : "MET Go!-style school conversations and details.";
  return "Language with a real purpose: notes, plans, small problems.";
}
const FORMAT = {
  everyday: () => "Real-life task",
  cambridge: (lvl) => early(lvl) ? "Look and read · Movers-style" : lvl === "E_SENIOR" ? "Read and respond · Preliminary-style" : "Read the notice · Key-style",
  michigan: (lvl) => early(lvl) ? "Listen and choose · foundations" : "School conversation · MET Go!-style",
};
const INSTRUCTION = {
  meaning: ["Choose the word that fits.", "Διάλεξε τη λέξη που ταιριάζει."],
  grammar: ["Complete with the correct form.", "Συμπλήρωσε με τη σωστή μορφή."],
  chunks: ["Match the words that go together.", "Ένωσε τις λέξεις που πάνε μαζί."],
  spelling: ["Write the word correctly.", "Γράψε σωστά τη λέξη."],
};
/** One sample item per context and support level (illustrative only; never sent to the AI). */
const ITEM = {
  varied: { guided: "It is raining. Take your ____.", balanced: "Take your ____. Look at those clouds!", stretch: "Why did Mia pack an ____ on a sunny morning?" },
  school: { guided: "This is my ____. I write with it.", balanced: "Nick can’t find his ____ before the Maths test.", stretch: "Anna left her ruler at home. What can she ask her friend?" },
  nature: { guided: "The ____ is hot and yellow.", balanced: "Dark clouds are coming. The ____ will be wet.", stretch: "Why do some birds fly south when winter comes?" },
  hobbies: { guided: "I kick the ____ in the park.", balanced: "Leo plays tennis on Saturdays. He takes his ____.", stretch: "Mia trains every day. Why is she nervous on Sunday?" },
};
const SCAFFOLD = { guided: ["Word box", "One step"], balanced: ["Example first", "Then on your own"], stretch: ["New context", "Give a reason"] };

const greekOn = (lvl, help) => help === "auto" ? ["A_SENIOR", "B_SENIOR", "C_SENIOR"].includes(lvl) : help === "greek";
const changedFields = (p) => Object.keys(STANDARD).filter((k) => p[k] !== STANDARD[k]);

function radios(field, entries, cls = "") {
  return `<div class="tc-radios ${cls}" role="radiogroup" aria-label="${esc(FIELD[field] || field)}" data-field="${field}">${entries.map(([v, html]) =>
    `<button type="button" role="radio" class="tc-opt" data-value="${esc(v)}" aria-checked="false" tabindex="-1">${html}</button>`).join("")}</div>`;
}
const fieldHead = (field) => `<div class="tc-field-head"><span class="tc-label" id="tcl-${field}">${FIELD[field]}</span><span class="tc-changed" data-changed="${field}" hidden>Changed</span></div>`;

export function teachingHtml() {
  return `<section class="settings-section tc" id="teachingStudio">
    <div class="set-pane-head tc-pane-head">${art("feature-preferences", { size: 36 })}<div><h4>My classes</h4>
      <p class="hint">Set each class once. Lingo uses these defaults for every new test, worksheet and practice round; anything you ask for in a single task wins.</p></div></div>

    <div class="tc-classes" role="radiogroup" aria-label="Class">${LEVELS.map((id) => `
      <button type="button" role="radio" class="tc-class" data-teach="${id}" aria-checked="false" tabindex="-1" style="--lvl:var(--lvl-${id[0].toLowerCase()})">
        <span class="tc-class-art">${art(classArtFile(id), { size: 48 })}</span>
        <span class="tc-class-name"><b>${id[0]}</b> Senior</span>
        <span class="tc-class-band">${esc(BANDS[id][0])}</span>
        <span class="tc-class-state" data-class-state="${id}"></span>
      </button>`).join("")}</div>

    <div class="tc-panel" id="teachPanel">
      <header class="tc-head">
        <span class="tc-head-art" id="teachArt"></span>
        <div class="tc-head-text">
          <div class="tc-head-title"><h5 id="teachTitle"></h5><span class="tc-status" id="teachStatus"></span></div>
          <p id="teachAim" aria-live="polite"></p>
        </div>
      </header>

      <div class="tc-group-row">
        <span class="tc-label" id="tcl-group">Group</span>
        <div class="tc-radios tc-groups" role="radiogroup" aria-labelledby="tcl-group" id="teachGroup">
          ${[1, 2, 3].map((g) => `<button type="button" role="radio" class="tc-opt" data-group="${g}" aria-checked="false" tabindex="-1"><b>Group ${g}</b>${g === 1 ? "<small>incl. earlier material</small>" : "<small>parallel class</small>"}</button>`).join("")}
        </div>
        <p class="tc-note" id="teachGroupNote"></p>
      </div>

      <div class="tc-grid">
        <div class="tc-main">
          <div class="tc-field">${fieldHead("support")}
            ${radios("support", SUPPORT_ORDER.map((v, i) => [v, `<span class="tc-meter" aria-hidden="true">${[0, 1, 2].map((n) => `<i class="${n <= i ? "on" : ""}"></i>`).join("")}</span><b>${esc(OPTIONS.support[v])}</b>`]), "tc-support")}
            <p class="tc-note" id="teachSupportNote"></p>
          </div>
          <div class="tc-field">${fieldHead("goal")}
            ${radios("goal", Object.entries(OPTIONS.goal).map(([v, l]) => [v, `<b>${esc(l.replace(" practice", ""))}</b><small data-goal-note="${v}"></small>`]), "tc-goals")}
          </div>
          <div class="tc-field">${fieldHead("focus")}${radios("focus", Object.entries(OPTIONS.focus).map(([v, l]) => [v, esc(l)]), "tc-chips")}</div>
          <div class="tc-field">${fieldHead("theme")}${radios("theme", Object.entries(OPTIONS.theme).map(([v, l]) => [v, esc(l)]), "tc-chips")}</div>
          <div class="tc-field">${fieldHead("help")}${radios("help", Object.entries({ auto: "Automatic", greek: "Greek + English", english: "English only" }), "tc-chips")}
            <p class="tc-note" id="teachHelpNote"></p>
          </div>
        </div>

        <aside class="tc-preview" aria-label="Live example">
          <div class="tc-preview-top"><span>Live example</span><small id="teachFormat"></small></div>
          <div class="tc-paper" id="teachExample" aria-live="polite"></div>
          <p class="tc-scope"><b>Class default</b> · used for every new piece of work.<br><b>Task override</b> · what you choose in the assistant or a maker, for that task only.</p>
        </aside>
      </div>

      <footer class="tc-foot">
        <button class="btn btn-ghost btn-sm" id="teachReset" type="button">Restore standard settings</button>
        <p class="tc-fine">Practice styles shape original classroom activities, not official exams. Only these choices are shared with the AI — never pupil names.</p>
      </footer>
    </div>
  </section>`;
}

/** Arrow keys move and choose within a radio group (roving tabindex). */
function roving(group, onPick) {
  group.addEventListener("keydown", (e) => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: "first", End: "last" };
    if (!(e.key in keys)) return;
    const items = [...group.querySelectorAll('[role="radio"]')];
    const at = items.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    const k = keys[e.key];
    const next = k === "first" ? 0 : k === "last" ? items.length - 1 : (at + k + items.length) % items.length;
    items[next].focus();
    onPick(items[next]);
  });
}
function check(group, match) {
  for (const b of group.querySelectorAll('[role="radio"]')) {
    const on = match(b);
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  }
}

export function mountTeaching(root, initial) {
  const panel = root.querySelector("#teachingStudio");
  const classes = panel.querySelector(".tc-classes");
  const groups = panel.querySelector("#teachGroup");
  const fieldGroups = [...panel.querySelectorAll(".tc-radios[data-field]")];
  const changes = {};
  const store = () => ({ ...readTeaching(), ...changes });
  const $p = (id) => panel.querySelector("#" + id);
  let current;

  const setPrefs = (patch) => {
    const merged = cleanPreferences({ ...teachingFor(current, store()), ...patch });
    changes[classKey(current, store())] = merged;
    show(current);
  };
  const setGroup = (g) => { changes[current + ":group"] = g; show(current); };

  function exampleHtml(id, p) {
    const greek = greekOn(id, p.help);
    const [en, el] = INSTRUCTION[p.focus];
    const item = p.support === "stretch" && id === "A_SENIOR" && p.theme === "varied" ? "It’s wet. What do you need?" : ITEM[p.theme][p.support];
    const box = p.support === "guided" ? `<div class="tc-wordbox"><span>umbrella</span><span>pencil</span><span>ball</span><span>sun</span></div>` : "";
    return `<p class="tc-ins"><b>1</b> ${esc(en)}${greek ? `<span lang="el">${esc(el)}</span>` : ""}</p>
      ${box}<p class="tc-item">${esc(item).replace("____", '<span class="tc-gap"></span>')}</p>
      <div class="tc-tags">${SCAFFOLD[p.support].map((t) => `<span>${esc(t)}</span>`).join("")}<span>${esc(OPTIONS.focus[p.focus])}</span></div>`;
  }

  function show(id) {
    current = id;
    const s = store();
    const g = groupFor(id, s);
    const p = teachingFor(id, s);
    const own = Object.hasOwn(s, classKey(id, s));
    const diff = changedFields(p);
    panel.style.setProperty("--lvl", `var(--lvl-${id[0].toLowerCase()})`);
    check(classes, (b) => b.dataset.teach === id);
    for (const lvl of LEVELS) {
      const lg = groupFor(lvl, s);
      const custom = changedFields(teachingFor(lvl, s)).length > 0;
      const el = panel.querySelector(`[data-class-state="${lvl}"]`);
      el.textContent = lg > 1 ? `Group ${lg}` : custom ? "Customised" : "";
      el.dataset.tone = lg > 1 ? "group" : custom ? "custom" : "";
    }
    $p("teachArt").innerHTML = art(classArtFile(id), { size: 54 });
    $p("teachTitle").textContent = `${id[0]} Senior · Group ${g}`;
    $p("teachAim").textContent = BANDS[id][1];
    $p("teachStatus").textContent = diff.length ? `Your settings · ${diff.length} change${diff.length > 1 ? "s" : ""}` : "Standard settings";
    $p("teachStatus").dataset.tone = diff.length ? "custom" : "";
    check(groups, (b) => Number(b.dataset.group) === g);
    $p("teachGroupNote").textContent = g === 1
      ? "New material for this class uses Group 1. Work saved before groups existed belongs here."
      : `Group ${g} keeps its own settings and review history${own ? "" : " (standard settings until you change them)"}.`;
    for (const fg of fieldGroups) {
      const f = fg.dataset.field;
      check(fg, (b) => b.dataset.value === p[f]);
      panel.querySelector(`[data-changed="${f}"]`).hidden = p[f] === STANDARD[f];
    }
    for (const v of Object.keys(OPTIONS.goal)) panel.querySelector(`[data-goal-note="${v}"]`).textContent = goalNote(id, v);
    $p("teachSupportNote").textContent = SUPPORT_NOTE[p.support];
    $p("teachHelpNote").textContent = p.help === "auto"
      ? (greekOn(id, "auto") ? "Automatic: Greek help is on for A–C Senior." : "Automatic: English only from D Senior.")
      : p.help === "greek" ? "New tests and practice rounds start with Greek help on." : "New tests and practice rounds start in English only.";
    $p("teachFormat").textContent = FORMAT[p.goal](id);
    $p("teachExample").innerHTML = exampleHtml(id, p);
    $p("teachReset").disabled = !diff.length;
  }

  classes.addEventListener("click", (e) => { const b = e.target.closest("[data-teach]"); if (b) show(b.dataset.teach); });
  roving(classes, (b) => show(b.dataset.teach));
  groups.addEventListener("click", (e) => { const b = e.target.closest("[data-group]"); if (b) setGroup(Number(b.dataset.group)); });
  roving(groups, (b) => setGroup(Number(b.dataset.group)));
  for (const fg of fieldGroups) {
    const pick = (b) => setPrefs({ [fg.dataset.field]: b.dataset.value });
    fg.addEventListener("click", (e) => { const b = e.target.closest("[data-value]"); if (b) pick(b); });
    roving(fg, pick);
  }
  $p("teachReset").onclick = () => { changes[classKey(current, store())] = cleanPreferences(); show(current); };
  show(Object.hasOwn(BANDS, initial) ? initial : "A_SENIOR");
  return () => {
    if (!Object.keys(changes).length) return;
    localStorage.setItem(TEACHING_KEY, JSON.stringify({ ...readTeaching(), ...changes }));
    window.dispatchEvent(new Event("teaching-saved"));
  };
}
