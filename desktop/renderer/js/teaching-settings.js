import { BANDS, OPTIONS, groupFor, classKey, TEACHING_KEY, teachingFor, cleanPreferences, readTeaching } from "../studio/teaching.js";
import { esc } from "./ui.js";

const labels = { support: "Support", goal: "Practice style", focus: "Language focus", theme: "Preferred context", help: "Instructions in new tests & dictations" };
export function teachingHtml() {
  return `<section class="settings-section" id="teachingStudio">
    <div class="set-pane-head"><h4>My classes</h4>
    <p class="hint">Set this once per class. Your choices follow your account. Instructions for an individual task come first.</p></div>
    <div class="teaching-levels">${Object.entries(BANDS).map(([id,[band]]) => `<button type="button" class="btn btn-secondary btn-sm" data-teach="${id}">${id[0]} Senior<small>${band}</small></button>`).join("")}</div>
    <label class="field"><span class="label">Active group for this level</span><select class="select" id="teachGroup">
      <option value="1">Group 1 · includes earlier material</option><option value="2">Group 2</option><option value="3">Group 3</option>
    </select></label>
    <p class="hint">Each group has separate preferences and review history. This choice applies to new material at this level until you change it.</p>
    <p class="teaching-aim" id="teachAim" aria-live="polite"></p>
    <div class="teaching-fields">${Object.entries(OPTIONS).map(([k,choices]) => `<label class="field"><span class="label">${labels[k]}</span><select class="select" data-choice="${k}">${Object.entries(choices).map(([v,label]) => `<option value="${v}">${esc(label)}</option>`).join("")}</select></label>`).join("")}</div>
    <p id="teachExample" class="hint" aria-live="polite"></p>
    <button class="btn btn-ghost btn-sm" id="teachReset" type="button">Reset this class</button>
    <p class="hint">Practice styles guide original classroom activities, not official exams. Only preference categories are used. No student names are needed.</p>
  </section>`;
}
export function mountTeaching(root, initial) {
  const panel = root.querySelector("#teachingStudio");
  const levels = [...panel.querySelectorAll("[data-teach]")];
  const fields = [...panel.querySelectorAll("[data-choice]")];
  const changes = {};
  const group = panel.querySelector("#teachGroup");
  const store = () => ({ ...readTeaching(), ...changes });
  let current;
  group.onchange = () => { changes[current + ":group"] = Number(group.value); show(current); };
  function show(id) {
    current = id;
    group.value = String(groupFor(id, store()));
    const p = teachingFor(id, store());
    for (const b of levels) b.setAttribute("aria-pressed", String(b.dataset.teach === id));
    for (const f of fields) f.value = p[f.dataset.choice];
    panel.querySelector("#teachAim").textContent = BANDS[id][1];
    const sample = {
      guided: "It is raining. Take your umbrella.",
      balanced: "Take your umbrella. Look at those clouds!",
      stretch: "Why did Mia pack an umbrella on a sunny morning?",
    };
    panel.querySelector("#teachExample").textContent = "Support example · " + (p.support === "stretch" && id === "A_SENIOR" ? "It’s wet. What do you need?" : sample[p.support]);
  }
  for (const b of levels) b.onclick = () => show(b.dataset.teach);
  for (const f of fields) f.onchange = () => {
    changes[classKey(current, store())] = cleanPreferences(Object.fromEntries(fields.map(x => [x.dataset.choice, x.value])));
    show(current);
  };
  panel.querySelector("#teachReset").onclick = () => { changes[classKey(current, store())] = cleanPreferences(); show(current); };
  show(Object.hasOwn(BANDS, initial) ? initial : "A_SENIOR");
  return () => {
    if (!Object.keys(changes).length) return;
    localStorage.setItem(TEACHING_KEY, JSON.stringify({ ...readTeaching(), ...changes }));
    window.dispatchEvent(new Event("teaching-saved"));
  };
}
