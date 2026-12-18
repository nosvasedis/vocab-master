/* Projector mode — solving a line on the paper. When the teacher reveals a line, its answer is not just shown in a
 * pill: it is written into the paper the way a child would do it — typed into the gap or the letter boxes, the
 * right option circled (and written into the sentence's gap), the letter stamped into its box, a matching pair
 * joined by a line or the matched meaning lit up, the steps numbered, the groups filled in. Works on every paper
 * the projector shows (worksheets, tests, dictations), as they share their parts (studio/paper-parts.js).
 * Every change is recorded so that hiding the line again puts the paper back as it was. */
import { pillAnswer, choiceIndex, boxLetter, tfMark, splitAnswers, stepNumbers, cellLetters, numberAndWord } from "../../studio/projector-play.js";

// A colour per matched pair, so several lines to one list can be told apart.
const PAIR_COLORS = ["#7c3aed", "#0891b2", "#db2777", "#ea580c", "#059669", "#2563eb", "#ca8a04", "#be123c"];
const undo = new WeakMap();
const links = new WeakMap();

const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const make = (doc, tag, cls, html = "") => { const n = doc.createElement(tag); n.className = cls; n.dataset.pjAdd = ""; if (html) n.innerHTML = html; return n; };
const escHtml = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Handwritten answer, letter by letter. Returns [node, ms until written]. */
function ink(host, text, { cls = "", speed = 42, at = 0 } = {}) {
  const chars = [...String(text)];
  const step = reduced() ? 0 : Math.max(14, Math.min(speed, 950 / Math.max(1, chars.length)));
  const n = make(host.ownerDocument, "span", `pj-ink${cls ? ` ${cls}` : ""}`);
  n.innerHTML = chars.map((ch, i) => `<i style="--d:${Math.round(at + i * step)}ms">${ch === " " ? "&nbsp;" : escHtml(ch)}</i>`).join("");
  return [n, at + chars.length * step + 180];
}

function record(host, fn) {
  if (!undo.has(host)) undo.set(host, []);
  undo.get(host).push(fn);
}
function addClass(host, el, cls) {
  if (!el || el.classList.contains(cls)) return;
  el.classList.add(cls);
  record(host, () => el.classList.remove(cls));
}
function setVar(host, el, name, value) {
  el.style.setProperty(name, value);
  record(host, () => el.style.removeProperty(name));
}

/** The option rows of a line: [{ el, letter, text }]. */
function optionsOf(host) {
  const pics = [...host.querySelectorAll(".st-pic-opt")];
  if (pics.length) return { pics: true, list: pics.map((el) => ({ el, letter: el.querySelector("small")?.textContent?.trim() || "", text: "" })) };
  const opts = [...host.querySelectorAll(".st-opt")];
  return { pics: false, list: opts.map((el) => { const b = el.querySelector("b"); const letter = b?.textContent?.trim() || ""; return { el, letter, text: el.textContent.trim().slice(letter.length).trim() }; }) };
}

/** A hand-drawn loop around an element (two passes, slightly off, like a pencil). */
function ring(host, el, color) {
  const svg = make(host.ownerDocument, "span", "pj-ring", `<svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M 92 14 C 80 1, 22 0, 8 16 C -4 30, 16 48, 50 47 C 86 46, 104 33, 92 13 C 86 6, 70 3, 58 3"/></svg>`);
  if (color) svg.style.color = color;
  el.append(svg);
}

/** Where a node is inside the worksheet, in the worksheet's own (unzoomed) pixels. */
function localBox(ws, node) {
  const w = ws.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  const k = ws.offsetWidth ? w.width / ws.offsetWidth : 1;
  return { x: (r.left - w.left) / k, y: (r.top - w.top) / k, w: r.width / k, h: r.height / k };
}

/** The lettered list a box's letter points into: a matching list, or the endings of beginnings-and-endings. */
function letteredTarget(host, letter) {
  const block = host.closest(".ex-block, .st-sec, section") || host.getRootNode();
  const rows = [...block.querySelectorAll(".match-def-line, .ws-end, .st-bank-line, .st-letter-list li")];
  return rows.find((r) => (r.querySelector("b")?.textContent || "").trim().toUpperCase() === letter) || null;
}

/** A pair joined by a curved line drawn across the gap between two columns. */
function drawLink(ws, from, to, color) {
  let layer = ws.querySelector(":scope > .pj-links");
  if (!layer) {
    layer = ws.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
    layer.setAttribute("class", "pj-links");
    layer.setAttribute("aria-hidden", "true");
    ws.prepend(layer);
  }
  const path = ws.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("pathLength", "1");
  path.style.color = color;
  layer.append(path);
  const item = { from, to, path };
  if (!links.has(ws)) links.set(ws, []);
  links.get(ws).push(item);
  placeLinks(ws);
  return item;
}

/** Redraw every joining line (after a zoom, a resize or Focus). */
export function placeLinks(ws) {
  if (!ws) return;
  const layer = ws.querySelector(":scope > .pj-links");
  if (!layer) return;
  layer.setAttribute("width", ws.offsetWidth);
  layer.setAttribute("height", ws.offsetHeight);
  for (const { from, to, path } of links.get(ws) || []) {
    const shown = from.isConnected && to.isConnected && from.getClientRects().length && to.getClientRects().length;
    path.style.display = shown ? "" : "none";
    if (!shown) continue;
    const a = localBox(ws, from);
    const b = localBox(ws, to);
    const x1 = a.x + a.w + 4;
    const y1 = a.y + a.h / 2;
    const leftward = b.x + b.w / 2 < x1;
    const x2 = leftward ? b.x + b.w + 4 : b.x - 4;
    const y2 = b.y + b.h / 2;
    const dx = Math.max(30, Math.abs(x2 - x1) * 0.45);
    path.setAttribute("d", `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - (leftward ? -dx : dx)} ${y2}, ${x2} ${y2}`);
  }
}

/** The letter flies from the list into the box (a matching list printed somewhere else on the part). */
function flyLetter(ws, fromEl, toEl, letter, color) {
  if (reduced() || !ws) return;
  const a = localBox(ws, fromEl.querySelector("b") || fromEl);
  const b = localBox(ws, toEl);
  const chip = make(ws.ownerDocument, "span", "pj-fly");
  chip.textContent = letter;
  chip.style.background = color;
  chip.style.left = `${a.x}px`;
  chip.style.top = `${a.y}px`;
  ws.append(chip);
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  chip.animate([
    { transform: "translate(0, 0) scale(1)", opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(1.5)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.9)`, opacity: 0.2 },
  ], { duration: 560, easing: "cubic-bezier(.5,0,.3,1)" }).onfinish = () => chip.remove();
}

const EMPTY_LINES = ".st-line";

/**
 * Write a line's answer into the paper. Returns { kind, el, ms }: what was done ("write", "cells", "circle",
 * "box", "match", "steps", "pill"), the element to celebrate on and how long the writing takes.
 */
export function solveLine(host) {
  unsolveLine(host);
  const doc = host.ownerDocument;
  const ws = host.closest(".worksheet");
  const pill = host.querySelector(".teacher-ans-pill");
  const answer = pillAnswer(pill?.textContent || host.dataset.answer || "");
  addClass(host, host, "pj-solved");
  let ms = 0;
  let el = host;
  let kind = "";
  const put = (target, text, opts) => {
    const [n, t] = ink(host, text, opts);
    target.append(n);
    ms = Math.max(ms, t);
    return n;
  };

  // Options to circle (words or pictures); the chosen word also goes into the sentence's gap.
  const { pics, list } = optionsOf(host);
  if (list.length) {
    const i = choiceIndex(answer, list);
    if (i >= 0) {
      const right = list[i];
      addClass(host, right.el, "pj-right");
      list.forEach((o, k) => { if (k !== i) addClass(host, o.el, "pj-dim"); });
      ring(host, right.el, null);
      if (pics) {
        const box = right.el.querySelector(".st-box");
        if (box) put(box, "✓", { cls: "pj-stamp" });
      } else {
        const gap = host.querySelector(".st-line.inline");
        if (gap && right.text) put(gap, right.text, { at: 380 });
      }
      el = right.el;
      kind = "circle";
      ms = Math.max(ms, 650);
      return { kind, el, ms, answer };
    }
  }

  // Steps to number ("b, a, c").
  const steps = [...host.querySelectorAll(".ws-step-row")];
  if (steps.length) {
    const nums = stepNumbers(answer, steps.length);
    if (nums) {
      steps.forEach((row, k) => { const box = row.querySelector(".st-order-box"); if (box) put(box, String(nums[k]), { cls: "pj-stamp", at: k * 170 }); });
      return { kind: "steps", el: host, ms: Math.max(ms, steps.length * 170 + 200), answer };
    }
  }

  // Letter boxes: each empty box gets its letter.
  const cells = host.querySelector(".st-cells");
  if (cells) {
    const letters = cellLetters(answer);
    let k = 0;
    [...cells.querySelectorAll(".st-cword")].forEach((word, i) => {
      [...word.children].forEach((cell, j) => {
        if (!cell.classList.contains("st-cell") || cell.classList.contains("given") || cell.textContent.trim()) return;
        const ch = letters[i]?.[j];
        if (!ch) return;
        const n = make(doc, "i", "pj-cell-ink");
        n.textContent = ch;
        n.style.setProperty("--d", `${reduced() ? 0 : k * 70}ms`);
        cell.append(n);
        addClass(host, cell, "pj-filled");
        k++;
      });
    });
    return { kind: "cells", el: cells, ms: k * 70 + 260, answer };
  }

  // A yes / no or true / false box.
  const tf = host.querySelector(".st-tf-box");
  if (tf && !tf.textContent.trim()) {
    put(tf, tfMark(answer), { cls: "pj-stamp" });
    return { kind: "box", el: tf, ms: Math.max(ms, 380), answer };
  }

  // A letter (or number) box: matching halves, a matching list, a conversation, events in order.
  const letter = boxLetter(answer);
  const box = [...host.querySelectorAll(".st-order-box, .st-box")].find((b) => !b.closest(".st-pic-opt") && !b.textContent.trim());
  const shortLine = host.querySelector(".st-line.short");
  const listed = letter && /^[A-Z]$/.test(letter) ? letteredTarget(host, letter) : null;
  if (letter && (box || (shortLine && listed))) {
    const slot = box || shortLine;
    const color = /^[A-Z]$/.test(letter) ? PAIR_COLORS[(letter.charCodeAt(0) - 65) % PAIR_COLORS.length] : PAIR_COLORS[0];
    put(slot, letter, { cls: "pj-stamp" });
    setVar(host, slot, "--pj-pair", color);
    addClass(host, slot, "pj-paired");
    const target = listed;
    if (target) {
      setVar(host, target, "--pj-pair", color);
      addClass(host, target, "pj-linked");
      const sideBySide = target.matches(".ws-end, .st-half-end");
      if (sideBySide && ws) {
        const link = drawLink(ws, slot, target.querySelector("b") || target, color);
        record(host, () => { link.path.remove(); links.set(ws, (links.get(ws) || []).filter((x) => x !== link)); });
      } else flyLetter(ws, target, slot, letter, color);
      return { kind: "match", el: slot, ms: Math.max(ms, 600), answer };
    }
    return { kind: "box", el: slot, ms: Math.max(ms, 380), answer };
  }

  // A picture dictation: the number on the small line, the word on the other.
  const pd = host.querySelector(".st-dict-pic-lines");
  const nw = numberAndWord(answer);
  if (pd && nw) {
    const [tiny, other] = pd.querySelectorAll(".st-line");
    if (tiny) put(tiny, nw.n, { cls: "pj-stamp" });
    if (other) put(other, nw.word, { at: 200 });
    return { kind: "write", el: other || pd, ms, answer };
  }

  // Gaps in the sentence, then whole lines (sorting groups take one word a line).
  const gaps = [...host.querySelectorAll(".st-line.inline")];
  const lines = gaps.length ? gaps : [...host.querySelectorAll(EMPTY_LINES)];
  if (lines.length) {
    const parts = splitAnswers(answer, lines.length);
    lines.forEach((line, k) => { if (parts[k]) put(line, parts[k], { at: k * 260 }); });
    addClass(host, lines[0], "pj-written");
    return { kind: "write", el: lines[0], ms, answer };
  }

  // Nothing to write into (a table cell, a picture card's line): the answer is written where the pill is.
  if (pill) {
    const n = put(pill.parentElement, answer, { cls: "pj-free" });
    pill.parentElement.insertBefore(n, pill);
    kind = "pill";
    el = n;
  }
  return { kind: kind || "pill", el, ms, answer };
}

/** Hide the answer again: everything the solving added or changed is put back. */
export function unsolveLine(host) {
  host.querySelectorAll("[data-pj-add]").forEach((n) => n.remove());
  (undo.get(host) || []).reverse().forEach((fn) => { try { fn(); } catch { /* gone */ } });
  undo.delete(host);
  host.classList.remove("pj-solved");
}

/** A new drawing of the paper: forget its joining lines. */
export function resetLinks(ws) { if (ws) links.delete(ws); }
