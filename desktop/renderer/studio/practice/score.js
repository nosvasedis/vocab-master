/* Practice — points, stars, experience, levels, trophies and each child's word record (pure; tested in Node).
 * A child is a player of an Arcade class (vm_classes): progress is kept by the player's id, so a name can be
 * changed and the record stays. The whole class has a record too ("class:<id>"). */
import { key, TYPES } from "./catalog.js";

/* ── Points ───────────────────────────────────────────────────── */
/** Streak bonus: ×1 up to 2 in a row, then +10% for each, up to ×2. */
export const streakBonus = (streak) => 1 + Math.min(10, Math.max(0, streak - 2)) * 0.1;
/**
 * Points for one answer. share: how much of the question was right (1, or a part of a multi-word question);
 * left: share of the time still left (null: no timer); hinted: a hint was used; almost: a small typo was accepted.
 */
export function pointsFor({ share = 1, left = null, streak = 0, hinted = false, almost = false } = {}) {
  if (share <= 0) return 0;
  let p = 100 * share;
  if (left != null) p += Math.round(50 * Math.max(0, Math.min(1, left)) * share);
  if (hinted) p *= 0.5;
  if (almost) p *= 0.5;
  return Math.round((p * streakBonus(streak)) / 5) * 5;
}
/** Stars for a round: 3 from 95% right, 2 from 80%, 1 from 50%. */
export const starsFor = (right, answered) => (!answered ? 0 : right / answered >= 0.95 ? 3 : right / answered >= 0.8 ? 2 : right / answered >= 0.5 ? 1 : 0);

/* ── Answers ──────────────────────────────────────────────────── */
export const norm = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[’‘`]/g, "'").replace(/[^\p{L}\p{N}' -]/gu, "").replace(/\s+/g, " ").trim();
export function distance(a, b) {
  const s = norm(a), t = norm(b);
  const d = Array.from({ length: s.length + 1 }, (_, i) => [i, ...Array(t.length).fill(0)]);
  for (let j = 1; j <= t.length; j++) d[0][j] = j;
  for (let i = 1; i <= s.length; i++) for (let j = 1; j <= t.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[s.length][t.length];
}
/** A typed answer: "right", "almost" (one slip in a long word, when allowed) or "wrong". */
export function checkTyped(typed, answer, { lenient = false } = {}) {
  if (!norm(typed)) return "wrong";
  if (norm(typed) === norm(answer)) return "right";
  if (lenient && norm(answer).length >= 6 && distance(typed, answer) === 1) return "almost";
  return "wrong";
}

/* ── Experience and levels ────────────────────────────────────── */
/** Experience for a round: 10 a right answer, 20 a star, 25 for finishing, 50 more for a perfect round of 8+. */
export function xpFor({ right = 0, answered = 0, stars = 0, finished = true } = {}) {
  return right * 10 + stars * 20 + (finished ? 25 : 0) + (finished && answered >= 8 && right === answered ? 50 : 0);
}
/** Level n starts at 100 × n(n−1)/2 experience: 0, 100, 300, 600, 1000… */
export const levelStart = (n) => 50 * n * (n - 1);
export function levelOf(xp) {
  let n = 1;
  while (levelStart(n + 1) <= xp) n++;
  const from = levelStart(n), to = levelStart(n + 1);
  return { level: n, title: TITLES[Math.min(TITLES.length - 1, n - 1)], into: xp - from, need: to - from, share: (xp - from) / (to - from) };
}
export const TITLES = ["Seedling", "Word Explorer", "Word Scout", "Word Hunter", "Word Collector", "Word Builder", "Word Wizard", "Word Champion", "Word Master", "Word Legend"];

/* ── Trophies ─────────────────────────────────────────────────── */
/** id → { name, icon, color, how }: every trophy a child (or the class) can win. */
export const TROPHIES = {
  first: { name: "First steps", icon: "🌱", color: "#34d399", how: "Finish your first practice." },
  perfect: { name: "Perfect round", icon: "💯", color: "#f59e0b", how: "Every answer right in a round of 8 or more." },
  streak5: { name: "On fire", icon: "🔥", color: "#f97316", how: "5 right answers in a row." },
  streak10: { name: "Unstoppable", icon: "☄️", color: "#ef4444", how: "10 right answers in a row." },
  streak20: { name: "Legendary streak", icon: "🌋", color: "#b91c1c", how: "20 right answers in a row." },
  speedy: { name: "Lightning fast", icon: "⚡", color: "#eab308", how: "5 right answers in under 3 seconds each, in one round." },
  speller: { name: "Super speller", icon: "✍️", color: "#8b5cf6", how: "10 spelling answers right in one round." },
  listener: { name: "Sharp ears", icon: "🎧", color: "#06b6d4", how: "8 listening answers right in one round." },
  builder: { name: "Sentence builder", icon: "🧱", color: "#a16207", how: "5 sentences built right in one round." },
  nohints: { name: "No help needed", icon: "🦅", color: "#0ea5e9", how: "A round of 10 or more, 90% right, without a hint." },
  comeback: { name: "Comeback", icon: "🔄", color: "#22c55e", how: "Two wrong in a row, then five right in a row." },
  mastered25: { name: "25 words mastered", icon: "📗", color: "#16a34a", how: "Master 25 words (right three times, more right than wrong)." },
  mastered100: { name: "100 words mastered", icon: "📚", color: "#15803d", how: "Master 100 words." },
  rounds10: { name: "Keen learner", icon: "🎯", color: "#6366f1", how: "Finish 10 practice rounds." },
  rounds50: { name: "Practice hero", icon: "🦸", color: "#4f46e5", how: "Finish 50 practice rounds." },
  explorer: { name: "Explorer", icon: "🧭", color: "#0d9488", how: "Play 10 different kinds of exercise." },
  units5: { name: "Globe trotter", icon: "🗺️", color: "#0891b2", how: "Practise words from 5 different units." },
  level5: { name: "Level 5", icon: "⭐", color: "#f59e0b", how: "Reach level 5." },
  level10: { name: "Level 10", icon: "🌟", color: "#d97706", how: "Reach level 10." },
  teamwin: { name: "Team champion", icon: "🏆", color: "#ca8a04", how: "Be in the winning team." },
  stars3: { name: "Three stars", icon: "✨", color: "#facc15", how: "Win three stars in a round." },
};
const SPELLING = new Set(["spell", "missing", "scramble", "rescue", "dictate", "typegap"]);
const LISTENING = new Set(["listen", "dictate"]);

/**
 * A new, empty record. words: key → { e (english), r (right), w (wrong), at }.
 */
export const emptyRecord = () => ({ xp: 0, rounds: 0, right: 0, answered: 0, bestStreak: 0, bestScore: 0, stars: 0, types: {}, units: [], words: {}, trophies: {}, last: "" });
export function cleanRecord(raw) {
  const r = { ...emptyRecord(), ...(raw && typeof raw === "object" ? raw : {}) };
  for (const k of ["xp", "rounds", "right", "answered", "bestStreak", "bestScore", "stars"]) r[k] = Math.max(0, Number(r[k]) || 0);
  for (const k of ["types", "words", "trophies"]) if (!r[k] || typeof r[k] !== "object" || Array.isArray(r[k])) r[k] = {};
  if (!Array.isArray(r.units)) r.units = [];
  return r;
}
export const isMastered = (w) => (w?.r || 0) >= 3 && (w.r || 0) > (w.w || 0) * 2;
export const masteredCount = (rec) => Object.values(rec?.words || {}).filter(isMastered).length;

/**
 * One player's part of a round → a new record and the trophies it unlocked.
 * part: { answers: [{ type, word(s), right, ms, hinted }], score, streakBest, stars, finished, won, units: ["CPP1|3"] }
 */
export function applyRound(record, part, { now = new Date().toISOString(), keepWords = 600 } = {}) {
  const rec = cleanRecord(JSON.parse(JSON.stringify(record || {})));
  const answers = part.answers || [];
  const right = answers.filter((a) => a.right).length;
  rec.rounds += part.finished === false ? 0 : 1;
  rec.right += right;
  rec.answered += answers.length;
  rec.bestStreak = Math.max(rec.bestStreak, part.streakBest || 0);
  rec.bestScore = Math.max(rec.bestScore, part.score || 0);
  rec.stars += part.stars || 0;
  const gained = xpFor({ right, answered: answers.length, stars: part.stars || 0, finished: part.finished !== false });
  rec.xp += gained;
  rec.last = now;
  for (const a of answers) {
    rec.types[a.type] = (rec.types[a.type] || 0) + 1;
    for (const w of a.words || []) {
      const k = key(w.english ?? w);
      if (!k) continue;
      const cur = rec.words[k] || { e: String(w.english ?? w), r: 0, w: 0, at: now };
      const ok = w.right ?? a.right;
      if (ok) cur.r++; else cur.w++;
      cur.at = now;
      rec.words[k] = cur;
    }
  }
  const keys = Object.keys(rec.words);
  if (keys.length > keepWords) keys.sort((a, b) => String(rec.words[a].at).localeCompare(String(rec.words[b].at))).slice(0, keys.length - keepWords).forEach((k) => delete rec.words[k]);
  rec.units = [...new Set([...rec.units, ...(part.units || [])])].slice(-60);
  const earned = trophiesFor(rec, part);
  const unlocked = earned.filter((t) => !rec.trophies[t]);
  for (const t of unlocked) rec.trophies[t] = now;
  return { record: rec, unlocked, xp: gained, before: levelOf(record?.xp || 0), after: levelOf(rec.xp) };
}

/** The trophies a record and this round qualify for (whether or not already won). */
export function trophiesFor(rec, part) {
  const a = part.answers || [];
  const right = a.filter((x) => x.right);
  const out = [];
  if (rec.rounds >= 1) out.push("first");
  if (part.finished !== false && a.length >= 8 && right.length === a.length) out.push("perfect");
  const best = Math.max(part.streakBest || 0, longestRun(a));
  if (best >= 5) out.push("streak5");
  if (best >= 10) out.push("streak10");
  if (best >= 20) out.push("streak20");
  if (right.filter((x) => x.ms > 0 && x.ms < 3000).length >= 5) out.push("speedy");
  if (right.filter((x) => SPELLING.has(x.type)).length >= 10) out.push("speller");
  if (right.filter((x) => LISTENING.has(x.type)).length >= 8) out.push("listener");
  if (right.filter((x) => x.type === "order").length >= 5) out.push("builder");
  if (part.finished !== false && a.length >= 10 && right.length / a.length >= 0.9 && !a.some((x) => x.hinted)) out.push("nohints");
  if (hasComeback(a)) out.push("comeback");
  const m = masteredCount(rec);
  if (m >= 25) out.push("mastered25");
  if (m >= 100) out.push("mastered100");
  if (rec.rounds >= 10) out.push("rounds10");
  if (rec.rounds >= 50) out.push("rounds50");
  if (Object.keys(rec.types).filter((t) => TYPES[t]).length >= 10) out.push("explorer");
  if (rec.units.length >= 5) out.push("units5");
  const lv = levelOf(rec.xp).level;
  if (lv >= 5) out.push("level5");
  if (lv >= 10) out.push("level10");
  if (part.won) out.push("teamwin");
  if ((part.stars || 0) >= 3) out.push("stars3");
  return out;
}
function longestRun(a) { let best = 0, run = 0; for (const x of a) { run = x.right ? run + 1 : 0; best = Math.max(best, run); } return best; }
function hasComeback(a) {
  for (let i = 0; i + 6 < a.length + 0; i++) {
    if (!a[i].right && !a[i + 1].right && a.slice(i + 2, i + 7).length === 5 && a.slice(i + 2, i + 7).every((x) => x.right)) return true;
  }
  return false;
}

/** The words a child finds hard, most missed first: [{ english, right, wrong }]. */
export function weakWords(rec, n = 12) {
  return Object.values(rec?.words || {}).filter((w) => w.w > 0 && !isMastered(w))
    .sort((a, b) => (b.w - b.r / 2) - (a.w - a.r / 2) || String(b.at).localeCompare(String(a.at)))
    .slice(0, n).map((w) => ({ english: w.e, right: w.r, wrong: w.w }));
}

/** Players' places (ties share a place): [{ ...row, place }] sorted by points. */
export function placings(rows) {
  const list = [...rows].sort((a, b) => b.points - a.points || (b.right || 0) - (a.right || 0) || String(a.name).localeCompare(String(b.name)));
  let place = 0, prev = null;
  return list.map((r, i) => { if (prev == null || r.points !== prev) place = i + 1; prev = r.points; return { ...r, place }; });
}
