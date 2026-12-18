/* Settings → Students & teams: the one place where classes, children's names, avatars and teams are edited
   (js/roster.js is the store). Lingo Arcade, the lessons' games and Practice read the same lists. Every change is
   saved at once (the dialog's Save button is for the other tabs), and changes that arrive by sync show up live. */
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
      <p class="hint">One list for the whole app: Lingo Arcade, the lessons' games and Practice all use these classes, names and teams. Changes are saved as you make them. First names are enough.</p>
    </div>
    <div class="rs-body" id="rsBody"></div>
  </section>`;
}

/** Wire the pane inside the Settings dialog; returns a cleanup function. */
export function mountRoster(root) {
  const body = root.querySelector("#rsBody");
  if (!body) return () => {};
  let classes = R.loadClasses();
  let selId = R.currentClassId() && classes.some((c) => c.id === R.currentClassId()) ? R.currentClassId() : classes[0]?.id || "";
  let creating = !classes.length;
  let delArm = false;
  let delTimer = null;
  const sel = () => classes.find((c) => c.id === selId) || null;
  const edit = (id, mutate) => {
    const changed = R.updateClass(id, mutate);
    classes = R.loadClasses();
    if (!sel() && !creating) selId = classes[0]?.id || "";
    return changed;
  };

  const levelSelect = (id, value, label) => `<select class="select rs-level" id="${id}" aria-label="${esc(label)}">
      <option value="">No level</option>${R.CLASS_LEVELS.map((l) => `<option value="${l.id}" ${value === l.id ? "selected" : ""}>${esc(l.label)}</option>`).join("")}</select>`;

  function listHtml() {
    return `<nav class="rs-classes" aria-label="Classes">
      ${classes.map((c) => `<button type="button" class="rs-class${c.id === selId && !creating ? " on" : ""}" data-pick="${esc(c.id)}" aria-pressed="${c.id === selId && !creating}">
        <span class="rs-class-dot" style="--lvl:var(--lvl-${(c.levelId || "x")[0].toLowerCase()}, var(--brand))" aria-hidden="true">${esc((c.name || "?").trim()[0] || "?")}</span>
        <span class="rs-class-t"><b>${esc(c.name)}</b><small>${c.players.length} ${c.players.length === 1 ? "student" : "students"}${c.levelId ? ` · ${esc(R.levelLabel(c.levelId))}` : ""}</small></span>
      </button>`).join("")}
      <button type="button" class="rs-class rs-new${creating ? " on" : ""}" data-new aria-pressed="${creating}">${icon("plus", "i-sm")}<span class="rs-class-t"><b>New class</b><small>Name it, then add the children</small></span></button>
    </nav>`;
  }

  function createHtml() {
    return `<div class="rs-card rs-create">
      <h5>A new class</h5>
      <div class="rs-row">
        <div class="field"><label class="label" for="rsNewName">Class name</label><input class="input" id="rsNewName" maxlength="30" placeholder="e.g. B Senior, Tuesday" autocomplete="off" spellcheck="false"></div>
        <div class="field"><label class="label" for="rsNewLevel">Level <span class="opt">optional</span></label>${levelSelect("rsNewLevel", "", "Level")}</div>
      </div>
      <div class="field"><label class="label" for="rsNewNames">Children's names <span class="opt">one per line, or paste the whole list</span></label>
        <textarea class="input rs-names" id="rsNewNames" rows="5" placeholder="Maria&#10;Nikos&#10;Eleni" spellcheck="false"></textarea></div>
      <div class="rs-actions">${classes.length ? `<button type="button" class="btn btn-secondary btn-sm" data-cancel-new>Cancel</button>` : ""}<button type="button" class="btn btn-primary btn-sm" data-create>${icon("plus", "i-sm")}Create the class</button></div>
    </div>`;
  }

  function editHtml(cls) {
    const n = cls.teamCount || 2;
    const teamOpts = (pid) => Array.from({ length: n }, (_, i) => `<option value="${i}" ${cls.assign[pid] === i ? "selected" : ""}>${esc(R.teamName(cls, i))}</option>`).join("");
    return `<div class="rs-card rs-head">
        <div class="rs-row">
          <div class="field rs-grow"><label class="label" for="rsName">Class name</label><input class="input" id="rsName" maxlength="30" value="${esc(cls.name)}" autocomplete="off" spellcheck="false"></div>
          <div class="field"><label class="label" for="rsLevel">Level <span class="opt">Practice and suggestions</span></label>${levelSelect("rsLevel", cls.levelId || "", "Level")}</div>
          <button type="button" class="btn btn-sm ${delArm ? "btn-danger" : "btn-danger-ghost"} rs-del" data-del-class>${icon("trash", "i-sm")}${delArm ? "Click again to delete" : "Delete class"}</button>
        </div>
      </div>

      <div class="rs-card">
        <div class="rs-card-head"><h5>Students <em>${cls.players.length}</em></h5>
          ${cls.players.length ? `<button type="button" class="btn btn-ghost btn-sm" data-surprise title="A different avatar and colour for everyone">${icon("shuffle", "i-sm")}Surprise avatars</button>` : ""}</div>
        <div class="rs-add">
          <textarea class="input rs-names" id="rsAdd" rows="1" placeholder="Type a name and press Enter, or paste the whole class list" spellcheck="false" aria-label="Add names"></textarea>
          <button type="button" class="btn btn-primary btn-sm" data-add>${icon("plus", "i-sm")}Add</button>
        </div>
        ${cls.players.length ? `<ol class="rs-students">${cls.players.map((p, i) => {
          const look = playerLook(cls, p);
          return `<li class="rs-student" style="--av:${look.color}">
            <span class="rs-num">${i + 1}</span>
            <button type="button" class="rs-av" data-avatar="${esc(p.id)}" title="Choose ${esc(p.name)}'s avatar" aria-label="Choose ${esc(p.name)}'s avatar">${avatarDisc(look.emoji, look.color, { cls: "sm" })}</button>
            <input class="input rs-pname" data-rename="${esc(p.id)}" value="${esc(p.name)}" maxlength="24" spellcheck="false" aria-label="Name">
            <select class="select rs-team" data-team-of="${esc(p.id)}" aria-label="${esc(p.name)}'s team" style="--team:${teamCrest(cls, cls.assign[p.id] ?? 0).color}">${teamOpts(p.id)}</select>
            <button type="button" class="icon-btn sm rs-x" data-remove="${esc(p.id)}" title="Remove ${esc(p.name)} from the class" aria-label="Remove ${esc(p.name)}">${icon("x", "i-sm")}</button>
          </li>`;
        }).join("")}</ol>` : `<p class="rs-empty">No names yet. Add the children above: their turns, avatars and teams are kept for every game.</p>`}
      </div>

      <div class="rs-card">
        <div class="rs-card-head"><h5>Teams</h5>
          <div class="rs-seg" role="radiogroup" aria-label="Number of teams">${[2, 3, 4].map((k) => `<button type="button" role="radio" aria-checked="${k === n}" class="${k === n ? "on" : ""}" data-teams="${k}">${k} teams</button>`).join("")}</div>
          <button type="button" class="btn btn-secondary btn-sm" data-shuffle ${cls.players.length < 2 ? "disabled" : ""}>${icon("shuffle", "i-sm")}Shuffle teams</button>
        </div>
        <p class="hint">Changing the number of teams, or Shuffle, spreads everyone again at random. Pick a child's team in the list above to move them.</p>
        <div class="rs-teams" style="--cols:${n}">${Array.from({ length: n }, (_, i) => {
          const c = teamCrest(cls, i);
          const members = cls.players.filter((p) => cls.assign[p.id] === i);
          return `<div class="rs-teamcard" style="--team:${c.color}">
            <button type="button" class="rs-crest" data-crest="${i}" title="Choose the team's crest" aria-label="Choose ${esc(R.teamName(cls, i))}'s crest">${crestBadge(c, { cls: "md" })}</button>
            <div class="rs-team-t"><input class="input rs-tname" data-tname="${i}" value="${esc(R.teamName(cls, i))}" maxlength="16" spellcheck="false" aria-label="Team ${i + 1} name">
              <small>${members.length} ${members.length === 1 ? "child" : "children"}${members.length ? `: ${members.map((p) => esc(p.name)).join(", ")}` : ""}</small></div>
          </div>`;
        }).join("")}</div>
      </div>`;
  }

  function render() {
    const cls = sel();
    if (!cls && !creating) creating = true;
    body.innerHTML = `<div class="rs-layout">${listHtml()}<div class="rs-main">${creating ? createHtml() : editHtml(cls)}</div></div>`;
  }

  function pick(id) {
    selId = id;
    creating = false;
    delArm = false;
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

  body.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const cls = sel();
    if (b.dataset.pick) { pick(b.dataset.pick); return; }
    if (b.hasAttribute("data-new")) { creating = true; delArm = false; render(); body.querySelector("#rsNewName")?.focus(); return; }
    if (b.hasAttribute("data-cancel-new")) { creating = false; render(); return; }
    if (b.hasAttribute("data-create")) {
      const name = body.querySelector("#rsNewName").value.trim();
      const made = R.createClass(name, { names: body.querySelector("#rsNewNames").value, levelId: body.querySelector("#rsNewLevel").value });
      classes = R.loadClasses();
      sfx.pop?.();
      pick(made.id);
      return;
    }
    if (!cls) return;
    if (b.hasAttribute("data-add")) { addFrom(body.querySelector("#rsAdd")); return; }
    if (b.dataset.remove) { edit(cls.id, (latest) => R.removePlayer(latest, b.dataset.remove)); sfx.pointsDown?.(); render(); return; }
    if (b.dataset.teams) { edit(cls.id, (latest) => R.setTeamCount(latest, Number(b.dataset.teams))); sfx.tap?.(); render(); return; }
    if (b.hasAttribute("data-shuffle")) { edit(cls.id, (latest) => R.shuffleTeams(latest)); sfx.whoosh?.(); render(); return; }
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

  body.addEventListener("change", (e) => {
    const t = e.target;
    const cls = sel();
    if (!cls) return;
    if (t.id === "rsName") { edit(cls.id, (latest) => { latest.name = t.value.trim().slice(0, 30) || latest.name; }); render(); return; }
    if (t.id === "rsLevel") { edit(cls.id, (latest) => { if (t.value) latest.levelId = t.value; else delete latest.levelId; }); render(); return; }
    if (t.dataset.rename) { edit(cls.id, (latest) => R.renamePlayer(latest, t.dataset.rename, t.value)); render(); return; }
    if (t.dataset.teamOf) {
      edit(cls.id, (latest) => {
        const team = Number(t.value);
        if (!latest.players.some((p) => p.id === t.dataset.teamOf) || team < 0 || team >= latest.teamCount) return false;
        latest.assign[t.dataset.teamOf] = team;
      });
      render(); return;
    }
    if (t.dataset.tname != null) {
      const i = Number(t.dataset.tname);
      edit(cls.id, (latest) => {
        if (i >= latest.teamCount) return false;
        latest.teamNames[i] = t.value.trim() || TEAM_PRESETS[i]?.name || "";
      });
      render();
    }
  });

  body.addEventListener("keydown", (e) => {
    if (e.target.id === "rsAdd" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addFrom(e.target); }
    else if (e.target.id === "rsNewName" && e.key === "Enter") { e.preventDefault(); body.querySelector("#rsNewNames")?.focus(); }
    else if (e.target.matches?.(".rs-pname, .rs-tname, #rsName") && e.key === "Enter") { e.preventDefault(); e.target.blur(); }
  });
  // A pasted list goes straight in.
  body.addEventListener("paste", (e) => {
    if (e.target.id !== "rsAdd") return;
    const text = e.clipboardData?.getData("text") || "";
    if (/[\n,;\t]/.test(text)) { e.preventDefault(); e.target.value = text; addFrom(e.target); }
  });

  // Classes that change elsewhere (sync from another computer) while the pane is open.
  const off = R.onRosterChange(() => {
    if (body.contains(document.activeElement) && document.activeElement.matches("input, textarea")) return;
    classes = R.loadClasses();
    if (!sel() && !creating) selId = classes[0]?.id || "";
    render();
  });
  render();
  return () => { off(); clearTimeout(delTimer); };
}
