// The app's Content-Security-Policy (script-src 'self') blocks inline event handlers, so an attribute such as
// onerror="this.hidden=true" silently does nothing and a missing unit cover shows as a broken image.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { wireImageFallback } from "../desktop/renderer/js/img-fallback.js";

// fileURLToPath, not URL.pathname: the latter keeps %-escapes and a leading "/C:" on Windows.
const ROOT = fileURLToPath(new URL("../desktop/renderer/", import.meta.url));
function* files(dir) {
  for (const n of readdirSync(dir)) {
    if (n === "vendor" || n === "node_modules" || n === "assets") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(m?js|html)$/.test(n)) yield p;
  }
}

test("renderer markup has no inline on*= event handlers", () => {
  const hits = [];
  for (const f of files(ROOT)) {
    readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      if (/^\s*(\*|\/\/|\/\*)/.test(line)) return; // comments
      if (/<[a-z][^>]*\son(error|load|click|input|change|submit|mouse\w*|key\w*)\s*=\s*["']/i.test(line)) hits.push(`${f.slice(ROOT.length)}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, []);
});

test("an <img data-hide-on-error> that fails to load is hidden; other images are left alone", () => {
  let handler, capture;
  const doc = { addEventListener: (type, fn, c) => { assert.equal(type, "error"); handler = fn; capture = c; } };
  wireImageFallback(doc);
  assert.equal(capture, true, "image error events don't bubble: the listener must capture");
  const img = (marked) => ({ tagName: "IMG", hidden: false, hasAttribute: (a) => marked && a === "data-hide-on-error" });
  const cover = img(true), other = img(false);
  handler({ target: cover });
  handler({ target: other });
  handler({ target: { tagName: "SCRIPT", hasAttribute: () => true } });
  assert.equal(cover.hidden, true);
  assert.equal(other.hidden, false);
});
