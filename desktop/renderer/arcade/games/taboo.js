/* Hot Seat — one student faces away; the team describes words without the forbidden ones. Timed rounds. */
import { buildTabooCard, shuffle, typeName } from "../deck.js";

export default {
  id: "taboo",
  title: "Hot Seat",
  emoji: "🔥",
  description: "One student faces away from the board; the team describes words without saying the forbidden ones.",
  tags: ["Teams", "Speaking", "Timed"],
  minWords: 3,
  create(ctx) {
    const { stage, esc, svg, sfx, teams, pic, fx } = ctx;
    let seconds = Number(localStorage.getItem("vm_taboo_secs") || 60);
    let queue = shuffle(ctx.deck);
    let card = null;
    let left = seconds;
    let tick = null;
    let paused = false;
    let teacherOverlay = false;
    let totalGot = 0, totalSkipped = 0;
    let round = { got: [], skipped: [] };
    let roundNo = 0;
    // Teams: two rounds each. Players: each child once in the hot seat (up to 12 rounds).
    const totalRounds = () => (teams.mode === "players" ? Math.min(12, teams.teams.length) : Math.max(1, teams.teams.length) * 2);
    let pending = null;
    let disposed = false;
    let lastWord = "";
    const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

    function drawCard() {
      if (!queue.length) {
        queue = shuffle(ctx.deck);
        const other = queue.findIndex((w) => w.english !== lastWord);
        if (other > 0) [queue[0], queue[other]] = [queue[other], queue[0]];
      }
      card = buildTabooCard(queue.shift(), ctx.fullDeck);
      lastWord = card.english;
    }

    const finalRound = () => roundNo + 1 === totalRounds();
    function stakes() {
      if (teams.solo) return "Make every word count";
      const team = teams.active();
      const others = teams.teams.filter((side) => side !== team);
      if (!others.length) return "Make every word count";
      const gap = Math.max(...others.map((side) => side.score)) - team.score;
      return gap > 0 ? `${gap} ${gap === 1 ? "word" : "words"} to tie the lead` : gap === 0 ? "Level on points" : "You're defending the lead";
    }

    function lobby() {
      clearInterval(tick);
      const team = teams.active();
      ctx.setProgress(`Round <b>${roundNo + 1}</b> / ${totalRounds()}`);
      stage.innerHTML = `
        <div class="ts-lobby">
          ${finalRound() ? `<span class="arc-stakes ts-stakes" data-stakes>Final turn · <b>${stakes()}</b></span>` : ""}
          <div class="ts-seat" style="--team:${team.color}">
            <span class="ts-emoji">${teams.solo ? "🪑" : teams.player() ? teams.badge(teams.player(), { cls: "xl" }) : teams.badge(team, { cls: "xl" })}</span>
            <h2>${teams.solo ? "Who's in the hot seat?" : teams.player() ? `${teams.turnHtml()}<span class="ts-up">you're in the hot seat!</span>` : `${esc(team.name)}, you're up!`}</h2>
            <p>${teams.player() ? `${esc(teams.player().name)} sits with their back to the board. ${teams.mode === "teams" ? "Their team" : "Everyone else"} describes each word — in English, without the forbidden words.` : "One student sits with their back to the board. Everyone else describes each word — in English, without the forbidden words."}</p>
          </div>
          <div class="ts-settings">
            <span class="ts-label">${svg("timer", "i-sm")}Round length</span>
            <div class="arc-seg" id="tsSecs">${[45, 60, 90, 120].map((s) => `<button type="button" data-secs="${s}" class="${s === seconds ? "on" : ""}">${s}s</button>`).join("")}</div>
          </div>
          <button type="button" class="arc-btn primary xl" data-start>${svg("play", "i-sm")}Start the clock <kbd>Space</kbd></button>
        </div>`;
    }

    let starting = false;
    /** 3 · 2 · 1 · Go!, then the clock starts. */
    async function countIn() {
      if (starting) return;
      starting = true;
      stage.querySelector(".ts-lobby")?.classList.add("leaving");
      await fx.countdown({ go: "Describe!" });
      starting = false;
      if (!disposed && stage.isConnected) startRound();
    }

    function startRound() {
      round = { got: [], skipped: [] };
      left = seconds;
      paused = false;
      drawCard();
      renderPlay();
      sfx.whoosh();
      tick = setInterval(() => {
        if (paused || teacherOverlay) return;
        left--;
        updateClock();
        if (left <= 5 && left > 0) sfx.urgent();
        else if (left <= 15 && left > 5) sfx.tick();
        if (left <= 0) endRound();
      }, 1000);
    }

    function renderPlay() {
      const team = teams.active();
      stage.innerHTML = `
        <div class="ts-play${finalRound() ? " ts-final" : ""}" style="--team:${team.color}">
          ${finalRound() ? `<span class="arc-stakes ts-stakes" data-stakes>Final turn · <b>${stakes()}</b></span>` : ""}
          <div class="ts-side">
            <div class="ts-clock" id="tsClock">
              <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><circle class="prog" cx="60" cy="60" r="52"/></svg>
              <b id="tsLeft">${left}</b><small>seconds</small>
            </div>
            <div class="ts-tally"><span>${svg("check", "i-sm")}<b id="tsGot">${round.got.length}</b> got</span><span>${svg("skip", "i-sm")}<b id="tsSkip">${round.skipped.length}</b> skipped</span></div>
            <button type="button" class="arc-btn ghost sm" data-pause>${svg(paused ? "play" : "pause", "i-sm")}${paused ? "Resume" : "Pause"}</button>
          </div>
          <div class="ts-card" id="tsCard">${cardInner()}</div>
          <span class="ts-paused-label" role="status">Clock paused</span>
          <div class="ts-buttons">
            <button type="button" class="arc-btn know xl" data-got>${svg("check")}Got it! <kbd>→</kbd></button>
            <button type="button" class="arc-btn ghost" data-skip>${svg("skip", "i-sm")}Skip <kbd>←</kbd></button>
          </div>
        </div>`;
      updateClock();
    }

    function cardInner() {
      return `
        <span class="ts-describe">Describe…</span>
        <div class="ts-word">${esc(card.english)}</div>
        <div class="ts-sub">${card.type ? `<span>${esc(typeName(card.type))}</span>` : ""}${pic(card.emojis) ? `<span class="ts-pic">${pic(card.emojis)}</span>` : ""}
          ${card.greek ? `<span class="ts-greek gk" lang="el">${esc(card.greek)}</span>` : ""}</div>
        <div class="ts-forbid">
          <span class="ts-forbid-label">${svg("x", "i-xs")}Don't say</span>
          ${card.forbiddenWords.map((f) => `<span class="ts-no">${esc(f)}</span>`).join("")}
        </div>`;
    }

    function updateClock() {
      const prog = stage.querySelector("#tsClock .prog");
      if (!prog) return;
      prog.style.strokeDashoffset = String(326.7 * (1 - left / seconds));
      stage.querySelector("#tsLeft").textContent = left;
      const c = stage.querySelector("#tsClock");
      c.classList.toggle("warn", left <= 15);
      c.classList.toggle("danger", left <= 5);
    }

    function nextCard(kind) {
      if (!card || left <= 0 || paused || pending !== null || disposed) return;
      const el = stage.querySelector("#tsCard");
      if (kind === "got") {
        round.got.push(card.english);
        teams.award(1, { from: el });
        refreshStakes();
        sfx.correct();
        fx.sparks(el, { count: 20, color: "#34d399" });
      } else {
        round.skipped.push(card.english);
        sfx.pop();
      }
      el.classList.remove("in");
      // Wait for this card's own animation, not a wall-clock timeout. A slow projector can
      // still be painting its first frame at 220ms; a cancelled animation must not redraw a dead round.
      const exit = !still() && el.animate ? el.animate([
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: kind === "got" ? "translateY(-40px) scale(.95)" : "translateX(-60px) rotate(-4deg)" },
      ], { duration: 220, easing: "ease-out", fill: "forwards" }) : null;
      const token = { exit };
      pending = token;
      const advance = () => {
        if (pending !== token) return;
        pending = null;
        if (!card || disposed || !el.isConnected) return;
        drawCard();
        // New element per word: an entrance can never override the next exit, even after rapid skips.
        const next = document.createElement("div");
        next.className = "ts-card in";
        next.id = "tsCard";
        next.innerHTML = cardInner();
        el.replaceWith(next);
        stage.querySelector("#tsGot").textContent = round.got.length;
        stage.querySelector("#tsSkip").textContent = round.skipped.length;
      };
      if (exit) exit.finished.then(advance, () => {});
      else queueMicrotask(advance);
    }

    function endRound() {
      clearInterval(tick);
      pending?.exit?.cancel();
      pending = null;
      teams.done(); // whoever sat in the hot seat has had their turn (the next game starts with someone else)
      sfx.buzzer();
      const got = round.got.length;
      totalGot += got;
      totalSkipped += round.skipped.length;
      fx.announce({ kicker: teams.solo ? "The class got" : `${teams.active().name} got`, title: "Time's up!", sub: `<span><b>${got}</b> ${got === 1 ? "word" : "words"}</span>`, icon: `<span class="sx-ann-emoji">⏰</span>`, color: "#ff5e7a", ms: 1500 });
      const team = teams.active();
      roundNo++;
      const last = roundNo >= totalRounds();
      stage.innerHTML = `
        <div class="ts-summary" style="--team:${team.color}">
          <span class="arc-stakes ts-stakes">${last ? "Final turn complete" : `Round ${roundNo} complete`}</span>
          <h2>Time's up!</h2>
          <p class="ts-big"><b>${round.got.length}</b> ${round.got.length === 1 ? "word" : "words"} for ${esc(teams.solo ? "the class" : team.name)}</p>
          <div class="ts-lists">
            <div><h4>${svg("check", "i-sm")}Got it</h4>${round.got.map((w) => `<span class="ok">${esc(w)}</span>`).join("") || "<em>—</em>"}</div>
            <div><h4>${svg("skip", "i-sm")}Skipped</h4>${round.skipped.map((w) => `<span>${esc(w)}</span>`).join("") || "<em>—</em>"}</div>
          </div>
          <button type="button" class="arc-btn primary xl" data-continue>${last ? "See the winners" : teams.solo ? "Next round" : "Next team"}${svg("arrow-right", "i-sm")}</button>
        </div>`;
      if (round.got.length >= 3) ctx.confetti({ count: 100 });
      card = null;
    }

    function cont() {
      if (roundNo >= totalRounds()) { ctx.finish({ title: "Great describing!", stats: [{ value: totalGot, label: "words guessed" }, { value: totalSkipped, label: "words skipped" }] }); return; }
      teams.nextTurn();
      lobby();
    }

    function refreshStakes() {
      const current = stage.querySelector("[data-stakes] b");
      if (current) current.textContent = stakes();
    }

    function togglePause() {
      if (!card) return;
      paused = !paused;
      // Keep the card node alive if a transition is already in flight.
      stage.querySelector(".ts-play")?.classList.toggle("paused", paused);
      const button = stage.querySelector("[data-pause]");
      if (button) button.innerHTML = svg(paused ? "play" : "pause", "i-sm") + (paused ? "Resume" : "Pause");
    }

    stage.addEventListener("click", (e) => {
      const s = e.target.closest("[data-secs]");
      if (s) {
        seconds = Number(s.dataset.secs);
        localStorage.setItem("vm_taboo_secs", String(seconds));
        stage.querySelectorAll("[data-secs]").forEach((b) => b.classList.toggle("on", b === s));
        sfx.tap();
      }
      if (e.target.closest("[data-start]")) countIn();
      if (e.target.closest("[data-got]")) nextCard("got");
      if (e.target.closest("[data-skip]")) nextCard("skip");
      if (e.target.closest("[data-pause]")) togglePause();
      if (e.target.closest("[data-continue]")) cont();
    });

    lobby();

    return {
      onScoreChange: refreshStakes,
      onTeacherOverlay(open) { teacherOverlay = open; stage.querySelector(".ts-play")?.classList.toggle("teacher-paused", open); },
      canChooseTurn() { return !starting && !!stage.querySelector("[data-start]"); },
      onTurn() { if (!starting && stage.querySelector("[data-start]")) lobby(); },
      onKey(e) {
        const inRound = !!card && !!stage.querySelector(".ts-play");
        if (inRound && !e.repeat && !(e.target?.closest?.("[data-pause]") && (e.key === " " || e.key === "Enter"))) {
          if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); nextCard("got"); }
          else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "s") { e.preventDefault(); nextCard("skip"); }
          else if (e.key === " ") { e.preventDefault(); togglePause(); }
        } else if (!inRound && !e.repeat && (e.key === " " || e.key === "Enter")) {
          e.preventDefault();
          if (stage.querySelector("[data-start]")) countIn();
          else if (stage.querySelector("[data-continue]")) cont();
        }
      },
      destroy() { disposed = true; clearInterval(tick); pending?.exit?.cancel(); pending = null; },
    };
  },
};
