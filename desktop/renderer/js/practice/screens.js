/* Practice — one screen per kind of question (choice, letters, tiles, sentence order, matching, baskets, memory,
 * word rain, lightning round, balloon rescue, spot the mistake). The player (play.js) mounts a screen for each
 * question; the screen calls done(result) once, after it has shown what was right:
 *   result = { right, share (0–1, the part right), words: [{ english, right }], hinted, almost, given, correct }.
 * A screen returns { hint(): boolean, key(e): boolean, stop(): void (time is up), destroy() }. */
import { esc } from "../html.js";
import { checkTyped, norm } from "../../studio/practice/score.js";

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const QWERTY = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const isLetter = (c) => /[a-z]/i.test(c);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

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
      <button type="button" class="pq-opt${tf ? (o === "True" ? " t" : " f") : ""}" data-opt="${i}" style="--i:${i}"${item.optionLang ? ` lang="${item.optionLang}"` : ""}>
        <span class="pq-key">${tf ? (o === "True" ? "✓" : "✗") : LETTERS[i]}</span><span class="pq-o">${esc(tf ? (o === "True" ? "True" : "False") : o)}</span></button>`).join("")}
    </div>
    <div class="pq-explain" hidden></div>
  </div>`;
  wireHear(host, item, c);
  const btns = [...host.querySelectorAll("[data-opt]")];
  const pick = (i) => {
    if (over || !btns[i] || btns[i].disabled) return;
    over = true;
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
  btns.forEach((b, i) => b.addEventListener("click", () => pick(i)));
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
    <label class="pq-boxes${chars.length > 12 ? " long" : ""}" aria-label="Type the word">
      ${chars.map((ch, i) => (ch === " " ? `<i class="pq-space"></i>` : `<span class="pq-box${fixed[i] ? " fixed" : ""}" data-box="${i}">${fixed[i] ? esc(ch) : ""}</span>`)).join("")}
      <input class="pq-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="${slots.length}" aria-label="Your answer" />
    </label>
    <div class="pq-actions"><button type="button" class="px-btn primary" data-check disabled>Check</button></div>
    ${keyboardHtml()}
  </div>`;
  wireHear(host, item, c);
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
  check.addEventListener("click", submit);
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
      // The next letter that isn't right yet.
      const l = letters();
      const k = slots.findIndex((i, n) => (l[n] || "").toLowerCase() !== chars[i].toLowerCase());
      if (k < 0 || hinted >= Math.ceil(slots.length / 2)) return false;
      const next = [...l.slice(0, k), chars[slots[k]].toLowerCase()];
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
  host.innerHTML = `<div class="pq pq-tiles${words ? " words" : ""}">
    ${clueHtml(item, c)}
    <div class="pq-line" data-line aria-label="Your answer"></div>
    <div class="pq-pool" data-pool role="group" aria-label="${words ? "Words" : "Letters"}"></div>
    <div class="pq-actions"><button type="button" class="px-btn ghost" data-clear>Clear</button></div>
  </div>`;
  wireHear(host, item, c);
  const line = host.querySelector("[data-line]");
  const poolEl = host.querySelector("[data-pool]");
  const draw = () => {
    line.innerHTML = target.map((_, k) => {
      const p = placed[k];
      return p ? `<button type="button" class="pq-tile in${p.hint ? " hinted" : ""}${k === placed.length - 1 && fresh ? " new" : ""}" data-back="${k}">${esc(p.t)}</button>` : `<span class="pq-slot${k === placed.length ? " on" : ""}"></span>`;
    }).join("");
    // The pool is drawn once; later only each tile's "used" state changes (no flicker on every tap).
    if (!poolEl.childElementCount) poolEl.innerHTML = pool.map((p, k) => `<button type="button" class="pq-tile" data-tile="${k}" style="--i:${k}">${esc(p.t)}</button>`).join("");
    poolEl.querySelectorAll("[data-tile]").forEach((b, k) => { b.classList.toggle("used", pool[k].used); b.disabled = pool[k].used || over; });
    fresh = false;
  };
  let fresh = false;
  const take = (k, hint = false) => {
    const p = pool[k];
    if (over || !p || p.used) return;
    p.used = true;
    placed.push({ ...p, hint });
    fresh = true;
    c.sfx.tap?.({ gain: 0.6 });
    draw();
    if (placed.length === target.length) judge();
  };
  const back = (k) => {
    if (over || placed[k]?.hint) return;
    const [p] = placed.splice(k, 1);
    pool[p.i === undefined ? 0 : pool.findIndex((x) => x.i === p.i)].used = false;
    draw();
  };
  poolEl.addEventListener("click", (e) => { const b = e.target.closest("[data-tile]"); if (b) take(Number(b.dataset.tile)); });
  line.addEventListener("click", (e) => { const b = e.target.closest("[data-back]"); if (b) back(Number(b.dataset.back)); });
  host.querySelector("[data-clear]").addEventListener("click", () => { while (placed.length && !placed[placed.length - 1].hint) back(placed.length - 1); });
  draw();
  function judge(timeout = false) {
    over = true;
    const given = placed.map((p) => p.t).join(words ? " " : "");
    const right = !timeout && norm(given) === norm(words ? item.answer : item.answer.toLowerCase());
    line.classList.add(right ? "right" : "wrong");
    poolEl.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    host.querySelector("[data-clear]").disabled = true;
    if (!right) {
      const fix = document.createElement("div");
      fix.className = "pq-fix";
      fix.textContent = words ? item.answer : item.answer;
      line.after(fix);
    }
    c.done({ right, timeout, hinted: hinted > 0, given, correct: item.answer, words: item.words.map((w) => ({ english: w, right })) });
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
    <div class="pq-match-cols">
      <div class="pq-col" role="group" aria-label="Words">${item.left.map((w, i) => `<button type="button" class="pq-m" data-side="l" data-i="${i}" style="--i:${i}">${esc(w)}</button>`).join("")}</div>
      <div class="pq-col r" role="group" aria-label="Meanings">${item.right.map((r, i) => `<button type="button" class="pq-m${r.pic ? " pic" : ""}" data-side="r" data-i="${i}" style="--i:${i}"${item.lang ? ` lang="${item.lang}"` : ""}>${r.pic ? c.pic(r.pic) : esc(r.text)}</button>`).join("")}</div>
    </div>
    <p class="pq-sub">${n - done.size} to go</p>
  </div>`;
  const el = (side, i) => host.querySelector(`[data-side="${side}"][data-i="${i}"]`);
  const sub = host.querySelector(".pq-sub");
  const pairOf = (li) => item.right.findIndex((r) => r.word === item.left[li]);
  function tryPair(li, ri) {
    const a = el("l", li), b = el("r", ri);
    if (item.right[ri].word === item.left[li]) {
      done.add(item.left[li]);
      [a, b].forEach((x) => { x.classList.remove("sel"); x.classList.add("done"); x.disabled = true; x.style.setProperty("--hue", (done.size * 47) % 360); });
      c.sfx.match?.();
      c.fx?.burst(b, "#34d399", 0.6);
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
  };
}

/* ── Sort them into two baskets ───────────────────────────────────── */
function sort(host, item, c) {
  const left = item.cards.map((card, i) => ({ ...card, i, placed: false, miss: 0 }));
  let sel = null;
  let over = false;
  let hinted = 0;
  host.innerHTML = `<div class="pq pq-sort">
    <div class="pq-tray" data-tray></div>
    <div class="pq-baskets">${item.buckets.map((b, k) => `<button type="button" class="pq-basket b${k}" data-basket="${k}"><b>${esc(b)}</b><span class="pq-basket-in" data-in="${k}"></span><small>${k === 0 ? "← or 1" : "→ or 2"}</small></button>`).join("")}</div>
  </div>`;
  const tray = host.querySelector("[data-tray]");
  const drawTray = () => {
    tray.innerHTML = left.filter((x) => !x.placed).map((x) => `<button type="button" class="pq-card${sel === x.i ? " sel" : ""}" data-card="${x.i}" draggable="true">${esc(x.text)}</button>`).join("") || `<span class="pq-sub">All sorted!</span>`;
  };
  drawTray();
  const first = () => left.find((x) => !x.placed);
  const drop = (i, k) => {
    const x = left[i];
    if (over || !x || x.placed) return;
    const basket = host.querySelector(`[data-basket="${k}"]`);
    if (x.bucket === k) {
      x.placed = true;
      host.querySelector(`[data-in="${k}"]`).insertAdjacentHTML("beforeend", `<span class="pq-chip${x.miss ? " late" : ""}">${esc(x.text)}</span>`);
      c.sfx.match?.({ gain: 0.7 });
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
    b.addEventListener("dragover", (e) => e.preventDefault());
    b.addEventListener("drop", (e) => { e.preventDefault(); drop(Number(e.dataTransfer.getData("text/plain")), Number(b.dataset.basket)); });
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
  host.innerHTML = `<div class="pq pq-memory"><div class="pq-mem n${cards.length}">${cards.map((x) => `
    <button type="button" class="pq-mc" data-mc="${x.i}" aria-label="Card ${x.i + 1}" style="--i:${x.i}"><span class="pq-mc-in"><span class="pq-mc-back">?</span><span class="pq-mc-face ${x.face}"${x.face === "greek" ? ' lang="el"' : ""}>${x.pic ? c.pic(x.pic) : esc(x.text)}</span></span></button>`).join("")}</div>
    <p class="pq-sub">Find the ${cards.length / 2} pairs</p></div>`;
  const elOf = (i) => host.querySelector(`[data-mc="${i}"]`);
  const flip = (i, on) => { cards[i].open = on; elOf(i).classList.toggle("open", on); };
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
      [a, z].forEach((y) => elOf(y.i).classList.add("done"));
      c.sfx.match?.();
      c.fx?.burst(elOf(z.i), "#34d399", 0.5);
      if (cards.every((y) => y.done)) finish();
    } else {
      tries.set(a.word, (tries.get(a.word) || 0) + 1);
      tries.set(z.word, (tries.get(z.word) || 0) + 1);
      lock = true;
      setTimeout(() => { flip(a.i, false); flip(z.i, false); lock = false; }, reduced() ? 500 : 900);
    }
  });
  function finish() {
    over = true;
    const words = [...new Set(cards.map((x) => x.word))].map((w) => ({ english: w, right: (tries.get(w) || 0) <= 1 }));
    const share = words.filter((w) => w.right).length / words.length;
    setTimeout(() => c.done({ right: share >= 0.75, share, hinted: hinted > 0, words, correct: "" }), 400);
  }
  return {
    hint() {
      if (over || lock || hinted >= 1) return false;
      hinted++;
      lock = true;
      const shut = cards.filter((x) => !x.open && !x.done);
      shut.forEach((x) => flip(x.i, true));
      setTimeout(() => { shut.forEach((x) => flip(x.i, false)); lock = false; }, 1400);
      return true;
    },
    key() { return false; },
    stop() { if (!over) { cards.forEach((x) => flip(x.i, true)); finish(); } },
  };
}

/* ── Word rain ─────────────────────────────────────────────────────── */
function rain(host, item, c) {
  let r = 0;
  let over = false;
  let hinted = 0;
  let slow = 1;
  const results = [];
  const timers = [];
  host.innerHTML = `<div class="pq pq-rain">
    <div class="pq-rain-clue" data-clue></div>
    <div class="pq-sky" data-sky><div class="pq-ground"></div></div>
    <p class="pq-sub" data-left></p>
  </div>`;
  const sky = host.querySelector("[data-sky]");
  const clue = host.querySelector("[data-clue]");
  function round() {
    const rd = item.rounds[r];
    host.querySelector("[data-left]").textContent = `Word ${r + 1} of ${item.rounds.length}`;
    clue.innerHTML = `${rd.pic ? `<span class="pq-pic">${c.pic(rd.pic)}</span>` : ""}${rd.text ? `<span class="pq-text" lang="el">${esc(rd.text)}</span>` : ""}`;
    sky.querySelectorAll(".pq-drop").forEach((d) => d.remove());
    let decided = false;
    const lanes = [...rd.options.keys()].sort(() => Math.random() - 0.5);
    rd.options.forEach((w, k) => {
      const d = document.createElement("button");
      d.type = "button";
      d.className = "pq-drop";
      d.textContent = w;
      const dur = (6.5 + Math.random() * 2.5) * slow * (reduced() ? 1.4 : 1);
      d.style.cssText = `left:${14 + lanes[k] * (72 / Math.max(1, rd.options.length - 1))}%;animation-duration:${dur}s;animation-delay:${k * 0.35}s`;
      d.addEventListener("click", () => decide(w === rd.word, d));
      if (w === rd.word) d.addEventListener("animationend", () => decide(false, null, true));
      sky.append(d);
    });
    function decide(right, d, landed = false) {
      if (decided || over) return;
      decided = true;
      results.push({ english: rd.word, right });
      sky.querySelectorAll(".pq-drop").forEach((x) => {
        x.disabled = true;
        if (x.textContent === rd.word) x.classList.add(right ? "caught" : "shown");
        else if (x === d) x.classList.add("popped");
        x.style.animationPlayState = "paused";
      });
      if (right) { c.sfx.correct?.({ gain: 0.7 }); c.fx?.burst(d, "#34d399", 0.7); } else c.sfx.wrong?.({ gain: landed ? 0.4 : 0.6 });
      timers.push(setTimeout(() => { r++; if (r < item.rounds.length) round(); else finish(); }, 1100));
    }
  }
  function finish(timeout = false) {
    over = true;
    timers.forEach(clearTimeout);
    sky.querySelectorAll(".pq-drop").forEach((x) => { x.disabled = true; x.style.animationPlayState = "paused"; });
    const words = item.rounds.map((rd, k) => results[k] || { english: rd.word, right: false });
    const share = words.filter((w) => w.right).length / words.length;
    c.done({ right: share >= 0.66, share, timeout, hinted: hinted > 0, words, correct: "" });
  }
  timers.push(setTimeout(round, 300));
  return {
    hint() {
      if (over || hinted) return false;
      hinted++;
      slow = 1.6;
      sky.querySelectorAll(".pq-drop").forEach((x) => { x.style.animationDuration = `${parseFloat(x.style.animationDuration) * 1.6}s`; });
      return true;
    },
    key(e) {
      const i = /^[1-4]$/.test(e.key) ? Number(e.key) - 1 : -1;
      const drops = [...sky.querySelectorAll(".pq-drop:not([disabled])")].sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left));
      if (drops[i]) { drops[i].click(); return true; }
      return false;
    },
    stop() { if (!over) finish(true); },
    destroy() { timers.forEach(clearTimeout); },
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
    card.innerHTML = `${rd.pic ? `<span class="pq-pic">${c.pic(rd.pic)}</span>` : `<span class="pq-text" lang="el">${esc(rd.text)}</span>`}<span class="pq-eq">=</span><b>${esc(rd.show)}</b>`;
    card.animate?.([{ transform: "scale(.92)", opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 160 });
  };
  const answer = (yes) => {
    if (over) return;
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
    setTimeout(show, 160);
  };
  rounds.forEach((x, k) => { x.alt = x.truth ? rounds[(k + 1) % rounds.length].word : x.word; });
  host.querySelectorAll("[data-ans]").forEach((b) => b.addEventListener("click", () => answer(b.dataset.ans === "1")));
  show();
  const tick = setInterval(() => {
    left--;
    host.querySelector("[data-clock]").textContent = String(Math.max(0, left));
    if (left <= 5 && left > 0) c.sfx.tick?.({ gain: 0.6 });
    if (left <= 0) finish();
  }, 1000);
  function finish() {
    if (over) return;
    over = true;
    clearInterval(tick);
    host.querySelectorAll("[data-ans]").forEach((b) => { b.disabled = true; });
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
    destroy() { clearInterval(tick); },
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
    <div class="pq-balloons" data-balloons>${Array.from({ length: lives }, (_, k) => `<span class="pq-balloon" style="--k:${k}"><i></i></span>`).join("")}</div>
    ${clueHtml(item, c)}
    <div class="pq-slots" data-slots></div>
    ${keyboardHtml(false)}
  </div>`;
  const slots = host.querySelector("[data-slots]");
  const draw = () => {
    slots.innerHTML = word.map((ch, i) => (ch === " " ? `<i class="pq-space"></i>` : `<span class="pq-box${found.has(i) ? " open" : ""}">${found.has(i) ? esc(ch) : ""}</span>`)).join("");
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
    if (won) host.querySelectorAll(".pq-balloon:not(.pop)").forEach((b) => b.classList.add("fly"));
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
    const right = i === item.wrong;
    btns.forEach((b) => { b.disabled = true; });
    const wrongEl = btns[item.wrong];
    wrongEl.classList.add(right ? "found" : "shown");
    wrongEl.innerHTML = `<s>${esc(item.tokens[item.wrong])}</s><b>${esc(item.fix)}</b>`;
    if (!right && btns[i]) btns[i].classList.add("miss");
    if (item.why) { const e = host.querySelector(".pq-explain"); e.hidden = false; e.textContent = item.why; }
    c.done({ right, timeout, hinted, correct: item.fix, words: item.words.map((w) => ({ english: w, right })) });
  };
  btns.forEach((b, i) => b.addEventListener("click", () => pick(i)));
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
