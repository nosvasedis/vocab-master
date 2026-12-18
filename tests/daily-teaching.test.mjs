import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { latestMaterial, routine, gameEvidence, priorityWords, dailyPlan, timeBox, revisionTask, lessonSteps } from "../desktop/renderer/studio/daily-teaching.js";
import { auditSentence, testAdvice, supportSignal, recentSentences, sentenceGuidance } from "../desktop/renderer/studio/sentence-coach.js";
import { buildClassMemory } from "../desktop/renderer/studio/class-memory.js";
import { estimateMinutes, makePart } from "../desktop/renderer/studio/test-builder.js";
import { buildDictationDoc, dictationDefaults } from "../desktop/renderer/studio/dictation.js";
import { BANDS } from "../desktop/renderer/studio/teaching.js";
import { unitWords } from "../desktop/renderer/studio/unit-context.js";

const now=Date.parse("2026-12-18T10:00:00Z");
const before=days=>new Date(now-days*86400000).toISOString();
const level="B_SENIOR";
const source={kind:"unit", bookId:"CPP2",units:[4]};
const doc=(id,group=1,days=3)=>({
  id, kind:"test", savedAt:before(days),
  spec:{difficulty:"easier",versions:2,parts:[{task:"V-MC",items:5},{task:"V-BANK",items:6}]},
  meta:{classProfile:level,teachingGroup:group,minutes:20,bookTitle:"Primary Path 2",unit:2},
  focusWords:[{english:"orbit"},{english:"planet"}]
});
test("continue opens the latest saved material for this class and group only",()=>{
  const units=[{profileId:level,id:"sheet",savedAt:before(2)}];
  assert.equal(latestMaterial([doc(1),doc(2,2,1)],units,level,1).id,"sheet");
  assert.equal(latestMaterial([doc(1),doc(2,2,1)],units,level,2).id,2);
  assert.equal(latestMaterial([doc(1)],units,level,3),null);
});
test("a stable format requires distinct tests in the same class, group and school year",()=>{
  const docs=[doc(1),doc(2),doc(3,2),doc(4,1,160),doc(1)];
  assert.equal(routine(docs,level,1,now),null);
  docs.push(doc(5));
  const result=routine(docs,level,1,now);
  assert.deepEqual(result,{samples:3,tasks:["V-MC","V-BANK"],items:[5,6],difficulty:"easier",versions:2,minutes:20});
  assert.equal(routine(docs,"C_SENIOR",1,now),null);
  assert.deepEqual(dailyPlan("usual",source,level,result).skills,["vocabulary","vocabulary"]);
  assert.ok(!JSON.stringify(result).includes("planet"));
});
test("an isolated preference or invalid task is not a pattern",()=>{
  const docs=[doc(1),doc(2),doc(3)];
  docs[1].spec.parts[0].task="V-MATCH";
  assert.equal(routine(docs,level,1,now),null);
  docs.forEach(d=>d.spec.parts[0].task="constructor");
  assert.equal(routine(docs,level,1,now),null);
});
test("review uses only attempted answers and known words, never players or unanswered questions",()=>{
  const memory=buildClassMemory({docs:[doc(1)],levelId:level,now});
  const result=gameEvidence({players:[{name:"Private"}],questions:[
    {word:"Orbit",right:1,answered:2,of:12},{word:"orbit",right:3,answered:4,of:10},
    {word:"planet",right:1,answered:1,of:10},{word:"private",right:0,answered:5},
    {word:"planet",right:6,answered:1},{word:"planet",right:0,answered:0}
  ]},memory);
  assert.deepEqual(result,[{english:"orbit",attempts:6,misses:2}]);
  assert.deepEqual(priorityWords(memory,{now}),[]);
  assert.equal(priorityWords(memory,{now,evidence:result})[0].english,"orbit");
  assert.deepEqual(priorityWords(memory,{now,evidence:result,exclude:["Orbit"]}),[]);
  assert.deepEqual(priorityWords(memory,{now,evidence:result,current:{bookId:"CPP2",unit:2}}),[]);
});
test("a short lesson and revision respect all five levels",()=>{
  for(const id of Object.keys(BANDS)){
    const steps=lessonSteps(id,unitWords("CPP2",4),[{english:"octopus"}],"guided");
    assert.equal(steps.reduce((n,[m])=>n+m,0),20);
    assert.match(steps[0][2],/octopus/);
    assert.match(steps[2][2],/word bank/);
    const spec={levelId:id,parts:[revisionTask(id,0),revisionTask(id,1)].map(task=>({...makePart("vocabulary",task,id),items:4}))};
    assert.ok(estimateMinutes(timeBox(spec,10))<=10);
    assert.equal(spec.parts.length,2);
  }
  assert.equal(dailyPlan("parallel",source,level).versions,2);
  assert.equal(dailyPlan("easier",source,level).difficulty,"easier");
  assert.equal(dailyPlan("homework",source,level).skills.includes("listening"),false);
});
test("sentence checks cover transfer, grammar, age, naturalness, meaning, context and distractors",()=>{
  for (const [s,k] of [["She don't play.","grammar"],["We discuss about the book.","transfer"],["I make a mistake and do a mistake.","collocation"],["My mortgage is due.","age"],["Despite the rain, we left.","level"],["I like the the cat.","fluency"]]){
    assert.ok(auditSentence(s,{levelId:level}).some(f=>f.kind===k),s);
  }
  assert.ok(auditSentence("Cloud.",{targets:["cloud"]}).some(f=>f.kind==="context"));
  assert.ok(auditSentence("I play.",{targets:["cat"]}).some(f=>f.kind==="meaning"));
  assert.ok(auditSentence("Take your umbrella.",{max:2}).some(f=>f.kind==="length"));
  assert.deepEqual(auditSentence("It is raining outside.",{levelId:level}),[]);
  assert.match(sentenceGuidance(level),/distractor/);
  const t={meta:{classProfile:level},sections:[{task:"V-MC",items:[{n:2,prompt:"Take a ____ to school.",answer:"pen",options:["pen","Pen!","book"]}]}]};
  assert.match(testAdvice(t).join(),/same answer/);
  t.sections[0].task="V-FIX";
  assert.deepEqual(testAdvice(t),[]);
});
test("three independent teacher ratings trigger support and repeat detection stays within the group",()=>{
  const docs=[1,2,3].map(id=>{
    const d=buildDictationDoc(dictationDefaults(level),{sentences:["My cat likes fish."]},[{english:"cat"}]);
    d.id=id; d.savedAt=before(1); d.meta.sentenceFeedback="hard";return d;
  });
  assert.equal(supportSignal(docs,level,1,0),true);
  assert.equal(supportSignal(docs,level,2,0),false);
  assert.equal(supportSignal([docs[0],docs[0],docs[1]],level,1,0),false);
  const seen=recentSentences(docs,level,1,0);
  assert.ok(auditSentence("My CAT likes fish!",{seen}).some(f=>f.kind==="variety"));
  assert.equal(recentSentences(docs,level,2,0).size,0);
  docs[1].meta.sentenceFeedback="right";
  assert.equal(supportSignal(docs,level,1,0),false);
});
test("art pack ships all 34 local drawings with no scripts or external references",()=>{
  const read=file=>readFileSync(new URL("../desktop/renderer/assets/teacher/"+file,import.meta.url),"utf8");
  const names=JSON.parse(read("manifest.json"));
  assert.equal(new Set(names).size,34);
  for(const n of names){
    const svg=read(n+".svg");
    assert.match(svg,/viewBox="0 0 320 320"/);
    assert.doesNotMatch(svg,/<script|href=|url\(['"]?http/i);
    if(n.startsWith("motion"))assert.match(svg,/prefers-reduced-motion:no-preference/);
    if(n.startsWith("lingo"))assert.match(svg,/lg-lid" visibility="hidden"/);
  }
});
