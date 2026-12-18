/* Memory Match — numbered tiles; find each English word's partner. Teams keep their turn on a match. */
import { shuffle, maskWordInText } from "../deck.js";

const MODES = {
  emoji: { label: "Picture", partner: (w) => ({ main: w.emojis, sub: "", big: true }) },
  phrase: { label: "Sentence", partner: (w) => ({ main: w.maskedPhrase, sub: "" }) },
  greek: { label: "Greek", partner: (w) => ({ main: w.greek, sub: "", lang: "el" }) },
};

/** A short sentence with the word gapped: the collocation if it has the word, else the example. */
function gapPhrase(w) {
  const c = String(w.collocation || "");
  const fromColl = c && c.toLowerCase() !== w.english.toLowerCase() ? maskWordInText(c, w.english, "____") : null;
  const fromEx = String(w.example || "").length <= 70 ? maskWordInText(w.example, w.english, "____") : null;
  return fromColl || fromEx || "";
}

export default {
  id: "memory",
  title: "Memory Match",
  emoji: "🧩",
  description: "Call out two numbers, flip the tiles and find each word's matching meaning.",
  tags: ["Teams", "Memory", "Meaning"],
  minWords: 3,
  create(ctx) {
    const { stage, esc, svg, sfx, speak, teams, pic } = ctx;
    const available = (mode) => {
      // If two words have the same visible partner, neither a pupil nor a teacher
      // can tell which numbered tile the game considers correct. Use each clue once.
      const clues = new Set();
      return ctx.deck.filter(w => {
        const clue = mode === "greek" ? (ctx.greek() && w.greek) : mode === "emoji" ? pic(w.emojis) : gapPhrase(w);
        const key = String(clue || "").trim().replace(/\s+/g, " ").toLowerCase();
        if (!key || clues.has(key)) return false;
        clues.add(key);
        return true;
      });
    };
    const storedMode = localStorage.getItem("vm_mem_mode");
    let mode = Object.hasOwn(MODES, storedMode) ? storedMode : "emoji";
    const fallback = () => { if (available(mode).length < 3) mode = ["emoji", "phrase", "greek"].find((m) => available(m).length >= 3) || "emoji"; };
    fallback();
    const storedPairs = Number(localStorage.getItem("vm_mem_pairs"));
    let pairs = [3, 6, 8, 10].includes(storedPairs) ? storedPairs : 6;
    let tiles = [];
    let open = [];
    let lock = false;
    let moves = 0;
    let found = 0;
    let started = Date.now();
    let completed = null;
    let clock = null;

    let typed = "";
    let typedTimer = null;
    const pending = new Set();
    function later(fn, ms) { const id = setTimeout(() => { pending.delete(id); fn(); }, ms); pending.add(id); }
    function cancel() {
      pending.forEach(clearTimeout); pending.clear();
      clearTimeout(typedTimer); typed = "";
      clearInterval(clock);
    }

    function setup() {
      cancel();
      fallback();
      const pool = available(mode).map((w) => ({ ...w, maskedPhrase: gapPhrase(w) }));
      if (pool.length < 3) {
        tiles = []; open = []; lock = true; completed = null;
        ctx.setProgress("Choose a matching set");
        stage.innerHTML = '<div class="arc-empty">Memory Match needs three different clues of the same kind. Try Greek on, or choose words with three different pictures or sentences.</div>';
        return;
      }
      const n = Math.min(pairs, pool.length);
      const chosen = shuffle(pool).slice(0, n);
      tiles = shuffle(chosen.flatMap((w, k) => [
        { pair: k, kind: "word", word: w },
        { pair: k, kind: "meaning", word: w },
      ])).map((t, idx) => ({ ...t, n: idx + 1, state: "down" }));
      open = [];
      lock = false;
      moves = 0;
      found = 0;
      started = Date.now();
      completed = null;
      render();
    }

    function tileFace(t) {
      if (t.kind === "word") return `<span class="mm-en">${esc(t.word.english)}</span>`;
      const p = MODES[mode].partner(t.word);
      const main = mode === "emoji" ? pic(p.main) : esc(p.main || "");
      const sub = p.sub ? pic(p.sub) : "";
      return `<span class="mm-mean${p.big ? " big" : ""}" ${p.lang ? `lang="${p.lang}"` : ""}>${main}</span>${sub ? `<span class="mm-sub">${sub}</span>` : ""}`;
    }

    function render() {
      const cols = tiles.length <= 16 ? 4 : 5;
      const availableCount = available(mode).length;
      const sizes = [3, 6, 8, 10].filter((n, i, all) => i === 0 || availableCount > all[i - 1]);
      stage.innerHTML = `
        <div class="mm">
          <div class="mm-bar">
            <span class="mm-label">Match words with</span><div class="arc-seg sm" id="mmMode">${Object.entries(MODES).map(([k, m]) => `<button type="button" data-mode="${k}" class="${k === mode ? "on" : ""}${k === "greek" ? " gk" : ""}" ${available(k).length < 3 ? "disabled" : ""}>${m.label}</button>`).join("")}</div>
            <div class="arc-seg sm" id="mmPairs">${sizes.map((n) => `<button type="button" data-pairs="${n}" class="${Math.min(n, availableCount) === tiles.length / 2 ? "on" : ""}">${2 * Math.min(n, availableCount)} tiles</button>`).join("")}</div>
            <span class="mm-turn" id="mmTurn"></span>
          </div>
          <div class="mm-coach"><p id="mmCoach" role="status">Pick a tile to turn it over.</p><progress value="0" max="${tiles.length / 2}" aria-label="Matching pairs found"></progress></div>
          <div class="mm-grid" style="--cols:${cols}">
            ${tiles.map((t, idx) => `
              <button type="button" class="mm-tile ${t.kind}" data-idx="${idx}" style="--i:${idx};--dx:${(idx % cols) - (cols - 1) / 2};--dy:${Math.floor(idx / cols) - (Math.ceil(tiles.length / cols) - 1) / 2}" aria-label="Tile ${t.n}">
                <span class="mm-inner">
                  <span class="mm-back"><b>${t.n}</b></span>
                  <span class="mm-front" aria-hidden="true">${tileFace(t)}<small class="mm-checked">✓</small></span>
                </span>
              </button>`).join("")}
          </div>
          <div id="mmFoot"></div>
        </div>`;
      updateBar();
      clearInterval(clock);
      clock = setInterval(updateBar, 1000);
    }

    function updateBar() {
      const meter = stage.querySelector(".mm-coach progress");
      if (meter) meter.value = found;
      const secs = Math.round((Date.now() - started) / 1000);
      ctx.setProgress(`${found > 0 && found === tiles.length / 2 - 1 ? "Final pair · " : ""}<b>${found}</b> / ${tiles.length / 2} pairs · ${moves} ${moves === 1 ? "move" : "moves"} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`);
      const turn = stage.querySelector("#mmTurn");
      if (turn) turn.innerHTML = teams.solo ? "" : `<span class="mm-who" style="--team:${teams.active().color}">Turn: ${teams.turnHtml()}</span>`;
    }

    function coach(text) { stage.querySelector("#mmCoach").textContent = text; }

    function finishMatch() {
      if (!completed) return;
      const result = completed;
      completed = null;
      ctx.finish(result);
    }

    function flipTile(idx) {
      const t = tiles[idx];
      if (lock || !t || t.state !== "down") return;
      t.state = "up";
      const el = stage.querySelector(`[data-idx="${idx}"]`);
      el.classList.add("up");
      el.setAttribute("aria-label", `Tile ${t.n}: ${t.kind === "word" ? t.word.english : el.querySelector(".mm-mean")?.textContent?.trim() || t.word.emojis}`);
      sfx.flip();
      if (t.kind === "word") speak(t.word.english);
      open.push(idx);
      if (open.length < 2) { coach(`Tile ${t.n} is up. Pick its match.`); return; }
      moves++;
      const [a, b] = open.map((k) => tiles[k]);
      lock = true;
      if (a.pair === b.pair) {
        later(() => {
          [a, b].forEach((x) => { x.state = "done"; });
          open.forEach((k) => {
            const n = stage.querySelector(`[data-idx="${k}"]`);
            n.classList.add("done");
            n.setAttribute("aria-disabled", "true");
            n.setAttribute("aria-label", n.getAttribute("aria-label") + " — matched");
            n.style.setProperty("--team", teams.active().color);
          });
          sfx.match();
          open.forEach((k) => ctx.fx.sparks(stage.querySelector(`[data-idx="${k}"]`), { count: 16, color: teams.active().color }));
          teams.award(10, { from: el });
          found++;
          open = [];
          lock = false;
          updateBar();
          if (found === tiles.length / 2) {
            lock = true;
            clearInterval(clock);
            teams.done();
            const secs = Math.round((Date.now() - started) / 1000);
            completed = {
              title: "All pairs found!",
              stats: [{ value: moves, label: "moves" }, { value: `${secs}s`, label: "time" }],
            };
            coach("All pairs found! Read the words together before revealing results.");
            stage.querySelector("#mmFoot").innerHTML = '<button type="button" class="arc-btn primary" data-mm-finish>Reveal results</button>';
            stage.querySelector("[data-mm-finish]").focus();
          } else coach(found + 1 === tiles.length / 2 ? "Final pair! Name the word before you flip." : "A match! Pick another tile.");
        }, 380);
      } else {
        later(() => {
          open.forEach((k) => stage.querySelector(`[data-idx="${k}"]`)?.classList.add("nope"));
          coach("Not a match. Try to remember those tiles.");
          sfx.wrong();
        }, 450);
        later(() => {
          open.forEach((k) => {
            tiles[k].state = "down";
            const n = stage.querySelector(`[data-idx="${k}"]`);
            n?.classList.remove("up", "nope");
            n?.setAttribute("aria-label", `Tile ${tiles[k].n}`);
          });
          open = [];
          lock = false;
          teams.nextTurn();
          coach("Pick a tile to start the next turn.");
          updateBar();
        }, 1350);
      }
    }

    stage.addEventListener("click", (e) => {
      if (e.target.closest("[data-mm-finish]")) { finishMatch(); return; }
      const tile = e.target.closest("[data-idx]");
      if (tile) { flipTile(Number(tile.dataset.idx)); return; }
      const m = e.target.closest("[data-mode]");
      if (m && !m.disabled && m.dataset.mode !== mode) {
        mode = m.dataset.mode;
        localStorage.setItem("vm_mem_mode", mode);
        setup();
      }
      const p = e.target.closest("[data-pairs]");
      if (p && !p.disabled && Number(p.dataset.pairs) !== pairs) {
        pairs = Number(p.dataset.pairs);
        localStorage.setItem("vm_mem_pairs", String(pairs));
        setup();
      }
    });

    setup();
    return {
      canChooseTurn: () => !!tiles.length && !lock && open.length === 0 && found < tiles.length / 2,
      onTurn: () => updateBar(),
      onKey(e) {
        // Type a tile number (e.g. 1 then 2 for tile 12).
        if (e.key === "Enter" && completed) { e.preventDefault(); finishMatch(); }
        else if (/^\d$/.test(e.key)) {
          typed += e.key;
          clearTimeout(typedTimer);
          const commit = () => {
            const n = Number(typed);
            typed = "";
            const idx = tiles.findIndex((t) => t.n === n);
            if (idx >= 0) flipTile(idx);
          };
          if (Number(typed) * 10 > tiles.length) commit();
          else typedTimer = setTimeout(commit, 650);
        }
      },
      onGreek() {
        // Greek pairs only exist while Greek is on; otherwise fall back to pictures or sentences.
        if (!tiles.length || (mode === "greek" && !ctx.greek())) { setup(); return; }
        stage.querySelectorAll("[data-mode]").forEach((b) => { b.disabled = available(b.dataset.mode).length < 3; });
      },
      destroy: cancel,
    };
  },
};
