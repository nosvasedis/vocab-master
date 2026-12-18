/* No provider calls. Build optional, editable suggestions from the current teacher's saved work. */
import { schoolYearStart, reviewPlan } from "./class-memory.js";
import { TASKS } from "./tasks.js";
import { BANDS } from "./teaching.js";
import { estimateMinutes } from "./test-builder.js";

const key = s => String(s || "").trim().toLowerCase().replace(/\s+/g," ");
const mode = values => {
  const count = new Map();
  for (const value of values) count.set(value, (count.get(value) || 0) + 1);
  const [best, n] = [...count].sort((a,b) => b[1]-a[1])[0] || [];
  return n >= 3 && n / values.length >= .6 ? best : null;
};
export function latestMaterial(docs, units, level, group) {
  const match=meta=>meta?.classProfile===level && (meta.teachingGroup||1)===group;
  const items=docs.filter(d=>["test","dictation"].includes(d?.kind) && match(d.meta)).map(d=>({kind:d.kind,id:d.id,at:Date.parse(d.savedAt)}));
  for (const s of units) {
    if(match({...s.data?.meta,classProfile:s.profileId})) items.push({kind:"unit",id:s.id,at:Date.parse(s.savedAt)});
  }
  return items.filter(item=>item.id && Number.isFinite(item.at)).sort((a,b)=>b.at-a.at)[0] || null;
}

export function routine(docs, level, group, now = Date.now()) {
  const seen = new Set();
  const recent = docs.filter(d => d?.kind === "test" && d.meta?.classProfile === level &&
    (d.meta.teachingGroup || 1) === group && Date.parse(d.savedAt || d.createdAt) >= schoolYearStart(now) &&
    Date.parse(d.savedAt || d.createdAt) <= now && d.id && Array.isArray(d.spec?.parts) && d.spec.parts.length)
    .sort((a,b) => Date.parse(b.savedAt || b.createdAt)-Date.parse(a.savedAt || a.createdAt))
    .filter(d => !seen.has(d.id) && seen.add(d.id)).slice(0,8);
  const shape = mode(recent.map(d => d.spec.parts.map(p=>p?.task).join("|")));
  if (!shape) return null;
  const tasks = shape.split("|");
  if (tasks.length > 12 || tasks.some(t => !Object.hasOwn(TASKS,t))) return null;
  const matches = recent.filter(d => d.spec.parts.map(p=>p?.task).join("|") === shape);
  const items = tasks.map((_,i) => mode(matches.map(d=>d.spec.parts[i].items)));
  return { tasks, items, samples: matches.length,
    difficulty: mode(matches.map(d=>d.spec.difficulty)),
    versions: mode(matches.map(d=>d.spec.versions)) === 2 ? 2 : 1,
    minutes: mode(matches.map(d=>Math.round(Number(d.meta.minutes)/5)*5)) || 0 };
}

// Only copy aggregate counts for known headwords. Absent players are not wrong answers.
export function gameEvidence(record, memory) {
  const totals = new Map();
  for (const q of record?.questions || []) {
    const k = key(q?.word);
    if (!memory.words.has(k) || !Number.isInteger(q.answered) || q.answered <= 0 ||
        !Number.isInteger(q.right) || q.right < 0 || q.right > q.answered) continue;
    const t = totals.get(k) || { attempts:0, misses:0 };
    t.attempts += q.answered;
    t.misses += q.answered-q.right;
    totals.set(k,t);
  }
  return [...totals].filter(([,t])=>t.misses).map(([k,t])=>({english:memory.words.get(k).english,...t}));
}

export function priorityWords(memory, { evidence=[], current=null, exclude=[], now=Date.now(), limit=8 }={}) {
  const {due,upcoming}=reviewPlan(memory,{current,exclude,now,n:memory.words.size});
  const misses=new Map(evidence.filter(e=>e.misses>0 && e.attempts>=e.misses).map(e=>[key(e.english),e]));
  return [...due,...upcoming.filter(w=>misses.has(key(w.english)))].map(w=>{
    const e=misses.get(key(w.english));
    return {english:w.english,greek:w.greek,why:e ? e.misses+" of "+e.attempts+" answers missed" : w.why,
      score:Math.min(w.due,4)+(e ? 5+e.misses/(e.attempts+2) : 0)};
  }).sort((a,b)=>b.score-a.score).slice(0,limit);
}

export const revisionTask = (level,i) => i ? "V-BANK" : level==="A_SENIOR" ? "V-SPELL" : "V-MC";
export function timeBox(spec, minutes) {
  // For the revision shortcut only. Never remove teacher-selected parts.
  for (let i=0;i<60 && estimateMinutes(spec)>minutes;i++) {
    const p=spec.parts.filter(p=>p.items>3).sort((a,b)=>b.items-a.items)[0];
    if (!p) break;
    p.items--;
  }
  return spec;
}
export function dailyPlan(action, source, levelId, habit) {
  const base={levelId, source:{...source, units:[...source.units]},kind:"test"};
  if(action==="usual" && habit) return {...base,skills:habit.tasks.map(t=>TASKS[t].skill),habit,
    versions:habit.versions,difficulty:["easier","harder"].includes(habit.difficulty)?habit.difficulty:"level"};
  if(action==="parallel") return {...base,versions:2};
  if(action==="homework") return {...base,kind:"quiz",skills:["vocabulary","grammar"],items:5,title:"Homework"};
  if(action==="easier") return {...base,kind:"quiz",difficulty:"easier",skills:["vocabulary","reading"],items:4};
  return {...base,kind:"quiz",skills:["vocabulary","vocabulary"],minutes:10,items:4,review:action==="revision"};
}
const productive = {
  A_SENIOR:"Point to or draw a word. Say a short phrase with it.",
  B_SENIOR:"Ask and answer a question about a familiar routine using one word.",
  C_SENIOR:"Tell a partner what happened first and next using two words.",
  D_SENIOR:"Plan an activity together. Use two words and explain one choice.",
  E_SENIOR:"Compare two options. Use three words, then report your partner’s reason."
};
export function lessonSteps(level, words, review=[], support="balanced") {
  const sorted = words.filter(w=>/[a-z]/i.test(w.english) && !/\d/.test(w.english));
  const targets=[...new Set(sorted.map(w=>w.english))].slice(0,level==="A_SENIOR"?4:6);
  if (!targets.length || !BANDS[level]) return [];
  const earlier=review.map(w=>w.english).filter(w=>!targets.includes(w)).slice(0,3);
  const example=sorted.find(w=>targets.includes(w.english) && w.example && w.example.split(/\s+/).length<=({A_SENIOR:7,B_SENIOR:9,C_SENIOR:11,D_SENIOR:13,E_SENIOR:16}[level]));
  const model=example ? ". Coursebook example: "+example.example : "";
  return [
    [3,"Recall",earlier.length ? "Give a clue for each word. Pupils recall with books closed, then check in pairs. "+earlier.join(", ") : "Show the unit picture or heading. Ask what pupils already know about the topic."],
    [5,"Model","Say each word in context. Check the intended meaning with a choice between two examples. "+targets.join(", ")+model],
    [8,"Pair practice",productive[level]+" "+({guided:"Model one turn and leave a word bank visible.",stretch:"Change the situation for a second turn without prompts.",balanced:"Swap roles and remove one cue."}[support])],
    [4,"Exit check","Ask everyone to use "+targets[0]+" in a new example without looking. Give feedback and try again. Revisit uncertain words next time."]
  ];
}
