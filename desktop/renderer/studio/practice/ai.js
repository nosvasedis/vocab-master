/* Practice — what Lingo is asked to write for a set, and how its reply is checked (pure; tested in Node).
 * Lingo writes fresh content for up to AI_MAX_WORDS words (a round never asks more questions than that), in parts of
 * AI_CHUNK words sent at the same time, so a long list is as quick as a short one and no reply is cut off: a sentence that uses the word (the app makes the gap
 * itself, so the answer is always right), a true-or-false statement, a riddle, a sentence to put in order, a sentence
 * with one wrong word, and groups for "Odd one out" and "Sort them". Anything that fails a check is dropped and the
 * question falls back to the coursebook's own data — nothing is asked again. */
import { TYPES, AI_FIELDS, AI_SET_FIELDS, key, findWord, orderSentence } from "./catalog.js";
import { levelRules } from "./build.js";

/** Which fields Lingo writes for these types (null when none of them needs Lingo). */
export function aiNeeds(types) {
  const fields = [...new Set(types.map((t) => AI_FIELDS[t]).filter(Boolean))];
  const sets = [...new Set(types.map((t) => AI_SET_FIELDS[t]).filter(Boolean))];
  return fields.length || sets.length ? { fields, sets } : null;
}
/** Types that are better (or only playable) with Lingo's content. */
export const aiTypes = (types) => types.filter((t) => TYPES[t]?.ai);

const FIELD_RULES = {
  gap: '"gap": one natural sentence that uses the word exactly once (an ending like -s/-ed/-ing is fine). It must make sense only with this word, not with the other words of the list.',
  truth: '"truth": { "statement": a short statement about the word’s meaning or use, "true": true or false, "fix": for a false one, the true version }. Mix true and false (about half each). Never a trick about spelling.',
  riddle: '"riddle": a 1–2 sentence riddle a child can solve ("I have a long neck and I eat leaves."). It must NOT contain the word or a form of it.',
  order: '"order": one short sentence (3 to MAX words) that uses the word, with a single clear word order (avoid interchangeable "A and B" lists) and normal punctuation only at the end.',
  mistake: '"mistake": { "sentence": a short sentence that uses ONE word wrongly (a wrong form, a wrong word often confused with it, or a typical Greek-speaker slip), "wrong": that word exactly as written in the sentence, "right": the correct word, "why": a very short reason for a child }.',
};
const SET_RULES = {
  odd: '"odd": 4 to 6 groups of { "words": four words from the list, "odd": the one that does not belong, "why": a short reason a child understands }. Group by meaning (animals, feelings, things in a kitchen…), not by spelling.',
  sort: '"sort": 2 or 3 ways of sorting, each { "a": a basket name, "b": another basket name, "aWords": 3–4 words of the list for a, "bWords": 3–4 words of the list for b }. Baskets by meaning or use (Things we wear / Things we eat), never "nouns/verbs".',
};

/**
 * The request: { system, user }.
 * o: { levelId, levelBlock (the class's profile), teaching (teachingBrief), memory (classMemoryBrief), theme }.
 */
export function practicePrompt(words, types, o = {}) {
  const all = aiNeeds(types);
  if (!all) return null;
  // A part of a long list writes only the per-word content (perWord) or only the groups (sets).
  const need = { fields: o.sets === "only" ? [] : all.fields, sets: o.sets === false ? [] : all.sets };
  if (!need.fields.length && !need.sets.length) return null;
  const rules = levelRules(o.levelId);
  const list = words.map((w) => `- ${w.english}${w.type ? ` (${w.type})` : ""}${w.greek ? ` = ${w.greek}` : ""}`).join("\n");
  const system = [
    "You write short practice content for Greek children (ages 8–14) learning English in a φροντιστήριο. Reply with JSON only.",
    o.levelBlock || "",
    o.teaching || "",
    o.memory || "",
    "Use only simple, natural, child-friendly English the class can read. Every sentence must be correct, kind and school-appropriate.",
    "Use each word in the sense its Greek meaning gives. Never invent facts that are false in a 'true' statement.",
  ].filter(Boolean).join("\n\n");
  const fieldLines = need.fields.map((f) => FIELD_RULES[f].replace("MAX", String(rules.maxOrder)));
  const shape = `{ ${need.fields.length ? `"words": [ { "english": "the word as listed"${need.fields.map((f) => `, "${f}": …`).join("")} } ]` : ""}${need.fields.length && need.sets.length ? ", " : ""}${need.sets.map((s) => `"${s}": [ … ]`).join(", ")} }`;
  const user = [
    `Words (${words.length}):\n${list}`,
    need.fields.length ? `For EVERY word write:\n${fieldLines.map((l) => `• ${l}`).join("\n")}` : "",
    need.sets.length ? `For the whole list write:\n${need.sets.map((s) => `• ${SET_RULES[s]}`).join("\n")}` : "",
    `Return exactly this shape: ${shape}`,
  ].filter(Boolean).join("\n\n");
  return { system, user };
}

const str = (v, max = 220) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const words1 = (s) => str(s).toLowerCase().replace(/[^a-z' -]/g, " ").split(/\s+/).filter(Boolean);

/**
 * Lingo's reply → { byWord: { key: { gap, truth, riddle, order, mistake } }, sets: { odd: [], sort: [] }, kept, dropped }.
 * Only what passes its check is kept.
 */
export function mergeAi(json, words, { levelId } = {}) {
  const rules = levelRules(levelId);
  const known = new Map(words.map((w) => [key(w), w]));
  const byWord = {};
  let kept = 0, dropped = 0;
  const ok = (cond) => { if (cond) kept++; else dropped++; return cond; };
  for (const raw of Array.isArray(json?.words) ? json.words : []) {
    const w = known.get(key(raw?.english));
    if (!w) continue;
    const out = {};
    const gap = str(raw.gap);
    if (gap && ok(!!findWord(gap, w.english) && gap.split(/\s+/).length >= 4)) out.gap = gap;
    const t = raw.truth;
    if (t && typeof t === "object" && ok(str(t.statement).length >= 8 && typeof t.true === "boolean")) out.truth = { statement: str(t.statement), true: t.true, fix: str(t.fix) };
    const riddle = str(raw.riddle);
    if (riddle && ok(riddle.length >= 12 && !findWord(riddle, w.english) && !words1(riddle).some((x) => x.startsWith(key(w).slice(0, Math.max(4, key(w).length - 2)))))) out.riddle = riddle;
    const order = str(raw.order);
    if (order && ok(!!orderSentence(order, rules.maxOrder) && !!findWord(order, w.english))) out.order = order;
    const m = raw.mistake;
    if (m && typeof m === "object") {
      const sentence = str(m.sentence), wrong = str(m.wrong, 40), right = str(m.right, 40);
      const tokens = sentence.split(/\s+/).map((x) => x.toLowerCase().replace(/[^a-z'-]/g, ""));
      if (ok(!!sentence && !!wrong && !!right && wrong.toLowerCase() !== right.toLowerCase() && !/\s/.test(wrong) && tokens.filter((x) => x === wrong.toLowerCase().replace(/[^a-z'-]/g, "")).length === 1)) out.mistake = { sentence, wrong, right, why: str(m.why, 120) };
    }
    if (Object.keys(out).length) byWord[key(w)] = out;
  }
  const inList = (x) => known.has(key(x));
  const sets = { odd: [], sort: [] };
  for (const g of Array.isArray(json?.odd) ? json.odd : []) {
    const ws = (Array.isArray(g?.words) ? g.words : []).map((x) => str(x, 40)).filter(Boolean);
    const uniq = new Set(ws.map(key));
    if (ok(ws.length === 4 && uniq.size === 4 && ws.every(inList) && uniq.has(key(g.odd)))) sets.odd.push({ words: ws.map((x) => known.get(key(x)).english), odd: known.get(key(g.odd)).english, why: str(g.why, 140) });
  }
  for (const g of Array.isArray(json?.sort) ? json.sort : []) {
    const a = (Array.isArray(g?.aWords) ? g.aWords : []).filter(inList).map((x) => known.get(key(x)).english);
    const b = (Array.isArray(g?.bWords) ? g.bWords : []).filter(inList).map((x) => known.get(key(x)).english).filter((x) => !a.includes(x));
    if (ok(str(g?.a, 30) && str(g?.b, 30) && str(g.a, 30).toLowerCase() !== str(g.b, 30).toLowerCase() && a.length >= 2 && b.length >= 2)) sets.sort.push({ a: str(g.a, 30), b: str(g.b, 30), aWords: a, bWords: b });
  }
  return { byWord, sets, kept, dropped };
}

/* ── Splitting the work ──
 * A round asks at most 40 questions, so Lingo writes for at most AI_MAX_WORDS words: the focus words first, then an
 * even spread of the rest (every unit of a long list gets some). Those words are sent in parts of AI_CHUNK, all at once
 * (AI_PARALLEL at a time), and the groups for Odd one out / Sort them go in a small request of their own. */
export const AI_MAX_WORDS = 40;
export const AI_CHUNK = 10;
export const AI_PARALLEL = 5;

/** The words Lingo writes for: all of them when there are few, else focus words first and an even spread. */
export function aiWordsFor(words, { focus = [], max = AI_MAX_WORDS } = {}) {
  const list = (words || []).filter((w) => w?.english);
  if (list.length <= max) return list;
  const want = new Set((focus || []).map((w) => key(w)));
  const first = list.filter((w) => want.has(key(w))).slice(0, max);
  const rest = list.filter((w) => !want.has(key(w)));
  const room = max - first.length;
  const step = rest.length / Math.max(1, room);
  const spread = Array.from({ length: room }, (_, i) => rest[Math.floor(i * step)]).filter(Boolean);
  return [...first, ...spread];
}

/** The parts to send: { words (the chosen ones), parts: [{ words, sets }] }. Null when no chosen type needs Lingo. */
export function aiPlan(words, types, o = {}) {
  const need = aiNeeds(types);
  if (!need) return null;
  const chosen = aiWordsFor(words, o);
  const parts = [];
  if (need.fields.length) for (let i = 0; i < chosen.length; i += AI_CHUNK) parts.push({ words: chosen.slice(i, i + AI_CHUNK), sets: false });
  // One request does it all when it is small; otherwise the groups (which need the whole list) go on their own.
  if (need.sets.length) {
    if (parts.length === 1) parts[0].sets = true;
    else parts.push({ words: chosen, sets: "only" });
  }
  return { words: chosen, parts };
}

/** The cost line's numbers: about one request a part; a failed reply is tried once more on another model. */
export function aiCost(words, types, o) {
  const plan = aiPlan(words, types, o);
  const about = plan ? plan.parts.length : 0;
  return { about, most: about * 2, words: plan ? plan.words.length : 0 };
}
/** Several parts' merged replies → one result. */
export function joinAi(results) {
  const out = { byWord: {}, sets: { odd: [], sort: [] }, kept: 0, dropped: 0 };
  for (const r of results) {
    if (!r) continue;
    Object.assign(out.byWord, r.byWord);
    out.sets.odd.push(...(r.sets?.odd || []));
    out.sets.sort.push(...(r.sets?.sort || []));
    out.kept += r.kept; out.dropped += r.dropped;
  }
  return out;
}

/** What the vocabulary prompt means, independent of display order. */
export function aiContext(words, levelId) {
  return JSON.stringify([levelId, words.map((w) => JSON.stringify([key(w), key(w.greek || ""), key(w.type || "")])).sort()]);
}

/** A legacy cache has no context stamp. Anchor it to the saved set, not to today's possibly edited picker. */
export function fromSavedAi(set, words, levelId) {
  if (!set.ai) return null;
  if (set.ai.context) return set.ai;
  const keys = new Set(set.ai.words || []);
  if (!words.length || words.length !== keys.size || !words.every((w) => keys.has(key(w)))) return null;
  return { ...set.ai, context: aiContext(words, levelId) };
}

/** A partially accepted reply stays usable. Every selected exercise needs some actual content of its own kind. */
export function aiCovers(ai, types, words) {
  const need = aiNeeds(types);
  return !!ai && !!need && need.fields.every((f) => words.some((w) => !!ai.byWord?.[key(w)]?.[f]))
    && need.sets.every((s) => !!ai.sets?.[s]?.length);
}

/** Keep other usable kinds only within the same level and word senses. */
export function saveAiReply(previous, reply, words, levelId) {
  const context = aiContext(words, levelId);
  const old = previous?.context === context ? previous : null;
  const byWord = { ...old?.byWord };
  for (const [k, fields] of Object.entries(reply.byWord)) byWord[k] = { ...byWord[k], ...fields };
  const sets = { ...old?.sets };
  for (const [k, rows] of Object.entries(reply.sets)) if (rows.length) sets[k] = rows;
  return { byWord, sets, words: words.map(key), context, at: new Date().toISOString() };
}
