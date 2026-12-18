// "Meaning from the coursebook" with two meanings of one part of speech: toss (v.) in CPP3 Unit 6 is
// "πετάω κάτι ψηλά" on Student's Book p. 130 and "ανακατεύω (τη σαλάτα)" on Workbook p. 60. Step 1's book part
// and pages decide; when they can't, every meaning is offered and nothing is filled by guessing.
import test from "node:test";
import assert from "node:assert/strict";
import { coursebookSenses, coursebookPlace, coursebookEntryById } from "../desktop/renderer/coursebook-data.js";

const greek = (list) => list.map((e) => e.greek);

test("without pages both meanings of toss (v.) are offered", () => {
  assert.deepEqual(greek(coursebookSenses("toss", "CPP3", 6, { type: "v." })), ["πετάω κάτι ψηλά", "ανακατεύω (τη σαλάτα)"]);
  assert.equal(coursebookSenses("toss", "CPP3", 6, { type: "v.", scope: { pageRange: "", includeSb: true, includeWb: true } }).length, 2);
});

test("the Workbook page picks the salad meaning", () => {
  for (const scope of [{ pageRange: "WB 60" }, { pageRange: "WB 58-61" }, { includeSb: false, includeWb: true }]) {
    assert.deepEqual(greek(coursebookSenses("toss", "CPP3", 6, { type: "v.", scope })), ["ανακατεύω (τη σαλάτα)"], JSON.stringify(scope));
  }
});

test("the Student's Book page picks the throwing meaning", () => {
  for (const scope of [{ pageRange: "130" }, { pageRange: "128-131" }, { includeSb: true, includeWb: false }]) {
    assert.deepEqual(greek(coursebookSenses("toss", "CPP3", 6, { type: "v.", scope })), ["πετάω κάτι ψηλά"], JSON.stringify(scope));
  }
});

test("a part of speech still comes first, and one meaning stays one", () => {
  assert.deepEqual(greek(coursebookSenses("seal", "CPP3", 7, { type: "n." })), ["φώκια"]);
  assert.equal(coursebookSenses("family", "CPP1", 1).length, 1);
  assert.deepEqual(coursebookSenses("family", "CPP1", 1, { type: "v." }), []);
});

test("places read like the book, and entries are found by id", () => {
  assert.equal(coursebookPlace(coursebookEntryById("CPP3-U6-WB-933")), "Workbook p. 60");
  assert.equal(coursebookPlace(coursebookEntryById("CPP3-U6-SB-881")), "Student's Book p. 130");
  assert.equal(coursebookEntryById("nope"), null);
});
