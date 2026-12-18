import test from "node:test";
import assert from "node:assert/strict";
import { spellingRounds, starterLetters, keepCorrect, isLetter } from "../desktop/renderer/arcade/games/spelling-coach.js";

test("Spell Bee warms up within a random deck; never hosts an unplayable punctuation-only word", () => {
  const d = ["don't stop", "?!", "ox", "frog", "a", "…"].map(english => ({ english }));
  assert.deepEqual(spellingRounds(d).map(w => w.english), ["a", "ox", "frog", "don't stop"]);
  assert.equal(d[0].english, "don't stop");
});

test("guidance balances short words, punctuated phrases, long words and late rounds", () => {
  for (const word of ["a", "at", "hat", "e-mail", "look after", "hippopotamuses", "a   long, long phrase!"]) {
    for (const r of [0, 3, 9]) {
      const starts = starterLetters(word, r, true);
      const n = [...word].filter(isLetter).length;
      const need = n - starts.size;
      assert.ok(need >= Math.min(2, n) && need <= Math.min(7, 4 + Math.floor(r / 3)));
      assert.ok([...starts].every(i => isLetter([...word][i])));
      assert.equal(starterLetters(word, r, false).size, 0);
    }
  }
});

test("a near miss keeps a repeated letter in the right place and gives back each wrong tile exactly once", () => {
  const tiles = [..."leetrt"].map((ch,id) => ({ ch, id, used: true }));
  const slots = [..."letter"].map((ch,i) => ({ ch, value: tiles[i].ch, tile: i, fixed: false, hinted: false }));
  assert.equal(keepCorrect(slots,tiles), 3);
  assert.deepEqual(slots.map(s => s.value), ["l","e","","t","",""]);
  assert.deepEqual(tiles.filter(t => !t.used).map(t => t.ch).sort(), ["e","r","t"]);
  assert.equal(keepCorrect(slots,tiles), 0);
});
