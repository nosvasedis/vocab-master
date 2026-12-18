/* ══════════════════════════════════════════════════════════════════
   Lingo Arcade — full-screen classroom games for the smartboard.
   Shell: hub (who's playing, games, deck), scoreboard, turns, spinner, end screens.
   Who plays — whole class, individual players, or teams of named members — lives in arcade/players.js.
   ══════════════════════════════════════════════════════════════════ */
import { sfx, stopSpeaking, configureAudio, audioSettings } from "./audio.js";
import { confetti, floatText } from "./fx.js";
import { mountGame, esc, svg } from "./host.js";
import { firstEmoji, buildArcadeDeck } from "./deck.js";
import { newRecord, keepResults, saveResultsCsv } from "./results.js";
import { openDeckPicker } from "./deck-picker.js";
import { rowById, describeDeck, logPlayed } from "./deck-source.js";
import { lookupCoursebookWord } from "../coursebook-data.js";
import { hasVoiceFor } from "./voice.js";
import flashcards from "./games/flashcards.js";
import memory from "./games/memory.js";
import spelling from "./games/spelling.js";
import quiz from "./games/quiz.js";
import taboo from "./games/taboo.js";
import live from "./games/live.js";
import board from "./games/board.js";
import feud from "./games/feud.js";
import { picForWord } from "../js/pics.js";
import * as P from "./players.js";
import * as A from "./avatars.js";
import { titleCard, turnToast, countdown, countTo, sparks, bouncy, reducedMotion } from "./showtime.js";
import * as R from "../js/roster.js";

// Quiz Show stays for lessons' practice steps (hub: false); in the arcade, Word Board and Top Answers replace it.
export const GAMES = [live, board, feud, flashcards, memory, spelling, taboo, quiz];
const HUB_GAMES = () => GAMES.filter((g) => g.hub !== false);
export const TEAM_PRESETS = P.TEAM_PRESETS;

const MODES = [
  { id: "class", label: "Whole class", hint: "Everyone plays together for one class score — perfect for warm-ups and revision." },
  { id: "players", label: "Players", hint: "Each child plays for themselves. Turns go round fairly; spin for a surprise pick." },
  { id: "teams", label: "Teams", hint: "Teams take turns, and team members take turns answering. Teams can be different sizes." },
];

let session = null;

/* ── Classes: one store for the whole app (js/roster.js), edited in Settings → Students & teams ── */
const PICK_KEY = "vm_arcade_pick";
function store(key, value) { try { localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value)); } catch { /* storage unavailable */ } }
const loadClasses = () => R.loadClasses();
const currentClass = () => session.classes.find((c) => c.id === session.classId) || null;

/**
 * Open the arcade.
 * @param {{ deck: object[], title: string, prefs: {sfx:boolean, tts:boolean}, onPrefs?: Function }} opts
 */
/**
 * standalone: opened on its own (sidebar, Home) — the arcade's own remembered words ("Choose your words"),
 * and the word chooser at once when there are none. Otherwise (a worksheet's "Play games", a lesson) it opens
 * with exactly the words it was given.
 */
export function openArcade({ deck = [], title = "", prefs = {}, onPrefs, picture, buildDeck, standalone = false, checks = null, start = "", manageClasses = null } = {}) {
  if (session) return;
  configureAudio(prefs);
  const classes = loadClasses();
  const savedMode = localStorage.getItem("vm_arcade_mode");
  const legacyTeams = Number(localStorage.getItem("vm_arcade_teams") ?? 2); // before modes: 1 = whole class
  session = {
    deck,
    title,
    baseDeck: deck,        // the words the arcade was opened with (worksheet or lesson)
    baseTitle: title,
    checks: checks?.length ? checks : null, // a lesson's check questions (Lingo Live offers them while the lesson's words are in play)
    buildDeck,             // coursebook rows → a game deck (trusted pictures)
    source: "start",
    pickIds: null,         // coursebook word ids picked in "Choose your words" (remembered, see restorePick)
    pickOwn: [],           // the teacher's own words added in "Choose your words": [{ english, greek }]
    plan: null,            // the ready-made lesson: { ids, i }
    picker: null,
    onPrefs,
    manageClasses,           // opens Settings → Students & teams (the only place classes are edited)
    offRoster: null,
    classes,
    classId: R.currentClassId() || classes[0]?.id || null,
    mode: MODES.some((m) => m.id === savedMode) ? savedMode : legacyTeams === 1 ? "class" : "teams",
    absent: new Set(),       // away today (not saved)
    play: null,
    game: null,
    gameDef: null,
    greek: localStorage.getItem("vm_arcade_greek") === "on", // hidden by default, like the lessons
    picture: picture || ((t) => esc(t)),
    gamesStarted: 0,         // each game starts with the next team, so one team doesn't always go first
    lastUp: null,            // players mode: who was up when the last game ended (the next game carries on after them)
    intro: null,             // a game's title screen while it is showing
    stage: null,             // active stage ("picker" | "hub" | "game") for directional transitions
  };
  if (!currentClass()) session.classId = classes[0]?.id || null;
  if (standalone) restorePick();
  buildPlay();
  // Classes edited in Settings (or arriving by sync) while the arcade is open: show them at once.
  session.offRoster = R.onRosterChange(() => {
    if (!session) return;
    session.classes = loadClasses();
    if (!currentClass()) session.classId = session.classes[0]?.id || null;
    for (const id of [...session.absent]) if (!currentClass()?.players.some((p) => p.id === id)) session.absent.delete(id);
    if (!session.gameDef) refreshWho();
  });

  const root = document.createElement("div");
  root.className = "arcade arc-entering";
  const trigger = (document.activeElement && document.activeElement !== document.body && document.activeElement.getBoundingClientRect)
    ? document.activeElement
    : document.querySelector('.sb-item[data-action="open-arcade"]');
  if (trigger) {
    const tr = trigger.getBoundingClientRect();
    if (tr.width > 0 && tr.height > 0) {
      root.style.setProperty("--arc-ox", `${(tr.left + tr.width / 2).toFixed(1)}px`);
      root.style.setProperty("--arc-oy", `${(tr.top + tr.height / 2).toFixed(1)}px`);
    }
  }
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Lingo Arcade");
  root.innerHTML = `
    <div class="arc-bg" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="arc-veil" aria-hidden="true"></div>
    <header class="arc-top">
      <button type="button" class="arc-brand" data-hub aria-label="All games">
        <span class="arc-logo">${svg("gamepad")}</span><span class="arc-brand-text"><b>Lingo Arcade</b><small>${esc(title)}</small></span>
      </button>
      <nav class="arc-steps" id="arcSteps" aria-label="Arcade steps"></nav>
      <div class="arc-crumb" id="arcCrumb"></div>
      <div class="arc-teams" id="arcTeams"></div>
      <div class="arc-tools">
        <button type="button" class="arc-icon arc-score-open" data-adjust-scores aria-haspopup="dialog" aria-label="Adjust scores" title="Adjust scores" hidden><span aria-hidden="true">±</span></button>
        <button type="button" class="arc-icon arc-greek" data-greek-toggle aria-label="Show Greek" title="Greek (G)">ΕΛ</button>
        <button type="button" class="arc-icon" data-toggle="sfx" aria-label="Sound effects">${svg(audioSettings.sfx ? "volume" : "volume-off")}</button>
        <button type="button" class="arc-icon" data-toggle="tts" aria-label="Read words aloud">${svg("mic")}</button>
        <button type="button" class="arc-icon" data-full aria-label="Full screen">${svg("maximize")}</button>
        <button type="button" class="arc-close" data-close>${svg("x", "i-sm")}<span>Exit</span></button>
      </div>
    </header>
    <main class="arc-main" id="arcMain"></main>`;
  document.getElementById("overlayRoot").appendChild(root);
  session.root = root;
  setTimeout(() => root.classList.remove("arc-entering"), 1360);
  syncToggles();

  root.querySelector("[data-hub]").addEventListener("click", () => {
    if (session.picker) session.picker.applyIfReady();
    else showHub();
  });
  root.querySelector("#arcSteps").addEventListener("click", (e) => {
    const b = e.target.closest("[data-arc-step]");
    if (!b || b.disabled) return;
    if (b.dataset.arcStep === "picker") openPicker();
    else if (b.dataset.arcStep === "hub") {
      if (session.picker) session.picker.applyIfReady();
      else if (session.deck.length >= 3) showHub();
    }
  });
  root.querySelector("[data-greek-toggle]").addEventListener("click", toggleGreek);
  root.querySelector("[data-close]").addEventListener("click", closeArcade);
  root.querySelector("[data-full]").addEventListener("click", () => {
    sfx.tap();
    if (document.fullscreenElement) document.exitFullscreen?.();
    else root.requestFullscreen?.().catch(() => {});
  });
  root.querySelectorAll("[data-toggle]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.toggle;
    audioSettings[k] = !audioSettings[k];
    if (k === "tts" && !audioSettings.tts) stopSpeaking();
    sfx.tap(); // silent when effects were just switched off; a confirming tap when switched on
    syncToggles();
    session.onPrefs?.({ sfx: audioSettings.sfx, tts: audioSettings.tts });
  }));
  root.querySelector(".arc-score-open").addEventListener("click", () => openScoreEditor());
  root.querySelector("#arcTeams").addEventListener("click", onScoreboardClick);
  // A faint glass tick when the mouse moves onto a game card (not on touch boards).
  root.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const card = e.target.closest(".game-card:not([disabled])");
    if (card && !card.contains(e.relatedTarget)) sfx.hover();
  });
  window.addEventListener("keydown", onKey, true);
  if (standalone && session.deck.length < 3) {
    openPicker();
  } else {
    showHub();
    if (start && GAMES.some((g) => g.id === start)) startGame(start);
  }
  sfx.enter();
}

export function closeArcade() {
  if (!session) return;
  session.game?.destroy?.();
  session.picker?.destroy();
  session.offRoster?.();
  stopSpeaking();
  sfx.exit();
  window.removeEventListener("keydown", onKey, true);
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  const root = session.root;
  session = null;
  root.classList.remove("arc-entering");
  root.classList.add("closing");
  setTimeout(() => root.remove(), 320);
}

export function isArcadeOpen() { return !!session; }

function safeJSON(raw, fallback) {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

function toggleGreek() {
  session.greek = !session.greek;
  store("vm_arcade_greek", session.greek ? "on" : "off");
  syncToggles();
  sfx.tap();
  session.game?.onGreek?.(session.greek);
}

function syncToggles() {
  const r = session.root;
  r.classList.toggle("show-greek", session.greek);
  const gk = r.querySelector("[data-greek-toggle]");
  gk.classList.toggle("on", session.greek);
  gk.setAttribute("aria-pressed", String(session.greek));
  gk.title = session.greek ? "Greek is showing (G)" : "Greek is hidden (G)";
  const sfxBtn = r.querySelector('[data-toggle="sfx"]');
  sfxBtn.innerHTML = svg(audioSettings.sfx ? "volume" : "volume-off");
  sfxBtn.classList.toggle("off", !audioSettings.sfx);
  sfxBtn.title = audioSettings.sfx ? "Sound effects on" : "Sound effects off";
  const ttsBtn = r.querySelector('[data-toggle="tts"]');
  ttsBtn.classList.toggle("off", !audioSettings.tts);
  ttsBtn.title = audioSettings.tts ? "Reading words aloud" : "Voice off";
}

/* ── Who's playing → a fresh line-up for each game ─────────────────── */
function buildPlay({ forGame = false, def = null } = {}) {
  const cls = currentClass();
  // A game that can't use the chosen mode (Lingo Live has no single players; Flashcards is the whole class's) plays as
  // the whole class, so no points go to a side nobody sees.
  const mode = def?.modes && !def.modes.includes(session.mode) ? "class" : session.mode;
  const teams = mode === "teams";
  session.play = P.createPlay({
    mode, cls, absent: session.absent, teamCount: cls?.teamCount || 2, teamNames: cls?.teamNames || [],
    // The team after the one that started the last game (remembered per class, also between lessons).
    startTeam: teams && cls ? R.nextStartTeam(cls.id) : session.gamesStarted,
    after: session.lastUp,
    // Fair turns across games and days: whoever has waited longest is up first (js/roster.js turn history).
    history: cls ? R.turnHistory(cls.id) : {},
    onTurn: cls ? (id, at) => R.recordTurn(cls.id, id, at) : null,
  });
  if (forGame) {
    session.gamesStarted++;
    if (teams && cls && session.play.mode === "teams") R.advanceStartTeam(cls.id);
  }
}

/** A side's badge: a child's avatar disc, a team's crest, or the class star. */
function sideBadge(s, o = {}) {
  if (!s) return "";
  if (s.shape) return A.crestBadge(s, o);
  return A.avatarDisc(s.emoji, s.color, o);
}
const playerChip = (p) => (p ? `<span class="who-chip" style="--team:${p.color}">${A.avatarDisc(p.emoji, p.color, { cls: "sm" })}<b>${esc(p.name)}</b></span>` : "");

/** "🦊 Maria" (players), "🦊 Maria · 🚀 Rockets" (teams), "" (class) — for the games' turn banners. */
function turnHtml() {
  const { side, player } = P.current(session.play);
  if (session.play.mode === "players") return playerChip(player);
  if (session.play.mode === "teams") return `${playerChip(player)}<span class="who-for">·</span><span class="who-team" style="--team:${side.color}">${A.crestBadge(side, { cls: "xs" })} ${esc(side.name)}</span>`;
  return "";
}

/* ── Scoreboard (top bar) ─────────────────────────────────────────── */
function renderTeams() {
  syncScoreAction();
  refreshScoreEditor();
  const wrap = session.root.querySelector("#arcTeams");
  const play = session.play;
  const spinBtn = play.mode !== "class" ? `<button type="button" class="arc-spin" data-spin title="Spin to pick who answers">🎲<span>Spin</span></button>` : "";
  if (play.mode === "players") {
    const { player } = P.current(play);
    const top = P.rankPlayers(play)[0];
    wrap.innerHTML = `
      <div class="arc-team active arc-up" style="--team:${player?.color || "#7b6bff"}" title="Whose turn it is">
        <span class="t-emoji">${player ? A.avatarDisc(player.emoji, player.color, { cls: "sm" }) : ""}</span>
        <span class="t-name">${esc(player?.name || "")}</span>
        <span class="t-score">${player?.score ?? 0}</span>
      </div>
      ${spinBtn}
      <button type="button" class="arc-board-btn" data-board title="All players' scores">🏆<span>${top && top.score > 0 ? `${esc(top.name)} ${top.score}` : `${play.players.length} players`}</span></button>`;
    return;
  }
  const solo = play.mode === "class";
  const { player } = P.current(play);
  const sides = P.sides(play);
  const maxScore = solo ? 0 : Math.max(0, ...sides.map((s) => s.score || 0));
  wrap.innerHTML = sides.map((t, i) => `
    <${solo ? "div" : "button type=\"button\""} class="arc-team${!solo && i === play.team ? " active" : ""}${!solo && maxScore > 0 && t.score === maxScore ? " leading" : ""}" data-team="${i}" style="--team:${t.color}" ${solo ? 'title="Class score"' : `aria-haspopup="dialog" aria-label="View members of ${esc(t.name)}, ${t.score} points" title="View team members"`}>
      ${!solo && maxScore > 0 && t.score === maxScore ? `<span class="t-crown" aria-hidden="true">👑</span>` : ""}
      <span class="t-emoji">${solo ? A.crestBadge({ ...t, shape: "star" }, { cls: "sm" }) : A.crestBadge(t, { cls: "sm" })}</span>
      <span class="t-name">${esc(t.name)}${!solo && i === play.team && player ? `<small class="t-who">${esc(player.name)}</small>` : ""}</span>
      <span class="t-score">${t.score}</span>
    </${solo ? "div" : "button"}>`).join("") + spinBtn + (play.mode === "teams" ? `<button type="button" class="arc-board-btn icon" data-board title="Players' points">🏅</button>` : "");
}

function onScoreboardClick(e) {
  const play = session.play;
  if (e.target.closest("[data-spin]")) { openSpinner(); return; }
  if (e.target.closest("[data-board]")) { openBoard(); return; }
  const pill = e.target.closest("button[data-team]");
  if (!pill || play.mode !== "teams") return;
  const index = Number(pill.dataset.team);
  const team = play.teams[index];
  if (!team) return;
  const members = play.players.filter((p) => p.team === index);
  const dialog = document.createElement("dialog");
  dialog.className = "arc-roster";
  dialog.setAttribute("aria-labelledby", "arcRosterTitle");
  dialog.style.setProperty("--team", team.color);
  const canChoose = session.game?.canChooseTurn?.() ?? false;
  dialog.innerHTML = `<header>${sideBadge(team, { cls: "md" })}<div><small>Today's team · ${members.length} present</small><h2 id="arcRosterTitle">${esc(team.name)}</h2></div>
    <button type="button" class="arc-icon" data-dismiss aria-label="Close team members">${svg("x")}</button></header>
    <ul>${members.map((p) => `<li>${playerChip(p)}${p.id === play.player ? "<small>Up now</small>" : ""}</li>`).join("")}</ul>
    <footer>${canChoose && index !== play.team ? '<button type="button" class="arc-btn ghost" data-turn>Give this team the turn</button>' : ""}
    ${canEditScore() ? '<button type="button" class="arc-btn ghost" data-adjust-scores>Adjust team score</button>' : ""}</footer>`;
  const game = session.game;
  const root = session.root;
  let openScores = false;
  session.root.appendChild(dialog);
  dialog.addEventListener("close", () => {
    dialog.remove();
    game?.onTeacherOverlay?.(false);
    if (session?.root !== root || session.game !== game || session.play !== play) return;
    if (openScores && canEditScore()) { openScoreEditor(index); return; }
    session?.root?.querySelector(`button[data-team="${index}"]`)?.focus({ preventScroll: true });
  }, { once: true });
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-adjust-scores]")) {
      openScores = true;
      dialog.close();
    } else if (event.target.closest("[data-turn]") && session?.game?.canChooseTurn?.()) {
      P.choose(play, { team: index }); sfx.tap(); afterTurnChange();
      dialog.close();
    } else if (event.target.closest("[data-dismiss]") || event.target === dialog) dialog.close();
  });
  dialog.showModal();
  game?.onTeacherOverlay?.(true);
}

/** Score corrections affect the displayed/saved game total, never answer accuracy or whose turn it is. */
function canEditScore() {
  const { root, game, gameDef } = session || {};
  return !!game && !!gameDef && gameDef.scored !== false &&
    !root.querySelector(".arc-finish") && (game.canAdjustScore?.() ?? gameDef.id !== "live");
}

function syncScoreAction() {
  const control = session?.root?.querySelector(".arc-score-open");
  if (!control) return;
  control.hidden = !canEditScore();
  if (control.hidden) session.root.querySelector("dialog.arc-score-editor[open]")?.close();
}

export function correctedScore(points, delta) {
  if (!Number.isSafeInteger(points) || !Number.isSafeInteger(delta)) return points;
  return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, points + delta));
}

/** Read fresh scores so a timed game can still finish a question while the editor is open. */
function refreshScoreEditor() {
  const modal = session?.root?.querySelector("dialog.arc-score-editor[open]");
  if (!modal) return;
  const sides = P.sides(session.play);
  const allow = canEditScore();
  modal.querySelectorAll("[data-score-side]").forEach((row) => {
    const current = sides[Number(row.dataset.scoreSide)]?.score;
    if (current == null) return;
    row.querySelector("[data-score-value]").textContent = String(current);
    const minus = row.querySelector('[data-adjust="-1"]');
    const plus = row.querySelector('[data-adjust="1"]');
    // Keep focus on the minus button when the last point is removed. Click handler checks the real limit.
    minus.toggleAttribute("disabled", !allow);
    minus.setAttribute("aria-disabled", String(!allow || current <= 0));
    plus.disabled = !allow || current >= Number.MAX_SAFE_INTEGER;
  });
}

function openScoreEditor(team = null) {
  if (!canEditScore() || session.root.querySelector("dialog.arc-score-editor[open]")) return;
  const { root, game, play } = session;
  const modal = document.createElement("dialog");
  modal.className = "arc-roster arc-score-editor";
  modal.setAttribute("aria-labelledby", "arcScoreTitle");
  const source = game.manualScoreStep?.();
  const step = Number.isSafeInteger(source) && source > 0 ? source : 1;
  modal.innerHTML = `<header><div><small>Teacher controls</small><h2 id="arcScoreTitle">Adjust scores</h2></div>
    <button type="button" class="arc-icon" data-dismiss aria-label="Close score editor">${svg("x")}</button></header>
    <p>Correct the game total without changing turns or correct answers.</p>
    <ul>${P.sides(play).map((side, index) => team != null && team !== index ? "" : `<li data-score-side="${index}" style="--team:${side.color}">
      <span class="arc-score-side">${sideBadge(side, { cls:"sm" })}<b>${esc(side.name)}</b></span>
      <span class="arc-score-adjust">
        <button type="button" class="arc-btn ghost" data-adjust="-1" aria-label="Remove ${step} ${step === 1 ? "point" : "points"} from ${esc(side.name)}">−${step}</button>
        <output data-score-value aria-label="${esc(side.name)} points" aria-live="polite">${side.score}</output>
        <button type="button" class="arc-btn ghost" data-adjust="1" aria-label="Add ${step} ${step === 1 ? "point" : "points"} to ${esc(side.name)}">+${step}</button>
      </span></li>`).join("")}</ul>`;
  root.appendChild(modal);
  modal.addEventListener("close", () => {
    modal.remove();
    game.onTeacherOverlay?.(false);
    if (session?.root !== root || session.play !== play) return;
    root.querySelector(team == null ? ".arc-score-open" : `button[data-team="${team}"]`)?.focus({ preventScroll: true });
  }, { once: true });
  modal.addEventListener("click", (e) => {
    if (e.target.closest("[data-dismiss]") || e.target === modal) { modal.close(); return; }
    const button = e.target.closest("button[data-adjust]");
    if (!button || !canEditScore() || session.play !== play || session.game !== game) return;
    const index = Number(button.closest("[data-score-side]").dataset.scoreSide);
    const side = P.sides(play)[index];
    if (!side) return;
    const delta = Number(button.dataset.adjust) * step;
    const next = correctedScore(side.score, delta);
    if (next === side.score || (game.setManualScore && !game.setManualScore(index, next))) return;
    side.score = next;
    renderTeams();
    game.onScoreChange?.();
    sfx.tap();
  });
  modal.showModal();
  game.onTeacherOverlay?.(true);
  refreshScoreEditor();
}

/** Tell the running game that the teacher changed whose turn it is. */
function afterTurnChange() {
  renderTeams();
  session.game?.onTurn?.();
}

/* ── Spinner: a random pick among those who haven't answered yet ─────── */
function manualTurnAllowed() {
  // For games with a locked answer, keep every route (roster, leaderboard and spinner) consistent.
  return session?.game?.canChooseTurn ? session.game.canChooseTurn() : true;
}

function openSpinner() {
  const play = session.play;
  if (play.mode === "class" || session.root.querySelector(".arc-spinner") || !manualTurnAllowed()) return;
  const { pick, pool } = P.spin(play);
  if (!pick) return;
  const ov = document.createElement("div");
  ov.className = "arc-spinner";
  ov.innerHTML = `<div class="sp-box"><h2>🎲 Who's next?</h2><div class="sp-names">${pool.map((p) => `<span class="sp-name${play.had.has(p.id) ? " had" : ""}" data-id="${p.id}" style="--team:${p.color}">${A.avatarDisc(p.emoji, p.color, { cls: "md" })}<b>${esc(p.name)}</b></span>`).join("")}</div><p class="sp-hint">Click anywhere to continue</p></div>`;
  session.root.appendChild(ov);
  const chips = [...ov.querySelectorAll(".sp-name")];
  const fresh = chips.filter((c) => !c.classList.contains("had"));
  const order = fresh.length ? fresh : chips;
  const target = chips.find((c) => c.dataset.id === pick.id);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let step = 0;
  const total = reduced ? 0 : 14 + order.length + order.indexOf(target);
  const land = () => {
    chips.forEach((c) => c.classList.remove("hot"));
    target.classList.add("hot", "picked");
    sfx.star();
    sparks(target, { count: 26, color: pick.color });
    renderTeams();
    session.game?.onTurn?.();
  };
  const tickOnce = () => {
    if (!ov.isConnected) return;
    if (step >= total) { land(); return; }
    chips.forEach((c) => c.classList.remove("hot"));
    order[step % order.length].classList.add("hot");
    sfx.tick();
    step++;
    setTimeout(tickOnce, 55 + Math.pow(step / Math.max(1, total), 3) * 320); // slows down before it lands
  };
  tickOnce();
  ov.addEventListener("click", () => { if (step >= total) ov.remove(); });
}

/* ── Leaderboard: every player's points ─────────────────────────────── */
function openBoard() {
  if (session.root.querySelector(".arc-board")) return;
  const play = session.play;
  const ov = document.createElement("div");
  ov.className = "arc-board";
  const ranked = P.rankPlayers(play);
  const teamOf = (p) => (play.mode === "teams" && play.teams[p.team] ? `<span class="bd-team">${A.crestBadge(play.teams[p.team], { cls: "sm" })}</span>` : "");
  ov.innerHTML = `<div class="bd-box">
    <header><h2>${play.mode === "teams" ? "🏅 Players' points" : "🏆 Scores"}</h2><button type="button" class="arc-btn ghost" data-close-board>${svg("x", "i-sm")}Close</button></header>
    <ol class="bd-list">${ranked.map((p) => `<li style="--team:${p.color}" class="${p.id === play.player ? "up" : ""}"><span class="bd-rank">${p.rank}</span>${A.avatarDisc(p.emoji, p.color, { cls: "md" })}<b>${esc(p.name)}</b>${teamOf(p)}<span class="bd-turns">${p.right}/${p.turns} right</span><span class="bd-score">${p.score}</span>${manualTurnAllowed() ? `<button type="button" data-pick="${esc(p.id)}" title="Make it ${esc(p.name)}'s turn">Their turn</button>` : ""}</li>`).join("")}</ol>
  </div>`;
  session.root.appendChild(ov);
  ov.addEventListener("click", (e) => {
    const pick = e.target.closest("[data-pick]");
    if (pick && manualTurnAllowed()) { P.choose(play, { player: pick.dataset.pick }); sfx.tap(); ov.remove(); afterTurnChange(); return; }
    if (e.target === ov || e.target.closest("[data-close-board]")) ov.remove();
  });
}

function teamApi() {
  const play = session.play;
  const core = P.turnApi(play);
  const pill = () => session.root.querySelector(play.mode === "players" ? ".arc-up" : `[data-team="${play.team}"]`);
  const bump = (el) => { el?.classList.add("bump"); setTimeout(() => el?.classList.remove("bump"), 600); };
  /** Run a turn change, redraw the scoreboard, and (when someone else is up) slide in a "Your turn" banner. */
  const turnChange = (fn, { toast = true } = {}) => {
    const before = `${play.team}|${play.player}`;
    fn();
    renderTeams();
    if (!toast || play.mode === "class" || before === `${play.team}|${play.player}`) return;
    const host = session.root.querySelector(".arc-game");
    if (!host) return;
    const side = P.activeSide(play);
    turnToast(host, { html: turnHtml(), color: side?.color, label: play.mode === "teams" && before.split("|")[0] !== String(play.team) ? `${side.name}' turn` : "Your turn" });
    sfx.turn();
  };
  return {
    get solo() { return core.solo; },
    get mode() { return core.mode; },
    get teams() { return core.teams; },
    get groups() { return core.groups; },
    active: core.active,
    activeIndex: core.activeIndex,
    player: core.player,
    refreshScores: renderTeams,
    turnHtml,
    /** A side's badge (avatar disc, team crest or class star), for banners and round cards. */
    badge: (side, o) => sideBadge(side, o),
    award(points, { from = null } = {}) {
      const side = core.award(points);
      renderTeams();
      const el = pill();
      bump(el);
      floatText(from || el, `+${points}`, { color: side?.color || "#ffd23f" });
      if (points >= 20 && from) sparks(from, { count: 14, color: side?.color });
      sfx.points();
    },
    /** Points for one group (Lingo Live: several teams score on the same question; Top Answers: a failed steal). */
    awardTo(index, points, { from = null, quiet = false } = {}) {
      const group = core.awardTo(index, points);
      if (!group) return;
      renderTeams();
      const el = session.root.querySelector(`[data-team="${index}"]`);
      bump(el);
      if (!quiet) floatText(from || el, `+${points}`, { color: group.color });
    },
    nextTurn() { turnChange(core.nextTurn); },
    /** Teams: the next member of the same team answers (players: the next player). */
    nextMember() { turnChange(core.nextMember); },
    /** The game's last turn is over (nobody else is up): count it, so the next game starts with someone else. */
    done() { core.done(); },
    /** Teams: hand the turn to a team (its next fair member). Games announce this themselves. */
    passTo(index) { turnChange(() => core.passTo(index), { toast: false }); },
  };
}

/** The first emoji of a word, drawn in the chosen picture style. */
function firstPicture(emojis) {
  const first = firstEmoji(emojis);
  return first ? session.picture(first) : "";
}

/* ── Hub ─────────────────────────────────────────────────────────── */
function clearFx() {
  session.root?.querySelectorAll(".arc-confetti, .arc-spinner, .arc-board, .avp, .arc-roster").forEach((c) => c.remove());
  document.querySelectorAll(".sx-sparks").forEach((c) => c.remove());
  session.intro?.destroy();
  session.intro = null;
}

/**
 * The "Who's playing?" panel: how to play, which class, who is away today, and the teams. Classes, names, avatars
 * and teams are edited in Settings → Students & teams; here only today's choices (and a quick team shuffle).
 */
function whoHtml() {
  const mode = MODES.find((m) => m.id === session.mode);
  const cls = currentClass();
  const seg = `<div class="arc-seg" id="modeSeg" role="radiogroup" aria-label="How to play">${MODES.map((m) => `<button type="button" role="radio" aria-checked="${m.id === session.mode}" data-mode="${m.id}" class="${m.id === session.mode ? "on" : ""}">${m.label}</button>`).join("")}</div>`;
  const manage = session.manageClasses ? `<button type="button" class="arc-btn ghost sm" data-manage>${svg("settings", "i-sm")}Students &amp; teams</button>` : "";
  const head = (extra = "") => `<div class="ht-head"><span class="ht-label">${svg("users", "i-sm")}Who's playing?${extra}</span>${seg}</div>`;
  if (session.mode === "class") return `${head()}<p class="ht-solo">${mode.hint}</p>`;
  if (!session.classes.length) {
    return `${head()}
      <div class="ht-start"><p>${mode.hint}</p><p><b>Add your class first.</b> Type or paste the children's first names once in Settings; every game, lesson and Practice uses the same list.</p>
      ${session.manageClasses ? `<button type="button" class="arc-btn primary sm" data-manage>${svg("plus", "i-sm")}Add a class</button>` : ""}</div>`;
  }
  const classPick = `<div class="ht-class">
      <label class="ht-sel"><span class="sr-only">Class</span><select id="clsSel" aria-label="Class">${session.classes.map((c) => `<option value="${esc(c.id)}" ${c.id === session.classId ? "selected" : ""}>${esc(c.name)}${c.levelId ? ` · ${esc(R.levelLabel(c.levelId))}` : ""} · ${c.players.length}</option>`).join("")}</select></label>
      ${manage}
    </div>`;
  if (!cls) return `${head()}${classPick}`;
  const present = cls.players.filter((p) => !session.absent.has(p.id));
  const chip = (p) => {
    const away = session.absent.has(p.id);
    const look = A.playerLook(cls, p);
    return `<button type="button" class="ht-chip${away ? " away" : ""}" data-away="${p.id}" aria-pressed="${away}" style="--team:${look.color}" title="${away ? `${esc(p.name)} is away today: tap when they're back` : `Tap if ${esc(p.name)} is away today`}">
      ${A.avatarDisc(look.emoji, look.color, { cls: "sm" })}<b>${esc(p.name)}</b>${away ? `<span class="hc-tag">away</span>` : ""}</button>`;
  };
  let roster;
  if (!cls.players.length) {
    roster = `<p class="ht-empty">${esc(cls.name)} has no names yet. ${session.manageClasses ? `<button type="button" class="ht-link" data-manage>Add them in Students &amp; teams</button>` : ""}</p>`;
  } else if (session.mode === "teams") {
    const n = cls.teamCount || 2;
    P.fillTeams(cls, cls.players.map((p) => p.id), n);
    roster = `<div class="ht-teambar"><span class="ht-avtip">Tap a name if they're away today</span><button type="button" class="arc-btn ghost sm" data-shuffle title="New random teams from today's class">${svg("shuffle", "i-sm")}Shuffle teams</button></div>
      <div class="ht-cols" style="--cols:${n}">${Array.from({ length: n }, (_, ti) => {
        const members = cls.players.filter((p) => cls.assign[p.id] === ti);
        const crest = A.teamCrest(cls, ti);
        return `<div class="ht-col" style="--team:${crest.color}"><div class="ht-name">${A.crestBadge(crest, { cls: "md" })}<b>${esc(R.teamName(cls, ti))}</b><small class="ht-count">${members.filter((p) => !session.absent.has(p.id)).length} playing</small></div>
          <div class="ht-members">${members.map(chip).join("") || `<p class="ht-empty">Nobody in this team yet</p>`}</div></div>`;
      }).join("")}</div>`;
  } else {
    roster = `<div class="ht-teambar"><span class="ht-avtip">Tap a name if they're away today</span></div><div class="ht-roster">${cls.players.map(chip).join("")}</div>`;
  }
  return `${head(` <em>${present.length} of ${cls.players.length}</em>`)}
    ${classPick}
    <p class="ht-solo">${mode.hint}</p>
    ${roster}`;
}

/** What each game trains and when to use it — shown on the cards so a teacher can choose with a purpose. */
const GAME_META = {
  flashcards: { skills: ["Meaning", "Pronunciation"], best: "Introducing or recapping words", how: "See it, hear it, say it, then sort what the class knows." },
  memory: { skills: ["Meaning", "Memory"], best: "A calm warm-up", how: "Match each word with its picture or Greek meaning." },
  spelling: { skills: ["Spelling", "Listening"], best: "Spelling practice", how: "Hear the word, then build it letter by letter." },
  board: { skills: ["Meaning", "Spelling", "Listening"], best: "Mixed revision", how: "Pictures, gaps, spelling and listening — harder rows are worth more." },
  feud: { skills: ["Speaking", "Topics"], best: "Using words in topics", how: "Name things that fit a topic — the class's top answers win." },
  taboo: { skills: ["Speaking", "Describing"], best: "Fluency and explaining", how: "Describe a word without saying it (or its forbidden words)." },
  live: { skills: ["Meaning", "Reading", "Listening"], best: "A full-class quiz", how: "Everyone answers on a phone or tablet; the board shows the results." },
};
const HUB_GROUPS = [
  { id: "meet", num: "01", title: "Meet the words", sub: "See them, hear them, remember them", ids: ["flashcards", "memory"] },
  { id: "practise", num: "02", title: "Practise", sub: "Spell, choose, collect points", ids: ["spelling", "board"] },
  { id: "speak", num: "03", title: "Speak & show off", sub: "Use the words out loud", ids: ["feud", "taboo"] },
];
/** A ready-made lesson: each game picks up where the last one ended. */
const CLASS_PLAN = ["flashcards", "memory", "spelling", "board", "feud"];

const deckStats = (deck) => {
  const count = (re) => deck.filter((w) => re.test(w.type || "")).length;
  const bits = [[count(/^n\./), "nouns"], [count(/^v\.|^phr\. v/), "verbs"], [count(/^adj\.|^adv\./), "describing words"], [count(/^phr\.$/), "phrases"]].filter(([n]) => n);
  const pics = deck.filter((w) => firstPicture(w.emojis)).length;
  return `${bits.map(([n, l]) => `${n} ${l}`).join(" · ")}${pics ? ` · ${pics} with pictures` : ""}`;
};

function renderArcSteps(stage, liveCount = session?.deck?.length || 0) {
  if (!session?.root) return;
  const prev = session.stage;
  let trans = "open";
  if (prev && prev !== stage) {
    if ((prev === "picker" && stage === "hub") || (prev === "hub" && stage === "game")) trans = "forward";
    else if ((prev === "hub" && stage === "picker") || (prev === "game" && stage === "hub")) trans = "backward";
  }
  if (prev !== stage) session.root.dataset.trans = trans;
  session.stage = stage;
  session.root.dataset.stage = stage;
  const nav = session.root.querySelector("#arcSteps");
  if (!nav) return;
  if (stage === "game") { nav.innerHTML = ""; return; }
  const ready = liveCount >= 3;
  const step1Done = stage === "hub" && ready;
  nav.innerHTML = `
    <button type="button" class="arc-step${stage === "picker" ? " active" : ""}${step1Done ? " done" : ""}" data-arc-step="picker"${stage === "picker" ? ` aria-current="step"` : ""}>
      <span class="arc-step-n"><span>1</span>${svg("check", "i-xs")}</span>
      <span class="arc-step-t"><b>Choose words</b><small>${ready ? `${liveCount} selected` : "Book, unit or own"}</small></span>
    </button>
    <i class="arc-step-sep" aria-hidden="true"></i>
    <button type="button" class="arc-step${stage === "hub" ? " active" : ""}" data-arc-step="hub"${stage === "hub" ? ` aria-current="step"` : ""}${ready ? "" : ` disabled title="Pick at least 3 words first"`}>
      <span class="arc-step-n"><span>2</span>${svg("check", "i-xs")}</span>
      <span class="arc-step-t"><b>Let's play</b><small>${ready ? `${HUB_GAMES().filter((g) => liveCount >= g.minWords).length} games unlocked` : "Needs 3+ words"}</small></span>
    </button>`;
}

function gameCard(g, deck, i) {
  const locked = deck.length < g.minWords;
  const meta = GAME_META[g.id] || { skills: g.tags, best: "", how: g.description };
  if (g.featured) {
    return `<button type="button" class="game-card featured g-${g.id}${locked ? " locked" : ""}" data-game="${g.id}" ${locked ? "disabled" : ""}>
      <span class="gc-aura" aria-hidden="true"></span>
      <span class="gc-art">
        <span class="gc-shapes" aria-hidden="true"><i class="s-tri"></i><i class="s-dia"></i><i class="s-cir"></i><i class="s-sq"></i></span>
        <span class="gc-emblem lg"><span class="gc-emoji">${g.emoji}</span></span>
      </span>
      <span class="gc-body">
        <span class="gc-badge"><i class="gc-live-dot" aria-hidden="true"></i>Live show · whole class</span>
        <span class="gc-title">${esc(g.title)}</span>
        <span class="gc-desc">${esc(g.description)}</span>
        <span class="gc-skills">${meta.skills.map((s) => `<span>${esc(s)}</span>`).join("")}</span>
      </span>
      <span class="gc-cta-wrap">
        <span class="gc-play">${locked ? `Needs ${g.minWords}+ words` : `${svg("play", "i-sm")}Start Live Show ${svg("arrow-right", "i-xs")}`}</span>
      </span>
    </button>`;
  }
  return `<button type="button" class="game-card g-${g.id}${locked ? " locked" : ""}" data-game="${g.id}" style="--i:${i}" ${locked ? "disabled" : ""}>
    <span class="gc-aura" aria-hidden="true"></span>
    <span class="gc-top">
      <span class="gc-emblem"><span class="gc-emoji">${g.emoji}</span></span>
      ${meta.best ? `<span class="gc-best"><small>Best for</small>${esc(meta.best)}</span>` : ""}
    </span>
    <span class="gc-body">
      <span class="gc-title">${esc(g.title)}</span>
      <span class="gc-desc">${esc(meta.how)}</span>
      <span class="gc-skills">${meta.skills.map((s) => `<span>${esc(s)}</span>`).join("")}</span>
    </span>
    <span class="gc-foot">
      <span class="gc-foot-state">${locked ? `Needs ${g.minWords}+ words` : `${deck.length} words ready`}</span>
      <span class="gc-play">${locked ? "Locked" : `Play ${svg("arrow-right", "i-xs")}`}</span>
    </span>
  </button>`;
}

function showHub() {
  clearFx();
  closePicker({ silent: true });
  if (session.gameDef) sfx.back();
  session.game?.destroy?.();
  session.game = null;
  session.gameDef = null;
  session.plan = null;
  stopSpeaking();
  buildPlay();
  const main = session.root.querySelector("#arcMain");
  session.root.querySelector("#arcCrumb").innerHTML = "";
  session.root.querySelector(".arc-brand-text small").textContent = session.title;
  renderArcSteps("hub");
  renderTeams();
  const deck = session.deck;
  const byId = new Map(GAMES.map((g) => [g.id, g]));
  const live = byId.get("live");
  const planIds = CLASS_PLAN.filter((id) => byId.get(id) && deck.length >= byId.get(id).minWords);
  // The deck's pictures: a calm row of the first ones (no marquee), then "+n".
  const pics = deck.map((w) => firstPicture(w.emojis)).filter(Boolean);
  const SHOWN = 12;
  const track = pics.length >= 3 ? pics.slice(0, SHOWN).map((p) => `<span>${p}</span>`).join("") + (pics.length > SHOWN ? `<span class="hhd-more">+${pics.length - SHOWN}</span>` : "") : "";
  main.innerHTML = `
    <div class="arc-hub">
      <section class="hub-stage${planIds.length >= 3 ? "" : " no-plan"}">
        <div class="hub-hero-main">
          <div class="hub-kicker">Lingo Arcade</div>
          <div class="hh-copy">
            <h1>Let's play</h1>
            <p>Pick a smartboard game below — every round runs on your active class deck.</p>
          </div>
          <div class="hub-deck-bar">
            <div class="hhd-main">
              <div class="hhd-count"><b data-countup="${deck.length}">${deck.length}</b><span>words</span></div>
              <div class="hhd-info"><b>${esc(session.title)}</b><small>${esc(deckStats(deck) || "Ready for every classroom game")}</small></div>
              <button type="button" class="arc-btn primary hhd-pick" data-pick-words>${svg("book-open", "i-sm")}Edit words</button>
            </div>
            ${track ? `<div class="hhd-pics" aria-hidden="true">${track}</div>` : ""}
          </div>
        </div>
        ${planIds.length >= 3 ? `<div class="hub-lesson-card">
          <div class="hp-head"><span class="hp-pill">Ready-made lesson</span><small>${planIds.length} games in a row</small></div>
          <p class="hp-sub">Play them one after another with the same words: each game starts with the next team.</p>
          <ol class="hp-steps">${planIds.map((id, i) => `<li><span class="hp-n">${i + 1}</span><span>${byId.get(id).emoji} ${esc(byId.get(id).title)}</span></li>`).join("")}</ol>
          <button type="button" class="arc-btn primary hp-start" data-plan>${svg("play", "i-sm")}Start the lesson${svg("arrow-right", "i-xs")}</button>
        </div>` : ""}
      </section>

      <section class="hub-teams" id="hubWho">${whoHtml()}</section>

      <div class="hub-filter-bar" id="hubFilterBar" role="group" aria-label="Filter games by skill">
        <button type="button" class="hub-fbtn on" data-hub-cat="all" aria-pressed="true"><span>🎮</span>All games</button>
        <button type="button" class="hub-fbtn" data-hub-cat="live" aria-pressed="false"><span>⚡</span>Live Show</button>
        <button type="button" class="hub-fbtn" data-hub-cat="meet" aria-pressed="false"><span>✨</span>Meet the words</button>
        <button type="button" class="hub-fbtn" data-hub-cat="practise" aria-pressed="false"><span>🎯</span>Practise</button>
        <button type="button" class="hub-fbtn" data-hub-cat="speak" aria-pressed="false"><span>🎤</span>Speak &amp; show off</button>
      </div>

      <section class="hub-games" data-hub-sec="live">
        ${live && live.hub !== false ? gameCard(live, deck, 0) : ""}
      </section>
      ${HUB_GROUPS.map((grp) => {
        const games = grp.ids.map((id) => byId.get(id)).filter((g) => g && g.hub !== false);
        return games.length ? `<section class="hub-group g-${grp.id}" data-hub-sec="${grp.id}">
          <header><span class="hg-num">${grp.num}</span><h2>${esc(grp.title)}</h2><span>${esc(grp.sub)}</span></header>
          <div class="hub-games two">${games.map((g, i) => gameCard(g, deck, i + 1)).join("")}</div>
        </section>` : "";
      }).join("")}

    </div>`;
  const who = main.querySelector("#hubWho");
  who.addEventListener("click", onWhoClick); // once per hub: the panel re-renders inside it
  wireWho(who);
  main.querySelector("#hubFilterBar")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-hub-cat]");
    if (!b) return;
    const cat = b.dataset.hubCat;
    sfx.tap();
    main.querySelectorAll("#hubFilterBar [data-hub-cat]").forEach((el) => {
      const on = el.dataset.hubCat === cat;
      el.classList.toggle("on", on);
      el.setAttribute("aria-pressed", String(on));
    });
    main.querySelectorAll("[data-hub-sec]").forEach((sec) => {
      sec.classList.toggle("hidden", cat !== "all" && sec.dataset.hubSec !== cat);
    });
  });
  main.querySelectorAll("[data-game]").forEach((b) => b.addEventListener("click", () => startGame(b.dataset.game)));
  main.querySelectorAll("[data-pick-words]").forEach((b) => b.addEventListener("click", openPicker));
  main.querySelector("[data-plan]")?.addEventListener("click", () => { session.plan = { ids: planIds, i: 0 }; startGame(planIds[0]); });
  countUp(main.querySelector("[data-countup]"));
}

/** Cards lean towards the pointer a little (smartboards and touch just skip it). */
function tilt(card) {
  card.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--rx", `${(((e.clientY - r.top) / r.height) - 0.5) * -7}deg`);
    card.style.setProperty("--ry", `${(((e.clientX - r.left) / r.width) - 0.5) * 9}deg`);
  });
  card.addEventListener("pointerleave", () => { card.style.removeProperty("--rx"); card.style.removeProperty("--ry"); });
}

function countUp(el) {
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = Number(el.dataset.countup) || 0;
  const t0 = performance.now();
  const step = (t) => {
    if (!el.isConnected) return;
    const p = Math.min(1, (t - t0) / 700);
    el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** The deck of a pick: the coursebook rows (trusted pictures), then the teacher's own words. */
function deckOf(ids, own = []) {
  const rows = ids.map((id) => rowById.get(id)).filter(Boolean);
  const book = rows.length ? (session.buildDeck ? session.buildDeck(rows) : buildArcadeDeck(rows)) : [];
  // An own word takes the coursebook's type, Greek, phrase and example when the word is in a book; the bank's emoji
  // fillers are left out (buildArcadeDeck still gives it the illustrated picture when there is one).
  const lookup = (english) => { const hit = lookupCoursebookWord(english); return hit ? { ...hit, emojis: "" } : null; };
  const seen = new Set(book.map((w) => w.english.toLowerCase()));
  const mine = buildArcadeDeck(own.map((w) => ({ english: w.english, greek: w.greek || "" })), lookup).filter((w) => !seen.has(w.english.toLowerCase()));
  return [...book, ...mine];
}

/** "Choose your words" is remembered on this computer: the arcade opens with the same words until the teacher picks again.
 *  Saved as { ids, own } (older versions saved the ids alone). */
function restorePick() {
  const saved = safeJSON(localStorage.getItem(PICK_KEY), null);
  const ids = (Array.isArray(saved) ? saved : saved?.ids || []).filter((id) => rowById.has(id));
  const own = Array.isArray(saved?.own) ? saved.own.filter((w) => w?.english) : [];
  if (ids.length + own.length < 3) return;
  session.deck = deckOf(ids, own);
  session.title = describeDeck(ids, own);
  session.pickIds = ids;
  session.pickOwn = own;
  session.source = "book";
}

/** Open "Choose your words" inline as Step 1 of Lingo Arcade. */
function openPicker() {
  if (session.picker) return;
  clearFx();
  session.game?.destroy?.();
  session.game = null;
  session.gameDef = null;
  stopSpeaking();
  sfx.whoosh();
  const main = session.root.querySelector("#arcMain");
  main.innerHTML = "";
  session.root.querySelector("#arcCrumb").innerHTML = "";
  session.root.querySelector(".arc-brand-text small").textContent = "Step 1 · Choose words";
  renderArcSteps("picker");
  const minWords = HUB_GAMES().map((g) => ({ title: g.title, min: g.minWords }));
  session.picker = openDeckPicker({
    root: session.root,
    container: main,
    inline: true,
    esc,
    svg,
    sfx,
    pic: rowPicture,
    picked: session.pickIds || [],
    own: session.pickOwn || [],
    // The worksheet's words can be added to a book pick (the arcade was opened with them).
    worksheetWords: session.baseDeck.map((w) => ({ english: w.english, greek: w.greek || "" })),
    minWords,
    hasWorksheet: !!session.baseDeck.length && session.source !== "start",
    hasVoice: (row) => hasVoiceFor(row.english),
    onPickChange(count) { renderArcSteps("picker", count); },
    onClose() {
      if (session.deck.length >= 3) showHub();
      else closeArcade();
    },
    onApply: applyPick,
  });
}
function closePicker({ silent = false } = {}) {
  if (!session.picker) return;
  session.picker.destroy();
  session.picker = null;
  if (!silent && session.deck.length >= 3) showHub();
}

/** A coursebook word's picture (the illustrated picture when it has one), drawn in the chosen style. */
function rowPicture(row) {
  const token = picForWord(row.english, row.type);
  return token ? session.picture(token) : "";
}

/** ids = the picked coursebook words, own = the teacher's own words; ids null = go back to the words the arcade was opened with. */
function applyPick(ids, own = []) {
  closePicker({ silent: true });
  if (!ids) {
    session.deck = session.baseDeck;
    session.title = session.baseTitle;
    session.pickIds = null;
    session.pickOwn = [];
    session.source = "start";
  } else {
    session.deck = deckOf(ids, own);
    session.title = describeDeck(ids, own);
    session.pickIds = ids;
    session.pickOwn = own;
    session.source = "book";
  }
  if (ids) store(PICK_KEY, { ids, own }); else { try { localStorage.removeItem(PICK_KEY); } catch { /* storage unavailable */ } }
  sfx.win();
  showHub();
}

/** Re-render only the "Who's playing?" panel (keeps the page scroll and focus calm). */
function refreshWho() {
  const host = session.root.querySelector("#hubWho");
  if (!host) return;
  host.innerHTML = whoHtml();
  wireWho(host);
  buildPlay();
  renderTeams();
}

function onWhoClick(e) {
  const t = e.target.closest("button");
  if (!t) return;
  const cls = currentClass();
  if (t.dataset.mode) { session.mode = t.dataset.mode; store("vm_arcade_mode", session.mode); sfx.tap(); refreshWho(); return; }
  if (t.hasAttribute("data-manage")) { sfx.tap(); session.manageClasses?.(); return; }
  if (t.hasAttribute("data-shuffle") && cls) {
    R.updateClass(cls.id, (latest) => {
      R.shuffleTeams(latest, latest.players.filter((p) => !session.absent.has(p.id)).map((p) => p.id));
      P.fillTeams(latest, latest.players.map((p) => p.id), latest.teamCount || 2);
    }, { quiet: true });
    session.classes = R.loadClasses();
    sfx.whoosh();
    refreshWho();
    e.currentTarget.querySelectorAll(".ht-chip").forEach((c, i) => c.animate?.([{ transform: "scale(0.6)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 360, delay: i * 18, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)", fill: "backwards" }));
    return;
  }
  const id = t.dataset.away;
  if (!id || !cls) return;
  session.absent.has(id) ? session.absent.delete(id) : session.absent.add(id); // away today (not saved)
  sfx.tap();
  refreshWho();
  e.currentTarget.querySelector(`[data-away="${id}"]`)?.focus();
}

/** The class picker (re-created on every refresh). */
function wireWho(host) {
  host.querySelector("#clsSel")?.addEventListener("change", (e) => {
    session.classId = e.target.value;
    session.absent.clear();
    R.setCurrentClassId(session.classId);
    sfx.tap();
    refreshWho();
  });
}

/* ── Game lifecycle ──────────────────────────────────────────────── */
/** Each game's title screen: its colours, a one-line promise and three steps a class can read from the back. */
const INTRO = {
  flashcards: { c: "#7b6bff", c2: "#c056f0", tag: "See it, hear it, say it!", steps: [["👀", "Look at the card — what's the word?"], ["🗣️", "Say it out loud together"], ["✅", "Sort them: we know it · still learning"]] },
  memory: { c: "#22c3ee", c2: "#7b6bff", tag: "Find the matching pairs!", steps: [["🃏", "Turn over two cards"], ["🔍", "Match each word with its picture"], ["🎯", "A match scores and you go again"]] },
  spelling: { c: "#f2a900", c2: "#ff8a4c", tag: "Hear it. Spell it. Win it!", steps: [["👂", "Listen to the word"], ["🔤", "Tap the letters in the right order"], ["⭐", "Fewer hints, more points"]] },
  board: { c: "#5b3df5", c2: "#22c3ee", tag: "Pick a tile — dare the big points!", steps: [["🎯", "Choose a category and points"], ["⏱️", "Answer before the time runs out"], ["⭐", "One tile hides double points!"]] },
  feud: { c: "#fbbf24", c2: "#f472b6", tag: "100 children answered — what did they say?", steps: [["💬", "Name things that fit the topic"], ["📋", "Find the top answers on the board"], ["❌", "Three strikes… and the other team can steal!"]] },
  taboo: { c: "#ff5e7a", c2: "#ff8a4c", tag: "Describe it — but don't say it!", steps: [["🪑", "One player sits with their back to the board"], ["🗣️", "The others describe the word in English"], ["🚫", "Never say the forbidden words!"]] },
  quiz: { c: "#6366f1", c2: "#ec4899", tag: "Pick the right answer!", steps: [["❓", "Read the question"], ["🔤", "Choose A, B, C or D"], ["🔥", "Answer quickly for bonus points"]] },
};

/** "Who's playing" on a title screen: team crests face to face, the players' avatars, or the whole class. */
function introWho() {
  const play = session.play;
  if (play.mode === "teams") {
    return `<div class="sx-vs">${play.teams.map((t, i) => `${i ? `<span class="sx-vs-x">VS</span>` : ""}<span class="sx-team" style="--team:${t.color};--i:${i}">${A.crestBadge(t, { cls: "lg" })}<b>${esc(t.name)}</b><small>${play.players.filter((p) => p.team === i).map((p) => esc(p.name)).join(" · ")}</small></span>`).join("")}</div>`;
  }
  if (play.mode === "players") {
    const shown = play.players.slice(0, 14);
    return `<div class="sx-crowd">${shown.map((p, i) => `<span class="sx-kid" style="--i:${i}">${A.avatarDisc(p.emoji, p.color, { cls: "md" })}<b>${esc(p.name)}</b></span>`).join("")}${play.players.length > shown.length ? `<span class="sx-more">+${play.players.length - shown.length}</span>` : ""}</div>`;
  }
  return `<div class="sx-class">${A.crestBadge({ emoji: "⭐", color: "#ffd23f", shape: "star" }, { cls: "md" })}<b>Whole class</b><small>one team, one score</small></div>`;
}

function introFor(def) {
  const i = INTRO[def.id] || { c: "#7b6bff", c2: "#c056f0", tag: def.description, steps: [] };
  const steps = i.steps.map(([icon, text]) => ({ icon, text }));
  if (def.id === "feud" && session.play.mode !== "teams") steps[2] = { icon: "❌", text: "Three strikes and the round is over!" };
  const plan = session.plan;
  return {
    title: def.title,
    emoji: def.emoji,
    color: i.c,
    color2: i.c2,
    tagline: i.tag,
    steps,
    who: introWho(),
    kicker: plan ? `Ready-made lesson · game ${plan.i + 1} of ${plan.ids.length}` : "Lingo Arcade",
    keys: "<kbd>Space</kbd> start · <kbd>Esc</kbd> all games",
    sfx,
  };
}

/**
 * Start a game: a fresh line-up (the next team goes first), then its title screen, then the game.
 * quick: "Play again" skips the title screen for a 3 · 2 · 1 countdown.
 */
function startGame(id, { quick = false } = {}) {
  const def = GAMES.find((g) => g.id === id);
  if (!def) return;
  clearFx();
  session.game?.destroy?.();
  session.game = null;
  session.gameDef = def;
  buildPlay({ forGame: true, def }); // a fresh line-up and scores for every game
  const className = currentClass()?.name || "";
  // Remember what the class played ("Choose your words" can hide this week's words).
  store("vm_arcade_played", logPlayed(safeJSON(localStorage.getItem("vm_arcade_played"), {}), session.deck));
  renderTeams();
  sfx.whoosh();
  renderArcSteps("game");
  const main = session.root.querySelector("#arcMain");
  session.root.querySelector("#arcCrumb").innerHTML = `
    <button type="button" class="arc-back" data-back>${svg("arrow-left", "i-sm")}<span>Games</span></button>
    <span class="arc-game-name">${def.emoji} ${esc(def.title)}</span>
    <span class="arc-progress" id="arcProgress"></span>`;
  session.root.querySelector("[data-back]").addEventListener("click", () => showHub());
  main.innerHTML = `<div class="arc-game g-${def.id}"><div class="game-stage" id="gameStage"></div></div>`;
  const area = main.querySelector(".arc-game");
  const stage = main.querySelector("#gameStage");
  const mount = () => {
    if (!session || session.gameDef !== def || !stage.isConnected) return;
    stage.classList.add("stage-in");
    session.game = mountGame(def, {
      stage,
      root: session.root,
      deck: session.deck,
      picture: session.picture,
      teams: teamApi(),
      greek: () => session.greek,
      // The lesson's own questions only while its words are the deck; the class and words for saved results.
      checks: session.deck === session.baseDeck ? session.checks : null,
      meta: { className, title: session.title || "" },
      setProgress(html) { const p = session.root.querySelector("#arcProgress"); if (p) p.innerHTML = html; syncScoreAction(); refreshScoreEditor(); },
      onFinish: (o) => showFinish(def, o, className),
      onRestart: () => startGame(id, { quick: true }),
      onHub: () => showHub(),
    });
    syncScoreAction();
  };
  // Lingo Live has its own lobby; every other game opens on its title screen.
  if (def.id === "live") { mount(); return; }
  if (quick) { countdown(area, { sfx }).then(mount); return; }
  session.intro = titleCard(area, introFor(def));
  session.intro.done.then((ok) => { if (ok && session) { session.intro = null; mount(); } });
}

/**
 * The end screen: a drumroll, the podium rising from last place to first, the winner's crown, fanfare and confetti.
 * Class mode: the class's points count up under the trophy.
 */
function showFinish(def, { title = "Game over!", subtitle = "", stats = [], extraAction = null, results = null } = {}, className = "") {
  session.game?.destroy?.();
  session.game = { destroy() {} };
  const hadTeacherModal = !!session.root.querySelector("dialog.arc-roster[open]");
  clearFx();
  const main = session.root.querySelector("#arcMain");
  const play = session.play;
  session.lastUp = play.player; // the next game carries on after whoever was up
  // A game without points (Flashcards) ends on its own result, not on a 0–0 "tie" podium.
  const unscored = def.scored === false;
  const solo = play.mode === "class" || unscored;
  const ranked = play.mode === "players" ? P.rankPlayers(play) : [...P.sides(play)].sort((a, b) => b.score - a.score);
  const tie = !solo && ranked.length > 1 && ranked[0].score === ranked[1].score;
  const winner = ranked[0];
  const heading = solo ? title : tie ? "It's a tie!" : play.mode === "players" ? `${winner.name} wins!` : `${winner.name} win!`;
  const placeOf = (score) => ranked.findIndex((side) => side.score === score) + 1;
  const gap = ranked.length > 1 ? winner.score - ranked[1].score : 0;
  const recap = solo || ranked.length < 2 ? "" : tie
    ? `${ranked.filter((s) => s.score === winner.score).length} share first place · ${winner.score} points each`
    : `Won by ${gap} ${gap === 1 ? "point" : "points"}`;
  const podium = solo ? [] : ranked.slice(0, play.mode === "players" ? 3 : 4);
  const nextId = session.plan?.ids[session.plan.i + 1];
  const nextDef = nextId ? GAMES.find((g) => g.id === nextId) : null;
  const stars = play.mode === "teams" ? P.rankPlayers(play).filter((p) => p.score > 0).slice(0, 3) : [];
  const rest = play.mode === "players" ? ranked.slice(3) : [];
  // Reveal times (ms): last place first, the winner last, as the drumroll lands.
  const still = reducedMotion();
  const n = podium.length;
  const at = (rank) => (still ? 0 : 350 + (n - 1 - rank) * 520);
  const winAt = still ? 0 : solo ? 500 : at(0) + 380;
  const after = winAt + (still ? 0 : 450);
  // Podium order on screen: 2nd, 1st, 3rd, 4th.
  const slot = (i) => (n >= 3 ? [1, 0, 2, 3][i] : i);
  const top = Math.max(1, winner?.score || 0);
  // Games that report their questions (Quiz Show) are kept on this computer and can be saved as a CSV.
  const rec = results?.questions?.length ? newRecord({
    game: def.title,
    title: session.title || "",
    className,
    mode: solo ? "Whole class" : play.mode === "players" ? `${ranked.length} players` : `${ranked.length} teams`,
    questions: results.questions,
    ...(solo ? { teams: [{ name: "Class", points: winner?.score || 0 }] } : play.mode === "players" ? { players: ranked.map((p) => ({ name: p.name, points: p.score })) } : { teams: ranked.map((t) => ({ name: t.name, points: t.score })) }),
  }) : null;
  if (rec) keepResults(rec);
  main.innerHTML = `
    <div class="arc-finish fin2${solo ? " solo" : ""}" style="--g1:${INTRO[def.id]?.c || "#7b6bff"};--g2:${INTRO[def.id]?.c2 || "#c056f0"}">
      <div class="fin-rays" aria-hidden="true" style="--d:${winAt}ms"></div>
      <div class="fin-head">
        <div class="fin-kick">${def.emoji} ${esc(def.title)} · ${solo ? "well played!" : tie ? "what a game!" : "and the winner is…"}</div>
        <h1 class="fin-title" style="--d:${winAt}ms" aria-label="${esc(heading)}">${bouncy(heading, "fin-l")}</h1>
        ${recap ? `<p class="fin-sub fin-margin" style="--d:${after}ms">${esc(recap)}</p>` : ""}
        ${subtitle ? `<p class="fin-sub" style="--d:${after}ms">${esc(subtitle)}</p>` : ""}
      </div>
      ${solo ? `<div class="fin-solo" style="--d:${winAt}ms"><div class="fin-trophy">🏆</div>${unscored ? "" : `<div class="fin-score"><b data-count="${winner.score}">0</b><span>class points</span></div>`}</div>`
        : `<div class="podium p${n}">${podium.map((t, i) => {
          const rank = ranked.indexOf(t);
          const first = rank === 0 || (tie && t.score === winner.score);
          return `<div class="pod${first ? " first" : ""}" style="--team:${t.color};--p:${Math.max(0.5, t.score / top).toFixed(3)};--d:${at(i)}ms;order:${slot(i)}">
            <span class="pod-crown" aria-hidden="true">${first ? "👑" : ""}</span>
            <span class="pod-face">${sideBadge(t, { cls: first ? "xl" : "lg" })}</span>
            <span class="pod-name">${esc(t.name)}</span>
            <span class="pod-bar"><b data-count="${t.score}" data-at="${at(i)}">0</b><i class="pod-place">${placeOf(t.score)}</i></span>
          </div>`;
        }).join("")}</div>`}
      ${stats.length ? `<div class="fin-stats" style="--d:${after}ms">${stats.map((s) => `<div><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join("")}</div>` : ""}
      ${stars.length ? `<div class="fin-stars" style="--d:${after + 150}ms"><span>⭐ Stars of the game</span>${stars.map((p) => `${playerChip(p)}<em>${p.score}</em>`).join("")}</div>` : ""}
      ${rest.length ? `<ol class="fin-rest" start="4" style="--d:${after + 150}ms">${rest.map((p) => `<li value="${placeOf(p.score)}">${A.avatarDisc(p.emoji, p.color, { cls: "sm" })}<b>${esc(p.name)}</b><em>${p.score}</em></li>`).join("")}</ol>` : ""}
      <div class="fin-actions" style="--d:${after + 250}ms">
        ${extraAction ? `<button type="button" class="arc-btn ghost" data-extra>${esc(extraAction.label)}</button>` : ""}
        ${rec ? `<button type="button" class="arc-btn ghost" data-save-results title="A spreadsheet (CSV) with every question and the words to review">${svg("download", "i-sm")}Save results</button>` : ""}
        <button type="button" class="arc-btn ghost" data-hub2>${svg("grid", "i-sm")}All games</button>
        <button type="button" class="arc-btn ${nextDef ? "ghost" : "primary"}" data-again>${svg("rotate", "i-sm")}Play again</button>
        ${nextDef ? `<button type="button" class="arc-btn primary xl" data-next-plan>Next: ${nextDef.emoji} ${esc(nextDef.title)}${svg("arrow-right", "i-sm")}</button>` : session.plan ? `<span class="fin-plan-done">🎓 Lesson complete!</span>` : ""}
      </div>
    </div>`;
  syncScoreAction();
  const fin = main.querySelector(".arc-finish");
  if (hadTeacherModal) { const title = fin.querySelector("h1"); title.tabIndex = -1; title.focus({ preventScroll: true }); }
  const later = (fn, ms) => setTimeout(() => { if (session && fin.isConnected) fn(); }, ms);
  if (!solo && !still) sfx.drumroll();
  // Each score counts up as its bar rises.
  fin.querySelectorAll(".pod-bar b[data-count]").forEach((b) => later(() => { countTo(b, Number(b.dataset.count), { ms: 700 }); if (!still) sfx.reveal(); }, Number(b.dataset.at) + 150));
  const big = fin.querySelector(".fin-score b[data-count]");
  if (big) later(() => countTo(big, Number(big.dataset.count), { ms: 1100 }), winAt);
  later(() => {
    sfx.fanfare();
    confetti(session.root, { count: 220, originY: 0.25 });
    sparks(fin.querySelector(".pod.first .pod-face, .fin-trophy"), { count: 30, size: 1.4 });
  }, winAt);
  later(() => confetti(session.root, { count: 120, originX: 0.2, originY: 0.5 }), winAt + 450);
  later(() => confetti(session.root, { count: 120, originX: 0.8, originY: 0.5 }), winAt + 750);
  main.querySelector("[data-again]").addEventListener("click", () => startGame(def.id, { quick: true }));
  main.querySelector("[data-hub2]").addEventListener("click", () => showHub());
  main.querySelector("[data-next-plan]")?.addEventListener("click", () => { session.plan.i++; startGame(nextId); });
  main.querySelector("[data-extra]")?.addEventListener("click", () => extraAction.run());
  main.querySelector("[data-save-results]")?.addEventListener("click", () => saveResultsCsv(rec));
}

function onKey(e) {
  if (!session) return;
  // Settings (Students & teams) open over the arcade: its keys are its own.
  if (document.querySelector(".dialog-backdrop")) return;
  // Native dialog handles Tab and the button's Enter/Space. Neither should play the game underneath.
  const roster = session.root.querySelector("dialog.arc-roster[open]");
  if (roster) {
    if (e.key === "Escape") { e.preventDefault(); roster.close(); }
    else if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
    e.stopImmediatePropagation(); return;
  }
  if (e.target.closest?.("#arcTeams button, .arc-score-open") && (e.key === "Enter" || e.key === " ")) {
    e.stopImmediatePropagation(); return;
  }
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    if (session.picker) { if (session.deck.length >= 3) showHub(); else closeArcade(); return; }
    const overlay = session.root.querySelector(".avp, .arc-spinner, .arc-board");
    if (overlay) { overlay.dispatchEvent(new CustomEvent("arc-close")); overlay.remove(); return; }
    if (session.gameDef) showHub();
    else closeArcade();
    return;
  }
  if (typing || session.picker) return;
  if (session.root.querySelector(".avp, .arc-spinner, .arc-board")) { if (!session.root.querySelector(".avp")) { e.preventDefault(); e.stopPropagation(); } return; } // keys wait while a pick or the scores are open
  if ((e.key === "g" || e.key === "G") && !session.game?.capturesLetters) { e.preventDefault(); toggleGreek(); return; }
  if (session.game?.onKey) {
    session.game.onKey(e);
    e.stopPropagation();
  }
}
