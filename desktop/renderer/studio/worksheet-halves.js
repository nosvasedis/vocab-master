// Store natural pairs. Only the paper assigns letters, so the key, projector
// and Word export cannot disagree after reopening or editing a worksheet.
export const isHalves = id => id === "D30" || id === "L14";

export function pairProblem(items, index) {
  const normal = value => String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim().replace(/[.!?…]+$/, "").trim();
  for (const [field, label] of [["prompt", "beginning"], ["answer", "ending"]]) {
    const text = normal(items[index]?.[field]);
    if (!text || /_{2,}|^(?:[a-z]|\d+)[.)]\s/.test(text) || (/^[a-z]$/.test(text) && !(field === "prompt" && /^[ai]$/.test(text)))) return "Write the " + label + " in words, without labels or gaps.";
    if (items.some((item, i) => i !== index && normal(item[field]) === text)) return "Use a different " + label + " for every pair.";
  }
  return "";
}

/** A shuffle seed from the pairs' text. Stored on the exercise (pairSeed) so editing one pair keeps the other letters. */
export function pairSeed(items) {
  let seed = 2166136261;
  for (const it of items) {
    for (const ch of String(it.prompt) + "|" + String(it.answer)) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  }
  return seed >>> 0;
}

export function pairRows(items, storedSeed) {
  const order = items.map((_, i) => i);
  let seed = Number.isInteger(storedSeed) ? storedSeed : pairSeed(items);
  // Sattolo shuffle: no ending sits next to its own beginning.
  for (let i = order.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(seed / 4294967296 * i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const label = i => (i >= 26 ? label(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + i % 26);
  return items.map((item, i) => ({
    item, letter: label(i), ending: items[order[i]].answer, endingIndex: order[i],
    answerLetter: label(order.indexOf(i)),
    key: label(order.indexOf(i)) + " · " + item.answer,
  }));
}

export const pairRule = "Match beginnings and endings. Each item is one natural pair. prompt = beginning only, answer = its correct ending in words, testsWords = the unit word in either half. No letters, numbering, blanks, wordBank or wordList. The app mixes the right column. Use distinct beginnings and distinct endings. Check every combination: exactly one ending must fit each beginning. A–B: short concrete phrases (brush + your teeth, ride + a bike). C: familiar collocations. D–E: meaningful sentence halves with clear context. Keep each complete pair within the class sentence limit.";
