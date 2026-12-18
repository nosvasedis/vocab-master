import test from "node:test";
import assert from "node:assert/strict";
import { correctedScore } from "../desktop/renderer/arcade/arcade.js";

test("teacher corrections use signed whole points and never take a score below zero", () => {
  assert.equal(correctedScore(0, -1), 0);
  assert.equal(correctedScore(67, -100), 0);
  assert.equal(correctedScore(67, 100), 167);
  assert.equal(correctedScore(167, -100), 67);
  assert.equal(correctedScore(25, .6), 25);
  assert.equal(correctedScore(25, NaN), 25);
  assert.equal(correctedScore(Number.MAX_SAFE_INTEGER - 1, 100), Number.MAX_SAFE_INTEGER);
});
