// The word pools' smarts: Lingo's pick for a class, the parts of a unit, the size meter, and the free word families,
// opposites and same-meaning words (no AI: those come only from the coursebooks and a hand-checked list).
import test from "node:test";
import assert from "node:assert/strict";
import { unitWords } from "../desktop/renderer/studio/unit-context.js";
import { queryCoursebookWords } from "../desktop/renderer/coursebook-data.js";
import {
  smartPick, poolGroups, poolMeter, wordFit, firstMet, bankFamily, suggestRelations, hasRelations, relationRequestCount, lingoFillRequests, lingoRequestText, isClassroomWord, PICK_SIZE,
} from "../desktop/renderer/studio/word-pool.js";
import { LEX_OPPOSITES, LEX_SYNONYMS, LEX_FAMILIES, lexTerms } from "../desktop/renderer/studio/relation-lexicon.js";
import { relationTerms } from "../desktop/renderer/studio/word-relations.js";

const cpp2u4 = unitWords("CPP2", 4);

test("Lingo's pick is the class's size, keeps book order and takes words from every part of the unit", () => {
  for (const lv of ["A_SENIOR", "B_SENIOR", "E_SENIOR"]) {
    const pick = smartPick(cpp2u4, lv, { bookId: "CPP2", unit: 4 });
    assert.equal(pick.length, PICK_SIZE[lv]);
    const idx = pick.map((w) => cpp2u4.indexOf(w));
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b), "book order");
    assert.deepEqual(new Set(pick.map((w) => w.section)), new Set(["BQ", "A", "B", "WB"]), lv);
  }
  const few = cpp2u4.slice(0, 5);
  assert.deepEqual(smartPick(few, "A_SENIOR"), few, "a short list is kept whole");
  assert.deepEqual(smartPick([], "A_SENIOR"), []);
});

test("Lingo's pick prefers topic words and key words to classroom language and odd entries", () => {
  const words = queryCoursebookWords({ bookId: "CPP2", unit: 1 }).words;
  const pick = smartPick(words, "B_SENIOR", { bookId: "CPP2", unit: 1 });
  assert.ok(!pick.some((w) => isClassroomWord(w)), pick.map((w) => w.english).join(", "));
  const keyed = smartPick(words, "B_SENIOR", { bookId: "CPP2", unit: 1, keyWords: ["museum", "security guard"] });
  assert.ok(keyed.some((w) => w.english === "security guard"));
  const odd = smartPick(cpp2u4, "C_SENIOR", { bookId: "CPP2", unit: 4 });
  assert.ok(!odd.some((w) => /\d/.test(w.english)), "no '3D'");
});

test("a young class's pick leans to easier words than an older class's", () => {
  const words = unitWords("CPP3", 3);
  const hard = (list, lv) => list.reduce((n, w) => n + wordFit(w, lv, { bookId: "CPP3", unit: 3 }).hard, 0) / list.length;
  const a = smartPick(words, "A_SENIOR", { bookId: "CPP3", unit: 3, size: 15 });
  const e = smartPick(words, "E_SENIOR", { bookId: "CPP3", unit: 3, size: 15 });
  assert.ok(hard(a, "A_SENIOR") <= hard(e, "A_SENIOR"), `${hard(a, "A_SENIOR")} vs ${hard(e, "A_SENIOR")}`);
});

test("word fit: met before, phrases and heavy words for the class", () => {
  assert.deepEqual(firstMet("family"), { bookId: "CPP1", unit: 1 });
  const city = cpp2u4.find((w) => w.english === "rain") || { english: "rain", type: "n.", greek: "βροχή" };
  assert.ok(wordFit(city, "B_SENIOR", { bookId: "CPP2", unit: 4 }).tags.includes("met"));
  const long = { english: "clarification", type: "n.", greek: "διευκρίνιση" };
  assert.ok(wordFit(long, "A_SENIOR", { bookId: "CPP2", unit: 4 }).hard > wordFit(long, "E_SENIOR", { bookId: "CPP2", unit: 4 }).hard);
  assert.ok(wordFit({ english: "flow down the side", type: "phr." }, "A_SENIOR").tags.includes("phrase"));
});

test("the unit's parts, in order, with their pages", () => {
  const g = poolGroups(queryCoursebookWords({ bookId: "CPP2", unit: 4 }).words);
  assert.deepEqual(g.map((x) => x.id), ["BQ", "A", "B", "WB"]);
  assert.match(g[0].pages, /^\d+(–\d+)?$/);
  assert.equal(g.reduce((n, x) => n + x.words.length, 0), queryCoursebookWords({ bookId: "CPP2", unit: 4 }).words.length);
});

test("the size meter reads the number against the class's usual list", () => {
  assert.equal(poolMeter(0, "B_SENIOR").status, "none");
  assert.equal(poolMeter(8, "B_SENIOR").status, "few");
  assert.equal(poolMeter(14, "B_SENIOR").status, "good");
  assert.equal(poolMeter(18, "B_SENIOR").status, "many");
  assert.equal(poolMeter(40, "B_SENIOR").status, "lots");
  assert.equal(poolMeter(22, "E_SENIOR").status, "good");
});

test("word families from the word bank: real words of the series, one step away, the right kind of word", () => {
  assert.deepEqual(bankFamily("help").sort(), ["helpful"]);
  assert.ok(bankFamily("invent").includes("inventor") && bankFamily("invent").includes("invention"));
  assert.ok(bankFamily("pollute").includes("pollution"));
  assert.deepEqual(bankFamily("corn"), [], "corner is not in corn's family");
  assert.deepEqual(bankFamily("planet"), []);
});

test("the hand-checked list: both ways for opposites, a group for same meaning, a sense when a word has two", () => {
  assert.ok(lexTerms(LEX_OPPOSITES, "push").includes("pull") && lexTerms(LEX_OPPOSITES, "pull").includes("push"));
  assert.deepEqual(lexTerms(LEX_OPPOSITES, "the same"), ["different"]);
  assert.ok(lexTerms(LEX_SYNONYMS, "clever").includes("intelligent"));
  assert.deepEqual(lexTerms(LEX_SYNONYMS, "present", "v."), [], "present (v.) is not a gift");
  assert.deepEqual(lexTerms(LEX_SYNONYMS, "present", "n."), ["gift"]);
  assert.deepEqual(lexTerms(LEX_OPPOSITES, "open", "v."), ["close"]);
  assert.ok(lexTerms(LEX_FAMILIES, "describe").includes("description"));
  // Every entry is plain English the app's relation lists accept.
  for (const m of [LEX_OPPOSITES, LEX_SYNONYMS, LEX_FAMILIES]) {
    for (const [head, list] of m) for (const { term } of list) assert.deepEqual(relationTerms(term, head), [term], `${head} → ${term}`);
  }
});

test("free suggestions: for the chosen words, nothing they already list, each pair once, fewer for a young class", () => {
  const words = [
    { english: "push", type: "v.", antonyms: "pull - τραβώ" },
    { english: "happy", type: "adj." },
    { english: "sad", type: "adj." },
    { english: "help", type: "v." },
    { english: "present", type: "v." },
  ];
  const b = suggestRelations(words, "B_SENIOR", { bookId: "CPP2" });
  assert.ok(!b.some((s) => s.english === "push" && s.term === "pull"), "the bank already lists it");
  assert.ok(b.some((s) => s.english === "happy" && s.kind === "antonyms" && s.term === "sad"));
  assert.ok(!b.some((s) => s.english === "sad" && s.kind === "antonyms" && s.term === "happy"), "happy ↔ sad once");
  assert.ok(b.some((s) => s.english === "help" && s.kind === "derivatives" && s.term === "helpful"));
  assert.ok(!b.some((s) => s.english === "present" && s.term === "gift"), "no gift for the verb");
  assert.ok(!b.some((s) => s.term === "represent"), "a prefix that makes another word is not family");
  const mine = suggestRelations(words, "B_SENIOR", { have: { happy: { antonyms: ["sad", "unhappy"] } } });
  assert.ok(!mine.some((s) => s.english === "happy" && s.kind === "antonyms"));
  const a = suggestRelations(words, "A_SENIOR");
  const e = suggestRelations(words, "E_SENIOR");
  assert.ok(a.length <= e.length);
  assert.ok(!suggestRelations([{ english: "explore", type: "v." }], "A_SENIOR").some((s) => s.term === "exploration"), "no -tion nouns for the youngest");
  assert.equal(hasRelations({ english: "happy", type: "adj." }), true);
  assert.equal(hasRelations({ english: "pencil", type: "n." }), false);
});

test("asking Lingo is counted before it is sent", () => {
  assert.equal(relationRequestCount(0), 0);
  assert.equal(relationRequestCount(8), 2);
  assert.equal(relationRequestCount(15), 4);
});

test("the Lingo cost is an estimate and says retries can go past it", () => {
  // One word whose first answer came back empty: write, second look, check = 3, more than the usual 2.
  assert.deepEqual(lingoFillRequests(1), { about: 2, most: 6 });
  assert.deepEqual(lingoFillRequests(9), { about: 4, most: 12 });
  assert.equal(lingoRequestText(0), "");
  const t = lingoRequestText(1);
  assert.match(t, /About 2 Lingo requests \(an estimate\)/);
  assert.match(t, /asks again, so it can take more, up to about 6/);
  assert.doesNotMatch(t, /one or two/i);
});
