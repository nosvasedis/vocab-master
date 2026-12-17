/* Vocab Master Agent Bridge — the tools an agent can call (shared by MCP over stdio, MCP over HTTP and the REST API). */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { PAPER_THEMES, PAPER_THEME_FONTS, paperThemeKey } from "../desktop/renderer/studio/paper-themes.js";
import {
  engine, startJob, setStage, submitAnswer, jobState, cancelJob, readWorksheet, writeWorksheet, listWorksheets,
  newWorksheetId, exportDir, dataDir, RENDERER_DIR,
} from "./engine.mjs";

export const GUIDE = fs.readFileSync(new URL("./AGENT_GUIDE.md", import.meta.url), "utf8");

const SMART_PICK = { A_SENIOR: 12, B_SENIOR: 15, C_SENIOR: 18, D_SENIOR: 20, E_SENIOR: 22 };
const SHEETS = { lingo: "Lingo Launcher", dictation: "Dictation", answer: "Answer Key" };

/* ── helpers ─────────────────────────────────────────────────────────────────────────────────── */
function bookIdOf(app, book) {
  if (!book) return null;
  const key = String(book).trim().toUpperCase().replace(/\s+/g, "");
  if (app.CPP_BOOKS[key]) return key;
  return app.resolveCoursebookId(String(book)) || null;
}

function profileOf(app, classProfile, fallback) {
  if (!classProfile && !fallback) throw new Error(`Give classProfile: ${Object.keys(app.CLASS_PROFILES).join(", ")} (see list_classes).`);
  const id = app.resolveProfileId(classProfile || fallback || "");
  if (!app.CLASS_PROFILES[id]) throw new Error(`Unknown class "${classProfile}". Use one of: ${Object.keys(app.CLASS_PROFILES).join(", ")}.`);
  return id;
}

const listText = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : [x.text, x.type ? `(${x.type})` : "", x.greek ? `- ${x.greek}` : ""].filter(Boolean).join(" "))).join(", ") : String(v || "").trim());

/** A Step 1 row, as the app's own form builds it from a word bank entry or the agent's own word. */
function rowOf(app, entry) {
  return {
    english: String(entry.english || "").trim(),
    type: String(entry.type || "").trim(),
    greek: String(entry.greek || "").trim(),
    emojis: entry.bankEntry ? app.trustedBankEmoji(entry) : String(entry.emojis || "").trim(),
    collocation: String(entry.collocation || "").trim(),
    derivatives: listText(entry.derivatives),
    synonyms: listText(entry.synonyms),
    antonyms: listText(entry.antonyms),
  };
}

function buildForm(app, args) {
  const bookId = bookIdOf(app, args.book);
  const book = bookId ? app.CPP_BOOKS[bookId] : null;
  const classProfile = profileOf(app, args.classProfile, book?.recommendedProfile);
  const unit = Number(args.unit) || 0;
  const query = bookId ? app.queryCoursebookWords({ bookId, unit, pageRange: args.pages || "" }) : null;
  if (bookId && !unit && !args.pages) throw new Error("Give the unit (1–9) or the pages.");
  const bank = query?.words || [];
  const find = (english) => {
    const k = String(english).toLowerCase().trim();
    return bank.find((w) => w.english.toLowerCase().trim() === k) || (bookId ? app.lookupCoursebookWord(english, bookId, unit) : null);
  };

  let entries;
  if (Array.isArray(args.words) && args.words.length) {
    entries = args.words.map((w) => {
      const own = typeof w === "string" ? { english: w } : w || {};
      if (!own.english) throw new Error("Every word needs `english`.");
      const hit = find(own.english);
      // The agent's own fields win; the word bank fills what it left out.
      return hit ? { ...hit, bankEntry: true, ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== "" && v != null)), ...(own.emojis ? { bankEntry: false } : {}) } : own;
    });
  } else {
    if (!bookId) throw new Error("A book that is not in the word bank needs its words: pass `words`.");
    if (!bank.length) throw new Error(`No words in the word bank for ${book.title}, unit ${unit}${args.pages ? `, pages ${args.pages}` : ""}.`);
    const n = Number(args.wordCount) || SMART_PICK[classProfile] || 15;
    entries = (query.hasPageFilter && bank.length <= Math.max(24, n) ? bank : app.selectSmartCoursebookWords(bank, n)).map((w) => ({ ...w, bankEntry: true }));
  }

  const rows = entries.map((e) => rowOf(app, e));
  return {
    bookTitle: book?.title || String(args.book || "Worksheet"),
    unit: String(unit || query?.unit || ""),
    pageRange: String(args.pages || ""),
    classProfile,
    inputMode: "structured",
    vocabRows: rows,
    freeform: "",
    teacherHints: [],
  };
}

const FIELD_KEYS = ["type", "greek", "emojis", "collocation", "derivatives", "synonyms", "antonyms"];

/** The Step 1 columns: the app's defaults, plus word families / synonyms / opposites when asked for (or given). */
function fieldsFor(form, wordFamilies) {
  const has = (k) => form.vocabRows.some((r) => r[k]);
  return { type: true, greek: true, emojis: true, collocation: true, derivatives: Boolean(wordFamilies) || has("derivatives"), synonyms: Boolean(wordFamilies) || has("synonyms"), antonyms: Boolean(wordFamilies) || has("antonyms") };
}

/** Step 1's "AI fill": the agent writes the empty details of the words; the app's word rules check them. */
async function fillWords(app, form, fields) {
  const empty = (r) => FIELD_KEYS.filter((k) => fields[k] && !r[k]);
  const need = form.vocabRows.map((r, i) => (empty(r).length ? i : -1)).filter((i) => i >= 0);
  if (!need.length) return { filled: 0, unavailable: {} };
  const requests = need.map((i) => {
    const r = form.vocabRows[i];
    return { english: r.english, fields, provided: Object.fromEntries(FIELD_KEYS.filter((k) => r[k]).map((k) => [k, r[k]])) };
  });
  const others = form.vocabRows.filter((_, i) => !need.includes(i)).map((r) => ({ english: r.english, emojis: r.emojis }));
  const items = await app.autofillVocabulary("", form.classProfile, requests, { siblingEmojis: others });
  need.forEach((rowIndex, j) => {
    const item = items?.[j];
    if (!item) return;
    const row = form.vocabRows[rowIndex];
    FIELD_KEYS.forEach((k) => { if (fields[k] && !row[k] && String(item[k] ?? "").trim()) row[k] = String(item[k]).trim(); });
  });
  return { filled: need.length, unavailable: items?.unavailable || {} };
}

/** The form as the app sends it to its engine (columns switched on, hints from the families). */
function finishForm(form, fields) {
  const missing = form.vocabRows.filter((r) => !r.greek || !r.type).map((r) => r.english);
  if (missing.length) throw new Error(`These words still have no part of speech or Greek: ${missing.join(", ")}. Pass them as objects { english, type, greek }.`);
  form.vocabRows = form.vocabRows.map((r) => {
    const row = { english: r.english, fieldToggles: { ...fields } };
    FIELD_KEYS.forEach((k) => { row[k] = fields[k] ? String(r[k] || "").trim() : ""; });
    return row;
  });
  form.teacherHints = form.vocabRows.filter((r) => r.derivatives || r.synonyms || r.antonyms)
    .map((r) => ({ english: r.english, derivatives: r.derivatives, synonyms: r.synonyms, antonyms: r.antonyms }));
  return form;
}

function checkTypes(app, classProfile, args) {
  const profile = app.CLASS_PROFILES[classProfile];
  const wrong = [...(args.dictationTypes || []).map((t) => String(t).toUpperCase()).filter((t) => !profile.allowDictation.includes(t)),
    ...(args.lingoTypes || []).map((t) => String(t).toUpperCase()).filter((t) => !profile.allowLingo.includes(t))];
  if (wrong.length) throw new Error(`Not allowed for ${profile.label}: ${wrong.join(", ")}. Dictation: ${profile.allowDictation.join(", ")}. Lingo: ${profile.allowLingo.join(", ")}.`);
  if (args.sheets && !["both", "dictation", "lingo"].includes(args.sheets)) throw new Error('`sheets` is "both", "dictation" or "lingo".');
}

function buildPlan(app, form, args) {
  const profile = app.CLASS_PROFILES[form.classProfile];
  const sheets = args.sheets || "both";
  const dict = (args.dictationTypes || []).map((t) => String(t).toUpperCase());
  const lingo = (args.lingoTypes || []).map((t) => String(t).toUpperCase());
  const options = { vocabFeatures: app.analyzeVocabFeatures(form) };
  if (dict.length || lingo.length) Object.assign(options, { exerciseMode: "custom", customDictationTypes: sheets === "lingo" ? [] : dict, customLingoTypes: sheets === "dictation" ? [] : lingo });
  if (args.dictationCount != null) options.dictationCount = Math.max(0, Math.min(8, Number(args.dictationCount)));
  if (args.lingoCount != null) options.lingoCount = Math.max(0, Math.min(4, Number(args.lingoCount)));
  if (sheets === "lingo") options.dictationCount = 0;
  if (sheets === "dictation") options.lingoCount = 0;
  let plan = app.pickGenerationPlan(form.classProfile, options);
  // A custom mix names only one sheet's types: the other sheet is still made (with its own random types) unless left out.
  if (options.exerciseMode === "custom" && sheets === "both" && (!dict.length || !lingo.length)) {
    const auto = app.pickGenerationPlan(form.classProfile, { vocabFeatures: options.vocabFeatures, dictationCount: options.dictationCount, lingoCount: options.lingoCount });
    plan = app.buildPlanFromCustom(profile, dict.length ? dict : auto.dictationTypes, lingo.length ? lingo : auto.lingoTypes, options.vocabFeatures);
  }
  return plan;
}

function exerciseList(app, data) {
  const list = (sheet, arr) => (arr || []).map((ex) => ({ sheet, number: ex.number, typeId: ex.typeId, type: app.EXERCISE_LABELS[ex.typeId] || ex.typeId, lines: (ex.items || []).length }));
  return [...list("lingo", data.lingoLauncher?.practice), ...list("dictation", data.dictation?.exercises)];
}

function summary(app, entry, validation, extra = {}) {
  const data = entry.data;
  const v = validation || app.validateWorksheet(data);
  const vocab = data.lingoLauncher?.vocabulary || [];
  return {
    worksheetId: entry.id,
    label: entry.label,
    classProfile: entry.profileId,
    words: vocab.map((w) => w.english),
    exercises: exerciseList(app, data),
    valid: v.valid,
    issues: v.issues,
    notes: v.notes,
    sentToApp: Boolean(entry.sentAt),
    next: v.valid
      ? "Check the exercises (get_worksheet), then export_worksheet (pdf/docx/html). Use remake_line to change a line."
      : "Run fix_issues so the engine asks you to rewrite just the faulty lines, or edit_worksheet yourself.",
    ...extra,
  };
}

function saveEntry(app, entry, { send } = {}) {
  entry.savedAt = new Date().toISOString();
  if (send || entry.sentAt) entry.sentAt = entry.savedAt; // once sent, every change goes to the app as well
  return writeWorksheet(entry);
}

function sheetsOf(data) {
  return [data.lingoLauncher?.practice?.length || data.lingoLauncher?.vocabulary?.length ? "lingo" : null, data.dictation?.exercises?.length ? "dictation" : null, data.dictation?.exercises?.length || data.lingoLauncher?.practice?.length ? "answer" : null].filter(Boolean);
}

// A paper design's own fonts (studio/paper-themes.js), the same files the app embeds (js/fonts.js).
const THEME_FONT_FILES = {
  Literata: [["literata-latin.woff2", "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD", "400 800"], ["literata-greek.woff2", "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF", "400 800"], ["literata-italic-latin.woff2", "U+0000-00FF, U+2000-206F", "400 700", "italic"]],
  Geologica: [["geologica-latin.woff2", "U+0000-00FF, U+0131, U+0152-0153, U+2000-206F, U+20AC, U+2122, U+2212", "300 800"], ["geologica-greek.woff2", "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF", "300 800"]],
  Fredoka: [["fredoka-latin-wght-normal.woff2", "U+0000-00FF, U+2000-206F", "300 700"]],
};
function themeFontCss(theme) {
  try {
    return (PAPER_THEME_FONTS[paperThemeKey(theme)] || []).flatMap((family) => (THEME_FONT_FILES[family] || []).map(([file, range, weight, style = "normal"]) =>
      `@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(RENDERER_DIR, "assets", "fonts", file)).toString("base64")}) format("woff2");unicode-range:${range};}`)).join("\n");
  } catch { return ""; }
}

let fontCss = null;
function worksheetFontCss() {
  if (fontCss != null) return fontCss;
  const FILES = [
    ["Inter", "inter-latin-opsz-normal.woff2", "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD", "100 900"],
    ["Inter", "inter-greek-opsz-normal.woff2", "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF", "100 900"],
    ["Manrope", "manrope-latin-wght-normal.woff2", "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD", "200 800"],
    ["Manrope", "manrope-greek-wght-normal.woff2", "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF", "200 800"],
  ];
  try {
    fontCss = FILES.map(([family, file, range, weight]) => `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(RENDERER_DIR, "assets", "fonts", file)).toString("base64")}) format("woff2");unicode-range:${range};}`).join("\n");
  } catch { fontCss = ""; }
  return fontCss;
}

function sheetHtml(app, data, sheet, design) {
  const opts = { showAnswers: false, ...(design ? { paperTheme: paperThemeKey(design) } : {}) };
  const theme = paperThemeKey(design || data.meta?.paperTheme);
  const body = sheet === "lingo" ? app.renderLingoLauncher(data, opts) : sheet === "answer" ? app.renderAnswerKey(data, opts) : app.renderDictation(data, opts);
  // Pictures are the app's own files: the page points at them.
  return app.buildWorksheetPrintDocument(body, SHEETS[sheet], `${worksheetFontCss()}\n${themeFontCss(theme)}`)
    .replace("<head>", `<head>\n<base href="${pathToFileURL(RENDERER_DIR).href}/">`);
}

function findEdge() {
  const candidates = [
    process.env.VM_BRIDGE_BROWSER,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Google/Chrome/Application/chrome.exe"),
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/chromium", "/usr/bin/google-chrome", "/usr/bin/microsoft-edge",
  ].filter(Boolean);
  return candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
}

/* The browser prints to a new file next to the PDF (a ".part.pdf"); the old PDF is not touched while it prints.
 * The print counts only when the browser ended without an error (not killed, no time-out) and the new file is a
 * whole PDF (isCompletePdf). Then commitPdfs moves it over the old one; anything else deletes the part file and
 * fails, so an interrupted print never replaces a good PDF and is never reported as a success. */
function printPdf(htmlFile, pdfFile) {
  const browser = findEdge();
  if (!browser) return Promise.reject(new Error("PDF needs Microsoft Edge or Chrome (set VM_BRIDGE_BROWSER). Export html or docx instead."));
  const profile = path.join(dataDir(), "pdf-browser");
  const part = path.join(path.dirname(pdfFile), `.${path.basename(pdfFile, ".pdf")}.${process.pid}-${Date.now().toString(36)}.part.pdf`);
  return new Promise((resolve, reject) => {
    execFile(browser, ["--headless=new", "--disable-gpu", "--no-first-run", "--allow-file-access-from-files", `--user-data-dir=${profile}`,
      "--no-pdf-header-footer", "--virtual-time-budget=4000", `--print-to-pdf=${part}`, pathToFileURL(htmlFile).href],
    { timeout: Number(process.env.VM_BRIDGE_PDF_TIMEOUT_MS) || 90_000, windowsHide: true }, (err) => {
      const why = err ? (err.killed || err.signal ? `the print was interrupted (${err.signal || "stopped"})` : err.message)
        : isCompletePdf(part) ? "" : "the new PDF is incomplete";
      if (why) { dropFile(part); return reject(new Error(`PDF export failed: ${why}. ${fs.existsSync(pdfFile) ? "The earlier PDF was left as it was." : "No PDF was written."}`)); }
      resolve({ part, file: pdfFile });
    });
  });
}

const dropFile = (file) => { try { fs.rmSync(file, { force: true }); } catch { /* best effort */ } };

/** Moves checked prints over the old PDFs, only once every sheet printed. */
function commitPdfs(prints) {
  for (const [n, { part, file }] of prints.entries()) {
    try { fs.renameSync(part, file); } catch (e) {
      prints.slice(n).forEach((p) => dropFile(p.part));
      throw new Error(`PDF export could not replace ${file} (is it open in another program? Close it and export again): ${e.message}`);
    }
  }
}

/**
 * A whole PDF, not one cut off mid-write: "%PDF-" at the start, "%%EOF" at the end, a startxref that points
 * inside the file at a cross-reference table or stream, and at least one page.
 */
export function isCompletePdf(file) {
  try {
    const buf = fs.readFileSync(file);
    if (buf.length < 64 || buf.subarray(0, 5).toString("latin1") !== "%PDF-") return false;
    const tail = buf.subarray(Math.max(0, buf.length - 1024)).toString("latin1");
    if (!/%%EOF\s*$/.test(tail)) return false;
    const m = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail);
    const at = m ? Number(m[1]) : -1;
    if (!(at > 0 && at < buf.length)) return false;
    const there = buf.subarray(at, at + 32).toString("latin1");
    if (!/^(xref\b|\d+\s+\d+\s+obj\b)/.test(there)) return false;
    return /\/Type\s*\/Page(?![a-zA-Z])/.test(buf.toString("latin1"));
  } catch { return false; }
}

const safeName = (s) => String(s).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 120) || "Worksheet";

/* ── the tools ───────────────────────────────────────────────────────────────────────────────── */
const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const num = (description) => ({ type: "number", description });
const WS_ID = str("The worksheet id (from create_worksheet or list_worksheets).");
const SHEET = str('"lingo" (Lingo Launcher practice) or "dictation".', { enum: ["lingo", "dictation"] });

export const TOOLS = [
  {
    name: "get_guide",
    description: "How to make good worksheets with Vocab Master: the workflow, the classes, the sheets and the rules the engine checks. Read it once before your first worksheet.",
    inputSchema: { type: "object", properties: {} },
    run: async () => ({ guide: GUIDE }),
  },
  {
    name: "list_books",
    description: "The coursebooks in the app's word bank (Cambridge Primary Path 1–3) with their units, levels and the class each suits.",
    inputSchema: { type: "object", properties: {} },
    run: async () => {
      const app = await engine();
      return {
        books: Object.values(app.CPP_BOOKS).map((b) => ({
          book: b.id, title: b.title, cefr: b.cefr, recommendedClass: b.recommendedProfile,
          units: Object.entries(b.units || {}).map(([n, u]) => ({ unit: Number(n), title: u.title, pages: app.getCppUnitStructure(b.id, Number(n))?.sections?.[0]?.pageRange || "" })),
        })),
        note: "Any other book works too: pass its title as `book` and its words (with type and greek) to create_worksheet.",
      };
    },
  },
  {
    name: "list_unit_words",
    description: "The word bank entries of one unit (optionally narrowed to pages): English, part of speech, Greek, example, Student's Book or Workbook. Use it to choose the words for a worksheet.",
    inputSchema: { type: "object", required: ["book", "unit"], properties: { book: str('Book id or title, e.g. "CPP2" or "Cambridge Primary Paths 2".'), unit: num("Unit number, 1–9."), pages: str('Optional page range, e.g. "72-75" or "WB 40-41".') } },
    run: async ({ book, unit, pages }) => {
      const app = await engine();
      const bookId = bookIdOf(app, book);
      if (!bookId) throw new Error(`"${book}" is not in the word bank. Books: ${Object.keys(app.CPP_BOOKS).join(", ")}.`);
      const q = app.queryCoursebookWords({ bookId, unit, pageRange: pages || "" });
      return {
        book: bookId, title: q.bookTitle, unit: q.unit, unitTitle: app.CPP_BOOKS[bookId].units?.[q.unit]?.title || "", counts: q.counts,
        words: q.words.map((w) => ({ english: w.english, type: w.type, greek: w.greek, example: w.example, source: w.source === "wb" ? "Workbook" : "Student's Book", page: w.page, section: w.section })),
        defaultPick: app.selectSmartCoursebookWords(q.words, SMART_PICK[app.CPP_BOOKS[bookId].recommendedProfile] || 15).map((w) => w.english),
      };
    },
  },
  {
    name: "list_classes",
    description: "The class profiles (A–E Senior): Greek school grades, CEFR level, age, default number of words, sentence length.",
    inputSchema: { type: "object", properties: {} },
    run: async () => {
      const app = await engine();
      return { classes: Object.values(app.CLASS_PROFILES).map((p) => ({ classProfile: p.id, label: p.label, greekGrades: p.greekGrades, cefr: p.cefr, age: p.ageRange, words: SMART_PICK[p.id], maxSentenceWords: p.maxSentenceWords, topics: p.topics })) };
    },
  },
  {
    name: "list_exercise_types",
    description: "The exercise types a class may use, for the Dictation sheet (D..) and the Lingo Launcher practice (L..), with what each one is.",
    inputSchema: { type: "object", required: ["classProfile"], properties: { classProfile: str('e.g. "B_SENIOR".') } },
    run: async ({ classProfile }) => {
      const app = await engine();
      const id = profileOf(app, classProfile);
      const p = app.CLASS_PROFILES[id];
      const view = (t) => ({ typeId: t, name: app.EXERCISE_LABELS[t], what: app.EXERCISE_DESCRIPTIONS[t] || "", kind: app.EXERCISE_FAMILIES[t] || "" });
      return { classProfile: id, dictation: p.allowDictation.map(view), lingo: p.allowLingo.map(view), note: "Leave the types out and the engine picks a balanced mix that differs from the last worksheets." };
    },
  },
  {
    name: "create_worksheet",
    description: "Start a new worksheet unit (Lingo Launcher and/or Dictation, plus its answer key). Returns a job: each turn holds the engine's brief (first the word details for the vocabulary table, then the worksheet itself); answer each with submit_answer. The engine checks it and may ask for fixes in further turns, then saves the worksheet (and by default puts it in the app's Library).",
    inputSchema: {
      type: "object", required: ["book"],
      properties: {
        book: str('Book id or title ("CPP1", "CPP2", "CPP3", or any title with your own words).'),
        unit: num("Unit number."),
        pages: str("Optional page range within the unit."),
        classProfile: str("A_SENIOR … E_SENIOR. Default: the book's class."),
        words: { type: "array", description: 'Optional: the words to use, as English strings (looked up in the word bank) or objects { english, type, greek, collocation?, emojis?, derivatives?, synonyms?, antonyms? }. Default: the app\'s smart pick for the unit.', items: { anyOf: [{ type: "string" }, { type: "object" }] } },
        wordCount: num("Optional: how many words the smart pick takes (default by class)."),
        sheets: str('"both" (default), "dictation" or "lingo".', { enum: ["both", "dictation", "lingo"] }),
        dictationTypes: { type: "array", items: { type: "string" }, description: "Optional exercise types for the Dictation, e.g. [\"D01\",\"D03\",\"D26\"]." },
        lingoTypes: { type: "array", items: { type: "string" }, description: "Optional exercise types for the Lingo practice, e.g. [\"L01\"]." },
        dictationCount: num("Optional number of Dictation exercises when the types are left to the engine (3–5 usual)."),
        lingoCount: num("Optional number of Lingo practice exercises (1–2 usual)."),
        wordFamilies: { type: "boolean", description: "Also give the words their word family, synonyms and opposites (good for C–E Senior; enables D02/D05/D06-type exercises). Default false." },
        fillWords: { type: "boolean", description: "Write the empty word details first, as the app's AI fill does (default true; false keeps them empty)." },
        sendToApp: { type: "boolean", description: "Put the finished worksheet in the app's Library (default true)." },
      },
    },
    run: async (args) => {
      const app = await engine();
      const form = buildForm(app, args);
      checkTypes(app, form.classProfile, args);
      const fields = fieldsFor(form, args.wordFamilies);
      if (args.fillWords === false) finishForm(form, fields); // nothing to fill: a word without type or Greek fails now
      const id = newWorksheetId();
      return startJob("create", { worksheetId: id }, async () => {
        setStage("Step 1 of 2: fill in the empty details of the unit's words for the vocabulary table (the app's word rules check every field).");
        const fill = args.fillWords === false ? { filled: 0, unavailable: {} } : await fillWords(app, form, fields);
        finishForm(form, fields);
        const plan = buildPlan(app, form, args);
        setStage("Step 2 of 2: write the whole worksheet JSON (vocabulary table, Lingo practice, Dictation) to the locked plan.");
        const { data, validation } = await app.generateWorksheets(form, "", { plan });
        const entry = {
          id, profileId: form.classProfile, signature: plan.signature || "", savedAt: "",
          label: form.unit ? `Unit ${form.unit} · ${form.bookTitle}` : form.bookTitle, pageRange: form.pageRange,
          form, data, plan, madeBy: "agent",
        };
        saveEntry(app, entry, { send: args.sendToApp !== false });
        if (plan.signature) app.saveSignature(form.classProfile, plan.signature, id);
        return { entry, view: summary(app, entry, validation, { wordsFilled: fill.filled, noGenuineValue: fill.unavailable }) };
      });
    },
  },
  {
    name: "submit_answer",
    description: "Answer a job's open turn with ONE JSON object written to that turn's instructions and request. Returns the next turn (status needs_answer) or the result (status done / failed).",
    inputSchema: { type: "object", required: ["jobId", "answer"], properties: { jobId: str("The job id."), answer: { description: "The JSON object (or its text).", anyOf: [{ type: "object" }, { type: "string" }] } } },
    run: async ({ jobId, answer }) => submitAnswer(jobId, answer),
  },
  {
    name: "get_job",
    description: "A job's current turn or result again (e.g. after a lost reply).",
    inputSchema: { type: "object", required: ["jobId"], properties: { jobId: str("The job id.") } },
    run: async ({ jobId }) => jobState(jobId),
  },
  {
    name: "cancel_job",
    description: "Stop a job that is waiting for an answer.",
    inputSchema: { type: "object", required: ["jobId"], properties: { jobId: str("The job id.") } },
    run: async ({ jobId }) => cancelJob(jobId),
  },
  {
    name: "list_worksheets",
    description: "Worksheets made through the bridge, newest first.",
    inputSchema: { type: "object", properties: { limit: num("Default 20.") } },
    run: async ({ limit = 20 } = {}) => {
      const app = await engine();
      return { worksheets: listWorksheets().slice(0, limit).map((e) => ({ worksheetId: e.id, label: e.label, classProfile: e.profileId, savedAt: e.savedAt, sentToApp: Boolean(e.sentAt), exercises: exerciseList(app, e.data).map((x) => `${x.sheet} ${x.number}: ${x.typeId} ${x.type}`) })) };
    },
  },
  {
    name: "get_worksheet",
    description: "A worksheet's full JSON (vocabulary table, Lingo practice, Dictation exercises with answers) and the engine's check of it.",
    inputSchema: { type: "object", required: ["worksheetId"], properties: { worksheetId: WS_ID } },
    run: async ({ worksheetId }) => {
      const app = await engine();
      const entry = readWorksheet(worksheetId);
      return { ...summary(app, entry), data: entry.data };
    },
  },
  {
    name: "edit_worksheet",
    description: "Change a worksheet yourself: replace one exercise (sheet + exercise + value) or the whole worksheet data. The engine normalises and checks it again and saves it.",
    inputSchema: {
      type: "object", required: ["worksheetId"],
      properties: {
        worksheetId: WS_ID,
        sheet: SHEET,
        exercise: num("The exercise number to replace."),
        value: { type: "object", description: "The new exercise object (same shape as in get_worksheet)." },
        data: { type: "object", description: "Or: the whole new worksheet data." },
      },
    },
    run: async ({ worksheetId, sheet, exercise, value, data }) => {
      const app = await engine();
      const entry = readWorksheet(worksheetId);
      if (data) entry.data = { ...data, meta: entry.data.meta, generationPlan: entry.data.generationPlan };
      else if (sheet && exercise && value) {
        const list = sheet === "lingo" ? entry.data.lingoLauncher.practice : entry.data.dictation.exercises;
        const i = list.findIndex((x) => x.number === Number(exercise));
        if (i < 0) throw new Error(`No ${sheet} exercise ${exercise}.`);
        list[i] = { ...value, number: Number(exercise) };
      } else throw new Error("Pass sheet + exercise + value, or data.");
      app.normalizeWorksheetExercises(entry.data);
      const validation = app.validateWorksheet(entry.data);
      entry.data.coverageReport = validation.coverage;
      saveEntry(app, entry);
      return summary(app, entry, validation);
    },
  },
  {
    name: "remake_line",
    description: "Have one line of an exercise written again, optionally with a wish (\"easier\", \"use the word island\"). Returns a job: answer its turn with submit_answer.",
    inputSchema: { type: "object", required: ["worksheetId", "sheet", "exercise", "line"], properties: { worksheetId: WS_ID, sheet: SHEET, exercise: num("Exercise number."), line: num("Line (item) number."), wish: str("Optional: what the new line should be like.") } },
    run: async ({ worksheetId, sheet, exercise, line, wish = "" }) => {
      const app = await engine();
      const entry = readWorksheet(worksheetId);
      return startJob("remake", { worksheetId }, async () => {
        const result = await app.remakeWorksheetItem(entry.form, "", entry.data, { sheet, exercise: Number(exercise), item: Number(line), wish });
        entry.data = result.data;
        saveEntry(app, entry);
        return { entry, view: summary(app, entry, result.validation, { changed: result.changed !== false }) };
      });
    },
  },
  {
    name: "fix_issues",
    description: "Let the engine find the faulty lines of a worksheet (wrong or lopsided key, answer given away, broken format) and ask you to rewrite just those. Returns a job.",
    inputSchema: { type: "object", required: ["worksheetId"], properties: { worksheetId: WS_ID } },
    run: async ({ worksheetId }) => {
      const app = await engine();
      const entry = readWorksheet(worksheetId);
      const validation = app.validateWorksheet(entry.data);
      if (validation.valid) return { status: "done", ...summary(app, entry, validation), message: "Nothing to fix." };
      return startJob("fix", { worksheetId }, async () => {
        const result = await app.fixWorksheetValidationIssues(entry.form, "", entry.data, validation);
        entry.data = result.data;
        saveEntry(app, entry);
        return { entry, view: summary(app, entry, result.validation, { message: result.message }) };
      });
    },
  },
  {
    name: "export_worksheet",
    description: "Write the worksheet's sheets to files the teacher can print: pdf (A4, needs Edge or Chrome), docx (Word) or html. Returns the file paths.",
    inputSchema: {
      type: "object", required: ["worksheetId"],
      properties: {
        worksheetId: WS_ID,
        format: str('"pdf" (default), "docx" or "html".', { enum: ["pdf", "docx", "html"] }),
        sheets: { type: "array", items: { type: "string", enum: ["lingo", "dictation", "answer"] }, description: "Default: every sheet the worksheet has, plus the answer key." },
        folder: str("Optional folder for the files (default: Documents/Vocab Master Agent)."),
        design: str(`Optional paper design for pdf/html (default: the worksheet's own, else classic = Clear Read). ${PAPER_THEMES.map((t) => `"${t.id}": ${t.name}, ${t.print === "bw" ? "black & white" : "colour"} printer, ${t.goodFor}`).join("; ")}. Word files keep the plain Clear Read look.`, { enum: PAPER_THEMES.map((t) => t.id) }),
      },
    },
    run: async ({ worksheetId, format = "pdf", sheets, folder, design }) => {
      const app = await engine();
      const entry = readWorksheet(worksheetId);
      const data = entry.data;
      const want = (sheets?.length ? sheets : sheetsOf(data)).filter((s) => sheetsOf(data).includes(s));
      if (!want.length) throw new Error("This worksheet has none of those sheets.");
      const dir = path.resolve(folder || exportDir());
      fs.mkdirSync(dir, { recursive: true });
      const base = safeName(`${app.fileBaseName(data.meta)} ${entry.form.bookTitle ? `- ${entry.form.bookTitle}` : ""}`);
      const files = [];
      const prints = []; // PDFs printed and checked, moved over the old ones only once every sheet printed
      try {
      for (const sheet of want) {
        const file = path.join(dir, `${base} - ${SHEETS[sheet]}.${format}`);
        if (format === "docx") {
          const blob = sheet === "lingo" ? await app.buildLingoDocx(data) : sheet === "answer" ? await app.buildAnswerKeyDocx(data) : await app.buildDictationDocx(data);
          fs.writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
        } else {
          const html = sheetHtml(app, data, sheet, design);
          const htmlFile = format === "html" ? file : path.join(dataDir(), "print", `${worksheetId}-${sheet}.html`);
          fs.mkdirSync(path.dirname(htmlFile), { recursive: true });
          fs.writeFileSync(htmlFile, html);
          if (format === "pdf") prints.push(await printPdf(htmlFile, file));
        }
        files.push({ sheet: SHEETS[sheet], file });
      }
      } catch (e) {
        prints.forEach((p) => dropFile(p.part));
        throw e;
      }
      commitPdfs(prints);
      return { worksheetId, format, files };
    },
  },
  {
    name: "send_to_app",
    description: "Put the worksheet in the Vocab Master app's Library (Worksheets → open it, edit, print, project). The app picks it up while it is open and the bridge is running.",
    inputSchema: { type: "object", required: ["worksheetId"], properties: { worksheetId: WS_ID } },
    run: async ({ worksheetId }) => {
      const app = await engine();
      const entry = readWorksheet(worksheetId);
      saveEntry(app, entry, { send: true });
      return { worksheetId, sentToApp: true, sentAt: entry.sentAt, note: "It appears in the app's Library within a few seconds (Library → Units)." };
    },
  },
];

const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

/** Runs a tool by name; errors come back as messages the agent can act on. */
export async function callTool(name, args = {}) {
  const tool = BY_NAME.get(name);
  if (!tool) throw new Error(`Unknown tool ${name}. Tools: ${TOOLS.map((t) => t.name).join(", ")}.`);
  return tool.run(args || {});
}
