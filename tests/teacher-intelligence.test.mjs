import test from "node:test";
import assert from "node:assert/strict";
import { parseRequest, mergeAiPlan, needsAi, findBookUnits } from "../desktop/renderer/studio/assistant.js";

test("Greek and mixed requests work without an AI round trip", () => {
  const request = "Κουιζ PP2 ενοτητες 2 και 5, χωρις ακροαση, 20 λεπτα, δυο εκδοχες";
  const p = parseRequest(request);
  assert.equal(needsAi(request, p), false);
  assert.deepEqual(p.source.units, [2, 5]);
  assert.deepEqual(p.dropSkills, ["listening"]);
  assert.deepEqual([p.kind, p.length, p.versions], ["quiz", "quiz", 2]);
  assert.equal(parseRequest("Υπαγόρευση 8 προτάσεις για την ενότητα 3").count, 8);
  assert.equal(parseRequest("τεστ χωρίς ελληνικά").greek, false);
});

test("ranges, lists and quantities are distinct", () => {
  assert.deepEqual(findBookUnits("units 2, 4–6 and 8").units, [2, 4, 5, 6, 8]);
  assert.deepEqual(findBookUnits("ενότητες 2 έως 5, 2 εκδοχές").units, [2, 3, 4, 5]);
  assert.deepEqual(findBookUnits("unit 4, 8 sentences").units, [4]);
  assert.deepEqual(findBookUnits("unit 2 and unit 6").units, [2, 6]);
});

test("AI can fill gaps without changing a teacher's instructions", () => {
  const p = parseRequest("easy test for unit 5 without listening, with pictures", { bookId: "CPP2" });
  const result = mergeAiPlan(p, { kind: "quiz", source: { kind: "topic", topic: "pets" }, difficulty: "harder", pictures: false, skills: ["reading","listening"] });
  assert.deepEqual(result, { ...p, skills: ["reading"] });
  assert.deepEqual(mergeAiPlan(p, { skills: "reading", source: { kind: "unit", units: "2" } }), p);
});
