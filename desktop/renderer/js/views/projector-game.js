/* Projector mode — the class game: the whole class or 2–4 teams take turns at the lines of the paper. The line whose
 * turn it is carries the team's tag; the teacher reveals it (the projector writes the answer in) and marks it
 * right (Y) or wrong (N) — or marks it straight away, which reveals it too. Right answers score by streak, the
 * score flies to the team's card, streaks get a cheer, a finished part gets its stars and the finished sheet a
 * podium. Effects are drawn inside the projector (so they show in full screen too). The rules are pure:
 * studio/projector-play.js. */
import { esc, icon } from "../ui.js";
import { play } from "../../arcade/audio.js";
import { confetti } from "../../arcade/fx.js";
import { newGame, judge, unjudge, starsFor, ranking, streakCheer, TEAM_LOOKS, CLASS_LOOK } from "../../studio/projector-play.js";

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
/**
 * The scoreboard and its settings. opts: { dock (element for the team cards), menu (the settings popover),
 * button (the bar's Game button), fx, saved: { on, teams, names }, onSave(prefs), onChange() }.
 */
export function classGame({ dock, menu, button, fx, saved = {}, onSave = () => {}, onChange = () => {} }) {
  const prefs = { on: !!saved.on, teams: Math.max(1, Math.min(4, Number(saved.teams) || 1)), names: Array.isArray(saved.names) ? saved.names.slice(0, 4) : [] };
  let game = newGame(prefs.teams, prefs.names);
  const api = {
    get on() { return prefs.on; },
    get game() { return game; },
    get sides() { return game.sides; },
    get turnSide() { return game.sides[game.turn % game.sides.length]; },
  };

  const save = () => onSave({ on: prefs.on, teams: prefs.teams, names: prefs.names });

  /* The team cards */
  const drawDock = () => {
    dock.classList.toggle("hidden", !prefs.on);
    button.classList.toggle("on", prefs.on);
    button.setAttribute("aria-pressed", String(prefs.on));
    button.querySelector("span").textContent = prefs.on ? (game.sides.length > 1 ? `${game.sides.length} teams` : "Class game") : "Game";
    if (!prefs.on) return;
    const solo = game.sides.length === 1;
    dock.innerHTML = `<div class="pj-teams${solo ? " solo" : ""}">${game.sides.map((s, i) => `
      <button type="button" class="pj-team${!solo && i === game.turn ? " turn" : ""}" data-team="${i}" style="--c:${s.color}" ${solo ? 'tabindex="-1"' : `aria-label="${esc(s.name)}: ${s.score} points. Give the turn to ${esc(s.name)}"`}>
        <span class="pj-team-badge">${s.emoji}</span>
        <span class="pj-team-text"><small>${esc(s.name)}</small><b data-score>${s.score}</b></span>
        ${solo ? `<span class="pj-team-acc"><small>Right</small><b data-right>${s.right}/${s.tried}</b></span>` : ""}
        <span class="pj-streak${s.streak >= 2 ? " lit" : ""}" data-streak title="Answers in a row">🔥<b>${s.streak}</b></span>
        ${!solo ? `<span class="pj-team-turn">Turn</span>` : ""}
      </button>`).join("")}</div>`;
  };
  dock.addEventListener("click", (e) => {
    const b = e.target.closest("[data-team]");
    if (!b || game.sides.length === 1) return;
    const i = Number(b.dataset.team);
    if (i === game.turn) return;
    game.turn = i;
    play("turn");
    drawDock();
    onChange();
  });

  /* Settings: whole class or teams, their names, a new game */
  const drawMenu = () => {
    const n = prefs.teams;
    menu.innerHTML = `<div class="pj-menu-card" role="dialog" aria-label="Class game">
      <div class="pj-menu-head"><span class="pj-menu-ico">${icon("trophy")}</span><div><b>Class game</b><small>Reveal a line, then mark it right or wrong (or skip it) before the next one. Right answers score; streaks score more.</small></div></div>
      <div class="pj-menu-label">Who plays</div>
      <div class="pj-seg pj-seg-wide" role="radiogroup" aria-label="Who plays">
        ${[1, 2, 3, 4].map((k) => `<button type="button" role="radio" aria-checked="${k === n}" class="${k === n ? "active" : ""}" data-teams="${k}">${k === 1 ? `${icon("users", "i-sm")}Whole class` : `${k} teams`}</button>`).join("")}
      </div>
      ${n > 1 ? `<div class="pj-menu-names">${TEAM_LOOKS.slice(0, n).map((l, i) => `<label style="--c:${l.color}"><span>${l.emoji}</span><input type="text" maxlength="18" value="${esc(prefs.names[i] || "")}" placeholder="${esc(l.name)}" data-name="${i}" aria-label="Team ${i + 1} name"></label>`).join("")}</div>` : `<p class="pj-menu-note">${CLASS_LOOK.emoji} One score for everybody — beat your best!</p>`}
      <div class="pj-menu-keys"><span><kbd>Space</kbd> reveal</span><span><kbd>Y</kbd> right</span><span><kbd>N</kbd> wrong</span><span><kbd>S</kbd> skip</span></div>
      <div class="pj-menu-actions">
        ${prefs.on ? `<button type="button" class="pj-btn ghost" data-game-off>${icon("x", "i-sm")}Stop the game</button><button type="button" class="pj-btn" data-game-new>${icon("refresh", "i-sm")}New game</button>` : ""}
        <button type="button" class="pj-btn primary" data-game-start>${icon(prefs.on ? "check" : "play", "i-sm")}${prefs.on ? "Done" : "Start the game"}</button>
      </div>
    </div>`;
  };
  const openMenu = () => { drawMenu(); menu.classList.remove("hidden"); play("open"); setTimeout(() => menu.querySelector(prefs.on ? "[data-game-start]" : "[data-teams].active")?.focus(), 30); };
  const closeMenu = () => { if (menu.classList.contains("hidden")) return; menu.classList.add("hidden"); };
  const rename = () => {
    menu.querySelectorAll("[data-name]").forEach((inp) => { prefs.names[Number(inp.dataset.name)] = inp.value.trim(); });
    game.sides.forEach((s, i) => { if (game.sides.length > 1) s.name = prefs.names[i] || TEAM_LOOKS[i].name; });
  };
  menu.addEventListener("input", (e) => { if (e.target.matches("[data-name]")) { rename(); save(); drawDock(); } });
  menu.addEventListener("click", (e) => {
    if (e.target === menu) { closeMenu(); return; }
    const t = e.target.closest("[data-teams]");
    if (t) {
      const k = Number(t.dataset.teams);
      if (k === prefs.teams) return;
      rename();
      prefs.teams = k;
      game = newGame(k, prefs.names);
      play("select");
      save();
      drawMenu();
      drawDock();
      onChange({ reset: true });
      menu.querySelector(`[data-teams="${k}"]`)?.focus();
      return;
    }
    if (e.target.closest("[data-game-start]")) {
      rename();
      const was = prefs.on;
      prefs.on = true;
      save();
      closeMenu();
      drawDock();
      if (!was) { play("go"); fx.cheer(game.sides.length > 1 ? "Let's play!" : "Game on!", { color: "#8b7dff", sub: game.sides.length > 1 ? `${game.sides[0].emoji} ${game.sides[0].name} start` : "Every right answer scores" }); }
      else play("tap");
      onChange({ started: !was });
      return;
    }
    if (e.target.closest("[data-game-new]")) { api.reset(); closeMenu(); play("swoosh"); onChange({ reset: true }); return; }
    if (e.target.closest("[data-game-off]")) { prefs.on = false; save(); closeMenu(); drawDock(); play("close"); onChange({ stopped: true }); }
  });

  /** Mark the turn's answer. Returns the record (to take it back) and plays the moment. */
  api.mark = (host, target, right) => {
    const side = game.turn % game.sides.length;
    const before = game.sides[side].score;
    const rec = judge(game, right);
    const s = game.sides[side];
    const card = dock.querySelector(`[data-team="${side}"]`);
    if (right) {
      play("correct", { rate: 1 + Math.min(4, s.streak - 1) * 0.04 });
      fx.burst(target, { color: s.color, count: 18 });
      // The turn moves on now; the score counts up when the points land.
      drawDock();
      const scoreEl = () => dock.querySelector(`[data-team="${side}"] [data-score]`);
      if (scoreEl()) scoreEl().textContent = String(before);
      fx.flyPoints(target, dock.querySelector(`[data-team="${side}"]`) || card, `+${rec.points}`, s.color, () => {
        play("points");
        const c = dock.querySelector(`[data-team="${side}"]`);
        countUp(scoreEl(), s.score, before);
        fx.pop(c, 1.08);
      });
      const cheer = streakCheer(s.streak);
      if (cheer) setTimeout(() => { play("star"); fx.cheer(cheer, { color: s.color, sub: `${s.emoji} ${s.streak} in a row` }); }, 420);
    } else {
      play("wrong");
      fx.shake(host);
      drawDock();
    }
    if (game.sides.length > 1) setTimeout(() => play("turn"), right ? 1100 : 500);
    return rec;
  };
  api.unmark = (rec) => { unjudge(game, rec); drawDock(); };
  api.reset = () => { game = newGame(prefs.teams, prefs.names); drawDock(); };
  api.openMenu = openMenu;
  api.closeMenu = closeMenu;
  api.menuOpen = () => !menu.classList.contains("hidden");
  api.draw = drawDock;
  /** Stars for some judged lines. */
  api.starsFor = starsFor;
  api.ranking = () => ranking(game);
  drawDock();
  return api;
}
