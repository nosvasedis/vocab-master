/* The "Paper design" card in Step 4's inspector: a small drawn page per design (studio/paper-themes.js), black & white
 * printers first, a tag on the designs that suit the unit's class. The card mounts itself above "A4 · Print & PDF"
 * (found by its id, so it fits the inspector of Vocab Master 4 and 5 alike) and brings its own styles. */
import { PAPER_THEMES, paperTheme, paperThemeKey, themesForClass } from "../studio/paper-themes.js";

/** "B_SENIOR" → "B Senior" (the tag on the designs that suit the unit's class). */
const classLabel = (id) => { const m = /^([A-E])_SENIOR$/.exec(id || ""); return m ? `${m[1]} Senior` : ""; };
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* A miniature A4 page per design (60 × 78), drawn in the design's own manner and layout, so the tiles differ at a
 * glance: panels and speech bubbles, squared paper, a side column, colour cards… */
const bar = (x, y, w, o = 0.75, c = "#1a1a1a", h = 1.8) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${c}" opacity="${o}"/>`;
const ln = (x1, y, x2, c = "#1a1a1a", w = 0.5, dash = "") => `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
const circ = (x, y, r, stroke, fill = "#fff", w = 0.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
/** Three question lines: number, a few words, a writing line. */
const rows = (x, y, { num = "circle", c = "#1a1a1a", step = 5.4, n = 3, w = 0.55, right = 54, numFill = "#fff" } = {}) => Array.from({ length: n }, (_, k) => {
  const yy = y + k * step;
  const mark = num === "circle" ? circ(x + 1.6, yy, 1.6, c, numFill, w)
    : num === "text" ? `<text x="${x}" y="${yy + 1.3}" font-family="Georgia, serif" font-size="3.4" font-weight="700" fill="${c}">${k + 1}${num === "text" ? "." : ""}</text>`
    : `<text x="${x}" y="${yy + 1.3}" font-family="Segoe Print, cursive" font-size="3.4" font-weight="700" fill="${c}">${k + 1})</text>`;
  return `${mark}${bar(x + 5, yy - 0.8, 14 - k * 2.5, 0.5, "#1a1a1a", 1.6)}${ln(x + 21 - k * 2.5, yy + 0.9, right, "#1a1a1a", 0.5)}`;
}).join("");
const title = (x, y, text, { font = "Segoe UI, Arial, sans-serif", size = 6, weight = 800, fill = "#111", up = false } = {}) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-weight="${weight}" font-size="${size}" fill="${fill}"${up ? ' letter-spacing=".3"' : ""}>${up ? text.toUpperCase() : text}</text>`;
const page = (inner, defs = "", bg = "#fff") => `<svg viewBox="0 0 60 78" aria-hidden="true" class="ptp-mini"><defs>${defs}</defs><rect x=".5" y=".5" width="59" height="77" rx="2" fill="${bg}" stroke="#d6d8e1"/>${inner}</svg>`;

const DRAW = {
  classic: () => page(`<rect x="5" y="5" width="50" height="12" rx="2" fill="#fff" stroke="#111" stroke-width="1"/><rect x="5.5" y="5.5" width="2" height="11" fill="#111"/>${title(10, 13.4, "Dictation")}
    ${[22, 48].map((y) => `<rect x="5" y="${y}" width="15" height="5" rx="1.6" fill="#fff" stroke="#111" stroke-width=".8"/>${bar(22, y + 1.6, 26)}${rows(6, y + 10)}`).join("")}`),
  path: () => {
    const face = (x, y, c) => `<circle cx="${x}" cy="${y}" r="1.5" fill="#fff" stroke="${c}" stroke-width=".5"/>`;
    const stop = (y) => `<circle cx="8" cy="${y + 2.5}" r="2.6" fill="#ffd43b" stroke="#1f7a4a" stroke-width=".6"/><circle cx="8" cy="${y + 2.5}" r=".9" fill="#1f7a4a"/>
      <rect x="12" y="${y}" width="13" height="5" rx="2.5" fill="#1f7a4a"/>${bar(27, y + 1.6, 15, 0.85, "#1b2320")}${face(46.5, y + 2.4, "#2b8a3e")}${face(50.2, y + 2.4, "#b26a00")}${face(53.9, y + 2.4, "#c2255c")}
      ${rows(12, y + 10, { c: "#1f7a4a", numFill: "#eaf5ee", right: 54 })}`;
    return page(`<rect x="5" y="5" width="50" height="12" rx="4" fill="url(#ptg-path)" stroke="#1f7a4a" stroke-width=".7"/><circle cx="11" cy="11" r="3" fill="#ffd43b"/><path d="M10 9.2v4M10.4 9.4h2.4l-.7 1 .7 1h-2.4z" fill="#1f5135" stroke="#1f5135" stroke-width=".4"/>${title(16, 13.2, "Dictation", { font: "Fredoka, Segoe UI, sans-serif", size: 5.6, weight: 600, fill: "#1f5135" })}
      <line x1="8" y1="24" x2="8" y2="74" stroke="#1f7a4a" stroke-width=".7" stroke-dasharray=".1 1.6" stroke-linecap="round"/>${stop(22)}${stop(48)}`,
    `<linearGradient id="ptg-path" x1="0" x2="1"><stop offset="0" stop-color="#eaf5ee"/><stop offset=".7" stop-color="#fff"/></linearGradient>`);
  },
  inksaver: () => page(`<rect x="5" y="5" width="50" height="12" rx="1.6" fill="#fff" stroke="#555" stroke-width=".4"/>${title(9, 13.4, "Dictation", { weight: 600, fill: "#333" })}
    ${[22, 48].map((y) => `<rect x="5" y="${y}" width="12" height="4.6" rx="1.2" fill="#fff" stroke="#555" stroke-width=".4"/>${bar(19, y + 1.4, 28, 0.55)}${rows(6, y + 10, { c: "#555", w: 0.35 })}`).join("")}`),
  editorial: () => page(`${ln(5, 6, 55, "#111", 2)}${ln(5, 17, 55, "#111", 0.5)}${title(5, 14.2, "Dictation", { font: "Georgia, serif", size: 7, weight: 700 })}
    <text x="30" y="24" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="3.6" fill="#333">— Let’s practise —</text>
    ${[28, 52].map((y) => `${title(5, y + 3.4, "Ex. 1", { font: "Georgia, serif", size: 3.6, weight: 700 })}<line x1="15" y1="${y}" x2="15" y2="${y + 4.4}" stroke="#111" stroke-width=".5"/>${bar(17, y + 1.4, 32)}${rows(5, y + 9.6, { num: "text" })}`).join("")}`),
  notebook: () => page(`<rect x="1" y="1" width="58" height="76" fill="url(#ptg-grid)"/><line x1="6" y1="1" x2="6" y2="77" stroke="#9a9a9a" stroke-width=".35"/><line x1="7.2" y1="1" x2="7.2" y2="77" stroke="#9a9a9a" stroke-width=".35"/>
    <rect x="10" y="5" width="45" height="12" rx="3" fill="#fff" stroke="#333" stroke-width=".7"/>${title(13, 13.6, "Dictation", { font: "Segoe Print, Comic Sans MS, cursive", size: 5.6, weight: 700 })}
    ${[22, 48].map((y) => `<g transform="rotate(-3 17 ${y + 2.5})"><polygon points="10.4,${y} 23.6,${y} 24.4,${y + 1.2} 23.6,${y + 2.5} 24.4,${y + 3.8} 23.6,${y + 5} 10.4,${y + 5} 9.6,${y + 3.8} 10.4,${y + 2.5} 9.6,${y + 1.2}" fill="#dcdcdc"/></g>${bar(27, y + 1.6, 22, 0.8)}${rows(11, y + 10.4, { num: "hand" })}`).join("")}`,
    `<pattern id="ptg-grid" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M3 0H0V3" fill="none" stroke="#e2e2e2" stroke-width=".3"/></pattern>`),
  comic: (pop) => {
    const cap = pop ? "#ffd43b" : "#111", capT = pop ? "#111" : "#fff";
    const dotC = pop ? "#74c0fc" : "#111";
    const panel = (y, h) => `<rect x="6.2" y="${y + 1.2}" width="48" height="${h}" rx=".8" fill="#111"/><rect x="5" y="${y}" width="48" height="${h}" rx=".8" fill="#fff" stroke="#111" stroke-width="1.1"/>
      <g transform="skewX(-8)"><rect x="${8 + y * 0.14}" y="${y + 2.6}" width="13" height="4.6" fill="${cap}" ${pop ? 'stroke="#111" stroke-width=".4"' : ""}/></g>
      <text x="${8.6 + y * 0.0}" y="${y + 5.9}" font-family="Fredoka, Segoe UI, sans-serif" font-size="2.6" font-weight="700" fill="${capT}">EXERCISE</text>
      <rect x="24.5" y="${y + 1.8}" width="26" height="6.2" rx="3" fill="#fff" stroke="#111" stroke-width=".7"/><polygon points="24.8,${y + 4} 22.6,${y + 4.9} 24.8,${y + 5.8}" fill="#fff" stroke="#111" stroke-width=".7"/><rect x="24.9" y="${y + 3.9}" width=".8" height="2" fill="#fff"/>${bar(27, y + 4, 19, 0.8, "#111", 1.6)}
      ${rows(8, y + 12, { w: 0.8, step: 4.6, numFill: pop ? "#fff9db" : "#fff", right: 50 })}`;
    return page(`<rect x="6.4" y="6.4" width="48" height="12" rx=".8" fill="#111"/><rect x="5" y="5" width="48" height="12" rx=".8" fill="#fff" stroke="#111" stroke-width="1.4"/>
      <rect x="37" y="5.7" width="15.3" height="10.6" fill="url(#ptg-dots-${pop ? 1 : 0})"/><line x1="37" y1="5" x2="37" y2="17" stroke="#111" stroke-width="1"/>
      ${title(8, 13.4, "DICTATION", { font: "Fredoka, Segoe UI, sans-serif", size: 5.2, weight: 700 })}${panel(22, 24)}${panel(50, 24)}`,
    `<pattern id="ptg-dots-${pop ? 1 : 0}" width="1.6" height="1.6" patternUnits="userSpaceOnUse"><circle cx=".8" cy=".8" r=".42" fill="${dotC}"/></pattern>`, pop ? "#fffdf2" : "#fff");
  },
  bright: () => {
    const card = (y, c) => `<rect x="5" y="${y}" width="50" height="24" rx="3.4" fill="#fff" stroke="${c}" stroke-width=".9"/><path d="M5 ${y + 3.4}a3.4 3.4 0 0 1 3.4-3.4h43.2a3.4 3.4 0 0 1 3.4 3.4v4.8H5z" fill="${c}"/>
      <rect x="7.4" y="${y + 1.8}" width="12" height="4.2" rx="2.1" fill="#fff"/>${bar(22, y + 3, 26, 0.95, "#fff", 1.6)}${rows(7.4, y + 12.6, { c, step: 4.6, right: 52 })}`;
    return page(`<rect x="5" y="4.5" width="50" height="12" rx="4" fill="#fff" stroke="#1d1b2e" stroke-width=".9"/><rect x="8" y="7" width="1.8" height="7" rx=".9" fill="url(#ptg-rain)"/>${title(12, 12.8, "Dictation", { font: "Fredoka, Segoe UI, sans-serif", size: 5.6, weight: 600, fill: "#1d1b2e" })}
      ${card(21, "#d4432c")}${card(49, "#1971c2")}`,
    `<linearGradient id="ptg-rain" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4432c"/><stop offset=".5" stop-color="#27803a"/><stop offset="1" stop-color="#7048e8"/></linearGradient>`);
  },
  magazine: () => page(`${title(5, 13.4, "Dictation", { font: "Georgia, serif", size: 8.4, weight: 700, fill: "#142629" })}<rect x="5" y="15.4" width="12" height="2.4" fill="#0b7285"/>${ln(5, 19.4, 55, "#0b7285", 1.2)}
    ${[24, 50].map((y) => `${ln(5, y - 1.6, 55, "#c9d6d8", 0.4)}<text x="5" y="${y + 2}" font-family="Segoe UI, sans-serif" font-size="2.4" font-weight="800" letter-spacing=".4" fill="#0b7285">EXERCISE 1</text>${bar(5, y + 4, 13, 0.8, "#142629", 1.5)}${bar(5, y + 6.6, 10, 0.8, "#142629", 1.5)}${bar(5, y + 9.2, 12, 0.8, "#142629", 1.5)}<line x1="20" y1="${y}" x2="20" y2="${y + 20}" stroke="#c9d6d8" stroke-width=".4"/>
      <rect x="22.5" y="${y}" width="32" height="5" fill="#f7f3ea"/><rect x="22.5" y="${y}" width="1" height="5" fill="#0b7285"/>${[0, 1, 2].map((k) => `<text x="23" y="${y + 10.6 + k * 4.8}" font-family="Georgia, serif" font-size="3.2" font-weight="700" fill="#0b7285">${k + 1}</text>${bar(26.4, y + 9.4 + k * 4.8, 10 - k * 2, 0.5, "#142629", 1.4)}${ln(38 - k * 2, y + 11.2 + k * 4.8, 54.5, "#142629", 0.45)}`).join("")}`).join("")}`),
  studio: () => page(`<rect x="5" y="5" width="50" height="12" rx="3" fill="#edf1ff"/><rect x="5" y="5" width="50" height="1.6" fill="url(#ptg-studio)"/>${title(9, 13.6, "Dictation", { font: "Georgia, serif", size: 6, weight: 700, fill: "#141a33" })}
    ${[22, 48].map((y) => `<rect x="5" y="${y}" width="15" height="5" rx="2.5" fill="url(#ptg-studio)"/>${bar(22, y + 1.6, 26, 0.85, "#141a33")}${rows(6, y + 10, { c: "#edf1ff", numFill: "#edf1ff", w: 0 })}`).join("")}`,
    `<linearGradient id="ptg-studio" x1="0" x2="1"><stop offset="0" stop-color="#3b5bdb"/><stop offset="1" stop-color="#0277b6"/></linearGradient>`),
};
function miniPage(t) {
  if (t.id === "comicpop") return DRAW.comic(true);
  if (t.id === "comic") return DRAW.comic(false);
  return (DRAW[t.id] || DRAW.classic)();
}

const CSS = `
.ptp-card .ptp-groups { display: flex; flex-direction: column; gap: 10px; }
.ptp-card .ptp-group-l { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-3); margin: 0 0 6px; }
.ptp-card .ptp-group-l i { flex: none; width: 10px; height: 10px; border-radius: 3px; border: 1px solid var(--text-3); }
.ptp-card .ptp-group-l i.c { border: 0; background: conic-gradient(#e8553d, #f59e0b, #2b8a3e, #1c7ed6, #7048e8, #e8553d); }
.ptp-card .ptp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); gap: 8px; }
.ptp-card .ptp-tile { position: relative; display: flex; flex-direction: column; align-items: stretch; gap: 5px; margin: 0; padding: 6px 6px 7px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--text-2); font: 650 11.5px/1.2 var(--font-ui, system-ui); text-align: center; cursor: pointer; transition: border-color 140ms, box-shadow 140ms, transform 140ms, color 140ms; }
.ptp-card .ptp-tile:hover { border-color: var(--border-strong, var(--text-3)); color: var(--text); transform: translateY(-1px); }
.ptp-card .ptp-tile:focus-visible { outline: none; box-shadow: var(--ring, 0 0 0 3px color-mix(in srgb, var(--brand) 35%, transparent)); }
.ptp-card .ptp-tile[aria-checked="true"] { border-color: var(--brand); color: var(--text); box-shadow: 0 0 0 1.5px var(--brand); background: color-mix(in srgb, var(--brand) 6%, var(--surface)); }
.ptp-card .ptp-tile[aria-checked="true"]::after { content: "✓"; position: absolute; top: -6px; right: -6px; display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: var(--brand); color: #fff; font: 800 10px/1 var(--font-ui, system-ui); box-shadow: 0 0 0 2px var(--surface); }
.ptp-card .ptp-mini { display: block; width: 100%; height: auto; border-radius: 6px; box-shadow: 0 1px 3px rgba(16, 19, 42, 0.12); }
.ptp-card .ptp-fit { position: absolute; top: 4px; left: 4px; padding: 2px 5px; border-radius: 99px; background: color-mix(in srgb, var(--brand) 88%, #000); color: #fff; font: 750 9px/1.1 var(--font-ui, system-ui); letter-spacing: 0.02em; }
.ptp-card .ptp-about { margin: 0; padding: 9px 11px; border-radius: 10px; background: color-mix(in srgb, var(--brand) 6%, var(--surface)); border: 1px solid color-mix(in srgb, var(--brand) 18%, var(--border)); font-size: 12px; line-height: 1.45; color: var(--text-2); }
.ptp-card .ptp-about b { color: var(--text); }
.ptp-card .ptp-about small { display: block; margin-top: 3px; color: var(--text-3); font-size: 11.5px; }
.ptp-card .ptp-layout { display: block; margin-top: 2px; font-size: 10px; font-weight: 600; color: var(--text-3); }
.ptp-card .ptp-title-i { width: 16px; height: 16px; flex: none; color: var(--text-3); }
`;

function ensureCss() {
  if (document.getElementById("ptp-css")) return;
  const style = document.createElement("style");
  style.id = "ptp-css";
  style.textContent = CSS;
  document.head.append(style);
}

const PALETTE = `<svg class="ptp-title-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22a10 10 0 1 1 10-10c0 2.2-1.8 3.4-3.6 3.4h-2.1a1.9 1.9 0 0 0-1.4 3.2c.4.4.6 1 .6 1.5 0 1.1-.9 1.9-2 1.9z"/><circle cx="7.5" cy="10.5" r="1.2"/><circle cx="12" cy="7" r="1.2"/><circle cx="16.5" cy="10.5" r="1.2"/></svg>`;

/**
 * Mount the card before `anchor` (an element). get(): the current design id; classId(): the unit's class
 * (A_SENIOR…); onPick(id): the teacher chose a design. Returns { refresh() } to redraw after a unit changes.
 */
export function mountPaperThemePicker(anchor, { get, classId, onPick }) {
  if (!anchor?.parentElement) return { refresh() {} };
  ensureCss();
  const card = document.createElement("div");
  card.className = "insp-card ptp-card";
  card.id = "paperThemeCard";
  anchor.parentElement.insertBefore(card, anchor);

  function refresh() {
    const current = paperThemeKey(get());
    const suits = new Set(themesForClass(classId?.()));
    const label = classLabel(classId?.());
    const tile = (t) => `<button type="button" class="ptp-tile" role="radio" aria-checked="${t.id === current}" data-paper-theme="${t.id}" title="${esc(`${t.name} — ${t.blurb}`)}">${miniPage(t)}${suits.has(t.id) && label ? `<span class="ptp-fit" title="Suits ${esc(label)}">${esc(label)}</span>` : ""}<span>${esc(t.name)}<small class="ptp-layout">${esc(t.layout || "")}</small></span></button>`;
    const group = (print, name, cls) => `<div><div class="ptp-group-l"><i class="${cls}"></i>${name}</div><div class="ptp-grid" role="radiogroup" aria-label="${name}">${PAPER_THEMES.filter((t) => t.print === print).map(tile).join("")}</div></div>`;
    const t = paperTheme(current);
    card.innerHTML = `<div class="insp-title">${PALETTE}Paper design</div>
      <div class="ptp-groups">${group("bw", "Black &amp; white printer", "")}${group("color", "Colour printer", "c")}</div>
      <p class="ptp-about" aria-live="polite"><b>${esc(t.name)}</b> · ${esc(t.blurb)}<small>${esc(t.goodFor)} · all three sheets, print &amp; PDF. Word files keep the plain Clear Read look. New units start with your last choice.</small></p>`;
  }
  card.addEventListener("click", (e) => {
    const b = e.target.closest("[data-paper-theme]");
    if (!b) return;
    onPick(b.dataset.paperTheme);
    refresh();
    card.querySelector(`[data-paper-theme="${b.dataset.paperTheme}"]`)?.focus({ preventScroll: true });
  });
  // Arrow keys move between the designs, like any radio group.
  card.addEventListener("keydown", (e) => {
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    const tiles = [...card.querySelectorAll("[data-paper-theme]")];
    const at = tiles.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    const next = tiles[(at + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1) + tiles.length) % tiles.length];
    next.click();
  });
  refresh();
  return { refresh };
}
