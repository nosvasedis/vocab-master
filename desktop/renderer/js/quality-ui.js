/* Lingo's quality review for a finished paper (Test Maker, Dictation): three clear tiers.
 * 1 Ready to use · 2 Optional improvements (advisory, never blocking, never a paid retry) · 3 Needs a fix. */
import { esc, icon } from "./ui.js";
import { art } from "./teacher-art.js";

/** fix: [{ html }] rows (already-escaped html, may hold a fix button); optional: [text]. */
export function qualityHtml({ fix = [], optional = [], what = "paper" } = {}) {
  const head = (tone, title, sub, pic) => `<header class="qr-head" data-tone="${tone}">${pic}<div><small>${art("feature-quality", { size: 16, cls: "qr-ico" })}Lingo’s check</small><b>${title}</b>${sub ? `<span>${sub}</span>` : ""}</div></header>`;
  if (!fix.length && !optional.length) {
    return `<section class="qr" data-tone="ok" role="status">${head("ok", "Ready to use", `No issues found in this ${esc(what)}. Read it through once before printing.`, `<span class="qr-pic">${art("lingo-celebrating", { size: 44 })}</span>`)}<span class="qr-check">${art("motion-check", { size: 24 })}</span></section>`;
  }
  const tone = fix.length ? "fix" : "optional";
  const title = fix.length ? `${fix.length} ${fix.length === 1 ? "thing needs" : "things need"} a fix` : "Ready to use";
  const sub = fix.length ? "Real problems that change an answer or a key." : `${optional.length} optional ${optional.length === 1 ? "suggestion" : "suggestions"} to polish the language.`;
  return `<section class="qr" data-tone="${tone}" role="status">
    ${head(tone, title, sub, `<span class="qr-pic">${art(fix.length ? "lingo-checking" : "lingo-celebrating", { size: 44 })}</span>`)}
    ${fix.length ? `<ul class="qr-list qr-fix">${fix.map((r) => `<li><span class="qr-tag">Needs a fix</span><span class="qr-row">${r.html}</span></li>`).join("")}</ul>` : ""}
    ${optional.length ? `<details class="qr-opt"${fix.length ? "" : " open"}><summary>${icon("bulb", "i-xs")}Optional improvements <span class="qr-count">${optional.length}</span></summary><ul class="qr-list">${optional.map((t) => `<li><span class="qr-tag soft">Optional</span><span class="qr-row">${esc(t)}</span></li>`).join("")}</ul></details>` : ""}
  </section>`;
}
