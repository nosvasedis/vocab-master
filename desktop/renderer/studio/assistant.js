/* Vocab Master — teacher assistant brain (pure).
 * Turns a request ("test for Unit 4", "a test on Present Simple vs Present Continuous for E class",
 * "a spelling game for unit 3") into an editable plan, and asks at most two clarifying
 * questions. Clear requests are understood locally (free, instant); fuzzy ones go to a small AI call
 * that returns the same plan shape. The plan is handed to the Unit test, Practice or worksheet makers.
 * (The read-aloud dictation is retired: a request for one becomes a Practice round of listening and spelling.) */
import { greekDefault } from "./teaching.js";
import { CPP_BOOKS } from "../coursebook-data.js";
import { DIFFICULTY, parseLevel, GRAMMAR_MENU, LEVEL_IDS, BOOK_LEVEL, grammarLabel } from "./levels.js";
import { SKILLS } from "./tasks.js";
import { PRESETS } from "./practice/catalog.js";
import { parseOwnWords } from "./own-words.js";
import { findWordChoice, normalizeChoice, describeChoice, cutList, WORD_MODES, SECTION_KEYS } from "./word-choice.js";
import { LENGTHS } from "./test-builder.js";

export const KINDS = {
  test: { label: "Test", icon: "🧾" },
  quiz: { label: "Quick quiz", icon: "⚡" },
  practice: { label: "Practice game", icon: "🎯" },
  worksheet: { label: "Worksheets (Lingo Launcher + Dictation)", icon: "📄" },
};

const ALL_GRAMMAR = LEVEL_IDS.flatMap((id) => GRAMMAR_MENU[id].map((g) => ({ g, id })));
const norm = (s) => String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();

/** Grammar topics named in a request (menu topics, or "X vs Y" phrases). */
export function findGrammar(text) {
  const t = norm(text);
  const out = [];
  for (const { g } of ALL_GRAMMAR) {
    const key = norm(g).replace(/\s*\([^)]*\)/g, "");
    if (key.length <= 3 || !t.includes(key) || out.some((x) => norm(x).includes(key))) continue;
    // "past simple" matches both "past simple (regular)" and "(irregular)": keep the plain name.
    const twins = ALL_GRAMMAR.filter((x) => norm(x.g).replace(/\s*\([^)]*\)/g, "") === key);
    out.push(twins.length > 1 && !t.includes(norm(g)) ? key : g);
  }
  // Longest match wins: "present simple vs present continuous" over its parts.
  const kept = out.filter((g) => !out.some((o) => o !== g && norm(o).includes(norm(g).replace(/\s*\([^)]*\)/g, ""))));
  const vs = t.match(/([a-z' ]{4,40}?)\s+(?:vs\.?|versus|and|or)\s+([a-z' ]{4,40}?)(?=\s+(?:for|test|worksheet|quiz|dictation|in|to|with)\b|[,.!?]|$)/);
  if (vs && /(present|past|future|perfect|continuous|simple|comparative|superlative|going to|will|can|must|some|any|much|many)/.test(vs[0]) && !kept.some((g) => norm(g).includes(norm(vs[1])))) {
    const left = vs[1].replace(/^.*\b(?:on|about|of|with)\s+/, "").replace(/^(?:a|an|the)\s+/, "").trim();
    const pair = `${left} vs ${vs[2].trim()}`;
    if (!kept.some((g) => norm(g) === norm(pair))) kept.push(pair);
  }
  return [...new Set(kept.map(grammarLabel))];
}

/** Book and units named in a request: "PP2 unit 4", "Primary Path 3 units 2-3", "ενότητα 5", "book 1". */
export function findBookUnits(text) {
  const t = norm(text).normalize("NFD").replace(/\p{M}/gu, "");
  let bookId = "";
  const b = t.match(/\b(?:pp|cpp|primary paths?|book)\s*([123])\b/);
  if (b) bookId = `CPP${b[1]}`;
  const units = new Set();
  // Lists select individual units. Only explicit ranges include intervening units.
  for (const match of t.matchAll(/(?:^|[^\p{L}])(?:units?|ενοτητ(?:α|ες)|κεφαλαι[οα])\s*([1-9]\b(?:\s*(?:[-–—,&]|to|and|και|εως|μεχρι)\s*[1-9]\b(?!\s*(?:versions?|questions?|sentences?|words?|minutes?|εκδοχ|λεξ|λεπτ|προτασ|ερωτησ)))*)/gu)) {
    for (const part of match[1].split(/,|&|and|και/)) {
      const [a, b = a] = part.trim().split(/\s*(?:[-–—]|to|εως|μεχρι)\s*/).map(Number);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) units.add(i);
    }
  }
  return { bookId, units: [...units] };
}

/* Two things were called "dictation" here: the worksheet's Dictation sheet (a vocabulary exercise set that comes
   with the Lingo Launcher) and the read-aloud dictation (the teacher reads, the class writes). The read-aloud one is
   retired: the class now hears the words and types them in a Practice round ("listening & spelling"). */
const READ_ALOUD = /read[- ]?aloud|read (?:it )?(?:out|to them)|dictogloss|(?:running|gapped|picture|classic) dictation|υπαγόρευ/;
const SHEET_WORDS = /worksheet|φύλλο εργασίας|practice sheet|exercises? sheet|printable|ασκήσεις|lingo launcher|dictation sheet|vocabulary dictation|word dictation/;
const PRACTICE = /\bpractice\b|\bpractise\b|\bgames?\b|\bplay\b|spelling (?:round|game|practice)|on the board|interactive|exercises? (?:to play|on the computer|in the app)|εξάσκηση|παιχν[ιί]δι/;

function findKind(t) {
  if (READ_ALOUD.test(t)) return "practice";
  if (SHEET_WORDS.test(t)) return "worksheet";
  if (PRACTICE.test(t) && !/practi[cs]e (?:test|quiz|exam)/.test(t)) return "practice";
  if (/\bexercises?\b/.test(t)) return "worksheet";
  if (/dictation|ορθογραφ/.test(t)) {
    // Sentences or a grammar focus meant the read-aloud dictation: a Practice round now; otherwise ask which one.
    if (/\d{1,2}\s*(?:sentences|προτάσεις)|grammar|tense|past|present|future/.test(t)) return "practice";
    return "";
  }
  if (/\bquiz\b|quick test|short test|μικρό τεστ/.test(t)) return "quiz";
  if (/\btest\b|exam|τεστ|διαγώνισμα|assessment|revision test|check/.test(t)) return "test";
  return "";
}

/**
 * Local reading of a request. context: { level, bookId, unit } (the unit open in the app).
 * Returns a partial plan; fields it can't tell are left undefined.
 */
/**
 * Words the teacher lists to include: "… plus the words crater, lava and ash", "also test: island, coast",
 * «… και τις λέξεις κρατήρας, lava». Returns the words and the request without them (so they aren't read as a topic).
 */
export function findOwnWords(text) {
  const src = String(text || "");
  const m = src.match(/\b(?:plus|also|add|adding|including|include|with|and)\s+(?:also\s+)?(?:test\s+)?(?:the\s+|these\s+|my\s+|some\s+)?(?:extra\s+|own\s+|other\s+)?words?\b\s*:?\s*([^.?!;]+)/i)
    || src.match(/\b(?:extra|own|other)\s+words?\s*:?\s*([^.?!;]+)/i)
    || src.match(/\bwords?\s*:\s*([^.?!;]+)/i)
    || src.match(/\b(?:also|plus)\s+(?:test|include|add|use)\s*:\s*([^.?!;]+)/i)
    || src.match(/(?:και\s+)?(?:τις\s+)?(?:λέξεις|λεξεις)\s*:?\s*([^.?!;]+)/i);
  if (!m) return { words: [], rest: src };
  // The list ends where the next part of the request begins ("…, without pictures").
  const cut = cutList(m[1]);
  const list = cut.replace(/\s+(?:too|as well|also)\s*$/i, "");
  // "the words of unit 4" is about the unit's words, not a list.
  if (/^\s*(?:of|from|in|for)\b/i.test(list)) return { words: [], rest: src };
  const words = parseOwnWords(list.replace(/\s+(?:and|και|&)\s+/gi, ", "))
    .filter((w) => !/\d|\bunit\b|\bclass\b|\bsenior\b/i.test(w.english) && w.english.split(" ").length <= 4);
  const consumed = m[0].slice(0, m[0].length - m[1].length) + cut;
  return words.length ? { words, rest: src.replace(consumed, " ").replace(/\s+/g, " ").trim() } : { words: [], rest: src };
}

/** Asking to bring back words the class met before (class memory). */
export const REVIEW = /\b(?:revis(?:e|ion|ing)|review(?:ing)?|recycl\w*|spiral)\b.*\b(?:words?|vocabulary|studied|learn[te]d?|before|earlier|previous|last|units?|lessons?|test|quiz)\b|\b(?:words?|vocabulary)\b.*\b(?:studied|learn[te]d?|met|did|covered)\s+(?:before|earlier|already|last)|\b(?:earlier|previous|older|past|old)\s+(?:units?\s+)?(?:words?|vocabulary)\b|\bwhat\s+(?:they|we|the class|the kids|the students)\s+(?:ha(?:ve|s)\s+)?(?:studied|learn[te]d?|did|covered)|επανάληψ|λέξεις που (?:έχουν )?(?:μάθει|κάνει)/;

export function parseRequest(text, context = {}) {
  // Which of the unit's words ("all the words", "15 words", "only lava and ash", "except crater") — read first, so
  // a word list isn't taken for a topic; then the teacher's own extra words ("plus the words …").
  const choice = findWordChoice(text);
  text = choice.rest;
  const own = findOwnWords(text);
  text = own.rest;
  const t = norm(text).replace(/[\p{Script=Greek}]+/gu, (word) => {
    const key = word.normalize("NFD").replace(/\p{M}/gu, "");
    return ({
      κουιζ: "quiz", διαγωνισμα: "test", υπαγορευση: "read aloud", ασκησεις: "worksheet", εξασκηση: "practice", παιχνιδι: "game",
      λεπτα: "minutes", προτασεις: "sentences", ερωτησεις: "questions", χωρις: "χωρίς",
      ακροαση: "listening", αναγνωση: "reading", λεξιλογιο: "vocabulary", γραμματικη: "grammar",
      εικονες: "εικόνες", ευκολο: "easy", ευκολη: "easy", δυσκολο: "harder", δυσκολη: "harder",
      επαναληψη: "επανάληψη", ελληνικα: "ελληνικά", εκδοχες: "versions", δυο: "two",
    })[key] || word;
  });
  const plan = {};
  const kind = findKind(t);
  if (kind) plan.kind = kind;
  else if (/dictation|ορθογραφ/.test(t)) plan.dictationChoice = true;
  const level = parseLevel(text);
  if (level) plan.levelId = level;
  const { bookId, units } = findBookUnits(text);
  const grammar = findGrammar(text);
  if (grammar.length) plan.grammar = grammar;
  if (units.length || bookId) {
    const book = bookId || context.bookId || "";
    plan.source = { kind: "unit", bookId: book, units: units.length ? units : context.unit ? [context.unit] : [] };
    // The book the teacher named stays: a B class may still be on Primary Path 1 (never guessed from the class).
    if (bookId) plan.bookNamed = true;
  } else if (/this unit|current unit|same unit|(?:αυτ[ηή]|[ιί]δια) (?:την )?εν[οό]τητα/.test(t) && context.bookId && context.unit) {
    plan.source = { kind: "unit", bookId: context.bookId, units: [context.unit] };
  } else if (grammar.length || /\babout\b|\bon\b|topic|θέμα/.test(t)) {
    const topic = text.replace(/\b(make|create|write|give me|i need|please|a|an|the|test|quiz|worksheet|dictation|for|class|senior|level|[a-e] class)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (grammar.length || topic.split(" ").length >= 2) plan.source = { kind: "topic", topic: grammar.length ? grammar.join(", ") : topic[0].toUpperCase() + topic.slice(1) };
  }
  // Skills: "with listening and reading" picks them; "no listening", "without speaking" leaves them out.
  const SKILL_NAMES = Object.keys(SKILLS).filter((s) => s !== "dictation");
  // Greek names of the skills read the same way («χωρίς ακρόαση», «με λεξιλόγιο και γραμματική»).
  const ts = t.replace(/ακρόαση|ακουστικ\S*/g, "listening").replace(/ανάγνωση|κατανόηση κειμένου/g, "reading").replace(/λεξιλόγιο/g, "vocabulary")
    .replace(/γραμματική/g, "grammar").replace(/παραγωγή γραπτού λόγου|γραφή|έκθεση/g, "writing").replace(/προφορικ\S*|ομιλία/g, "speaking")
    .replace(/χωρίς/g, "without").replace(/\s+(?:ή|και)\s+/g, (m) => (m.includes("ή") ? " or " : " and "));
  const dropped = SKILL_NAMES.filter((s) => new RegExp(`\\b(?:no|without|not|except|skip|leave out|minus)\\s+(?:the\\s+|a\\s+)?(?:\\w+\\s+(?:or|and)\\s+)?${s}\\b`).test(ts));
  const skills = SKILL_NAMES.filter((s) => !dropped.includes(s) && new RegExp(`\\b${s}\\b`).test(ts));
  if (/four skills|4 skills|all skills|όλες τις δεξιότητες/.test(t)) plan.length = "full";
  else if (skills.length) plan.skills = skills;
  if (dropped.length) plan.dropSkills = dropped;
  if (/\bshort\b|quick|20 min/.test(t)) plan.length = "quiz";
  if (/\bfull\b|long|60 min|1 hour/.test(t)) plan.length = "full";
  const mins = t.match(/\b(\d{2,3})\s*(?:minutes?|mins?|λεπτά)\b/);
  if (mins) { const m = Number(mins[1]); plan.length = m <= 25 ? "quiz" : m <= 45 ? "standard" : "full"; }
  // "5 questions each", "8 items per part"
  const per = t.match(/\b(\d{1,2})\s*(?:questions|items|ερωτήσεις)\s*(?:each|per part|in each part|a part|for each part|σε κάθε)/);
  if (per) plan.items = Math.max(3, Math.min(12, Number(per[1])));
  if (/\b(?:no|without)\s+pictures?\b|χωρίς εικόνες/.test(t)) plan.pictures = false;
  else if (/\bwith pictures?\b|με εικόνες/.test(t)) plan.pictures = true;
  // "called \"Volcano quiz\"", "title: Revision 2"
  const title = text.match(/\b(?:called|titled|named|title\s*:)\s*["“'‘]([^"”'’]{2,60})["”'’]/i) || text.match(/\btitle\s*:\s*([^.,;!?]{2,60})/i);
  if (title) plan.title = title[1].trim();
  // Sentences from the coursebook (free), or new ones written by the AI (Lingo, for Practice).
  if (/book(?:'s)? sentences|coursebook sentences|sentences from the (?:course)?book|from the book|προτάσεις (?:του|από το) βιβλί/.test(t)) plan.writer = "book";
  else if (/\bnew sentences\b|\bai sentences\b|write (?:new|fresh) sentences/.test(t)) plan.writer = "ai";
  // Sentences (from the book or new) meant the read-aloud dictation: a Practice round now.
  if (plan.writer && plan.dictationChoice && !plan.kind) { plan.kind = "practice"; delete plan.dictationChoice; }
  if (/two versions|2 versions|version b|a and b versions|a\/b|δύο εκδοχές/.test(t)) plan.versions = 2;
  if (/easier|easy|weak|πιο εύκολ/.test(t)) plan.difficulty = "easier";
  if (/harder|challeng|strong|πιο δύσκολ/.test(t)) plan.difficulty = "harder";
  if (/in greek|greek instructions|ελληνικ/.test(t)) plan.greek = true;
  if (/no greek|without greek|english only|χωρίς ελληνικ|μ[οό]νο αγγλικ/.test(t)) plan.greek = false;
  const n = t.match(/\b(\d{1,2})\s*(sentences|items|questions|προτάσεις|ερωτήσεις)\b/);
  if (n) plan.count = Number(n[1]);
  // Which Practice mix: listening & spelling for what used to be a dictation, sentences for a grammar point, …
  if (plan.kind === "practice") {
    const preset = /sentence|grammar|tense|προτάσ/.test(t) || plan.grammar?.length ? "sentences"
      : /spell|dictat|read[- ]?aloud|dictogloss|υπαγόρευ|ορθογραφ|listen/.test(t) ? "spelling"
      : /meaning|definition|σημασ/.test(t) ? "meaning"
      : /arcade|fun|race|speed|memory|rain/.test(t) ? "arcade"
      : /warm[- ]?up|easy start|quick/.test(t) ? "warmup"
      : /every kind|all (?:the )?kinds|everything|variety|mix of everything/.test(t) ? "all" : "";
    if (preset) plan.preset = preset;
    if (/\bteams?\b|ομάδ/.test(t)) plan.mode = "teams";
    else if (/whole class|together|on the board|όλη η τάξη/.test(t)) plan.mode = "class";
    else if (/in turns|take turns|each child|one by one/.test(t)) plan.mode = "players";
    else if (/on (?:their|his|her|my) own|alone|solo|one child|μόνος|μόνη/.test(t)) plan.mode = "solo";
  }
  if (own.words.length) plan.words = own.words;
  if (choice.choice) plan.vocab = choice.choice;
  // "… and revise what they studied before", "recycle earlier words", «με επανάληψη»: words from class memory.
  if (REVIEW.test(t)) plan.review = true;
  return plan;
}

/** Words a worksheet unit aims for, per class (state.js SMART_PICK). */
const CLASS_WORDS = { A_SENIOR: 12, B_SENIOR: 15, C_SENIOR: 18, D_SENIOR: 20, E_SENIOR: 22 };

/** Fill a partial plan with sensible defaults (the app's open unit and class). */
export function completePlan(partial = {}, context = {}) {
  // No default kind: when the teacher hasn't said what to make, the assistant asks.
  const plan = { difficulty: "level", versions: 1, grammar: [], ...partial };
  if (plan.source?.kind === "unit") {
    plan.source.bookId ||= context.bookId || (plan.levelId ? Object.keys(BOOK_LEVEL).find((b) => BOOK_LEVEL[b] === plan.levelId) : "") || "";
    if (!plan.source.units?.length && context.unit && plan.source.bookId === context.bookId) plan.source.units = [context.unit];
  }
  // The class: the one the teacher named, else the class open in the app (it may use any book), else the book's usual class.
  if (!plan.levelId) plan.levelId = context.level || (plan.source?.kind === "unit" && BOOK_LEVEL[plan.source.bookId]) || "";
  // A grammar / topic test (no coursebook unit) leans on grammar, with reading and writing around it.
  if ((plan.kind === "test" || plan.kind === "quiz") && plan.source?.kind === "topic" && !plan.skills?.length) {
    plan.skills = plan.kind === "quiz" ? ["grammar", "grammar", "vocabulary"] : ["grammar", "grammar", "vocabulary", "reading", "writing"];
  }
  if (plan.kind === "quiz") plan.length ||= "quiz";
  if (plan.kind === "test") plan.length ||= plan.skills?.length ? "custom" : "standard";
  if (plan.greek === undefined && plan.levelId) plan.greek = greekDefault(plan.levelId);
  // Skills left out ("no listening") come off the usual set for the length.
  if (plan.dropSkills?.length && (plan.kind === "test" || plan.kind === "quiz")) {
    const base = plan.skills?.length ? plan.skills : [...new Set((LENGTHS[plan.length] || LENGTHS.standard).skills)];
    const kept = base.filter((s) => !plan.dropSkills.includes(s));
    if (kept.length) { plan.skills = kept; if (plan.length !== "quiz") plan.length = "custom"; }
  }
  // Which of the unit's words: the key words for tests and dictations; for worksheets, as many as suit the class.
  if (plan.source?.kind === "unit") {
    plan.vocab = normalizeChoice(plan.vocab || {}, { fallback: plan.kind === "worksheet" ? "smart" : "key", classCount: CLASS_WORDS[plan.levelId] || 15 });
  }
  return plan;
}

/** At most two questions for what the plan still lacks, each with tap-to-answer chips. */
export function clarifyingQuestions(plan, context = {}) {
  const qs = [];
  if (!plan.kind && plan.dictationChoice) {
    qs.push({ id: "kind", text: "Which dictation do you mean?", options: [
      { label: "📄 The Dictation sheet (vocabulary exercises, with the Lingo Launcher)", value: "worksheet" },
      { label: "🎯 A Practice round: they hear the words and spell them", value: "practice" },
    ] });
  } else if (!plan.kind) qs.push({ id: "kind", text: "What would you like me to make?", options: Object.entries(KINDS).map(([k, v]) => ({ label: `${v.icon} ${v.label}`, value: k })) });
  const src = plan.source;
  if (!src || (src.kind === "unit" && (!src.bookId || !src.units?.length))) {
    const opts = [];
    if (context.bookId && context.unit) opts.push({ label: `📘 The unit you used last time (Primary Path ${context.bookId.slice(-1)}, Unit ${context.unit})`, value: { kind: "unit", bookId: context.bookId, units: [context.unit] } });
    if (src?.kind === "unit" && src.bookId && !src.units?.length) for (let u = 1; u <= 9; u++) opts.push({ label: `Unit ${u}`, value: { kind: "unit", bookId: src.bookId, units: [u] } });
    else Object.keys(CPP_BOOKS).forEach((b) => opts.push({ label: `📗 Primary Path ${b.slice(-1)}…`, value: { kind: "unit", bookId: b, units: [] } }));
    if (plan.kind !== "practice") opts.push({ label: "💡 A grammar point or topic", value: { kind: "topic", topic: "" } });
    qs.push({ id: "source", text: src?.bookId && !src.units?.length ? `Which unit of Primary Path ${src.bookId.slice(-1)}?` : "Which book and unit (or which topic)?", options: opts.slice(0, 11) });
  }
  if (!plan.levelId && qs.length < 2) qs.push({ id: "levelId", text: "Which class is it for?", options: LEVEL_IDS.map((id) => ({ label: `${id[0]} Senior`, value: id })) });
  if (src?.kind === "topic" && !src.topic && qs.length < 2) qs.push({ id: "topic", text: "Which grammar point or topic? (type it, or tap one)", options: (GRAMMAR_MENU[plan.levelId] || GRAMMAR_MENU.B_SENIOR).slice(0, 6).map((g) => ({ label: g, value: g })) });
  return qs.slice(0, 2);
}

/** Apply a tapped answer to the plan. */
export function answerQuestion(plan, id, value) {
  const p = { ...plan };
  if (id === "source") p.source = typeof value === "object" ? { ...value } : value;
  else if (id === "topic") { const g = grammarLabel(value); p.source = { kind: "topic", topic: g }; p.grammar = [...new Set([...(p.grammar || []), g])]; }
  else p[id] = value;
  return p;
}

/** One-paragraph summary the assistant says back. */
export function planSummary(plan) {
  const kind = plan.kind === "test" && plan.source?.kind === "topic" ? "Test" : KINDS[plan.kind]?.label || "Something";
  const who = plan.levelId ? `${plan.levelId[0]} Senior` : "your class";
  const src = plan.source?.kind === "unit" && plan.source.bookId
    ? `Primary Path ${plan.source.bookId.slice(-1)}${plan.source.units?.length ? `, ${plan.source.units.length > 1 ? "Units" : "Unit"} ${plan.source.units.join(" & ")}` : ""}`
    : plan.source?.kind === "topic" ? `“${plan.source.topic || "a topic"}”` : "";
  const bits = [];
  const skillList = (skills) => [...new Set(skills)].map((s) => { const n = skills.filter((x) => x === s).length; return `${n > 1 ? `${n}× ` : ""}${SKILLS[s].label.toLowerCase()}`; }).join(", ");
  if (plan.kind === "test" || plan.kind === "quiz") bits.push(plan.skills?.length ? skillList(plan.skills) : plan.length === "full" ? "all four skills" : plan.length === "quiz" ? "vocabulary, grammar and reading" : "listening, reading, vocabulary, grammar and writing");
  if (plan.kind === "practice") {
    const mix = PRESETS.find((x) => x.id === (plan.preset || "smart"));
    bits.push(`${(mix?.label || "Lingo’s mix").toLowerCase()}${plan.count ? `, ${plan.count} questions` : ""}`);
    const how = { solo: "one child at a time", players: "children in turns", teams: "in teams", class: "the whole class together" }[plan.mode];
    if (how) bits.push(how);
  }
  if (plan.grammar?.length) bits.push(`grammar: ${plan.grammar.join(", ")}`);
  if (plan.difficulty && plan.difficulty !== "level") bits.push(plan.difficulty === "easier" ? "a little easier" : "a little harder");
  if (plan.source?.kind === "unit" && plan.vocab) bits.push(describeChoice(plan.vocab));
  if (plan.items) bits.push(`${plan.items} questions a part`);
  if (plan.dropSkills?.length && !(plan.kind === "test" || plan.kind === "quiz")) bits.push(`no ${plan.dropSkills.join(" or ")}`);
  if (plan.pictures === false) bits.push("no pictures");
  if (plan.writer === "book") bits.push("sentences from the coursebook");
  if (plan.writer === "ai" && plan.kind === "practice") bits.push("Lingo writes fresh sentences (you see the cost first)");
  if (plan.title) bits.push(`titled “${plan.title}”`);
  if (plan.versions > 1) bits.push("versions A and B");
  if (plan.words?.length) bits.push(`also your words: ${plan.words.map((w) => w.english).join(", ")}`);
  if (plan.review) bits.push("plus words the class met before and is due to review");
  return `${kind} for ${who}${src ? ` on ${src}` : ""}${bits.length ? ` — ${bits.join("; ")}` : ""}.`;
}

/** Small AI prompt that reads a fuzzy request into the same plan shape (used only when local parsing isn't enough). */
export function assistantPrompt(text, context = {}, plan = {}) {
  const system = `You help a Greek teacher of English (φροντιστήριο, classes A–E Senior, ages 8–14) plan a test, quiz, practice game or worksheet.
"worksheet" = the app's printable vocabulary sheets: a Lingo Launcher study sheet plus a Dictation sheet of vocabulary exercises (when the teacher says "dictation sheet" or means testing the unit's words on paper, it is "worksheet"). "practice" = interactive games and exercises the children play in the app (on their own, in turns, in teams or as a whole class at the board); a read-aloud dictation is now a "practice" with preset "spelling".
Read the teacher's request (English or Greek) and return ONLY JSON:
{ "kind": "test|quiz|practice|worksheet", "levelId": "A_SENIOR|B_SENIOR|C_SENIOR|D_SENIOR|E_SENIOR|", "source": { "kind": "unit|topic", "bookId": "CPP1|CPP2|CPP3|", "units": [n], "topic": "" }, "skills": ["listening|reading|vocabulary|grammar|writing|speaking"], "grammar": ["..."], "length": "quiz|standard|full|", "difficulty": "easier|level|harder", "versions": 1, "preset": "smart|warmup|spelling|meaning|sentences|arcade|all|", "mode": "solo|players|teams|class|", "count": 0, "items": 0, "pictures": true, "title": "", "writer": "ai|book|",
  "vocab": { "mode": "key|all|some|mix|pick|", "count": 0, "sections": ["BQ","A","B","WB"], "only": ["unit words to use, when the teacher names exactly which"], "except": ["unit words to leave out"] },
  "addWords": ["extra words the teacher wants added that may not be in the unit"],
  "review": false,
  "note": "anything else the teacher asked for, short", "reply": "one friendly sentence to the teacher (in the teacher's language)" }
"vocab" is about which of the unit's words to use: key = the lessons' key words; all = every word of the chosen parts (BQ = Big Question, A/B = lessons, WB = Workbook); some = a number of words; mix = key words plus others; pick = only the words in "only". "count" = questions in a practice round; "items" = questions in each test part. "review" = true when the teacher wants to revise or recycle words the class studied before (the app adds them from its class memory).
Books: CPP1 = Cambridge Primary Path 1, CPP2 = Primary Path 2, CPP3 = Primary Path 3 (usually A, B and C Senior — but any class may use any book: a B class may still be on Primary Path 1). NEVER work out the book from the class or the class from the book: bookId only when the teacher names the book, levelId only when the teacher names the class. Leave a field empty when the teacher didn't say it.`;
  const user = `Last used in the assistant: ${context.bookId ? `${context.bookId} Unit ${context.unit}` : "no unit"}, class ${context.level || "not chosen"}.
Plan so far: ${JSON.stringify(plan)}
Teacher: ${text}`;
  return { system, user };
}

/** Merge the AI's reading into a plan, ignoring invalid values. */
export function mergeAiPlan(plan, ai = {}) {
  if (!ai || typeof ai !== "object") return { ...plan };
  const p = { ...plan };
  if (KINDS[ai.kind]) p.kind = ai.kind;
  if (LEVEL_IDS.includes(ai.levelId)) p.levelId = ai.levelId;
  if (ai.source?.kind === "unit" && (CPP_BOOKS[ai.source.bookId] || p.source?.kind === "unit")) {
    // A book the teacher named (read locally) is never replaced by the AI's guess; units the teacher named stay too.
    const units = [...new Set((Array.isArray(ai.source.units) ? ai.source.units : []).map(Number).filter((u) => Number.isInteger(u) && u >= 1 && u <= 9))];
    const bookId = p.bookNamed && p.source?.bookId ? p.source.bookId : CPP_BOOKS[ai.source.bookId] ? ai.source.bookId : p.source?.bookId || "";
    p.source = { kind: "unit", bookId, units: p.source?.kind === "unit" && p.source.units?.length && p.bookNamed ? p.source.units : units.length ? units : p.source?.units || [] };
  }
  else if (ai.source?.kind === "topic" && ai.source.topic) p.source = { kind: "topic", topic: grammarLabel(ai.source.topic) };
  const skills = (Array.isArray(ai.skills) ? ai.skills : []).filter((s) => Object.hasOwn(SKILLS, s) && s !== "dictation" && !plan.dropSkills?.includes(s));
  if (skills.length) p.skills = skills;
  if (Array.isArray(ai.grammar) && ai.grammar.length) p.grammar = [...new Set(ai.grammar.map(grammarLabel).filter(Boolean))].slice(0, 4);
  if (["quiz", "standard", "full"].includes(ai.length)) p.length = ai.length;
  if (["easier", "level", "harder"].includes(ai.difficulty)) p.difficulty = ai.difficulty;
  if (Number(ai.versions) === 2) p.versions = 2;
  if (PRESETS.some((x) => x.id === ai.preset)) p.preset = ai.preset;
  if (["solo", "players", "teams", "class"].includes(ai.mode)) p.mode = ai.mode;
  if (Number(ai.count) > 0) p.count = Math.min(40, Number(ai.count));
  if (Number(ai.items) > 0) p.items = Math.max(3, Math.min(12, Number(ai.items)));
  if (typeof ai.pictures === "boolean" && ai.pictures === false) p.pictures = false;
  if (ai.title) p.title = String(ai.title).slice(0, 60);
  if (["ai", "book"].includes(ai.writer)) p.writer = ai.writer;
  if (ai.vocab && typeof ai.vocab === "object" && (WORD_MODES[ai.vocab.mode] || ai.vocab.sections?.length || ai.vocab.except?.length)) {
    const v = { ...(p.vocab || {}) };
    if (WORD_MODES[ai.vocab.mode]) v.mode = ai.vocab.mode;
    if (Number(ai.vocab.count) > 0) v.count = Number(ai.vocab.count);
    const secs = (Array.isArray(ai.vocab.sections) ? ai.vocab.sections : []).filter((x) => SECTION_KEYS.includes(x));
    if (secs.length) v.sections = secs;
    if (Array.isArray(ai.vocab.only) && ai.vocab.only.length) v.only = ai.vocab.only.map(String).slice(0, 60);
    if (Array.isArray(ai.vocab.except) && ai.vocab.except.length) v.except = ai.vocab.except.map(String).slice(0, 60);
    p.vocab = v;
  }
  if (Array.isArray(ai.addWords) && ai.addWords.length) p.words = parseOwnWords([...(p.words || []).map((w) => w.english), ...ai.addWords.map(String)].join(", ")).slice(0, 40);
  if (ai.review === true) p.review = true;
  if (ai.note) p.note = String(ai.note).slice(0, 200);
  // AI fills gaps. Explicit teacher choices take precedence over generated defaults.
  for (const key of ["kind", "levelId", "skills", "grammar", "length", "difficulty", "versions", "preset", "mode", "count", "items", "pictures", "title", "writer", "vocab"]) {
    if (plan[key] !== undefined) p[key] = plan[key];
  }
  if (plan.source?.kind === "unit") {
    if (p.source?.kind !== "unit") p.source = plan.source;
    else p.source = { ...p.source, bookId: plan.source.bookId || p.source.bookId, units: plan.source.units?.length ? plan.source.units : p.source.units };
  }
  return p;
}

/** A reusable format deliberately omits the old unit's words, grammar, names, notes and title. */
export function reusableFormat(plan, next = false) {
  const src = plan?.source;
  if (!LEVEL_IDS.includes(plan?.levelId) || !Object.hasOwn(KINDS, plan.kind) ||
      src?.kind !== "unit" || !Object.hasOwn(CPP_BOOKS, src.bookId) || !Array.isArray(src.units)) return null;
  let units = src.units.filter(u => Number.isInteger(u) && u >= 1 && u <= 9);
  if (!units.length || (next && Math.max(...units) >= 9)) return null;
  if (next) units = [Math.max(...units) + 1];
  const result = { levelId: plan.levelId, kind: plan.kind, source: { kind: "unit", bookId: src.bookId, units } };
  const enums = { difficulty: Object.keys(DIFFICULTY), length: ["standard", "full", "quiz", "custom"], preset: PRESETS.map((x) => x.id), mode: ["solo", "players", "teams", "class"], writer: ["ai", "book"] };
  for (const [k, list] of Object.entries(enums)) if (list.includes(plan[k])) result[k] = plan[k];
  for (const [k, max] of [["versions", 2], ["items", 12], ["count", 40]]) {
    if (Number.isInteger(plan[k]) && plan[k] > 0 && plan[k] <= max) result[k] = plan[k];
  }
  for (const k of ["pictures", "greek"]) if (typeof plan[k] === "boolean") result[k] = plan[k];
  if (Array.isArray(plan.skills)) result.skills = plan.skills.filter(s => Object.hasOwn(SKILLS, s) && s !== "dictation").slice(0, 12);
  return result;
}

/** Does the local reading need the AI? (No kind, or a long request the rules only partly understood.) */
export function needsAi(text, partial) {
  const words = norm(text).split(" ").length;
  // A bare "dictation" is settled by asking "Which dictation do you mean?", not by the AI guessing.
  if (partial.dictationChoice && !partial.kind) return words > 14;
  if (!partial.kind && words > 3) return true;
  const understood = ["kind", "levelId", "source", "grammar", "skills", "length", "preset", "mode", "count", "versions", "difficulty", "vocab", "words", "items", "dropSkills", "pictures", "title", "writer"].filter((k) => partial[k] !== undefined).length;
  return words > 14 && understood < 3;
}
