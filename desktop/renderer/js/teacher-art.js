/* The teacher asset pack (assets/teacher, 34 standalone SVGs; manifest.json is the source of truth).
 * Each file has one role here. Shown with <img>, so every SVG keeps its own gradient and clip-path ids.
 * Motion files have a still partner for prefers-reduced-motion. */
export const ART_DIR = "assets/teacher/";

/** name → where it is used (also checked by tests/teacher-art.test.mjs against the manifest). */
export const ART_ROLES = {
  "lingo-welcome": "Assistant welcome screen",
  "lingo-thinking": "Assistant thinking, reduced-motion still",
  "lingo-writing": "Test Maker and worksheet generation overlay",
  "lingo-reading": "Today's teaching: 20-minute lesson plan",
  "lingo-checking": "Quality review with something to fix",
  "lingo-listening": "Practice: Lingo writing fresh sentences overlay",
  "lingo-celebrating": "Quality review: ready to use",
  "lingo-suggesting": "Today's teaching: usual test suggestion",
  "lingo-remembering": "Review difficult words dialog",
  "lingo-offline": "Generation overlay while offline",
  "lingo-syncing": "Account: using another computer",
  "lingo-helping": "Account: before signing in",
  "class-a": "My classes and Today's teaching class cards",
  "class-b": "My classes and Today's teaching class cards",
  "class-c": "My classes and Today's teaching class cards",
  "class-d": "My classes and Today's teaching class cards",
  "class-e": "My classes and Today's teaching class cards",
  "feature-vocabulary": "Assistant idea: vocabulary quiz; Today's teaching: practice game",
  "feature-sentence": "Today's teaching: homework",
  "feature-worksheet": "Today's teaching: lesson; assistant idea: worksheets",
  "feature-test": "Today's teaching: A/B test; assistant idea: test",
  "feature-dictation": "Assistant idea: practice game",
  "feature-listening": "Assistant idea: skills test with listening",
  "feature-adaptive": "Today's teaching: make it easier; Home shortcut",
  "feature-memory": "Today's teaching: continue and class memory",
  "feature-revision": "Today's teaching: 10-minute revision; assistant entry",
  "feature-preferences": "Assistant plan: class defaults; My classes header",
  "feature-sync": "Account & sync header",
  "feature-quality": "Today's teaching: difficult words; quality review header",
  "motion-thinking": "Assistant thinking (real AI request)",
  "motion-writing": "Worksheet generation (real request)",
  "motion-book": "Assistant plan: loading the unit's key words",
  "motion-sync": "Account: syncing",
  "motion-check": "Quality review: no issues found",
};

/** Reduced-motion stills for the animated files. */
export const STILL = { "motion-thinking": "lingo-thinking", "motion-writing": "lingo-writing", "motion-book": "feature-worksheet", "motion-sync": "feature-sync", "motion-check": "feature-quality" };

const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** An <img> (or <picture> for motion) for one asset. alt "" = decorative beside a visible label. */
export function art(name, { size = 40, alt = "", cls = "" } = {}) {
  if (!Object.hasOwn(ART_ROLES, name)) throw new Error(`Unknown teacher art: ${name}`);
  const img = `<img class="t-art${cls ? " " + cls : ""}" src="${ART_DIR}${name}.svg" width="${size}" height="${size}" alt="${attr(alt)}" decoding="async" draggable="false">`;
  const still = STILL[name];
  return still ? `<picture class="t-art-pic"><source media="(prefers-reduced-motion: reduce)" srcset="${ART_DIR}${still}.svg">${img}</picture>` : img;
}
export const classArtFile = (levelId) => `class-${String(levelId || "A")[0].toLowerCase()}`;
