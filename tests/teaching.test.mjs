import test from "node:test";
import assert from "node:assert/strict";
import { getProfilePromptBlock, worksheetRank, CLASS_PROFILES } from "../desktop/renderer/app.js";
import { BANDS, TEACHING_KEY, teachingBrief, groupFor, teachingFor } from "../desktop/renderer/studio/teaching.js";
import { reusableFormat, completePlan } from "../desktop/renderer/studio/assistant.js";
import { buildClassMemory, memoryBrief } from "../desktop/renderer/studio/class-memory.js";
import { buildDictationDoc, dictationDefaults, bookSentences, readAloudLines, dictationScore } from "../desktop/renderer/studio/dictation.js";
import { testDefaults, buildTestDoc } from "../desktop/renderer/studio/test-builder.js";
import { SYNCED } from "../desktop/renderer/js/sync/registry.js";
import { explode, implode } from "../desktop/renderer/js/sync/merge.js";

const level = "B_SENIOR";
const store = {
  B_SENIOR: { goal: "cambridge", theme: "nature" },
  "B_SENIOR:group": 2,
  "B_SENIOR:2": { support: "guided", goal: "michigan", help: "english", theme: "untrusted notes" },
};
test("five level guides agree with school profiles and stay within the requested task", () => {
  for (const [id, [band]] of Object.entries(BANDS)) {
    assert.equal(band, CLASS_PROFILES[id].cefr);
    const block = getProfilePromptBlock(id);
    assert.ok(block.includes("TEACHING GUIDE (" + band + ")"));
    assert.match(block, /one defensible answer/);
    assert.match(getProfilePromptBlock(id, null, "dictation"), /Write for the ear/);
    assert.doesNotMatch(getProfilePromptBlock(id, null, "test"), /Items per exercise/);
    assert.match(getProfilePromptBlock(id, null, "vocabulary"), /part of speech/);
  }
  assert.match(teachingBrief("E_SENIOR", "test", { E_SENIOR: {goal:"michigan"} }), /MET Go!/);
  assert.match(teachingBrief("D_SENIOR", "test", { D_SENIOR: {goal:"cambridge"} }), /A2 Key/);
});
test("groups sync separately and invalid values never enter prompts", () => {
  const spec = SYNCED[TEACHING_KEY];
  const parts = explode(spec, JSON.stringify(store));
  assert.equal(parts.size, 3);
  assert.deepEqual(JSON.parse(implode(spec, parts)), store);
  assert.equal(groupFor(level, store), 2);
  assert.equal(teachingFor(level, store).theme, "varied");
  assert.doesNotMatch(teachingBrief(level, "test", store), /untrusted notes|nature & science/i);
  assert.match(teachingBrief(level, "test", store), /single reasoning step/);
  assert.match(teachingBrief(level, "test", {...store, "B_SENIOR:group":1}), /nature & science/i);
});
test("account changes take effect without leaking preferences", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let active = store;
  Object.defineProperty(globalThis, "localStorage", { configurable:true, value:{ getItem:k => k === TEACHING_KEY ? JSON.stringify(active) : null } });
  try {
    assert.equal(completePlan({levelId:level}).greek, false);
    assert.equal(testDefaults(level).greek, false);
    assert.equal(dictationDefaults(level).greek, false);
    assert.equal(buildTestDoc(testDefaults(level), {}).meta.teachingGroup, 2);
    active = {};
    assert.equal(testDefaults(level).greek, true);
    assert.equal(groupFor(level), 1);
  } finally { if (before) Object.defineProperty(globalThis, "localStorage", before); else delete globalThis.localStorage; }
});
test("repeating a format carries structure but leaves prior content behind", () => {
  const p = { kind:"test", levelId:level, source:{kind:"unit", bookId:"CPP2", units:[2,5]}, versions:2, skills:["grammar","reading"], items:4, grammar:["Past Simple"], words:["cat"], title:"Secret", note:"Notes" };
  assert.deepEqual(reusableFormat(p,true), {kind:"test", levelId:level, source:{kind:"unit", bookId:"CPP2", units:[6]}, versions:2, skills:p.skills, items:4});
  assert.equal(reusableFormat({...p, source:{...p.source, units:[9]}}, true), null);
});
test("dictation memory counts only targets read in the selected group", () => {
  const words = [{english:"cat"}, {english:"hat"}];
  const doc = buildDictationDoc(dictationDefaults(level), {sentences:[{text:"My cat is sleeping.", targets:"cat"}, "My cat is sleeping!"]}, words);
  assert.equal(doc.sections[0].sentences.length, 1);
  doc.meta.teachingGroup = 2;
  const opts = { docs:[doc], levelId:level };
  assert.equal(buildClassMemory(opts).words.size, 0);
  const memory = buildClassMemory({...opts, group:2});
  assert.deepEqual([...memory.words.keys()], ["cat"]);
  assert.match(memoryBrief(memory), /exposure/);
});
test("coursebook examples are unique and connected dictations use one script", () => {
  const spec = dictationDefaults(level);
  const words = ["cat","hat"].map(english=>({english, example:"The cat wears a hat."}));
  assert.equal(bookSentences(spec,words).length,1);
  const doc = buildDictationDoc({...spec,style:"running"},{text:"Unrelated.",sentences:["The cat wears a hat."]},words);
  assert.deepEqual(readAloudLines(doc), ["The cat wears a hat."]);
  assert.equal(doc.sections[0].strips.join(" "), readAloudLines(doc)[0]);
});
test("out of order test replies cannot silently duplicate a part", () => {
  const spec = testDefaults(level);
  const doc = buildTestDoc(spec, {sections:[{id:spec.parts[1].id,items:[]}]});
  assert.ok(doc.sections[0].problems.includes("the AI did not write this part"));
  assert.ok(!doc.sections[1].problems.includes("the AI did not write this part"));
});
test("worksheet retries prefer complete drafts with fewer errors", () => {
  assert.ok(worksheetRank({issues:[]}) < worksheetRank({issues:["missing word"]}));
  assert.ok(worksheetRank({issues:["missing word"]}) < worksheetRank({issues:[],planMismatch:true}));
});
test("a longer but unusable retry cannot beat a clear dictation with distinct targets", () => {
  const spec = { ...dictationDefaults(level), count: 3 };
  const make = sentences => buildDictationDoc(spec, {sentences}, [{english:"cat"}, {english:"hat"}]);
  const good = make(["My cat likes to sleep.", "I have a blue hat."]);
  const bad = make(["My cat likes to sleep.", "Look over there.", "I like this."]);
  assert.ok(dictationScore(good) > dictationScore(bad));
  assert.equal(dictationScore(make([])), -Infinity);
});
