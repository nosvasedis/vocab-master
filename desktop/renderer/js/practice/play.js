/* Practice — the full-screen player. One child on their own, children taking turns, teams, or the whole class at
 * the board. It asks the round's questions (screens.js), keeps the score (streaks, time bonus, hints, hearts),
 * cheers and flies the points like the projector's class game, brings missed words back at the end ("Second
 * chance"), then records the round (records.js) and shows the stars, the podium, experience and trophies. */
import { esc, icon } from "../html.js";
import { sfx, speak, stopSpeaking, configureAudio, audioSettings, sharedContext } from "../../arcade/audio.js";
import { startPracticeMusic, stopPracticeMusic, setPracticeMusicEnabled, isPracticeMusicEnabled, setPracticeUrgent, duckPracticeMusic } from "./music.js";
import { countdown, turnToast, announce } from "../../arcade/showtime.js";
import { avatarDisc, crestBadge, playerLook } from "../../arcade/avatars.js";
import * as R from "../roster.js";
import * as P from "../../arcade/players.js";
import { fxLayer, countUp } from "../views/projector-game.js";
import { TYPES } from "../../studio/practice/catalog.js";
import { pointsFor, starsFor, levelOf, TROPHIES } from "../../studio/practice/score.js";
import { presentIds, attendanceIssue } from "../../studio/practice/attendance.js";
import { supportRules } from "../../studio/practice/catalog.js";
import { mountScreen, OWN_TIME } from "./screens.js";
import { recordRound, missedOf } from "./records.js";
import { loadPrefs as loadPracticePrefs, savePrefs as savePracticePrefs } from "./store.js";
import { trophyBadge, flameIcon, heartSvg, starSvg, crownSvg, ukFlagSvg } from "./art.js";

let session = null;
export const isPlayerOpen = () => !!session;

const ARCADE_KINDS = new Set(["rain", "memory", "speed", "rescue"]);
const loadMusicPref = () => loadPracticePrefs().music !== false;
const saveMusicPref = (on) => savePracticePrefs({ music: !!on });
const CHEERS = { 3: ["Nice streak!", "#34d399"], 5: ["On fire!", "#f97316"], 8: ["Amazing!", "#a855f7"], 10: ["Unstoppable!", "#ef4444"], 15: ["Legendary!", "#eab308"], 20: ["Word wizard!", "#06b6d4"] };
const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * @param {{ set: { id, title, levelId, units }, items: object[], who: { mode: "solo"|"players"|"teams"|"class",
 *   cls?: object, ids?: string[], soloId?: string, teamCount?: number }, opts: { timer, lives, hints, greek, lenient,
 *   second, auto, read, support }, picture: Function, prefs?: { sfx, tts }, onPrefs?: Function,
 *   onClose?: Function, onAgain?: Function, onMissed?: Function }} o
 */
export function openPlayer(o) {
  if (session || (o.who && attendanceIssue(o.who, o.who.cls))) return;
  configureAudio(o.prefs || {});
  sharedContext()?.resume?.().catch(() => {});
  setPracticeMusicEnabled(loadMusicPref());
  const opts = { timer: true, lives: 0, hints: 2, greek: true, lenient: true, second: true, auto: true, read: false, ...o.opts };
  const sup = supportRules(opts.support);
  const who = buildWho(o.who);
  const root = document.createElement("div");
  root.className = "px";
  root.dataset.mode = who.mode;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Practice");
  root.innerHTML = `
    <div class="px-bg" aria-hidden="true"><i></i><i></i><i></i></div>
    <header class="px-top">
      <div class="px-brand"><span class="px-logo">${icon("target")}</span><span><b>Practice</b><small>${esc(o.set.title || "")}</small></span></div>
      <div class="px-top-mid"><div class="px-sides" data-sides hidden></div></div>
      <div class="px-tools">
        <button type="button" class="px-icon" data-tool="greek" aria-pressed="${opts.greek}" title="Greek help (G)">ΕΛ</button>
        <button type="button" class="px-icon" data-tool="music" aria-pressed="${isPracticeMusicEnabled()}" aria-label="Ambient music" title="Ambient music (M)">♪</button>
        <button type="button" class="px-icon" data-tool="sfx" aria-label="Sounds" aria-pressed="${audioSettings.sfx}" title="Sound effects">${icon(audioSettings.sfx ? "volume" : "volume-off")}</button>
        <button type="button" class="px-icon" data-tool="full" aria-label="Full screen" title="Full screen (F)">${icon("maximize")}</button>
        <button type="button" class="px-exit" data-tool="exit">${icon("x", "i-sm")}<span>Exit</span></button>
      </div>
      <div class="px-progress" data-progress aria-hidden="true"></div>
    </header>
    <div class="px-hud" data-hud></div>
    <main class="px-stage" data-stage></main>
    <footer class="px-foot" data-foot></footer>`;
  (document.getElementById("overlayRoot") || document.body).append(root);
  const fx = fxLayer(root);
  const $ = (sel) => root.querySelector(sel);
  const queue = o.items.map((it) => ({ ...it }));
  session = {
    root, o, opts, who, queue, i: 0, screen: null, timer: null, left: 0, total: 0, startedAt: 0, waiting: false,
    lives: opts.lives, hintsLeft: Math.max(0, opts.hints + (sup.hints - 2)), retried: new Set(), log: [], over: false, outcome: [],
  };
  const s = session;

  /* ── Tools ── */
  root.querySelector(".px-tools").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tool]");
    const t = btn?.dataset.tool;
    if (!t) return;
    if (t === "exit") { sfx.back?.({ gain: 0.55 }); exit(); }
    if (t === "full") { sfx.tap?.({ gain: 0.55 }); toggleFull(); }
    if (t === "music") {
      const on = !isPracticeMusicEnabled();
      setPracticeMusicEnabled(on);
      saveMusicPref(on);
      btn.setAttribute("aria-pressed", String(on));
      if (on && !s.over) startPracticeMusic(ARCADE_KINDS.has(s.queue[s.i]?.kind) ? "arcade" : "calm");
      else if (on && s.over) startPracticeMusic("celebrate");
      sfx.tap?.({ gain: 0.55, rate: on ? 1.15 : 0.85 });
    }
    if (t === "sfx") {
      const on = !audioSettings.sfx;
      configureAudio({ sfx: on });
      o.onPrefs?.({ sfx: on, tts: audioSettings.tts });
      btn.innerHTML = icon(on ? "volume" : "volume-off");
      btn.setAttribute("aria-pressed", String(on));
      if (on) { sfx.tap?.({ gain: 0.7 }); if (isPracticeMusicEnabled()) startPracticeMusic(s.over ? "celebrate" : ARCADE_KINDS.has(s.queue[s.i]?.kind) ? "arcade" : "calm"); }
      else stopPracticeMusic(0.2, true);
    }
    if (t === "greek") { opts.greek = !opts.greek; btn.setAttribute("aria-pressed", String(opts.greek)); root.classList.toggle("no-greek", !opts.greek); sfx.tap?.({ gain: 0.55, rate: opts.greek ? 1.12 : 0.9 }); }
  });
  root.classList.toggle("no-greek", !opts.greek);
  const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else root.requestFullscreen?.().catch(() => {}); };
  const onKey = (e) => {
    if (!session || e.defaultPrevented) return;
    if (document.querySelector(".dialog-layer .dialog, .px-confirm")) return;
    if (e.key === "Escape") { e.preventDefault(); exit(); return; }
    if (s.over) return;
    const typing = e.target.matches?.("input, textarea");
    if (s.waiting && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); next(); return; }
    if (!typing && e.key === "?" ) { useHint(); return; }
    if (!typing && (e.key === "m" || e.key === "M")) { root.querySelector('[data-tool="music"]')?.click(); return; }
    if (!typing && (e.key === "f" || e.key === "F") && !["type", "tiles", "rescue"].includes(s.queue[s.i]?.kind)) { toggleFull(); return; }
    if (s.screen && !s.waiting && s.screen.key(e)) e.preventDefault();
  };
  window.addEventListener("keydown", onKey, true);
  s.onKey = onKey;

  /* ── The heads-up line: who is up, the question type, score, streak, hearts, time ── */
  function hud() {
    const item = s.queue[s.i];
    const t = TYPES[item?.type] || {};
    const up = who.current();
    const st = who.stat();
    const streakTier = st.streak >= 10 ? 3 : st.streak >= 5 ? 2 : st.streak >= 2 ? 1 : 0;
    const lives = opts.lives > 0 && (who.mode === "solo" || who.mode === "class") ? `<span class="px-hearts" aria-label="${s.lives} hearts left">${Array.from({ length: opts.lives }, (_, k) => `<i class="${k < s.lives ? "on" : ""}">${heartSvg()}</i>`).join("")}</span>` : "";
    const kindIco = t.icon === "🇬🇧" ? ukFlagSvg() : (t.icon || "❓");
    const scoreLabel = who.mode === "teams" || who.mode === "players" ? "My pts" : "Points";
    $("[data-hud]").innerHTML = `
      <div class="px-up" style="--tc:${esc(up.color || "#14b8a6")}">${up.badge}<span><small>${esc(up.label)}</small><b>${esc(up.name)}</b></span></div>
      <div class="px-kind"><span class="px-kind-ico">${kindIco}</span><span><small>${item?.retry ? "Second chance" : `Question ${Math.min(s.i + 1, s.queue.length)} of ${s.queue.length}`}</small><b>${esc(t.name || "")}</b></span></div>
      <div class="px-stats">
        ${lives}
        <span class="px-streak${streakTier ? ` lit t${streakTier}` : ""}" title="Right answers in a row">${flameIcon(streakTier)}<b>${st.streak}</b></span>
        <span class="px-score" data-score-to title="${who.mode === "teams" ? `${esc(up.name)}’s points in this round` : "Points"}"><small>${scoreLabel}</small><b data-score>${st.score}</b></span>
        <span class="px-clock" data-clock hidden><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="prog" cx="22" cy="22" r="19"/></svg><b data-left></b></span>
      </div>`;
    root.dataset.combo = String(streakTier);
    root.dataset.kind = item?.kind || "";
    drawProgress();
    drawSides();
  }
  function drawProgress() {
    $("[data-progress]").innerHTML = s.queue.map((q, k) => `<i class="${k < s.outcome.length ? (s.outcome[k] ? "ok" : "no") : k === s.i ? "now" : ""}${q.retry ? " retry" : ""}"></i>`).join("");
  }
  function drawSides() {
    const host = $("[data-sides]");
    const list = who.sides();
    host.hidden = list.length < 2;
    if (list.length < 2) return;
    const same = host.children.length === list.length && list.every((x, k) => host.children[k].dataset.side === x.key);
    if (!same) {
      host.innerHTML = list.map((x) => `<div class="px-side${x.up ? " up" : ""}" style="--c:${x.color}" data-side="${esc(x.key)}">${x.badge}<span><small>${esc(x.name)}</small><b>${x.score}</b></span></div>`).join("");
      return;
    }
    list.forEach((x, k) => {
      const el = host.children[k];
      el.classList.toggle("up", !!x.up);
      const b = el.querySelector("b");
      if (b && b.textContent !== String(x.score)) {
        b.textContent = String(x.score);
        fx.pop?.(el, 1.07);
      }
    });
  }

  /* ── One question ── */
  async function ask() {
    const item = s.queue[s.i];
    s.waiting = false;
    const stage = $("[data-stage]");
    const prev = stage.firstElementChild;
    if (prev && !reduced()) {
      sfx.whoosh?.({ gain: 0.28, rate: 1.15 });
      const anim = prev.animate?.([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-22px) scale(.97)" }], { duration: 180, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" });
      if (anim) await anim.finished.catch(() => {});
      if (session !== s) return;
    }
    hud();
    setPracticeUrgent(false);
    startPracticeMusic(ARCADE_KINDS.has(item.kind) ? "arcade" : "calm");
    if (who.turns) {
      const up = who.current();
      turnToast(root, { html: `${up.badge}<b>${esc(up.name)}</b>${up.team ? `<small>${esc(up.team)}</small>` : ""}`, color: up.color, label: "Your turn" });
      sfx.turn?.();
    }
    stage.innerHTML = `<div class="px-card" data-card data-kind="${esc(item.kind || "")}"></div>`;
    const card = stage.firstElementChild;
    card.animate?.([{ opacity: 0, transform: "translateX(20px) translateY(8px) scale(.975)" }, { opacity: 1, transform: "none" }], { duration: reduced() ? 1 : 340, easing: "cubic-bezier(.16,1,.3,1)" });
    drawFoot();
    s.startedAt = performance.now();
    s.screen = mountScreen(card, item, {
      pic: o.picture, icon, greek: opts.greek, lenient: opts.lenient, timeScale: sup.time, sfx, fx,
      speak: (t) => { duckPracticeMusic(1600, 0.2); speak(t, { force: true }); },
      done: (r) => answered(r),
    });
    if (opts.read && item.say && !item.listen) setTimeout(() => { duckPracticeMusic(1600, 0.2); speak(item.say); }, 300);
    startClock(item);
  }
  function startClock(item) {
    clearInterval(s.timer);
    const secs = TYPES[item.type]?.seconds || 0;
    const clock = $("[data-clock]");
    if (!opts.timer || !secs || OWN_TIME.has(item.kind)) { s.total = 0; if (clock) clock.hidden = true; return; }
    s.total = Math.round(secs * sup.time);
    s.left = s.total;
    clock.hidden = false;
    const draw = () => {
      $("[data-left]").textContent = String(Math.ceil(s.left));
      clock.style.setProperty("--p", String(s.left / s.total));
      const urg = s.left <= 5;
      clock.classList.toggle("urgent", urg);
      setPracticeUrgent(urg && s.left > 0);
    };
    draw();
    s.timer = setInterval(() => {
      s.left = Math.max(0, s.left - 0.25);
      draw();
      if (s.left <= 5 && s.left > 0 && Number.isInteger(s.left)) sfx.urgent?.({ gain: 0.72, rate: 1 + (5 - s.left) * 0.04 });
      if (s.left <= 0) { clearInterval(s.timer); s.screen?.stop(); }
    }, 250);
  }
  function drawFoot() {
    const item = s.queue[s.i];
    $("[data-foot]").innerHTML = `<div class="px-foot-bar">
      <button type="button" class="px-btn ghost" data-hint ${s.hintsLeft ? "" : "disabled"} title="A hint costs half the points (?)">${icon("bulb", "i-sm")}<span>Hint</span><em>${s.hintsLeft}</em></button>
      <span class="px-foot-mid" data-feedback></span>
      <div class="px-foot-r">
        <button type="button" class="px-btn ghost" data-skip title="Skip this question (it counts as wrong)">${icon("skip", "i-sm")}<span>Skip</span></button>
        <button type="button" class="px-btn primary" data-next hidden>${s.i + 1 >= s.queue.length ? "See the results" : "Next"}${icon("arrow-right", "i-sm")}</button>
      </div>
    </div>`;
    $("[data-hint]").onclick = useHint;
    $("[data-skip]").onclick = () => { if (!s.waiting) s.screen?.stop(); };
    $("[data-next]").onclick = next;
  }
  function useHint() {
    if (s.waiting || !s.hintsLeft || !s.screen) return;
    if (s.screen.hint()) {
      s.hintsLeft--;
      s.hinted = true;
      sfx.sparkle?.();
      const b = $("[data-hint]");
      b.querySelector("em").textContent = String(s.hintsLeft);
      b.disabled = !s.hintsLeft;
    } else sfx.buzzer?.({ gain: 0.4 });
  }

  /* ── An answer ── */
  function answered(r) {
    clearInterval(s.timer);
    const item = s.queue[s.i];
    const ms = performance.now() - s.startedAt;
    const st = who.stat();
    const share = r.share ?? (r.right ? 1 : 0);
    const streak = r.right ? st.streak + 1 : 0;
    let points = pointsFor({ share, left: s.total ? s.left / s.total : null, streak, hinted: r.hinted || s.hinted, almost: r.almost });
    if (item.retry) points = Math.round(points / 2 / 5) * 5;
    s.hinted = false;
    st.streak = streak;
    st.bestStreak = Math.max(st.bestStreak, streak);
    st.score += points;
    who.award(points);
    const words = (r.words || item.words.map((w) => ({ english: w, right: r.right }))).map((w) => ({ english: w.english, right: !!w.right }));
    st.answers.push({ type: item.type, words, right: !!r.right, ms: Math.round(ms), hinted: !!(r.hinted), points, retry: !!item.retry });
    s.outcome.push(!!r.right);
    s.log.push({ item, r, words, by: who.current() });
    // Missed words come back once at the end (single-word questions only).
    if (opts.second && !r.right && !item.retry && item.words.length === 1 && !s.retried.has(item.words[0])) {
      s.retried.add(item.words[0]);
      s.queue.push({
        ...item,
        id: `${item.id}r`,
        retry: true,
        options: item.options ? [...item.options].sort(() => Math.random() - 0.5) : item.options,
        tiles: item.tiles ? [...item.tiles].sort(() => Math.random() - 0.5) : item.tiles,
      });
    }
    const fb = $("[data-feedback]");
    const scoreEl = $("[data-score-to]");
    if (r.right) {
      duckPracticeMusic(900, 0.32);
      sfx.correct?.({ gain: 1, rate: 1 + Math.min(0.22, Math.max(0, streak - 1) * 0.028) });
      fx.burst(r.el || $("[data-card]"), { color: "#34d399", size: 0.9, count: 18 });
      if (points) fx.flyPoints(r.el || $("[data-card]"), who.sideEl(root) || scoreEl, `+${points}`, who.current().color || "#34d399", () => {
        sfx.points?.({ gain: 0.72, rate: 1 + Math.min(0.18, streak * 0.02) });
        const scEl = $("[data-score]");
        if (scEl && st === who.stat()) countUp(scEl, st.score, Math.max(0, st.score - points));
        drawSides();
      });
      const cheer = CHEERS[streak];
      if (cheer) setTimeout(() => { duckPracticeMusic(1800, 0.2); fx.cheer(cheer[0], { color: cheer[1], sub: `${streak} in a row` }); sfx.fanfare?.({ gain: 0.72 }); }, 350);
      fb.innerHTML = `<span class="px-fb ok">${r.almost ? "Almost! Watch the spelling" : r.alt ? "Also correct!" : pick(["Great!", "Well done!", "Brilliant!", "Yes!", "Super!", "Spot on!"])}</span>`;
    } else {
      duckPracticeMusic(750, 0.35);
      if (r.timeout) sfx.buzzer?.({ gain: 0.95 }); else sfx.wrong?.({ gain: 0.95 });
      fx.shake($("[data-card]"));
      if (points) setTimeout(() => { const scEl = $("[data-score]"); if (scEl && st === who.stat()) countUp(scEl, st.score, Math.max(0, st.score - points)); }, 200);
      const correct = r.correct ? `It’s <b>${esc(r.correct)}</b>` : r.share > 0 ? `${Math.round(r.share * 100)}% right` : "";
      fb.innerHTML = `<span class="px-fb no">${r.timeout ? "Time’s up!" : "Not quite."} ${correct}</span>`;
      if (opts.lives && who.mode !== "teams" && who.mode !== "players") {
        s.lives = Math.max(0, s.lives - 1);
        const hearts = root.querySelectorAll(".px-hearts i.on");
        hearts[hearts.length - 1]?.classList.replace("on", "lost");
      }
    }
    const streakTier = streak >= 10 ? 3 : streak >= 5 ? 2 : streak >= 2 ? 1 : 0;
    const sk = root.querySelector(".px-streak");
    if (sk) {
      sk.className = `px-streak${streakTier ? ` lit t${streakTier}` : ""}`;
      sk.innerHTML = `${flameIcon(streakTier)}<b>${streak}</b>`;
    }
    root.dataset.combo = String(streakTier);
    drawProgress();
    s.waiting = true;
    $("[data-hint]").disabled = true;
    $("[data-skip]").hidden = true;
    const nb = $("[data-next]");
    nb.hidden = false;
    nb.textContent = "";
    nb.innerHTML = `${s.i + 1 >= s.queue.length || (opts.lives && s.lives <= 0) ? "See the results" : "Next"}${icon("arrow-right", "i-sm")}`;
    setTimeout(() => { if (s.waiting && nb.isConnected) nb.focus({ preventScroll: true }); }, 50);
    // On your own, a right answer moves on by itself.
    if (opts.auto && r.right && !who.turns) s.autoNext = setTimeout(() => { if (s.waiting) next(); }, OWN_TIME.has(item.kind) ? 1800 : 1300);
  }
  function next() {
    if (!s.waiting) return;
    clearTimeout(s.autoNext);
    s.waiting = false;
    stopSpeaking();
    s.screen?.destroy();
    s.screen = null;
    who.nextTurn();
    s.i++;
    if (s.i >= s.queue.length || (opts.lives && who.mode !== "teams" && who.mode !== "players" && s.lives <= 0)) { finish(); return; }
    if (s.queue[s.i].retry && !s.queue[s.i - 1]?.retry) {
      announce(root, { kicker: "Almost there", title: "Second chance", sub: "The words you missed come back once — for half the points.", icon: "🔁", color: "#8b5cf6", sfx, ms: 1700 }).then(() => { if (session === s) ask(); });
      return;
    }
    ask();
  }

  /* ── The end ── */
  function finish() {
    s.over = true;
    clearInterval(s.timer);
    const finished = s.i >= s.queue.length;
    const people = who.people();
    const summary = {
      set: o.set, mode: who.mode, cls: who.cls, finished,
      people, teams: who.teams(),
      questions: s.log.flatMap(({ item, words }, n) => words.map((w) => ({ n: n + 1, type: item.type, prompt: item.ask || "", answer: item.answer || "", word: w.english, right: w.right ? 1 : 0, answered: 1 }))),
    };
    let rec = { byId: {}, cls: null, entry: null };
    try { rec = recordRound(summary); } catch (e) { console.warn("[practice] could not save the round", e); }
    results(summary, rec);
  }

  function results(summary, rec) {
    $("[data-hud]").innerHTML = "";
    $("[data-foot]").innerHTML = "";
    $("[data-sides]").hidden = true;
    $("[data-progress]").innerHTML = "";
    const all = summary.people.flatMap((p) => p.answers);
    const right = all.filter((a) => a.right).length;
    const stars = starsFor(right, all.length);
    const missed = missedOf(all);
    const ranked = rec.entry?.people || summary.people.map((p) => ({ ...p, points: p.score }));
    const solo = who.mode === "solo" || who.mode === "class";
    const me = solo ? summary.people[0] : null;
    const mine = me ? rec.byId[me.id] || (who.mode === "class" ? rec.cls : null) : null;
    const lost = opts.lives && s.lives <= 0 && !summary.finished;
    const title = lost ? "Out of hearts!" : stars === 3 ? "Perfect!" : stars === 2 ? "Great job!" : stars === 1 ? "Good effort!" : "Keep practising!";
    const podium = !solo ? podiumHtml(who.mode === "teams" ? summary.teams.map((t) => ({ name: t.name, points: t.score, badge: crestBadge(t, { cls: "lg" }), color: t.color })) : ranked.slice(0, 3).map((p) => ({ name: p.name, points: p.points, badge: avatarDisc(p.avatar, p.color, { cls: "lg" }), color: p.color }))) : "";
    const people = !solo ? `<div class="px-res-people">${ranked.map((p) => {
      const r = rec.byId[p.id];
      return `<div class="px-res-person"><span class="px-res-place">${p.place}</span>${avatarDisc(p.avatar, p.color)}<span class="px-res-pt"><b>${esc(p.name)}</b><small>${p.right}/${p.answered} right · ${p.points} points${p.bestStreak >= 3 ? ` · 🔥${p.bestStreak}` : ""}</small></span>
        ${r ? `<span class="px-res-xp">+${r.xp} XP${r.after.level > r.before.level ? ` · <b>Level ${r.after.level}!</b>` : ""}</span>` : ""}
        ${r?.unlocked.length ? `<span class="px-res-tro">${r.unlocked.map((t) => trophyBadge(t, { size: 30, title: TROPHIES[t].name })).join("")}</span>` : ""}</div>`;
    }).join("")}</div>` : "";
    const xpBlock = mine ? xpHtml(mine) : "";
    const troBlock = mine?.unlocked?.length ? `<div class="px-res-new"><h3>New trophies</h3><div class="px-res-trophies">${mine.unlocked.map((t, k) => `<div class="px-trophy" style="--i:${k}">${trophyBadge(t, { size: 64 })}<b>${esc(TROPHIES[t].name)}</b><small>${esc(TROPHIES[t].how)}</small></div>`).join("")}</div></div>` : "";
    const acc = all.length ? Math.round((right / all.length) * 100) : 0;
    $("[data-stage]").innerHTML = `<div class="px-results">
      <div class="px-res-head">
        <div class="px-stars" aria-label="${stars} of 3 stars">${[0, 1, 2].map((k) => `<span class="${k < stars ? "on" : ""}" style="--k:${k}">${starSvg(k < stars)}</span>`).join("")}</div>
        <h2>${esc(title)}</h2>
        <p>${right} of ${all.length} right <span class="px-res-acc">${acc}%</span>${summary.people[0] && solo ? ` · best streak ${summary.people[0].bestStreak}` : ""}</p>
        <div class="px-res-score"><small>Points</small><b data-final>0</b></div>
      </div>
      ${podium}${people}${xpBlock}${troBlock}
      ${missed.length ? `<div class="px-res-missed"><h3>Words to practise</h3><div class="px-chips">${missed.slice(0, 16).map((m) => `<span class="px-chip">${esc(m.english)}${m.missed > 1 ? `<small>×${m.missed}</small>` : ""}</span>`).join("")}</div></div>` : `<p class="px-res-clean">No missed words — every one was right!</p>`}
      <div class="px-res-acts">
        ${missed.length && o.onMissed ? `<button type="button" class="px-btn" data-missed>${icon("target", "i-sm")}Practise these ${missed.length === 1 ? "words" : `${Math.min(missed.length, 16)} words`}</button>` : ""}
        <button type="button" class="px-btn primary" data-again>${icon("rotate", "i-sm")}Play again</button>
        <button type="button" class="px-btn ghost" data-done>${icon("check", "i-sm")}Done</button>
      </div>
    </div>`;
    setPracticeUrgent(false);
    startPracticeMusic("celebrate");
    countUp($("[data-final]"), summary.people.reduce((t, p) => t + p.score, 0), 0, 1200);
    if (!solo) {
      duckPracticeMusic(2200, 0.2);
      sfx.drumroll?.({ gain: 0.65 });
      setTimeout(() => sfx[stars >= 2 ? "win" : "fanfare"]?.({ gain: 0.95 }), 1150);
    } else {
      duckPracticeMusic(1800, 0.25);
      sfx[stars >= 2 ? "win" : "reveal"]?.({ gain: 0.95 });
    }
    for (let k = 0; k < stars; k++) {
      setTimeout(() => sfx.star?.({ gain: 0.72, rate: 1 + k * 0.08 }), 320 + k * 240);
    }
    if (stars >= 2 || !solo) setTimeout(() => fx.confetti({ count: stars === 3 ? 220 : 140 }), 300);
    if (mine && mine.after.level > mine.before.level) setTimeout(() => { fx.cheer(`Level ${mine.after.level}!`, { color: "#a855f7", sub: mine.after.title }); sfx.fanfare?.({ gain: 0.75 }); }, 1400);
    else if (mine?.unlocked?.length) setTimeout(() => sfx.sparkle?.({ gain: 0.75 }), 1050);
    $("[data-done]").onclick = () => close();
    $("[data-again]").onclick = () => { close(); o.onAgain?.(); };
    $("[data-missed]")?.addEventListener("click", () => { close(); o.onMissed?.(missed.slice(0, 16).map((m) => m.english)); });
    setTimeout(() => $("[data-again]")?.focus({ preventScroll: true }), 100);
  }

  async function exit() {
    if (s.over || !s.log.length) { close(); return; }
    // Ask once: a round left half-way is still recorded (its answers count; no "finished" trophies).
    const box = document.createElement("div");
    box.className = "px-confirm";
    box.innerHTML = `<div class="px-confirm-card" role="alertdialog" aria-label="Stop practising?"><h3>Stop now?</h3><p>The ${s.log.length} answers so far are kept.</p>
      <div><button type="button" class="px-btn ghost" data-c="stay">Keep playing</button><button type="button" class="px-btn" data-c="results">See the results</button><button type="button" class="px-btn danger" data-c="quit">Stop</button></div></div>`;
    root.append(box);
    clearInterval(s.timer);
    box.querySelector("[data-c=stay]").focus();
    const choice = await new Promise((res) => {
      box.addEventListener("click", (e) => { const c = e.target.closest("[data-c]")?.dataset.c; if (c) res(c); else if (e.target === box) res("stay"); });
      box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); res("stay"); } });
    });
    box.remove();
    if (choice === "stay") { if (!s.waiting) startClockResume(); return; }
    clearTimeout(s.autoNext);
    s.screen?.destroy();
    finish();
    if (choice === "quit") close();
  }
  function startClockResume() {
    if (!s.total || s.left <= 0) return;
    const clock = $("[data-clock]");
    const draw = () => {
      $("[data-left]").textContent = String(Math.ceil(s.left));
      clock?.style.setProperty("--p", String(s.left / s.total));
      const urg = s.left <= 5;
      clock?.classList.toggle("urgent", urg);
      setPracticeUrgent(urg && s.left > 0);
    };
    draw();
    s.timer = setInterval(() => {
      s.left = Math.max(0, s.left - 0.25);
      draw();
      if (s.left <= 5 && s.left > 0 && Number.isInteger(s.left)) sfx.urgent?.({ gain: 0.72, rate: 1 + (5 - s.left) * 0.04 });
      if (s.left <= 0) { clearInterval(s.timer); s.screen?.stop(); }
    }, 250);
  }

  function close() {
    if (!session) return;
    clearInterval(s.timer);
    clearTimeout(s.autoNext);
    s.screen?.destroy();
    stopSpeaking();
    stopPracticeMusic(0.35);
    window.removeEventListener("keydown", onKey, true);
    if (document.fullscreenElement === root) document.exitFullscreen?.();
    root.classList.add("closing");
    setTimeout(() => root.remove(), reduced() ? 0 : 260);
    session = null;
    o.onClose?.();
  }

  // Go!
  (async () => {
    hud();
    startPracticeMusic("calm");
    const intro = who.mode === "solo" ? who.current().name : who.mode === "teams" ? `${who.teams().length} teams` : who.mode === "players" ? `${who.people().length} players` : "The whole class";
    await announce(root, { kicker: o.set.title || "Practice", title: "Let’s practise!", sub: `${esc(intro)} · ${s.queue.length} questions`, icon: "🎯", color: "#14b8a6", sfx, ms: 1500 });
    if (session !== s) return;
    await countdown(root, { sfx });
    if (session !== s) return;
    ask();
  })();
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function xpHtml(r) {
  const lv = r.after;
  const up = r.after.level > r.before.level;
  return `<div class="px-res-level${up ? " up" : ""}">
    <span class="px-lv-badge"><small>Level</small><b>${lv.level}</b></span>
    <span class="px-lv-t"><b>${esc(lv.title)}</b><small>+${r.xp} XP${up ? " · level up!" : ` · ${lv.need - lv.into} XP to level ${lv.level + 1}`}</small>
      <span class="px-lv-bar"><i style="--from:${up ? 0 : Math.max(0, (lv.into - r.xp) / lv.need)};--to:${lv.share}"></i></span></span>
  </div>`;
}
function podiumHtml(list) {
  const ranked = [...list].sort((a, b) => b.points - a.points).slice(0, 3);
  const order = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
  return `<div class="px-podium">${order.map((p) => {
    // Equal points share a place (and the taller step).
    const place = 1 + ranked.filter((x) => x.points > p.points).length;
    return `<div class="px-pod p${place}" style="--c:${p.color || "#14b8a6"}">${place === 1 ? crownSvg() : ""}${p.badge}<b>${esc(p.name)}</b><span>${p.points}</span><i>${place}</i></div>`;
  }).join("")}</div>`;
}

/* ── Who is playing: one child, children taking turns, teams or the class ── */
function buildWho(w = {}) {
  const mode = ["solo", "players", "teams", "class"].includes(w.mode) ? w.mode : "solo";
  const cls = w.cls || null;
  const chosen = new Set(presentIds(w, cls));
  let play;
  if (mode === "solo") {
    const p = cls?.players?.find((x) => x.id === w.soloId);
    const solo = p ? { ...p } : { id: "guest", name: "Guest", avatar: "🦉", color: "#14b8a6" };
    play = P.createPlay({ mode: "players", cls: { players: [solo] } });
    // The child's own animal and colour from their class (their place in the list, when they never chose one).
    if (p) Object.assign(play.players[0], playerLook(cls, p));
  } else if (mode === "class") {
    play = P.createPlay({ mode: "class" });
  } else {
    const absent = new Set((cls?.players || []).filter((p) => !chosen.has(p.id)).map((p) => p.id));
    // The same turn history as the Lingo Arcade: children who spoke least recently go first, and the starting team rotates.
    const fair = cls?.id ? { history: R.turnHistory(cls.id), onTurn: (id, at) => R.recordTurn(cls.id, id, at), startTeam: mode === "teams" ? R.nextStartTeam(cls.id) : 0 } : {};
    play = P.createPlay({ mode, cls, absent, teamCount: w.teamCount || cls?.teamCount || 2, teamNames: cls?.teamNames || [], ...fair });
    if (mode === "teams" && cls?.id) R.advanceStartTeam(cls.id);
  }
  const stats = new Map();
  const statOf = (id) => { if (!stats.has(id)) stats.set(id, { answers: [], score: 0, streak: 0, bestStreak: 0 }); return stats.get(id); };
  const curId = () => (play.mode === "class" ? "class" : play.player || play.players[0]?.id || "guest");
  const api = {
    mode: play.mode === "class" ? "class" : mode,
    cls,
    turns: play.mode !== "class" && (mode !== "solo") && play.players.length > 1,
    stat: () => statOf(curId()),
    current() {
      if (play.mode === "class") return { name: cls?.name || "Whole class", label: "Playing", badge: avatarDisc("⭐", "#fbbf24"), color: "#fbbf24" };
      const { side, player } = P.current(play);
      const p = player || play.players[0];
      const team = play.mode === "teams" ? side : null;
      return { name: p?.name || "Player", label: team ? team.name : mode === "solo" ? "Practising" : "Your turn", badge: avatarDisc(p?.emoji || "🦊", p?.color || "#14b8a6"), color: team?.color || p?.color || "#14b8a6", team: team?.name || "" };
    },
    award(points) { if (play.mode !== "class" && points) P.award(play, points); else if (points) play.classSide.score += points; },
    nextTurn() { if (play.mode !== "class" && mode !== "solo") P.nextTurn(play); },
    sides() {
      if (play.mode === "teams") return play.teams.map((t, i) => ({ key: `t${i}`, name: t.name, score: t.score, color: t.color, badge: crestBadge(t), up: i === play.team }));
      if (play.mode === "players" && mode !== "solo") return play.players.map((p) => ({ key: p.id, name: p.name, score: p.score, color: p.color, badge: avatarDisc(p.emoji, p.color), up: p.id === play.player }));
      return [];
    },
    sideEl(root) {
      const key = play.mode === "teams" ? `t${play.team}` : play.player;
      return key ? root.querySelector(`[data-side="${CSS.escape(key)}"]`) : null;
    },
    people() {
      if (play.mode === "class") return [{ id: "class", name: cls?.name || "Whole class", avatar: "⭐", color: "#fbbf24", team: null, ...statOf("class") }];
      return play.players.map((p) => ({ id: p.id, name: p.name, avatar: p.emoji, color: p.color, team: p.team, ...statOf(p.id) }));
    },
    teams: () => (play.mode === "teams" ? play.teams.map((t) => ({ name: t.name, score: t.score, emoji: t.emoji, color: t.color, shape: t.shape })) : []),
  };
  return api;
}
