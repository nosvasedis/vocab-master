// Lingo Live must use only the DEFAULT Firebase app. Account sync makes named apps ("vm-sync-<slot>") first,
// so taking getApps()[0] picked a sync app, initializeAuth threw auth/already-initialized and the projector
// showed "Couldn't open a room" for every signed-in teacher (fixed 2026-12-17).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = readFileSync(fileURLToPath(new URL("../desktop/renderer/arcade/live/net.js", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

test("Lingo Live picks the default Firebase app, never the first one", () => {
  assert.doesNotMatch(src, /getApps\(\)\s*\[\s*0\s*\]/);
  assert.match(src, /a\.name === "\[DEFAULT\]"/);
});

test("Lingo Live initialises auth once, so Try again works after a failed sign-in", () => {
  const calls = src.match(/initializeAuth\(/g) || [];
  assert.equal(calls.length, 1);
  assert.match(src, /if \(!core\)/);
});
