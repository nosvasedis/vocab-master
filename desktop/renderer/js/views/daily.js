import { openMade } from "../made.js";
import { CPP_BOOKS, getAllSavedSessions } from "../../app.js";
import { groupFor, teachingFor, BANDS } from "../../studio/teaching.js";
import { unitWords } from "../../studio/unit-context.js";
import { latestMaterial, routine, priorityWords, dailyPlan, gameEvidence, lessonSteps } from "../../studio/daily-teaching.js";
import { listResults } from "../../arcade/results.js";
import { esc, openDialog, toast } from "../ui.js";
import { classMemoryFor, classMemoryOn, askClassMemory, recentDocs, loadLessonJson, setClassMemory } from "./studio-common.js";

const choices = (entries,value) => entries.map(([k,label])=>`<option value="${esc(k)}" ${String(k)===String(value)?"selected":""}>${esc(label)}</option>`).join("");
const buttons = [
  ["lesson","Prepare today’s lesson","feature-worksheet"],["revision","10-minute revision","feature-revision"],
  ["continue","Continue where we stopped","feature-memory"],["easier","Make this easier","feature-adaptive"],
  ["parallel","Parallel test · A/B","feature-test"],["homework","Prepare homework","feature-sentence"],
  ["difficult","Review difficult words","feature-quality"]
];

export function openDaily(context, accept, resume) {
  const selector=(id,label,options)=>`<label class="field"><span class="label">${label}</span><select class="select" data-daily-field="${id}">${options}</select></label>`;
  openDialog({title:"Today’s teaching",subtitle:"Choose a starting point. You can edit the plan before generation.",iconName:"sparkles",
    body:`<div class="teaching-fields">
    ${selector("level","Class and active group",choices(Object.keys(BANDS).map(id=>[id,id[0]+" Senior · Group "+groupFor(id)]),context.level))}
    ${selector("book","Book",choices(Object.keys(CPP_BOOKS).map(id=>[id,"Primary Path "+id.slice(-1)]),context.bookId))}
    ${selector("unit","Starting unit",choices(Array.from({length:9},(_,i)=>[i+1,"Unit "+(i+1)]),context.unit))}
    </div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(182px,1fr));gap:8px;margin-top:16px">
    ${buttons.map(([id,label,asset])=>`<button class="btn btn-secondary btn-sm" type="button" style="justify-content:flex-start;white-space:normal;height:auto;padding:8px" data-daily="${id}"><img width="34" height="34" alt="" src="assets/teacher/${asset}.svg">${label}</button>`).join("")}</div>
    <div data-routine></div><p class="hint" data-explain></p><button class="btn btn-ghost btn-sm" type="button" data-memory></button>`,
    onMount(root,close){
      const read=k=>root.querySelector('[data-daily-field="'+k+'"]').value;
      let habit;
      const latest=level=>latestMaterial(recentDocs(),getAllSavedSessions()||[],level,groupFor(level));
      const memoryButton=root.querySelector("[data-memory]");
      memoryButton.onclick=async()=>{
        if(classMemoryOn()) setClassMemory(false);
        else await askClassMemory();
        update();
      };
      const update=()=>{
        memoryButton.textContent=classMemoryOn()?"Turn off class memory":"Turn on class memory";
        const level=read("level");
        habit=classMemoryOn()?routine(recentDocs(),level,groupFor(level)):null;
        const last=resume(level);
        const resumeButton=root.querySelector("[data-daily=continue]");
        const saved=latest(level);
        resumeButton.disabled=!last && !saved;
        resumeButton.title=saved?"Open latest saved "+saved.kind:last?"Last assistant plan · PP"+last.source.bookId.slice(-1)+" Unit "+last.source.units.join(", "):"Use the assistant to prepare a unit first.";
        root.querySelector("[data-routine]").innerHTML=habit?`<button class="btn btn-primary btn-sm" type="button" data-daily="usual">Use my usual test · ${habit.tasks.length} parts${habit.minutes?" · ~"+habit.minutes+" min":""}</button>`:"";
        root.querySelector("[data-explain]").textContent=habit?"Based on "+habit.samples+" saved tests for this group. Your current plan stays editable.":"When class memory is on, a recurring format appears after at least three similar saved tests.";
      };
      root.addEventListener("change",update); update();
      root.addEventListener("click",async e=>{
        const b=e.target.closest("[data-daily]");
        if(!b) return;
        const action=b.dataset.daily, level=read("level"), bookId=read("book"), unit=Number(read("unit"));
        const source={kind:"unit", bookId, units:[unit]};
        const title=level[0]+" Senior · Group "+groupFor(level)+" · PP"+bookId.slice(-1)+" Unit "+unit;
        const current={bookId,unit};
        if(action==="continue"){
          const saved=latest(level);
          if(saved){close();await openMade(saved.kind,saved.id);return;}
          const previous=resume(level);
          if(!previous){toast("Open a unit plan in the assistant first for this group.","info");return;}
          close();accept(previous,"Continue the last format for "+level[0]+" Senior");return;
        }
        if(action==="lesson"){
          const review=classMemoryOn()?priorityWords(classMemoryFor(level),{current,limit:3}):[];
          const lessons=await Promise.all(["BQ","A","B"].map(s=>loadLessonJson(bookId+"/U"+unit+"-"+s+".json")));
          if(!root.isConnected || read("level")!==level || read("book")!==bookId || Number(read("unit"))!==unit) return;
          const focus=new Set(lessons.flatMap(l=>l?.focusWords||[]).map(w=>String(w.english).toLowerCase()));
          const words=unitWords(bookId,unit,["BQ","A","B"]).sort((a,b)=>Number(focus.has(b.english.toLowerCase()))-Number(focus.has(a.english.toLowerCase())));
          const steps=lessonSteps(level,words,review,teachingFor(level).support);
          if(!steps.length){toast("No words found for this unit.","warn");return;}
          openDialog({title:"20-minute lesson",subtitle:title,
            body:steps.map(([minutes,label,task])=>`<h4>${minutes} min · ${esc(label)}</h4><p>${esc(task)}</p>`).join(""),
            foot:'<button class="btn btn-secondary" data-close>Back</button><button class="btn btn-primary" data-copy>Copy lesson</button>',
            onMount(panel){panel.querySelector("[data-copy]").onclick=async()=>{
              try{await navigator.clipboard.writeText([title,...steps.map(s=>s.join(" · "))].join("\n"));toast("Lesson copied.","ok");}
              catch{toast("Select the lesson text to copy it on this device.","info");}
            };}
          });return;
        }
        if(action==="difficult"){
          if(!await askClassMemory()) return;
          const memory=classMemoryFor(level);
          if(!memory.words.size){toast("Save material for this group first.","info");return;}
          reviewDialog(memory,level,source,title,plan=>{close();accept(plan,title+" · Review");});return;
        }
        const plan=dailyPlan(action,source,level,habit);
        if (action==="revision" && !classMemoryOn() && !await askClassMemory()) plan.review=false;
        close();accept(plan,b.textContent.trim());
      });
    }
  });
}

// Result records stay on this PC. The teacher explicitly links a session to this plan only.
function reviewDialog(memory,level,source,title,accept){
  const games=listResults().filter(r=>Date.parse(r.date)>=memory.since && gameEvidence(r,memory).length);
  const tests=recentDocs("test").filter(d=>d.meta?.classProfile===level && (d.meta.teachingGroup||1)===groupFor(level) && Date.parse(d.savedAt)>=memory.since);
  const labels=[["","Due words only"],...games.map((r,i)=>["g"+i,"Game · "+new Date(r.date).toLocaleString()]),...tests.map((d,i)=>["t"+i,"Test · "+new Date(d.savedAt).toLocaleString()])];
  openDialog({title:"Review difficult words",subtitle:title,body:`<p class="hint">Only link a game that belongs to this group. For a test, tick words the class missed. Only the selected words go into your plan.</p>
    <select class="select" aria-label="Review source" data-evidence>${choices(labels,"")}</select><div data-candidates></div>`,
    foot:'<button class="btn btn-secondary" data-close>Back</button><button class="btn btn-primary" data-apply>Use selected words</button>',
    onMount(panel,close){
      const select=panel.querySelector("[data-evidence]"), list=panel.querySelector("[data-candidates]");
      let words;
      const draw=()=>{
        const id=select.value, i=Number(id.slice(1)), test=id.startsWith("t");
        const evidence=id.startsWith("g")?gameEvidence(games[i],memory):[];
        words=test?(tests[i].focusWords||[]).filter(w=>w.english).map(w=>({...w,why:"On the test word list"})):priorityWords(memory,{evidence,limit:20});
        list.innerHTML=words.map((w,j)=>`<label style="display:block;margin:10px 0"><input type="checkbox" value="${j}" ${!test&&j<8?"checked":""}> <b>${esc(w.english)}</b> · ${esc(w.why)}</label>`).join("") || '<p class="hint">No words due. You can select a saved test above.</p>';
      };
      select.onchange=draw;draw();
      panel.querySelector("[data-apply]").onclick=()=>{
        const picked=[...list.querySelectorAll("input:checked")].map(el=>words[Number(el.value)]);
        if(picked.length<3){toast("Select at least three words.","warn");return;}
        const plan=dailyPlan("revision",source,level);
        plan.review=false;
        plan.skills=["vocabulary"];
        plan.items=Math.min(8,picked.length);
        plan.vocab={mode:"pick",only:picked.map(w=>w.english),sections:["BQ","A","B","WB"]};
        plan.words=picked.filter(w=>!unitWords(source.bookId,source.units[0],plan.vocab.sections).some(u=>u.english.toLowerCase()===w.english.toLowerCase())).map(({english,greek})=>({english,greek}));
        plan.vocab.only=plan.vocab.only.filter(w=>!plan.words.some(o=>o.english===w));
        close();accept(plan);
      };
    }
  });
}
