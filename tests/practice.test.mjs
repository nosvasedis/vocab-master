/* Practice (studio/practice/*): the exercise catalogue, the questions built from a set's words, Lingo's content
 * checks, points, stars, experience, trophies and each child's word record. */
import test from "node:test";
import assert from "node:assert/strict";
import { TYPES, TYPE_IDS, PRESETS, presetTypes, smartTypes, findWord, gapSentence, orderSentence, fit, key } from "../desktop/renderer/studio/practice/catalog.js";
import { buildRound, seeded, scramble, misspell, hideLetters, distractors, unplayable, acceptedOrders } from "../desktop/renderer/studio/practice/build.js";
import { practicePrompt, mergeAi, aiNeeds, aiPlan, aiCost, aiWordsFor, joinAi, AI_MAX_WORDS, AI_CHUNK } from "../desktop/renderer/studio/practice/ai.js";
import { pointsFor, starsFor, checkTyped, xpFor, levelOf, applyRound, weakWords, placings, TROPHIES, cleanRecord } from "../desktop/renderer/studio/practice/score.js";

const W = (english, greek, type, extra = {}) => ({ english, greek, type, emojis: "", example: "", ...extra });
const deck = [
  W("uncle", "θείος", "n.", { example: "My uncle lives in Athens.", emojis: "@w-uncle", synonyms: "", antonyms: "aunt" }),
  W("brave", "γενναίος", "adj.", { example: "The brave girl helped her friend.", synonyms: "bold" }),
  W("swim", "κολυμπάω", "v.", { example: "We like swimming in the sea.", emojis: "🏊" }),
  W("giraffe", "καμηλοπάρδαλη", "n.", { example: "The giraffe has a very long neck.", emojis: "🦒" }),
  W("happy", "χαρούμενος", "adj.", { example: "She is happy today.", antonyms: "sad" }),
  W("kitchen", "κουζίνα", "n.", { example: "Mum is cooking in the kitchen.", emojis: "🍳" }),
  W("run", "τρέχω", "v.", { example: "The dog can run very fast." }),
  W("try", "προσπαθώ", "v.", { example: "She tried to open the door." }),
];

test("every type has a name, a screen and a check; presets only use known types", () => {
  for (const id of TYPE_IDS) {
    const t = TYPES[id];
    assert.ok(t.name && t.icon && t.group && t.kind && t.blurb, id);
    assert.equal(typeof t.needs, "function", id);
  }
  assert.ok(TYPE_IDS.length >= 20, "a wide range of exercises");
  for (const p of PRESETS) for (const t of presetTypes(p.id, "B_SENIOR")) assert.ok(TYPES[t], `${p.id}: ${t}`);
  assert.ok(!presetTypes("all", "B_SENIOR").includes("riddle"), "the riddles need Lingo, so “everything” leaves them out");
  assert.equal(fit("mistake", "A_SENIOR"), "stretch");
  assert.equal(fit("picture", "A_SENIOR"), "ok");
});

test("Lingo's mix follows the class's teaching preferences", () => {
  const plain = smartTypes("C_SENIOR", {});
  const spelling = smartTypes("C_SENIOR", { focus: "spelling" });
  assert.ok(spelling.includes("spell") && spelling.includes("dictate"), "a spelling focus brings spelling in");
  const guided = smartTypes("D_SENIOR", { support: "guided" });
  assert.ok(!guided.includes("mistake") && !guided.includes("odd"), "more support takes the hardest ones out");
  assert.ok(smartTypes("A_SENIOR", { support: "stretch" }).includes("typegap"), "more challenge adds productive ones");
  assert.deepEqual(plain, smartTypes("C_SENIOR"));
});

test("a word in a sentence: its forms, never another word that starts the same", () => {
  assert.equal(findWord("My uncles live here.", "uncle"), "uncles");
  assert.equal(findWord("She tried hard.", "try"), "tried");
  assert.equal(findWord("We like swimming.", "swim"), "swimming");
  assert.equal(findWord("Look at the card.", "car"), "", "car is not card");
  assert.equal(findWord("Please get up now.", "get up"), "get up", "a phrase");
  assert.equal(findWord("Wake up! Wake up!", "wake"), "", "twice in the sentence: no single gap");
  assert.deepEqual(gapSentence(deck[0]), { text: "My ____ lives in Athens.", answer: "uncle" });
  assert.equal(gapSentence(deck[2]).answer, "swimming");
  assert.deepEqual(orderSentence("She is happy today."), ["She", "is", "happy", "today."]);
  assert.equal(orderSentence("Hi there", 9), null, "too short");
});

test("helpers: scrambles differ from the word, misspellings are wrong, hidden letters leave some showing", () => {
  const rnd = seeded(3);
  for (const w of ["giraffe", "brave", "kitchen", "aa"]) {
    const s = scramble(w, rnd).join("");
    assert.equal([...s].sort().join(""), [...w].sort().join(""));
    if (new Set(w).size > 1) assert.notEqual(s, w);
  }
  for (const w of ["kitchen", "giraffe", "happy", "brave"]) assert.notEqual(misspell(w, rnd).toLowerCase(), w);
  const hidden = hideLetters("giraffe", 0.5, rnd);
  assert.ok(hidden.size >= 1 && hidden.size < 7);
  assert.ok(!hideLetters("cat", 0.9, rnd).has(0), "a short word keeps its first letter");
  const d = distractors(deck[0], deck, 3, rnd);
  assert.equal(d.length, 3);
  assert.ok(!d.includes("uncle"));
  assert.ok(distractors(deck[0], deck, 2, rnd, "greek").every((g) => g !== "θείος"));
});

test("a round: the number asked, every chosen type that the words allow, words spread fairly", () => {
  const types = ["meaning", "english", "picture", "gap", "spell", "scramble", "missing", "listen", "dictate", "order", "match", "memory", "rain", "speed", "sort", "odd", "family", "truefalse", "mistake", "rescue", "typegap"];
  const round = buildRound(deck, { types, count: 30, levelId: "C_SENIOR", seed: 7 });
  assert.equal(round.length, 30);
  const seen = new Set(round.map((q) => q.type));
  for (const t of types) assert.ok(seen.has(t), `type ${t} appears`);
  for (const q of round) {
    assert.ok(q.words.length >= 1, q.type);
    if (q.options) {
      assert.ok(q.options.includes(q.answer), `${q.type}: the answer is an option`);
      assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, q.options.length, `${q.type}: no repeated options`);
    }
    if (q.type === "gap" || q.type === "typegap") assert.equal((q.text.match(/____/g) || []).length, 1);
    if (q.type === "mistake") assert.ok(q.tokens[q.wrong] && q.fix);
    if (q.type === "order") assert.equal([...q.tiles].sort().join(" "), q.answer.split(" ").sort().join(" "));
    if (q.type === "match") assert.equal(q.left.length, q.right.length);
    if (q.type === "sort") assert.ok(q.cards.every((c) => c.bucket === 0 || c.bucket === 1));
  }
  for (let i = 1; i < round.length; i++) {
    if (round[i].words.length === 1 && round[i - 1].words.length === 1) assert.notEqual(round[i].words[0], round[i - 1].words[0], "never the same word twice in a row");
  }
  const counts = new Map();
  for (const q of round) for (const w of q.words) counts.set(w, (counts.get(w) || 0) + 1);
  assert.equal(counts.size, deck.length, "every word comes up");
});

test("a round respects the class: three options for A Senior, no Greek when it is off", () => {
  const a = buildRound(deck, { types: ["english", "picture"], count: 8, levelId: "A_SENIOR", seed: 2 });
  assert.ok(a.every((q) => q.options.length === 3));
  const noGreek = buildRound(deck, { types: ["meaning", "english", "picture"], count: 6, greek: false, seed: 4 });
  assert.ok(noGreek.every((q) => q.type === "picture"), "only pictures are left without Greek");
  assert.deepEqual(unplayable(deck, ["riddle", "meaning"], { greek: false }).map((u) => u.type), ["riddle", "meaning"]);
  assert.deepEqual(buildRound([], { types: ["meaning"] }), []);
  const focus = buildRound(deck, { types: ["spell"], count: 3, seed: 9, focus: ["try", "run", "happy"] });
  assert.deepEqual(new Set(focus.map((q) => q.words[0])), new Set(["try", "run", "happy"]), "words missed last time come first");
});

test("Lingo's request lists the words and only what the chosen types need; its reply is checked", () => {
  assert.equal(aiNeeds(["meaning", "spell"]), null, "no request when nothing needs Lingo");
  const p = practicePrompt(deck, ["gap", "riddle", "odd"], { levelId: "B_SENIOR", teaching: "TEACHING GUIDE", memory: "CLASS MEMORY" });
  assert.match(p.user, /uncle \(n\.\) = θείος/);
  assert.match(p.user, /"gap"/);
  assert.match(p.user, /"riddle"/);
  assert.match(p.user, /"odd"/);
  assert.doesNotMatch(p.user, /"mistake"/);
  assert.match(p.system, /TEACHING GUIDE/);
  assert.match(p.system, /CLASS MEMORY/);
  const reply = {
    words: [
      { english: "giraffe", gap: "The giraffe ate leaves from the tall tree.", riddle: "I have a long neck and I eat leaves.", truth: { statement: "A giraffe is very small.", true: false, fix: "A giraffe is very tall." } },
      { english: "brave", gap: "He is a good boy.", riddle: "You are brave when you are not afraid.", order: "The brave firefighter saved the cat.",
        mistake: { sentence: "She is very braved today.", wrong: "braved", right: "brave", why: "brave is an adjective" } },
      { english: "not in the list", gap: "Not in the list at all." },
    ],
    odd: [{ words: ["uncle", "giraffe", "kitchen", "swim"], odd: "swim", why: "It is an action." }, { words: ["uncle", "uncle", "run", "try"], odd: "run" }],
    sort: [{ a: "People", b: "Animals", aWords: ["uncle"], bWords: ["giraffe"] }, { a: "Actions", b: "Feelings", aWords: ["run", "swim", "try"], bWords: ["happy", "brave"] }],
  };
  const m = mergeAi(reply, deck, { levelId: "B_SENIOR" });
  assert.equal(m.byWord.giraffe.gap, "The giraffe ate leaves from the tall tree.");
  assert.equal(m.byWord.giraffe.truth.true, false);
  assert.equal(m.byWord.brave.gap, undefined, "a sentence without the word is dropped");
  assert.equal(m.byWord.brave.riddle, undefined, "a riddle that names the word is dropped");
  assert.equal(m.byWord.brave.mistake.right, "brave");
  assert.equal(m.byWord.brave.order, "The brave firefighter saved the cat.");
  assert.equal(m.sets.odd.length, 1, "a group with a repeated word is dropped");
  assert.equal(m.sets.sort.length, 1, "baskets need two words each");
  assert.ok(m.dropped >= 4);
  const round = buildRound(deck, { types: ["riddle"], count: 2, ai: m.byWord, seed: 1 });
  assert.ok(round.length >= 1);
  assert.ok(round.every((q) => q.answer === "giraffe"), "riddles only for words Lingo wrote one for");
});

test("points, stars, typed answers", () => {
  assert.equal(pointsFor({}), 100);
  assert.equal(pointsFor({ left: 1 }), 150);
  assert.equal(pointsFor({ streak: 5 }), 130);
  assert.equal(pointsFor({ streak: 50 }), 200, "the streak bonus stops at ×2");
  assert.equal(pointsFor({ hinted: true }), 50);
  assert.equal(pointsFor({ share: 0 }), 0);
  assert.equal(starsFor(10, 10), 3);
  assert.equal(starsFor(8, 10), 2);
  assert.equal(starsFor(5, 10), 1);
  assert.equal(starsFor(4, 10), 0);
  assert.equal(checkTyped(" Giraffe ", "giraffe"), "right");
  assert.equal(checkTyped("girafe", "giraffe", { lenient: true }), "almost");
  assert.equal(checkTyped("girafe", "giraffe"), "wrong");
  assert.equal(checkTyped("cta", "cat", { lenient: true }), "wrong", "short words must be exact");
  assert.equal(checkTyped("dont", "don’t"), "wrong");
  assert.equal(checkTyped("don't", "don’t"), "right");
});

test("experience, levels and trophies; a child's words are remembered by their key", () => {
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(99).level, 1);
  assert.equal(levelOf(100).level, 2);
  assert.equal(levelOf(300).level, 3);
  assert.ok(levelOf(350).share > 0 && levelOf(350).share < 1);
  assert.equal(xpFor({ right: 8, answered: 8, stars: 3 }), 80 + 60 + 25 + 50);
  const answers = Array.from({ length: 10 }, (_, i) => ({ type: i < 5 ? "spell" : "listen", words: [i % 2 ? "giraffe" : "Uncle"], right: true, ms: 2000 }));
  const r = applyRound({}, { answers, score: 1500, streakBest: 10, stars: 3 }, { now: "2026-12-18T10:00:00Z" });
  for (const t of ["first", "perfect", "streak5", "streak10", "speedy", "nohints", "stars3"]) assert.ok(r.unlocked.includes(t), t);
  assert.ok(!r.unlocked.includes("speller"));
  assert.equal(r.record.words.uncle.r, 5);
  assert.equal(r.record.rounds, 1);
  const again = applyRound(r.record, { answers: [{ type: "spell", words: ["giraffe"], right: false }], stars: 0 });
  assert.ok(!again.unlocked.includes("first"), "a trophy is won once");
  assert.equal(again.record.words.giraffe.w, 1);
  assert.deepEqual(weakWords(cleanRecord({ words: { a: { e: "a", r: 0, w: 3 }, b: { e: "b", r: 5, w: 1 }, c: { e: "c", r: 1, w: 1 } } })).map((w) => w.english), ["a", "c"]);
  const multi = applyRound({}, { answers: [{ type: "match", words: [{ english: "uncle", right: true }, { english: "swim", right: false }], right: false }] });
  assert.equal(multi.record.words.uncle.r, 1);
  assert.equal(multi.record.words.swim.w, 1);
  for (const t of Object.values(TROPHIES)) assert.ok(t.name && t.icon && t.how);
  assert.deepEqual(placings([{ name: "A", points: 5 }, { name: "B", points: 9 }, { name: "C", points: 5 }]).map((p) => `${p.name}${p.place}`), ["B1", "A2", "C2"]);
  assert.equal(key(" Get  Up "), "get up");
});

test("acceptedOrders allows fair swaps for symmetrical coordinated pairs", () => {
  const gym = acceptedOrders(["We", "play", "volleyball", "and", "basketball", "in", "the", "gym."]);
  assert.ok(gym.includes("We play volleyball and basketball in the gym."));
  assert.ok(gym.includes("We play basketball and volleyball in the gym."));
  const bags = acceptedOrders(["Your", "bag", "and", "my", "bag", "are", "the", "same!"]);
  assert.ok(bags.includes("My bag and your bag are the same!"));
  const fixed = acceptedOrders(["She", "is", "happy", "today."]);
  assert.deepEqual(fixed, ["She is happy today."]);
  const round = buildRound([W("gym", "γυμναστήριο", "n.", { example: "We play volleyball and basketball in the gym." })], { types: ["order"], count: 1, seed: 5 });
  assert.equal(round.length, 1);
  assert.ok(round[0].accepted.includes("We play basketball and volleyball in the gym."));
  assert.equal(round[0].greek, "γυμναστήριο");
});

test("Greek distractors skip words sharing a secondary Greek synonym", () => {
  const pool = [
    W("start", "αρχίζω, ξεκινάω", "v."),
    W("begin", "ξεκινάω, αρχίζω", "v."),
    W("finish", "τελειώνω", "v."),
    W("stop", "σταματάω", "v."),
  ];
  const d = distractors(pool[0], pool, 2, seeded(1), "greek");
  assert.ok(!d.includes("ξεκινάω"));
  assert.deepEqual(new Set(d), new Set(["τελειώνω", "σταματάω"]));
});

test("a long list goes to Lingo in small parts, capped at what a round can use, with an honest cost", () => {
  const many = Array.from({ length: 150 }, (_, i) => ({ english: `word${String.fromCharCode(97 + (i % 26))}${Math.floor(i / 26)}`, greek: "λέξη" }));
  const chosen = aiWordsFor(many, { focus: [{ english: many[149].english }] });
  assert.equal(chosen.length, AI_MAX_WORDS);
  assert.equal(chosen[0].english, many[149].english, "the class's tricky words go first");
  assert.equal(new Set(chosen.map((w) => w.english)).size, AI_MAX_WORDS, "no word twice");
  assert.ok(chosen.some((w) => w === many[148]) || chosen.at(-1) !== many[AI_MAX_WORDS - 1], "spread over the whole list, not just its start");
  const plan = aiPlan(many, ["gap", "riddle", "odd"]);
  assert.equal(plan.parts.filter((p) => p.sets === false).length, AI_MAX_WORDS / AI_CHUNK);
  assert.ok(plan.parts.every((p) => p.sets === "only" || p.words.length <= AI_CHUNK));
  assert.equal(plan.parts.filter((p) => p.sets === "only").length, 1, "the groups get one request of their own");
  const groupsOnly = practicePrompt(plan.words, ["gap", "odd"], { sets: "only" });
  assert.match(groupsOnly.user, /"odd"/);
  assert.doesNotMatch(groupsOnly.user, /"gap"/);
  assert.doesNotMatch(practicePrompt(plan.words, ["gap", "odd"], { sets: false }).user, /"odd"/);
  const c = aiCost(many, ["gap", "riddle", "odd"]);
  assert.deepEqual([c.about, c.most, c.words], [plan.parts.length, plan.parts.length * 2, AI_MAX_WORDS]);
  // A short list is still one request, with the groups in it.
  const small = aiPlan(deck, ["gap", "odd"]);
  assert.equal(small.parts.length, 1);
  assert.equal(small.parts[0].sets, true);
  assert.equal(aiCost(deck, ["meaning"]).about, 0);
  const joined = joinAi([{ byWord: { a: { gap: "x" } }, sets: { odd: [1], sort: [] }, kept: 1, dropped: 0 }, null, { byWord: { b: { gap: "y" } }, sets: { odd: [], sort: [2] }, kept: 1, dropped: 2 }]);
  assert.deepEqual([Object.keys(joined.byWord), joined.sets.odd.length, joined.sets.sort.length, joined.kept, joined.dropped], [["a", "b"], 1, 1, 2, 2]);
});

test("words Lingo wrote for are asked first in the kinds that use its sentences", () => {
  const ai = { [deck[3].english.toLowerCase()]: { gap: `We saw the ${deck[3].english} today at school.` } };
  const round = buildRound(deck, { types: ["gap"], count: 1, seed: 5, ai });
  assert.equal(round[0].words[0], deck[3].english);
});

test("Practice attendance distinguishes nobody from everyone, intersects the live roster and reads old sets", async () => {
  const { attendance, presentIds, attendanceIssue } = await import("../desktop/renderer/studio/practice/attendance.js");
  const cls = { players: [{ id: "a" }, { id: "b" }] };
  for (const mode of ["players", "teams"]) {
    assert.deepEqual(presentIds({ mode, ids: [] }, cls), ["a", "b"]);
    const none = JSON.parse(JSON.stringify({ mode, ...attendance({ attendance: "picked", ids: [] }) }));
    assert.deepEqual(presentIds(none, cls), []); assert.ok(attendanceIssue(none, cls));
    assert.deepEqual(presentIds({ mode, ids: ["a", "gone"] }, cls), ["a"]);
    assert.ok(attendanceIssue({ mode, ids: ["gone"] }, cls));
    assert.ok(attendanceIssue({ mode, ids: [] }, null));
  }
  assert.equal(attendanceIssue({ mode: "players", ids: ["a"] }, cls), "");
  assert.equal(attendanceIssue({ mode: "class", attendance: "picked", ids: [] }, cls), "");
  assert.ok(attendanceIssue({ mode: "teams", ids: ["a"] }, cls));
});

test("Practice saves usable Lingo fields and groups, not a blanket promise about every exercise", async () => {
  const { aiContext, aiCovers, fromSavedAi, saveAiReply } = await import("../desktop/renderer/studio/practice/ai.js");
  const lvl = "A_SENIOR", ai = { words: deck.map(key), byWord: { uncle: { gap: "My uncle lives in Athens." } }, sets: {} };
  const old = fromSavedAi({ ai }, deck, lvl);
  assert.ok(aiCovers(old, ["typegap", "gap"], deck)); // Partial generation is useful and free to replay.
  assert.ok(!aiCovers(old, ["gap", "riddle"], deck)); assert.ok(!aiCovers(old, ["odd"], deck));
  const next = saveAiReply(old, { byWord: { uncle: { riddle: "He is my mother's brother." } }, sets: { odd: [{ words: deck.slice(0, 4).map(key) }], sort: [] } }, deck, lvl);
  assert.ok(aiCovers(next, ["gap", "riddle", "odd"], deck)); assert.ok(!aiCovers(next, ["sort"], deck));
  assert.equal(aiContext([...deck].reverse(), lvl), next.context);
  const changed = deck.map((w, i) => i ? w : { ...w, greek: "κάτι άλλο" });
  assert.notEqual(aiContext(changed, lvl), next.context);
  assert.notEqual(aiContext(deck.map((w) => ({ ...w, type: "v." })), lvl), next.context);
  assert.notEqual(aiContext(deck, "B_SENIOR"), next.context);
  assert.ok(!aiCovers(saveAiReply(next, { byWord: { brave: { riddle: "A brand new clue." } }, sets: {} }, changed, lvl), ["gap"], changed));
  assert.equal(fromSavedAi({ ai }, deck.slice(1), lvl), null);
});
