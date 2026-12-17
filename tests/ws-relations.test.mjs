// The word families, opposites and synonyms a class learned reach the Worksheet maker: into the word list, the smart
// mix, Step 3's notes and the prompt.
import test from "node:test";
import assert from "node:assert/strict";
import { mergeTaught, dropTerm, wordListPairs, wsRelationNote, taughtPromptBlock, relationExercises, taughtFlags, taughtCounts, planRelationKinds, WS_REL_TASKS } from "../desktop/renderer/studio/ws-relations.js";
import { addRelation, cleanRelations } from "../desktop/renderer/studio/word-relations.js";
import { analyzeVocabFeatures, pickGenerationPlan, buildUserPrompt } from "../desktop/renderer/app.js";

const word = (english, f = {}) => ({ id: english, english, type: "", greek: "", emojis: "", collocation: "", derivatives: "", synonyms: "", antonyms: "", ...f });

test("each kind feeds the library's exercises that need it", () => {
  assert.deepEqual(WS_REL_TASKS.derivatives.sort(), ["D02", "D10", "L07"]);
  assert.deepEqual(WS_REL_TASKS.antonyms.sort(), ["D05", "L04"]);
  assert.deepEqual(WS_REL_TASKS.synonyms.sort(), ["D06", "L03"]);
});

test("taught words go into the word's field once, and come off again", () => {
  let rel = addRelation({}, "describe", "derivatives", "description, descriptive");
  rel = addRelation(rel, "push", "antonyms", "pull");
  const d = mergeTaught(word("describe", { derivatives: "description (n.) - περιγραφή" }), rel);
  assert.equal(d.derivatives, "description (n.) - περιγραφή, descriptive", "the one already listed is not repeated");
  assert.equal(mergeTaught(d, rel).derivatives, d.derivatives, "merging twice changes nothing");
  assert.equal(mergeTaught(word("push"), rel).antonyms, "pull");
  const plain = word("kid");
  assert.equal(mergeTaught(plain, rel), plain, "a word with nothing taught is left as it is");
  assert.equal(dropTerm("pull - τραβώ, drag", "pull"), "drag");
  assert.equal(dropTerm(d.derivatives, "descriptive"), "description (n.) - περιγραφή");
});

test("the pairs: the class's first, and counted per kind", () => {
  const rel = addRelation({}, "push", "antonyms", "pull");
  const words = [mergeTaught(word("push"), rel), word("useful", { antonyms: "useless - άχρηστος" }), word("bug", { synonyms: "insect" })];
  const pairs = wordListPairs(words, rel);
  assert.deepEqual(pairs[0], { english: "push", kind: "antonyms", term: "pull", mine: true });
  assert.ok(pairs.some((p) => p.english === "useful" && p.term === "useless" && !p.mine));
  assert.equal(pairs.filter((p) => p.english === "push").length, 1, "a taught word in the field is one pair");
  assert.deepEqual(taughtCounts(rel), { antonyms: 1 });
  assert.deepEqual(taughtFlags(rel), { hasAntonyms: true });
});

test("Step 3 says which pairs an exercise uses, and nothing for others", () => {
  const rel = addRelation({}, "push", "antonyms", "pull");
  const words = [mergeTaught(word("push"), rel), word("useful", { antonyms: "useless" })];
  const note = wsRelationNote("D05", words, rel);
  assert.match(note, /your class learned first/);
  assert.match(note, /push ↔ pull/);
  assert.equal(wsRelationNote("D01", words, rel), "");
  assert.equal(wsRelationNote("D02", words, rel), "", "no families: the exercise's own 'needs' note speaks");
  assert.match(wsRelationNote("D02", [word("describe", { derivatives: "description" })], {}), /DESCRIBE → description/);
  assert.doesNotMatch(wsRelationNote("D05", [word("a<b", { antonyms: "x" })], {}), /a<b/, "escaped");
});

test("the route follows the class: families are a stretch for A Senior", () => {
  const a = relationExercises("derivatives", "A_SENIOR");
  assert.deepEqual(a.fits, []);
  assert.ok(a.later.length);
  assert.ok(relationExercises("antonyms", "A_SENIOR").fits.includes("D05"));
  assert.ok(relationExercises("derivatives", "C_SENIOR").fits.includes("L07"));
});

test("the prompt names the taught pairs for the plan's exercises only", () => {
  const rel = cleanRelations({ push: { antonyms: ["pull"] }, describe: { derivatives: ["description"] } });
  assert.deepEqual(planRelationKinds({ dictationTypes: ["D01", "D05"], lingoTypes: ["L01"] }), { antonyms: ["D05"] });
  const block = taughtPromptBlock(rel, { dictationTypes: ["D01", "D05"], lingoTypes: ["L01"] });
  assert.match(block, /TAUGHT IN CLASS/);
  assert.match(block, /push ↔ pull/);
  assert.doesNotMatch(block, /description/, "no family exercise in the plan");
  assert.equal(taughtPromptBlock(rel, { dictationTypes: ["D01"] }), "");
  const form = { inputMode: "structured", bookTitle: "B", unit: "1", pageRange: "", classProfile: "B_SENIOR", vocabRows: [{ english: "push", antonyms: "pull", fieldToggles: { antonyms: true } }], taughtRelations: rel };
  const prompt = buildUserPrompt(form, { dictationTypes: ["D05"], lingoTypes: [] }, []);
  assert.match(prompt, /TAUGHT IN CLASS[\s\S]*push ↔ pull/);
});

test("Lingo's mix always brings an exercise for what the class learned, when one suits the class", () => {
  const rows = [
    { english: "push", antonyms: "pull", fieldToggles: { antonyms: true } },
    ...["track", "medal", "coach", "race", "shape", "team", "cheer", "score", "goal", "win", "prize"].map((english) => ({ english, fieldToggles: {} })),
  ];
  const taught = analyzeVocabFeatures({ vocabRows: rows, taughtRelations: { push: { antonyms: ["pull"] } } });
  assert.deepEqual(taught.taught, { hasAntonyms: true });
  assert.deepEqual(analyzeVocabFeatures({ vocabRows: rows }).taught, {});
  for (let i = 0; i < 25; i++) {
    const plan = pickGenerationPlan("B_SENIOR", { vocabFeatures: taught, dictationCount: 4, lingoCount: 2, forceRandom: true });
    const all = [...plan.dictationTypes, ...plan.lingoTypes];
    assert.ok(all.includes("D05") || all.includes("L04"), `an opposites exercise in ${all.join(" ")}`);
  }
});
