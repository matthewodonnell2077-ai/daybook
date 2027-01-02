'use strict';
/* Lift Log. Training data comes from the signed-in person's own account. Keep personal data out of this folder: the repository is public. */
{
const $=i=>document.getElementById(i),esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const iso=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const D=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)},add=(s,n)=>{const d=D(s);d.setDate(d.getDate()+n);return iso(d)};
const gap=(a,b)=>Math.round((D(b)-D(a))/864e5),fd=(s,y)=>D(s).toLocaleDateString('en-AU',{weekday:y?undefined:'short',day:'numeric',month:'short',year:y?'2-digit':undefined});
const nf=(v,d=0)=>Number(v).toLocaleString('en-AU',{maximumFractionDigits:d}),mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
/* Metric registry: add a line here and it works in Health, Compare and the paste box. agg = how same-day readings combine; lag = days before a session to look. */
const M={
 sleep:{n:'Sleep',u:'h',d:1,agg:'sum',lag:0,say:'night before'},hrv:{n:'HRV',u:'ms',agg:'avg',lag:1,say:'day before'},rhr:{n:'Resting heart rate',u:'bpm',agg:'avg',lag:1,say:'day before'},
 weight:{n:'Bodyweight',u:'kg',d:1,agg:'avg'},fat:{n:'Body fat',u:'%',d:1,agg:'avg'},vo2:{n:'VO2 max',u:'',d:1,agg:'avg'},resp:{n:'Breathing rate',u:'/min',d:1,agg:'avg',lag:1,say:'day before'},
 steps:{n:'Steps',u:'',agg:'sum',lag:1,say:'day before'},move:{n:'Active energy',u:'kJ',agg:'sum',lag:1,say:'day before'},
 out:{n:'Other training',u:'min',agg:'sum',lag:1,say:'day before'},walkhr:{n:'Walking heart rate',u:'bpm',agg:'avg',lag:1,say:'day before'},
 exmin:{n:'Exercise minutes',u:'min',agg:'sum'},stand:{n:'Stand hours',u:'h',agg:'sum'},dist:{n:'Distance on foot',u:'km',d:1,agg:'sum'},recov:{n:'Heart rate recovery',u:'bpm',agg:'avg'},
 kj:{n:'Energy eaten',u:'kJ',agg:'sum',lag:1,say:'day before',food:1},protein:{n:'Protein',u:'g',agg:'sum',lag:1,say:'day before',food:1},carbs:{n:'Carbs',u:'g',agg:'sum',lag:1,say:'day before',food:1},fats:{n:'Fat eaten',u:'g',agg:'sum',lag:1,say:'day before',food:1},
 satfat:{n:'Saturated fat',u:'g',d:1,agg:'sum',food:1},mono:{n:'Monounsaturated fat',u:'g',d:1,agg:'sum',food:1},poly:{n:'Polyunsaturated fat',u:'g',d:1,agg:'sum',food:1},sugar:{n:'Sugar',u:'g',agg:'sum',food:1},sodium:{n:'Sodium',u:'mg',agg:'sum',food:1},potassium:{n:'Potassium',u:'mg',agg:'sum',food:1},magnesium:{n:'Magnesium',u:'mg',agg:'sum',food:1},
 fibre:{n:'Fibre',u:'g',agg:'sum',lag:1,say:'day before',food:1},water:{n:'Water',u:'mL',agg:'sum',lag:1,say:'day before',food:1},alcohol:{n:'Alcohol',u:'mL',agg:'sum',lag:1,say:'day before',food:1}};
const GR={Presses:['bench','ohp','incline','hammer','sachest','sashoulder','satri','tri2','dips','chestp2'],Legs:['squat','dead','lyingcurl','seatedcurl','legpress','pendulum','hack','seatedcalf','standcalf'],Back:['tbar','pulldown','sarow','preacher','sacurl','reardelt'],Everything:null};
const ME={shoulders:'Shoulders',bicep:'Bicep',waist:'Waist',hips:'Hips'};
const LS={get(k){try{return JSON.parse(localStorage.getItem('ll_'+k))}catch{return null}},set(k,v){try{localStorage.setItem('ll_'+k,JSON.stringify(v))}catch{}}};
let db=null,prog=LS.get('prog'),hist=[],sess=[],meas=[],hdocs={},H={},tab='train',draft=LS.get('draft'),sel=null,nexts=null,shown=12,tEnd=0,tInt,beeped=true,ac;
let feed=LS.get('feed')||{},signals=LS.get('sig')||[],wk=LS.get('wk')||[],gym={},other=[],lview='gym',lift='bench',lmode='e1',hgrp='body',hmet='sleep',hrange=90,grp='Presses',cmet=null,started={};
const all=()=>[...hist,...sess].sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.saved||0)-(a.saved||0));
const say=(t,keep)=>{$('msg').hidden=!t;$('msg').textContent=t||'';clearTimeout(say.t);if(t&&!keep)say.t=setTimeout(()=>$('msg').hidden=true,6000)};
const defs=()=>{const o={};if(prog)for(const d of prog.order)for(const e of prog.days[d])o[e.k]=e;return o};
const snap=(k,f)=>{for(const s of sess)for(const e of s.ex)if(e.k===k&&e[f])return e[f]};
const nameOf=k=>defs()[k]?.name||prog?.others?.[k]||snap(k,'n')||k;
/* Presses, Legs or Back: the program can say so with g, otherwise the known list, otherwise the name decides */
const groupOf=(k,e)=>e?.g||defs()[k]?.g||Object.keys(GR).find(g=>GR[g]?.includes(k))||(n=>/crunch|sit.?up|plank|\babs?\b|core|twist/i.test(n)?null:/squat|\bleg|lunge|deadlift|\bhip|glute|hamstring|quad|calf|calves|step.?up|nordic/i.test(n)?'Legs':/row|pull|chin|\blats?\b|curl|rear|shrug|face/i.test(n)?'Back':/press|bench|dip|fly|push|tricep|raise|shoulder|skull|pec/i.test(n)?'Presses':null)(e?.n||nameOf(k));
/* What to lift today. An exercise has sets and reps (one number, or a list such as [12,10,8,6]) and optionally off, a weight change per set.
   With plan it follows the day's week: [{sets,reps,pct}] where pct (one number or a list) is of prog.max, rounded down to e.round. */
const wkOf=d=>prog.week?.[d]||1,weeks=d=>Math.max(0,...(prog.days[d]||[]).map(e=>e.plan?.length||0));
const pctKg=(e,p)=>{const o=e.round||2.5;return+(Math.floor((prog.max?.[e.m||e.k]||0)*p/100/o+1e-6)*o).toFixed(2)};
function tgt(e,w){
 const p=e.plan?.[Math.min(w||draft?.wk||wkOf(draft?.day),e.plan.length)-1],reps=p?.reps??e.reps,n=p?.sets??(Array.isArray(reps)?reps.length:e.sets);
 const R=Array.from({length:n},(_,i)=>Array.isArray(reps)?reps[Math.min(i,reps.length-1)]:reps),P=p?.pct==null?null:[].concat(p.pct),off=p?.off||e.off||[];
 const calc=P?R.map((_,i)=>pctKg(e,P[Math.min(i,P.length-1)])):null,plain=p?.kg??calc?.[0]??e.kg??0,base=p&&!w?e.kg??plain:p?plain:e.kg??0;
 return{n,R,base,K:R.map((_,i)=>+(base+(calc?calc[i]-calc[0]:off[i]||0)).toFixed(2))};
}
const same=a=>a.every(x=>x===a[0]);
/* writes run one at a time */
let q=Promise.resolve();const put=f=>{const p=q.then(f);q=p.catch(()=>{});return p};

/* ---- train ---- */
const nextDay=()=>{const o=prog.order;const l=all().find(s=>o.includes(s.day)&&s.prog===prog.name);return l?o[(o.indexOf(l.day)+1)%o.length]:o[0]};
const mk=day=>({day,ex:{},kg:{},note:'',ts:0});
const has=()=>draft&&Object.values(draft.ex).some(a=>a.some(Boolean));
let dt;const keep=()=>{draft.ts=Date.now();LS.set('draft',draft);clearTimeout(dt);dt=setTimeout(()=>{if(db){const c=JSON.parse(JSON.stringify(draft));put(()=>db.doc('draft/current').set(c)).catch(()=>{})}},900)};
function last(k){for(const s of all()){if(draft?.id===s.id)continue;const e=s.ex.find(e=>e.k===k);if(e?.sets.length)return{s,e}}}
const fs=sets=>{const o=[];for(const[k,r]of sets){const l=o.at(-1);l&&l[0]===k?l[1].push(r):o.push([k,[r]])}return o.map(([k,r])=>(k?nf(k,1)+' × ':'')+r.join(', ')).join(' · ')};
function head(){
 const ci={Push:0,Pull:1,Legs:2}[draft?.day]??Math.max(0,prog?.order.indexOf(draft?.day)??0)%4;document.body.className='c'+ci;const T={train:draft?.day||'Lift Log',lifts:'Lifts',health:'Health',compare:'Health against lifts'};$('ttl').textContent=T[tab];
 const s=$('sub');if(tab==='train'&&prog&&draft){const l=all().find(x=>x.day===draft.day&&x.prog===prog.name),w=weeks(draft.day)?`, week ${Math.min(wkOf(draft.day),weeks(draft.day))} of ${weeks(draft.day)}`:'';s.textContent=draft.id?'Editing '+fd(draft.date):`${prog.name}${w}. `+(l?`Last ${draft.day} ${fd(l.date)}`:`First ${draft.day} session`)}
 else s.textContent={lifts:all().length+' sessions logged since May 2026',health:latest(),compare:'Does recovery show up in the reps?'}[tab]||'';
 $('seg').hidden=tab!=='train'||!prog||!!draft?.id;if(prog)$('seg').innerHTML=prog.order.map(d=>`<button data-d="${esc(d)}" aria-pressed="${d===draft?.day}">${esc(d)}</button>`).join('');
}
const latest=()=>{const k=Object.keys(H).sort().at(-1);return k?'Latest reading '+fd(k):'No readings yet'};
const list=()=>draft.def||prog.days[draft.day];
function train(){
 if(!prog)return;if(!draft||!draft.def&&!prog.days[draft.day])draft=mk(nextDay());head();
 $('exs').innerHTML=list().map(e=>card(e)).join('');if($('note')!==document.activeElement)$('note').value=draft.note||'';
}
const kgOf=e=>draft.kg[e.k]??tgt(e).K[0],kgAt=(e,i)=>{const K=tgt(e).K;return Math.max(0,+(kgOf(e)+K[Math.min(i,K.length-1)]-K[0]).toFixed(2))},repAt=(e,i)=>{const R=tgt(e).R;return R[Math.min(i,R.length-1)]};
function card(e){
 const a=draft.ex[e.k]||[],T=tgt(e),n=Math.max(T.n,a.length),l=last(e.k),bw=!e.step,vary=!same(T.K);
 let h=`<div class="ex" id="x_${esc(e.k)}"><div class="row" style="align-items:flex-start;flex-wrap:nowrap"><h3>${esc(e.name)}</h3>${bw?'<div class="n kg">BW</div>':`<button class="n kg" data-w="${esc(e.k)}" aria-label="Change weight for ${esc(e.name)}">${!kgOf(e)&&/added/.test(e.unit)?'BW':nf(kgOf(e),1)+`<small>${esc(e.unit)}</small>`}</button>`}</div>
 <p class="m">${same(T.R)?T.n+' × '+T.R[0]:T.R.join(', ')+' reps'}${vary?' at '+T.K.map((_,i)=>nf(kgAt(e,i),1)).join(', ')+' kg':''}${e.each?' each arm':''}. ${e.rest?'Rest '+(e.rest>=120?e.rest/60+' min':e.rest+'s'):'No rest, straight to the next'}${e.est?'. Weight is an estimate':''}</p>${e.note?`<p class="m">${esc(e.note)}</p>`:''}${l?`<p class="m">Last: ${esc(fs(l.e.sets))}</p>`:''}<div class="discs">`;
 for(let i=0;i<n;i++)h+=`<button class="disc${a[i]?' on':''}${sel&&sel[0]===e.k&&sel[1]===i?' sel':''}" data-k="${esc(e.k)}" data-i="${i}" aria-label="${esc(e.name)} set ${i+1}${a[i]?', '+a[i][1]+' reps':', not done'}">${a[i]?a[i][1]:repAt(e,i)}</button>`;
 h+='</div>';
 if(sel&&sel[0]===e.k){const s=a[sel[1]];h+=`<div class="ed">${stp('reps',s?s[1]:repAt(e,sel[1]),'reps, set '+(sel[1]+1))}${bw?'<div></div>':stp('kg',nf(s?s[0]:kgAt(e,sel[1]),2),e.unit)}<div class="row">${n>T.n?'<button data-a="rm">Remove set</button>':s?'<button data-a="clr">Clear set</button>':''}<button data-a="more">Add a set</button><button data-a="done" class="go" style="margin-left:auto">Done</button></div></div>`}
 return h+'</div>';
}
const stp=(k,v,l)=>`<div class="st"><button data-s="${k}" data-v="-1" aria-label="Less ${esc(l)}">−</button><div><b>${v}</b><span>${esc(l)}</span></div><button data-s="${k}" data-v="1" aria-label="More ${esc(l)}">+</button></div>`;
const redraw=k=>{const e=list().find(e=>e.k===k),n=$('x_'+k);if(e&&n)n.outerHTML=card(e)};
const pick=(k,i)=>{const o=sel;sel=k?[k,i]:null;if(o&&o[0]!==k)redraw(o[0]);if(k)redraw(k)};
$('exs').onclick=ev=>{
 const b=ev.target.closest('button');if(!b)return;const{k,i,w,a,s,v}=b.dataset;
 if(k){const e=list().find(e=>e.k===k),x=draft.ex[k]=draft.ex[k]||[];if(!x[+i]){while(x.length<+i)x.push(null);x[+i]=[e.step?kgAt(e,+i):0,repAt(e,+i)];if(e.rest&&!draft.id)rest(e.rest);keep()}pick(k,+i);return}
 if(w){const x=draft.ex[w]||[];let j=x.findIndex(z=>!z);if(j<0)j=x.length;pick(w,Math.min(j,Math.max(tgt(list().find(e=>e.k===w)).n,x.length)-1));return}
 if(!sel)return;const e=list().find(e=>e.k===sel[0]),x=draft.ex[sel[0]]=draft.ex[sel[0]]||[],c=x[sel[1]];
 if(s==='reps'){if(!c){while(x.length<sel[1])x.push(null);x[sel[1]]=[e.step?kgAt(e,sel[1]):0,Math.max(0,repAt(e,sel[1])+ +v)]}else c[1]=Math.max(0,c[1]+ +v)}
 if(s==='kg'){const n=Math.max(0,+((c?c[0]:kgAt(e,sel[1]))+ +v*e.step).toFixed(2)),K=tgt(e).K;if(c)c[0]=n;draft.kg[e.k]=+(n-K[Math.min(sel[1],K.length-1)]+K[0]).toFixed(2)}
 if(a==='clr')x[sel[1]]=null;
 if(a==='rm'){x.splice(sel[1],1);keep();pick();redraw(e.k);return}
 if(a==='more'){const n=Math.max(tgt(e).n,x.length);while(x.length<=n)x.push(null);keep();pick(e.k,n);return}
 keep();if(a==='done')pick();else redraw(e.k);
};
$('seg').onclick=ev=>{const d=ev.target.dataset.d;if(!d||d===draft.day)return;if(has()){say('Finish or clear this session before switching day');return}draft=mk(d);sel=null;keep();train()};
$('note').oninput=()=>{draft.note=$('note').value;keep()};
let wipeT=0;$('wipe').onclick=()=>{if(Date.now()-wipeT>4000){wipeT=Date.now();$('wipe').textContent='Tap to clear';setTimeout(()=>$('wipe').textContent='Clear',4000);return}draft=mk(nextDay());sel=null;keep();train()};
const sets=e=>(draft.ex[e.k]||[]).filter(Boolean);
/* Did every planned set get its reps at its weight? */
function cleared(e){const a=sets(e),T=tgt(e);return same(T.R)&&same(T.K)?a.filter(x=>x[0]>=T.base&&x[1]>=T.R[0]).length>=T.n:a.length>=T.n&&T.R.every((q,i)=>a[i][1]>=q&&a[i][0]>=T.K[i])}
const did=e=>{const T=tgt(e);return same(T.K)&&e.step?Math.min(...sets(e).filter(x=>x[0]>=T.base&&x[1]>=T.R[0]).map(x=>x[0])):T.base};
/* e.rule: nothing = all reps hit, weight up one step. "hold" = never changes by itself. "reps" = reps go up by repStep to max, then weight goes up and reps return to min.
   An exercise with plan moves by week instead: prog.advance[day] "all" (default) = the day moves on only when every planned lift clears in one session, "always" = moves on regardless. */
function rule(e){const T=tgt(e);
 if(!sets(e).length)return{kg:T.base,why:'Not done, no change'};
 if(e.rule==='hold')return{kg:T.base,why:'Fixed weight'};
 if(e.rule==='reps'){if(!cleared(e))return{kg:T.base,reps:e.reps,why:`Target not cleared, stay on ${e.reps} reps`};const q=Math.min(e.max,e.reps+(e.repStep||1));return e.reps<e.max?{kg:did(e),reps:q,why:`All reps hit, go for ${q}`}:e.step?{kg:+(did(e)+e.step).toFixed(2),reps:e.min||e.reps,why:`Top of the range, weight up${e.min?' and back to '+e.min+' reps':''}`}:{kg:0,reps:e.reps,why:'Top of the range'}}
 return cleared(e)?{kg:+(did(e)+e.step).toFixed(2),why:'All reps hit, up one step'}:{kg:T.base,why:'Target not cleared, hold'}}
let move=false;const planned=()=>list().filter(e=>e.plan),canMove=()=>planned().length>0&&wkOf(draft.day)<weeks(draft.day);
function planRule(e){const T=tgt(e),ok=sets(e).length&&cleared(e),inc=e.step||1;
 if(move){const c=tgt(e,wkOf(draft.day)+1).base;return ok&&c<=did(e)?{kg:+(did(e)+inc).toFixed(2),why:'Ahead of the plan, up one step'}:!ok&&c<T.base?{kg:T.base,why:'Missed, keeps its weight'}:{kg:c,why:`Week ${wkOf(draft.day)+1} weight`}}
 return ok?{kg:+(did(e)+inc).toFixed(2),why:'Cleared, up one step'}:{kg:T.base,why:sets(e).length?'Missed, hold':'Not done, no change'}}
const calcN=()=>{nexts={};if(draft.id)return;for(const e of list())if(e.plan)nexts[e.k]=planRule(e);else if(e.step||e.rule==='reps')nexts[e.k]=rule(e)};
$('fin').onclick=()=>{if(!has()){say('Log at least one set first');return}pick();$('log').hidden=true;$('rev').hidden=false;$('sdate').value=draft.date||iso();$('sdate').max=iso();move=!draft.id&&canMove()&&(prog.advance?.[draft.day]==='always'||planned().every(e=>sets(e).length&&cleared(e)));calcN();drawN();scrollTo(0,0)};
function drawN(){if(draft.id){$('nxs').innerHTML='<p style="margin-top:12px">Editing an old session leaves your next weights alone.</p>';return}
 const w=wkOf(draft.day);let h='';if(planned().length)h=canMove()?`<div class="chips"><button data-m="1" aria-pressed="${move}">Move to week ${w+1}</button><button data-m="" aria-pressed="${!move}">Stay on week ${w}</button></div>`:`<p style="margin-top:12px">Last week of the plan for ${esc(draft.day)}.</p>`;
 $('nxs').innerHTML=h+list().filter(e=>nexts[e.k]).map(e=>{const x=nexts[e.k];return`<div class="nx" data-k="${esc(e.k)}"><div><strong>${esc(e.name)}</strong><p class="m">${esc(x.why)}</p></div>${e.step||e.plan?stp('n',nf(x.kg,2),e.unit||'kg'):stp('n',x.reps,'reps')}</div>`}).join('')}
$('nxs').onclick=ev=>{const m=ev.target.closest('[data-m]');if(m){move=!!m.dataset.m;calcN();drawN();return}const b=ev.target.closest('[data-s]');if(!b)return;const k=b.closest('.nx').dataset.k,e=list().find(e=>e.k===k),x=nexts[k],v=+b.dataset.v;
 if(e.step||e.plan)x.kg=Math.max(0,+(x.kg+v*(e.step||1)).toFixed(2));else x.reps=Math.max(1,x.reps+v);x.why='Your call';drawN();document.querySelector(`.nx[data-k="${CSS.escape(k)}"] [data-v="${v}"]`).focus()};
const toLog=()=>{$('rev').hidden=true;$('log').hidden=false};$('back').onclick=toLog;
$('save').onclick=async()=>{
 if(!db){say('Not connected yet. Your sets are kept on this phone, try again shortly.');return}
 const b=$('save');b.disabled=true;b.textContent='Saving';
 const doc={date:$('sdate').value||iso(),day:draft.day,prog:draft.prog||prog.name,note:(draft.note||'').trim(),ex:list().filter(e=>sets(e).length).map(e=>{const T=tgt(e),o={k:e.k,n:e.name,t:[T.n,T.R[0]],sets:sets(e)},g=groupOf(e.k,{g:e.g,n:e.name});if(!same(T.R))o.tr=T.R;if(g)o.g=g;return e.keep?{...o,...e.keep}:o}),saved:draft.saved||Date.now()};
 if(draft.wk||!draft.id&&planned().length)doc.wk=draft.wk||wkOf(draft.day);
 try{
  const id=draft.id||draft.nid||(draft.nid='s'+Date.now().toString(36)+Math.random().toString(36).slice(2,8));
  await put(()=>db.doc('sessions/'+id).set(doc));
  if(!draft.id){const p=JSON.parse(JSON.stringify(prog));if(move)p.week={...p.week,[draft.day]:wkOf(draft.day)+1};for(const e of p.days[draft.day]){const x=nexts[e.k];if(!x)continue;if(x.kg!==e.kg)e.est=false;if(e.step||e.plan)e.kg=x.kg;if(x.reps)e.reps=x.reps}await put(()=>db.doc('config/program').set(p));prog=p;LS.set('prog',p)}
  sess=sess.filter(s=>s.id!==id);sess.push({...doc,id});draft=mk(nextDay());sel=null;keep();toLog();stop();train();say('Session saved. Next up: '+draft.day);scrollTo(0,0);
 }catch(x){LS.set('draft',draft);say('Could not save. Your sets are still here, try again.',1)}
 b.disabled=false;b.textContent='Save session';
};
/* ---- rest timer ---- */
function rest(s){tEnd=Date.now()+s*1000;beeped=false;try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();ac.resume()}catch{}$('tm').hidden=false;clearInterval(tInt);tInt=setInterval(tick,250);tick()}
function tick(){const r=Math.ceil((tEnd-Date.now())/1000);if(r>0){$('tt').textContent='Rest '+Math.floor(r/60)+':'+String(r%60).padStart(2,'0');return}$('tt').textContent='Go';if(!beeped){beeped=true;try{for(const t of[0,.25]){const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=880;g.gain.value=.2;o.connect(g).connect(ac.destination);o.start(ac.currentTime+t);o.stop(ac.currentTime+t+.14)}}catch{}}if(r<-20)stop()}
const stop=()=>{clearInterval(tInt);$('tm').hidden=true};$('tx').onclick=stop;$('tp').onclick=()=>{tEnd=Math.max(tEnd,Date.now())+3e4;beeped=false;tick()};

/* ---- chart ---- */
function chart(el,o){
 el._o=o;const W=el.clientWidth||340,Ht=240,L=46,R=14,T=14,B=28;if(!o.pts.length){el.innerHTML='<p class="m" style="padding:30px 0">Nothing recorded in this range.</p>';return}
 let xs=o.pts.map(p=>p.x),ys=[...o.pts.map(p=>p.y),...(o.line||[]).map(p=>p.y)],x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);if(o.y){[y0,y1]=o.y}
 if(x0===x1){x0-=1;x1+=1}if(y0===y1){y0-=Math.abs(y0*.1)||1;y1+=Math.abs(y1*.1)||1}
 const raw=(y1-y0)/4,p=10**Math.floor(Math.log10(raw)),st=[1,2,2.5,5,10].find(m=>m*p>=raw)*p;y0=Math.floor(y0/st)*st;y1=Math.ceil(y1/st)*st;
 const X=x=>L+(x-x0)/(x1-x0)*(W-L-R),Y=y=>T+(y1-y)/(y1-y0)*(Ht-T-B);let s=`<svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="${esc(o.label)}">`;
 for(let v=y0;v<=y1+st/9;v+=st)s+=`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--line)"/><text x="${L-7}" y="${Y(v)+4}" text-anchor="end">${nf(v,2)}</text>`;
 s+=`<text x="${L}" y="${Ht-6}">${esc(o.fx(x0))}</text><text x="${W-R}" y="${Ht-6}" text-anchor="end">${esc(o.fx(x1))}</text>`;if(o.mid)s+=`<text x="${(L+W-R)/2}" y="${Ht-6}" text-anchor="middle">${esc(o.mid)}</text>`;
 const r=o.line?2.5:o.pts.length>60?3:5;if(o.join)s+=`<polyline points="${o.pts.map(p=>X(p.x)+','+Y(p.y)).join(' ')}" style="fill:none;stroke:var(--s);stroke-width:2"/>`;
 for(const p of o.pts)s+=`<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${r}" style="fill:var(${o.line?'--dot':'--s'});${o.line?'':'stroke:var(--bg);stroke-width:1.5'}"/>`;
 if(o.line){let seg=[],d='';const f=()=>{if(seg.length>1)d+='M'+seg.join('L');seg=[]};let pv;for(const p of o.line){if(pv!=null&&p.x-pv>o.brk)f();seg.push(X(p.x).toFixed(1)+' '+Y(p.y).toFixed(1));pv=p.x}f();s+=`<path d="${d}" style="fill:none;stroke:var(--s);stroke-width:2.5;stroke-linejoin:round"/>`}
 el.innerHTML=s+`<circle class="hv" r="6" style="fill:none;stroke:var(--ink);stroke-width:2" visibility="hidden"/></svg><div class="tip" hidden></div>`;
 const sv=el.firstChild,tp=el.lastChild,hv=sv.querySelector('.hv');
 sv.onpointermove=sv.onpointerdown=ev=>{const b=sv.getBoundingClientRect(),mx=ev.clientX-b.left,my=ev.clientY-b.top;let best,bd=1e9;for(const p of o.pts){const d=o.join||o.line?Math.abs(X(p.x)-mx):Math.hypot(X(p.x)-mx,Y(p.y)-my);if(d<bd){bd=d;best=p}}tp.hidden=false;tp.textContent=best.t;hv.setAttribute('cx',X(best.x));hv.setAttribute('cy',Y(best.y));hv.setAttribute('visibility','visible');tp.style.left=Math.max(0,Math.min(W-tp.offsetWidth,X(best.x)-tp.offsetWidth/2))+'px'};
 sv.onpointerleave=()=>{tp.hidden=true;hv.setAttribute('visibility','hidden')};
}
const ro=new ResizeObserver(es=>{for(const e of es)if(e.target._o&&e.target._w!==e.contentRect.width){e.target._w=e.contentRect.width;chart(e.target,e.target._o)}});for(const i of['lch','hch','cch'])ro.observe($(i));
const chips=(id,o,cur)=>$(id).innerHTML=o.map(([k,n])=>`<button data-k="${esc(k)}" aria-pressed="${String(k)===String(cur)}">${esc(n)}</button>`).join('');
const xd=s=>gap('2015-01-01',s),dx=(x,y)=>fd(add('2015-01-01',Math.round(x)),y);

/* ---- lifts ---- */
const e1=([k,r])=>r<1?0:r===1?k:k*(1+r/30);
function lifts(){
 const ks=[...new Set(all().flatMap(s=>s.ex.map(e=>e.k)))],big=['bench','squat','dead','ohp'];ks.sort((a,b)=>(big.indexOf(a)+1||9)-(big.indexOf(b)+1||9)||nameOf(a).localeCompare(nameOf(b)));
 if(!ks.length)return;if(!ks.includes(lift))lift=ks[0];if(all().every(s=>s.ex.every(e=>e.k!==lift||e.sets.every(x=>!x[0]))))lmode='reps';$('lift').innerHTML=ks.map(k=>`<option value="${esc(k)}"${k===lift?' selected':''}>${esc(nameOf(k))}</option>`).join('');
 chips('lmode',[['e1','Estimated max'],['top','Top weight'],['vol','Volume'],['reps','Reps']],lmode);
 const f={e1:a=>Math.max(...a.map(e1)),top:a=>Math.max(0,...a.filter(x=>x[1]).map(x=>x[0])),vol:a=>a.reduce((t,x)=>t+x[0]*x[1],0),reps:a=>a.reduce((t,x)=>t+x[1],0)}[lmode],u=lmode==='reps'?'':' kg';
 const P=all().reverse().map(s=>({s,e:s.ex.find(e=>e.k===lift)})).filter(z=>z.e).map(z=>({x:xd(z.s.date),y:+f(z.e.sets).toFixed(1),t:`${fd(z.s.date,1)}: ${nf(f(z.e.sets),1)}${u} (${fs(z.e.sets)})`})).filter(p=>p.y>0);
 const a=P[0],b=P.at(-1),m=P.length?Math.max(...P.map(p=>p.y)):0,g=prog?.goals?.[lift];
 $('lfig').innerHTML=P.length?[['Now',b.y],['Best',m],g&&(lmode==='e1'||lmode==='top')?['Goal',g]:['Since first',b.y-a.y]].map(([n,v])=>`<div><div class="n">${n==='Since first'&&v>0?'+':''}${nf(v,1)}</div><p class="m">${n}</p></div>`).join(''):'';
 chart($('lch'),{pts:P,join:1,label:nameOf(lift)+' over time',fx:x=>dx(x,1)});
 chips('lview',[['gym','Gym sessions'],['other','Other training']],lview);$('lnote').hidden=lview!=='gym';$('ltot').innerHTML='';
 if(lview==='other'){const now=iso(),wkof=(a,b)=>other.filter(w=>{const g=gap(w.started.slice(0,10),now);return g>=a&&g<b}),s7=wkof(0,7),sum=(a,k)=>a.reduce((t,w)=>t+(+w[k]||0),0),s28=wkof(0,28);
  $('ltot').innerHTML=other.length?[[nf(sum(s7,'minutes'))+' min','Last 7 days'],[nf(sum(s7,'km'),1)+' km','Last 7 days'],[nf(sum(s28,'minutes')/4)+' min','Weekly average, 4 weeks']].map(([a,b])=>`<div><div class="n">${a}</div><p class="m">${b}</p></div>`).join(''):'';
  $('hist').innerHTML=other.length?other.slice(0,shown).map(w=>`<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="row sp"><strong style="font-weight:600">${esc(kind(w.type))}</strong><span class="m">${esc(fd(w.started.slice(0,10),1))}, ${esc(w.started.slice(11,16))}</span></div><p class="m">${esc(stats(w))}</p></div>`).join(''):'<p class="m" style="padding:14px 0">No workouts loaded yet.</p>';$('more').hidden=other.length<=shown;return}
 const A=all();$('hist').innerHTML=A.slice(0,shown).map(s=>`<details><summary><span>${esc(fd(s.date,1))}</span><span class="m">${esc(s.day)}</span></summary><div class="sets">${s.ex.map(e=>`<span>${esc(nameOf(e.k))}</span><b>${esc(fs(e.sets))}</b>`).join('')}</div>${gym[s.date]?`<p class="m" style="padding-bottom:6px">Watch: ${esc(stats(gym[s.date]))}</p>`:''}${s.note?`<p class="m" style="padding-bottom:10px">${esc(s.note)}</p>`:''}${sess.some(x=>x.id===s.id)?`<div class="row" style="padding-bottom:12px"><button data-e="${esc(s.id)}">Edit</button><button data-x="${esc(s.id)}">Delete</button></div>`:''}</details>`).join('');$('more').hidden=A.length<=shown;
}
$('lift').onchange=()=>{lift=$('lift').value;lmode='e1';lifts()};$('lmode').onclick=e=>{if(e.target.dataset.k){lmode=e.target.dataset.k;lifts()}};$('more').onclick=()=>{shown+=20;lifts()};$('lview').onclick=e=>{if(e.target.dataset.k){lview=e.target.dataset.k;shown=12;lifts()}};
$('hist').onclick=async ev=>{const{e,x}=ev.target.dataset;if(e){const s=sess.find(s=>s.id===e);if(has()){say('Finish or clear the session in Train first');return}const cur=s.prog===prog.name?prog.days[s.day]||[]:[],D=defs();draft={id:s.id,date:s.date,day:s.day,prog:s.prog,wk:s.wk||0,saved:s.saved||0,note:s.note,kg:{},ex:Object.fromEntries(s.ex.map(z=>[z.k,z.sets.map(a=>[...a])])),ts:0,
   def:[...s.ex.map(z=>{const c=D[z.k],o={};for(const f of['t','tr','g'])if(z[f])o[f]=z[f];return{k:z.k,name:z.n||nameOf(z.k),sets:z.t?.[0]||z.sets.length,reps:z.tr||z.t?.[1]||z.sets[0][1],kg:z.sets[0][0],step:c?c.step||(c.plan?1:0):z.sets.some(a=>a[0])?2.5:0,unit:c?.unit||'kg',each:c?.each,rest:0,keep:o}}),
    ...cur.filter(e=>!s.ex.some(z=>z.k===e.k)).map(e=>{const T=tgt(e,s.wk||1);return{k:e.k,name:e.name,sets:T.n,reps:T.R,kg:T.base,step:e.step,unit:e.unit,each:e.each,rest:0}})]};sel=null;go('train')}
 if(x){const b=ev.target;if(b.textContent==='Delete'){b.textContent='Tap to delete';return}try{await put(()=>db.doc('sessions/'+x).delete());sess=sess.filter(s=>s.id!==x);lifts();head();say('Session deleted. Next weights were left as they are.')}catch{say('Could not delete, try again')}}};

/* ---- health ---- */
const build=()=>{H={};for(const d of Object.values(hdocs))for(const k in d.d)H[d.y+'-'+k]=d.d[k];for(const d in feed)H[d]={...H[d],...feed[d]};sort();
 const o={};for(const w of other)o[w.started.slice(0,10)]=(o[w.started.slice(0,10)]||0)+w.minutes;for(const d in o)H[d]={...H[d],out:o[d]}};
/* Watch workouts: the longest lifting-type one on a logged day is that gym session, and anything started within 45 minutes of it was still at the gym. The rest is other training. */
const mins=w=>+w.started.slice(11,13)*60+ +w.started.slice(14,16);
function sort(){gym={};other=[];const days=new Set(all().map(s=>s.date)),by={};for(const w of wk)(by[w.started.slice(0,10)]=by[w.started.slice(0,10)]||[]).push(w);
 for(const d in by){let g=null;if(days.has(d)){g=by[d].filter(w=>w.minutes>=20&&/strength|functional|other|hiit|interval|core/i.test(w.type)).sort((a,b)=>b.minutes-a.minutes)[0];if(g)gym[d]=g}
  for(const w of by[d])if(w!==g&&!(g&&mins(w)>=mins(g)&&mins(w)<=mins(g)+g.minutes+45))other.push(w)}other.sort((a,b)=>a.started<b.started?1:-1)}
const kind=t=>({Strength:'Strength training',Functional:'Functional strength',HIIT:'Interval training',Core:'Core training'})[t]||t.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^(.)(.*)$/,(_,a,b)=>a.toUpperCase()+b.toLowerCase());
const stats=w=>[w.minutes+' min',w.km&&nf(w.km,2)+' km',w.kj&&nf(w.kj)+' kJ',w.hr&&'average '+w.hr+' bpm',w.hrmax&&'peak '+w.hrmax,w.effort&&'effort '+w.effort].filter(Boolean).join(', ');
function health(){
 const has1=Object.keys(M).filter(k=>Object.values(H).some(d=>d[k]!=null));if(!has1.length)return;const hf=has1.some(k=>M[k].food);if(!hf)hgrp='body';$('hg').hidden=!hf;chips('hg',[['body','Body'],['food','Food']],hgrp);const ks=has1.filter(k=>!!M[k].food===(hgrp==='food'));if(!ks.length)return;if(!ks.includes(hmet))hmet=ks[0];chips('hm',ks.map(k=>[k,M[k].n]),hmet);chips('hr',[[30,'30 days'],[90,'3 months'],[365,'1 year'],[9999,'All']],hrange);
 const m=M[hmet],A=Object.keys(H).sort().filter(d=>H[d][hmet]!=null).map(d=>({d,x:xd(d),y:H[d][hmet]})),end=xd(iso()),P=A.filter(p=>p.x>end-hrange),win=hrange>400?30:7;
 const line=P.length>6?P.map((p,i)=>{let t=0,n=0;for(let j=i;j>=0&&P[j].x>p.x-win;j--){t+=P[j].y;n++}return{x:p.x,y:t/n}}):null;
 const l=A.at(-1),b=A.filter(p=>p.x<l.x&&p.x>=l.x-90).map(p=>p.y);$('hbig').textContent=nf(l.y,m.d||0)+(m.u?' '+m.u:'');
 $('hsay').textContent=`${fd(l.d)}.`+(b.length>4?` Average over the 90 days before: ${nf(mean(b),m.d||0)}${m.u?' '+m.u:''} from ${b.length} readings.`:'');
 chart($('hch'),{pts:P.map(p=>({...p,t:`${dx(p.x,1)}: ${nf(p.y,m.d||0)} ${m.u}`})),line,brk:win*2,join:!line,label:m.n+' over time',fx:x=>dx(x,1),mid:line?win+'-day average':''});
 const ms=[...meas].sort((a,b)=>a.date<b.date?1:-1);$('ml').innerHTML=ms.length?Object.keys(ME).map(k=>{const v=ms.filter(x=>x[k]!=null),f=v.at(-1);return v.length?`<div class="row sp" style="padding:10px 0;border-bottom:1px solid var(--line)"><span>${ME[k]}</span><span><b class="n" style="font-size:24px">${nf(v[0][k],1)} cm</b> <span class="m">${v.length>1?(v[0][k]-f[k]>0?'+':'')+nf(v[0][k]-f[k],1)+' since '+esc(fd(f.date,1)):esc(fd(f.date,1))}</span></span></div>`:''}).join(''):'<p class="m">None yet.</p>';
}
$('hg').onclick=e=>{if(e.target.dataset.k){hgrp=e.target.dataset.k;hrange=hgrp==='food'?9999:90;health()}};$('hm').onclick=e=>{if(e.target.dataset.k){hmet=e.target.dataset.k;health()}};$('hr').onclick=e=>{if(e.target.dataset.k){hrange=+e.target.dataset.k;health()}};
$('mf').innerHTML=Object.entries(ME).map(([k,n])=>`<label class="m">${n}, cm<input id="m_${k}" type="number" inputmode="decimal" step="0.5" min="0"></label>`).join('');
$('msave').onclick=async()=>{const o={date:iso()};for(const k in ME){const v=parseFloat($('m_'+k).value);if(v>0)o[k]=v}if(Object.keys(o).length<2){say('Enter at least one measurement');return}if(!db){say('Not connected yet, try again shortly');return}try{await put(()=>db.collection('measures').add(o));for(const k in ME)$('m_'+k).value='';say('Measurements saved')}catch{say('Could not save, try again')}};
$('words').textContent=Object.keys(M).filter(k=>k!=='sleep'&&k!=='out').join(', ');
const AL={restingheartrate:'rhr',heartratevariability:'hrv',heartratevariabilitysdnn:'hrv',bodyweight:'weight',bodymass:'weight',bodyfat:'fat',bodyfatpercentage:'fat',vo2max:'vo2',respiratoryrate:'resp',stepcount:'steps',activeenergy:'move',energy:'kj',dietaryenergy:'kj',carbohydrates:'carbs',fateaten:'fats',totalfat:'fats',sleephours:'sleep'};
function parse(t){const g={};let bad=0;for(const raw of t.split(/\r?\n/)){const l=raw.trim();if(!l)continue;let m=l.match(/^(\d{4})-(\d\d?)-(\d\d?)\S*[\s,;]+/),d;if(m)d=[m[1],m[2],m[3]];else if(m=l.match(/^(\d\d?)\/(\d\d?)\/(\d{4})[\s,;]+/))d=[m[3],m[2],m[1]];if(!d){bad++;continue}
  const z=l.slice(m[0].length).match(/^([a-z0-9 ]*?[a-z]\w*)\s*[,;:\s]\s*(-?[\d.,:]+)\s*([a-z%]*)/i);if(!z){bad++;continue}let k=z[1].toLowerCase().replace(/ /g,'');k=AL[k]||k;const day=d[0]+'-'+d[1].padStart(2,'0')+'-'+d[2].padStart(2,'0');
  let v=z[2].includes(':')?z[2].split(':').reduce((a,x,i)=>a+x/60**i,0):parseFloat(z[2].replace(/,(?=\d{3})/g,''));if(!Object.hasOwn(M,k)||!isFinite(v)||iso(D(day))!==day||day>iso()){bad++;continue}if(k==='sleep'&&/^min/i.test(z[3]))v/=60;((g[day]=g[day]||{})[k]=g[day][k]||[]).push(v)}
 let n=0;const out={};for(const d in g)for(const k in g[d]){let v=g[d][k].reduce((a,b)=>a+b,0);if(M[k].agg==='avg')v/=g[d][k].length;if(k==='sleep'&&v>24)v/=v>1440?3600:60;if(k==='fat'&&v<=1)v*=100;(out[d]=out[d]||{})[k]=+v.toFixed(2);n++}return{out,n,bad}}
$('paste').oninput=()=>{const p=parse($('paste').value),ds=Object.keys(p.out).sort();$('imp').disabled=!p.n;$('pinfo').textContent=$('paste').value.trim()?`${p.n} daily values across ${ds.length} day${ds.length===1?'':'s'}${ds.length?', '+fd(ds[0])+(ds.length>1?' to '+fd(ds.at(-1)):''):''}.${p.bad?` ${p.bad} line${p.bad>1?'s':''} not recognised.`:''}`:''};
$('imp').onclick=async()=>{if(!db){say('Not connected yet, try again shortly');return}const p=parse($('paste').value),by={};for(const d in p.out){const id=d.slice(0,4)+'_'+(d.slice(5,7)<'07'?1:2);(by[id]=by[id]||{})[d.slice(5)]=p.out[d]}$('imp').disabled=true;
 try{for(const id in by)await put(async()=>{const s=await db.doc('health/'+id).get();if(s.metadata?.fromCache&&!s.exists)throw 0;const c=s.exists?JSON.parse(JSON.stringify(s.data())):{y:id.slice(0,4),h:+id.slice(5),d:{}};for(const k in by[id])c.d[k]={...c.d[k],...by[id][k]};await db.doc('health/'+id).set(c);hdocs[id]=c});build();$('paste').value='';$('pinfo').textContent='';draw();say(p.n+' readings added')}catch{$('imp').disabled=false;say('Could not save all of it. Paste kept, try again.',1)}};

/* ---- compare ---- */
function score(s,g){const v=s.ex.filter(e=>(g==='Everything'||groupOf(e.k,e)===g)&&e.t&&e.sets.length).map(e=>{const R=e.tr||Array(e.t[0]).fill(e.t[1]);return R.reduce((a,q,i)=>a+Math.min(e.sets[i]?.[1]||0,q),0)/R.reduce((a,q)=>a+q,0)});return v.length?mean(v)*100:null}
/* How strong a correlation has to be, given how many things were checked (5% chance across the whole set) */
const bar=n=>{const q=Math.sqrt(-2*Math.log(.025/Math.max(1,n)));return q-(2.515517+.802853*q+.010328*q*q)/(1+1.432788*q+.189269*q*q+.001308*q*q*q)};
const worn=d=>H[d]&&['sleep','move','rhr','hrv','exmin','stand','out'].some(k=>H[d][k]!=null);
const corr=P=>{const a=mean(P.map(p=>p.x)),b=mean(P.map(p=>p.y));let n=0,c=0,d=0;for(const p of P){n+=(p.x-a)*(p.y-b);c+=(p.x-a)**2;d+=(p.y-b)**2}return c&&d?n/Math.sqrt(c*d):0};
function compare(){
 chips('cg',Object.keys(GR).map(k=>[k,k]),grp);const S=all().filter(s=>s.day!=='Test').reverse(),ds=[...new Set(all().map(s=>s.date))].sort(),F=[];
 const addF=(k,n,say,u,d,get)=>{const P=[];for(const s of S){const y=score(s,grp),x=get(s);if(y!=null&&x!=null)P.push({x,y,t:`${fd(s.date)}: ${get.yes?(x?'Yes':'No'):nf(x,d)+(u?' '+u:'')}, ${nf(y)}% of reps`})}if(P.length<6)return;const o=P.map(p=>p.x).sort((a,b)=>a-b),mid=o[Math.floor(o.length/2)],med=get.yes?1:mid>o[0]?mid:o.find(x=>x>o[0]),hi=P.filter(p=>p.x>=med),lo=P.filter(p=>p.x<med),few=get.yes?8:3;if(hi.length<few||lo.length<few)return;const r=corr(P);F.push({k,n,say,u,d,P,med,hi,lo,r,yes:get.yes})};
 for(const k in M)if(M[k].lag!=null)addF(k,M[k].n,M[k].say,M[k].u,M[k].d||0,s=>{const d=add(s.date,-M[k].lag);return H[d]?.[k]??(k==='out'&&worn(d)?0:undefined)});
 addF('out7','Other training','past 7 days','min',0,s=>{let n=0,t=0;for(let i=1;i<8;i++){const d=add(s.date,-i);if(worn(d)){n++;t+=H[d].out||0}}return n>=5?t:null});
 addF('gap','Days since last session','','days',0,s=>{const i=ds.indexOf(s.date);return i>0?Math.min(14,gap(ds[i-1],s.date)):null});
 const mark=a=>{for(const f of a)f.sig=f.P.length>=12&&Math.abs(f.r)*Math.sqrt(f.P.length)>bar(a.length)};mark(F);
 /* background signals: judged as their own set, and only shown when one clears the bar */
 const V=F.splice(0);for(const g of signals){const get=s=>g.v[s.date]??null;get.yes=g.y;addF('x_'+g.k,g.n,'',g.u,0,get)}mark(F);const X=F.filter(f=>f.sig);F.length=0;F.push(...V,...X);
 if(!F.length){const n=S.filter(s=>score(s,grp)!=null).length,g=grp==='Everything'?'':grp.toLowerCase()+' ';$('cfind').textContent=n<6?`Not enough ${g}sessions yet`:'Not enough health readings yet';$('csay').textContent=n<6?`You have ${n} with target reps to score. It needs at least 6.`:`You have ${n} ${g}sessions, but it needs at least 6 with a health reading from the day before.`;$('cl').innerHTML='';$('ct').textContent='';$('cch').innerHTML='';$('cch')._o=null;return}
 /* links first, strongest at the top, then the rest */F.sort((a,b)=>b.sig-a.sig||Math.abs(b.r)-Math.abs(a.r));const t=F[0];if(!F.some(f=>f.k===cmet))cmet=t.k;const sg=F.filter(f=>f.sig);
 $('cfind').textContent=sg.length?`${t.n} shows the strongest link, ${t.r>0?'more':'less'} went with more reps`:'Nothing clearly links to your reps yet';
 $('csay').textContent=sg.length?`With this many measures checked, one can still look linked by chance, so treat it as something to watch.`:`Any gaps below are small enough to be chance.`;
 $('cl').innerHTML=F.map((f,i)=>{const hd=sg.length&&(i===0||i===sg.length)?`<h3 style="margin:22px 0 2px">${i===0?(sg.length>1?'Possible links':'Possible link'):'No clear link'}</h3>`:'';const a=mean(f.hi.map(p=>p.y)),b=mean(f.lo.map(p=>p.y)),l=nf(f.med,f.d)+(f.u?' '+f.u:''),up=f.yes?'Yes':esc(l)+' or more',dn=f.yes?'No':'Under '+esc(l);return hd+`<button class="cmp" data-k="${f.k}" aria-pressed="${f.k===cmet}"><strong>${esc(f.n)}</strong> <span class="m">${esc(f.say)}${f.say?'. ':''}${f.P.length} sessions${sg.length?'':'. No clear link'}</span><span class="bar"><span>${up}</span><i style="width:${a}%"></i><b>${nf(a)}%</b></span><span class="bar"><span>${dn}</span><i class="lo" style="width:${b}%"></i><b>${nf(b)}%</b></span></button>`}).join('');
 const c=F.find(f=>f.k===cmet);$('ct').textContent=c.n+' against share of reps hit';chart($('cch'),{pts:c.P,y:[0,100],label:$('ct').textContent,fx:x=>c.yes?(x?'Yes':'No'):nf(x,c.d)+(c.u?' '+c.u:'')});
}
$('cg').onclick=e=>{if(e.target.dataset.k){grp=e.target.dataset.k;cmet=null;compare()}};$('cl').onclick=e=>{const b=e.target.closest('[data-k]');if(b){cmet=b.dataset.k;compare()}};

/* ---- automatic feed: sleep and daily numbers the iPhone Shortcuts upload to Supabase. Read only. ---- */
const SQL="select (night+1)::text as d,'sleep' as m,round(asleep/60.0,2)::float8 as v,updated_at::text as u from public.sleep where night>='2026-12-27' union all select day::text,metric,value::float8,updated_at::text from public.health_days order by 1";
function readFeed(res){const txt=[typeof res.payload==='string'?res.payload:res.payload?.result,...(res.content||[]).map(c=>c.text)].filter(x=>typeof x==='string');
 for(let s of txt){try{const j=JSON.parse(s);if(Array.isArray(j))return j;if(typeof j?.result==='string')s=j.result}catch{}const m=s.match(/<untrusted-data-[^>]*>\s*(\[[\s\S]*?\])\s*<\/untrusted-data/);if(m)try{return JSON.parse(m[1])}catch{}}return null}
let busy=false;async function sync(){if(busy)return;busy=true;$('sync').disabled=true;const note=t=>$('sy').textContent=t;note('Syncing');
 try{let rows;if(window.liftFeed)rows=await window.liftFeed();else{const mcp=await window.claude?.use?.('mcp');if(!mcp)throw{code:'none'};rows=readFeed(await mcp.callTool('Supabase','execute_sql',{project_id:'rwgprhluuakkdejfhsbv',query:SQL}))}if(!rows)throw{code:'shape'};
  const f={};let up='';for(const r of rows)if(/^\d{4}-\d\d-\d\d$/.test(r.d)&&Object.hasOwn(M,r.m)&&isFinite(r.v)){(f[r.d]=f[r.d]||{})[r.m]=+r.v;if(r.u>up)up=r.u}
  feed=f;LS.set('feed',f);build();const d=new Date(up.replace(' ','T').replace(/([+-]\d\d)$/,'$1:00'));note(up&&!isNaN(d)?'Synced. Last upload '+d.toLocaleString('en-AU',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}):'Synced. Nothing uploaded yet');if(tab!=='train')draw()}
 catch(x){note(x?.code==='none'?'Automatic sync is not available in this view':/approval|consent|denied|cancel/.test(x?.code||'')?'Allow Supabase to sync, then tap Sync':'Could not sync. Tap Sync to try again')}
 busy=false;$('sync').disabled=false}
$('sync').onclick=()=>{sync();pullSignals();pullWork()};
async function pullWork(){if(!window.liftWorkouts)return;try{let from=wk.length?add(iso(),-45):'',a=await window.liftWorkouts(from);
  if(!from&&await window.liftHistory(a))a=await window.liftWorkouts('');
  const m=new Map(wk.map(w=>[w.started,w]));for(const w of a)m.set(w.started,w);wk=[...m.values()];LS.set('wk',wk);build();if(tab!=='train')draw()}catch(e){console.warn('workouts',e)}}
let sigFor='';async function pullSignals(){if(!window.liftSignals)return;const d=[...new Set(all().filter(s=>s.day!=='Test').map(s=>s.date))].sort();if(!d.length||sigFor===d.join())return;try{const a=await window.liftSignals(d);if(!Array.isArray(a))return;sigFor=d.join();signals=a;LS.set('sig',a);if(tab==='compare')compare()}catch{}}

/* ---- shell ---- */
const TABS={train:'Train',lifts:'Lifts',compare:'Compare',health:'Health'};
const draw=()=>{head();if(tab==='train'){if(!$('rev').hidden)return;train()}if(tab==='lifts')lifts();if(tab==='health')health();if(tab==='compare'){compare();pullSignals()}};
function go(t){tab=TABS[t]?t:'train';document.querySelectorAll('[data-tab]').forEach(e=>e.hidden=e.id!==tab);chips('nav',Object.entries(TABS),tab);draw();scrollTo(0,0)}
$('nav').onclick=e=>{if(e.target.dataset.k)go(e.target.dataset.k)};
const rows=s=>s.docs.map(d=>({...d.data(),id:d.id}));
async function boot(){
 const slow=setTimeout(()=>{if(!started.history)say('Still connecting. You can log sets, they stay on this phone until it connects.',1)},10000);
 try{db=await window.claude?.use?.('db')}catch{}
 if(!db){clearTimeout(slow);say('Could not open your saved data. Close the app and open it again.',1);return}
 const fail=()=>say('Some saved data did not load. Reopen the page to try again.',1);
 const sub=(c,f)=>db.collection(c).limit(1000).onSnapshot(s=>{started[c]=1;f(s);if(c==='history'){clearTimeout(slow);if(say.t===undefined||/connecting/.test($('msg').textContent))say('')}draw()},fail);
 db.doc('config/program').onSnapshot(s=>{if(s.exists){prog=JSON.parse(JSON.stringify(s.data()));LS.set('prog',prog);draw()}},fail);
 sub('history',s=>{hist=s.docs.flatMap(d=>d.data().rows);build()});sub('sessions',s=>{sess=rows(s);build();if(draft&&!has()&&!draft.id&&!draft.ts&&prog)draft=null});
 sub('measures',s=>meas=rows(s));sub('health',s=>{hdocs={};for(const d of s.docs)hdocs[d.id]=d.data();build()});
 try{const s=await db.doc('draft/current').get();if(s.exists){const c=JSON.parse(JSON.stringify(s.data()));if(c.ts>(draft?.ts||0)){draft=c;draw()}}}catch{}
}
if(draft&&!has())draft=null;
go('train');boot();sync();pullWork();
}
