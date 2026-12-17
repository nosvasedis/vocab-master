/* Vocab Master — paper designs ("themes") for every printed sheet: worksheets (Lingo Launcher, Dictation, Answer Key)
 * and the Test Maker / read-aloud papers. A theme is only CSS over the one paper the app draws (`.worksheet.pt-<id>`),
 * so the content, the page breaks (measured with the same CSS), the answer letters and the Word files never change:
 * a teacher can switch designs at any time and a copy printed earlier still fits the answer key.
 *
 * Rules every design keeps:
 *  - text and writing lines stay near-black (a child must see where to write, on any printer or photocopier);
 *  - nothing is told by colour alone (numbers, letters, outlines carry the meaning; colour only groups);
 *  - colour designs use deep, mid-dark accents, so on a black & white printer they come out as clear greys;
 *  - black & white designs use no grey fills (photocopies turn them into blotches) and no large black areas (toner).
 * Pure (no DOM, no imports): app.js appends PAPER_THEMES_CSS to WORKSHEET_PRINT_CSS. */

export const PAPER_THEMES = [
  {
    id: "classic", name: "Clear Read", print: "bw", layout: "Outlined boxes",
    blurb: "The app's own clean sheet: clear outlines, numbered circles, calm spacing, no grey fills.",
    goodFor: "Every class, any printer", classes: [],
  },
  {
    id: "comic", name: "Comic", print: "bw", layout: "Comic panels",
    blurb: "Each exercise is a comic panel: inked frames, the task in a speech bubble, caption boxes, halftone dots.",
    goodFor: "A–C Senior · fun, any printer", classes: ["A_SENIOR", "B_SENIOR", "C_SENIOR"],
  },
  {
    id: "notebook", name: "Notebook", print: "bw", layout: "Exercise book",
    blurb: "A school exercise book: squared paper, a margin line, handwritten headings, tasks on paper tape.",
    goodFor: "Homework · feels like their τετράδιο", classes: ["B_SENIOR", "C_SENIOR"],
  },
  {
    id: "editorial", name: "Editorial", print: "bw", layout: "Exam booklet",
    blurb: "A quiet serif page with ruled bands and numbered lines, like a printed exam booklet.",
    goodFor: "D–E Senior · exam practice", classes: ["D_SENIOR", "E_SENIOR"],
  },
  {
    id: "inksaver", name: "Ink Saver", print: "bw", layout: "Hairlines",
    blurb: "Hairlines and white space only: the least toner, sharp photocopies, answers you circle.",
    goodFor: "Photocopies for the whole class", classes: [],
  },
  {
    id: "comicpop", name: "Comic Pop", print: "color", layout: "Comic panels",
    blurb: "The comic in colour: yellow captions, sky and pink halftones, bold ink. Still clear on a black & white printer.",
    goodFor: "A–C Senior · colour printer", classes: ["A_SENIOR", "B_SENIOR", "C_SENIOR"],
  },
  {
    id: "bright", name: "Bright Cards", print: "color", layout: "Cards & flashcards",
    blurb: "Each exercise a card with its own colour strip, the words to learn as flashcards — children find “the blue card”.",
    goodFor: "A–B Senior · colour printer", classes: ["A_SENIOR", "B_SENIOR"],
  },
  {
    id: "magazine", name: "Magazine", print: "color", layout: "Side column",
    blurb: "A magazine spread: a big masthead, each task in a side column beside its questions, a glossary of words.",
    goodFor: "D–E Senior · colour printer", classes: ["D_SENIOR", "E_SENIOR"],
  },
  {
    id: "studio", name: "Studio", print: "color", layout: "Soft cards",
    blurb: "The look of Vocab Master 5: indigo to sky, a serif title, soft rounded labels.",
    goodFor: "Any class · colour printer", classes: ["C_SENIOR"],
  },
  {
    id: "path", name: "Learning Path", print: "color", layout: "Trail & self-check",
    blurb: "A path through the sheet: each exercise is a stop on a dotted trail, ends with “How did I do?” and three faces to circle, and every word to learn has a box to tick.",
    goodFor: "A–C Senior · self-assessment, colour printer", classes: ["A_SENIOR", "B_SENIOR", "C_SENIOR"],
  },
];

export const DEFAULT_PAPER_THEME = "classic";
const BY_ID = new Map(PAPER_THEMES.map((t) => [t.id, t]));

/* Ids that were renamed or retired. "clear" was the first Clear Read (a dyslexia-styled variant of the plain sheet);
 * the plain sheet now carries that name, so a unit saved with "clear" keeps the name it showed and prints the plain
 * Clear Read sheet. */
const RETIRED = { clear: "classic" };
/** A known theme id (a retired one → its successor, anything else → classic, so an older value never breaks a sheet). */
export const paperThemeKey = (id) => (BY_ID.has(id) ? id : RETIRED[id] || DEFAULT_PAPER_THEME);
export const paperTheme = (id) => BY_ID.get(paperThemeKey(id));
/** The class for a sheet's root (` pt-bright`); classic adds none, so its sheets are byte-for-byte as before. */
export const paperThemeClass = (id) => (paperThemeKey(id) === DEFAULT_PAPER_THEME ? "" : ` pt-${paperThemeKey(id)}`);
/** Themes that suit a class (A_SENIOR … E_SENIOR) best. */
export const themesForClass = (classId) => PAPER_THEMES.filter((t) => t.classes.includes(classId)).map((t) => t.id);

/** Font files each design needs embedded in its PDFs (js/fonts.js; files in assets/fonts). */
export const PAPER_THEME_FONTS = {
  editorial: ["Literata"],
  studio: ["Literata", "Geologica"],
  bright: ["Fredoka"],
  comic: ["Fredoka"],
  comicpop: ["Fredoka"],
  magazine: ["Literata"],
  path: ["Fredoka"],
};

const DISPLAY = '"Manrope", "Inter", "Segoe UI", Arial, sans-serif';
const SERIF = '"Literata", "Georgia", "Times New Roman", serif';
const GEO = '"Geologica", "Manrope", "Inter", "Segoe UI", Arial, sans-serif';
// Fredoka has no Greek: Greek text (help lines) falls through to Manrope.
const ROUND = '"Fredoka", "Manrope", "Inter", "Segoe UI", Arial, sans-serif';
// Windows' own handwriting face (embedded into the PDF when it is made); others fall back to a rounded hand.
const HAND = '"Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", "Fredoka", cursive';

/* ── Learning Path (colour) ───────────────────────────────────────────────────────────────────────────────────────
 * The sheet is a path the child walks: a dotted trail runs down the page, each exercise is a stop on it (a sun-yellow
 * marker, the exercise on a green signpost), and every stop ends with "How did I do?" and three faces to circle: a
 * moment of self-assessment after each task, the way primary teachers use traffic lights. The words to learn each get
 * a small box to tick once the child knows them, the word box is a labelled "Word box", the Greek help reads upright.
 * All of it is CSS over the same paper (the faces are a drawn background, the labels pseudo-text), so pages, answers
 * and Word files stay as they are. Deep green and amber accents (white text 4.5:1 or more); yellow only behind ink. */
const P = ".worksheet.pt-path";
const svg = (body, w, h) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;
const face = (x, colour, mouth) => `<circle cx='${x}' cy='10' r='8.6' fill='white' stroke='${colour}' stroke-width='1.6'/><circle cx='${x - 3}' cy='8' r='1.1' fill='${colour}'/><circle cx='${x + 3}' cy='8' r='1.1' fill='${colour}'/><path d='${mouth}' fill='none' stroke='${colour}' stroke-width='1.5' stroke-linecap='round'/>`;
const FACES = svg(face(10, "#2b8a3e", "M5.6 11.6q4.4 4.4 8.8 0") + face(33, "#b26a00", "M28.6 13.4h8.8") + face(56, "#c2255c", "M51.6 14.8q4.4-4 8.8 0"), 66, 20);
const FLAG = svg("<path d='M4 2v16' stroke='#1f5135' stroke-width='1.8' stroke-linecap='round'/><path d='M5 3h9l-2.4 3.4L14 10H5z' fill='#1f5135'/>", 18, 20);
const PATH = `
${P} { --acc: #1f7a4a; --acc-ink: #1f5135; --acc-2: #a85300; --acc-soft: #eaf5ee; --sun: #ffd43b; --sun-soft: #fff6d6; --ink: #1b2320; --ink-2: #39443f; --ink-3: #5b6762; --rule: #cfdcd4; }
${P} :is(.ws-title, .ex-num, .ws-section, .v-word, .ex-instruction, .key-head .ex-heading, .st-passage h4, .st-speak-head b) { font-family: ${ROUND}; }
${P} .ws-band { border: 1.2pt solid var(--acc); border-radius: 6mm; background: linear-gradient(100deg, var(--acc-soft), #fff 70%); }
${P} .ws-band-title { border-left: 0; padding: 3.4mm 5mm 3.4mm 16mm; position: relative; }
${P} .ws-band-title::before { content: ""; position: absolute; left: 4mm; top: 50%; width: 8.4mm; height: 8.4mm; margin-top: -4.2mm; border-radius: 50%; background: ${FLAG} center / 5mm 5.6mm no-repeat, var(--sun); box-shadow: 0 0 0 0.8mm #fff, 0 0 0 1.1mm var(--acc); }
${P} .ws-title { font-weight: 600; font-size: 25pt; letter-spacing: 0; color: var(--acc-ink); }
${P} .ws-kind { align-self: flex-start; margin-top: 1.6mm; padding: 0.6mm 2.6mm; border-radius: 99px; background: var(--sun); color: var(--ink); letter-spacing: 0.08em; }
${P} .ws-school { color: var(--acc-ink); }
${P} .ws-band-meta { border-left: 1pt dashed var(--acc); background: #fff; }
${P} .ws-student { border: 1pt solid var(--acc); border-radius: 4mm; background: #fff; }
${P} .ws-field b { color: var(--acc-ink); }
${P} .ws-field i { border-bottom: 1pt solid var(--ink); }
${P} .ws-reuse { border-color: var(--acc); border-radius: 99px; background: var(--acc-soft); color: var(--acc-ink); }
${P} .ws-section { font-size: 10.4pt; font-weight: 600; letter-spacing: 0.04em; text-transform: none; color: var(--acc-ink); }
${P} .ws-section span { padding: 1mm 3.4mm; border-radius: 99px; background: var(--acc-soft); border: 0.8pt solid var(--acc); }
${P} .ws-section::after { border-top: 1.6pt dotted var(--acc); }
/* The trail: a dotted line down the left, a stop on it for each exercise. */
${P} .ex-block:not(.key-block) { position: relative; padding-left: 10.4mm; margin-bottom: 5.6mm; }
${P} .ex-block:not(.key-block)::before { content: ""; position: absolute; left: 3.6mm; top: 2mm; bottom: -5.6mm; width: 1.2mm; background: radial-gradient(circle, var(--acc) 0.42mm, transparent 0.48mm) center top / 1.2mm 2.4mm repeat-y; }
${P} .ex-block:not(.key-block):last-child::before { bottom: 0; }
${P} .ex-block:not(.key-block) > .ws-section { margin-left: -10.4mm; position: relative; background: #fff; }
${P} .ex-block:not(.key-block) > .ex-head { position: relative; }
${P} .ex-block:not(.key-block) > .ex-head::before { content: ""; position: absolute; left: -10.4mm; top: 50%; width: 8.4mm; height: 8.4mm; margin-top: -4.2mm; border-radius: 50%; background: radial-gradient(circle, var(--acc) 1.3mm, var(--sun) 1.4mm); box-shadow: 0 0 0 0.7mm #fff, 0 0 0 1mm var(--acc); }
${P} .ex-num { border: 0; border-radius: 99px; background: var(--acc); color: #fff; font-weight: 600; font-size: 10.2pt; min-width: 24mm; letter-spacing: 0.02em; }
${P} .ex-instruction { font-weight: 500; font-size: 12pt; line-height: 1.3; color: var(--ink); }
${P} .ex-help-el { font-style: normal; color: var(--ink-2); font-size: 9.2pt; }
${P} .ex-score { border-color: var(--acc); border-radius: 99px; color: var(--acc-ink); }
/* "How did I do?" after each stop: three faces to circle. */
${P}:not(.answer-key-sheet) .ex-block:not(.key-block) > .ex-head::after { content: "How did I do?"; flex: none; align-self: flex-start; display: block; width: 21mm; padding-bottom: 6.6mm; background: ${FACES} center bottom / 21mm 6.4mm no-repeat; font: 700 7pt/1.2 ${DISPLAY}; color: var(--ink-3); text-align: center; }
${P} .item-num { border: 1pt solid var(--acc); background: var(--acc-soft); color: var(--acc-ink); font-weight: 800; }
${P} .key-block .item-num { background: #fff; }
${P} .st-line { border-bottom-color: var(--ink); }
/* Word box and word list: a labelled box, like the one on the classroom wall. */
${P} :is(.word-bank, .word-list) { position: relative; margin-top: 3mm; padding-top: 3mm; border: 1pt solid var(--acc-2); border-radius: 3.4mm; background: var(--sun-soft); }
${P} :is(.word-bank, .word-list)::before { content: "Word box"; position: absolute; left: 3mm; top: -2.4mm; padding: 0.4mm 2.2mm; border-radius: 99px; background: var(--acc-2); color: #fff; font: 700 7.2pt/1.3 ${DISPLAY}; letter-spacing: 0.06em; }
${P} .word-list::before { content: "Words"; }
${P} :is(.word-bank, .word-list) span { background: #fff; border-color: #e3b866; border-radius: 99px; }
${P} .match-defs { border: 1pt solid var(--acc-2); border-radius: 3.4mm; background: var(--sun-soft); }
${P} .match-def-line b { border: 0; background: var(--acc-2); color: #fff; border-radius: 50%; }
/* Words to learn: a box to tick when I know the word. */
${P} .vocab-table { border: 1.2pt solid var(--acc); border-radius: 4mm; }
${P} .vocab-table td { border-bottom-color: var(--rule); }
${P} .vocab-table td + td { border-left: 1pt dashed var(--rule); }
${P} .vocab-table tr:nth-child(even) td { background: #f6fbf8; }
${P} .v-num { border: 0; background: var(--acc); color: #fff; }
${P} .v-word { font-weight: 600; font-size: 12.6pt; color: var(--acc-ink); }
${P} .v-pos { font-style: normal; }
${P} .v-coll { font-style: normal; }
${P} .vocab-cell:not(.vocab-empty) .v-top::after { content: ""; flex: none; align-self: center; width: 4.2mm; height: 4.2mm; margin-left: auto; border: 1pt solid var(--acc); border-radius: 1.2mm; background: #fff; }
${P} .vocab-cell .v-top:has(.v-emoji)::after { margin-left: 1.6mm; }
${P} .ex-item.pic-card { border: 1pt solid var(--acc); border-radius: 4mm; }
${P} .pic-card .item-num { background: var(--acc); color: #fff; border: 0; }
${P} .st-cell { border-color: var(--acc); }
${P} .st-cell.given { background: var(--sun-soft); color: var(--ink); font-weight: 800; }
${P} .st-opt b { border-color: var(--acc); color: var(--acc-ink); }
${P} :is(.st-opt.picked b, .st-order-box.picked, .match-def-line.picked b, .st-ex-ans.picked) { background: var(--acc); color: #fff; border-color: var(--acc); }
${P} :is(.st-box, .st-tf-box, .st-order-box) { border-color: var(--acc); }
${P} .st-hint { border-color: var(--acc-2); color: var(--acc-2); }
${P} .st-sort th { background: var(--acc-soft); border-color: var(--acc); color: var(--acc-ink); }
${P} .st-sort td { border-left-color: var(--acc); border-right-color: var(--acc); }
${P} .st-sort tr:last-child td { border-bottom-color: var(--acc); }
${P} .st-passage { border: 1pt solid var(--acc); border-radius: 4mm; background: #f6fbf8; }
${P} .st-audio { border-color: var(--acc); color: var(--acc-ink); border-radius: 99px; }
${P} .st-speak-n { background: var(--acc); border-color: var(--acc); }
${P} :is(.st-speak-card, .st-speak-lead, .st-story-pic, .st-mind-pic) { border-color: var(--acc); border-radius: 4mm; }
${P} .key-block { border: 0; border-left: 1.6mm solid var(--acc); border-radius: 2.4mm; background: #f6fbf8; }
${P} .key-head .ex-num { background: var(--acc); }
${P} .key-head .ex-heading { color: var(--acc-ink); }
`;

/* ── Ink Saver (black & white) ────────────────────────────────────────────────────────────────────────────────────
 * Hairlines, no fills, no black bars, a darker grey for small text (light greys vanish on photocopies). Examples and
 * picked options are circled, not filled — the way the children answer. */
const INKSAVER = `
.worksheet.pt-inksaver { --ink-2: #303030; --ink-3: #555; --rule: #9a9a9a; --tint: #fff; --tint-2: #c8c8c8; }
.worksheet.pt-inksaver .ws-band { border-width: 0.6pt; border-radius: 2mm; }
.worksheet.pt-inksaver .ws-band-title { border-left: 0; padding-left: 4.4mm; }
.worksheet.pt-inksaver .ws-band-meta { border-left-width: 0.4pt; }
.worksheet.pt-inksaver .ws-title { font-weight: 700; }
.worksheet.pt-inksaver .ws-student { border-width: 0.5pt; border-style: dashed; }
.worksheet.pt-inksaver .ws-field i { border-bottom-width: 0.6pt; border-bottom-color: var(--ink); }
.worksheet.pt-inksaver .ws-section { font-weight: 700; }
.worksheet.pt-inksaver .ws-section::after { border-top-width: 0.4pt; }
.worksheet.pt-inksaver .vocab-table { border-width: 0.5pt; }
.worksheet.pt-inksaver .vocab-table td { border-bottom-width: 0.35pt; }
.worksheet.pt-inksaver .vocab-table td + td { border-left-width: 0.35pt; }
.worksheet.pt-inksaver .v-num { border-width: 0.5pt; font-weight: 700; }
.worksheet.pt-inksaver .v-word { font-weight: 700; }
.worksheet.pt-inksaver .ex-num { border-width: 0.6pt; font-weight: 700; min-width: 0; height: 6.2mm; padding: 0 2.4mm; border-radius: 1.6mm; }
.worksheet.pt-inksaver .ex-instruction { font-weight: 650; }
.worksheet.pt-inksaver .ex-score { border-width: 0.5pt; }
.worksheet.pt-inksaver .item-num { border-width: 0.5pt; font-weight: 650; }
.worksheet.pt-inksaver .st-line { border-bottom-width: 0.6pt; border-bottom-color: var(--ink); }
.worksheet.pt-inksaver .pic-line { border-bottom-width: 0.6pt; }
.worksheet.pt-inksaver :is(.word-bank, .word-list, .match-defs, .st-passage, .st-notes) { border-width: 0.5pt; }
.worksheet.pt-inksaver :is(.word-bank, .word-list) span { border: 0; padding: 0.4mm 1.6mm; }
.worksheet.pt-inksaver :is(.word-bank, .word-list) span + span { border-left: 0.4pt solid var(--rule); border-radius: 0; padding-left: 3mm; }
.worksheet.pt-inksaver .match-def-line b { border-width: 0.5pt; }
.worksheet.pt-inksaver .ex-item.pic-card, .worksheet.pt-inksaver .key-block { border-width: 0.5pt; }
.worksheet.pt-inksaver .st-cell { border-width: 0.45pt; border-color: var(--ink-3); }
.worksheet.pt-inksaver .st-cell.given { background: #fff; font-weight: 800; color: var(--ink); border-style: dotted; }
.worksheet.pt-inksaver :is(.st-opt b, .st-box, .st-tf-box, .st-order-box) { border-width: 0.5pt; }
.worksheet.pt-inksaver :is(.st-opt.picked b, .st-order-box.picked, .match-def-line.picked b) { background: #fff; color: var(--ink); box-shadow: 0 0 0 0.9pt var(--ink); border-color: transparent; }
.worksheet.pt-inksaver .st-ex-ans.picked { background: #fff; color: var(--ink); border: 0.8pt solid var(--ink); border-radius: 99px; padding: 0 2mm; }
.worksheet.pt-inksaver .st-sort th { background: #fff; border-width: 0.5pt; border-bottom-width: 1pt; }
.worksheet.pt-inksaver .st-sort td { border-left-width: 0.5pt; border-right-width: 0.5pt; }
.worksheet.pt-inksaver .st-sort tr:last-child td { border-bottom-width: 0.5pt; }
.worksheet.pt-inksaver :is(.st-speak-n, .st-storyboard .st-story-pic small, .st-speak-thumbs small) { background: #fff; color: var(--ink); border: 0.5pt solid var(--ink); }
.worksheet.pt-inksaver :is(.st-speak-card, .st-speak-lead, .st-story-pic, .st-mind-pic, .st-mind-centre) { border-width: 0.5pt; }
.worksheet.pt-inksaver .st-speak-lead { border-left-width: 0.5pt; }
.worksheet.pt-inksaver .st-notice { background: #fff; border-width: 0.6pt; }
.worksheet.pt-inksaver :is(.st-script, .st-speak-t) { border-left-width: 0.6pt; border-left-color: var(--ink-3); }
.worksheet.pt-inksaver .st-dot { border-width: 0.6pt; }
.worksheet.pt-inksaver .st-dot.on { background: #fff; box-shadow: inset 0 0 0 0.6mm var(--ink); }
.worksheet.pt-inksaver .st-strip { border-width: 0.6pt; }
`;

/* ── Editorial (black & white) ────────────────────────────────────────────────────────────────────────────────────
 * Literata for the reading, Manrope only for small labels. No boxes around titles: a heavy rule over the band and a
 * fine one under it; exercises numbered in small capitals; lists numbered "1." as in a book. */
const EDITORIAL = `
.worksheet.pt-editorial { font-family: ${SERIF}; font-size: 11pt; --ink-3: #5c5c5c; --rule: #b4b4b4; }
.worksheet.pt-editorial :is(.ws-heading, .ws-title, .v-word, .ex-instruction, .st-passage h4, .st-speak-head b, .st-mind-centre b) { font-family: ${SERIF}; }
.worksheet.pt-editorial .ws-band { border: 0; border-top: 2.6pt solid var(--ink); border-bottom: 0.6pt solid var(--ink); border-radius: 0; overflow: visible; }
.worksheet.pt-editorial .ws-band-title { border-left: 0; padding: 3mm 0 2.6mm; }
.worksheet.pt-editorial .ws-band-meta { border-left: 0; padding: 3mm 0 2.6mm 6mm; }
.worksheet.pt-editorial .ws-title { font-weight: 700; font-size: 24pt; letter-spacing: -0.02em; }
.worksheet.pt-editorial .ws-kind { font-family: ${SERIF}; font-style: italic; text-transform: none; letter-spacing: 0; font-size: 10.4pt; font-weight: 500; color: var(--ink-2); }
.worksheet.pt-editorial .ws-book { font-family: ${SERIF}; font-size: 10.4pt; }
.worksheet.pt-editorial .ws-student { border: 0; border-bottom: 0.6pt solid var(--ink); border-radius: 0; padding: 2.4mm 0 2mm; }
.worksheet.pt-editorial .ws-section { justify-content: center; font: 600 11pt/1 ${SERIF}; font-style: italic; letter-spacing: 0.01em; text-transform: none; }
.worksheet.pt-editorial .ws-section::before { content: ""; flex: 1; border-top: 0.5pt solid var(--ink); }
.worksheet.pt-editorial .ws-section::after { border-top-width: 0.5pt; }
.worksheet.pt-editorial .vocab-table { border: 0; border-top: 1.2pt solid var(--ink); border-bottom: 1.2pt solid var(--ink); border-radius: 0; }
.worksheet.pt-editorial .vocab-table td { border-bottom-width: 0.4pt; }
.worksheet.pt-editorial .vocab-table td + td { border-left-width: 0.4pt; }
.worksheet.pt-editorial .v-num { border: 0; min-width: 4mm; padding: 0; justify-content: flex-start; font: italic 600 9.4pt/1 ${SERIF}; color: var(--ink-3); }
.worksheet.pt-editorial .v-word { font-weight: 700; font-size: 12pt; }
.worksheet.pt-editorial .ex-head { align-items: baseline; }
.worksheet.pt-editorial .ex-num { height: auto; min-width: 0; padding: 0 3mm 0 0; border: 0; border-right: 0.6pt solid var(--ink); border-radius: 0; font: 700 10pt/1.2 ${SERIF}; font-variant: small-caps; letter-spacing: 0.06em; }
.worksheet.pt-editorial .ex-instruction { font-weight: 600; font-size: 11.4pt; }
.worksheet.pt-editorial .ex-score { border: 0; border-bottom: 0.6pt solid var(--ink); border-radius: 0; font-family: ${SERIF}; }
.worksheet.pt-editorial .item-num { width: auto; min-width: 5.4mm; height: auto; margin-top: 0; border: 0; border-radius: 0; justify-content: flex-start; font: 700 10.4pt/1.7 ${SERIF}; }
.worksheet.pt-editorial .item-num:not(:empty)::after { content: "."; }
.worksheet.pt-editorial .key-block .item-num { font-size: 9.4pt; line-height: 1.45; min-width: 4.6mm; }
.worksheet.pt-editorial .st-example .item-num { font-style: italic; }
.worksheet.pt-editorial .pic-card .item-num { top: 1.4mm; left: 2mm; line-height: 1; }
.worksheet.pt-editorial :is(.word-bank, .word-list) { border: 0; border-top: 0.6pt solid var(--ink); border-bottom: 0.6pt solid var(--ink); border-radius: 0; padding: 1.8mm 0; justify-content: center; gap: 1.2mm 0; }
.worksheet.pt-editorial :is(.word-bank, .word-list) span { border: 0; border-radius: 0; padding: 0 3mm; font: italic 600 10.4pt/1.4 ${SERIF}; }
.worksheet.pt-editorial :is(.word-bank, .word-list) span + span { border-left: 0.5pt solid var(--rule); }
.worksheet.pt-editorial .match-defs { border: 0; border-left: 0.6pt solid var(--ink); border-radius: 0; padding: 0.6mm 0 0.6mm 3.4mm; }
.worksheet.pt-editorial .match-def-line b { border: 0; width: auto; min-width: 4.6mm; justify-content: flex-start; font: 700 10pt/1.4 ${SERIF}; }
.worksheet.pt-editorial .match-def-line b::after { content: "."; }
.worksheet.pt-editorial .ex-item.pic-card { border-width: 0.5pt; border-radius: 0; }
.worksheet.pt-editorial .key-block { border: 0; border-top: 0.8pt solid var(--ink); border-radius: 0; padding: 2mm 0 0; }
.worksheet.pt-editorial .st-cell { border-color: var(--ink-2); border-width: 0.5pt; font-family: ${SERIF}; }
.worksheet.pt-editorial .st-cword > .st-cell { border-radius: 0 !important; }
.worksheet.pt-editorial .st-cell.given { background: #fff; font-weight: 800; color: var(--ink); }
.worksheet.pt-editorial .st-sort th { background: #fff; border-width: 0.5pt; border-bottom-width: 1.2pt; font-family: ${SERIF}; }
.worksheet.pt-editorial .st-passage { border: 0; border-left: 1.4pt solid var(--ink); border-radius: 0; padding: 0.6mm 0 0.6mm 4mm; font-size: 11pt; line-height: 1.65; }
.worksheet.pt-editorial :is(.st-hint, .st-audio) { border-radius: 0; }
.worksheet.pt-editorial .st-opt b { font-family: ${SERIF}; border-width: 0.6pt; }
.worksheet.pt-editorial .st-notes { border-radius: 0; border-width: 0.5pt; }
.worksheet.pt-editorial :is(.st-speak-card, .st-speak-lead, .st-mind-pic, .st-story-pic) { border-radius: 0; border-width: 0.6pt; }
.worksheet.pt-editorial .ws-reuse { border-radius: 0; font-style: italic; }
`;

/* ── Bright Cards (colour) ────────────────────────────────────────────────────────────────────────────────────────
 * Each exercise is a card with a coloured header strip; five deep hues take turns (1 coral, 2 blue, 3 green, 4 violet,
 * 5 orange, then again), so "the blue card" is a place a young child can find. The words to learn are flashcards with
 * a coloured tab. Words and writing lines stay black; white on every hue is 4.5:1 or more, so the strips print as
 * mid greys with readable white text on a black & white printer. */
const HUES = [["#d4432c", "#fdeee9", "#a8321d"], ["#1971c2", "#e7f1fc", "#145a9b"], ["#27803a", "#e8f4ea", "#1f662e"], ["#7048e8", "#efeafd", "#5434b8"], ["#c44d0e", "#fdefe6", "#9a3c0b"]];
const B = ".worksheet.pt-bright";
const BRIGHT = `
${B} { --acc: ${HUES[0][0]}; --acc-soft: ${HUES[0][1]}; --acc-ink: ${HUES[0][2]}; --ink: #1d1b2e; --ink-2: #3c3a52; --ink-3: #5d5b72; --rule: #d3d1df; }
${HUES.map(([acc, soft, ink], i) => `${B} .ex-block:is([data-exercise$="${i}"], [data-exercise$="${i + 5}"]) { --acc: ${acc}; --acc-soft: ${soft}; --acc-ink: ${ink}; }`).join("\n")}
${B} :is(.ws-title, .ex-num, .ws-section, .v-word, .ex-instruction, .key-head .ex-heading) { font-family: ${ROUND}; }
${B} .ws-band { border: 1.4pt solid var(--ink); border-radius: 5mm; }
${B} .ws-band-title { border-left: 0; padding-left: 9mm; position: relative; }
${B} .ws-band-title::before { content: ""; position: absolute; left: 3.4mm; top: 2.6mm; bottom: 2.6mm; width: 2.2mm; border-radius: 2mm; background: linear-gradient(180deg, ${HUES.map((h) => h[0]).join(", ")}); }
${B} .ws-title { font-weight: 600; font-size: 25pt; letter-spacing: 0; }
${B} .ws-kind { color: var(--acc-ink); }
${B} .ws-band-meta { background: var(--acc-soft); border-left: 1pt dashed var(--acc); }
${B} .ws-student { border: 1pt solid var(--ink); border-radius: 4mm; }
${B} .ws-section { font-size: 10.4pt; font-weight: 600; letter-spacing: 0.06em; }
${B} .ws-section::before { content: ""; width: 3mm; height: 3mm; border-radius: 50%; background: var(--acc); flex: none; }
${B} .ws-section::after { border-top: 1.6pt dotted var(--acc); }
/* The exercise card: a coloured strip with the badge and the task, then the lines. */
${B} .ex-block:not(.key-block) { border: 1.4pt solid var(--acc); border-radius: 5mm; overflow: hidden; padding: 0 3.6mm 2.8mm; margin-bottom: 5.4mm; background: #fff; }
${B} .ex-block:not(.key-block) > .ws-section { margin: 0 -3.6mm; padding: 2.6mm 3.6mm 0; background: var(--acc); color: #fff; }
${B} .ex-block:not(.key-block) > .ws-section::before { background: #fff; }
${B} .ex-block:not(.key-block) > .ws-section::after { border-top-color: #fff; }
${B} .ex-block:not(.key-block) > .ex-head { margin: 0 -3.6mm 3mm; padding: 2.4mm 3.6mm; background: var(--acc); }
${B} .ex-block:not(.key-block) > .ex-head .ex-num { border: 0; border-radius: 99px; background: #fff; color: var(--acc-ink); font-weight: 600; font-size: 10.4pt; min-width: 26mm; }
${B} .ex-block:not(.key-block) > .ex-head :is(.ex-instruction, .ex-help-el) { color: #fff; }
${B} .ex-block:not(.key-block) > .ex-head .ex-instruction { font-weight: 500; font-size: 12pt; }
${B} .ex-block:not(.key-block) > .ex-head .ex-score { border: 1pt solid #fff; border-radius: 99px; color: #fff; }
${B} .ex-block:not(.key-block) > .ex-head .ex-score i { border-bottom-color: #fff; }
${B} .item-num { border: 1.1pt solid var(--acc); color: var(--acc-ink); font-weight: 800; }
/* Words to learn: flashcards with a coloured tab, a hue per row. */
${B} .vocab-table { border: 0; border-radius: 0; overflow: visible; border-spacing: 2.4mm 2mm; width: calc(100% + 4.8mm); margin: -2mm -2.4mm 0; }
${B} .vocab-table td { border: 1pt solid var(--rule); border-left: 2.4mm solid var(--acc); border-radius: 3mm; background: #fff; }
${B} .vocab-table td + td { border-left: 2.4mm solid var(--acc); }
${B} .vocab-table tr:last-child td { border-bottom: 1pt solid var(--rule); }
${B} .vocab-table td.vocab-empty { border: 0; }
${HUES.slice(1).map(([acc], i) => `${B} .vocab-table tr:nth-child(5n+${i + 2}) td { --acc: ${acc}; }`).join("\n")}
${B} .v-num { border: 0; background: var(--acc); color: #fff; }
${B} .vocab-table tr:nth-child(5n+2) .v-num { background: ${HUES[1][0]}; }
${B} .vocab-table tr:nth-child(5n+3) .v-num { background: ${HUES[2][0]}; }
${B} .vocab-table tr:nth-child(5n+4) .v-num { background: ${HUES[3][0]}; }
${B} .vocab-table tr:nth-child(5n+5) .v-num { background: ${HUES[4][0]}; }
${B} .v-word { font-weight: 600; font-size: 12.6pt; }
${B} :is(.word-bank, .word-list) { border: 1pt dashed var(--acc); border-radius: 4mm; background: var(--acc-soft); }
${B} :is(.word-bank, .word-list) span { background: #fff; border: 0.8pt solid var(--acc); border-radius: 99px; color: var(--ink); }
${B} .match-defs { border: 1pt dashed var(--acc); border-radius: 4mm; background: var(--acc-soft); }
${B} .match-def-line b { border: 0; background: var(--acc); color: #fff; border-radius: 50%; }
${B} .ex-item.pic-card { border: 1.1pt solid var(--acc); border-radius: 4mm; }
${B} .pic-card .item-num { background: var(--acc); color: #fff; border: 0; }
${B} .st-cell { border-color: var(--acc); }
${B} .st-cell.given { background: var(--acc-soft); color: var(--ink); }
${B} .st-opt b { border-color: var(--acc); color: var(--acc-ink); }
${B} :is(.st-opt.picked b, .st-order-box.picked, .match-def-line.picked b) { background: var(--acc); color: #fff; border-color: var(--acc); }
${B} .st-ex-ans.picked { background: var(--acc); }
${B} :is(.st-box, .st-tf-box, .st-order-box) { border-color: var(--acc); }
${B} .st-hint { border-color: var(--acc); color: var(--acc-ink); }
${B} .st-sort th { background: var(--acc-soft); border-color: var(--acc); }
${B} .st-sort td { border-left-color: var(--acc); border-right-color: var(--acc); }
${B} .st-sort tr:last-child td { border-bottom-color: var(--acc); }
${B} .st-passage { border: 1pt solid var(--acc); border-radius: 4mm; background: var(--acc-soft); }
${B} .st-audio { border-color: var(--acc); color: var(--acc-ink); border-radius: 99px; }
${B} :is(.st-speak-card, .st-speak-lead, .st-story-pic, .st-mind-pic) { border-color: var(--acc); border-radius: 4mm; }
${B} .st-speak-n { background: var(--acc); border-color: var(--acc); }
${B} .key-block { border: 0; border-left: 1.8mm solid var(--acc); border-radius: 2mm; background: #faf9fd; }
${B} .key-grid > .key-block:nth-child(5n+2) { --acc: ${HUES[1][0]}; }
${B} .key-grid > .key-block:nth-child(5n+3) { --acc: ${HUES[2][0]}; }
${B} .key-grid > .key-block:nth-child(5n+4) { --acc: ${HUES[3][0]}; }
${B} .key-grid > .key-block:nth-child(5n+5) { --acc: ${HUES[4][0]}; }
${B} .ws-reuse { border-color: var(--acc); border-radius: 99px; }
`;

/* ── Comic (black & white) and Comic Pop (colour) ─────────────────────────────────────────────────────────────────
 * Every exercise is a comic panel: a heavy ink frame with a hard drop shadow, the task in a speech bubble pointing at
 * a slanted caption box ("EXERCISE 1"), numbers in inked circles, the title band in halftone dots. Comic keeps to
 * black ink on white (small dots, black caption boxes); Comic Pop adds yellow captions, sky and pink dots and a
 * magenta accent — black text on yellow is 13:1, so it prints clearly in black & white too. */
function comic(id, c) {
  const S = `.worksheet.pt-${id}`;
  const dots = (colour, size = 1.9, r = 0.32) => `radial-gradient(circle, ${colour} ${r}mm, transparent ${r + 0.04}mm) 0 0 / ${size}mm ${size}mm`;
  const frame = (w, off) => `border: ${w}pt solid #111111; border-radius: 1.2mm; box-shadow: ${off}mm ${off}mm 0 #111111;`;
  return `
${S} { --ink: #111111; --ink-2: #262626; --ink-3: #444444; --rule: #111111; ${c.vars} }
${S} :is(.ws-title, .ex-num, .ws-section, .v-word, .ex-instruction, .ws-kind, .key-head .ex-heading, .st-speak-head b) { font-family: ${ROUND}; }
${S} .ws-head { margin-bottom: 6mm; }
${S} .ws-band { ${frame(2.4, 1.8)} margin-right: 1.8mm; overflow: visible; background: #fff; }
${S} .ws-band-title { border-left: 0; padding-left: 5mm; }
${S} .ws-band-meta { border-left: 2pt solid #111111; background: ${dots(c.dots)}, ${c.metaBg}; }
${S} .ws-band-meta > div { background: #fff; padding: 0.2mm 1.4mm; border-radius: 0.8mm; }
${S} .ws-title { font-weight: 700; font-size: 27pt; text-transform: uppercase; letter-spacing: 0.02em; }
${S} .ws-kind { align-self: flex-start; margin-top: 1.8mm; padding: 0.8mm 2.6mm; background: ${c.cap}; color: ${c.capText}; transform: skewX(-8deg); font-size: 8.6pt; letter-spacing: 0.14em; ${c.capShadow} }
${S} .ws-school { color: var(--ink); }
${S} .ws-student { ${frame(2, 1.2)} margin-right: 1.2mm; }
${S} .ws-field i { border-bottom: 1.2pt solid #111111; }
${S} .ws-reuse { border: 1.4pt dashed #111111; border-radius: 1.2mm; }
${S} .ws-section { font-size: 12pt; font-weight: 700; letter-spacing: 0.05em; color: ${c.section}; }
${S} .ws-section::after { border-top: 2.4pt solid ${c.sectionLine}; }
/* The panel */
${S} .ex-block:not(.key-block) { ${frame(1.8, 1.4)} padding: 3mm 3.6mm 2.6mm; margin: 0 1.4mm 6.4mm 0; background: #fff; }
${S} .ex-head { align-items: center; gap: 4.4mm; margin-bottom: 3.2mm; }
${S} .ex-num { border: 0; border-radius: 0; height: 7.6mm; min-width: 0; padding: 0 3.4mm; background: ${c.cap}; color: ${c.capText}; transform: skewX(-8deg); font-weight: 700; font-size: 10.6pt; text-transform: uppercase; letter-spacing: 0.06em; ${c.capShadow} }
${S} .ex-head > .ex-title { position: relative; padding: 1.6mm 3.4mm; border: 1.4pt solid #111111; border-radius: 4mm; background: #fff; }
${S} .ex-head > .ex-title::before { content: ""; position: absolute; left: -1.8mm; top: 50%; width: 2.8mm; height: 2.8mm; background: #fff; border-left: 1.4pt solid #111111; border-bottom: 1.4pt solid #111111; transform: translateY(-50%) rotate(45deg); }
${S} .ex-instruction { font-weight: 600; font-size: 11.6pt; }
${S} .ex-help-el { color: var(--ink-2); }
${S} .ex-score { border: 1.4pt solid #111111; border-radius: 1mm; box-shadow: 0.6mm 0.6mm 0 #111111; }
${S} .item-num { border: 1.4pt solid #111111; font-weight: 800; background: ${c.numBg}; box-shadow: 0.5mm 0.5mm 0 #111111; }
${S} .key-block .item-num { box-shadow: none; }
${S} .st-line { border-bottom: 1.1pt solid #111111; }
${S} :is(.word-bank, .word-list, .match-defs) { border: 1.6pt solid #111111; border-radius: 1.2mm; background: ${dots(c.bankDots, 1.7, 0.24)}, ${c.bankBg}; }
${S} :is(.word-bank, .word-list) span { background: #fff; border: 1.2pt solid #111111; border-radius: 1mm; box-shadow: 0.6mm 0.6mm 0 #111111; font-family: ${ROUND}; font-weight: 600; font-size: 10.2pt; }
${S} .match-def-line { background: #fff; border-radius: 1mm; padding: 0.4mm 1.2mm; }
${S} .match-def-line b { border: 0; border-radius: 0.8mm; background: ${c.cap}; color: ${c.capText}; }
${S} .vocab-table { ${frame(2, 1.4)} width: calc(100% - 1.4mm); }
${S} .vocab-table td { border-bottom: 1pt solid #111111; }
${S} .vocab-table td + td { border-left: 1pt solid #111111; }
${S} .v-num { border: 0; background: ${c.cap}; color: ${c.capText}; }
${S} .v-word { font-weight: 700; font-size: 12.4pt; }
${S} .ex-item.pic-card { ${frame(1.6, 1)} }
${S} .pic-card .item-num { box-shadow: none; }
${S} .key-block { ${frame(1.6, 1)} margin-right: 1mm; }
${S} .st-cell { border: 1pt solid #111111; }
${S} .st-cell.given { background: ${c.given}; color: var(--ink); font-weight: 800; }
${S} :is(.st-opt b, .st-box, .st-tf-box, .st-order-box) { border: 1.2pt solid #111111; }
${S} :is(.st-opt.picked b, .st-order-box.picked, .match-def-line.picked b) { background: ${c.cap}; color: ${c.capText}; }
${S} .st-ex-ans.picked { background: ${c.cap}; color: ${c.capText}; }
${S} .st-hint { border: 1.2pt solid #111111; color: var(--ink); }
${S} .st-sort th { background: ${c.bankBg}; border: 1.6pt solid #111111; }
${S} .st-sort td { border-left: 1.6pt solid #111111; border-right: 1.6pt solid #111111; }
${S} .st-sort tr:last-child td { border-bottom: 1.6pt solid #111111; }
${S} .st-passage { ${frame(1.6, 1)} margin-right: 1mm; }
${S} .st-audio { border: 1.4pt solid #111111; border-radius: 4mm; color: var(--ink); }
${S} :is(.st-speak-card, .st-speak-lead, .st-story-pic, .st-mind-pic, .st-mind-centre) { border-color: #111111; border-width: 1.6pt; box-shadow: 1mm 1mm 0 #111111; }
${S} .st-speak-n { background: ${c.cap}; color: ${c.capText}; border-color: #111111; }
${S} .st-notes { border: 1.6pt solid #111111; }
${S} .st-strip { border: 2pt solid #111111; box-shadow: 1.4mm 1.4mm 0 #111111; }
`;
}
const COMIC = comic("comic", {
  vars: "", cap: "#111111", capText: "#fff", capShadow: "", section: "#111111", sectionLine: "#111111",
  dots: "#111111", metaBg: "#fff", bankDots: "#9a9a9a", bankBg: "#fff", numBg: "#fff", given: "#ececec",
});
const COMICPOP = comic("comicpop", {
  vars: "--acc: #c2255c; --pop: #ffd43b;", cap: "#ffd43b", capText: "#111111", capShadow: "box-shadow: 0.8mm 0.8mm 0 #111111;",
  section: "#111111", sectionLine: "var(--acc)", dots: "#74c0fc", metaBg: "#e7f5ff", bankDots: "#faa2c1", bankBg: "#fff0f6", numBg: "#fff9db", given: "#fff3bf",
});

/* ── Notebook (black & white) ─────────────────────────────────────────────────────────────────────────────────────
 * A school exercise book (τετράδιο): squared paper with a double margin line, handwritten headings, each exercise on
 * a strip of paper tape, the word list as a note pinned on the page. The squares are a pale grey (they guide, they
 * don't compete); everything a child reads or writes on sits on white or in black. */
const N = ".worksheet.pt-notebook";
const NOTEBOOK = `
${N} { --ink: #1a1a1a; --ink-2: #333333; --ink-3: #555555; --rule: #9a9a9a; padding-left: 10mm;
  background-color: #fff;
  background-image: linear-gradient(90deg, transparent 5.6mm, #8a8a8a 5.6mm, #8a8a8a 5.9mm, transparent 5.9mm, transparent 6.7mm, #8a8a8a 6.7mm, #8a8a8a 7mm, transparent 7mm), linear-gradient(#d2d2d2 0.45pt, transparent 0.45pt), linear-gradient(90deg, #d2d2d2 0.45pt, transparent 0.45pt);
  background-size: 100% 100%, 5mm 5mm, 5mm 5mm; }
/* The squares fill the page (2 mm short of the 267 mm the pages are measured against, so no page grows). */
${N}:not(.studio-sheet) { min-height: 265mm; }
${N} :is(.ws-title, .ex-instruction, .ws-section, .ex-num, .ws-kind, .key-head .ex-heading) { font-family: ${HAND}; }
${N} .ws-band { border: 1pt solid #333333; border-radius: 3mm; background: #fff; box-shadow: 0 0 0 1.6mm #fff; }
${N} .ws-band-title { border-left: 0; padding-left: 4.6mm; }
${N} .ws-title { font-weight: 700; font-size: 25pt; letter-spacing: 0; }
${N} .ws-kind { text-transform: none; letter-spacing: 0; font-size: 10.4pt; font-weight: 400; color: var(--ink-2); }
${N} .ws-band-meta { border-left: 0.8pt dashed #8a8a8a; }
${N} .ws-student { background: #fff; border: 1pt solid #333333; border-radius: 3mm; }
${N} .ws-reuse { background: #fff; }
${N} .ws-section { font-size: 12pt; font-weight: 700; letter-spacing: 0; text-transform: none; }
${N} .ws-section span { background: #fff; padding: 0 1.4mm; text-decoration: underline wavy 0.8pt; text-underline-offset: 1.4mm; }
${N} .ws-section::after { border-top: 0.8pt dashed #8a8a8a; }
${N} .ex-block { margin-bottom: 6mm; }
${N} .ex-num { border: 0; border-radius: 0; height: 7.6mm; min-width: 0; padding: 0 5mm; background: #e2e2e2; transform: rotate(-2deg); font-weight: 700; font-size: 10.6pt; letter-spacing: 0; clip-path: polygon(3% 0, 97% 0, 100% 20%, 97% 40%, 100% 60%, 97% 80%, 100% 100%, 3% 100%, 0 80%, 3% 60%, 0 40%, 3% 20%); }
${N} .ex-instruction { font-weight: 700; font-size: 12pt; line-height: 1.3; }
${N} .ex-title { background: #fff; padding: 0.4mm 1.6mm; border-radius: 1mm; }
${N} .ex-score { background: #fff; border-radius: 1mm; }
${N} .item-num { border: 0; border-radius: 0; width: auto; min-width: 5.6mm; height: auto; margin-top: 0; justify-content: flex-start; font: 700 11pt/1.7 ${HAND}; }
${N} .item-num:not(:empty)::after { content: ")"; }
${N} .key-block .item-num { font-size: 9.6pt; line-height: 1.45; }
${N} .pic-card .item-num { top: 1.2mm; left: 2mm; line-height: 1; }
${N} :is(.word-bank, .word-list, .match-defs) { background: #fff; border: 1pt solid #333333; border-radius: 0.6mm; transform: rotate(-0.6deg); box-shadow: 0.9mm 1.1mm 0 #c8c8c8; }
${N} :is(.word-bank, .word-list) span { border: 0; border-radius: 0; padding: 0 2.4mm; font: 700 11pt/1.4 ${HAND}; }
${N} :is(.word-bank, .word-list) span + span { border-left: 0.6pt solid #9a9a9a; }
${N} .match-def-line b { border: 0; font-family: ${HAND}; }
${N} .match-def-line b::after { content: ")"; }
${N} .vocab-table { background: #fff; border: 1pt solid #333333; border-radius: 1.4mm; }
${N} .vocab-table td { border-bottom-color: #c8c8c8; }
${N} .vocab-table td + td { border-left: 0.8pt dashed #9a9a9a; }
${N} .v-num { border: 0; font-family: ${HAND}; font-size: 9.6pt; }
${N} .v-word { font-size: 12pt; }
${N} :is(.ex-item.pic-card, .key-block, .st-passage, .st-notes, .st-speak-card, .st-speak-lead, .st-mind-pic, .st-mind-centre, .st-story-pic, .st-sort) { background: #fff; }
${N} .st-cell { background: #fff; border-color: #555555; }
${N} .st-cell.given { background: #fff; font-weight: 800; color: var(--ink); }
${N} .st-sort th { background: #fff; }
${N} .st-opt { background: #fff; border-radius: 1mm; padding-right: 1mm; }
${N} .ex-item.pic-card { border-radius: 0.6mm; box-shadow: 0.7mm 0.9mm 0 #c8c8c8; }
`;

/* ── Magazine (colour) ────────────────────────────────────────────────────────────────────────────────────────────
 * A magazine spread for older students: a big masthead, and every exercise in two columns — the task and its number
 * in a side column, the questions beside it. The words to learn are a glossary. One deep teal, sand tints. */
const M = ".worksheet.pt-magazine";
const MAG_FLUSH = ".word-bank, .word-list, .match-defs, .pic-grid, .stem-header, .st-passage, .st-audio, .st-task, .st-notes, .st-starters, .st-lines, .st-frame, .st-sent-row, .st-story-pics, .st-speak-grid, .st-mindmap, .st-speak-lead, .st-note, .st-speak-words";
const MAGAZINE = `
${M} { --acc: #0b7285; --acc-ink: #0a5866; --acc-soft: #e9f4f5; --sand: #f7f3ea; --ink: #142629; --ink-2: #34484b; --ink-3: #5a6d70; --rule: #c9d6d8; }
${M} :is(.ws-title, .ex-instruction, .v-word, .st-passage h4, .st-speak-head b) { font-family: ${SERIF}; }
${M} .ws-band { border: 0; border-radius: 0; border-bottom: 3pt solid var(--acc); overflow: visible; }
${M} .ws-band-title { border-left: 0; padding: 0 0 3mm; }
${M} .ws-title { font-size: 33pt; font-weight: 700; letter-spacing: -0.03em; line-height: 1; }
${M} .ws-school { color: var(--acc-ink); }
${M} .ws-kind { align-self: flex-start; margin-top: 2.2mm; padding: 0.7mm 2.2mm; background: var(--acc); color: #fff; letter-spacing: 0.16em; }
${M} .ws-band-meta { border-left: 0; padding: 0 0 3mm 6mm; justify-content: flex-end; }
${M} .ws-book { font-family: ${SERIF}; font-size: 11pt; }
${M} .ws-student { border: 0; border-radius: 0; background: var(--sand); }
${M} .ws-field b { color: var(--acc-ink); }
${M} .ws-reuse { border: 0; border-radius: 0; background: var(--sand); }
${M} .ws-section { color: var(--acc-ink); font-size: 8.8pt; letter-spacing: 0.24em; }
${M} .ws-section::after { border-top: 0.6pt solid var(--acc); }
/* The spread: the task in the side column, the questions beside it. */
${M} .ex-block:not(.key-block) { display: grid; grid-template-columns: 40mm minmax(0, 1fr); column-gap: 6mm; align-items: start; padding-top: 3mm; border-top: 0.6pt solid var(--rule); margin-bottom: 5mm; }
${M} .ex-block:not(.key-block) > * { grid-column: 2; }
${M} .ex-block:not(.key-block) > .ws-section { grid-column: 1 / -1; margin-bottom: 3mm; }
${M} .ex-block:not(.key-block):has(> .ws-section) { border-top: 0; padding-top: 0; }
${M} .ex-block:not(.key-block) > .ex-head { grid-column: 1; grid-row: span 40; display: block; margin: 0; padding-right: 4mm; border-right: 0.6pt solid var(--rule); }
${M} .ex-block:not(.key-block) > .ex-head .ex-num { display: block; height: auto; min-width: 0; padding: 0; border: 0; border-radius: 0; font: 800 8.4pt/1.2 ${DISPLAY}; letter-spacing: 0.2em; text-transform: uppercase; color: var(--acc); }
${M} .ex-block:not(.key-block) > .ex-head .ex-title { margin-top: 1.6mm; }
${M} .ex-block:not(.key-block) > .ex-head .ex-instruction { font-size: 11.6pt; font-weight: 600; line-height: 1.3; }
${M} .ex-block:not(.key-block) > .ex-head .ex-score { margin-top: 2.4mm; border-color: var(--acc); color: var(--acc-ink); }
${M} .ex-block:not(.key-block) > :is(${MAG_FLUSH}) { margin-left: 0; }
${M} .ex-block:not(.key-block) > .st-sort { width: 100%; margin-left: 0; }
${M} .item-num { border: 0; border-radius: 0; width: auto; min-width: 5.4mm; height: auto; margin-top: 0; justify-content: flex-start; font: 700 10.6pt/1.7 ${SERIF}; color: var(--acc); }
${M} .key-block .item-num { font-size: 9.4pt; line-height: 1.45; }
${M} .pic-card .item-num { top: 1.4mm; left: 2mm; line-height: 1; }
/* Glossary */
${M} .vocab-table { border: 0; border-radius: 0; border-top: 1.4pt solid var(--acc); border-bottom: 1.4pt solid var(--acc); }
${M} .vocab-table td { border-bottom: 0.5pt solid var(--rule); }
${M} .vocab-table td + td { border-left: 0; }
${M} .vocab-table tr:nth-child(odd) td { background: var(--sand); }
${M} .v-num { border: 0; padding: 0; min-width: 4.4mm; justify-content: flex-start; color: var(--acc); font-size: 8.6pt; }
${M} .v-word { color: var(--acc-ink); font-weight: 700; font-size: 12.4pt; }
${M} .v-coll .v-target { color: var(--acc-ink); }
${M} :is(.word-bank, .word-list, .match-defs) { border: 0; border-left: 1.4mm solid var(--acc); border-radius: 0; background: var(--sand); }
${M} :is(.word-bank, .word-list) span { background: #fff; border-color: #e2dccd; border-radius: 0; }
${M} .match-def-line b { border: 0; background: var(--acc); color: #fff; border-radius: 0; }
${M} .ex-item.pic-card { border-color: var(--rule); border-radius: 0; }
${M} .st-cell { border-color: #8fb3b9; }
${M} .st-cword > .st-cell { border-radius: 0 !important; }
${M} .st-cell.given { background: var(--acc-soft); }
${M} .st-opt b { border-color: var(--acc); color: var(--acc-ink); }
${M} :is(.st-opt.picked b, .st-order-box.picked, .match-def-line.picked b, .st-ex-ans.picked) { background: var(--acc); color: #fff; }
${M} .st-hint { border-color: var(--acc); color: var(--acc-ink); border-radius: 0; }
${M} .st-sort th { background: var(--acc-soft); border-color: var(--acc); color: var(--acc-ink); }
${M} .st-passage { border: 0; border-left: 1.4mm solid var(--acc); border-radius: 0; background: var(--sand); }
${M} .st-audio { border-color: var(--acc); color: var(--acc-ink); border-radius: 0; }
${M} .st-speak-n { background: var(--acc); border-color: var(--acc); }
${M} :is(.st-speak-card, .st-speak-lead) { border-color: var(--acc); border-radius: 0; }
${M} .key-block { border: 0; border-top: 1.4pt solid var(--acc); border-radius: 0; background: var(--sand); }
${M} .key-head .ex-heading { color: var(--acc-ink); }
`;

/* ── Studio (colour) ──────────────────────────────────────────────────────────────────────────────────────────────
 * Vocab Master 5's own look: indigo → sky, Literata titles, Geologica labels, soft rounded cards. */
const STUDIO = `
.worksheet.pt-studio { --acc: #3b5bdb; --acc-2: #0277b6; --acc-ink: #2c45b0; --acc-soft: #edf1ff; --ink: #141a33; --ink-2: #39405c; --ink-3: #5f6684; --rule: #d5daea; }
.worksheet.pt-studio :is(.ws-school, .ws-kind, .ws-section, .ex-num, .ws-field b, .key-head .ex-heading, .st-skill) { font-family: ${GEO}; }
.worksheet.pt-studio :is(.ws-title, .ex-instruction, .v-word, .st-passage h4) { font-family: ${SERIF}; }
.worksheet.pt-studio .ws-band { border: 0; border-radius: 4mm; background: var(--acc-soft); position: relative; }
.worksheet.pt-studio .ws-band::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 1.4mm; background: linear-gradient(90deg, var(--acc), var(--acc-2)); }
.worksheet.pt-studio .ws-band-title { border-left: 0; padding-top: 4.4mm; }
.worksheet.pt-studio .ws-band-meta { border-left: 0.6pt solid #cfd7f5; padding-top: 4mm; }
.worksheet.pt-studio .ws-title { font-weight: 700; letter-spacing: -0.02em; }
.worksheet.pt-studio :is(.ws-kind, .ws-school) { color: var(--acc-ink); }
.worksheet.pt-studio .ws-student { border: 0.8pt solid var(--rule); border-radius: 3.4mm; }
.worksheet.pt-studio .ws-field b { color: var(--acc-ink); }
.worksheet.pt-studio .ws-section { font-weight: 700; letter-spacing: 0.12em; color: var(--acc-ink); }
.worksheet.pt-studio .ws-section::after { border: 0; height: 0.9pt; background: linear-gradient(90deg, var(--acc), var(--acc-2) 60%, transparent); }
.worksheet.pt-studio .vocab-table { border: 0.8pt solid var(--rule); border-radius: 3.4mm; }
.worksheet.pt-studio .vocab-table td { border-bottom-color: var(--rule); }
.worksheet.pt-studio .vocab-table td + td { border-left-color: var(--rule); }
.worksheet.pt-studio .v-num { border: 0; background: linear-gradient(135deg, var(--acc), var(--acc-2)); color: #fff; }
.worksheet.pt-studio .v-word { font-weight: 700; }
.worksheet.pt-studio .v-coll .v-target { color: var(--acc-ink); }
.worksheet.pt-studio .ex-num { border: 0; color: #fff; background: linear-gradient(135deg, var(--acc), var(--acc-2)); border-radius: 99px; font-weight: 600; min-width: 24mm; }
.worksheet.pt-studio .ex-instruction { font-weight: 600; }
.worksheet.pt-studio .ex-score { border-color: var(--rule); border-radius: 99px; color: var(--acc-ink); }
.worksheet.pt-studio .item-num { border: 0; background: var(--acc-soft); color: var(--acc-ink); font-weight: 800; }
.worksheet.pt-studio :is(.word-bank, .word-list, .match-defs) { border: 0.8pt solid #cfd7f5; border-radius: 3.4mm; background: #f7f9ff; }
.worksheet.pt-studio :is(.word-bank, .word-list) span { background: #fff; border-color: #cfd7f5; border-radius: 99px; }
.worksheet.pt-studio .match-def-line b { border: 0; background: var(--acc-soft); color: var(--acc-ink); }
.worksheet.pt-studio .ex-item.pic-card { border-color: var(--rule); border-radius: 3.4mm; }
.worksheet.pt-studio .pic-card .item-num { background: var(--acc); color: #fff; }
.worksheet.pt-studio .st-cell { border-color: #9fb0e8; }
.worksheet.pt-studio .st-cell.given { background: var(--acc-soft); }
.worksheet.pt-studio .st-opt b { border-color: var(--acc); color: var(--acc-ink); }
.worksheet.pt-studio :is(.st-opt.picked b, .st-order-box.picked, .match-def-line.picked b, .st-ex-ans.picked) { background: var(--acc); color: #fff; }
.worksheet.pt-studio .st-hint { border-color: var(--acc); color: var(--acc-ink); }
.worksheet.pt-studio .st-sort th { background: var(--acc-soft); border-color: #9fb0e8; }
.worksheet.pt-studio .st-sort td { border-left-color: #9fb0e8; border-right-color: #9fb0e8; }
.worksheet.pt-studio .st-sort tr:last-child td { border-bottom-color: #9fb0e8; }
.worksheet.pt-studio .st-passage { border-color: #cfd7f5; border-radius: 3.4mm; background: #f7f9ff; }
.worksheet.pt-studio .st-audio { border-color: var(--acc); color: var(--acc-ink); border-radius: 99px; }
.worksheet.pt-studio .st-speak-n { background: var(--acc); border-color: var(--acc); }
.worksheet.pt-studio :is(.st-speak-card, .st-speak-lead, .st-story-pic, .st-mind-pic) { border-color: #9fb0e8; border-radius: 3.4mm; }
.worksheet.pt-studio .key-block { border-color: var(--rule); border-radius: 3.4mm; }
.worksheet.pt-studio .key-head .ex-heading { color: var(--acc-ink); }
.worksheet.pt-studio .ws-reuse { border-color: #9fb0e8; color: var(--acc-ink); border-radius: 99px; }
`;

/** Every design's rules; appended to WORKSHEET_PRINT_CSS (after the density rules it may refine). */
export const PAPER_THEMES_CSS = `
/* Paper designs (studio/paper-themes.js) */
${INKSAVER}${EDITORIAL}${NOTEBOOK}${COMIC}${COMICPOP}${BRIGHT}${MAGAZINE}${STUDIO}${PATH}`;

/** Theme ids, for checks. */
export const PAPER_THEME_IDS = PAPER_THEMES.map((t) => t.id);
