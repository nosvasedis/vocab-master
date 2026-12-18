import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ART_ROLES, ART_DIR, STILL, art, classArtFile } from "../desktop/renderer/js/teacher-art.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "desktop", "renderer");
const manifest = JSON.parse(fs.readFileSync(path.join(root, ART_DIR, "manifest.json"), "utf8"));

test("every manifest asset has exactly one role and the map has nothing extra", () => {
  assert.equal(manifest.length, 34);
  assert.equal(new Set(manifest).size, manifest.length, "duplicate names in the manifest");
  assert.deepEqual([...Object.keys(ART_ROLES)].sort(), [...manifest].sort());
});

test("every asset file exists, is a local SVG and is used somewhere in the renderer", () => {
  const sources = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory() && !["assets", "node_modules", "vendor"].includes(f.name)) walk(p); else if (/\.js$/.test(f.name)) sources.push(fs.readFileSync(p, "utf8")); } };
  walk(path.join(root, "js"));
  sources.splice(0, sources.length, ...sources.filter((c) => !c.includes("export const ART_ROLES")));
  const code = sources.join("\n");
  for (const name of manifest) {
    const file = path.join(root, ART_DIR, name + ".svg");
    assert.ok(fs.existsSync(file), `missing ${name}.svg`);
    const svg = fs.readFileSync(file, "utf8");
    assert.match(svg, /^<svg[\s>]/, `${name} is not an SVG`);
    assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/, `${name} loads something remote`);
    const named = (n) => code.includes(`"${n}"`) || code.includes(`'${n}'`);
    const motion = Object.keys(STILL).find((m) => STILL[m] === name);
    const used = name.startsWith("class-") ? /classArtFile\(/.test(code) : named(name) || (motion && named(motion));
    assert.ok(used, `${name} is not used in js/`);
  }
});

test("art() makes local images, with a still for motion and alt text kept", () => {
  assert.match(art("feature-test"), /src="assets\/teacher\/feature-test\.svg"/);
  assert.match(art("motion-check"), /prefers-reduced-motion: reduce/);
  assert.match(art("lingo-welcome", { alt: 'Lingo "hi"' }), /alt="Lingo &quot;hi&quot;"/);
  assert.equal(classArtFile("C_SENIOR"), "class-c");
  assert.throws(() => art("nope"));
});
