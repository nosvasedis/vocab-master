/* Projector mode solves each line on the paper and keeps a class game (studio/projector-play.js): what to write
 * where from the answer the paper gives, and the score of the whole class or 2–4 teams. */
import test from "node:test";
import assert from "node:assert/strict";
import { pillAnswer, choiceIndex, boxLetter, tfMark, splitAnswers, stepNumbers, cellLetters, numberAndWord, newGame, carryScores, judge, unjudge, starPlayer, pointsFor, starsFor, ranking, streakCheer } from "../desktop/renderer/studio/projector-play.js";
import { SOUNDS } from "../desktop/renderer/arcade/sounds.js";

const opts = (...texts) => texts.map((text, i) => ({ letter: "abcd"[i], text }));

test("the right option: by its words, its letter, or both (worksheets, tests, pictures)", () => {
  assert.equal(pillAnswer("✓ b lion"), "b lion");
  assert.equal(choiceIndex("shape", opts("track", "shape", "limb")), 1, "a worksheet gives the word");
  assert.equal(choiceIndex("b lion", opts("fish", "lion", "bird")), 1, "a test gives letter and word");
  assert.equal(choiceIndex("a stripes", opts("stripes", "wings", "fins")), 0);
  assert.equal(choiceIndex("B", [{ letter: "A", text: "They ran." }, { letter: "B", text: "She won." }]), 1, "Choose A or B");
  assert.equal(choiceIndex("a lion", [{ letter: "A", text: "" }, { letter: "B", text: "" }]), 0, "picture options have only letters");
  assert.equal(choiceIndex("Inspiration!", opts("inspiration", "track")), 0, "case and punctuation do not matter");
  assert.equal(choiceIndex("pizza", opts("track", "court")), -1);
  assert.equal(choiceIndex("", opts("a")), -1);
});

test("what a box takes: a letter or a number from the key; yes / no and true / false marks", () => {
  assert.equal(boxLetter("B · your teeth"), "B", "beginnings and endings");
  assert.equal(boxLetter("c"), "C");
  assert.equal(boxLetter("3"), "3", "events in order");
  assert.equal(boxLetter("lion"), null);
  assert.equal(tfMark("T"), "T");
  assert.equal(tfMark("yes"), "Yes");
  assert.equal(tfMark("No"), "No");
  assert.equal(tfMark("false"), "F");
  assert.equal(tfMark("Right"), "R");
});

test("answers spread over several gaps or lines; steps numbered; letter boxes; picture dictation", () => {
  assert.deepEqual(splitAnswers("track, stadium", 2), ["track", "stadium"]);
  assert.deepEqual(splitAnswers("a, b, c", 2), ["a", "b, c"]);
  assert.deepEqual(splitAnswers("track", 2), ["track", ""]);
  assert.deepEqual(splitAnswers("They ran around the track.", 1), ["They ran around the track."]);
  assert.deepEqual(stepNumbers("b, a, c", 3), [2, 1, 3], "a is second, b first, c third");
  assert.equal(stepNumbers("b, a", 3), null);
  assert.deepEqual(cellLetters("ice cream"), [["i", "c", "e"], ["c", "r", "e", "a", "m"]]);
  assert.deepEqual(numberAndWord("3 · tiger"), { n: "3", word: "tiger" });
  assert.equal(numberAndWord("tiger"), null);
});

test("the class game: turns pass, streaks score more, a judgement can be taken back", () => {
  const g = newGame(2, ["Owls"]);
  assert.deepEqual(g.sides.map((s) => s.name), ["Owls", "Tigers"]);
  assert.equal(pointsFor(1), 100);
  assert.equal(pointsFor(3), 150);
  assert.equal(pointsFor(9), 200, "a streak bonus stops at 200");
  let r = judge(g, true);
  assert.deepEqual([r.side, r.points, g.turn], [0, 100, 1]);
  judge(g, false);
  assert.equal(g.sides[1].streak, 0);
  r = judge(g, true);
  assert.deepEqual([r.side, r.points, r.streak], [0, 125, 2], "second right in a row");
  unjudge(g, r);
  assert.deepEqual([g.sides[0].score, g.sides[0].streak, g.turn], [100, 1, 0], "back to before");
  // A wrong mark taken back gives the streak back: right, right, (wrong → undo), right = 100 + 125 + 150.
  const c = newGame(1);
  judge(c, true); judge(c, true);
  const slip = judge(c, false);
  assert.equal(c.sides[0].streak, 0);
  unjudge(c, slip);
  assert.deepEqual([c.sides[0].streak, c.sides[0].tried, c.sides[0].score], [2, 2, 225]);
  judge(c, true);
  assert.equal(c.sides[0].score, 375);
  const solo = newGame(1);
  assert.equal(solo.sides.length, 1);
  judge(solo, true);
  assert.equal(solo.turn, 0, "the whole class always has the turn");
});

test("the class game with the class from Students & teams: children score by name, scores carry over", () => {
  const teams = [{ id: "team:Owls", kind: "team", name: "Owls", emoji: "🦉", color: "#7b6bff", shape: "shield" }, { id: "team:Foxes", kind: "team", name: "Foxes", emoji: "🦊", color: "#ff8a4c" }];
  const g = newGame(teams);
  assert.deepEqual(g.sides.map((s) => [s.id, s.kind, s.score]), [["team:Owls", "team", 0], ["team:Foxes", "team", 0]]);
  const a = judge(g, true, { player: "maria" });
  assert.deepEqual([a.sideId, a.player, g.kids.maria.score], ["team:Owls", "maria", 100]);
  judge(g, true, { player: "nikos" });
  g.turn = 0;
  judge(g, true, { player: "eleni" });
  judge(g, false, { player: "nikos" });
  assert.equal(g.kids.nikos.tried, 2);
  assert.deepEqual(starPlayer(g), { id: "eleni", score: 125, right: 1, tried: 1 }, "the most points by name");
  // A new line-up (a child away, teams shuffled) keeps each team's score, found by id even when the order changes.
  const next = carryScores(g, newGame([teams[1], teams[0]]));
  assert.deepEqual(next.sides.map((s) => [s.name, s.score, s.streak]), [["Foxes", 100, 0], ["Owls", 225, 2]]);
  // A judgement is taken back on its own side and child, wherever that side now is.
  unjudge(next, a);
  assert.deepEqual([next.sides[1].score, next.sides[1].tried, next.kids.maria.score, next.turn], [125, 1, 0, 1]);
  assert.equal(newGame([]).sides[0].kind, "class", "nobody: the whole class");
  assert.equal(starPlayer(newGame(2)), null);
});

test("stars, places and cheers", () => {
  assert.equal(starsFor(0, 0), 3);
  assert.equal(starsFor(6, 7), 3);
  assert.equal(starsFor(4, 7), 2);
  assert.equal(starsFor(1, 7), 1);
  const g = newGame(3);
  g.sides[0].score = 300; g.sides[1].score = 500; g.sides[2].score = 300;
  assert.deepEqual(ranking(g).map((s) => [s.name, s.place]), [["Tigers", 1], ["Rockets", 2], ["Dolphins", 2]]);
  assert.equal(streakCheer(3), "Hat-trick!");
  assert.equal(streakCheer(4), "");
  assert.equal(streakCheer(15), "Legendary!");
});

test("the projector's writing sounds are in the palette", () => {
  for (const name of ["scribble", "circle", "stamp"]) assert.equal(SOUNDS[name]?.bus, "sfx", name);
});
