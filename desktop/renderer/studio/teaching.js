import { sentenceGuidance } from "./sentence-coach.js";
/* Enumerated preferences only: no names, pupil records or free-form notes in model instructions. */
export const TEACHING_KEY = "vm_teaching_v1";
export const BANDS = {
  A_SENIOR: ["Early A1", "Recognise familiar people, actions and objects. Use one concrete idea, direct cues and short turns."],
  B_SENIOR: ["A1", "Find a stated detail or describe a familiar routine. Use simple questions, time and place cues."],
  C_SENIOR: ["A1–A2", "Follow a short sequence and connect two details. Use familiar connectors and clear time references."],
  D_SENIOR: ["A2", "Understand the purpose of an everyday message, exchange information and give a simple reason."],
  E_SENIOR: ["B1", "Identify gist, evidence and viewpoint. Link ideas, justify a choice or relay the main point for a real audience."],
};
export const OPTIONS = {
  support: { balanced: "Balanced", guided: "More support", stretch: "More challenge" },
  goal: { everyday: "Everyday English", cambridge: "Cambridge-style practice", michigan: "Michigan-style practice" },
  focus: { meaning: "Meaning in context", grammar: "Grammar in use", chunks: "Collocations", spelling: "Spelling & forms" },
  theme: { varied: "Varied contexts", school: "School & friends", nature: "Nature & science", hobbies: "Sports & hobbies" },
  help: { auto: "Follow class defaults", greek: "Greek guidance", english: "English guidance" },
};
export function cleanPreferences(raw) {
  return Object.fromEntries(Object.entries(OPTIONS).map(([field, choices]) => {
    const v = raw?.[field];
    return [field, typeof v === "string" && Object.hasOwn(choices, v) ? v : Object.keys(choices)[0]];
  }));
}
export function readTeaching() {
  try {
    const value = JSON.parse(localStorage.getItem(TEACHING_KEY));
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch { /* headless or unavailable local storage */ }
  return {};
}
export function groupFor(level, store = readTeaching()) {
  const group = store[level + ":group"];
  return [2, 3].includes(group) ? group : 1;
}
export function classKey(level, store = readTeaching()) {
  const group = groupFor(level, store);
  return group === 1 ? level : level + ":" + group;
}
export const teachingFor = (level, store = readTeaching()) => cleanPreferences(store[classKey(level, store)]);
export function greekDefault(level) {
  const { help } = teachingFor(level);
  return help === "auto" ? ["A_SENIOR", "B_SENIOR", "C_SENIOR"].includes(level) : help === "greek";
}
const SUPPORT = {
  guided: "Use short high-frequency frames, concrete clues and a single reasoning step. Scaffold without giving away the answer.",
  stretch: "Ask for transfer to a fresh situation or a simple inference supported by evidence. Do not raise the CEFR band or add untaught grammar.",
  balanced: "Start with an accessible example where requested, then vary the context for independent retrieval.",
};
const FOCUS = {
  meaning: "Disambiguate the taught sense with a meaningful situation, not a direct translation clue.",
  grammar: "Use a natural form in context. Watch for Greek-L1 transfer in subjects, articles and word order. Isolate one contrast at a time.",
  chunks: "Use natural multiword chunks and governing prepositions, keeping the taught collocation and sense intact.",
  spelling: "Reinforce spelling and inflected forms in context. Avoid homophones with no audible or contextual distinction.",
};
function examGoal(level, goal) {
  const early = ["A_SENIOR","B_SENIOR"].includes(level);
  if (goal === "cambridge") {
    if (early) return "Young learner practice: match a description to a familiar scene or follow a simple exchange. Refer to a picture only when supplied.";
    if (level === "E_SENIOR") return "B1 Preliminary-style practice: interpret a writer’s purpose, respond to a message with reasons or discuss alternatives.";
    return "A2 Key-style practice scaled to this class: use a short real-world notice, an exchange about plans or a simple purposeful message.";
  }
  if (goal === "michigan") return early
    ? "Build foundations with short exchanges about familiar objects and actions, no formal exam demands."
    : "MET Go!-inspired practice: understand everyday school conversations, locate a relevant detail, describe an experience or express a preference.";
  return "Give language a real purpose: a person needs information, solves a small problem or makes a choice.";
}
export function teachingBrief(level, kind = "worksheet", store = readTeaching()) {
  if (!Object.hasOwn(BANDS, level)) return "";
  const p = teachingFor(level, store);
  const [band, goal] = BANDS[level];
  const specific = {
    worksheet: "Vary sentence frames. Move from recognition to recall to use where the planned tasks allow. Give each closed gap one defensible answer from the allowed set.",
    test: "Keep parallel forms comparable. Check each key against the passage or script. Plausible distractors must be ruled out by evidence, not by reading difficulty. Open tasks need a clear audience and purpose.",
    dictation: "Write for the ear. Use distinct natural utterances and unambiguous references. Recycle a target in a new context only after covering other requested words.",
    practice: "Write for quick, playful self-checking: one clear idea per sentence, the taught sense, everyday situations a child knows. Never a trick question; a false statement is clearly false to a child who knows the word.",
    vocabulary: "Confirm the intended sense, part of speech and idiomatic example agree. Prefer common, child-friendly chunks to literal Greek calques.",
  };
  return [
    "TEACHING GUIDE (" + band + "). Use only where compatible with explicit teacher choices, task rules, supplied sources, language restrictions and output schema.",
    sentenceGuidance(level),
    goal, SUPPORT[p.support], FOCUS[p.focus], specific[kind] || specific.worksheet,
    kind === "vocabulary" || kind === "practice" ? "" : examGoal(level, p.goal),
    p.theme === "varied" ? "" : "For otherwise unspecified contexts prefer " + OPTIONS.theme[p.theme] + ".",
    "Use original material. Never label it an official exam. Check silently, without adding fields or commentary.",
  ].filter(Boolean).join("\n");
}
