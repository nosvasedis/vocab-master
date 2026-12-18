/* Practice — what a finished round leaves behind: each child's progress (experience, trophies, the words they know),
 * the class's record, the history, the game results Today's teaching reads, and the set's best score. */
import { applyRound, starsFor, placings } from "../../studio/practice/score.js";
import { TYPES, key } from "../../studio/practice/catalog.js";
import { newRecord, keepResults } from "../../arcade/results.js";
import { progressOf, saveProgress, classRecordId, addHistory, notePlay } from "./store.js";

/**
 * summary: { set: { id, title, levelId, units }, mode, cls, finished, people: [{ id, name, avatar, color, team, answers,
 *   score, bestStreak }], teams: [{ name, score, emoji, color, shape }], questions: [{ n, type, prompt, answer, words, right, answered }] }
 * Returns { byId: { id: { xp, before, after, unlocked, record } }, cls: same for the class, entry (the history entry) }.
 */
export function recordRound(summary, { now = new Date().toISOString() } = {}) {
  const byId = {};
  const units = summary.set?.units || [];
  const winners = new Set();
  if (summary.mode === "teams" && summary.teams?.length > 1) {
    const top = Math.max(...summary.teams.map((t) => t.score));
    summary.teams.forEach((t, i) => { if (t.score === top && top > 0) winners.add(i); });
  }
  for (const p of summary.people) {
    const right = p.answers.filter((a) => a.right).length;
    const stars = starsFor(right, p.answers.length);
    p.stars = stars;
    if (!p.id || p.id === "guest" || p.id === "class" || !p.answers.length) continue;
    const res = applyRound(progressOf(p.id), { answers: p.answers, score: p.score, streakBest: p.bestStreak, stars, finished: summary.finished, won: winners.has(p.team), units }, { now });
    saveProgress(p.id, res.record);
    byId[p.id] = res;
  }
  // The whole class's record: every answer of the round, whoever gave it.
  const all = summary.people.flatMap((p) => p.answers);
  const right = all.filter((a) => a.right).length;
  let cls = null;
  if (summary.cls?.id && all.length) {
    const id = classRecordId(summary.cls.id);
    cls = applyRound(progressOf(id), { answers: all, score: summary.people.reduce((s, p) => s + p.score, 0), streakBest: Math.max(0, ...summary.people.map((p) => p.bestStreak)), stars: starsFor(right, all.length), finished: summary.finished, units }, { now });
    saveProgress(id, cls.record);
  }
  const ranked = placings(summary.people.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color, team: p.team, points: p.score, right: p.answers.filter((a) => a.right).length, answered: p.answers.length, bestStreak: p.bestStreak, stars: p.stars, xp: byId[p.id]?.xp || 0, trophies: byId[p.id]?.unlocked || [] })));
  const entry = {
    id: `pr${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    at: now, setId: summary.set?.id || "", title: summary.set?.title || "Practice", levelId: summary.set?.levelId || "",
    classId: summary.cls?.id || "", className: summary.cls?.name || "", mode: summary.mode, finished: summary.finished !== false,
    types: [...new Set(summary.questions.map((q) => q.type))], right, answered: all.length, stars: starsFor(right, all.length),
    score: summary.people.reduce((s, p) => s + p.score, 0), people: ranked,
    teams: (summary.teams || []).map((t) => ({ name: t.name, points: t.score, emoji: t.emoji, color: t.color })),
    missed: missedOf(all),
  };
  addHistory(entry);
  // Today's teaching → "Review difficult words" reads these (only counts per word, no names leave the computer).
  keepResults(newRecord({
    game: "Practice", title: summary.set?.title || "", className: summary.cls?.name || "", date: now,
    mode: { solo: "One player", players: "Players", teams: "Teams", class: "Whole class" }[summary.mode] || summary.mode,
    questions: summary.questions.map((q) => ({ n: q.n, kind: TYPES[q.type]?.name || q.type, prompt: q.prompt || "", answer: q.answer || "", word: q.word || "", right: q.right, answered: q.answered, of: q.answered })),
    players: summary.mode === "class" ? [] : ranked.map((p) => ({ name: p.name, team: p.team != null && summary.teams?.[p.team] ? summary.teams[p.team].name : "", points: p.points, right: p.right, answered: p.answered })),
    teams: summary.mode === "teams" ? summary.teams.map((t) => ({ name: t.name, points: t.score })) : [],
  }));
  if (summary.set?.id) notePlay(summary.set.id, { at: now, mode: summary.mode, score: entry.score, right, answered: all.length, classId: summary.cls?.id || "" });
  return { byId, cls, entry };
}

/** The words missed in a round, most missed first: [{ english, missed }]. */
export function missedOf(answers) {
  const m = new Map();
  for (const a of answers) for (const w of a.words || []) {
    if (w.right) continue;
    const k = key(w.english);
    m.set(k, { english: w.english, missed: (m.get(k)?.missed || 0) + 1 });
  }
  return [...m.values()].sort((a, b) => b.missed - a.missed || a.english.localeCompare(b.english));
}
