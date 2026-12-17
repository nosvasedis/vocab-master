import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLedger, BudgetError, geminiCost, estimateGeminiTts } from "../scripts/lib/ledger.mjs";

function tmpLedger(caps = { gemini: 1 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-"));
  return createLedger({ file: path.join(dir, "ledger.json"), caps, budgetDoc: path.join(dir, "BUDGET.md") });
}

test("records spend and reports what is left", () => {
  const l = tmpLedger({ gemini: 1 });
  l.record({ provider: "gemini", model: "m", usd: 0.4 });
  assert.equal(l.spent("gemini").toFixed(2), "0.40");
  assert.equal(l.remaining("gemini").toFixed(2), "0.60");
});

test("refuses a job that would cross the cap", () => {
  const l = tmpLedger({ gemini: 1 });
  l.record({ provider: "gemini", model: "m", usd: 0.9 });
  assert.throws(() => l.assertCanSpend("gemini", 0.2, "audio"), BudgetError);
  assert.doesNotThrow(() => l.assertCanSpend("gemini", 0.05));
});

test("unknown provider has no budget", () => {
  const l = tmpLedger({});
  assert.throws(() => l.assertCanSpend("mystery", 0.01), BudgetError);
});

test("gemini TTS pricing matches the table", () => {
  const dec = Date.parse("2026-12-17T12:00:00Z");
  // 1M audio tokens on Flash batch = $4.50
  assert.equal(geminiCost("gemini-3.8-flash-tts", { outTok: 1e6, mode: "batch", at: dec }), 4.5);
  // 1 hour of Flash-Lite batch audio = 90k tokens × $3/M = $0.27
  assert.equal(estimateGeminiTts("gemini-3.8-flash-lite-tts", 3600, { at: dec }).toFixed(2), "0.27");
});

test("gemini TTS rates double from 2027-01-01", () => {
  assert.equal(geminiCost("gemini-3.8-flash-tts", { outTok: 1e6, mode: "batch", at: Date.parse("2026-12-31T23:59:59Z") }), 4.5);
  assert.equal(geminiCost("gemini-3.8-flash-tts", { outTok: 1e6, mode: "batch", at: Date.parse("2027-01-01T00:00:00Z") }), 9);
  assert.equal(estimateGeminiTts("gemini-3.8-flash-lite-tts", 3600, { at: new Date("2027-02-01") }).toFixed(2), "0.54");
  // Text models don't change.
  assert.equal(geminiCost("gemini-2.5-flash-lite", { outTok: 1e6, at: Date.parse("2027-06-01") }), 0.4);
});
