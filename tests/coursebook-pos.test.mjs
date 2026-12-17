// "Meaning from the coursebook" must keep the teacher's Part of speech: a word with two senses in the bank
// (seal: n. φώκια, v. σφραγίζω in CPP3 Unit 7) only gets the Greek of the part of speech the teacher chose.
import test from "node:test";
import assert from "node:assert/strict";
import { lookupCoursebookWord, normalizePartOfSpeech } from "../desktop/renderer/coursebook-data.js";

test("a typed part of speech picks the matching sense", () => {
  assert.equal(lookupCoursebookWord("seal", "CPP3", 7).greek, "σφραγίζω");
  assert.equal(lookupCoursebookWord("seal", "CPP3", 7, { type: "v." }).greek, "σφραγίζω");
  const n = lookupCoursebookWord("seal", "CPP3", 7, { type: "n." });
  assert.equal(n.type, "n.");
  assert.equal(n.greek, "φώκια");
  for (const t of ["n", "N.", "noun"]) assert.equal(lookupCoursebookWord("seal", "CPP3", 7, { type: t }).greek, "φώκια");
});

test("no sense of that part of speech gives nothing, so the field stays empty", () => {
  assert.equal(lookupCoursebookWord("seal", "CPP3", 7, { type: "adj." }), null);
  assert.equal(lookupCoursebookWord("family", "CPP1", 1, { type: "v." }), null);
  assert.ok(lookupCoursebookWord("family", "CPP1", 1, { type: "" }));
});

test("parts of speech are compared in one spelling", () => {
  assert.equal(normalizePartOfSpeech("phr. v."), "phrv");
  assert.equal(normalizePartOfSpeech("Phrasal verb"), "phrv");
  assert.equal(normalizePartOfSpeech("modal v."), "modalv");
  assert.equal(normalizePartOfSpeech(""), "");
});
