/* Spell Bee — hear it, see the clue, build the word from letter tiles (or type it). */
import { shuffle, maskWordInText, typeName } from "../deck.js";
import { isLetter, spellingRounds, starterLetters, keepCorrect } from "./spelling-coach.js";

export default {
  id: "spelling",
  title: "Spell Bee",
  emoji: "🐝",
  description: "Listen, read the clue and build the word from jumbled letter tiles — or type it.",
  tags: ["Teams", "Spelling", "Listening"],
  minWords: 1,
  create(ctx) {
    const { stage, esc, svg, sfx, speak, teams, pic, fx } = ctx;
    const rounds = spellingRounds(ctx.deck);
    let r = 0;
    let slots = [];
    let tiles = [];
    let hints = 0;
    let misses = 0;
    let solved = false;
    let correctCount = 0;
    const review = [];
    let guided = true;
    let touched = false;
    let sayTimer;

    if (!rounds.length) {
      stage.innerHTML = '<div class="arc-empty">Choose at least one word with English letters for Spell Bee.</div>';
      return {};
    }
    function feedback(text) { stage.querySelector("#spCoach").textContent = text; }

    function startRound() {
      const w = rounds[r];
      const chars = [...w.english];
      slots = chars.map((ch) => ({ ch, fixed: !isLetter(ch), value: isLetter(ch) ? "" : ch, tile: null, hinted: false }));
      const starters = starterLetters(w.english, r, guided);
      for (const k of starters) { slots[k].value = chars[k].toLowerCase(); slots[k].hinted = true; }
      let letters = chars.filter((ch, k) => isLetter(ch) && !starters.has(k)).map(ch => ch.toLowerCase());
      // Make sure the scramble isn't accidentally the answer.
      let mixed = shuffle(letters);
      for (let k = 0; k < 6 && letters.length > 2 && mixed.join("") === letters.join(""); k++) mixed = shuffle(letters);
      tiles = mixed.map((ch, id) => ({ id, ch, used: false }));
      hints = 0;
      misses = 0;
      solved = false;
      touched = false;
      render();
      clearTimeout(sayTimer);
      sayTimer = setTimeout(() => { if (!solved) speak(w.english); }, 350);
    }

    function clueHtml(w) {
      // Clues that work without Greek: the picture, then a short gapped sentence; Greek only when it's on.
      const coll = w.collocation && w.collocation.toLowerCase() !== w.english.toLowerCase() ? maskWordInText(w.collocation, w.english, "_____") : null;
      const phrase = coll || (String(w.example || "").length <= 90 ? maskWordInText(w.example, w.english, "_____") : null);
      const picture = pic(w.emojis);
      return `
        ${picture ? `<div class="sp-emoji">${picture}</div>` : ""}
        ${phrase ? `<div class="sp-phrase">“${esc(phrase)}”</div>` : ""}
        ${w.greek ? `<div class="sp-greek gk" lang="el">${esc(w.greek)}</div>` : ""}
        <div class="sp-meta">${w.type ? `<span>${esc(typeName(w.type))}</span>` : ""}<span>${[...w.english].filter(isLetter).length} letters</span>
          <button type="button" class="sp-hear" data-hear>${svg("volume", "i-sm")}<span>Hear it</span></button></div>`;
    }

    function render() {
      const w = rounds[r];
      ctx.setProgress(`${r === rounds.length - 1 ? "Final word" : "Word"} <b>${r + 1}</b> / ${rounds.length} · ${correctCount} correct`);
      stage.innerHTML = `
        <div class="spell${r + 1 === rounds.length ? " sp-final" : ""}">
          <div class="sp-round-head"><span>${r + 1 === rounds.length ? "Final word" : `Word ${r + 1} of ${rounds.length}`}</span><progress max="${rounds.length}" value="${r}" aria-label="Words completed"></progress></div>
          ${teams.solo ? "" : `<div class="turn-banner" style="--team:${teams.active().color}">${teams.turnHtml()}<span>spell it!</span></div>`}
          <div class="arc-seg sm" aria-label="Spelling support">
            ${[["guided","Guided"],["challenge","Challenge"]].map(([key,title]) => `<button type="button" data-sp-mode="${key}" aria-pressed="${guided === (key === "guided")}" class="${guided === (key === "guided") ? "on" : ""}">${title}</button>`).join("")}
          </div>
          <div class="sp-clue" style="--n:${r}">
            ${clueHtml(w)}
          </div>
          <div class="sp-slots deal" id="spSlots">${slotHtml()}</div>
          <div class="sp-tiles deal" id="spTiles">${tileHtml()}</div>
          <div id="spCoach" role="status">${guided ? "Build the missing letters. Use Hint if you get stuck." : "Build the whole word from the tiles."}</div>
          <div class="sp-actions">
            <button type="button" class="arc-btn ghost" data-act="hint">${svg("bulb", "i-sm")}Hint: one letter</button>
            <button type="button" class="arc-btn ghost" data-act="clear">${svg("eraser", "i-sm")}Clear</button>
            <button type="button" class="arc-btn ghost" data-act="skip">${svg("skip", "i-sm")}Show answer</button>
          </div>
        </div>`;
    }

    const slotHtml = () => {
      // Group slots by word so long phrases wrap between words, never mid-word.
      const words = [];
      let cur = [];
      slots.forEach((s, k) => {
        if (s.ch === " ") { words.push(cur); cur = []; return; }
        cur.push([s, k]);
      });
      words.push(cur);
      return words.map((group) => `<span class="sp-wordgroup" style="--letters:${group.length || 1}">${group.map(([s, k]) => `<span class="sp-slot${s.fixed ? " fixed" : ""}${s.value ? " filled" : ""}${s.hinted ? " hinted" : ""}" data-slot="${k}" style="--i:${k}">${esc(s.value)}</span>`).join("")}</span>`).join("");
    };
    const tileHtml = () => tiles.map((t, k) => `<button type="button" class="sp-tile${t.used ? " used" : ""}" data-tile="${t.id}" style="--i:${k}" ${t.used ? "disabled" : ""}>${esc(t.ch)}</button>`).join("");

    function refresh() {
      // Only a new word deals its letters in; later redraws must not replay the deal.
      stage.querySelector("#spSlots").classList.remove("deal");
      stage.querySelector("#spTiles").classList.remove("deal");
      stage.querySelector("#spSlots").innerHTML = slotHtml();
      stage.querySelector("#spTiles").innerHTML = tileHtml();
    }

    const nextEmpty = () => slots.findIndex((s) => !s.fixed && !s.value);

    function place(tile) {
      if (solved || !tile || tile.used) return;
      const k = nextEmpty();
      if (k < 0) return;
      lockMode();
      slots[k].value = tile.ch;
      slots[k].tile = tile.id;
      tile.used = true;
      sfx.tap();
      refresh();
      stage.querySelector(`[data-slot="${k}"]`)?.classList.add("new");
      if (nextEmpty() < 0) check();
    }

    function typeLetter(ch) {
      const tile = tiles.find((t) => !t.used && t.ch === ch.toLowerCase());
      if (tile) place(tile);
      else {
        const box = stage.querySelector("#spTiles");
        box?.classList.remove("shake");
        void box?.offsetWidth;
        box?.classList.add("shake");
      }
    }

    function backspace() {
      if (solved) return;
      for (let k = slots.length - 1; k >= 0; k--) {
        const s = slots[k];
        if (!s.fixed && s.value && !s.hinted) {
          const t = tiles.find((x) => x.id === s.tile);
          if (t) t.used = false;
          s.value = "";
          s.tile = null;
          refresh();
          return;
        }
      }
    }

    function lockMode() {
      if (touched) return;
      touched = true;
      stage.querySelectorAll("[data-sp-mode]").forEach(b => { b.disabled = true; });
    }

    function clearAll() {
      if (solved) return;
      slots.forEach((s) => {
        if (!s.fixed && !s.hinted && s.value) {
          const t = tiles.find((x) => x.id === s.tile);
          if (t) t.used = false;
          s.value = "";
          s.tile = null;
        }
      });
      refresh();
    }

    function hint() {
      if (solved) return;
      // Fix the first wrong-or-empty letter with the right one.
      const k = slots.findIndex((s) => !s.fixed && s.value.toLowerCase() !== s.ch.toLowerCase());
      if (k < 0) return;
      const s = slots[k];
      if (s.value) {
        const t = tiles.find((x) => x.id === s.tile);
        if (t) t.used = false;
      }
      let tile = tiles.find((t) => !t.used && t.ch === s.ch.toLowerCase());
      if (!tile) {
        // The right letter is sitting in a later slot — take it back from there.
        const other = slots.findIndex((o, j) => j !== k && !o.fixed && !o.hinted && o.value.toLowerCase() === s.ch.toLowerCase());
        if (other >= 0) {
          tile = tiles.find((t) => t.id === slots[other].tile);
          slots[other].value = "";
          slots[other].tile = null;
        }
      }
      if (!tile) return;
      tile.used = true;
      s.value = tile.ch;
      s.tile = tile.id;
      s.hinted = true;
      hints++;
      lockMode();
      feedback("One letter is in place. Build the rest.");
      sfx.pop();
      refresh();
      if (nextEmpty() < 0) check();
    }

    function check() {
      const w = rounds[r];
      const guess = slots.map((s) => s.value).join("").toLowerCase();
      const slotsEl = stage.querySelector("#spSlots");
      if (guess === w.english.toLowerCase()) {
        solved = true;
        correctCount++;
        slotsEl.classList.add("win");
        sfx.correct();
        const pts = Math.max(2, 10 - hints * 3 - misses * 2);
        teams.award(pts, { from: slotsEl });
        ctx.confetti({ count: 70, originY: 0.45 });
        fx.sparks(slotsEl, { count: 28, spread: 1.6, color: "#34d399" });
        speak(w.english);
        endWord(`Correct! ${w.english}.`);
      } else {
        misses++;
        sfx.wrong();
        const kept = keepCorrect(slots, tiles);
        refresh();
        feedback(kept ? "Keep the correct letters. Try the remaining tiles." : "Try those letters in a different order, or take a hint.");
      }
    }

    function reveal() {
      if (solved) return;
      solved = true;
      slots.forEach((s) => { s.value = s.ch; });
      tiles.forEach((t) => { t.used = true; });
      refresh();
      stage.querySelector("#spSlots").classList.add("revealed");
      review.push(rounds[r].english);
      sfx.pop();
      speak(rounds[r].english);
      endWord(`Read it together: ${rounds[r].english}.`);
    }

    function endWord(message) {
      lockMode();
      clearTimeout(sayTimer);
      feedback(message);
      stage.querySelector("progress").value = r + 1;
      stage.querySelector(".sp-actions").innerHTML = `<button type="button" class="arc-btn primary" data-act="next">${r + 1 === rounds.length ? "Reveal results" : "Next word"} ${svg("arrow-right", "i-sm")}</button>`;
      stage.querySelector('[data-act="next"]').focus();
    }

    function next() {
      if (!solved || r >= rounds.length) return;
      if (r + 1 < rounds.length) teams.nextTurn(); else teams.done();
      r++;
      if (r >= rounds.length) {
        ctx.finish({
          title: correctCount === rounds.length ? "Spelling champions!" : "Spelling round complete!",
          subtitle: review.length ? `Practise again: ${review.join(", ")}` : "Every word spelled correctly.",
          stats: [{ value: `${correctCount}/${rounds.length}`, label: "spelled right" }, { value: review.length, label: "reviewed together" }],
        });
        return;
      }
      sfx.whoosh();
      startRound();
    }

    stage.addEventListener("click", (e) => {
      const mode = e.target.closest("[data-sp-mode]");
      if (mode && !touched && !solved && (mode.dataset.spMode === "guided") !== guided) {
        guided = mode.dataset.spMode === "guided";
        startRound();
        return;
      }
      const t = e.target.closest("[data-tile]");
      if (t) { place(tiles.find((x) => x.id === Number(t.dataset.tile))); return; }
      const s = e.target.closest("[data-slot]");
      if (s && !solved) {
        // Tapping a filled slot sends its letter back.
        const slot = slots[Number(s.dataset.slot)];
        if (slot && !slot.fixed && slot.value && !slot.hinted) {
          const tile = tiles.find((x) => x.id === slot.tile);
          if (tile) tile.used = false;
          slot.value = "";
          slot.tile = null;
          refresh();
        }
        return;
      }
      if (e.target.closest("[data-hear]")) speak(rounds[r].english, { force: true, rate: 0.8 });
      const a = e.target.closest("[data-act]");
      if (a?.dataset.act === "next") { next(); return; }
      if (a?.dataset.act === "hint") hint();
      if (a?.dataset.act === "clear") clearAll();
      if (a?.dataset.act === "skip") reveal();
    });

    startRound();

    return {
      canChooseTurn: () => !touched && !solved,
      onTurn() {
        const b = stage.querySelector(".turn-banner");
        if (b) { b.style.setProperty("--team", teams.active().color); b.innerHTML = `${teams.turnHtml()}<span>spell it!</span>`; }
      },
      capturesLetters: true, // typing a "g" spells, it does not toggle Greek
      onKey(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === " " && document.activeElement?.closest(".spell button")) return;
        if (/^[a-z]$/i.test(e.key)) { e.preventDefault(); typeLetter(e.key); }
        else if (e.key === "Backspace") { e.preventDefault(); backspace(); }
        else if (e.key === "Enter" && solved) { e.preventDefault(); next(); }
        else if (e.key === "?") hint();
        else if (e.key === " ") { e.preventDefault(); speak(rounds[r].english, { force: true, rate: 0.8 }); }
      },
      destroy() { clearTimeout(sayTimer); },
    };
  },
};
