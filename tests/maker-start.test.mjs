import test from "node:test";
import assert from "node:assert/strict";
import { startHtml, START_COPY } from "../desktop/renderer/js/maker-start.js";

test("start screen: one button per class, the last class marked and first in the tab order", () => {
  const html = startHtml("test", { levelId: "C_SENIOR" });
  assert.equal((html.match(/data-start-class=/g) || []).length, 5);
  assert.match(html, /data-start-class="C_SENIOR"[^>]*tabindex="0"/);
  assert.equal((html.match(/tabindex="0"/g) || []).length, 1);
  assert.match(html, /Last time/);
  assert.doesNotMatch(html, /data-start="continue"/, "no draft, no Continue");
});

test("start screen: a draft can be continued or closed, on the step it was left", () => {
  const html = startHtml("test", { levelId: "A_SENIOR", draft: { title: "Primary Path 1 · Unit 4", sub: "A Senior", step: 2, levelId: "A_SENIOR" } });
  assert.match(html, /data-start="continue"/);
  assert.match(html, /data-start="discard"/);
  assert.match(html, new RegExp(`Step 3 of ${START_COPY.test.steps.length} · ${START_COPY.test.steps[2]}`));
  assert.match(html, /Or start a new one/);
  const saved = startHtml("test", { draft: { saved: true, title: "Unit 4 test", step: 3 } });
  assert.match(saved, /Open it/);
});

test("start screen: the latest six, escaped, and a way to the Library", () => {
  const recent = Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, title: `<b>Test ${i}</b>`, levelId: "B_SENIOR", savedAt: new Date().toISOString() }));
  const html = startHtml("unit", { recent });
  assert.equal((html.match(/data-start-open=/g) || []).length, 6);
  assert.doesNotMatch(html, /<b>Test/);
  assert.match(html, /&lt;b&gt;Test 0/);
  assert.match(html, /data-start="library"/);
  assert.doesNotMatch(startHtml("unit", {}), /data-start="library"/, "no saved ones, no list");
});
