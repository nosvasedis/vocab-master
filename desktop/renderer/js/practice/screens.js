/* Practice — one screen per kind of question (choice, letters, tiles, sentence order, matching, baskets, memory,
 * word rain, lightning round, balloon rescue, spot the mistake). The player (play.js) mounts a screen for each
 * question; the screen calls done(result) once, after it has shown what was right:
 *   result = { right, share (0–1, the part right), words: [{ english, right }], hinted, almost, given, correct }.
 * A screen returns { hint(): boolean, key(e): boolean, stop(): void (time is up), destroy() }. */
import { esc } from "../html.js";
import { checkTyped, norm } from "../../studio/practice/score.js";
import { balloonSvg, rainSceneSvg, dropSvg, basketSvg } from "./art.js";

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const QWERTY = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const isLetter = (c) => /[a-z]/i.test(c);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** Font-scaling class so long words/phrases never break mid-word or truncate. */
const lenClass = (text) => {
  const s = String(text || "").trim();
  const longestWord = s.split(/[\s-]+/).reduce((m, w) => Math.max(m, w.length), 0);
  if (s.length > 22 || longestWord >= 15) return " len-xl";
  if (s.length > 15 || longestWord >= 12) return " len-lg";
  if (s.length > 11 || longestWord >= 9) return " len-md";
  return "";
};
const boxScaleClass = (chars) => {
  const n = chars.length;
  const maxRun = chars.join("").split(/[\s-]+/).reduce((m, w) => Math.max(m, w.length), 0);
  if (n > 15 || maxRun > 13) return " xlong";
  if (n > 10 || maxRun > 9) return " long";
  return "";
};
/** Group letter boxes by word so a single word NEVER wraps mid-word with an orphaned letter underneath. */
function groupBoxesHtml(chars, renderChar) {
  let html = "";
  let i = 0;
  while (i < chars.length) {
    if (chars[i] === " ") {
      html += `<i class="pq-space"></i>`;
      i++;
      continue;
    }
    let wordHtml = "";
    while (i < chars.length && chars[i] !== " ") {
      wordHtml += renderChar(chars[i], i);
      i++;
      // Keep hyphen attached to the preceding part; allow break cleanly after hyphen on long compound words.
      if (i > 0 && chars[i - 1] === "-") break;
    }
    html += `<span class="pq-word">${wordHtml}</span>`;
  }
  return html;
}

/** The clue block: a picture, a text (Greek or a sentence with its gap), a speaker, Greek help. */
function clueHtml(item, c, { big = false } = {}) {
  const pic = item.pic ? `<div class="pq-pic${big || item.big ? " big" : ""}">${c.pic(item.pic)}</div>` : "";
  const text = item.text ? `<div class="pq-text${item.gap ? " gapped" : ""}${item.riddle ? " riddle" : ""}"${item.textLang ? ` lang="${item.textLang}"` : ""}>${gapped(item.text)}</div>` : "";
  const hear = item.listen ? `<button type="button" class="pq-hear" data-hear aria-label="Hear the word again">${c.icon("volume")}<span>Hear it again</span></button>`
    : item.say ? `<button type="button" class="pq-say" data-hear aria-label="Hear the word">${c.icon("volume", "i-sm")}</button>` : "";
  const greek = item.greek && c.greek ? `<div class="pq-greek" lang="el">${esc(item.greek)}</div>` : "";
  return `<div class="pq-clue">${pic}${text}${hear}${greek}</div>`;
}
const gapped = (t) => esc(t).replace("____", `<span class="pq-blank" data-blank>&nbsp;</span>`);
function wireHear(host, item, c) {
  host.querySelectorAll("[data-hear]").forEach((b) => b.addEventListener("click", () => c.speak(item.say)));
  if (item.listen) setTimeout(() => c.speak(item.say), 350);
}
function fillBlank(host, text, cls) {
  const b = host.querySelector("[data-blank]");
  if (b) { b.textContent = text; b.classList.add("filled", cls); }
}

/* ── Four options (and true / false) ─────────────────────────────── */
function choice(host, item, c) {
  let over = false;
  const tf = !!item.tf;
  host.innerHTML = `<div class="pq pq-choice${tf ? " tf" : ""}">
    ${clueHtml(item, c)}
    <div class="pq-opts n${item.options.length}" role="group" aria-label="Answers">${item.options.map((o, i) => `
      <button type="button" class="pq-opt${tf ? (o === "True" ? " t" : " f") : ""}${lenClass(o)}" data-opt="${i}" style="--i:${i}"${item.optionLang ? ` lang="${item.optionLang}"` : ""}>
        <span class="pq-key">${tf ? (o === "True" ? "✓" : "✗") : LETTERS[i]}</span><span class="pq-o">${esc(tf ? (o === "True" ? "True" : "False") : o)}</span></button>`).join("")}
    </div>
    <div class="pq-explain" hidden></div>
  </div>`;
  wireHear(host, item, c);
  const btns = [...host.querySelectorAll("[data-opt]")];
  const pick = (i) => {
    if (over || !btns[i] || btns[i].disabled) return;
    over = true;
    c.sfx.tap?.({ gain: 0.65 });
    const given = item.options[i];
    const right = given === item.answer;
    btns.forEach((b, k) => {
      b.disabled = true;
      if (item.options[k] === item.answer) b.classList.add("right");
      else if (k === i) b.classList.add("wrong");
      else b.classList.add("dim");
    });
    if (item.gap) fillBlank(host, item.answer, right ? "right" : "shown");
    const ex = item.explain && (!right || item.type === "odd") ? item.explain : "";
    if (ex) { const e = host.querySelector(".pq-explain"); e.hidden = false; e.textContent = ex; }
    c.done({ right, given, correct: item.answer, words: item.words.map((w) => ({ english: w, right })) , el: btns[i] });
  };
  btns.forEach((b, i) => {
    b.addEventListener("pointerenter", () => { if (!over && !b.disabled) c.sfx.hover?.({ gain: 0.6 }); });
    b.addEventListener("click", () => pick(i));
  });
  return {
    hint() {
      if (over) return false;
      const wrong = btns.filter((b, k) => item.options[k] !== item.answer && !b.disabled);
      const drop = wrong.slice(0, Math.max(0, wrong.length - (tf ? 0 : 1)));
      if (!drop.length || tf) return false;
      drop.forEach((b) => { b.disabled = true; b.classList.add("gone"); });
      return true;
    },
    key(e) {
      if (tf && /^(arrowleft|t|y|1)$/i.test(e.key)) { pick(item.options.indexOf("True")); return true; }
      if (tf && /^(arrowright|f|n|2)$/i.test(e.key)) { pick(item.options.indexOf("False")); return true; }
      const i = /^[1-6]$/.test(e.key) ? Number(e.key) - 1 : LETTERS.indexOf(e.key.toUpperCase());
      if (i >= 0 && i < btns.length) { pick(i); return true; }
      return false;
    },
    stop() {
      if (over) return;
      over = true;
      btns.forEach((b, k) => { b.disabled = true; b.classList.add(item.options[k] === item.answer ? "right" : "dim"); });
      if (item.gap) fillBlank(host, item.answer, "shown");
      c.done({ right: false, timeout: true, correct: item.answer, words: item.words.map((w) => ({ english: w, right: false })) });
    },
  };
}

/* ── Letter boxes: spell it, missing letters, listen and write, the missing word ────────────── */
function typed(host, item, c) {
  const chars = [...item.answer];
  const fixed = chars.map((ch, i) => !isLetter(ch) || item.shown?.has(i) || item.given?.has(i));
  const slots = chars.map((_, i) => i).filter((i) => !fixed[i]);
  let over = false;
  let hinted = 0;
  const hintGiven = new Set();
  host.innerHTML = `<div class="pq pq-type">
    ${clueHtml(item, c)}
    <label class="pq-boxes${boxScaleClass(chars)}" aria-label="Type the word">
      ${groupBoxesHtml(chars, (ch, i) => `<span class="pq-box${fixed[i] ? " fixed" : ""}${ch === "-" ? " hyph" : ""}" data-box="${i}">${fixed[i] ? esc(ch) : ""}</span>`)}
      <input class="pq-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="${slots.length}" aria-label="Your answer" />
    </label>
    <div class="pq-actions"><button type="button" class="px-btn primary" data-check disabled>Check</button><button type="button" class="px-btn ghost pq-kb-toggle" data-kb-toggle aria-pressed="false" title="Toggle on-screen keyboard">⌨</button></div>
    ${keyboardHtml(false)}
  </div>`;
  wireHear(host, item, c);
  const rootEl = host.querySelector(".pq-type");
  const kbToggle = host.querySelector("[data-kb-toggle]");
  const touch = !!window.matchMedia?.("(pointer: coarse)").matches;
  const compactDesk = !touch && window.innerHeight < 780;
  if (compactDesk) rootEl.classList.add("kb-hide");
  kbToggle?.setAttribute("aria-pressed", String(!compactDesk));
  kbToggle?.addEventListener("click", () => {
    const hidden = rootEl.classList.toggle("kb-hide");
    kbToggle.setAttribute("aria-pressed", String(!hidden));
  });
  const input = host.querySelector(".pq-input");
  const check = host.querySelector("[data-check]");
  const boxes = new Map([...host.querySelectorAll("[data-box]")].map((b) => [Number(b.dataset.box), b]));
  const letters = () => [...input.value].filter(isLetter).slice(0, slots.length);
  const draw = () => {
    const l = letters();
    slots.forEach((i, k) => { const b = boxes.get(i); b.textContent = l[k] || ""; b.classList.toggle("on", k === l.length); b.classList.toggle("hinted", hintGiven.has(k) && l[k]?.toLowerCase() === chars[i].toLowerCase()); });
    check.disabled = l.length < slots.length;
  };
  input.addEventListener("input", () => {
    const l = letters().join("");
    if (input.value !== l) input.value = l;
    c.sfx.tap?.({ gain: 0.5 });
    draw();
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
  host.querySelector(".pq-boxes").addEventListener("click", () => input.focus());
  wireKeyboard(host, (k) => {
    if (over) return;
    if (k === "back") input.value = input.value.slice(0, -1);
    else if (k === "enter") { submit(); return; }
    else if (input.value.length < slots.length) input.value += k;
    input.dispatchEvent(new Event("input"));
  });
  check.addEventListener("click", () => { c.sfx.tap?.({ gain: 0.6 }); submit(); });
  setTimeout(() => { if (!over && !matchMedia("(pointer: coarse)").matches) input.focus({ preventScroll: true }); }, 60);
  draw();
  const full = () => { const l = letters(); let k = 0; return chars.map((ch, i) => (fixed[i] ? ch : l[k++] || "")).join(""); };
  function finish(verdict, timeout = false) {
    over = true;
    input.disabled = true;
    check.disabled = true;
    const l = letters();
    slots.forEach((i, k) => {
      const b = boxes.get(i);
      const ok = (l[k] || "").toLowerCase() === chars[i].toLowerCase();
      b.classList.remove("on");
      b.classList.add(ok ? "right" : "wrong");
      if (!ok) b.innerHTML = `<s>${esc(l[k] || "")}</s><b>${esc(chars[i])}</b>`;
    });
    if (verdict === "right") [...boxes.values()].forEach((b, n) => { b.style.setProperty("--n", n); b.classList.add("cheer"); });
    if (item.gap) fillBlank(host, item.answer, verdict === "right" ? "right" : "shown");
    c.done({ right: verdict !== "wrong", almost: verdict === "almost", timeout, hinted: hinted > 0, given: full(), correct: item.answer, words: item.words.map((w) => ({ english: w, right: verdict !== "wrong" })) });
  }
  function submit() {
    if (over || letters().length < slots.length) return;
    finish(checkTyped(full(), item.answer, { lenient: c.lenient && item.type !== "spell" && item.type !== "missing" }));
  }
  return {
    hint() {
      if (over) return false;
      // Reveal the next slot that isn't right yet without wiping later correct letters.
      const l = letters();
      const k = slots.findIndex((i, n) => (l[n] || "").toLowerCase() !== chars[i].toLowerCase());
      if (k < 0 || hinted >= Math.ceil(slots.length / 2)) return false;
      const next = [...l];
      while (next.length <= k) next.push("");
      next[k] = chars[slots[k]].toLowerCase();
      input.value = next.join("");
      hintGiven.add(k);
      hinted++;
      draw();
      input.focus({ preventScroll: true });
      return true;
    },
    key(e) {
      if (over || e.target === input) return false;
      if (e.key.length === 1 && isLetter(e.key)) { input.focus(); input.value += e.key; input.dispatchEvent(new Event("input")); return true; }
      if (e.key === "Backspace") { input.value = input.value.slice(0, -1); input.dispatchEvent(new Event("input")); return true; }
      if (e.key === "Enter") { submit(); return true; }
      return false;
    },
    stop() { if (!over) finish("wrong", true); },
  };
}
function keyboardHtml(extra = true) {
  return `<div class="pq-kb" aria-hidden="true">${QWERTY.map((row, r) => `<div class="pq-kb-row">${r === 2 && extra ? `<button type="button" tabindex="-1" class="pq-k wide" data-k="enter">✓</button>` : ""}${[...row].map((k) => `<button type="button" tabindex="-1" class="pq-k" data-k="${k}">${k}</button>`).join("")}${r === 2 && extra ? `<button type="button" tabindex="-1" class="pq-k wide" data-k="back">⌫</button>` : ""}</div>`).join("")}</div>`;
}
function wireKeyboard(host, onKey) {
  host.querySelector(".pq-kb")?.addEventListener("click", (e) => { const k = e.target.closest("[data-k]"); if (k) onKey(k.dataset.k, k); });
}

/* ── Tiles: unscramble the letters; build the sentence ───────────────── */
function tiles(host, item, c, { words = false } = {}) {
  const target = words ? item.answer.split(" ") : [...item.answer.toLowerCase()];
  const pool = item.tiles.map((t, i) => ({ t, i, used: false }));
  const placed = [];
  let over = false;
  let hinted = 0;
  host.innerHTML = `<div class="pq pq-tiles${words ? " words" : ""}${!words && target.length > 9 ? " long" : ""}">
    ${clueHtml(item, c)}
    <div class="pq-line" data-line aria-label="Your answer"></div>
    <div class="pq-pool" data-pool role="group" aria-label="${words ? "Words" : "Letters"}"></div>
    <div class="pq-actions">
      <button type="button" class="px-btn" data-clear>Clear</button>
      <button type="button" class="px-btn primary" data-check disabled>Check</button>
    </div>
  </div>`;
  wireHear(host, item, c);
  const line = host.querySelector("[data-line]");
  const poolEl = host.querySelector("[data-pool]");
  const checkBtn = host.querySelector("[data-check]");
  const draw = () => {
    line.innerHTML = target.map((_, k) => {
      const p = placed[k];
      return p ? `<button type="button" class="pq-tile in${p.hint ? " hinted" : ""}${k === placed.length - 1 && fresh ? " new" : ""}" data-back="${k}">${esc(p.t)}</button>` : `<span class="pq-slot${k === placed.length ? " on" : ""}"></span>`;
    }).join("");
    // The pool is drawn once; later only each tile's "used" state changes (no flicker on every tap).
    if (!poolEl.childElementCount) poolEl.innerHTML = pool.map((p, k) => `<button type="button" class="pq-tile" data-tile="${k}" style="--i:${k}">${esc(p.t)}</button>`).join("");
    poolEl.querySelectorAll("[data-tile]").forEach((b, k) => { b.classList.toggle("used", pool[k].used); b.disabled = pool[k].used || over; });
    checkBtn.disabled = over || placed.length < target.length;
    fresh = false;
  };
  let fresh = false;
  const take = (k, hint = false) => {
    const p = pool[k];
    if (over || !p || p.used) return;
    p.used = true;
    placed.push({ ...p, hint });
    fresh = true;
    c.sfx.wordPop?.({ gain: 0.78 });
    draw();
  };
  const back = (k) => {
    if (over || placed[k]?.hint) return;
    const [p] = placed.splice(k, 1);
    const idx = p.i === undefined ? 0 : pool.findIndex((x) => x.i === p.i);
    if (idx >= 0) pool[idx].used = false;
    c.sfx.tap?.({ gain: 0.5, rate: 0.85 });
    draw();
  };
  poolEl.addEventListener("click", (e) => { const b = e.target.closest("[data-tile]"); if (b) take(Number(b.dataset.tile)); });
  line.addEventListener("click", (e) => { const b = e.target.closest("[data-back]"); if (b) back(Number(b.dataset.back)); });
  host.querySelector("[data-clear]").addEventListener("click", () => {
    if (placed.some((p) => !p.hint)) c.sfx.back?.({ gain: 0.45 });
    while (placed.length && !placed[placed.length - 1].hint) back(placed.length - 1);
  });
  checkBtn.addEventListener("click", () => { if (!over && placed.length === target.length) { c.sfx.tap?.({ gain: 0.6 }); judge(); } });
  draw();
  function judge(timeout = false) {
    over = true;
    const given = placed.map((p) => p.t).join(words ? " " : "");
    const accepted = words && Array.isArray(item.accepted) && item.accepted.length ? item.accepted : [words ? item.answer : item.answer.toLowerCase()];
    const normGiven = norm(given);
    const right = !timeout && accepted.some((a) => normGiven === norm(a));
    const alt = right && normGiven !== norm(words ? item.answer : item.answer.toLowerCase());
    line.classList.add(right ? "right" : "wrong");
    if (!right && words && placed.length) {
      const want = item.answer.split(" ");
      line.querySelectorAll("[data-back]").forEach((b, k) => {
        b.classList.add(norm(placed[k]?.t) === norm(want[k]) ? "tile-ok" : "tile-bad");
      });
    }
    poolEl.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    host.querySelector("[data-clear]").disabled = true;
    checkBtn.disabled = true;
    if (!right) {
      const fix = document.createElement("div");
      fix.className = "pq-fix";
      fix.textContent = item.answer;
      line.after(fix);
    }
    c.done({ right, alt, timeout, hinted: hinted > 0, given, correct: item.answer, words: item.words.map((w) => ({ english: w, right })) });
  }
  return {
    hint() {
      if (over) return false;
      // Take back what is wrong, then put the next right tile in.
      while (placed.length && norm(placed[placed.length - 1].t) !== norm(target[placed.length - 1])) back(placed.length - 1);
      const want = target[placed.length];
      const k = pool.findIndex((p) => !p.used && norm(p.t) === norm(want));
      if (k < 0 || hinted >= Math.ceil(target.length / 2)) return false;
      hinted++;
      take(k, true);
      return true;
    },
    key(e) {
      if (over) return false;
      if (e.key === "Enter" && placed.length === target.length) { judge(); return true; }
      if (e.key === "Backspace") { if (placed.length) back(placed.length - 1); return true; }
      if (!words && e.key.length === 1) {
        const k = pool.findIndex((p) => !p.used && p.t.toLowerCase() === e.key.toLowerCase());
        if (k >= 0) { take(k); return true; }
      }
      if (words && /^[1-9]$/.test(e.key)) { const free = pool.map((p, k) => (!p.used ? k : -1)).filter((k) => k >= 0); const k = free[Number(e.key) - 1]; if (k != null) { take(k); return true; } }
      return false;
    },
    stop() { if (!over) judge(true); },
  };
}

/* ── Match them up ─────────────────────────────────────────────── */
function match(host, item, c) {
  const n = item.left.length;
  const done = new Set();
  const misses = new Map();
  let sel = null; // { side, i }
  let over = false;
  let hinted = 0;
  host.innerHTML = `<div class="pq pq-match">
    <div class="pq-match-cols" data-cols>
      <svg class="pq-match-lines" data-lines aria-hidden="true"></svg>
      <div class="pq-col" role="group" aria-label="Words">
        <span class="pq-col-head">English</span>
        ${item.left.map((w, i) => `<button type="button" class="pq-m${lenClass(w)}" data-side="l" data-i="${i}" style="--i:${i}">${esc(w)}</button>`).join("")}
      </div>
      <div class="pq-col r" role="group" aria-label="Meanings">
        <span class="pq-col-head">${item.lang === "el" ? "Meaning" : "Picture"}</span>
        ${item.right.map((r, i) => `<button type="button" class="pq-m${r.pic ? " pic" : lenClass(r.text)}" data-side="r" data-i="${i}" style="--i:${i}"${item.lang ? ` lang="${item.lang}"` : ""}>${r.pic ? c.pic(r.pic) : esc(r.text)}</button>`).join("")}
      </div>
    </div>
    <p class="pq-sub">${n - done.size} to go</p>
  </div>`;
  const cols = host.querySelector("[data-cols]");
  const linesSvg = host.querySelector("[data-lines]");
  const el = (side, i) => host.querySelector(`[data-side="${side}"][data-i="${i}"]`);
  const sub = host.querySelector(".pq-sub");
  const pairOf = (li) => item.right.findIndex((r) => r.word === item.left[li]);
  const matchedPairs = [];
  const drawLine = (li, ri, hue, animate = true) => {
    const a = el("l", li), b = el("r", ri);
    if (!a || !b || !cols.isConnected) return;
    const cr = cols.getBoundingClientRect();
    const ar = a.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    const x1 = ar.right - cr.left, y1 = ar.top - cr.top + ar.height / 2;
    const x2 = br.left - cr.left, y2 = br.top - cr.top + br.height / 2;
    const cx = (x1 + x2) / 2;
    linesSvg.setAttribute("viewBox", `0 0 ${Math.max(1, cr.width)} ${Math.max(1, cr.height)}`);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`);
    path.setAttribute("stroke", `hsl(${hue} 70% 50%)`);
    path.setAttribute("class", `pq-mline${animate ? "" : " still"}`);
    linesSvg.append(path);
  };
  const redrawLines = () => {
    linesSvg.innerHTML = "";
    matchedPairs.forEach((p) => drawLine(p.li, p.ri, p.hue, false));
  };
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(redrawLines) : null;
  ro?.observe(cols);
  function tryPair(li, ri) {
    const a = el("l", li), b = el("r", ri);
    if (item.right[ri].word === item.left[li]) {
      done.add(item.left[li]);
      const hue = (done.size * 47) % 360;
      [a, b].forEach((x) => { x.classList.remove("sel"); x.classList.add("done"); x.disabled = true; x.style.setProperty("--hue", hue); });
      matchedPairs.push({ li, ri, hue });
      drawLine(li, ri, hue, true);
      c.sfx.match?.();
      c.fx?.burst(b, { color: "#34d399", size: 0.65, count: 14 });
      sub.textContent = done.size === n ? "All matched!" : `${n - done.size} to go`;
      if (done.size === n) finish();
    } else {
      misses.set(item.left[li], (misses.get(item.left[li]) || 0) + 1);
      misses.set(item.right[ri].word, (misses.get(item.right[ri].word) || 0) + 1);
      c.sfx.wrong?.({ gain: 0.5 });
      [a, b].forEach((x) => { x.classList.remove("sel"); x.classList.add("nope"); setTimeout(() => x.classList.remove("nope"), 450); });
    }
    sel = null;
  }
  host.querySelector(".pq-match-cols").addEventListener("click", (e) => {
    const b = e.target.closest("[data-side]");
    if (!b || over || b.disabled) return;
    const side = b.dataset.side, i = Number(b.dataset.i);
    if (sel && sel.side !== side) { tryPair(side === "l" ? i : sel.i, side === "r" ? i : sel.i); return; }
    host.querySelectorAll(".pq-m.sel").forEach((x) => x.classList.remove("sel"));
    sel = sel && sel.side === side && sel.i === i ? null : { side, i };
    if (sel) { b.classList.add("sel"); c.sfx.tap?.({ gain: 0.5 }); }
  });
  function finish(timeout = false) {
    over = true;
    const mistakes = [...misses.values()].reduce((s, v) => s + v, 0) / 2;
    const words = item.left.map((w) => ({ english: w, right: done.has(w) && (misses.get(w) || 0) === 0 }));
    host.querySelectorAll(".pq-m").forEach((x) => { x.disabled = true; });
    if (timeout) item.left.forEach((w, li) => { if (!done.has(w)) { el("l", li).classList.add("missed"); el("r", pairOf(li)).classList.add("missed"); } });
    const share = words.filter((w) => w.right).length / n;
    c.done({ right: !timeout && mistakes <= 1, share: timeout ? done.size / n * share : share, timeout, hinted: hinted > 0, words, correct: "" });
  }
  return {
    hint() {
      if (over) return false;
      const li = item.left.findIndex((w) => !done.has(w));
      if (li < 0 || hinted >= Math.floor(n / 2)) return false;
      hinted++;
      misses.set(item.left[li], (misses.get(item.left[li]) || 0) + 1);
      tryPair(li, pairOf(li));
      return true;
    },
    key() { return false; },
    stop() { if (!over) finish(true); },
    destroy() { ro?.disconnect(); },
  };
}

/* ── Sort them into two baskets ───────────────────────────────────── */
function sort(host, item, c) {
  const left = item.cards.map((card, i) => ({ ...card, i, placed: false, miss: 0 }));
  let sel = null;
  let over = false;
  let hinted = 0;
  host.innerHTML = `<div class="pq pq-sort">
    <div class="pq-tray" data-tray>${left.map((x) => `<button type="button" class="pq-card${lenClass(x.text)}" data-card="${x.i}" draggable="true">${esc(x.text)}</button>`).join("")}<span class="pq-sub" data-all hidden>All sorted!</span></div>
    <div class="pq-baskets">${item.buckets.map((b, k) => `<button type="button" class="pq-basket b${k}" data-basket="${k}"><span class="pq-basket-head">${basketSvg(k)}<b>${esc(b)}</b></span><span class="pq-basket-in" data-in="${k}"></span><small>${k === 0 ? "← or 1" : "→ or 2"}</small></button>`).join("")}</div>
  </div>`;
  const tray = host.querySelector("[data-tray]");
  const allMsg = host.querySelector("[data-all]");
  const drawTray = () => {
    let remaining = 0;
    left.forEach((x) => {
      const btn = tray.querySelector(`[data-card="${x.i}"]`);
      if (!btn) return;
      btn.classList.toggle("placed", x.placed);
      btn.classList.toggle("sel", !x.placed && sel === x.i);
      btn.disabled = x.placed || over;
      if (!x.placed) remaining++;
    });
    if (allMsg) allMsg.hidden = remaining > 0;
  };
  const first = () => left.find((x) => !x.placed);
  const drop = (i, k) => {
    const x = left[i];
    if (over || !x || x.placed) return;
    const basket = host.querySelector(`[data-basket="${k}"]`);
    basket.classList.remove("over");
    if (x.bucket === k) {
      x.placed = true;
      host.querySelector(`[data-in="${k}"]`).insertAdjacentHTML("beforeend", `<span class="pq-chip${x.miss ? " late" : ""}">${esc(x.text)}</span>`);
      c.sfx.match?.({ gain: 0.7 });
      c.fx?.burst(basket, { color: "#34d399", size: 0.55, count: 10 });
      basket.classList.add("yes");
      setTimeout(() => basket.classList.remove("yes"), 350);
    } else {
      x.miss++;
      c.sfx.wrong?.({ gain: 0.5 });
      basket.classList.add("nope");
      setTimeout(() => basket.classList.remove("nope"), 450);
    }
    sel = first()?.i ?? null;
    drawTray();
    if (left.every((y) => y.placed)) finish();
  };
  tray.addEventListener("click", (e) => { const b = e.target.closest("[data-card]"); if (!b) return; sel = Number(b.dataset.card); c.sfx.tap?.({ gain: 0.5 }); drawTray(); });
  tray.addEventListener("dragstart", (e) => { const b = e.target.closest("[data-card]"); if (b) e.dataTransfer.setData("text/plain", b.dataset.card); });
  host.querySelectorAll("[data-basket]").forEach((b) => {
    b.addEventListener("click", () => { if (sel == null) sel = first()?.i ?? null; if (sel != null) drop(sel, Number(b.dataset.basket)); });
    b.addEventListener("dragover", (e) => { e.preventDefault(); b.classList.add("over"); });
    b.addEventListener("dragleave", () => b.classList.remove("over"));
    b.addEventListener("drop", (e) => { e.preventDefault(); b.classList.remove("over"); drop(Number(e.dataTransfer.getData("text/plain")), Number(b.dataset.basket)); });
  });
  sel = first()?.i ?? null;
  drawTray();
  function finish(timeout = false) {
    over = true;
    host.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    const words = left.map((x) => ({ english: x.text, right: x.placed && !x.miss }));
    const share = words.filter((w) => w.right).length / left.length;
    c.done({ right: !timeout && share >= 0.8, share, timeout, hinted: hinted > 0, words, correct: timeout ? item.buckets.map((b, k) => `${b}: ${left.filter((x) => x.bucket === k).map((x) => x.text).join(", ")}`).join(" · ") : "" });
  }
  return {
    hint() {
      const x = first();
      if (over || !x || hinted >= 2) return false;
      hinted++;
      x.miss++;
      drop(x.i, x.bucket);
      return true;
    },
    key(e) {
      if (over) return false;
      const k = { ArrowLeft: 0, 1: 0, ArrowRight: 1, 2: 1 }[e.key];
      if (k == null) return false;
      if (sel == null) sel = first()?.i ?? null;
      if (sel != null) drop(sel, k);
      return true;
    },
    stop() { if (!over) finish(true); },
  };
}

/* ── Memory pairs ─────────────────────────────────────────────────── */
function memory(host, item, c) {
  const cards = item.cards.map((x, i) => ({ ...x, i, open: false, done: false }));
  const tries = new Map();
  let up = [];
  let over = false;
  let lock = false;
  let hinted = 0;
  const timers = [];
  host.innerHTML = `<div class="pq pq-memory"><div class="pq-mem n${cards.length}">${cards.map((x) => `
    <button type="button" class="pq-mc" data-mc="${x.i}" aria-label="Card ${x.i + 1}" style="--i:${x.i}"><span class="pq-mc-in"><span class="pq-mc-back">?</span><span class="pq-mc-face ${x.face}${x.pic ? "" : lenClass(x.text)}"${x.face === "greek" ? ' lang="el"' : ""}>${x.pic ? c.pic(x.pic) : esc(x.text)}</span></span></button>`).join("")}</div>
    <p class="pq-sub">Find the ${cards.length / 2} pairs</p></div>`;
  const elOf = (i) => host.querySelector(`[data-mc="${i}"]`);
  const flip = (i, on) => { cards[i].open = on; elOf(i)?.classList.toggle("open", on); };
  host.querySelector(".pq-mem").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mc]");
    if (!b || over || lock) return;
    const x = cards[Number(b.dataset.mc)];
    if (x.open || x.done) return;
    flip(x.i, true);
    c.sfx.flip?.();
    up.push(x);
    if (up.length < 2) return;
    const [a, z] = up;
    up = [];
    if (a.word === z.word && a.face !== z.face) {
      a.done = z.done = true;
      [a, z].forEach((y) => elOf(y.i)?.classList.add("done"));
      c.sfx.match?.();
      c.fx?.burst(elOf(z.i), { color: "#34d399", size: 0.55, count: 14 });
      if (cards.every((y) => y.done)) finish();
    } else {
      tries.set(a.word, (tries.get(a.word) || 0) + 1);
      tries.set(z.word, (tries.get(z.word) || 0) + 1);
      lock = true;
      timers.push(setTimeout(() => { flip(a.i, false); flip(z.i, false); lock = false; }, reduced() ? 500 : 900));
    }
  });
  function finish() {
    over = true;
    timers.forEach(clearTimeout);
    const words = [...new Set(cards.map((x) => x.word))].map((w) => ({ english: w, right: (tries.get(w) || 0) <= 1 }));
    const share = words.filter((w) => w.right).length / words.length;
    timers.push(setTimeout(() => c.done({ right: share >= 0.75, share, hinted: hinted > 0, words, correct: "" }), 400));
  }
  return {
    hint() {
      if (over || lock || hinted >= 1) return false;
      hinted++;
      lock = true;
      const shut = cards.filter((x) => !x.open && !x.done);
      shut.forEach((x) => flip(x.i, true));
      timers.push(setTimeout(() => { shut.forEach((x) => flip(x.i, false)); lock = false; }, 1400));
      return true;
    },
    key() { return false; },
    stop() { if (!over) { cards.forEach((x) => flip(x.i, true)); finish(); } },
    destroy() { timers.forEach(clearTimeout); },
  };
}

/* ── Word rain ─────────────────────────────────────────────────────── */
function rain(host, item, c) {
  let r = 0;
  let over = false;
  let hinted = 0;
  let rate = 1;
  const results = [];
  const timers = [];
  let anims = [];
  host.innerHTML = `<div class="pq pq-rain">
    <div class="pq-rain-clue" data-clue></div>
    <div class="pq-sky" data-sky>${rainSceneSvg()}</div>
    <p class="pq-sub" data-left></p>
  </div>`;
  const sky = host.querySelector("[data-sky]");
  const clue = host.querySelector("[data-clue]");
  function round() {
    const rd = item.rounds[r];
    host.querySelector("[data-left]").textContent = `Word ${r + 1} of ${item.rounds.length}`;
    clue.innerHTML = `${rd.pic ? `<span class="pq-pic">${c.pic(rd.pic)}</span>` : ""}${rd.text ? `<span class="pq-text" lang="el">${esc(rd.text)}</span>` : ""}`;
    anims.forEach((a) => a.cancel());
    anims = [];
    sky.querySelectorAll(".pq-drop").forEach((d) => d.remove());
    let decided = false;
    const count = rd.options.length;
    const lanes = [...rd.options.keys()].sort(() => Math.random() - 0.5);
    const lanePct = (lane) => {
      const pad = 16;
      return pad + (count <= 1 ? 34 : lane * ((100 - pad * 2) / (count - 1)));
    };
    const skyH = Math.max(240, sky.clientHeight || 340);
    rd.options.forEach((w, k) => {
      const d = document.createElement("button");
      d.type = "button";
      d.className = `pq-drop${lenClass(w)}`;
      d.innerHTML = `${dropSvg()}<span>${esc(w)}</span>`;
      d.style.left = `${lanePct(lanes[k])}%`;
      // Stagger vertically by lane parity so long words never collide horizontally.
      const staggerY = (k % 2) * 38;
      d.style.top = `-${64 + staggerY}px`;
      d.addEventListener("click", () => decide(w === rd.word, d));
      sky.append(d);
      const dur = (7400 + Math.random() * 2000) * (reduced() ? 1.4 : 1);
      const anim = d.animate?.(
        [{ transform: "translate(-50%, 0)" }, { transform: `translate(-50%, ${Math.max(180, skyH + staggerY - 56)}px)` }],
        { duration: dur, delay: k * 420, easing: "linear", fill: "forwards" }
      );
      if (anim) {
        anim.playbackRate = rate;
        anims.push(anim);
        if (w === rd.word) anim.onfinish = () => decide(false, null, true);
      }
    });
    function decide(right, d, landed = false) {
      if (decided || over) return;
      decided = true;
      results.push({ english: rd.word, right });
      anims.forEach((a) => a.pause());
      sky.querySelectorAll(".pq-drop").forEach((x) => {
        x.disabled = true;
        const word = x.querySelector("span")?.textContent || x.textContent;
        if (word === rd.word) x.classList.add(right ? "caught" : "shown");
        else if (x === d) x.classList.add("popped");
      });
      if (right) { c.sfx.correct?.({ gain: 0.7 }); c.fx?.burst(d, { color: "#34d399", size: 0.75, count: 16 }); } else c.sfx.wrong?.({ gain: landed ? 0.4 : 0.6 });
      timers.push(setTimeout(() => { r++; if (r < item.rounds.length) round(); else finish(); }, 1050));
    }
  }
  function finish(timeout = false) {
    over = true;
    timers.forEach(clearTimeout);
    anims.forEach((a) => a.pause());
    sky.querySelectorAll(".pq-drop").forEach((x) => { x.disabled = true; });
    const words = item.rounds.map((rd, k) => results[k] || { english: rd.word, right: false });
    const share = words.filter((w) => w.right).length / words.length;
    c.done({ right: share >= 0.66, share, timeout, hinted: hinted > 0, words, correct: "" });
  }
  timers.push(setTimeout(round, 280));
  return {
    hint() {
      if (over || hinted) return false;
      hinted++;
      rate = 0.55;
      anims.forEach((a) => { a.playbackRate = rate; });
      return true;
    },
    key(e) {
      const i = /^[1-4]$/.test(e.key) ? Number(e.key) - 1 : -1;
      const drops = [...sky.querySelectorAll(".pq-drop:not([disabled])")].sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left));
      if (drops[i]) { drops[i].click(); return true; }
      return false;
    },
    stop() { if (!over) finish(true); },
    destroy() { timers.forEach(clearTimeout); anims.forEach((a) => a.cancel()); },
  };
}

/* ── Lightning round ───────────────────────────────────────────────── */
function speed(host, item, c) {
  const seconds = Math.round((item.seconds || 30) * (c.timeScale || 1));
  let left = seconds;
  let i = 0;
  let over = false;
  let hinted = 0;
  const firstTry = new Map();
  let right = 0, answered = 0;
  let nextTimer = null;
  host.innerHTML = `<div class="pq pq-speed">
    <div class="pq-speed-top"><span class="pq-speed-clock" data-clock>${left}</span><span class="pq-speed-score" data-score>0 right</span></div>
    <div class="pq-speed-card" data-card></div>
    <div class="pq-speed-btns">
      <button type="button" class="pq-sb no" data-ans="0"><span>✗</span>Wrong<small>← or N</small></button>
      <button type="button" class="pq-sb yes" data-ans="1"><span>✓</span>Right<small>→ or Y</small></button>
    </div>
  </div>`;
  const card = host.querySelector("[data-card]");
  const rounds = item.rounds;
  const cur = () => rounds[i % rounds.length];
  const show = () => {
    const rd = cur();
    card.classList.remove("ok", "bad");
    card.innerHTML = `${rd.pic ? `<span class="pq-pic">${c.pic(rd.pic)}</span>` : `<span class="pq-text${lenClass(rd.text)}" lang="el">${esc(rd.text)}</span>`}<span class="pq-eq">=</span><b class="${lenClass(rd.show).trim()}">${esc(rd.show)}</b>`;
    card.animate?.([{ transform: "scale(.94)", opacity: 0.5 }, { transform: "none", opacity: 1 }], { duration: 150 });
  };
  let tapLock = false;
  const answer = (yes) => {
    if (over || tapLock) return;
    tapLock = true;
    setTimeout(() => { tapLock = false; }, 110);
    const rd = cur();
    const ok = yes === rd.truth;
    answered++;
    if (ok) right++;
    if (!firstTry.has(rd.word)) firstTry.set(rd.word, ok);
    card.classList.add(ok ? "ok" : "bad");
    ok ? c.sfx.correct?.({ gain: 0.45, rate: 1.1 }) : c.sfx.wrong?.({ gain: 0.45 });
    host.querySelector("[data-score]").textContent = `${right} right`;
    i++;
    // After one pass, the same words come back with the other answer so it keeps going.
    if (i % rounds.length === 0) rounds.forEach((x) => { if (x.alt) { const t = x.show; x.show = x.alt; x.alt = t; x.truth = x.show === x.word; } });
    clearTimeout(nextTimer);
    nextTimer = setTimeout(() => { if (!over) show(); }, 160);
  };
  rounds.forEach((x, k) => { x.alt = x.truth ? rounds[(k + 1) % rounds.length].word : x.word; });
  host.querySelectorAll("[data-ans]").forEach((b) => b.addEventListener("click", () => answer(b.dataset.ans === "1")));
  show();
  const tick = setInterval(() => {
    left--;
    host.querySelector("[data-clock]").textContent = String(Math.max(0, left));
    if (left <= 5 && left > 0) c.sfx.urgent?.({ gain: 0.68, rate: 1 + (5 - left) * 0.04 });
    if (left <= 0) finish();
  }, 1000);
  function finish() {
    if (over) return;
    over = true;
    clearInterval(tick);
    clearTimeout(nextTimer);
    host.querySelectorAll("[data-ans]").forEach((b) => { b.disabled = true; });
    card.classList.remove("ok", "bad");
    card.innerHTML = `<b>${right} of ${answered} right</b>`;
    const words = [...firstTry].map(([english, r]) => ({ english, right: r }));
    const share = answered ? right / answered : 0;
    c.done({ right: answered >= 4 && share >= 0.75, share, hinted: hinted > 0, words, correct: "", count: right });
  }
  return {
    hint() { if (over || hinted) return false; hinted++; left += 10; return true; },
    key(e) {
      if (/^(arrowright|y|1)$/i.test(e.key)) { answer(true); return true; }
      if (/^(arrowleft|n|2)$/i.test(e.key)) { answer(false); return true; }
      return false;
    },
    stop: finish,
    destroy() { clearInterval(tick); clearTimeout(nextTimer); },
  };
}

/* ── Balloon rescue ────────────────────────────────────────────────── */
function rescue(host, item, c) {
  const word = [...item.answer];
  const found = new Set(word.map((ch, i) => (isLetter(ch) ? -1 : i)).filter((i) => i >= 0));
  const tried = new Set();
  let lives = item.lives;
  let over = false;
  let hinted = 0;
  host.innerHTML = `<div class="pq pq-rescue">
    <div class="pq-balloons" data-balloons>${Array.from({ length: lives }, (_, k) => `<span class="pq-balloon" style="--k:${k}">${balloonSvg(k)}</span>`).join("")}</div>
    <div class="pq-rescue-clue">${clueHtml(item, c)}</div>
    <div class="pq-slots" data-slots></div>
    ${keyboardHtml(false)}
  </div>`;
  const slots = host.querySelector("[data-slots]");
  slots.className = `pq-slots${boxScaleClass(word)}`;
  const draw = () => {
    slots.innerHTML = groupBoxesHtml(word, (ch, i) => `<span class="pq-box${found.has(i) ? " open" : ""}${ch === "-" ? " hyph" : ""}">${found.has(i) ? esc(ch) : ""}</span>`);
  };
  draw();
  const guess = (k) => {
    const l = k.toLowerCase();
    if (over || tried.has(l) || !isLetter(l)) return;
    tried.add(l);
    const btn = host.querySelector(`.pq-k[data-k="${l}"]`);
    const hits = word.map((ch, i) => (ch.toLowerCase() === l ? i : -1)).filter((i) => i >= 0);
    if (hits.length) {
      hits.forEach((i) => found.add(i));
      btn?.classList.add("yes");
      c.sfx.correct?.({ gain: 0.5, rate: 1.2 });
    } else {
      btn?.classList.add("no");
      lives--;
      const b = host.querySelectorAll(".pq-balloon:not(.pop)");
      b[b.length - 1]?.classList.add("pop");
      c.sfx.pop?.();
    }
    if (btn) btn.disabled = true;
    draw();
    if (found.size === word.length) finish(true);
    else if (lives <= 0) finish(false);
  };
  wireKeyboard(host, guess);
  function finish(won, timeout = false) {
    over = true;
    word.forEach((_, i) => found.add(i));
    draw();
    slots.classList.add(won ? "right" : "wrong");
    host.querySelectorAll(".pq-k").forEach((b) => { b.disabled = true; });
    if (won) {
      host.querySelectorAll(".pq-balloon:not(.pop)").forEach((b) => b.classList.add("fly"));
      c.sfx.whoosh?.({ gain: 0.65, rate: 1.15 });
    }
    c.done({ right: won, timeout, hinted: hinted > 0, given: "", correct: item.answer, words: item.words.map((w) => ({ english: w, right: won })), share: won ? Math.max(0.5, lives / item.lives) : 0 });
  }
  return {
    hint() {
      if (over || hinted >= 2) return false;
      const missing = word.find((ch, i) => !found.has(i) && !tried.has(ch.toLowerCase()));
      if (!missing) return false;
      hinted++;
      guess(missing);
      return true;
    },
    key(e) { if (e.key.length === 1 && isLetter(e.key)) { guess(e.key); return true; } return false; },
    stop() { if (!over) finish(false, true); },
  };
}

/* ── Spot the mistake ──────────────────────────────────────────────── */
function mistake(host, item, c) {
  let over = false;
  let hinted = false;
  host.innerHTML = `<div class="pq pq-mistake">
    <div class="pq-sentence" role="group" aria-label="The sentence">${item.tokens.map((t, i) => `<button type="button" class="pq-w" data-w="${i}">${esc(t)}</button>`).join(" ")}</div>
    <div class="pq-explain" hidden></div>
  </div>`;
  const btns = [...host.querySelectorAll("[data-w]")];
  const pick = (i, timeout = false) => {
    if (over) return;
    over = true;
    c.sfx.tap?.({ gain: 0.6 });
    const right = i === item.wrong;
    btns.forEach((b) => { b.disabled = true; });
    const wrongEl = btns[item.wrong];
    wrongEl.classList.add(right ? "found" : "shown");
    wrongEl.innerHTML = `<s>${esc(item.tokens[item.wrong])}</s><b>${esc(item.fix)}</b>`;
    if (!right && btns[i]) btns[i].classList.add("miss");
    if (item.why) { const e = host.querySelector(".pq-explain"); e.hidden = false; e.textContent = item.why; }
    c.done({ right, timeout, hinted, correct: item.fix, words: item.words.map((w) => ({ english: w, right })) });
  };
  btns.forEach((b, i) => {
    b.addEventListener("pointerenter", () => { if (!over && !b.disabled) c.sfx.hover?.({ gain: 0.6 }); });
    b.addEventListener("click", () => pick(i));
  });
  return {
    hint() {
      if (over || hinted) return false;
      hinted = true;
      const others = btns.map((_, i) => i).filter((i) => i !== item.wrong).sort(() => Math.random() - 0.5);
      others.slice(0, Math.floor(others.length / 2)).forEach((i) => { btns[i].disabled = true; btns[i].classList.add("gone"); });
      return true;
    },
    key() { return false; },
    stop() { pick(-1, true); },
  };
}

const SCREENS = {
  choice, type: typed, tiles: (h, i, c) => tiles(h, i, c), order: (h, i, c) => tiles(h, i, c, { words: true }),
  match, sort, memory, rain, speed, rescue, mistake,
};
/** Mount the screen for a question. */
export function mountScreen(host, item, c) {
  const make = SCREENS[item.kind] || choice;
  let sent = false;
  const api = make(host, item, { ...c, done: (r) => { if (sent) return; sent = true; c.done(r); } });
  return { hint: () => false, key: () => false, stop: () => {}, destroy: () => {}, ...api };
}
/** Kinds that keep their own time (the player shows no clock for them). */
export const OWN_TIME = new Set(["rain", "memory", "speed"]);
export { wait };
