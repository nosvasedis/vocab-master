import test from "node:test";
import assert from "node:assert/strict";
import {
  CLASS_PROFILES, analyzeVocabFeatures, buildAnswerKeyDocx, buildDictationDocx, buildLingoDocx,
  buildSystemPrompt, getStudentExerciseInstruction, normalizeWorksheetExercises, pickGenerationPlan,
  renderAnswerKey, renderDictation, renderLingoLauncher, validateWorksheet,
} from "../desktop/renderer/app.js";
import { worksheetPreset, WS_TASKS, wsBlock, wsTaskFit } from "../desktop/renderer/studio/worksheet-tasks.js";
import { pairProblem, pairRows } from "../desktop/renderer/studio/worksheet-halves.js";
import { projectorSheets } from "../desktop/renderer/studio/projector-model.js";
import { lineProblem } from "../desktop/renderer/studio/ws-checks.js";
import { splitSteps } from "../desktop/renderer/studio/ws-paper.js";

const words = ["brush", "ride", "open", "feed", "drink"];
const pairs = (typeId, endings) => ({
  number: 1, typeId, items: words.map((prompt, i) => ({ number: i + 1, prompt, answer: endings[i], testsWords: [prompt] })),
});
const unit = () => normalizeWorksheetExercises({
  meta: { classProfile: "A_SENIOR", vocabFromTeacher: true },
  lingoLauncher: {
    vocabulary: words.map(english => ({ english, type: "v" })),
    practice: [pairs("L14", ["my hair", "a horse", "the window", "the cat", "some milk"])],
  },
  dictation: { exercises: [pairs("D30", ["your teeth", "a bike", "the door", "the dog", "some water"])] },
});

test("the 44 exercise cards have instructions and the automatic plan respects all five profiles", () => {
  assert.equal(Object.keys(WS_TASKS).length, 44);
  for (const [typeId, task] of Object.entries(WS_TASKS)) {
    assert.ok(getStudentExerciseInstruction({ typeId, items: [] }), typeId);
    for (const [i, level] of Object.keys(CLASS_PROFILES).entries()) {
      assert.equal(wsTaskFit(typeId, level).fit, i < task.fit[0] ? "stretch" : i > task.fit[1] ? "easy" : "great");
    }
  }
  for (const level of Object.keys(CLASS_PROFILES)) {
    for (const f of [{}, { hasDerivatives: true, hasAntonyms: true, hasSynonyms: true, hasPictures: true }]) {
      for (const n of [3, 4, 5]) {
        const plan = pickGenerationPlan(level, { vocabFeatures: f, dictationCount: n, lingoCount: 2 });
        assert.equal(new Set(plan.dictationTypes).size, n);
        assert.equal(new Set(plan.lingoTypes).size, 2);
        for (const id of [...plan.dictationTypes, ...plan.lingoTypes]) {
          assert.equal(wsTaskFit(id, level).fit, "great", id);
          assert.equal(wsBlock(id, f), "", id);
        }
        for (const kind of ["recall", "recognise"]) assert.ok(plan.dictationTypes.some(id => WS_TASKS[id].kind === kind));
      }
    }
  }
});

test("presets honour omitted sheets, class and kind, even with no related words", () => {
  for (const level of Object.keys(CLASS_PROFILES)) {
    const kinds = name => worksheetPreset(name, level, {}, { dictCount: 3, lingoCount: -1 }).dictation.map(e => WS_TASKS[e.type].kind);
    assert.deepEqual(kinds("balanced"), ["recognise", "recall", "recognise"]);
    assert.deepEqual(kinds("recognise"), Array(3).fill("recognise"));
    assert.deepEqual(kinds("recall"), Array(3).fill("recall"));
    assert.deepEqual(kinds("families"), []);
    assert.equal(worksheetPreset("exam", level, {}, { dictCount: -1, lingoCount: 1 }).lingo.length, 1);
  }
  const f = analyzeVocabFeatures({ vocabRows: [{ english: " ", synonyms: "run" }, ...Array(3).fill({ english: "lion" })] });
  assert.equal(f.hasSynonyms, false);
  assert.equal(f.hasPictures, false);
});

test("a same-size change in exercise type is a mismatch, a teacher's out-of-class choice is a note", () => {
  const data = unit();
  data.generationPlan = { dictationTypes: ["D30"], dictationExerciseCount: 1, lingoTypes: ["L14"], lingoPracticeCount: 1 };
  assert.equal(validateWorksheet(data).planMismatch, false);
  data.lingoLauncher.practice[0].typeId = "L13";
  const report = validateWorksheet(data);
  assert.ok(report.planMismatch);
  assert.match(report.notes.join(" "), /C–E Senior.*stretch.*A Senior/);
});

test("matching keeps one stable bijection for print, key, projector, reopened worksheets and Word", async () => {
  const data = unit();
  assert.deepEqual(validateWorksheet(data).issues, []);
  const sheets = projectorSheets("unit", data);
  const key = renderAnswerKey(data);
  for (const [ex, render, projection] of [[data.dictation.exercises[0], renderDictation, sheets[1]], [data.lingoLauncher.practice[0], renderLingoLauncher, sheets[0]]]) {
    const html = render(data);
    assert.equal((html.match(/class="ws-end"/g) || []).length, 5);
    assert.doesNotMatch(html, /teacher-ans-pill/);
    const rows = pairRows(ex.items);
    for (const row of rows) {
      assert.notEqual(row.item.answer, row.ending);
      assert.equal(rows.find(r => r.letter === row.key[0]).ending, row.item.answer);
      assert.ok(key.includes(row.key));
      assert.ok(projection.html().includes("✓ " + row.key));
    }
    assert.equal(render(normalizeWorksheetExercises(structuredClone(data))), html);
  }
  for (const build of [buildDictationDocx, buildLingoDocx, buildAnswerKeyDocx]) assert.ok((await build(data)).size > 2000);
  const sys = buildSystemPrompt("A_SENIOR", { dictationTypes: ["D30"], lingoTypes: ["L14"] });
  assert.match(sys, /answer = its correct ending/);
});

test("ambiguous duplicates and missing halves are flagged, real cross-sheet copies still count", () => {
  const data = unit();
  const items = data.dictation.exercises[0].items;
  items[0].answer = "my hair";
  assert.match(validateWorksheet(data).issues.join(" "), /same sentence/);
  items[0].answer = "A bike.";
  assert.match(pairProblem(items, 0), /different ending/);
  items[0].answer = "B";
  assert.match(pairProblem(items, 0), /in words/);
  items[0].prompt = "";
  assert.match(pairProblem(items, 0), /beginning/);
});

test("steps and odd words use consistent counts on the sheet and in checks", () => {
  assert.equal(splitSteps("a) Eat. b) Get up. c) Leave.").length, 3);
  assert.match(lineProblem("D21", { prompt: "a) Go. / b) Run. / c) Eat. / d) Sleep. / e) Sit.", answer: "b,a,c,d,e" }), /3–4/);
  assert.match(lineProblem("D11", { prompt: "cat, cat, horse, chair", answer: "chair" }), /different/);
  assert.match(lineProblem("D12", { prompt: "I can fly. (dog / bird)", answer: "bird" }), /three/);
});

test("editing one matching pair keeps the letters of the others", () => {
  const data = unit();
  const ex = data.dictation.exercises[0];
  assert.ok(Number.isInteger(ex.pairSeed));
  const before = pairRows(ex.items, ex.pairSeed).map(r => r.key[0]);
  ex.items[0].answer = "your hair";
  const after = pairRows(ex.items, ex.pairSeed);
  assert.deepEqual(after.map(r => r.key[0]), before);
  assert.ok(renderAnswerKey(data).includes(after[0].key));
  assert.equal(renderDictation(normalizeWorksheetExercises(structuredClone(data))), renderDictation(data));
});
