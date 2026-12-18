/* Projector mode — the class game: the whole class, the class's teams or its children one by one take turns at the
 * lines of the paper. Who plays comes from the one class list of the app (js/roster.js, edited in Settings →
 * Students & teams): its teams with their names and crests, the children with their avatars, who is away today, and
 * fair turns (whoever has waited longest answers next, across games and days: arcade/players.js). The line whose
 * turn it is carries the answerer's badge in its margin; the teacher reveals it (the projector writes the answer in)
 * and marks it right (Y) or wrong (N) or skips it (S) with the buttons by the answering team's card in the footer,
 * so nothing covers the paper — or marks it straight away, which reveals it too. Right answers score by streak, the
 * score flies to the team's card, streaks get a cheer, a finished part gets its stars and the finished sheet a
 * podium. Effects are drawn inside the projector (so they show in full screen too). The rules are pure:
 * studio/projector-play.js. */
import { esc, icon } from "../ui.js";
import { play as sound } from "../../arcade/audio.js";
import { confetti } from "../../arcade/fx.js";
import { newGame, carryScores, judge, unjudge, starsFor, ranking, starPlayer, streakCheer, TEAM_LOOKS, CLASS_LOOK } from "../../studio/projector-play.js";
import * as R from "../roster.js";
import * as P from "../../arcade/players.js";
import * as A from "../../arcade/avatars.js";

const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* ── Effects, drawn in the projector's own layer ──────────────────────────────────────────────────────── */
export function fxLayer(root) {
  const layer = document.createElement("div");
  layer.className = "pj-fx";
  root.append(layer);
  const at = (el) => {
    const r = el.getBoundingClientRect();
    const o = root.getBoundingClientRect();
    return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, r };
  };
  const COLORS = ["#fbbf24", "#34d399", "#8b7dff", "#f472b6", "#38bdf8", "#ffffff"];
  return {
    /** A burst of stars and dots with a ring, from the middle of an element. */
    burst(el, { count = 16, color = "#34d399", size = 1 } = {}) {
      if (!el || reduced()) return;
      const { x, y } = at(el);
      const ringEl = document.createElement("i");
      ringEl.className = "pj-fx-ring";
      ringEl.style.cssText = `left:${x}px;top:${y}px;color:${color}`;
      layer.append(ringEl);
      ringEl.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 0.9 }, { transform: `translate(-50%,-50%) scale(${2.6 * size})`, opacity: 0 }], { duration: 560, easing: "cubic-bezier(.16,1,.3,1)" }).onfinish = () => ringEl.remove();
      for (let i = 0; i < count; i++) {
        const s = document.createElement("i");
        const star = i % 3 === 0;
        s.className = star ? "pj-fx-star" : "pj-fx-dot";
        if (star) s.textContent = "✦";
        s.style.cssText = `left:${x}px;top:${y}px;color:${i % 2 ? color : COLORS[i % COLORS.length]};font-size:${(star ? 14 + Math.random() * 14 : 7 + Math.random() * 6) * size}px`;
        layer.append(s);
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const d = (60 + Math.random() * 90) * size;
        s.animate([
          { transform: "translate(-50%,-50%) scale(.3)", opacity: 1 },
          { transform: `translate(calc(-50% + ${Math.cos(a) * d * 0.75}px), calc(-50% + ${Math.sin(a) * d * 0.75}px)) scale(1.1) rotate(90deg)`, opacity: 1, offset: 0.55 },
          { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d + 24}px)) scale(.3) rotate(180deg)`, opacity: 0 },
        ], { duration: 700 + Math.random() * 300, easing: "cubic-bezier(.16,1,.3,1)" }).onfinish = () => s.remove();
      }
    },
    /** "+125" rising from a line and flying into a team's card. */
    flyPoints(fromEl, toEl, text, color, done) {
      if (!fromEl) { done?.(); return; }
      const a = at(fromEl);
      const n = document.createElement("b");
      n.className = "pj-fx-points";
      n.textContent = text;
      n.style.cssText = `left:${a.x}px;top:${a.y}px;--c:${color}`;
      layer.append(n);
      if (reduced() || !toEl) { setTimeout(() => { n.remove(); done?.(); }, reduced() ? 300 : 900); return; }
      const b = at(toEl);
      n.animate([
        { transform: "translate(-50%,-50%) scale(.4)", opacity: 0 },
        { transform: "translate(-50%,-140%) scale(1.25)", opacity: 1, offset: 0.25 },
        { transform: "translate(-50%,-160%) scale(1.15)", opacity: 1, offset: 0.5 },
        { transform: `translate(calc(-50% + ${b.x - a.x}px), calc(-50% + ${b.y - a.y}px)) scale(.55)`, opacity: 0.6 },
      ], { duration: 1050, easing: "cubic-bezier(.6,0,.3,1)" }).onfinish = () => { n.remove(); done?.(); };
    },
    /** A word across the stage ("On fire!"). */
    cheer(text, { color = "#fbbf24", sub = "" } = {}) {
      const n = document.createElement("div");
      n.className = "pj-fx-cheer";
      n.style.setProperty("--c", color);
      n.innerHTML = `<b>${[...text].map((ch, i) => `<span style="--i:${i}">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("")}</b>${sub ? `<small>${esc(sub)}</small>` : ""}`;
      layer.append(n);
      setTimeout(() => n.remove(), reduced() ? 900 : 1700);
    },
    confetti(opts) { return confetti(layer, opts); },
    shake(el) {
      if (!el?.animate || reduced()) return;
      el.animate([0, -1, 1, -0.7, 0.5, -0.25, 0].map((k) => ({ transform: `translateX(${k * 9}px)` })), { duration: 440, easing: "ease-out" });
    },
    pop(el, scale = 1.14) {
      if (!el?.animate || reduced()) return;
      el.animate([{ transform: "scale(1)" }, { transform: `scale(${scale})` }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" });
    },
    layer,
  };
}

/** Count a number up in an element. */
export function countUp(el, to, from = Number(el?.textContent) || 0, ms = 650) {
  if (!el) return;
  if (reduced() || from === to) { el.textContent = String(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    if (!el.isConnected) return;
    const p = Math.min(1, (t - t0) / ms);
    el.textContent = String(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ── The game ─────────────────────────────────────────────────────────────────────────────────────────── */
const MODES = [
  { id: "class", label: "Whole class", hint: "Everyone answers together for one class score. Beat your best!" },
  { id: "teams", label: "Teams", hint: "The teams from Students & teams take turns, and their members take turns answering." },
  { id: "players", label: "Players", hint: "Each child answers in turn and scores for themselves. Turns go round fairly." },
];
const MODE_IDS = MODES.map((m) => m.id);

/**
 * The scoreboard, who answers, and the game's settings. opts: { dock (element for the team cards), menu (the
 * settings popover), button (the bar's Game button), fx, saved: { on, mode }, onSave(prefs), onChange(info),
 * onVerdict("1" | "0" | "skip") (the ✓ ✗ ↷ buttons), onManage() (open Settings → Students & teams) }.
 */
export function classGame({ dock, menu, button, fx, saved = {}, onSave = () => {}, onChange = () => {}, onVerdict = () => {}, onManage = null }) {
  // Before the class list (2026-12): { teams: 1–4, names } → whole class or teams.
  const legacy = saved.mode ? null : Number(saved.teams) > 1 ? "teams" : saved.teams ? "class" : null;
  const prefs = { on: !!saved.on, mode: MODE_IDS.includes(saved.mode) ? saved.mode : legacy || (MODE_IDS.includes(localStorage.getItem("vm_arcade_mode")) ? localStorage.getItem("vm_arcade_mode") : "class") };
  let classes = R.loadClasses();
  let classId = R.currentClassId();
  if (!classes.some((c) => c.id === classId)) classId = classes[0]?.id || "";
  const absent = new Set(); // away today (not saved, like the arcade)
  let lu = null;          // the line-up of named children (arcade/players.js), null for the whole class / plain teams
  let game = null;
  let pending = false;      // a line is shown and waits for ✓ ✗ ↷
  let spinning = 0;
  const cls = () => classes.find((c) => c.id === classId) || null;

  /** The sides and who answers, from the class as it is now. keep: carry the scores of the sides still playing. */
  const lineUp = ({ keep = false } = {}) => {
    const c = cls() ? R.getClass(classId) : null; // a fresh copy: the line-up fills in missing teams on it
    const old = { game, lu };
    lu = null;
    if (prefs.mode !== "class" && c) {
      const p = P.createPlay({
        mode: prefs.mode, cls: c, absent, teamCount: c.teamCount || 2, teamNames: c.teamNames || [],
        startTeam: R.nextStartTeam(c.id), history: R.turnHistory(c.id),
        onTurn: (id, at) => R.recordTurn(c.id, id, at),
      });
      if (p.mode !== "class") lu = p;
    }
    let looks;
    if (lu?.mode === "teams") looks = lu.teams.map((t) => ({ id: `team:${t.name}`, kind: "team", name: t.name, emoji: t.emoji, color: t.color, shape: t.shape }));
    else if (lu?.mode === "players") looks = lu.players.map((p) => ({ id: p.id, kind: "player", name: p.name, emoji: p.emoji, color: p.color }));
    else if (prefs.mode === "teams") {
      // No names yet: the class's teams (or two) without members.
      const n = Math.max(2, Math.min(4, c?.teamCount || 2));
      looks = Array.from({ length: n }, (_, i) => ({ ...TEAM_LOOKS[i], ...(c ? A.teamCrest(c, i) : {}), id: `team:${c ? R.teamName(c, i) : TEAM_LOOKS[i].name}`, kind: "team", name: c ? R.teamName(c, i) : TEAM_LOOKS[i].name }));
    } else looks = [{ ...CLASS_LOOK, id: "class", kind: "class", name: c?.name || CLASS_LOOK.name }];
    game = newGame(looks);
    if (keep && old.game) {
      carryScores(old.game, game);
      // The turn stays where it was: the same team, the same child (if they're still here).
      const was = old.game.sides[old.game.turn];
      const upId = old.lu ? P.current(old.lu).player?.id : null;
      if (lu && upId && lu.players.some((p) => p.id === upId)) P.choose(lu, { player: upId });
      else if (lu?.mode === "teams") { const t = game.sides.findIndex((s) => s.id === was?.id); if (t >= 0) P.choose(lu, { team: t }); }
      else { const t = game.sides.findIndex((s) => s.id === was?.id); if (t >= 0) game.turn = t; }
    }
    syncTurn();
  };
  const syncTurn = () => {
    if (lu?.mode === "teams") game.turn = lu.team;
    else if (lu?.mode === "players") game.turn = Math.max(0, lu.players.findIndex((p) => p.id === lu.player));
  };
  /** A new game: scores to nought, and (teams) the next team in line starts. */
  const newRound = () => {
    lineUp();
    const c = cls();
    if (c && lu?.mode === "teams") R.advanceStartTeam(c.id);
  };
  const upNow = () => ({ side: game.sides[game.turn] || game.sides[0], player: lu ? P.current(lu).player : null });
  const scored = () => game.sides.some((s) => s.tried);

  const api = {
    get on() { return prefs.on; },
    get game() { return game; },
    get sides() { return game.sides; },
    get turnSide() { return upNow().side; },
    /** "class", "teams" or "players": how it is played now. */
    get mode() { return lu?.mode || (game.sides.length > 1 ? "teams" : "class"); },
    get pending() { return pending; },
  };

  const save = () => onSave({ on: prefs.on, mode: prefs.mode });
  /** A side's badge (light DOM): a team crest, a child's avatar, the class star. */
  const badge = (s, size = "sm") => (!s ? "" : s.kind === "player" ? A.avatarDisc(s.emoji, s.color, { cls: size }) : s.kind === "team" ? A.crestBadge(s, { cls: size }) : `<span class="pj-star-badge ${size}" style="--c:${s.color}">${esc(s.emoji)}</span>`);

  /* The scoreboard in the footer. The answering side's card carries ✓ ✗ ↷ while a line waits to be marked. */
  const judgeHtml = () => `<div class="pj-judge-bar" role="group" aria-label="Mark the answer">
      <button type="button" class="ok" data-verdict="1" aria-label="Right (Y)" title="Right (Y)"><span>✓</span><kbd>Y</kbd></button>
      <button type="button" class="no" data-verdict="0" aria-label="Wrong (N)" title="Wrong (N)"><span>✗</span><kbd>N</kbd></button>
      <button type="button" class="skip" data-verdict="skip" aria-label="Skip, no points (S)" title="Skip, no points (S)"><span>↷</span><kbd>S</kbd></button>
    </div>`;
  const streakHtml = (s) => `<span class="pj-streak${s.streak >= 2 ? " lit" : ""}" data-streak title="Answers in a row">🔥<b>${s.streak}</b></span>`;
  const drawDock = () => {
    dock.classList.toggle("hidden", !prefs.on);
    button.classList.toggle("on", prefs.on);
    button.setAttribute("aria-pressed", String(prefs.on));
    const mode = api.mode;
    button.querySelector("span").textContent = !prefs.on ? "Game" : mode === "teams" ? `${game.sides.length} teams` : mode === "players" ? "Players" : "Class game";
    if (!prefs.on) { dock.innerHTML = ""; return; }
    const { side: up, player } = upNow();
    const spin = lu && !pending ? `<button type="button" class="pj-spin" data-spin aria-label="Pick someone else at random" title="Pick someone else at random">🎲</button>` : "";
    if (mode === "players") {
      const lead = ranking(game)[0];
      dock.innerHTML = `<div class="pj-teams players">
        <div class="pj-slot up${pending ? " judging" : ""}" style="--c:${up.color}">
          <div class="pj-team turn" data-team="${game.turn}" style="--c:${up.color}">
            <span class="pj-team-badge">${badge(up, "md")}</span>
            <span class="pj-team-text"><small>${esc(up.name)}</small><b data-score>${up.score}</b></span>
            ${streakHtml(up)}
            <span class="pj-team-turn">Your turn</span>
          </div>${pending ? judgeHtml() : ""}</div>
        ${spin}
        <span class="pj-lead" title="Top score">🏆<span>${lead && lead.score > 0 ? `${esc(lead.name)} <b>${lead.score}</b>` : `${game.sides.length} playing`}</span></span>
      </div>`;
      return;
    }
    const solo = game.sides.length === 1;
    dock.innerHTML = `<div class="pj-teams${solo ? " solo" : ""} n${game.sides.length}">${game.sides.map((s, i) => {
      const turn = i === game.turn;
      const card = `<${solo ? "div" : "button type=\"button\""} class="pj-team${!solo && turn ? " turn" : ""}" data-team="${i}" style="--c:${s.color}" ${solo ? "" : `aria-label="${esc(s.name)}: ${s.score} points${turn ? "" : `. Give the turn to ${esc(s.name)}`}"`}>
        <span class="pj-team-badge" title="${esc(s.name)}">${badge(s, "md")}</span>
        <span class="pj-team-text"><small>${esc(s.name)}</small><b data-score>${s.score}</b></span>
        ${solo ? `<span class="pj-team-acc"><small>Right</small><b data-right>${s.right}/${s.tried}</b></span>` : ""}
        ${streakHtml(s)}
        ${!solo ? `<span class="pj-team-turn">${turn && player ? `${A.avatarDisc(player.emoji, player.color, { cls: "xs" })}<b>${esc(player.name)}</b>` : "Turn"}</span>` : ""}
      </${solo ? "div" : "button"}>`;
      return `<div class="pj-slot${turn ? " up" : ""}${turn && pending ? " judging" : ""}" style="--c:${s.color}">${card}${turn && pending ? judgeHtml() : ""}</div>`;
    }).join("")}${spin}</div>`;
  };
  dock.addEventListener("click", (e) => {
    const v = e.target.closest("[data-verdict]");
    if (v) { onVerdict(v.dataset.verdict); return; }
    if (e.target.closest("[data-spin]")) { spinPick(); return; }
    const b = e.target.closest("button[data-team]");
    if (!b || pending || api.mode !== "teams") return;
    const i = Number(b.dataset.team);
    if (i === game.turn) return;
    if (lu) P.choose(lu, { team: i });
    game.turn = i;
    syncTurn();
    sound("turn");
    drawDock();
    onChange();
  });

  /** 🎲 Someone else answers: a quick shuffle through who could, landing on a random child who hasn't had a turn. */
  const spinPick = () => {
    if (!lu || pending || spinning) return;
    const { pick, pool } = P.spin(lu);
    if (!pick) return;
    const faces = pool.length > 1 ? pool : [pick];
    const target = () => dock.querySelector(api.mode === "players" ? ".pj-slot.up .pj-team-badge" : ".pj-slot.up .pj-team-turn");
    let k = 0;
    const steps = reduced() ? 0 : 9;
    const tick = () => {
      const el = target();
      if (k >= steps || !el) {
        spinning = 0;
        syncTurn();
        sound("turn");
        drawDock();
        fx.pop(dock.querySelector(".pj-slot.up .pj-team"), 1.08);
        onChange();
        return;
      }
      const f = faces[(k + Math.floor(Math.random() * faces.length)) % faces.length];
      el.innerHTML = api.mode === "players" ? A.avatarDisc(f.emoji, f.color, { cls: "md" }) : `${A.avatarDisc(f.emoji, f.color, { cls: "xs" })}<b>${esc(f.name)}</b>`;
      sound("tick", { gain: 0.6, rate: 1 + k * 0.03 });
      k++;
      spinning = setTimeout(tick, 60 + k * k * 4);
    };
    spinning = 1;
    tick();
  };

  /* Settings: which class, how to lu, who is away today, the teams; a new game. The class list itself is edited
     in Settings → Students & teams. */
  const chip = (c, p) => {
    const away = absent.has(p.id);
    const look = A.playerLook(c, p);
    return `<button type="button" class="pj-chip${away ? " away" : ""}" data-away="${esc(p.id)}" aria-pressed="${away}" style="--c:${look.color}" title="${away ? `${esc(p.name)} is away today: tap when they're back` : `Tap if ${esc(p.name)} is away today`}">${A.avatarDisc(look.emoji, look.color, { cls: "xs" })}<b>${esc(p.name)}</b>${away ? "<em>away</em>" : ""}</button>`;
  };
  const drawMenu = () => {
    const c = cls() ? R.getClass(classId) : null;
    const mode = MODES.find((m) => m.id === prefs.mode);
    const manage = onManage ? `<button type="button" class="pj-btn ghost sm" data-manage>${icon("settings", "i-sm")}Students &amp; teams</button>` : "";
    let who = "";
    if (prefs.mode !== "class") {
      if (!classes.length) {
        who = `<div class="pj-menu-empty"><p>${prefs.mode === "teams" ? "Two teams, Rockets and Tigers, until you add your class." : "Players need the children's names."} Add your class once in Students &amp; teams: every game, lesson and Practice uses the same names, avatars and teams.</p>${onManage ? `<button type="button" class="pj-btn primary sm" data-manage>${icon("plus", "i-sm")}Add a class</button>` : ""}</div>`;
      } else if (!c?.players.length) {
        who = `<div class="pj-menu-empty"><p>${esc(c?.name || "This class")} has no names yet${prefs.mode === "teams" ? ", so the teams play without them" : ", so it plays as the whole class"}.</p>${onManage ? `<button type="button" class="pj-btn primary sm" data-manage>${icon("plus", "i-sm")}Add names</button>` : ""}</div>`;
      } else if (prefs.mode === "teams") {
        const n = c.teamCount || 2;
        P.fillTeams(c, c.players.map((p) => p.id), n);
        who = `<div class="pj-menu-bar"><small>Tap a name if they're away today</small><button type="button" class="pj-btn ghost sm" data-shuffle title="New random teams from today's class">${icon("shuffle", "i-sm")}Shuffle teams</button></div>
          <div class="pj-menu-cols" style="--cols:${n}">${Array.from({ length: n }, (_, ti) => {
            const members = c.players.filter((p) => c.assign[p.id] === ti);
            const crest = A.teamCrest(c, ti);
            return `<div class="pj-menu-col" style="--c:${crest.color}"><div class="pj-menu-col-head">${A.crestBadge(crest, { cls: "sm" })}<b>${esc(R.teamName(c, ti))}</b><small>${members.filter((p) => !absent.has(p.id)).length}</small></div>
              <div class="pj-menu-chips">${members.map((p) => chip(c, p)).join("") || `<small class="pj-menu-none">Nobody yet</small>`}</div></div>`;
          }).join("")}</div>`;
      } else {
        who = `<div class="pj-menu-bar"><small>Tap a name if they're away today</small><small>${c.players.filter((p) => !absent.has(p.id)).length} of ${c.players.length} playing</small></div>
          <div class="pj-menu-chips roster">${c.players.map((p) => chip(c, p)).join("")}</div>`;
      }
    }
    const classRow = classes.length ? `<div class="pj-menu-class">
        <label class="pj-select">${icon("users", "i-sm")}<select data-class aria-label="Class">${classes.map((k) => `<option value="${esc(k.id)}" ${k.id === classId ? "selected" : ""}>${esc(k.name)}${k.levelId ? ` · ${esc(R.levelLabel(k.levelId))}` : ""} · ${k.players.length}</option>`).join("")}</select>${icon("chevron-down", "i-sm")}</label>
        ${manage}
      </div>` : "";
    menu.innerHTML = `<div class="pj-menu-card" role="dialog" aria-label="Class game">
      <div class="pj-menu-head"><span class="pj-menu-ico">${icon("trophy")}</span><div><b>Class game</b><small>Reveal a line, then mark it right or wrong (or skip it) before the next one. Right answers score; streaks score more.</small></div></div>
      ${classRow}
      <div class="pj-seg pj-seg-wide" role="radiogroup" aria-label="How to play">
        ${MODES.map((m) => `<button type="button" role="radio" aria-checked="${m.id === prefs.mode}" class="${m.id === prefs.mode ? "active" : ""}" data-mode="${m.id}">${m.label}</button>`).join("")}
      </div>
      <p class="pj-menu-note">${mode.hint}</p>
      ${who}
      <div class="pj-menu-keys"><span><kbd>Space</kbd> reveal</span><span><kbd>Y</kbd> right</span><span><kbd>N</kbd> wrong</span><span><kbd>S</kbd> skip</span></div>
      <div class="pj-menu-actions">
        ${prefs.on ? `<button type="button" class="pj-btn ghost" data-game-off>${icon("x", "i-sm")}Stop the game</button><button type="button" class="pj-btn" data-game-new>${icon("refresh", "i-sm")}New game</button>` : ""}
        <button type="button" class="pj-btn primary" data-game-start>${icon(prefs.on ? "check" : "play", "i-sm")}${prefs.on ? "Done" : "Start the game"}</button>
      </div>
    </div>`;
  };
  const openMenu = () => { classes = R.loadClasses(); drawMenu(); menu.classList.remove("hidden"); sound("open"); setTimeout(() => menu.querySelector(prefs.on ? "[data-game-start]" : "[data-mode].active")?.focus(), 30); };
  const closeMenu = () => { if (menu.classList.contains("hidden")) return; menu.classList.add("hidden"); };
  /** Who plays changed: a new game when the sides are different (another class or mode), else the scores stay. */
  const changed = ({ fresh = false } = {}) => {
    const had = prefs.on && scored();
    if (fresh) newRound(); else lineUp({ keep: true });
    drawMenu();
    drawDock();
    onChange(fresh && had ? { reset: true } : {});
  };
  menu.addEventListener("change", (e) => {
    if (!e.target.matches("[data-class]")) return;
    classId = e.target.value;
    R.setCurrentClassId(classId);
    absent.clear();
    sound("select");
    changed({ fresh: true });
    menu.querySelector("[data-class]")?.focus();
  });
  menu.addEventListener("click", (e) => {
    if (e.target === menu) { closeMenu(); return; }
    const t = e.target.closest("[data-mode]");
    if (t) {
      if (t.dataset.mode === prefs.mode) return;
      prefs.mode = t.dataset.mode;
      sound("select");
      save();
      changed({ fresh: true });
      menu.querySelector(`[data-mode="${prefs.mode}"]`)?.focus();
      return;
    }
    const away = e.target.closest("[data-away]");
    if (away) {
      const id = away.dataset.away;
      absent.has(id) ? absent.delete(id) : absent.add(id);
      sound("tap");
      changed();
      menu.querySelector(`[data-away="${CSS.escape(id)}"]`)?.focus();
      return;
    }
    if (e.target.closest("[data-shuffle]") && cls()) {
      R.updateClass(classId, (latest) => {
        R.shuffleTeams(latest, latest.players.filter((p) => !absent.has(p.id)).map((p) => p.id));
        P.fillTeams(latest, latest.players.map((p) => p.id), latest.teamCount || 2);
      }, { quiet: true });
      classes = R.loadClasses();
      sound("whoosh");
      changed();
      menu.querySelectorAll(".pj-chip").forEach((n, i) => n.animate?.([{ transform: "scale(0.6)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 360, delay: i * 18, easing: "cubic-bezier(.34,1.56,.64,1)", fill: "backwards" }));
      return;
    }
    if (e.target.closest("[data-manage]")) { sound("tap"); closeMenu(); onManage?.(); return; }
    if (e.target.closest("[data-game-start]")) {
      const was = prefs.on;
      prefs.on = true;
      save();
      closeMenu();
      if (!was) {
        if (!scored()) newRound();
        drawDock();
        sound("go");
        const { side, player } = upNow();
        const sub = api.mode === "teams" ? `${side.name} start${player ? ` · ${player.name} first` : ""}` : api.mode === "players" ? `${side.name} starts` : "Every right answer scores";
        fx.cheer(api.mode === "class" ? "Game on!" : "Let's play!", { color: "#8b7dff", sub });
      } else { drawDock(); sound("tap"); }
      onChange({ started: !was });
      return;
    }
    if (e.target.closest("[data-game-new]")) { api.reset(); closeMenu(); sound("swoosh"); onChange({ reset: true }); return; }
    if (e.target.closest("[data-game-off]")) { prefs.on = false; pending = false; save(); closeMenu(); drawDock(); sound("close"); onChange({ stopped: true }); }
  });

  // Classes edited in Settings (or arriving by sync) while the projector is open: shown at once, scores kept.
  const offRoster = R.onRosterChange(() => {
    classes = R.loadClasses();
    if (!classes.some((c) => c.id === classId)) { classId = classes[0]?.id || ""; absent.clear(); }
    for (const id of [...absent]) if (!cls()?.players.some((p) => p.id === id)) absent.delete(id);
    lineUp({ keep: true });
    if (!menu.classList.contains("hidden")) drawMenu();
    drawDock();
    onChange();
  });

  /** A line was shown and waits to be marked (or not any more): the ✓ ✗ ↷ by the answering side's card. */
  api.setPending = (on) => {
    const v = !!on && prefs.on;
    if (v === pending) return;
    pending = v;
    if (spinning) { clearTimeout(spinning); spinning = 0; syncTurn(); }
    drawDock();
  };
  /** The teacher tried to move on without marking: the buttons call for attention. */
  api.nudge = () => {
    const bar = dock.querySelector(".pj-judge-bar");
    if (!bar) return;
    bar.classList.remove("nudge");
    void bar.offsetWidth;
    bar.classList.add("nudge");
  };
  /** Whose turn it is: { side, player } (player: the child answering, when children answer by name). */
  api.upNow = upNow;
  /** Mark the turn's answer. Returns the record (to take it back) and plays the moment. */
  api.mark = (host, target, right) => {
    const { player } = upNow();
    const rec = judge(game, right, { player: player?.id || null });
    const s = game.sides[rec.side];
    const before = s.score - rec.points;
    pending = false;
    if (lu) { P.nextTurn(lu); syncTurn(); }
    // Players: the next child is up at once, so the points fly to the top-score chip.
    const card = () => dock.querySelector(api.mode === "players" ? ".pj-lead" : `[data-team="${rec.side}"]`);
    if (right) {
      sound("correct", { rate: 1 + Math.min(4, s.streak - 1) * 0.04 });
      fx.burst(target, { color: s.color, count: 18 });
      // The turn moves on now; the score counts up when the points land (players: on the scorer's own card).
      drawDock();
      const scoreEl = () => (api.mode === "players" ? null : card()?.querySelector("[data-score]"));
      if (scoreEl()) scoreEl().textContent = String(before);
      fx.flyPoints(target, card() || dock, `+${rec.points}`, s.color, () => {
        sound("points");
        if (scoreEl()) countUp(scoreEl(), s.score, before);
        fx.pop(card(), 1.08);
      });
      const cheer = streakCheer(s.streak);
      if (cheer) setTimeout(() => { sound("star"); fx.cheer(cheer, { color: s.color, sub: `${s.name} · ${s.streak} in a row` }); }, 420);
    } else {
      sound("wrong");
      fx.shake(host);
      drawDock();
    }
    if (game.sides.length > 1) setTimeout(() => sound("turn"), right ? 1100 : 500);
    return rec;
  };
  api.unmark = (rec) => {
    unjudge(game, rec);
    if (lu && rec?.player && lu.players.some((p) => p.id === rec.player)) P.choose(lu, { player: rec.player });
    syncTurn();
    drawDock();
  };
  api.reset = () => { pending = false; newRound(); drawDock(); };
  api.openMenu = openMenu;
  api.closeMenu = closeMenu;
  api.menuOpen = () => !menu.classList.contains("hidden");
  api.draw = drawDock;
  api.badge = badge;
  /** Stars for some judged lines. */
  api.starsFor = starsFor;
  api.ranking = () => ranking(game);
  /** The child with the most points when teams play by name: { name, emoji, color, score, right, tried }. */
  api.star = () => {
    if (api.mode !== "teams" || !lu) return null;
    const top = starPlayer(game);
    const p = top && lu.players.find((x) => x.id === top.id);
    return p ? { ...top, name: p.name, emoji: p.emoji, color: p.color } : null;
  };
  api.destroy = () => { offRoster(); clearTimeout(spinning); };
  lineUp();
  drawDock();
  return api;
}
