/* Editorial signals, not CEFR certification. No model or network dependency. */
import { gapFitProblem } from "./gap-fit.js";
import { sentenceRange } from "./levels.js";
import { containsForm } from "./word-scope.js";

export const sentenceKey = s => String(s || "").toLowerCase().replace(/’/g,"'").replace(/[^a-z0-9']+/g," ").trim();
const schoolAge = /\b(?:mortgage|tax return|divorce settlement|casino|cigarettes?|hangover|payroll|alimony|foreclosure)\b/i;
const transfer = /\b(?:discuss about|enter into the classroom|married with him|married with her|depend from|listen music|explain me|go at home|informations|homeworks|advices|he is agree|i am agree|i have \d+ years)\b/i;
const chunks = /\b(?:make (?:my |your |his |her |the )?homework|do a mistake|make an exercise|make a photo|strong rain|heavy wind|say me|win money at work)\b/i;

export function auditSentence(text,{levelId,max,targets=[],gap,answer,options=[],seen=new Set()}={}) {
  const clean=String(text||"").replace(/\s+/g," ").trim();
  const tokens=sentenceKey(clean).split(" ").filter(Boolean);
  const flags=[];
  const flag=(kind,tip)=>flags.push({kind,tip});
  if(!tokens.length) return [{kind:"meaning",tip:"Supply an English sentence."}];
  if(tokens.length>(max||sentenceRange(levelId)[1]+2)) flag("length","Shorten the sentence or split the ideas.");
  if(/^[AB]_/.test(levelId) && /\b(?:had been|would have|might have|despite|nevertheless|whereas|provided that)\b/i.test(clean)) flag("level","Check this structure against the beginner syllabus.");
  if(schoolAge.test(clean)) flag("age","Consider a more familiar school-age situation.");
  if(transfer.test(clean)) flag("transfer","Check for a literal translation from Greek.");
  if(chunks.test(clean)) flag("collocation","Check the verb or adjective in this phrase.");
  if(/\b(?:he|she|it) (?:don't|have got|are)\b|\b(?:they|we|you) (?:is|has got|doesn't)\b|\bdidn't (?:went|saw|ate|bought|came|took)\b/i.test(clean)) flag("grammar","Check agreement or the verb after an auxiliary.");
  if(/\b(?:the the|a a|is is|to to|in in|with with)\b/i.test(clean)) flag("fluency","Check the repeated word.");
  if(targets.length && !targets.some(t=>containsForm(clean,t))) flag("meaning","The sentence does not use a target.");
  if(targets.some(t=>sentenceKey(t)===sentenceKey(clean))) flag("context","Show the meaning in a situation.");
  if(seen.has(sentenceKey(clean))) flag("variety","This sentence has already been used.");
  if(gap && answer) {
    const fit=gapFitProblem(gap,answer,{options});
    if(fit) flag("gap",fit);
    const surface=options.map(sentenceKey).filter(Boolean);
    if(new Set(surface).size<surface.length) flag("ambiguity","Two alternatives give the same answer.");
  }
  return flags;
}

export function testAdvice(doc, previous=[]) {
  const levelId=doc.meta?.classProfile;
  const seen=new Set();
  for (const old of previous) {
    if (old.id===doc.id || old.meta?.classProfile!==levelId || (old.meta?.teachingGroup||1)!==(doc.meta?.teachingGroup||1)) continue;
    for (const s of old.sections||[]) for (const it of s.items||[]) {
      const k=sentenceKey(it.prompt);
      if(k.split(" ").length>=5) seen.add(k);
    }
  }
  const notes=[];
  for(const [index,s] of doc.sections.entries()) {
    if (!["V-MC","V-BANK","V-FORM","V-FAMMC"].includes(s.task)) continue;
    for(const it of s.items||[]) {
      const text=String(it.prompt||"");
      if(!text.includes("__")) continue;
      const flags=auditSentence(text,{levelId,seen,gap:text,answer:it.answer,options:it.options||[]});
      if(flags.length) notes.push("Part "+(index+1)+", item "+it.n+" · "+flags[0].tip);
      if(sentenceKey(text).split(" ").length>=5) seen.add(sentenceKey(text));
    }
  }
  return notes;
}

export function sentenceGuidance(levelId) {
  return [
    "Before returning original English, silently read it aloud. Check natural collocations, agreement and articles. Avoid literal Greek transfer such as 'discuss about'.",
    "Use concrete, age-appropriate situations. Vary openings, subjects and contexts. Give every closed item a decisive clue. Try each distractor in the gap and revise if two answers work.",
    "Keep intentional errors only in tasks that ask pupils to correct them. Preserve quoted coursebook text.",
    /^[AB]_/.test(levelId) ? "Prefer short turns with an explicit subject and a familiar action." : "Use a purposeful exchange or a short sequence with unambiguous references."
  ].join(" ");
}

export function recentSentences(docs,level,group,since) {
  return new Set(docs.filter(d=>d.kind==="dictation" && d.meta?.classProfile===level &&
    (d.meta.teachingGroup||1)===group && Date.parse(d.savedAt)>=since)
    .slice(0,12).flatMap(d=>(d.sections?.[0]?.sentences||[]).map(s=>sentenceKey(s.text))).filter(Boolean));
}
export function supportSignal(docs,level,group,since) {
  const votes=new Map();
  for(const d of docs) {
    if(d.kind!=="dictation" || !d.id || d.meta?.classProfile!==level || (d.meta.teachingGroup||1)!==group ||
      !(Date.parse(d.savedAt)>=since) || !["hard","right"].includes(d.meta?.sentenceFeedback)) continue;
    if(!votes.has(d.id)) votes.set(d.id,d.meta.sentenceFeedback);
    if(votes.size===4) break;
  }
  return [...votes.values()].filter(v=>v==="hard").length>=3;
}
