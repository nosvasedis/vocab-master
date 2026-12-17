/* Embeds the worksheet fonts (Inter + Manrope, Latin & Greek) into standalone print/PDF
 * documents, so exported sheets look identical on any computer and printer. A paper design
 * (studio/paper-themes.js) may need more: only the fonts of the chosen design are added. */
import { PAPER_THEME_FONTS, paperThemeKey } from "../studio/paper-themes.js";

const LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const GREEK = "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF";

// [family, file, unicode-range, weight, style]
const FILES = [
  ["Inter", "inter-latin-opsz-normal.woff2", LATIN, "100 900"],
  ["Inter", "inter-greek-opsz-normal.woff2", GREEK, "100 900"],
  ["Manrope", "manrope-latin-wght-normal.woff2", LATIN, "200 800"],
  ["Manrope", "manrope-greek-wght-normal.woff2", GREEK, "200 800"],
];
// The same files as Vocab Master 5's interface (styles/base.css), so the screen and the PDF match.
const THEME_FILES = {
  Literata: [
    ["Literata", "literata-latin.woff2", LATIN, "400 800"],
    ["Literata", "literata-greek.woff2", GREEK, "400 800"],
    ["Literata", "literata-italic-latin.woff2", LATIN, "400 700", "italic"],
    ["Literata", "literata-italic-greek.woff2", GREEK, "400 700", "italic"],
  ],
  Geologica: [
    ["Geologica", "geologica-latin.woff2", LATIN, "300 800"],
    ["Geologica", "geologica-greek.woff2", GREEK, "300 800"],
  ],
  Fredoka: [["Fredoka", "fredoka-latin-wght-normal.woff2", LATIN, "300 700"]],
};

const filesFor = (theme) => [...FILES, ...(PAPER_THEME_FONTS[paperThemeKey(theme)] || []).flatMap((f) => THEME_FILES[f] || [])];
const fontUrl = (file) => new URL(`../assets/fonts/${file}`, import.meta.url).href;
const face = ([family, , range, weight, style = "normal"], src) =>
  `@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};font-display:block;src:url(${src}) format("woff2");unicode-range:${range};}`;

const urls = new Map();
async function toDataUrl(file) {
  if (!urls.has(file)) {
    urls.set(file, (async () => {
      const res = await fetch(fontUrl(file));
      const bytes = new Uint8Array(await res.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `data:font/woff2;base64,${btoa(bin)}`;
    })().catch((err) => { urls.delete(file); throw err; }));
  }
  return urls.get(file);
}

/** The paper design a sheet's HTML was drawn with (its root's `pt-<id>` class), or classic. */
export const themeInHtml = (html) => paperThemeKey(/class="worksheet[^"]*\bpt-([a-z]+)\b/.exec(String(html || ""))?.[1]);

const cached = new Map();
/** @font-face rules with the fonts inlined (cached per design after the first call). `theme`: a paper design id. */
export async function worksheetFontCss(theme) {
  const key = paperThemeKey(theme);
  if (cached.has(key)) return cached.get(key);
  let css = "";
  try {
    css = (await Promise.all(filesFor(key).map(async (f) => face(f, await toDataUrl(f[1]))))).join("\n");
  } catch (err) {
    console.warn("Worksheet fonts could not be embedded; falling back to system fonts.", err);
    return "";
  }
  cached.set(key, css);
  return css;
}

/** The on-screen paper (a shadow root) uses the page's fonts: declare a design's extra fonts there once, and wait for
 * them, so the preview measures pages with the right letters. Resolves when they are ready (or failed). */
const declared = new Set();
export async function ensurePaperThemeFonts(theme) {
  if (typeof document === "undefined") return;
  const families = PAPER_THEME_FONTS[paperThemeKey(theme)] || [];
  const fresh = families.filter((f) => !declared.has(f));
  if (fresh.length) {
    fresh.forEach((f) => declared.add(f));
    const style = document.createElement("style");
    style.dataset.paperFonts = fresh.join(" ");
    style.textContent = fresh.flatMap((f) => THEME_FILES[f] || []).map((f) => face(f, fontUrl(f[1]))).join("\n");
    document.head.append(style);
  }
  try {
    await Promise.all(families.flatMap((f) => [`400 12pt "${f}"`, `700 12pt "${f}"`]).map((spec) => document.fonts.load(spec, "Aa Αα")));
  } catch { /* the sheet still shows, in the fallback font */ }
}
