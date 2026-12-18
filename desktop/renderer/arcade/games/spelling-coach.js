// Fixed punctuation never competes for tiles. Cap missing letters, not word length:
// a class can still practise long targets and phrases from its actual worksheet.
export const isLetter = (ch) => /^[a-z]$/i.test(ch);
const letterCount = (w) => [...w.english].filter(isLetter).length;

export function spellingRounds(deck) {
  return deck.filter(w => letterCount(w) > 0).slice(0, 10).sort((a,b) => letterCount(a) - letterCount(b));
}

export function starterLetters(word, round, guided) {
  const pos = [...word].flatMap((ch, i) => isLetter(ch) ? [i] : []);
  if (!guided || pos.length < 3) return new Set();
  const budget = Math.min(7, 4 + Math.floor(round / 3));
  const supplied = Math.min(pos.length - 2, Math.max(1, pos.length - budget));
  // Space clues through the whole word; never leave a pupil with zero work.
  return new Set(Array.from({ length: supplied }, (_, k) => pos[Math.floor(k * pos.length / supplied)]));
}

// The learner keeps correctly placed letters, including stand-alone repeated
// letters. Free the tiles for wrong positions so the remaining rack is solvable.
export function keepCorrect(slots, tiles) {
  let kept = 0;
  for (const s of slots) {
    if (s.fixed || s.hinted) continue;
    if (s.value && s.value.toLowerCase() === s.ch.toLowerCase()) {
      s.hinted = true;
      kept++;
    } else {
      const t = tiles.find(t => t.id === s.tile);
      if (t) t.used = false;
      s.value = "";
      s.tile = null;
    }
  }
  return kept;
}
