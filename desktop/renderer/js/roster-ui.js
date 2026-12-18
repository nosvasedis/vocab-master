/* Settings → Students & teams: the one place where classes, children's names, avatars and teams are edited
   (js/roster.js is the store). Lingo Arcade, the lessons' games and Practice read the same lists. Every change is
   saved at once (the dialog's Save button is for the other tabs), and changes that arrive by sync show up live.
   Layout (2026-12-18 redesign): a row of class tabs; the chosen class's name and level; then two views —
   Students (add, rename, avatar, remove; the team pill moves a child to the next team) and Teams (a board with one
   column per team: crest, name, members; drag a child, or click a child and then a team, or ← → on a child). */
import * as R from "./roster.js";
import { TEAM_PRESETS } from "../arcade/players.js";
import { playerLook, teamCrest, avatarDisc, crestBadge, shuffleAvatars, setTeamCrest } from "../arcade/avatars.js";
import { openAvatarPicker, openCrestPicker } from "../arcade/avatar-picker.js";
import { sfx } from "../arcade/audio.js";
import { esc, icon } from "./html.js";

export function rosterHtml() {
  return `<section class="settings-section rs" id="rosterStudio">
    <div class="set-pane-head">
      <h4>Students &amp; teams</h4>
      <p class="hint">One list for the whole app: Lingo Arcade, the lessons' games and Practice all use these classes, names and teams. Everything here is saved as you go.</p>
    </div>
    <div class="rs-body" id="rsBody"></div>
  </section>`;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const lvlVar = (levelId) => `var(--lvl-${(levelId || "x")[0].toLowerCase()}, var(--brand))`;
const initial = (name) => esc((name || "?").trim()[0]?.toUpperCase() || "?");

/** Wire the pane inside the Settings dialog; returns a cleanup function. */
export function mountRoster(root) {
  const body = root.querySelector("#rsBody");
  if (!body) return () => {};
  let classes = R.loadClasses();
  let selId = R.currentClassId() && classes.some((c) => c.id === R.currentClassId()) ? R.currentClassId() : classes[0]?.id || "";
  let creating = !classes.length;
  let view = "students"; // or "teams"
  let picked = ""; // a child picked up on the Teams board (click, then click a team)
  let delArm = false;
  let delTimer = null;
  let dragId = "";
  const sel = () => classes.find((c) => c.id === selId) || null;
  let saving = false; // our own saves also fire the change event; only changes from elsewhere redraw from it
  const edit = (id, mutate) => {
    saving = true;
    let changed;
    try { changed = R.updateClass(id, mutate); } finally { saving = false; }
    classes = R.loadClasses();
    if (!sel() && !creating) selId = classes[0]?.id || "";
    return changed;
  };
  const moveTo = (cls, pid, team) => edit(cls.id, (latest) => {
    if (!latest.players.some((p) => p.id === pid) || team < 0 || team >= latest.teamCount || latest.assign[pid] === team) return false;
    latest.assign[pid] = team;
  });

  // ---------- markup ----------
  function classBarHtml() {
    return `<div class="rs-classbar" role="tablist" aria-label="Classes">
      ${classes.map((c) => {
        const on = c.id === selId && !creating;
        return `<button type="button" role="tab" class="rs-ctab${on ? " on" : ""}" data-pick="${esc(c.id)}" aria-selected="${on}" tabindex="${on ? 0 : -1}" style="--lvl:${lvlVar(c.levelId)}">
          <span class="rs-cbadge" aria-hidden="true">${initial(c.name)}</span>
          <span class="rs-ctab-t"><b>${esc(c.name)}</b><small>${plural(c.players.length, "student", "students")}</small></span>
        </button>`;
      }).join("")}
      <button type="button" class="rs-ctab rs-cnew${creating ? " on" : ""}" data-new aria-pressed="${creating}">${icon("plus", "i-sm")}<span>New class</span></button>
    </div>`;
  }

  const levelChips = (value, name) => `<div class="rs-levels" role="radiogroup" aria-label="Level">
      ${[{ id: "", label: "No level" }, ...R.CLASS_LEVELS].map((l) => {
        const on = (value || "") === l.id;
        return `<button type="button" role="radio" aria-checked="${on}" class="rs-lvl${on ? " on" : ""}${l.id ? "" : " none"}" data-${name}="${l.id}" style="--lvl:${lvlVar(l.id)}" tabindex="${on ? 0 : -1}">${esc(l.id ? l.label.replace(" Senior", "") : l.label)}${l.id ? "<small> Senior</small>" : ""}</button>`;
      }).join("")}
    </div>`;

  function createHtml() {
    return `<div class="rs-card rs-create">
      <div class="rs-create-head">
        <span class="rs-ico">${icon("users")}</span>
        <div><h5>A new class</h5><p class="hint">Give it a name, pick its level, and add the children. You can change all of it later.</p></div>
      </div>
      <div class="field"><label class="label" for="rsNewName">Class name</label><input class="input" id="rsNewName" maxlength="30" placeholder="e.g. B Senior, Tuesday" autocomplete="off" spellcheck="false"></div>
      <div class="field"><span class="label" id="rsNewLevelLbl">Level <span class="opt">optional · Practice and suggestions use it</span></span>${levelChips("", "rs-new-level")}</div>
      <div class="field"><label class="label" for="rsNewNames">Children's names <span class="opt">one per line, or paste the whole list</span></label>
        <textarea class="input rs-names" id="rsNewNames" rows="6" placeholder="Maria&#10;Nikos&#10;Eleni" spellcheck="false"></textarea></div>
      <div class="rs-actions">${classes.length ? `<button type="button" class="btn btn-secondary btn-sm" data-cancel-new>Cancel</button>` : ""}<button type="button" class="btn btn-primary btn-sm" data-create>${icon("check", "i-sm")}Create the class</button></div>
    </div>`;
  }

  function headHtml(cls) {
    return `<div class="rs-card rs-head" style="--lvl:${lvlVar(cls.levelId)}">
      <span class="rs-cbadge lg" aria-hidden="true">${initial(cls.name)}</span>
      <div class="rs-head-main">
        <label class="rs-name-wrap" title="Rename the class">
          <span class="sr-only">Class name</span>
          <input class="rs-cname" id="rsName" maxlength="30" value="${esc(cls.name)}" autocomplete="off" spellcheck="false">
          ${icon("pencil", "i-sm")}
        </label>
        <div class="rs-head-level"><span class="rs-cap">Level</span>${levelChips(cls.levelId, "rs-level")}</div>
      </div>
    </div>`;
  }

  function viewBarHtml(cls) {
    const n = cls.teamCount || 2;
    const tab = (id, ico, label, count) => `<button type="button" role="tab" class="${view === id ? "on" : ""}" aria-selected="${view === id}" data-view="${id}">${icon(ico, "i-sm")}${label}<em>${count}</em></button>`;
    const tools = view === "students"
      ? (cls.players.length ? `<button type="button" class="btn btn-ghost btn-sm" data-surprise title="A different avatar and colour for everyone">${icon("wand", "i-sm")}Surprise avatars</button>` : "")
      : `<div class="rs-seg" role="radiogroup" aria-label="Number of teams">${[2, 3, 4].map((k) => `<button type="button" role="radio" aria-checked="${k === n}" class="${k === n ? "on" : ""}" data-teams="${k}">${k}</button>`).join("")}</div>
         <span class="rs-cap">teams</span>
         <button type="button" class="btn btn-secondary btn-sm" data-shuffle ${cls.players.length < 2 ? "disabled" : ""} title="Mix everyone into even teams at random">${icon("shuffle", "i-sm")}Shuffle</button>`;
    return `<div class="rs-viewbar">
      <div class="rs-views" role="tablist" aria-label="Show">${tab("students", "users", "Students", cls.players.length)}${tab("teams", "flag", "Teams", n)}</div>
      <div class="rs-tools">${tools}</div>
    </div>`;
  }

  function studentsHtml(cls) {
    const n = cls.teamCount || 2;
    const add = `<div class="rs-add">
        <span class="rs-add-ico">${icon("plus", "i-sm")}</span>
        <textarea class="rs-names rs-add-in" id="rsAdd" rows="1" placeholder="Type a name and press Enter, or paste the whole class list" spellcheck="false" aria-label="Add names"></textarea>
        <button type="button" class="btn btn-primary btn-sm" data-add>Add</button>
      </div>`;
    if (!cls.players.length) {
      return `${add}<div class="rs-empty">
        <span class="rs-ico">${icon("users")}</span>
        <b>No children in ${esc(cls.name)} yet</b>
        <p>Type their first names above, or paste the list from a register or a spreadsheet. Each child gets an avatar and a team straight away.</p>
      </div>`;
    }
    return `${add}<ol class="rs-students">${cls.players.map((p) => {
      const look = playerLook(cls, p);
      const t = cls.assign[p.id] ?? 0;
      const crest = teamCrest(cls, t);
      const next = (t + 1) % n;
      return `<li class="rs-student" style="--av:${look.color}">
        <button type="button" class="rs-av" data-avatar="${esc(p.id)}" title="Choose ${esc(p.name)}'s avatar" aria-label="Choose ${esc(p.name)}'s avatar">${avatarDisc(look.emoji, look.color, { cls: "sm" })}<span class="rs-av-edit" aria-hidden="true">${icon("pencil", "i-sm")}</span></button>
        <input class="rs-pname" data-rename="${esc(p.id)}" value="${esc(p.name)}" maxlength="24" spellcheck="false" aria-label="${esc(p.name)}'s name">
        <button type="button" class="rs-tpill" data-cycle="${esc(p.id)}" style="--team:${crest.color}" title="Move to ${esc(R.teamName(cls, next))}" aria-label="${esc(p.name)} is in ${esc(R.teamName(cls, t))}. Move to ${esc(R.teamName(cls, next))}">${crestBadge(crest, { cls: "xs" })}<span>${esc(R.teamName(cls, t))}</span></button>
        <button type="button" class="icon-btn sm rs-x" data-remove="${esc(p.id)}" title="Remove ${esc(p.name)} from the class" aria-label="Remove ${esc(p.name)}">${icon("x", "i-sm")}</button>
      </li>`;
    }).join("")}</ol>`;
  }

  function teamsHtml(cls) {
    const n = cls.teamCount || 2;
    const sizes = Array.from({ length: n }, (_, i) => cls.players.filter((p) => cls.assign[p.id] === i).length);
    const uneven = cls.players.length && Math.max(...sizes) - Math.min(...sizes) > 1;
    const pickedP = cls.players.find((p) => p.id === picked);
    const hint = pickedP
      ? `${icon("info", "i-sm")}<span>Now click the team <b>${esc(pickedP.name)}</b> should join. Esc puts them back.</span>`
      : uneven
        ? `${icon("alert", "i-sm")}<span>The teams are uneven (${sizes.join(" · ")}). Move a child, or press Shuffle for even teams.</span>`
        : `${icon("info", "i-sm")}<span>Drag a child to another team, or click a child and then the team. Click a crest to change it.</span>`;
    return `<p class="rs-hint${uneven && !pickedP ? " warn" : ""}">${hint}</p>
      <div class="rs-board${pickedP ? " picking" : ""}" style="--cols:${n}">${Array.from({ length: n }, (_, i) => {
        const c = teamCrest(cls, i);
        const members = cls.players.filter((p) => cls.assign[p.id] === i);
        const here = pickedP && cls.assign[pickedP.id] === i;
        return `<section class="rs-team${here ? " here" : ""}" style="--team:${c.color}" data-drop="${i}" aria-label="${esc(R.teamName(cls, i))}">
          <header class="rs-team-head">
            <button type="button" class="rs-crest" data-crest="${i}" title="Choose the team's crest" aria-label="Choose ${esc(R.teamName(cls, i))}'s crest">${crestBadge(c, { cls: "md" })}</button>
            <div class="rs-team-t">
              <input class="rs-tname" data-tname="${i}" value="${esc(R.teamName(cls, i))}" maxlength="16" spellcheck="false" aria-label="Team ${i + 1} name">
              <small>${plural(members.length, "child", "children")}</small>
            </div>
          </header>
          <ul class="rs-members">${members.map((p) => {
            const look = playerLook(cls, p);
            return `<li><button type="button" class="rs-chip${p.id === picked ? " picked" : ""}" draggable="true" data-member="${esc(p.id)}" aria-pressed="${p.id === picked}" title="Drag, or click and then a team · ← → move">${avatarDisc(look.emoji, look.color, { cls: "xs" })}<span>${esc(p.name)}</span></button></li>`;
          }).join("")}</ul>
          ${pickedP && !here ? `<button type="button" class="rs-drop-here" data-move-here="${i}">${icon("arrow-right", "i-sm")}Move ${esc(pickedP.name)} here</button>` : members.length ? "" : `<p class="rs-team-empty">Drop children here</p>`}
        </section>`;
      }).join("")}</div>`;
  }

  function dangerHtml(cls) {
    return `<div class="rs-danger">
      <button type="button" class="btn btn-sm ${delArm ? "btn-danger" : "btn-danger-ghost"}" data-del-class>${icon("trash", "i-sm")}${delArm ? `Click again to delete ${esc(cls.name)}` : "Delete this class"}</button>
      ${delArm ? `<span class="rs-cap">Its names, teams and turn history go too.</span>` : ""}
    </div>`;
  }

  // Re-rendering replaces the inputs: put the focus back where the teacher was (e.g. clicking from one name to the next).
  const focusKey = (el) => {
    if (!el || !body.contains(el)) return "";
    if (el.id) return `#${el.id}`;
    for (const a of ["rename", "tname", "member", "cycle", "avatar", "crest", "pick", "view", "teams", "rsLevel", "rsNewLevel"]) {
      const v = el.dataset?.[a];
      if (v != null) return `[data-${a.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}="${CSS.escape(v)}"]`;
    }
    return "";
  };

  function render() {
    const keep = focusKey(document.activeElement);
    const caret = document.activeElement?.selectionStart;
    const cls = sel();
    if (!cls && !creating) creating = true;
    if (cls && picked && !cls.players.some((p) => p.id === picked)) picked = "";
    body.innerHTML = `${classBarHtml()}<div class="rs-main">${creating ? createHtml()
      : `${headHtml(cls)}<div class="rs-card rs-view">${viewBarHtml(cls)}${view === "students" ? studentsHtml(cls) : teamsHtml(cls)}</div>${dangerHtml(cls)}`}</div>`;
    if (keep) {
      const el = body.querySelector(keep);
      if (el) { el.focus({ preventScroll: true }); if (caret != null && el.setSelectionRange) try { el.setSelectionRange(caret, caret); } catch { /* not a text field */ } }
    }
  }

  function pick(id) {
    selId = id;
    creating = false;
    delArm = false;
    picked = "";
    R.setCurrentClassId(id);
    render();
  }

  function addFrom(el) {
    const cls = sel();
    if (!cls || !el?.value.trim()) return;
    let ids = [];
    edit(cls.id, (latest) => { ids = R.addNames(latest, el.value); return ids.length > 0; });
    if (ids.length) sfx.pop?.();
    render();
    body.querySelector("#rsAdd")?.focus();
  }

  const avpHost = () => {
    const host = document.createElement("div");
    host.className = "arcade-skin rs-avp-host";
    document.body.appendChild(host);
    return host;
  };

  // ---------- events ----------
  body.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    const cls = sel();
    // Teams board: with a child picked up, a click anywhere on another team's column moves them there.
    if (cls && picked && !b?.dataset.member) {
      const col = e.target.closest("[data-drop]");
      if (col && !e.target.closest("input, [data-crest]")) {
        if (moveTo(cls, picked, Number(col.dataset.drop))) sfx.whoosh?.();
        const id = picked;
        picked = "";
        render();
        body.querySelector(`[data-member="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
        return;
      }
    }
    if (!b || b.disabled) return;
    if (b.dataset.pick) { pick(b.dataset.pick); return; }
    if (b.hasAttribute("data-new")) { creating = true; delArm = false; render(); body.querySelector("#rsNewName")?.focus(); return; }
    if (b.hasAttribute("data-cancel-new")) { creating = false; render(); return; }
    if (b.dataset.rsNewLevel != null) {
      body.querySelectorAll("[data-rs-new-level]").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", String(on)); x.tabIndex = on ? 0 : -1; });
      return;
    }
    if (b.hasAttribute("data-create")) {
      const name = body.querySelector("#rsNewName").value.trim();
      const levelId = body.querySelector("[data-rs-new-level].on")?.dataset.rsNewLevel || "";
      const made = R.createClass(name, { names: body.querySelector("#rsNewNames").value, levelId });
      classes = R.loadClasses();
      sfx.pop?.();
      view = "students";
      pick(made.id);
      return;
    }
    if (!cls) return;
    if (b.dataset.view) { view = b.dataset.view; picked = ""; sfx.tap?.(); render(); return; }
    if (b.dataset.rsLevel != null) {
      edit(cls.id, (latest) => { if (b.dataset.rsLevel) latest.levelId = b.dataset.rsLevel; else delete latest.levelId; });
      sfx.tap?.(); render(); return;
    }
    if (b.hasAttribute("data-add")) { addFrom(body.querySelector("#rsAdd")); return; }
    if (b.dataset.remove) { edit(cls.id, (latest) => R.removePlayer(latest, b.dataset.remove)); sfx.pointsDown?.(); render(); return; }
    if (b.dataset.cycle) {
      const t = cls.assign[b.dataset.cycle] ?? 0;
      moveTo(cls, b.dataset.cycle, (t + 1) % (cls.teamCount || 2));
      sfx.tap?.(); render(); return;
    }
    if (b.dataset.member) { picked = picked === b.dataset.member ? "" : b.dataset.member; sfx.tap?.(); render(); return; }
    if (b.dataset.teams) { edit(cls.id, (latest) => R.setTeamCount(latest, Number(b.dataset.teams))); picked = ""; sfx.tap?.(); render(); return; }
    if (b.hasAttribute("data-shuffle")) { edit(cls.id, (latest) => R.shuffleTeams(latest)); picked = ""; sfx.whoosh?.(); render(); return; }
    if (b.hasAttribute("data-surprise")) { edit(cls.id, (latest) => shuffleAvatars(latest)); sfx.sparkle?.(); render(); return; }
    if (b.hasAttribute("data-del-class")) {
      if (!delArm) {
        delArm = true;
        render();
        clearTimeout(delTimer);
        delTimer = setTimeout(() => { if (delArm) { delArm = false; if (body.isConnected) render(); } }, 4000);
        return;
      }
      delArm = false;
      R.deleteClass(cls.id);
      classes = R.loadClasses();
      selId = classes[0]?.id || "";
      creating = !classes.length;
      render();
      return;
    }
    if (b.dataset.avatar) {
      const host = avpHost();
      openAvatarPicker({ root: host, cls, playerId: b.dataset.avatar, sfx, esc, ownEscape: true, onChange(patch, playerId) {
        edit(cls.id, (latest) => {
          const player = latest.players.find((p) => p.id === playerId);
          if (!player) return false;
          Object.assign(player, patch);
        });
        render();
      }, onClosed() { host.remove(); } });
      return;
    }
    if (b.dataset.crest != null) {
      const host = avpHost();
      openCrestPicker({
        root: host, cls, teamIndex: Number(b.dataset.crest), sfx, esc, ownEscape: true,
        teamName: (i) => R.teamName(cls, i),
        onRename(i, name) {
          cls.teamNames[i] = name;
          edit(cls.id, (latest) => {
            if (i >= latest.teamCount) return false;
            latest.teamNames[i] = name;
          });
          render();
        },
        onChange(patch) {
          const i = Number(b.dataset.crest);
          edit(cls.id, (latest) => {
            if (i >= latest.teamCount) return false;
            setTeamCrest(latest, i, patch);
          });
          render();
        },
        onClosed() { host.remove(); },
      });
    }
  });

  // A text field commits on blur, before the focus reaches what the teacher clicked: draw again once it has, so
  // that the click lands (e.g. from one child's name straight into the next).
  const later = () => setTimeout(() => { if (body.isConnected) render(); }, 0);
  body.addEventListener("change", (e) => {
    const t = e.target;
    const cls = sel();
    if (!cls) return;
    if (t.id === "rsName") { edit(cls.id, (latest) => { latest.name = t.value.trim().slice(0, 30) || latest.name; }); later(); return; }
    if (t.dataset.rename) { edit(cls.id, (latest) => R.renamePlayer(latest, t.dataset.rename, t.value)); later(); return; }
    if (t.dataset.tname != null) {
      const i = Number(t.dataset.tname);
      edit(cls.id, (latest) => {
        if (i >= latest.teamCount) return false;
        latest.teamNames[i] = t.value.trim() || TEAM_PRESETS[i]?.name || "";
      });
      later();
    }
  });

  // Arrow keys inside a radio/tab row (classes, levels, views, team count) move the choice, like the Worksheets cards.
  const ROWS = [".rs-classbar [data-pick]", "[data-rs-level]", "[data-rs-new-level]", "[data-view]", "[data-teams]"];
  body.addEventListener("keydown", (e) => {
    const t = e.target;
    if (t.id === "rsAdd" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addFrom(t); return; }
    if (t.id === "rsNewName" && e.key === "Enter") { e.preventDefault(); body.querySelector("#rsNewNames")?.focus(); return; }
    if (t.matches?.(".rs-pname, .rs-tname, #rsName") && (e.key === "Enter" || e.key === "Escape")) {
      if (e.key === "Escape") { t.value = t.defaultValue; e.stopPropagation(); }
      e.preventDefault(); t.blur(); return;
    }
    if (e.key === "Escape" && picked) { e.preventDefault(); e.stopPropagation(); const id = picked; picked = ""; render(); body.querySelector(`[data-member="${CSS.escape(id)}"]`)?.focus(); return; }
    const cls = sel();
    if (cls && t.dataset?.member && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      const n = cls.teamCount || 2;
      const team = (cls.assign[t.dataset.member] ?? 0) + (e.key === "ArrowRight" ? 1 : -1);
      if (team >= 0 && team < n && moveTo(cls, t.dataset.member, team)) { sfx.tap?.(); render(); }
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const row = ROWS.find((s) => t.matches?.(s));
      if (!row) return;
      const all = [...body.querySelectorAll(row)];
      const next = all[(all.indexOf(t) + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length];
      if (next) { e.preventDefault(); next.focus(); next.click(); }
    }
  });
  // A pasted list goes straight in.
  body.addEventListener("paste", (e) => {
    if (e.target.id !== "rsAdd") return;
    const text = e.clipboardData?.getData("text") || "";
    if (/[\n,;\t]/.test(text)) { e.preventDefault(); e.target.value = text; addFrom(e.target); }
  });
  // The add box grows with a pasted or typed list (Shift+Enter makes a new line).
  body.addEventListener("input", (e) => {
    if (e.target.id !== "rsAdd") return;
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`;
  });

  // Teams board: drag a child to another team.
  body.addEventListener("dragstart", (e) => {
    const chip = e.target.closest?.("[data-member]");
    if (!chip) return;
    dragId = chip.dataset.member;
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", dragId); } catch { /* some engines refuse */ }
    requestAnimationFrame(() => chip.classList.add("dragging"));
    body.querySelector(".rs-board")?.classList.add("dragging");
  });
  body.addEventListener("dragend", () => {
    dragId = "";
    body.querySelectorAll(".dragging, .over").forEach((x) => x.classList.remove("dragging", "over"));
  });
  body.addEventListener("dragover", (e) => {
    const col = dragId && e.target.closest?.("[data-drop]");
    if (!col) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    body.querySelectorAll("[data-drop].over").forEach((x) => x !== col && x.classList.remove("over"));
    col.classList.add("over");
  });
  body.addEventListener("dragleave", (e) => {
    const col = e.target.closest?.("[data-drop]");
    if (col && !col.contains(e.relatedTarget)) col.classList.remove("over");
  });
  body.addEventListener("drop", (e) => {
    const col = dragId && e.target.closest?.("[data-drop]");
    const cls = sel();
    if (!col || !cls) return;
    e.preventDefault();
    const id = dragId;
    dragId = "";
    picked = "";
    if (moveTo(cls, id, Number(col.dataset.drop))) sfx.whoosh?.();
    render();
  });

  // Classes that change elsewhere (sync from another computer) while the pane is open.
  const off = R.onRosterChange(() => {
    if (saving) return;
    if (body.contains(document.activeElement) && document.activeElement.matches("input, textarea")) return;
    classes = R.loadClasses();
    if (!sel() && !creating) selId = classes[0]?.id || "";
    render();
  });
  render();
  return () => { off(); clearTimeout(delTimer); };
}
