// Regenerate the standalone transparent SVG set from the app's original Lingo rig.
import { lingoSVG } from "../desktop/renderer/lesson/lingo-art.js";
import { mkdir, writeFile } from "node:fs/promises";
const root = new URL("../desktop/renderer/assets/teacher/", import.meta.url);
await mkdir(root, {recursive:true});
const ink="#302361", mint="#39d7b4", sun="#ffcc50", lilac="#ac94ff", pink="#ff8589", sky="#72d5ff", paper="#fffaf1";
const path = (d,fill="none",width=4,stroke=ink) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const dot = (x,y,r,fill=paper) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const card = (x,y,w,h,fill=paper,r=9) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const group = (s,t,cls="") => `<g transform="${t}" class="${cls}">${s}</g>`;
const star = (x,y,s=1,c=sun) => group(path("M0 -16 Q2 -2 14 0 Q2 2 0 16 Q-2 2 -14 0 Q-2 -2 0 -16Z",c,2.7),`translate(${x} ${y}) scale(${s})`);
const pen=group(path("M0 0 L0 -74 Q10 -86 20 -74 V0 L10 20Z",sun)+path("M0 -57H20V-74 Q10 -86 0 -74Z",pink)+path("M0 0H20L10 20Z",paper)+path("M6 12H14L10 20Z",ink,2)+path("M6 -49V-9","none",3,paper),"translate(115 99) rotate(33)");
const book=path("M10 44 Q44 34 80 54 Q116 34 150 44V129Q109 121 80 141 Q51 121 10 129Z",mint)+path("M18 30Q54 26 80 45Q106 26 142 30V116Q108 112 80 130Q52 112 18 116Z",paper)+path("M80 45V130 M31 54L62 61 M31 70L57 76 M99 83L126 76 M99 98L119 93")+path("M105 34V67L114 59L123 63V31",pink);
const page=card(32,23,92,118,lilac)+card(38,16,92,118)+path("M55 41H98M55 61H113M55 81H94M55 101H84");
const tick=path("M47 83L70 106L118 53","none",19,ink)+path("M47 83L70 106L118 53","none",11,mint);
const globe=dot(80,80,54,sky)+path("M37 47L66 52L71 67L55 83L63 97L84 98L80 111L65 120L62 131A54 54 0 0 1 37 47Z M96 29L88 49L110 70L130 62Q122 38 96 29Z",mint,3);
const arrows=path("M27 72A55 55 0 0 1 126 49 M133 88A55 55 0 0 1 34 111","none",11)+path("M100 54L132 60L135 28Z",mint)+path("M60 106L28 100L25 132Z",sun);
const cloud=path("M43 113C2 110 6 66 35 62C44 14 107 12 118 58C153 54 162 106 124 113Z",sky);
const audio=path("M27 94V73A53 53 0 0 1 133 73V94","none",12)+card(18,73,30,53,mint,13)+card(112,73,30,53,mint,13)+path("M63 88V108 M80 72V119 M97 86V104","none",7);
const lens=dot(68,67,48,sky)+dot(68,67,36,paper)+path("M102 102L137 137","none",23)+path("M102 102L137 137","none",14,pink)+path("M44 62Q47 47 62 44","none",6,sky);
const bulb=path("M58 107C58 90 37 90 37 61A43 43 0 1 1 123 61C123 89 102 91 102 107Z",sun)+path("M71 106L63 65L80 77L97 65L89 106")+card(59,106,42,26,mint)+path("M73 135Q80 146 87 135")+path("M53 51Q56 40 68 37","none",6,paper);
const compass=dot(80,80,62,sun)+dot(80,80,50,paper)+path("M54 119L68 68L106 41L92 92Z",pink)+path("M54 119L68 68L92 92Z",mint)+dot(80,80,7)+path("M80 31V39 M80 121V129 M31 80H39 M121 80H129");
const trophy=path("M51 47H16Q15 89 58 89 M109 47H144Q145 89 102 89","none",9)+path("M40 26H120Q120 97 88 101V119H106V135H54V119H72V101Q40 97 40 26Z",sun)+star(80,62,1.3,paper);
const cards=group(card(22,24,85,110,pink),"rotate(-15 65 79)")+group(card(51,25,85,110)+path("M72 105H114")+star(94,66,1.6,mint),"rotate(12 90 80)");
const speech=card(16,26,128,92,mint,26)+path("M45 115L38 141L76 115",mint)+[52,80,108].map(x=>dot(x,73,6,ink)).join("");
const target=dot(79,80,59,pink)+dot(79,80,41)+dot(79,80,21,pink)+path("M79 80L133 26","none",8)+path("M111 48V27L130 9L132 28L151 30L132 49Z",mint);
const controls=[41,80,119].map((y,i)=>path("M23 "+y+"H137","none",8)+dot([58,107,76][i],y,14,[mint,sun,pink][i])).join("");
const microscope=path("M46 136H132M73 132C154 118 130 57 97 59","none",15)+group(card(60,14,30,75,mint)+card(54,14,42,13,paper)+card(65,89,20,12,sun),"rotate(31 75 58)")+dot(95,65,13,sun)+path("M26 111H81","none",9);
const flag=path("M13 131L60 57L87 92L103 74L148 131Z",lilac)+path("M38 92L60 57L82 85L68 83L57 93L52 85Z",paper)+path("M60 57V13L109 26L60 41",pink)+dot(123,53,13,sun);
const pc=card(16,29,128,90,sky)+card(24,37,112,74,paper)+path("M67 119L62 134H98L93 119Z",mint);
const features={vocabulary:cards,sentence:speech+pen,worksheet:page+pen,test:page+group(tick,"translate(50 53) scale(.66)"),dictation:page+group(audio,"translate(54 55) scale(.67)"),listening:audio,adaptive:target,memory:book+star(107,33,1.4),revision:arrows+group(book,"translate(41 40) scale(.49)"),preferences:controls,sync:cloud+group(arrows,"translate(39 52) scale(.55)"),quality:page+group(lens,"translate(43 37) scale(.75)")};
const classes={a:lens+star(68,68,1.1),b:compass,c:microscope,d:book+group(bulb,"translate(47 -8) scale(.46)"),e:flag};
const poses={welcome:speech,thinking:bulb,writing:features.worksheet,reading:book,checking:features.quality,listening:audio,celebrating:trophy,suggesting:target,remembering:features.memory,offline:cloud+path("M33 26L130 129","none",12),syncing:features.sync,helping:compass};
const anim=`<style>@media(prefers-reduced-motion:no-preference){
.lg-blink{visibility:visible;transform-origin:center;transform-box:fill-box;animation:blink 4.2s ease-in-out infinite}
@keyframes blink{0%,43%,49%,100%{transform:scaleY(0)}46%{transform:scaleY(1)}}
.lg-head-idle{transform-origin:120px 165px;animation:nod 3s ease-in-out infinite}
@keyframes nod{50%{transform:rotate(-4deg) translateY(3px)}}
.trace{stroke-dasharray:1;animation:draw 2.4s ease-in-out infinite}
@keyframes draw{0%,65%,100%{stroke-dashoffset:0}70%{stroke-dashoffset:1}}
.turn{transform-origin:80px 80px;animation:spin 4s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.leaf{transform-origin:80px 95px;animation:open 3s ease-in-out infinite}
@keyframes open{0%,100%{transform:scaleX(1)}48%{transform:scaleX(.04) skewY(-12deg)}68%{transform:scaleX(-1)}}
.nib{animation:write 2.4s linear infinite}
@keyframes write{0%,65%,100%{transform:translate(0,0)}70%{transform:translate(-61px,-78px)}78%{transform:translate(-3px,-78px)}80%{transform:translate(-61px,-56px)}88%{transform:translate(-3px,-56px)}90%{transform:translate(-61px,-34px)}96%{transform:translate(-9px,-34px)}}
}</style>`;
const line=d=>path(d).replace("<path",'<path class="trace" pathLength="1"');
const motions={writing:card(32,18,96,123)+line("M51 43H109M51 65H109M51 87H103M51 109H80")+group(pen,"","nib"),book:book+group(path("M80 45Q106 26 142 30V116Q108 112 80 130Z",paper)+path("M97 60L124 53M97 80L116 75"),"","leaf"),sync:group(pc,"translate(-3 56) scale(.55)")+group(pc,"translate(75 56) scale(.55)")+group(group(arrows,"","turn"),"translate(38 3) scale(.53)"),check:dot(80,80,59,mint)+line("M46 79L71 106L116 55").replace('stroke-width="4"','stroke-width="12"')};
const names=[];
async function save(name,inner,motion=false) {
  inner=inner.replace(/class="lg-(lid-low|lid|blink)"/g,'class="lg-$1" visibility="hidden"')
    .replaceAll('class="lg-look"', 'class="lg-look" transform="translate(4 3)"')
    .replaceAll('height="280" fill=', 'height="280" overflow="visible" fill=');
  if(name==="lingo-celebrating") inner=inner.replaceAll('class="lg-eye-open"', 'class="lg-eye-open" visibility="hidden"').replaceAll('opacity="0"/>','opacity="1"/>');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">${motion?anim:""}<g fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>`;
  await writeFile(new URL(name+".svg",root),svg.replace(/[ \t]+$/gm,""));
  names.push(name);
}
for (const [prefix,set] of Object.entries({feature:features,class:classes,motion:motions})) {
  for (const [i,[name,art]] of Object.entries(set).entries()) {
    const hue=prefix==="class" ? ["#0d9488","#2563eb","#6d28d9","#d97706","#e11d48"][i] : [mint,sun,sky,lilac,pink][i%5];
    const bg=`<circle cx="160" cy="158" r="127" fill="${hue}" opacity=".21" stroke="none"/><ellipse cx="160" cy="286" rx="90" ry="10" fill="${ink}" opacity=".1" stroke="none"/>`;
    await save(prefix+"-"+name,bg+star(45,76,1.2)+star(270,238,.9,hue)+group(art,"translate(28 25) scale(1.65)"),prefix==="motion");
  }
}
for (const [i,[name,art]] of Object.entries(poses).entries()) {
  const tilt=[-6,9,6,8,7,-4,-9,4,8,-6,5,-8][i];
  const owl=lingoSVG().replace("<svg ", '<svg width="240" height="280" fill="black" stroke="none" ').replace('class="lg-head-idle"',`class="lg-head-idle" transform="rotate(${tilt} 120 165)"`).replace('class="lg-wing lg-wing-l"',`class="lg-wing lg-wing-l" transform="rotate(${[0,6,11].includes(i)?55:15} 60 185)"`);
  await save("lingo-"+name,group(owl,"translate(22 17)")+star(272,75,1.15)+star(251,109,.62,mint)+group(art,"translate(168 163) scale(.89)"));
}
await save("motion-thinking",group(lingoSVG().replace("<svg ", '<svg width="240" height="280" fill="black" stroke="none" '),"translate(10 25)")+group(bulb,"translate(214 10) scale(.62)"),true);
await writeFile(new URL("manifest.json",root),JSON.stringify(names,null,2)+"\n");
