/* Paper designs (studio/paper-themes.js): a design is only CSS over the same paper. Classic sheets are exactly as
 * before, a design never changes a word of the sheet, every rule stays inside its own design, black & white designs
 * use no colour, colour designs stay legible (white on their accents) and so print as clear greys in black & white. */
import test from "node:test";
import assert from "node:assert/strict";
import { renderDictation, renderLingoLauncher, renderAnswerKey, normalizeWorksheetExercises, WORKSHEET_PRINT_CSS } from "../desktop/renderer/app.js";
import {
  PAPER_THEMES, PAPER_THEMES_CSS, PAPER_THEME_FONTS, DEFAULT_PAPER_THEME, paperThemeKey, paperThemeClass, themesForClass,
} from "../desktop/renderer/studio/paper-themes.js";
import { renderStudentPaper, renderTeacherPack } from "../desktop/renderer/studio/doc-render.js";
import { testDefaults, makePart, buildTestDoc } from "../desktop/renderer/studio/test-builder.js";
import { themeInHtml } from "../desktop/renderer/js/fonts.js";
import fs from "node:fs";

const I = (prompt, answer, more = {}) => ({ prompt, answer, ...more });
const ex = (typeId, items, more = {}) => ({ number: 1, typeId, instruction: "", items: items.map((it, i) => ({ number: i + 1, ...it })), ...more });
const unit = (meta = {}) => normalizeWorksheetExercises({
  meta: { classProfile: "B_SENIOR", layout: { dictation: { greekHelp: false } }, ...meta },
  lingoLauncher: { vocabulary: [{ english: "track", greek: "πίστα" }, { english: "medal", greek: "μετάλλιο" }], practice: [ex("L01", [I("I won a gold ________.", "medal")])] },
  dictation: { exercises: [ex("D04", [I("a running ________", "track")]), { ...ex("D01", [I("She has a ________.", "medal")], { wordBank: ["medal", "track"] }), number: 2 }] },
});
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const IDS = PAPER_THEMES.filter((t) => t.id !== "classic").map((t) => t.id).join("|");
const RENDER = [renderLingoLauncher, renderDictation, renderAnswerKey];

test("a unit without a design, or with an unknown one, prints exactly as before (Classic)", () => {
  const plain = unit();
  for (const render of RENDER) {
    const html = render(plain);
    assert.doesNotMatch(html, /\bpt-/, "no design class on a classic sheet");
    assert.equal(render(unit({ paperTheme: "classic" })), html);
    assert.equal(render(unit({ paperTheme: "neon-2099" })), html, "an unknown design falls back to Classic");
  }
  assert.equal(paperThemeKey(undefined), DEFAULT_PAPER_THEME);
  assert.equal(paperThemeClass("classic"), "");
});

test("every design changes only the look: the same words, lines and letters on every sheet", () => {
  for (const t of PAPER_THEMES) {
    const themed = unit({ paperTheme: t.id });
    for (const render of RENDER) {
      const html = render(themed);
      if (t.id !== "classic") assert.match(html, new RegExp(`class="worksheet [^"]*\\bpt-${t.id}\\b`), `${t.id} marks the sheet`);
      assert.equal(text(html), text(render(unit())), `${t.id}: same content`);
      assert.equal(themeInHtml(html), t.id, "the PDF export finds the design (for its fonts)");
    }
  }
  // An export can ask for a design without changing the unit (Agent Bridge).
  assert.match(renderDictation(unit(), { paperTheme: "magazine" }), /pt-magazine/);
});

test("each design's rules stay inside it and come after the base rules they refine", () => {
  const rules = PAPER_THEMES_CSS.replace(/\/\*[\s\S]*?\*\//g, "").match(/[^{}]+\{[^{}]*\}/g) || [];
  assert.ok(rules.length > 150);
  for (const rule of rules) {
    const selector = rule.slice(0, rule.indexOf("{")).trim();
    // Split on top-level commas only (":is(a, b)" stays whole).
    let depth = 0, part = "";
    const parts = [];
    for (const ch of selector) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && !depth) { parts.push(part.trim()); part = ""; } else part += ch;
    }
    parts.push(part.trim());
    for (const p of parts) assert.match(p, new RegExp(`^\\.worksheet\\.pt-(${IDS})(?![a-z])`), `scoped: ${p}`);
  }
  assert.ok(WORKSHEET_PRINT_CSS.indexOf(PAPER_THEMES_CSS) > WORKSHEET_PRINT_CSS.indexOf(".worksheet.density-comfortable .ex-item"), "after the density rules");
  for (const t of PAPER_THEMES.filter((x) => x.id !== "classic")) assert.ok(PAPER_THEMES_CSS.includes(`.worksheet.pt-${t.id}`), `${t.id} has rules`);
});

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const c = hex(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b = "#ffffff") => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const block = (id) => PAPER_THEMES_CSS.split("\n").filter((l) => new RegExp(`\\.pt-${id}(?![a-z])`).test(l)).join("\n");

test("black & white designs use no colour; colour designs keep white text legible on every accent", () => {
  for (const t of PAPER_THEMES) {
    const colours = (block(t.id).match(/#[0-9a-f]{6}\b/gi) || []);
    if (t.print === "bw") {
      for (const c of colours) { const [r, g, b] = hex(c); assert.ok(r === g && g === b, `${t.id}: ${c} is a grey`); }
    } else {
      // Accents that carry white text: badges, numbers, picked options.
      const accents = [...block(t.id).matchAll(/--acc(?:-2)?:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1]);
      assert.ok(accents.length, `${t.id} has accents`);
      for (const a of accents) assert.ok(contrast(a) >= 4.5, `${t.id}: white on ${a} is ${contrast(a).toFixed(2)}:1`);
      // The writing ink stays near-black.
      const ink = /--ink:\s*(#[0-9a-f]{6})/i.exec(block(t.id))?.[1];
      assert.ok(ink && contrast(ink) >= 14, `${t.id}: ink ${ink}`);
    }
  }
});

test("designs suit classes, carry their fonts, and the font files are there", () => {
  assert.ok(themesForClass("A_SENIOR").includes("bright") && themesForClass("A_SENIOR").includes("comic"));
  assert.ok(themesForClass("E_SENIOR").includes("editorial"));
  assert.deepEqual(themesForClass("NOPE"), []);
  const fonts = new URL("../desktop/renderer/assets/fonts/", import.meta.url);
  const files = { Literata: ["literata-latin.woff2", "literata-greek.woff2", "literata-italic-latin.woff2", "literata-italic-greek.woff2"], Geologica: ["geologica-latin.woff2", "geologica-greek.woff2"], Fredoka: ["fredoka-latin-wght-normal.woff2"] };
  for (const families of Object.values(PAPER_THEME_FONTS)) {
    for (const f of families) for (const file of files[f]) assert.ok(fs.statSync(new URL(file, fonts)).size > 1000, file);
  }
  for (const t of PAPER_THEMES) {
    assert.ok(t.name && t.blurb && t.goodFor && t.layout && ["bw", "color"].includes(t.print), t.id);
  }
  assert.ok(PAPER_THEMES.filter((t) => t.print === "bw").length >= 5 && PAPER_THEMES.filter((t) => t.print === "color").length >= 4);
});

test("Test Maker papers take the design from their layout, and stay classic without one", () => {
  const level = "B_SENIOR";
  const part = { ...makePart("vocabulary", "V-MC", level), id: "p1", items: 2 };
  const doc = buildTestDoc({ ...testDefaults(level), parts: [part] }, { sections: [{ id: "p1", items: [
    { prompt: "A ___ is an animal.", options: ["cat", "car", "cup"], answer: "cat" },
    { prompt: "We drink from a ___.", options: ["cat", "car", "cup"], answer: "cup" },
  ] }] }, { levelId: level, meta: {} });
  doc.meta.layout = {};
  const plain = renderStudentPaper(doc);
  assert.doesNotMatch(plain, /\bpt-/);
  doc.meta.layout = { paperTheme: "inksaver" };
  assert.match(renderStudentPaper(doc), /class="worksheet studio-sheet [^"]*pt-inksaver/);
  assert.match(renderTeacherPack(doc), /pt-inksaver/);
  assert.equal(text(renderStudentPaper(doc)), text(plain));
});

test("Clear Read is the plain sheet; sheets saved with the first Clear Read keep that name", () => {
  assert.equal(PAPER_THEMES.find((t) => t.id === DEFAULT_PAPER_THEME).name, "Clear Read");
  assert.equal(PAPER_THEMES.filter((t) => t.name === "Clear Read").length, 1);
  assert.equal(paperThemeKey("clear"), "classic");
  assert.equal(paperThemeClass("clear"), "");
  for (const render of RENDER) assert.equal(render(unit({ paperTheme: "clear" })), render(unit()), "an old Clear Read unit prints the plain sheet");
  assert.doesNotMatch(PAPER_THEMES_CSS, /\.pt-clear\b/);
});

test("Learning Path: a trail of stops with a self-check on the children's sheets, none on the answer key", () => {
  const path = PAPER_THEMES.find((t) => t.id === "path");
  assert.ok(path && path.print === "color" && themesForClass("A_SENIOR").includes("path"));
  const css = block("path");
  assert.match(css, /\.ex-head::after \{ content: "How did I do\?"/);
  assert.match(css, /\.pt-path:not\(\.answer-key-sheet\)[^{]*\.ex-head::after/, "the faces stay off the answer key");
  assert.match(css, /\.v-top::after/, "a box to tick beside each word to learn");
  assert.match(css, /data:image\/svg\+xml,/, "the faces are drawn, not typed glyphs a PDF font may lack");
  assert.match(renderAnswerKey(unit({ paperTheme: "path" })), /class="worksheet answer-key-sheet [^"]*pt-path/);
});
