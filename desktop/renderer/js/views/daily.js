import { openMade } from "../made.js";
import { actions } from "../actions.js";
import { CPP_BOOKS, getAllSavedSessions } from "../../app.js";
import { groupFor, teachingFor, BANDS } from "../../studio/teaching.js";
import { unitWords } from "../../studio/unit-context.js";
import { latestMaterial, routine, priorityWords, dailyPlan, gameEvidence, lessonSteps } from "../../studio/daily-teaching.js";
import { listResults } from "../../arcade/results.js";
import { esc, icon, openDialog, toast } from "../ui.js";
import { art, classArtFile } from "../teacher-art.js";
import { LEVEL_COLORS } from "../state.js";
import { classMemoryFor, classMemoryOn, askClassMemory, recentDocs, loadLessonJson, setClassMemory } from "./studio-common.js";

const choices = (entries,value) => entries.map(([k,label])=>`<option value="${esc(k)}" ${String(k)===String(value)?"selected":""}>${esc(label)}</option>`).join("");
// [action, label, asset, what it gives, time hint]. Times are estimates; nothing is generated until Create.
const buttons = [
  ["lesson","Prepare today’s lesson","feature-worksheet","Recall, model, pair work, exit check","20 min plan · no AI"],
  ["revision","10-minute revision","feature-revision","A short quiz on this unit and due words","~10 min"],
  ["continue","Continue where we stopped","feature-memory","Opens this group’s latest saved work","Saved work"],
  ["easier","Make this easier","feature-adaptive","A gentler quiz: vocabulary and reading","Gentler"],
  ["parallel","Parallel test · A/B","feature-test","Two equal versions for neighbours","Full test"],
  ["homework","Prepare homework","feature-sentence","Five vocabulary and grammar items","Take-home"],
  ["difficult","Review difficult words","feature-quality","You choose which words come back","You pick"],
  ["practice","Practice game","feature-vocabulary","This unit’s words and the due ones, played in the app","Free · plays now"],
];

export function openDaily(context, accept, resume) {
  const selector=(id,label,options)=>`<label class="field"><span class="label">${label}</span><select class="select" data-daily-field="${id}">${options}</select></label>`;
  openDialog({title:"Today’s teaching",subtitle:"Choose a starting point. You can edit the plan before generation.",iconName:"sparkles",
    size:"daily",
    body:`<div class="dt">
    <div class="dt-classes" role="radiogroup" aria-label="Class">${Object.keys(BANDS).map(id=>`<button type="button" role="radio" class="dt-class" data-dt-level="${id}" aria-checked="false" style="--lvl:${LEVEL_COLORS[id]}">${art(classArtFile(id),{size:40})}<b>${id[0]} Senior</b><small>Group ${groupFor(id)}</small></button>`).join("")}</div>
    <div class="dt-where">
      <span class="dt-hidden">${selector("level","Class and active group",choices(Object.keys(BANDS).map(id=>[id,id[0]+" Senior · Group "+groupFor(id)]),context.level || "A_SENIOR"))}</span>
      ${selector("book","Book",choices(Object.keys(CPP_BOOKS).map(id=>[id,"Primary Path "+id.slice(-1)]),context.bookId))}
      ${selector("unit","Unit",choices(Array.from({length:9},(_,i)=>[i+1,"Unit "+(i+1)]),context.unit))}
      <p class="dt-group-note">Change the active group in <b>Settings → My classes</b>.</p>
    </div>
    <div data-routine></div>
    <div class="dt-actions">${buttons.map(([id,label,asset,what,time])=>`<button class="dt-act" type="button" data-daily="${id}">${art(asset,{size:40})}<span class="dt-act-t"><b>${esc(label)}</b><small>${esc(what)}</small></span><span class="dt-time">${esc(time)}</span></button>`).join("")}</div>
    <div class="dt-memory">${art("feature-memory",{size:28})}<span class="dt-memory-t"><b data-memory-state></b><small data-explain></small></span><button class="btn btn-secondary btn-sm" type="button" data-memory></button></div>
    <p class="dt-fine">Every shortcut opens an editable plan first. Nothing is written by the AI until you press <b>Create it now</b>.</p>
    </div>`,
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
      const levelSelect=root.querySelector('[data-daily-field="level"]');
      const cards=[...root.querySelectorAll("[data-dt-level]")];
      const pickLevel=(id,focus)=>{levelSelect.value=id;levelSelect.dispatchEvent(new Event("change",{bubbles:true}));if(focus)cards.find(c=>c.dataset.dtLevel===id)?.focus();};
      root.querySelector(".dt-classes").addEventListener("click",e=>{const c=e.target.closest("[data-dt-level]");if(c)pickLevel(c.dataset.dtLevel);});
      root.querySelector(".dt-classes").addEventListener("keydown",e=>{
        const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key]; if(!d) return; e.preventDefault();
        const f=cards.indexOf(document.activeElement); const i=f>=0?f:cards.findIndex(c=>c.dataset.dtLevel===read("level")); pickLevel(cards[(i+d+cards.length)%cards.length].dataset.dtLevel,true);
      });
      const update=()=>{
        memoryButton.textContent=classMemoryOn()?"Turn off":"Turn on";
        root.querySelector("[data-memory-state]").textContent=classMemoryOn()?"Class memory is on":"Class memory is off";
        const level=read("level");
        for(const c of cards){const on=c.dataset.dtLevel===level;c.setAttribute("aria-checked",String(on));c.tabIndex=on?0:-1;}
        habit=classMemoryOn()?routine(recentDocs(),level,groupFor(level)):null;
        const last=resume(level);
        const resumeButton=root.querySelector("[data-daily=continue]");
        const saved=latest(level);
        resumeButton.disabled=!last && !saved;
        resumeButton.title=saved?"Open latest saved "+saved.kind:last?"Last assistant plan · PP"+last.source.bookId.slice(-1)+" Unit "+last.source.units.join(", "):"Use the assistant to prepare a unit first.";
        resumeButton.querySelector("small").textContent=saved?"Opens your latest saved "+saved.kind+" for this group":last?"Reuses your last plan · PP"+last.source.bookId.slice(-1)+" Unit "+last.source.units.join(", "):"Nothing saved for this group yet";
        root.querySelector("[data-routine]").innerHTML=habit?`<div class="dt-usual">${art("lingo-suggesting",{size:56})}<span class="dt-usual-t"><small>Suggested for this group</small><b>Your usual test · ${habit.tasks.length} parts${habit.minutes?" · ~"+habit.minutes+" min":""}</b><span>Why: your last ${habit.samples} saved tests used this format. You can change everything.</span></span><button class="btn btn-primary btn-sm" type="button" data-daily="usual">Use it${icon("arrow-right","i-xs")}</button></div>`:"";
        root.querySelector("[data-explain]").textContent=classMemoryOn()?"Uses only your saved work for this group to suggest review words and your usual format.":"Turn it on to get review words and your usual test format. Only your own saved work is read.";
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
          openDialog({title:"20-minute lesson",subtitle:title,size:"daily",
            body:`<div class="dt-lesson">${art("lingo-reading",{size:72,cls:"dt-lesson-art"})}<ol class="dt-steps">${steps.map(([minutes,label,task])=>`<li><span class="dt-min">${minutes} min</span><div><b>${esc(label)}</b><p>${esc(task)}</p></div></li>`).join("")}</ol><p class="dt-fine">Times are estimates. Planned locally from the unit’s focus words; no AI was used.</p></div>`,
            foot:'<button class="btn btn-secondary" data-close>Back</button><button class="btn btn-primary" data-copy>Copy lesson</button>',
            onMount(panel){panel.querySelector("[data-copy]").onclick=async()=>{
              try{await navigator.clipboard.writeText([title,...steps.map(s=>s.join(" · "))].join("\n"));toast("Lesson copied.","ok");}
              catch{toast("Select the lesson text to copy it on this device.","info");}
            };}
          });return;
        }
        if(action==="practice"){
          // Free and local: the unit's key words, plus the words this group is due to review (class memory, when on).
          const review=classMemoryOn()?priorityWords(classMemoryFor(level),{current,limit:6}).map(w=>({english:w.english,greek:w.greek||""})):[];
          close();
          actions.startPractice?.({levelId:level,source:{kind:"unit",bookId,units:[unit],focusMode:"key"},words:review,title:"PP"+bookId.slice(-1)+" Unit "+unit+(review.length?" + review":"")});
          if(review.length) toast(review.length+" words due for review were added: "+review.map(w=>w.english).join(", ")+".","ok",{ms:4200});
          return;
        }
        if(action==="difficult"){
          if(!await askClassMemory()) return;
          const memory=classMemoryFor(level);
          if(!memory.words.size){toast("Save material for this group first.","info");return;}
          reviewDialog(memory,level,source,title,plan=>{close();accept(plan,title+" · Review");});return;
        }
        const plan=dailyPlan(action,source,level,habit);
        if (action==="revision" && !classMemoryOn() && !await askClassMemory()) plan.review=false;
        close();accept(plan,action==="usual"?"Use my usual test":(b.querySelector("b")||b).textContent.trim());
      });
    }
  });
}

// Result records stay on this PC. The teacher explicitly links a session to this plan only.
function reviewDialog(memory,level,source,title,accept){
  const games=listResults().filter(r=>Date.parse(r.date)>=memory.since && gameEvidence(r,memory).length);
  const tests=recentDocs("test").filter(d=>d.meta?.classProfile===level && (d.meta.teachingGroup||1)===groupFor(level) && Date.parse(d.savedAt)>=memory.since);
  const labels=[["","Due words only"],...games.map((r,i)=>["g"+i,"Game · "+new Date(r.date).toLocaleString()]),...tests.map((d,i)=>["t"+i,"Test · "+new Date(d.savedAt).toLocaleString()])];
  openDialog({title:"Review difficult words",subtitle:title,size:"daily",body:`<div class="dt-review-head">${art("lingo-remembering",{size:64})}<p>Choose where the words come from. Link a game only if it was played by <b>this group</b>. For a test, tick the words the class missed. Only the words you select go into the plan — no names or scores leave this computer.</p></div>
    <label class="field"><span class="label">Words from</span><select class="select" aria-label="Review source" data-evidence>${choices(labels,"")}</select></label><div class="dt-words" data-candidates></div>`,
    foot:'<button class="btn btn-secondary" data-close>Back</button><button class="btn btn-primary" data-apply>Use selected words</button>',
    onMount(panel,close){
      const select=panel.querySelector("[data-evidence]"), list=panel.querySelector("[data-candidates]");
      let words;
      const draw=()=>{
        const id=select.value, i=Number(id.slice(1)), test=id.startsWith("t");
        const evidence=id.startsWith("g")?gameEvidence(games[i],memory):[];
        words=test?(tests[i].focusWords||[]).filter(w=>w.english).map(w=>({...w,why:"On the test word list"})):priorityWords(memory,{evidence,limit:20});
        list.innerHTML=words.map((w,j)=>`<label class="dt-word"><input type="checkbox" value="${j}" ${!test&&j<8?"checked":""}><span><b>${esc(w.english)}</b><small>${esc(w.why)}</small></span></label>`).join("") || `<div class="dt-empty">${art("feature-revision",{size:40})}<p>No words are due for this group yet. Pick a saved test or game above, or come back after more lessons.</p></div>`;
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
