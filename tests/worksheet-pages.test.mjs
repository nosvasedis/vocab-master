import test from "node:test";
import assert from "node:assert/strict";
import { pagePlan, printSettings, exerciseRows } from "../desktop/renderer/studio/worksheet-pages.js";
import { wsItemView, wsItemHtml } from "../desktop/renderer/studio/ws-paper.js";
import { normalizeItem } from "../desktop/renderer/studio/doc-model.js";
import { normalizeWorksheetExercises } from "../desktop/renderer/app.js";

const rows = n => Array.from({ length: n }, (_, i) => ({ top: 10*i, bottom: 10*i+10 }));
test("A4 reserves the repeated instruction and bank only at a continuation start", () => {
  const blocks = rows(8);
  for (const b of blocks.slice(1)) Object.assign(b, { continuation: true, repeatHeight: 20 });
  assert.deepEqual(pagePlan(blocks, 50).map(p => p.length), [5, 3]);
  assert.deepEqual(pagePlan(blocks, 80).map(p => p.length), [8]);
  blocks[3].force = true;
  const pages = pagePlan(blocks, 50);
  assert.equal(pages[1][0], blocks[3]);
  assert.deepEqual(pages.slice(1).map(p => p.length).sort(), [2, 3]);
});
test("A4 auto balances rows and respects forced starts, even against a smaller target", () => {
  const blocks = rows(8);
  assert.deepEqual(pagePlan(blocks, 60).map(p => p.length), [4, 4]);
  blocks[2].force = blocks[5].force = true;
  const pages = pagePlan(blocks, 60, 1);
  assert.deepEqual(pages.map(p => p.length), [2, 3, 3]);
  assert.deepEqual(pages.flat(), blocks);
});
test("A4 avoids splitting an exercise where possible and never pads with empty pages", () => {
  const blocks = rows(6);
  blocks[3].continuation = true;
  assert.notEqual(pagePlan(blocks, 40)[1][0], blocks[3]);
  assert.equal(pagePlan(blocks, 100, 4).length, 4);
  assert.equal(pagePlan(blocks, 100, 20).length, 6);
  assert.deepEqual(pagePlan(blocks, 5).flat(), blocks);
  assert.deepEqual(pagePlan([], 100), []);
  assert.deepEqual(printSettings({ target: -1, inset: "bad", breaks: "no" }), printSettings());
});
test("A4 preserves order and every block once across many targets and sizes", () => {
  for (let n = 1; n <= 35; n++) {
    const blocks = rows(n);
    for (let i = 7; i < n; i += 7) blocks[i].force = true;
    for (const target of [0, 1, 4, 10, 20]) {
      const pages = pagePlan(blocks, 33, target);
      assert.deepEqual(pages.flat(), blocks);
      assert.ok(pages.every(p => p.length && p.length <= 3 && !p.slice(1).some(b => b.force)));
    }
  }
});
test("sentence choices always leave one gap when options move below the line", () => {
  for (const typeId of ["L02", "D03", "D18", "D24"]) {
    for (const prompt of ["The sky is (blue / red).", "The sky is. (blue / red)", "The sky is blue. (blue / red)", "The sky is __. (blue / red)", "The sky is ________. (blue / red)", "The sky is ＿＿＿＿. (blue / red)"]) {
      const item = { prompt, answer: "blue" };
      const view = wsItemView({ typeId }, item);
      assert.equal(view.before, prompt.includes("＿") ? "The sky is ____." : "The sky is ________.", prompt);
      const html = wsItemHtml(view, item);
      assert.equal(html.match(/st-line/g)?.length, 1);
      assert.match(html, /<\/span>\.<\/div>/);
      assert.equal(item.prompt, prompt);
    }
  }
});
test("riddles, word targets and existing mid-sentence gaps stay intact", () => {
  for (const typeId of ["D12", "D05", "L03"]) {
    const v = wsItemView({ typeId }, { prompt: "HOT (cold / tall)", answer: "cold" });
    assert.equal(v.gap, false);
  }
  const v = wsItemView({ typeId: "L02" }, { prompt: "A (blue / red) sky.", answer: "blue" });
  assert.equal(v.mid, true);
  assert.equal(wsItemHtml(v, {}).match(/st-line/g)?.length, 1);
});
test("short malformed worksheet blanks are fixed on load, once", () => {
  const item = { number: 1, prompt: "The sky is _ _ .", answer: "blue" };
  const data = { dictation: { exercises: [{ typeId: "D04", number: 1, items: [item] }] }, lingoLauncher: { vocabulary: [], practice: [] } };
  normalizeWorksheetExercises(data);
  assert.match(item.prompt, /________/);
  const once = item.prompt;
  normalizeWorksheetExercises(data);
  assert.equal(item.prompt, once);
});
test("written worksheet prompts preserve each custom gap width", () => {
  const item = { prompt: "A ____ day in ______________.", answer: "snowy" };
  const html = wsItemHtml(wsItemView({ typeId: "D04", help: "none" }, item), item);
  assert.match(html, /gap-short/);
  assert.match(html, /gap-long/);
});
test("Test Maker repairs explicit gap markers, flags an uncertain omission and leaves reading questions alone", () => {
  const line = (prompt, task = "V-MC") => normalizeItem({ prompt, answer: "blue", options: ["blue", "red"] }, task);
  for (const text of ["The sky is .", "The sky is blue.", "The sky is ＿."]) assert.equal(line(text).item.prompt, "The sky is ________.");
  assert.match(line("The sky is.").problems.join(), /gap/);
  assert.equal(line("Is it blue?", "R-MC").item.prompt, "Is it blue?");
});
// A minimal element: tag classes, children and a top for each node.
const el = (cls, top = 0, children = []) => ({ cls, children, matches: sel => sel.split(",").some(s => s.trim() === "." + cls), getBoundingClientRect: () => ({ top }) });
test("a picture grid breaks between rows of cards, keeping the heading with the first row", () => {
  const cards = [0, 0, 0, 100, 100, 100, 200.4, 200, 200, 300].map(top => el("ex-item", top));
  const head = el("ex-head"), grid = el("pic-grid", 0, cards), note = el("stem-header");
  const rows = exerciseRows(el("ex-block", 0, [head, grid, note]));
  assert.deepEqual(rows.map(r => r.length), [4, 3, 3, 2]);
  assert.equal(rows[0][0], head);
  assert.equal(rows.at(-1).at(-1), note);
  assert.deepEqual(rows.flat().filter(n => n.cls === "ex-item"), cards);
  assert.equal(exerciseRows(el("ex-block", 0, [head, el("pic-grid", 0, [cards[0]])])).length, 1, "one card cannot break");
  assert.equal(exerciseRows(el("ex-block", 0, [head, el("ws-sort-grid", 0, cards)])).length, 1, "other grids stay whole");
});
test("question lines break one by one and keep any node between them", () => {
  const head = el("ex-head"), lines = [1, 2, 3].map(i => el("ex-item", i * 10)), extra = el("word-bank");
  const rows = exerciseRows(el("ex-block", 0, [head, lines[0], lines[1], extra, lines[2]]));
  assert.deepEqual(rows, [[head, lines[0]], [lines[1], extra], [lines[2]]]);
});
