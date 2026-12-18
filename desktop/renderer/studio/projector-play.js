/* Vocab Master — the game rules of projector mode (pure, no DOM). The projector solves each line on the paper
 * itself: it writes the answer into the gap or the letter boxes, circles the right option, puts the letter in the
 * box and joins the matching halves. These helpers read the answer the paper gives (its answer pill: "lion",
 * "b lion", "B · your teeth", "b, a, c", "3 · tiger") into what to write where, and keep the score of the class
 * game (teams, streaks, stars). js/views/projector-solve.js and projector-game.js draw it. */

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** Lower case, no punctuation or extra spaces: for comparing an answer with an option. */
export const normAnswer = (s) => String(s ?? "").toLowerCase().replace(/[“”"'’‘.,!?;:()[\]]/g, " ").replace(/\s+/g, " ").trim();

/** The pill's text without its tick. */
export const pillAnswer = (text) => String(text ?? "").replace(/^\s*✓\s*/, "").trim();

/**
 * Which option is the answer. options: [{ letter, text }] as printed ("b", "lion"). The answer may be the option's
 * words ("lion"), its letter ("B"), or both ("b lion", "b · lion"). -1 when nothing fits.
 */
export function choiceIndex(answer, options = []) {
  const a = normAnswer(answer);
  if (!a || !options.length) return -1;
  const byText = options.findIndex((o) => normAnswer(o.text) && normAnswer(o.text) === a);
  if (byText >= 0) return byText;
  const m = String(answer).trim().match(/^([a-z])(?:\s*[·.):\-–]?\s+(.+))?$/i);
  if (m) {
    if (m[2]) {
      const j = options.findIndex((o) => normAnswer(o.text) === normAnswer(m[2]));
      if (j >= 0) return j;
    }
    const k = options.findIndex((o) => String(o.letter || "").trim().toLowerCase() === m[1].toLowerCase());
    if (k >= 0) return k;
    if (!m[2]) return -1;
  }
  // "b lion" where the printed option is longer ("a lion"): the one whose words end the answer.
  const ends = options.findIndex((o) => normAnswer(o.text) && a.endsWith(` ${normAnswer(o.text)}`));
  return ends;
}

/** The letter (or number) a box takes: "B · your teeth" → "B", "c" → "C", "3" → "3"; null when it is words. */
export function boxLetter(answer) {
  const m = String(answer ?? "").trim().match(/^([A-Za-z]|\d{1,2})(?:\s*[·.)]\s*.*)?$/);
  return m ? m[1].toUpperCase() : null;
}

/** What goes in a yes / no or true / false box: as printed when short ("T", "Yes"), else its first letter. */
export function tfMark(answer) {
  const a = String(answer ?? "").trim();
  if (!a) return "";
  if (a.length <= 3) return a[0].toUpperCase() + a.slice(1).toLowerCase();
  if (/^(true|false|right|wrong)$/i.test(a)) return a[0].toUpperCase();
  return a.length <= 5 ? a[0].toUpperCase() + a.slice(1).toLowerCase() : a[0].toUpperCase();
}

/**
 * One answer for each of n gaps or lines: "track, stadium" over two lines → ["track", "stadium"]. A list that
 * does not split into n parts goes whole on the first one.
 */
export function splitAnswers(answer, n) {
  const a = String(answer ?? "").trim();
  if (n <= 1) return [a];
  const parts = a.split(/\s*[,;]\s*|\s+\/\s+/).filter(Boolean);
  if (parts.length === n) return parts;
  if (parts.length > n) return [...parts.slice(0, n - 1), parts.slice(n - 1).join(", ")];
  return [a, ...Array(n - 1).fill("")];
}

/** Put-in-order lines: "b, a, c" over three steps → the number each step (a, b, c) takes: [2, 1, 3]; else null. */
export function stepNumbers(answer, count) {
  const order = String(answer ?? "").toLowerCase().match(/\b[a-h]\b/g) || [];
  if (order.length !== count || new Set(order).size !== count) return null;
  return Array.from({ length: count }, (_, i) => order.indexOf(LETTERS[i]) + 1);
}

/** Letter boxes: the letters of the answer, word by word (box j of word i takes letters[i][j]). */
export const cellLetters = (answer) => String(answer ?? "").trim().split(/\s+/).map((w) => [...w]);

/** A picture dictation's answer, "3 · tiger": the number and the word. */
export function numberAndWord(answer) {
  const m = String(answer ?? "").match(/^\s*(\d+)\s*·\s*(.+)$/);
  return m ? { n: m[1], word: m[2].trim() } : null;
}

/* ── The class game ───────────────────────────────────────────────────────────────────────────────────── */

export const TEAM_LOOKS = [
  { name: "Rockets", emoji: "🚀", color: "#8b7dff" },
  { name: "Tigers", emoji: "🐯", color: "#ff8a4c" },
  { name: "Dolphins", emoji: "🐬", color: "#22c3ee" },
  { name: "Dragons", emoji: "🐉", color: "#34d399" },
];
export const CLASS_LOOK = { name: "Our class", emoji: "⭐", color: "#fbbf24" };

/** A new game: one side for the whole class, or 2–4 teams. */
export function newGame(teams = 1, names = []) {
  const n = Math.max(1, Math.min(4, Number(teams) || 1));
  const looks = n === 1 ? [CLASS_LOOK] : TEAM_LOOKS.slice(0, n);
  return {
    sides: looks.map((l, i) => ({ ...l, name: String(names[i] || "").trim() || l.name, score: 0, right: 0, tried: 0, streak: 0, best: 0 })),
    turn: 0,
  };
}

/** Points for a right answer on a streak (1st right = 100, then +25 a step, up to 200). */
export const pointsFor = (streak) => 100 + 25 * Math.max(0, Math.min(4, streak - 1));

/**
 * The side whose turn it is answers. right: points by streak, the turn passes; wrong: the streak ends, the turn
 * passes. Returns what happened: { side, points, streak, right }.
 */
export function judge(game, right) {
  const i = game.turn % game.sides.length;
  const s = game.sides[i];
  const before = { streak: s.streak, best: s.best };
  s.tried++;
  let points = 0;
  if (right) {
    s.streak++;
    s.best = Math.max(s.best, s.streak);
    s.right++;
    points = pointsFor(s.streak);
    s.score += points;
  } else s.streak = 0;
  game.turn = (i + 1) % game.sides.length;
  return { side: i, points, streak: s.streak, right, before };
}

/** Take a judgement back (the teacher hid the line again): the score, the streak and the turn go back. */
export function unjudge(game, rec) {
  if (!rec) return;
  const s = game.sides[rec.side];
  if (!s) return;
  s.tried = Math.max(0, s.tried - 1);
  if (rec.right) {
    s.right = Math.max(0, s.right - 1);
    s.score = Math.max(0, s.score - rec.points);
  }
  // The streak as it was before this answer (a wrong one had ended it).
  if (rec.before) { s.streak = rec.before.streak; s.best = rec.before.best; } else if (rec.right) s.streak = Math.max(0, rec.streak - 1);
  game.turn = rec.side;
}

/** Stars for a part: by the share of right answers among those judged (nothing judged: three). */
export function starsFor(right, tried) {
  if (!tried) return 3;
  const r = right / tried;
  return r >= 0.85 ? 3 : r >= 0.5 ? 2 : 1;
}

/** The sides from first to last (ties share a place). */
export function ranking(game) {
  const order = game.sides.map((s, i) => ({ ...s, index: i })).sort((a, b) => b.score - a.score || b.right - a.right);
  let place = 0;
  return order.map((s, k) => ({ ...s, place: k && s.score === order[k - 1].score ? place : (place = k + 1) }));
}

/** A cheer for a streak (3, 5, 8 and every 5 after). */
export function streakCheer(streak) {
  if (streak === 3) return "Hat-trick!";
  if (streak === 5) return "On fire!";
  if (streak === 8) return "Unstoppable!";
  if (streak > 8 && streak % 5 === 0) return "Legendary!";
  return "";
}
