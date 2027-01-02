'use strict';
/* Lift Log. Training data comes from the signed-in person's own account. Keep personal data out of this folder: the repository is public.
   House rule: looking at things never changes anything. Every change happens in a sheet with Save and Cancel, and logging, editing and deleting can be undone. */
{
const $=i=>document.getElementById(i),esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),copy=x=>x==null?x:JSON.parse(JSON.stringify(x));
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
/* Health page order and colours */
const CAT=[['Recovery','#ff6482',['hrv','rhr','resp','walkhr','recov','vo2']],['Sleep','#70d7ff',['sleep']],['Activity','#ffb340',['steps','dist','move','exmin','out','stand']],['Body','#da8fff',['weight','fat']],['Food','#3ddc68',Object.keys(M).filter(k=>M[k].food)]];
const catOf=k=>CAT.find(c=>c[2].includes(k))||CAT[0];
const LS={get(k){try{return JSON.parse(localStorage.getItem('ll_'+k))}catch{return null}},set(k,v){try{localStorage.setItem('ll_'+k,JSON.stringify(v))}catch{}}};
let db=null,prog=LS.get('prog'),hist=[],sess=[],meas=[],hdocs={},H={},tab='train',draft=LS.get('draft'),pday=null,nexts=null,shown=40,tEnd=0,tLen=0,tInt,beeped=true,ac,wake,ready=false;
let feed=LS.get('feed')||{},signals=LS.get('sig')||[],wk=LS.get('wk')||[],gym={},other=[],lview='lifts',grp='Presses',pop='';
const live=d=>!!d&&!d.id&&(d.on||Object.values(d.ex||{}).some(a=>a.some(Boolean)));if(!live(draft))draft=null;
const all=()=>[...hist,...sess].sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.saved||0)-(a.saved||0));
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
 const p=e.plan?.[Math.min(w||wkOf(day()),e.plan.length)-1],reps=p?.reps??e.reps,n=p?.sets??(Array.isArray(reps)?reps.length:e.sets);
 const R=Array.from({length:n},(_,i)=>Array.isArray(reps)?reps[Math.min(i,reps.length-1)]:reps),P=p?.pct==null?null:[].concat(p.pct),off=p?.off||e.off||[];
 const calc=P?R.map((_,i)=>pctKg(e,P[Math.min(i,P.length-1)])):null,plain=p?.kg??calc?.[0]??e.kg??0,base=p&&!w?e.kg??plain:p?plain:e.kg??0;
 return{n,R,base,K:R.map((_,i)=>+(base+(calc?calc[i]-calc[0]:off[i]||0)).toFixed(2))};
}
const same=a=>a.every(x=>x===a[0]);
/* writes run one at a time */
let q=Promise.resolve();const put=f=>{const p=q.then(f);q=p.catch(()=>{});return p};

/* ---- icons ---- */
const I=(d,s=20,w=2)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC={train:'<path d="M3 9.5v5M6.5 6.5v11M17.5 6.5v11M21 9.5v5M6.5 12h11"/>',lifts:'<path d="M4 17l5-6 4 3.5L20 6.5"/><path d="M15 6.5h5v5"/>',compare:'<circle cx="7" cy="16.5" r="2.2"/><circle cx="12" cy="10.5" r="2.2"/><circle cx="17.5" cy="5.8" r="2.2"/><path d="M3 21h18"/>',health:'<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.600C19.5 15.4 12 20 12 20z"/>',
 x:'<path d="M6 6l12 12M18 6L6 18"/>',dots:'<path d="M5 12h.01M12 12h.01M19 12h.01"/>',gear:'<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',ch:'<path d="M9 5l7 7-7 7"/>',plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',tick:'<path d="M5 12.500l4.5 4.500L19 7"/>',up:'<path d="M12 19V5M6 11l6-6 6 6"/>',rm:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>'};
const CH=`<span class="ch-r">${I(IC.ch,16,2.6)}</span>`;
const ring=(p,s,w,inner)=>{const r=(s-w)/2,c=2*Math.PI*r,o=c*(1-Math.min(1,Math.max(0,p)));return`<span class="ring" style="width:${s}px;height:${s}px;display:block"><svg width="${s}" height="${s}" style="transform:rotate(-90deg)" aria-hidden="true"><defs><linearGradient id="rg${s}"><stop stop-color="var(--t2)"/><stop offset="1" stop-color="var(--t)"/></linearGradient></defs><circle cx="${s/2}" cy="${s/2}" r="${r}" fill="none" stroke="var(--t)" stroke-opacity=".2" stroke-width="${w}"/><circle class="arc" cx="${s/2}" cy="${s/2}" r="${r}" fill="none" stroke="url(#rg${s})" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${o}"${p>0?'':' visibility="hidden"'}/></svg><div>${inner||''}</div></span>`};
const seg=(id,o,cur)=>`<div class="seg" data-seg="${id}">${o.map(([k,n])=>`<button data-k="${esc(k)}" aria-pressed="${String(k)===String(cur)}">${esc(n)}</button>`).join('')}</div>`;

/* ---- sheets, alerts, toasts ---- */
const stack=[];let lock=0;const hold=ms=>lock=Math.max(lock,Date.now()+ms);
/* a second tap landing while something opens, closes or moves does nothing */
addEventListener('click',e=>{if(Date.now()<lock){e.stopPropagation();e.preventDefault()}},true);
function open(o){
 const d=document.createElement('dialog');d.className=o.cls||'';
 d.innerHTML=`<div class="scrim"></div>`+(o.alert?`<div class="al" tabindex="-1" autofocus role="alertdialog">${o.alert}</div>`:`<div class="sh" tabindex="-1" autofocus><header><h2></h2><p class="m"></p><button class="ic" data-close aria-label="${o.edit?'Cancel':'Close'}"><span>${I(IC.x,16,3)}</span></button></header><div class="sb"></div><footer></footer></div>`);
 const h={el:d,o,shut:false,draw(){if(o.alert||h.shut)return;d.querySelector('h2').textContent=o.title();const p=d.querySelector('header p'),s=o.sub?.()||'';p.textContent=s;p.hidden=!s;d.querySelector('.sb').innerHTML=o.body();d.querySelector('footer').innerHTML=o.foot?.()||'';o.after?.(d)},
  err(t){let e=d.querySelector('.err');if(!e){e=document.createElement('p');e.className='err';e.setAttribute('role','alert');d.querySelector('footer').prepend(e)}e.textContent=t},
  async close(force){if(h.shut)return;if(!force&&o.dirty?.()){if(!await ask('Discard your changes?','Nothing you changed here will be saved.','Discard','Keep editing'))return}if(h.shut)return;h.shut=true;stack.splice(stack.indexOf(h),1);d.classList.remove('in');hold(320);o.onclose?.();setTimeout(()=>{d.close();d.remove()},matchMedia('(prefers-reduced-motion:reduce)').matches?0:300)}};
 d.addEventListener('cancel',e=>{e.preventDefault();h.close()});
 d.addEventListener('click',e=>{if(e.target.classList.contains('scrim')){if(!o.alert)h.close();return}const b=e.target.closest('button,[data-k]');if(!b||!d.contains(b))return;if('close'in b.dataset){h.close();return}if(swallow){swallow=false;return}o.on?.(b.dataset,b,h)});
 d.addEventListener('input',e=>o.input?.(e.target,h));d.addEventListener('change',e=>o.change?.(e.target,h));
 if(!o.alert){const hd=d.querySelector('header'),sh=d.querySelector('.sh');let y0=null,dy=0;hd.onpointerdown=e=>{if(e.target.closest('button'))return;y0=e.clientY;dy=0;hd.setPointerCapture(e.pointerId);sh.style.transition='none'};hd.onpointermove=e=>{if(y0==null)return;dy=Math.max(0,e.clientY-y0);sh.style.transform=`translateY(${dy}px)`};hd.onpointerup=hd.onpointercancel=()=>{if(y0==null)return;y0=null;sh.style.transition='';sh.style.transform='';if(dy>110)h.close()}}
 document.body.append(d);h.draw();stack.push(h);d.showModal();d.offsetHeight;d.classList.add('in');hold(300);return h;
}
const ask=(t,m,yes,no='Cancel',red=true)=>new Promise(r=>{let v=false;open({alert:`<h2>${esc(t)}</h2><p class="m">${esc(m)}</p><button class="b${red?' red':''}" data-y="1">${esc(yes)}</button><button class="b" data-close>${esc(no)}</button>`,on:(a,b,h)=>{if(a.y){v=true;h.close(1)}},onclose:()=>r(v)})});
function toast(t,undo){const old=$('toast');old?.remove();clearTimeout(toast.t);if(!t)return;const e=document.createElement('div');e.id='toast';e.setAttribute('role','status');e.innerHTML=`<span>${esc(t)}</span>${undo?'<button>Undo</button>':''}`;const top=stack.at(-1);(top?top.el:document.body).append(e);if(undo)e.querySelector('button').onclick=()=>{toast();undo()};toast.t=setTimeout(()=>e.remove(),undo?9000:5000)}
window.liftBusy=()=>stack.length>0||tEnd>Date.now();

/* ---- steppers: tap, or press and hold to run ---- */
let swallow=false,rep;const endRep=()=>{clearTimeout(rep);clearInterval(rep)};
addEventListener('pointerdown',e=>{const b=e.target.closest?.('.pm');swallow=false;endRep();if(!b||Date.now()<lock)return;const h=stack.at(-1);rep=setTimeout(()=>{rep=setInterval(()=>{swallow=true;h?.o.step?.(b.dataset,h)},110)},420)});for(const t of['pointerup','pointercancel','scroll'])addEventListener(t,endRep,true);
const pm=(f,v,l,i='')=>`<button class="pm" data-f="${f}" data-v="${v}" data-i="${i}" aria-label="${v<0?'Less':'More'} ${esc(l)}">${I(v<0?IC.minus:IC.plus,22,2.6)}</button>`;
const big=(f,l,v,sub)=>`<div class="sp"><div><div class="ttl">${esc(l)}</div>${sub?`<div class="s">${esc(sub)}</div>`:''}</div>${pm(f,-1,l)}<input inputmode="decimal" data-f="${f}" value="${nf2(v)}" aria-label="${esc(l)}">${pm(f,1,l)}</div>`;
const nf2=v=>String(+(+v).toFixed(2)),num=s=>{const v=parseFloat(String(s).replace(',','.'));return isFinite(v)&&v>=0?v:null};

/* ---- train ---- */
const nextDay=()=>{const o=prog.order;const l=all().find(s=>o.includes(s.day)&&s.prog===prog.name);return l?o[(o.indexOf(l.day)+1)%o.length]:o[0]};
const day=()=>draft?.day||(prog?.days[pday]?pday:nextDay()),list=()=>prog?.days[day()]||[];
let dt;const store=d=>{d.ts=Date.now();LS.set('draft',d);clearTimeout(dt);const c=copy(d);dt=setTimeout(()=>{if(db)put(()=>db.doc('draft/current').set(c)).catch(()=>{})},700)};
const keep=()=>store(draft||{day:nextDay(),ex:{},kg:{},note:''});
function last(k,n=1){const o=[];for(const s of all()){const e=s.ex.find(e=>e.k===k);if(e?.sets.length)o.push({s,e});if(o.length>=n)break}return n===1?o[0]:o}
const fs=sets=>{const o=[];for(const[k,r]of sets){const l=o.at(-1);l&&l[0]===k?l[1].push(r):o.push([k,[r]])}return o.map(([k,r])=>(k?nf(k,1)+' × ':'')+r.join(', ')).join(' · ')};
const kgOf=e=>draft?.kg[e.k]??tgt(e).K[0],kgAt=(e,i)=>{const K=tgt(e).K;return Math.max(0,+(kgOf(e)+K[Math.min(i,K.length-1)]-K[0]).toFixed(2))},repAt=(e,i)=>{const R=tgt(e).R;return R[Math.min(i,R.length-1)]};
const slots=e=>draft?.ex[e.k]||[],size=e=>Math.max(tgt(e).n,slots(e).length),doneN=e=>slots(e).filter(Boolean).length,openAt=e=>{const a=slots(e);for(let i=0;i<size(e);i++)if(!a[i])return i;return-1};
const unit=e=>{const[u,...r]=(e.unit||'kg').split(' ');return[u==='bodyweight'?'':u,r.join(' ')]};
const wt=(e,v)=>!e.step||!v&&/added/.test(e.unit)?'Bodyweight':`${nf(v,2)} ${unit(e)[0]}`;
const wtH=(e,v)=>!e.step||!v&&/added/.test(e.unit)?'<span class="m">Bodyweight</span>':`<span class="n">${nf(v,2)}<span class="u">${esc(unit(e)[0])}</span></span>${unit(e)[1]&&unit(e)[1]!=='added'?`<div class="s">${esc(unit(e)[1])}</div>`:''}`;
const restT=s=>!s?'no rest':s>=120&&s%60===0?s/60+' min rest':s+' s rest';
const plan=e=>{const T=tgt(e);return(same(T.R)?`${T.n} × ${T.R[0]}`:T.R.join(', ')+' reps')+(e.each?' each arm':'')};
/* The set to do next: stay on the exercise last logged, swap back and forth for a superset (an exercise with no rest pairs with the one after it), then carry on down the list. */
function upNext(){const L=list(),i=L.findIndex(e=>e.k===draft?.cur),free=e=>e&&openAt(e)>=0;let e;
 if(i>=0){if(!L[i].rest&&free(L[i+1]))e=L[i+1];else if(L[i-1]&&!L[i-1].rest&&free(L[i-1]))e=L[i-1];else if(free(L[i]))e=L[i];else e=L.slice(i+1).find(free)}
 e=e||L.find(free);return e?{e,i:openAt(e)}:null}
const tot=()=>{const L=list();return{n:L.reduce((a,e)=>a+size(e),0),d:L.reduce((a,e)=>a+doneN(e),0)}};
const guess=()=>Math.round(list().reduce((a,e)=>a+tgt(e).n*((e.each?75:40)+(e.rest||10)),0)/300)*5;
const mins0=()=>draft?.t0?Math.max(0,Math.round((Date.now()-draft.t0)/6e4)):0;

function train(){
 if(!prog)return ready?'':`<div class="g empty">Loading your program</div>`;
 const L=list(),d=day(),act=!!draft,T=tot();let h='';
 if(!act)h+=seg('day',prog.order.map(x=>[x,x]),d)+`<div style="height:20px"></div>`;
 h+=`<div class="hero">${ring(act?T.d/T.n:0,112,15,act?`<span class="n" style="font-size:30px;line-height:1">${T.d}</span><span class="s">of ${T.n}</span>`:`<span style="color:var(--t)">${I(IC.train,40,2)}</span>`)}<div>${act?`${draft.t0?`<div class="big n" id="el">${mins0()}<span class="u">min</span></div>`:'<div class="big">Ready</div>'}<p class="m">${T.d===T.n?'Every set done':T.n-T.d+(T.n-T.d===1?' set':' sets')+' to go'}</p>`:`<div class="big">${L.length} exercises</div><p class="m">${T.n} sets, about ${guess()} min</p>`}</div></div>`;
 if(!act)h+=`<button class="b go" data-a="start">Start ${esc(d)}</button>`+ready3();
 h+=`<section${act?' style="margin-top:8px"':''}>${act?'':'<h2>Plan</h2>'}<div class="g">`+L.map(e=>{const a=slots(e),n=size(e),ok=act&&doneN(e)>=n,l=last(e.k);
  return`<button class="r${ok?' done':''}" data-ex="${esc(e.k)}"><span class="a"><span class="ttl" style="display:block">${esc(e.name)}</span><span class="m" style="display:block">${esc(plan(e))}${act?'':', '+restT(e.rest)}</span>${act?`<span class="pips">${Array.from({length:n},(_,i)=>`<span class="pip${a[i]?' on':''}${pop===e.k+i?' pop':''}">${a[i]?a[i][1]:''}</span>`).join('')}</span>`:''}</span><span class="v">${ok?`<span class="tick">${I(IC.tick,24,2.8)}</span>`:wtH(e,kgOf(e))}</span>${CH}</button>`}).join('')+'</div></section>';pop='';
 if(act)h+=`<section><div class="g"><button class="r" data-a="note"><span class="a"><span class="ttl" style="display:block">Session note</span><span class="m">${esc(draft.note||'Sleep, niggles, machine taken')}</span></span>${CH}</button></div></section><section><button class="b${T.d===T.n?' go':''}" data-a="finish">Finish ${esc(d)}</button></section>`;
 return h;
}
/* this morning's readings next to the usual, for a look before lifting */
function ready3(){const t=iso(),o=[['sleep','Sleep'],['hrv','HRV'],['rhr','Resting HR']].map(([k,n])=>{const d=[t,add(t,-1)].find(d=>H[d]?.[k]!=null);if(!d)return'';const b=[];for(let i=1;i<=60;i++){const v=H[add(d,-i)]?.[k];if(v!=null)b.push(v)}const m=M[k];return`<button data-met="${k}"><span class="s">${n}${d===t?'':', yesterday'}</span><span class="n">${nf(H[d][k],m.d||0)}<small>${m.u}</small></span><span class="s">${b.length>4?'usually '+nf(mean(b),m.d||0):'&nbsp;'}</span></button>`});return o.every(Boolean)?`<div class="g tri" style="margin-top:20px">${o.join('')}</div>`:''}

/* the bar above the tabs while a workout is running */
function acc(){
 const a=$('acc');a.hidden=!draft||!prog;if(a.hidden)return dock();const u=upNext(),r=Math.ceil((tEnd-Date.now())/1000);
 a.innerHTML=`<div id="rs"${r>-20&&tEnd?'':' hidden'}><div class="rest"><span class="n" id="tt" role="timer"></span><button data-a="r+">+30 s</button><button data-a="r0">Skip rest</button></div><div class="prog"><i id="tb"></i></div></div><div class="now">`+(u?`<button class="who" data-ex="${esc(u.e.k)}">${ring(doneN(u.e)/size(u.e),42,6)}<span><span class="ttl">${esc(u.e.name)}</span><span class="s">Set ${u.i+1} of ${size(u.e)}, ${repAt(u.e,u.i)} × ${esc(wt(u.e,kgAt(u.e,u.i)).replace('Bodyweight','BW'))}</span></span></button><button class="b go" data-a="log">Log set</button>`:`<span class="who">${ring(1,42,6)}<span><span class="ttl">All sets done</span><span class="s">${tot().d} sets logged</span></span></span><button class="b go" data-a="finish">Finish</button>`)+'</div>';
 tick();dock();
}
const dock=()=>document.documentElement.style.setProperty('--dock',$('dock').offsetHeight+'px');

function start(){const d=day();draft={day:d,ex:{},kg:{},note:'',ts:0,on:1};pday=null;toast();keep();draw();scrollTo(0,0);hold(500)}
function restore(was,t){draft=was;tEnd=t;if(!t)stop();keep();draw()}
/* log one set: opens filled in with the target, nothing is saved until Save */
function logSheet(k,i){
 const e=list().find(e=>e.k===k);i=i??openAt(e);if(i<0)i=size(e);const T=tgt(e),l=last(k),s={r:repAt(e,i),kg:e.step?kgAt(e,i):0},z={...s},prev=l?.e.sets[i],inc=e.step||2.5;
 const setv=(f,v,h)=>{s[f]=Math.max(0,+v.toFixed(2));const n=h.el.querySelector(`input[data-f="${f}"]`);if(n)n.value=nf2(s[f]);lab(h)},lab=h=>h.el.querySelector('[data-a=save]').textContent=`Save ${nf2(s.r)} ${s.r===1?'rep':'reps'}${e.step?' at '+wt(e,s.kg):''}`;
 open({edit:1,title:()=>e.name,sub:()=>`Set ${i+1} of ${Math.max(size(e),i+1)}${e.each?', each arm':''}`,dirty:()=>s.r!==z.r||s.kg!==z.kg,
  body:()=>`<div class="g">${big('r','Reps',s.r,'Target '+repAt(e,i))}${e.step?big('kg','Weight',s.kg,e.unit):''}</div>${prev||e.note?`<p class="s fn">${prev?`Last time, set ${i+1}: ${prev[1]} ${e.step?'at '+esc(wt(e,prev[0])):'reps'}. `:''}${esc(e.note||'')}</p>`:''}`,
  foot:()=>'<button class="b go" data-a="save"></button>',after:d=>lab({el:d}),
  step:(a,h)=>setv(a.f,s[a.f]+ +a.v*(a.f==='kg'?inc:1),h),input:(n,h)=>{const v=num(n.value);if(v!=null){s[n.dataset.f]=n.dataset.f==='r'?Math.round(v):v;lab(h)}},change:(n,h)=>setv(n.dataset.f,s[n.dataset.f],h),
  on(a,b,h){if(a.f){h.o.step(a,h);return}if(a.a!=='save'||!draft)return;const was=copy(draft),t0=tEnd;const x=draft.ex[k]=draft.ex[k]||[];while(x.length<i)x.push(null);x[i]=[s.kg,s.r];if(s.kg!==z.kg)draft.kg[k]=+(s.kg-T.K[Math.min(i,T.K.length-1)]+T.K[0]).toFixed(2);draft.cur=k;draft.t0=draft.t0||Date.now();pop=k+i;keep();
   h.close(1);const more=upNext();if(e.rest&&more)rest(e.rest);else stop();draw();setTimeout(()=>toast(`Set ${i+1} saved`,()=>restore(was,t0)),280)}});
}
/* a list of sets being edited. s.a holds [kg,reps] or null for a planned set not done */
const rowsH=(s,e,id='')=>s.a.map((x,i)=>x?`<div class="sr${e.step?'':' bw'}"><button class="rm" data-f="rm" data-i="${id}${i}" aria-label="Remove set ${i+1}">${I(IC.rm,24,2)}</button>${e.step?`<div><div class="mini">${pm('kg',-1,'weight, set '+(i+1),id+i)}<input inputmode="decimal" data-f="kg" data-i="${id}${i}" value="${nf2(x[0])}" aria-label="Weight, set ${i+1}">${pm('kg',1,'weight, set '+(i+1),id+i)}</div><span class="s">${esc(unit(e)[0]||'kg')}</span></div>`:`<span class="m">Set ${i+1}</span>`}<div><div class="mini">${pm('r',-1,'reps, set '+(i+1),id+i)}<input inputmode="numeric" data-f="r" data-i="${id}${i}" value="${nf2(x[1])}" aria-label="Reps, set ${i+1}">${pm('r',1,'reps, set '+(i+1),id+i)}</div><span class="s">reps</span></div></div>`:`<div class="sr nd"><span>Set ${i+1}, not done</span><button class="lk" data-f="fill" data-i="${id}${i}">Add it</button></div>`).join('')+`<button class="r" data-f="more" data-i="${id}0" style="color:var(--t);min-height:52px">${I(IC.plus,20,2.6)}<span>Add a set</span></button>`;
function rowsOn(a,s,e,i){const c=s.a[i];if(a.f==='rm'){if(i<(s.n||0))s.a[i]=null;else s.a.splice(i,1)}else if(a.f==='fill')s.a[i]=e.fill(i);else if(a.f==='more'){const l=s.a.filter(Boolean).at(-1);s.a.push(l?[...l]:e.fill(s.a.length))}else if(c&&a.f==='kg')c[0]=Math.max(0,+(c[0]+ +a.v*(e.step||2.5)).toFixed(2));else if(c&&a.f==='r')c[1]=Math.max(0,c[1]+ +a.v)}
const rowsIn=(n,c)=>{const v=num(n.value);if(c&&v!=null)c[n.dataset.f==='kg'?0:1]=n.dataset.f==='kg'?v:Math.round(v)};
const redrawRows=(h,a)=>{const t=h.el.querySelector('.sb').scrollTop;if(a.f==='kg'||a.f==='r')return false;h.draw();h.el.querySelector('.sb').scrollTop=t;return true};
function editSets(k){
 const e=list().find(e=>e.k===k),n=tgt(e).n,s={n,a:Array.from({length:size(e)},(_,i)=>slots(e)[i]?[...slots(e)[i]]:null)},z=JSON.stringify(s.a),E={...e,fill:i=>[e.step?kgAt(e,i):0,repAt(e,i)]};
 const put1=(a,h)=>{rowsOn(a,s,E,+a.i);if(!redrawRows(h,a)){const c=s.a[+a.i],m=h.el.querySelector(`input[data-f="${a.f}"][data-i="${a.i}"]`);if(c&&m)m.value=nf2(c[a.f==='kg'?0:1])}};
 open({edit:1,title:()=>'Edit sets',sub:()=>e.name,dirty:()=>JSON.stringify(s.a)!==z,body:()=>`<div class="g">${rowsH(s,e)}</div>`,foot:()=>'<button class="b go" data-a="save">Save changes</button>',step:put1,input:t=>rowsIn(t,s.a[+t.dataset.i]),
  on(a,b,h){if(a.f){put1(a,h);return}if(a.a!=='save'||!draft)return;const was=copy(draft),t0=tEnd;const T=tgt(e);if(same(T.R)&&same(T.K))s.a=s.a.filter(Boolean);while(s.a.length&&!s.a.at(-1))s.a.pop();draft.ex[k]=s.a;keep();h.close(1);draw();stack.at(-1)?.draw();setTimeout(()=>toast('Sets updated',()=>{restore(was,t0);stack.at(-1)?.draw()}),280)}});
}
/* one exercise: read only, with the way in to logging and editing */
function exSheet(k){
 const e=list().find(e=>e.k===k);if(!e)return;
 open({title:()=>e.name,sub:()=>e.note||'',body(){const T=tgt(e),L=last(k,4),a=slots(e);
   return`<div class="g tri"><div><span class="s">Target</span><span class="n">${same(T.R)?T.n+' × '+T.R[0]:T.R.length+' sets'}</span><span class="s">${e.each?'each arm':same(T.R)?'&nbsp;':T.R.join(', ')}</span></div><div><span class="s">Weight</span><span class="n">${e.step&&!(!kgOf(e)&&/added/.test(e.unit))?nf(kgOf(e),2)+`<small>${esc(unit(e)[0])}</small>`:'BW'}</span><span class="s">${e.est?'estimate':esc(unit(e)[1])||'&nbsp;'}</span></div><div><span class="s">Rest</span><span class="n">${e.rest?e.rest+'<small>s</small>':'None'}</span><span class="s">${e.rest?'&nbsp;':'straight on'}</span></div></div>`
   +(draft?`<div class="hd2"><h3 class="h2" style="font-size:20px">Today</h3>${doneN(e)?'<button class="lk" data-a="edit">Edit sets</button>':''}</div><div class="g">${a.some(Boolean)?a.map((x,i)=>x?`<div class="r" style="min-height:48px"><span class="a m">Set ${i+1}</span><span class="v"><span class="n">${x[1]}<span class="u">reps</span></span>${e.step?` <span class="m">at ${esc(wt(e,x[0]))}</span>`:''}</span></div>`:'').join(''):'<div class="empty">No sets logged yet</div>'}</div>`:'')
   +(L.length?`<h3 class="h2">Recent</h3><div class="g">${L.map(z=>`<div class="r" style="min-height:52px"><span class="a m">${esc(fd(z.s.date))}</span><span class="v" style="white-space:normal">${esc(fs(z.e.sets))}</span></div>`).join('')}<button class="r" data-a="all" style="min-height:52px"><span class="a">All progress</span>${CH}</button></div>`:'<p class="s fn">First time doing this one in Lift Log.</p>')},
  foot:()=>draft&&openAt(e)>=0?`<button class="b go" data-a="log">Log set ${openAt(e)+1}</button>`:draft?'<button class="b" data-a="log">Log an extra set</button>':'',
  on(a,b,h){if(a.a==='edit')editSets(k);if(a.a==='all')liftSheet(k);if(a.a==='log'){h.close(1);setTimeout(()=>logSheet(k),200)}}});
}
function noteSheet(){let v=draft.note||'';const z=v;open({edit:1,title:()=>'Session note',dirty:()=>v!==z,body:()=>`<textarea rows="5" aria-label="Session note" placeholder="Sleep, niggles, machine taken">${esc(v)}</textarea>`,foot:()=>'<button class="b go" data-a="save">Save note</button>',input:t=>v=t.value,on(a,b,h){if(a.a==='save'&&draft){draft.note=v.trim();keep();h.close(1);draw()}}})}
function runMenu(){open({title:()=>day(),sub:()=>`${tot().d} of ${tot().n} sets logged`,body:()=>`<div class="g"><button class="r" data-a="finish"><span class="a">Finish workout</span>${CH}</button><button class="r" data-a="note"><span class="a">Session note</span>${CH}</button><button class="r" data-a="set"><span class="a">Settings</span>${CH}</button></div><div class="g"><button class="r red" data-a="drop">${tot().d?'Discard this workout':'Cancel this workout'}</button></div>`,
 async on(a,b,h){if(a.a==='drop'){if(tot().d&&!await ask('Discard this workout?',`The ${tot().d} ${tot().d===1?'set':'sets'} you logged will be removed.`,'Discard workout'))return;const was=copy(draft);h.close(1);stop();draft=null;keep();draw();scrollTo(0,0);if(Object.values(was.ex).some(x=>x.some(Boolean)))setTimeout(()=>toast('Workout discarded',()=>restore(was,0)),280);return}
  h.close(1);setTimeout(()=>({finish,note:noteSheet,set:settings})[a.a]?.(),220)}})}

/* ---- finishing ---- */
const sets=e=>slots(e).filter(Boolean);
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
const calcN=()=>{nexts={};for(const e of list())if(e.plan)nexts[e.k]=planRule(e);else if(e.step||e.rule==='reps')nexts[e.k]=rule(e)};
function best(){const o=[],A=all();for(const e of list()){const s=sets(e);if(!s.length)continue;const f=s.some(x=>x[0])?e1:x=>x[1],old=A.flatMap(z=>z.ex.filter(x=>x.k===e.k).flatMap(x=>x.sets.map(f)));const v=Math.max(...s.map(f));if(old.length>3&&v>Math.max(...old)+1e-6){const t=s.reduce((a,b)=>f(b)>f(a)?b:a);o.push(`${e.name}, ${t[0]?nf(t[0],2)+' kg × ':''}${t[1]}${t[0]?'':' reps'}`)}}return o}
function finish(){
 if(!tot().d){toast('Log at least one set first');return}let adj=false,date=iso();move=canMove()&&(prog.advance?.[draft.day]==='always'||planned().every(e=>sets(e).length&&cleared(e)));calcN();
 const L=list(),T=tot(),miss=L.filter(e=>doneN(e)<tgt(e).n),pb=best(),reps=L.reduce((a,e)=>a+sets(e).reduce((t,x)=>t+x[1]*(e.each?2:1),0),0),now=e=>{const T=tgt(e);return e.step||e.plan?T.base:e.reps};
 const step=(a,h)=>{const e=L.find(e=>e.k===a.i),x=nexts[a.i],v=+a.v;if(!x)return;if(e.step||e.plan)x.kg=Math.max(0,+(x.kg+v*(e.step||1)).toFixed(2));else x.reps=Math.max(1,x.reps+v);x.why='Your call';const n=h.el.querySelector(`[data-n="${CSS.escape(a.i)}"]`);n.querySelector('b').textContent=e.step||e.plan?nf(x.kg,2):x.reps;n.querySelector('.s').textContent=x.why};
 const row=e=>{const x=nexts[e.k],w=e.step||e.plan,v=w?x.kg:x.reps,o=now(e),u=w?unit(e)[0]||'kg':'reps';return adj?`<div class="r" data-n="${esc(e.k)}" style="padding-right:8px"><span class="a"><span class="ttl" style="display:block">${esc(e.name)}</span><span class="s">${esc(x.why)}</span></span><span class="mini" style="flex:none;width:156px">${pm('n',-1,e.name,e.k)}<b class="n" style="font-size:20px">${nf(v,2)}</b>${pm('n',1,e.name,e.k)}</span></div>`:`<div class="r"><span class="a"><span class="ttl" style="display:block">${esc(e.name)}</span><span class="s">${esc(x.why)}</span></span><span class="v nxt">${v!==o?`<s class="n">${nf(o,2)}</s><span class="ch-r" style="margin:0">${I(IC.ch,12,3)}</span>`:''}<span class="n${v>o?' up':''}">${nf(v,2)}<span class="u">${esc(u)}</span></span></span></div>`};
 open({cls:'tall',title:()=>'Finish '+draft.day,sub:()=>miss.length?`Not finished: ${miss.map(e=>e.name).join(', ')}`:'Every planned set done',
  body(){const N=L.filter(e=>nexts[e.k]),w=wkOf(draft.day);return`<div class="g tri"><div><span class="s">Sets</span><span class="n">${T.d}<small>of ${T.n}</small></span></div><div><span class="s">Reps</span><span class="n">${nf(reps)}</span></div><div><span class="s">Time</span><span class="n">${mins0()}<small>min</small></span></div></div>`
   +(pb.length?`<h3 class="h2">New ${pb.length>1?'bests':'best'}</h3><div class="g">${pb.map(t=>`<div class="r" style="min-height:50px"><span style="color:var(--t)">${I(IC.up,20,2.8)}</span><span class="a">${esc(t)}</span></div>`).join('')}</div>`:'')
   +`<div class="hd2"><h3 class="h2" style="font-size:20px">Next ${esc(draft.day)}</h3><button class="lk" data-a="adj">${adj?'Done':'Change'}</button></div>`
   +(planned().length?canMove()?`<div style="margin-bottom:12px">${seg('wk',[['1','Move to week '+(w+1)],['','Stay on week '+w]],move?'1':'')}</div>`:`<p class="s fn">Last week of the plan for ${esc(draft.day)}.</p>`:'')+`<div class="g">${N.map(row).join('')}</div>`
   +`<h3 class="h2">Details</h3><div class="g">${adj?`<label class="r"><span class="a">Date</span><input type="date" value="${date}" max="${iso()}" style="background:none;border:0;text-align:right;min-height:44px"></label>`:`<div class="r" style="min-height:52px"><span class="a">Date</span><span class="m">${date===iso()?'Today':esc(fd(date))}</span></div>`}<div class="r" style="min-height:52px"><span class="a">Note</span><span class="m" style="text-align:right">${esc(draft.note||'None')}</span></div></div>`},
  foot:()=>'<button class="b go" data-a="save">Save workout</button>',step,change:t=>{if(t.type==='date')date=t.value&&t.value<=iso()?t.value:iso()},
  async on(a,b,h){if(a.f){step(a,h);return}if(a.a==='adj'){adj=!adj;const t=h.el.querySelector('.sb').scrollTop;h.draw();h.el.querySelector('.sb').scrollTop=t;return}if(b.closest('[data-seg=wk]')){move=!!a.k;calcN();h.draw();return}
   if(a.a!=='save'||!draft)return;if(!db){h.err('Still connecting. Your sets are kept on this phone, try again shortly.');return}b.disabled=true;b.textContent='Saving';
   const was=copy(draft),p0=copy(prog),dy=draft.day,doc={date,day:dy,prog:prog.name,note:(draft.note||'').trim(),ex:L.filter(e=>sets(e).length).map(e=>{const T=tgt(e),o={k:e.k,n:e.name,t:[T.n,T.R[0]],sets:sets(e)},g=groupOf(e.k,{g:e.g,n:e.name});if(!same(T.R))o.tr=T.R;if(g)o.g=g;return o}),saved:Date.now()};if(planned().length)doc.wk=wkOf(dy);
   try{const id=draft.nid||(draft.nid='s'+Date.now().toString(36)+Math.random().toString(36).slice(2,8));await put(()=>db.doc('sessions/'+id).set(doc));
    const p=copy(prog);if(move)p.week={...p.week,[dy]:wkOf(dy)+1};for(const e of p.days[dy]){const x=nexts[e.k];if(!x)continue;if(x.kg!==e.kg)e.est=false;if(e.step||e.plan)e.kg=x.kg;if(x.reps)e.reps=x.reps}await put(()=>db.doc('config/program').set(p));prog=p;LS.set('prog',p);
    sess=sess.filter(s=>s.id!==id);sess.push({...doc,id});draft=null;pday=null;stop();keep();h.close(1);build();go('train');
    setTimeout(()=>toast(`${dy} saved. Next up: ${day()}`,async()=>{try{await put(()=>db.doc('sessions/'+id).delete());await put(()=>db.doc('config/program').set(p0));prog=p0;LS.set('prog',p0);sess=sess.filter(s=>s.id!==id);restore(was,0)}catch{toast('Could not undo, try again')}}),320);
   }catch(x){console.warn('save',x);b.disabled=false;b.textContent='Save workout';h.err('Could not save. Your sets are still here, try again.')}}});
}

/* ---- rest timer ---- */
function rest(s){tEnd=Date.now()+s*1000;tLen=s;beeped=false;LS.set('rest',[tEnd,tLen]);try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();ac.resume()}catch{}run();navigator.wakeLock?.request('screen').then(w=>{wake?.release();wake=w}).catch(()=>{})}
const run=()=>{clearInterval(tInt);tInt=setInterval(tick,250)};
function tick(){const b=$('rs');if(!tEnd||!b)return;const r=Math.ceil((tEnd-Date.now())/1000);if(r<-20){stop();return}$('tb').style.width=Math.max(0,Math.min(100,(tEnd-Date.now())/10/tLen))+'%';if(r>0){$('tt').textContent=Math.floor(r/60)+':'+String(r%60).padStart(2,'0');return}$('tt').textContent='Go';if(!beeped){beeped=true;wake?.release();wake=null;try{for(const t of[0,.25]){const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=880;g.gain.value=.2;o.connect(g).connect(ac.destination);o.start(ac.currentTime+t);o.stop(ac.currentTime+t+.14)}}catch{}}}
const stop=()=>{clearInterval(tInt);tEnd=0;LS.set('rest',null);wake?.release();wake=null;const b=$('rs');if(b){b.hidden=true;dock()}};
{const r=LS.get('rest');if(r&&draft&&r[0]>Date.now()){[tEnd,tLen]=r;beeped=false;run()}}
setInterval(()=>{const e=$('el');if(e&&draft)e.firstChild.nodeValue=mins0()},20000);

/* ---- charts ---- */
function chart(el,o){
 const W=el.clientWidth||340,Ht=232,L=6,R=46,T=30,B=26,col=o.col||'var(--t)';if(!o.pts.length){el.innerHTML='<div class="empty">Nothing recorded in this range</div>';return}
 let xs=o.pts.map(p=>p.x),ys=[...o.pts.map(p=>p.y),...(o.line||[]).map(p=>p.y)],x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);if(o.y){[y0,y1]=o.y}
 if(x0===x1){x0-=1;x1+=1}if(y0===y1){y0-=Math.abs(y0*.1)||1;y1+=Math.abs(y1*.1)||1}
 const raw=(y1-y0)/3,p=10**Math.floor(Math.log10(raw)),st=[1,2,2.5,5,10].find(m=>m*p>=raw)*p;y0=Math.floor(y0/st)*st;y1=Math.ceil(y1/st)*st;
 const px=o.dots?14:0,X=x=>L+px+(x-x0)/(x1-x0)*(W-L-R-px*2),Y=y=>T+(y1-y)/(y1-y0)*(Ht-T-B),id='a'+Math.random().toString(36).slice(2,7);let s=`<svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="${esc(o.label)}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${col}" stop-opacity=".34"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>`;
 for(let v=y0;v<=y1+st/9;v+=st)s+=`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:rgba(120,120,128,.36);stroke-width:.7"/><text x="${W-R+8}" y="${Y(v)+4}">${nf(v,2)}</text>`;
 s+=`<text x="${X(x0)}" y="${Ht-6}" text-anchor="${o.dots?'middle':'start'}">${esc(o.fx(x0))}</text><text x="${X(x1)}" y="${Ht-6}" text-anchor="${o.dots?'middle':'end'}">${esc(o.fx(x1))}</text>`;if(o.mid)s+=`<text x="${(L+W-R)/2}" y="${Ht-6}" text-anchor="middle">${esc(o.mid)}</text>`;
 const ln=o.line||(o.dots?null:o.pts);
 if(o.line||o.dots)for(const p of o.pts)s+=`<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${o.dots?6:2.2}" style="fill:${col};fill-opacity:${o.dots?.72:.36}"/>`;
 if(ln){let g=[],d='',ar='';const f=()=>{if(g.length>1){d+='M'+g.join('L');ar+=`M${g[0].split(' ')[0]} ${Ht-B}L${g.join('L')}L${g.at(-1).split(' ')[0]} ${Ht-B}Z`}g=[]};let pv;for(const p of ln){if(pv!=null&&o.brk&&p.x-pv>o.brk)f();g.push(X(p.x).toFixed(1)+' '+Y(p.y).toFixed(1));pv=p.x}f();s+=`<path d="${ar}" fill="url(#${id})"/><path d="${d}" style="fill:none;stroke:${col};stroke-width:2.6;stroke-linejoin:round;stroke-linecap:round"/>`;const e=ln.at(-1);s+=`<circle cx="${X(e.x)}" cy="${Y(e.y)}" r="4.5" style="fill:${col};stroke:#242427;stroke-width:2"/>`}
 el.innerHTML=s+`<g class="hv" visibility="hidden"><line y1="${T-4}" y2="${Ht-B}" style="stroke:rgba(235,235,245,.5);stroke-width:1"/><circle r="5.5" style="fill:#fff;stroke:${col};stroke-width:3"/></g></svg><div class="tip" hidden></div>`;
 const sv=el.firstChild,tp=el.lastChild,hv=sv.querySelector('.hv');
 sv.onpointermove=sv.onpointerdown=ev=>{const b=sv.getBoundingClientRect(),mx=ev.clientX-b.left,my=ev.clientY-b.top;let best,bd=1e9;for(const p of o.pts){const d=o.dots?Math.hypot(X(p.x)-mx,Y(p.y)-my):Math.abs(X(p.x)-mx);if(d<bd){bd=d;best=p}}tp.hidden=false;tp.textContent=best.t;const c=hv.lastChild,l=hv.firstChild;c.setAttribute('cx',X(best.x));c.setAttribute('cy',Y(best.y));l.setAttribute('x1',X(best.x));l.setAttribute('x2',X(best.x));hv.setAttribute('visibility','visible');tp.style.left=Math.max(0,Math.min(W-tp.offsetWidth,X(best.x)-tp.offsetWidth/2))+'px'};
 sv.onpointerleave=()=>{tp.hidden=true;hv.setAttribute('visibility','hidden')};
}
/* the last few readings, evenly spaced, with the line broken where more than 3 weeks are missing */
const spark=(A,col='var(--t)',w=72,h=30,brk=0)=>{if(A.length<2)return'';const P=A.map((p,i)=>({x:i,y:p.y})),x0=0,x1=P.length-1,ys=P.map(p=>p.y),a=Math.min(...ys),b=Math.max(...ys),X=x=>3+(x-x0)/((x1-x0)||1)*(w-6),Y=y=>b===a?h/2:3+(b-y)/(b-a)*(h-6);return`<svg class="spark" width="${w}" height="${h}" aria-hidden="true"><path d="${P.map((p,i)=>(!i||brk&&A[i].x-A[i-1].x>brk?'M':'L')+X(p.x).toFixed(1)+' '+Y(p.y).toFixed(1)).join('')}" style="fill:none;stroke:${col};stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/><circle cx="${X(x1)}" cy="${Y(P.at(-1).y)}" r="2.8" style="fill:${col}"/></svg>`};
const xd=s=>gap('2015-01-01',s),dx=(x,y)=>fd(add('2015-01-01',Math.round(x)),y);

/* ---- lifts ---- */
const e1=([k,r])=>r<1?0:r===1?k:k*(1+r/30);
const F={e1:a=>Math.max(...a.map(e1)),top:a=>Math.max(0,...a.filter(x=>x[1]).map(x=>x[0])),vol:a=>a.reduce((t,x)=>t+x[0]*x[1],0),reps:a=>a.reduce((t,x)=>t+x[1],0)};
const pts=(k,m)=>all().reverse().map(s=>({s,e:s.ex.find(e=>e.k===k)})).filter(z=>z.e?.sets.length).map(z=>({x:xd(z.s.date),y:+F[m](z.e.sets).toFixed(1),z})).filter(p=>p.y>0);
const BIG=['bench','squat','dead','ohp'],loaded=k=>all().some(s=>s.ex.some(e=>e.k===k&&e.sets.some(x=>x[0])));
const mon=d=>D(d).toLocaleDateString('en-AU',{month:'long',year:'numeric'});
const byMonth=(a,f,row)=>{let h='',m='';for(const x of a){const n=mon(f(x));if(n!==m){h+=(m?'</div></section>':'')+`<section><h2>${n}</h2><div class="g">`;m=n}h+=row(x)}return h+(m?'</div></section>':'')};
function lifts(){
 let h=seg('lv',[['lifts','Lifts'],['gym','Sessions'],['other','Other training']],lview);const A=all();
 if(lview==='lifts'){const ks=[...new Set(A.flatMap(s=>s.ex.map(e=>e.k)))];if(!ks.length)return h+'<section><div class="g empty">Your lifts show up here after the first session</div></section>';
  const B=BIG.filter(k=>ks.includes(k)),row=k=>{const ld=loaded(k),P=pts(k,ld?'e1':'reps');if(!P.length)return'';const t=P.at(-1).z,s=t.e.sets.reduce((a,b)=>(ld?e1(b)>e1(a):b[1]>a[1])?b:a);return`<button class="r" data-lift="${esc(k)}"><span class="a"><span class="ttl" style="display:block">${esc(nameOf(k))}</span><span class="s">${esc(fd(t.s.date,1))}</span></span>${spark(P.slice(-14),'var(--t)',60,28)}<span class="v" style="min-width:86px"><span class="n" style="font-size:18px">${ld&&s[0]?nf(s[0],1)+'<span class="u">kg</span> × '+s[1]:s[1]+'<span class="u">reps</span>'}</span></span>${CH}</button>`};
  if(B.length)h+=`<section><div class="tiles">${B.map(k=>{const P=pts(k,'e1'),v=P.at(-1).y,g=prog?.goals?.[k];return`<button class="tile" data-lift="${k}"><span class="ttl">${esc(nameOf(k))}</span><span class="n">${nf(v,1)}<span class="u">kg</span></span>${g?`<span class="goal"><i style="width:${Math.min(100,v/g*100)}%"></i></span><span class="s">Goal ${nf(g,1)} kg</span>`:`<span class="s" style="margin-top:6px">Best ${nf(Math.max(...P.map(p=>p.y)),1)} kg</span>`}</button>`}).join('')}</div><p class="s fn">Estimated one-rep max from your latest session.</p></section>`;
  const used=new Set(B);for(const d of prog?.order||[]){const o=prog.days[d].map(e=>e.k).filter(k=>ks.includes(k)&&!used.has(k));o.forEach(k=>used.add(k));if(o.length)h+=`<section><h2>${esc(d)}</h2><div class="g">${o.map(row).join('')}</div></section>`}
  const r=ks.filter(k=>!used.has(k)).sort((a,b)=>nameOf(a).localeCompare(nameOf(b)));if(r.length)h+=`<section><h2>Earlier programs</h2><div class="g">${r.map(row).join('')}</div></section>`;return h}
 if(lview==='gym'){h+=byMonth(A.slice(0,shown),s=>s.date,s=>`<button class="r" data-ses="${A.indexOf(s)}"><span class="a"><span class="ttl" style="display:block">${esc(s.day)}</span><span class="s">${esc(D(s.date).toLocaleDateString('en-AU',{weekday:'long',day:'numeric'}))}</span></span><span class="v m">${s.ex.reduce((a,e)=>a+e.sets.length,0)} sets${gym[s.date]?', '+gym[s.date].minutes+' min':''}</span>${CH}</button>`);if(A.length>shown)h+='<section><button class="b" data-a="more">Show more</button></section>';return h}
 const now=iso(),wkof=(a,b)=>other.filter(w=>{const g=gap(w.started.slice(0,10),now);return g>=a&&g<b}),s7=wkof(0,7),sum=(a,k)=>a.reduce((t,w)=>t+(+w[k]||0),0);
 if(!other.length)return h+'<section><div class="g empty">Workouts from your watch show up here</div></section>';
 h+=`<section><div class="g tri" style="margin:0"><div><span class="s">Last 7 days</span><span class="n">${nf(sum(s7,'minutes'))}<small>min</small></span></div><div><span class="s">On foot</span><span class="n">${nf(sum(s7,'km'),1)}<small>km</small></span></div><div><span class="s">Weekly average</span><span class="n">${nf(sum(wkof(0,28),'minutes')/4)}<small>min</small></span></div></div></section>`;
 h+=byMonth(other.slice(0,shown),w=>w.started.slice(0,10),w=>`<button class="r" data-wk="${other.indexOf(w)}"><span class="a"><span class="ttl" style="display:block">${esc(kind(w.type))}</span><span class="s">${esc(fd(w.started.slice(0,10)))}, ${esc(w.started.slice(11,16))}</span></span><span class="v m">${w.minutes} min${w.km?', '+nf(w.km,1)+' km':''}</span>${CH}</button>`);if(other.length>shown)h+='<section><button class="b" data-a="more">Show more</button></section>';return h;
}
function liftSheet(k){const ld=loaded(k);let m=ld?'e1':'reps';const nm=nameOf(k);
 open({cls:'tall',title:()=>nm,body(){const P=pts(k,m),b=P.at(-1),g=prog?.goals?.[k],mx=P.length?Math.max(...P.map(p=>p.y)):0,u=m==='reps'?'':'<span class="u">kg</span>',df=P.length?b.y-P[0].y:0;
   return(ld?seg('m',[['e1','Est. max'],['top','Top weight'],['vol','Volume'],['reps','Reps']],m):'')+(P.length?`<div class="figs">${[['Latest',b.y],['Best',mx],g&&(m==='e1'||m==='top')?['Goal',g]:['Since first',df]].map(([n,v])=>`<div><span class="s">${n}</span><div class="n">${n==='Since first'&&v>0?'+':''}${nf(v,1)}${u}</div></div>`).join('')}</div>`:'')+`<div class="ch"></div><h3 class="h2">History</h3><div class="g">${all().filter(s=>s.ex.some(e=>e.k===k&&e.sets.length)).slice(0,30).map(s=>`<div class="r" style="min-height:50px"><span class="a m">${esc(fd(s.date,1))}</span><span class="v" style="white-space:normal">${esc(fs(s.ex.find(e=>e.k===k).sets))}</span></div>`).join('')}</div>`},
  foot:()=>ld&&prog?`<button class="b" data-a="goal">${prog.goals?.[k]?'Change goal':'Set a goal'}</button>`:'',
  after(d){const P=pts(k,m);chart(d.querySelector('.ch'),{pts:P.map(p=>({...p,t:`${fd(p.z.s.date,1)}: ${nf(p.y,1)}${m==='reps'?' reps':' kg'}`})),label:nm+' over time',fx:x=>dx(x,1)})},on(a,b,h){if(a.a==='goal')goalSheet(k,h);if(a.k&&b.closest('[data-seg=m]')){m=a.k;h.draw()}}})}
/* a goal per lift, kept with the program. A new one starts at 15% over the heaviest weight lifted, rounded down to 2.5. */
function goalSheet(k,up){const g0=prog.goals?.[k],pr=Math.max(0,...all().flatMap(s=>s.ex.filter(e=>e.k===k).flatMap(e=>e.sets.filter(x=>x[1]>0).map(x=>x[0])))),sug=Math.floor(pr*1.15/2.5+1e-6)*2.5;let v=g0||sug;const z=v;
 const save=async g=>{const p=copy(prog);p.goals={...p.goals};if(g)p.goals[k]=g;else delete p.goals[k];await put(()=>db.doc('config/program').set(p));prog=p;LS.set('prog',p);draw();if(!up.shut)up.draw()};
 const setv=(x,h)=>{v=Math.max(0,+x.toFixed(2));h.el.querySelector('input').value=nf2(v)};
 open({edit:1,title:()=>g0?'Change goal':'Set a goal',sub:()=>nameOf(k),dirty:()=>v!==z,body:()=>`<div class="g">${big('kg','Goal',v,'kg')}</div><p class="s fn">Your heaviest so far is ${nf(pr,2)} kg. 15% over that is ${nf(sug,1)} kg.</p>${g0?'<div class="g"><button class="r red" data-a="rm">Remove goal</button></div>':''}`,foot:()=>'<button class="b go" data-a="save">Save goal</button>',
  step:(a,h)=>setv(v+ +a.v*2.5,h),input:n=>{const x=num(n.value);if(x!=null)v=x},change:(n,h)=>setv(v,h),
  async on(a,b,h){if(a.f){h.o.step(a,h);return}if(a.a!=='save'&&a.a!=='rm')return;if(!db){h.err('Still connecting, try again shortly');return}if(a.a==='save'&&!v){h.err('Enter a weight');return}try{await save(a.a==='save'?v:0);h.close(1);setTimeout(()=>toast(a.a==='save'?'Goal saved':'Goal removed',()=>save(g0).catch(()=>toast('Could not undo, try again'))),280)}catch{h.err('Could not save, try again')}}})}
function sesSheet(s){const mine=()=>sess.find(x=>x.id===s.id);
 open({title:()=>s.day,sub:()=>fd(s.date,1).replace(/ (\d\d)$/,' 20$1')+(s.prog?', '+s.prog:''),body(){const c=mine()||s,w=gym[c.date];return(w?`<div class="g tri"><div><span class="s">Time</span><span class="n">${w.minutes}<small>min</small></span></div><div><span class="s">Active energy</span><span class="n">${w.kj?nf(w.kj)+'<small>kJ</small>':'–'}</span></div><div><span class="s">Average heart</span><span class="n">${w.hr?w.hr+'<small>bpm</small>':'–'}</span></div></div>`:'')+`<div class="g">${c.ex.map(e=>`<div class="r"><span class="a"><span style="display:block" class="ttl">${esc(e.n||nameOf(e.k))}</span><span class="m">${esc(fs(e.sets))}</span></span></div>`).join('')}</div>${c.note?`<p class="m fn">${esc(c.note)}</p>`:''}${mine()?'':'<p class="s fn">From before Lift Log, so it can only be viewed.</p>'}`},
  foot:()=>mine()?'<button class="b" data-a="edit">Edit session</button>':'',on(a,b,h){if(a.a==='edit'){h.close(1);setTimeout(()=>editSes(s.id),220)}}})}
/* edits a copy, so nothing changes until Save */
function editSes(id){const o=sess.find(s=>s.id===id);if(!o)return;const s=copy(o),DF=defs(),z=JSON.stringify(s),E={},inf=e=>E[e.k]=E[e.k]||(c=>({step:c?c.step||(c.plan?1:0):e.sets.some(a=>a[0])?2.5:0,unit:c?.unit||'kg',fill:i=>{const l=e.sets.at(-1)||e.def;return l?[...l]:[0,10]}}))(DF[e.k]);
 const at=i=>{const p=String(i).split('.');return[s.ex[+p[0]],+p[1]]},go1=(a,h)=>{const[e,i]=at(a.i),w={a:e.sets,n:0};rowsOn(a,w,inf(e),i);if(!redrawRows(h,a)){const c=e.sets[i],m=h.el.querySelector(`input[data-f="${a.f}"][data-i="${a.i}"]`);if(c&&m)m.value=nf2(c[a.f==='kg'?0:1])}};
 const extra=()=>s.prog===prog?.name?(prog.days[s.day]||[]).filter(e=>!s.ex.some(x=>x.k===e.k)):[];
 open({cls:'tall',edit:1,title:()=>'Edit session',sub:()=>`${s.day}, ${fd(s.date)}`,dirty:()=>JSON.stringify(s)!==z,
  body:()=>s.ex.map((e,j)=>`<div><h3 class="h2" style="font-size:18px;margin:10px 0 8px 4px">${esc(e.n||nameOf(e.k))}</h3><div class="g">${rowsH({a:e.sets},inf(e),j+'.')}</div></div>`).join('')+(extra().length?`<h3 class="h2">Add an exercise</h3><div class="g">${extra().map(e=>`<button class="r" data-add="${esc(e.k)}" style="min-height:52px"><span style="color:var(--t)">${I(IC.plus,20,2.6)}</span><span class="a">${esc(e.name)}</span></button>`).join('')}</div>`:'')+`<h3 class="h2">Details</h3><div class="g"><label class="r"><span class="a">Date</span><input type="date" value="${s.date}" max="${iso()}" style="background:none;border:0;text-align:right;min-height:44px"></label></div><textarea rows="3" aria-label="Session note" placeholder="Session note">${esc(s.note)}</textarea><p class="s fn">Editing an old session leaves your next weights as they are.</p><div class="g"><button class="r red" data-a="del">Delete session</button></div>`,
  foot:()=>'<button class="b go" data-a="save">Save changes</button>',step:go1,input(t){if(t.tagName==='TEXTAREA')s.note=t.value;else if(t.type!=='date'){const[e,i]=at(t.dataset.i);rowsIn(t,e.sets[i])}},change(t){if(t.type==='date'&&t.value&&t.value<=iso())s.date=t.value},
  async on(a,b,h){if(a.f){go1(a,h);return}
   if(a.add){const e=DF[a.add],T=tgt(e,s.wk||1),g=groupOf(e.k,{g:e.g,n:e.name}),x={k:e.k,n:e.name,t:[T.n,T.R[0]],sets:[[T.base,T.R[0]]]};if(!same(T.R))x.tr=T.R;if(g)x.g=g;s.ex.push(x);redrawRows(h,{f:'x'});return}
   if(a.a==='del'){if(!await ask('Delete this session?',`${o.day}, ${fd(o.date)}. Your next weights stay as they are.`,'Delete session'))return;try{await put(()=>db.doc('sessions/'+id).delete());sess=sess.filter(x=>x.id!==id);build();h.close(1);draw();setTimeout(()=>toast('Session deleted',async()=>{const{id:_,...d}=o;await put(()=>db.doc('sessions/'+id).set(d));sess=sess.filter(x=>x.id!==id);sess.push(o);build();draw()}),300)}catch{h.err('Could not delete, try again')}return}
   if(a.a==='save'){s.ex=s.ex.filter(e=>e.sets.length);if(!s.ex.length){h.err('There are no sets left. Use Delete session instead.');return}if(!db){h.err('Still connecting, try again shortly');return}b.disabled=true;const{id:_,...d}=s;d.note=(d.note||'').trim();try{await put(()=>db.doc('sessions/'+id).set(d));sess=sess.filter(x=>x.id!==id);sess.push({...d,id});build();h.close(1);draw();setTimeout(()=>toast('Session updated',async()=>{const{id:_,...d}=o;await put(()=>db.doc('sessions/'+id).set(d));sess=sess.filter(x=>x.id!==id);sess.push(o);build();draw()}),300)}catch{b.disabled=false;h.err('Could not save, try again')}}}});
}
function wkSheet(w){open({title:()=>kind(w.type),sub:()=>`${fd(w.started.slice(0,10))} at ${w.started.slice(11,16)}`,body:()=>`<div class="g">${[['Time',w.minutes+' min'],w.km&&['Distance',nf(w.km,2)+' km'],w.km&&/walk|run/i.test(w.type)&&['Pace',(p=>Math.floor(p)+':'+String(Math.floor(p%1*60)).padStart(2,'0')+' a km')(w.minutes/w.km)],w.kj&&['Active energy',nf(w.kj)+' kJ'],w.hr&&['Average heart rate',w.hr+' bpm'],w.hrmax&&['Highest heart rate',w.hrmax+' bpm'],w.effort&&['Effort',w.effort+' of 10']].filter(Boolean).map(([a,b])=>`<div class="r" style="min-height:50px"><span class="a">${a}</span><span class="m">${b}</span></div>`).join('')}</div>`})}

/* ---- health ---- */
const build=()=>{H={};for(const d of Object.values(hdocs))for(const k in d.d)H[d.y+'-'+k]=d.d[k];for(const d in feed)H[d]={...H[d],...feed[d]};sort();
 const o={};for(const w of other)o[w.started.slice(0,10)]=(o[w.started.slice(0,10)]||0)+w.minutes;for(const d in o)H[d]={...H[d],out:o[d]}};
/* Watch workouts: the longest lifting-type one on a logged day is that gym session, and anything started within 45 minutes of it was still at the gym. The rest is other training. */
const mins=w=>+w.started.slice(11,13)*60+ +w.started.slice(14,16);
function sort(){gym={};other=[];const days=new Set(all().map(s=>s.date)),by={};for(const w of wk)(by[w.started.slice(0,10)]=by[w.started.slice(0,10)]||[]).push(w);
 for(const d in by){let g=null;if(days.has(d)){g=by[d].filter(w=>w.minutes>=20&&/strength|functional|other|hiit|interval|core/i.test(w.type)).sort((a,b)=>b.minutes-a.minutes)[0];if(g)gym[d]=g}
  for(const w of by[d])if(w!==g&&!(g&&mins(w)>=mins(g)&&mins(w)<=mins(g)+g.minutes+45))other.push(w)}other.sort((a,b)=>a.started<b.started?1:-1)}
const kind=t=>({Strength:'Strength training',Functional:'Functional strength',HIIT:'Interval training',Core:'Core training'})[t]||t.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^(.)(.*)$/,(_,a,b)=>a.toUpperCase()+b.toLowerCase());
const series=k=>Object.keys(H).sort().filter(d=>H[d][k]!=null).map(d=>({d,x:xd(d),y:H[d][k]}));
const roll=(P,win)=>P.map((p,i)=>{let t=0,n=0;for(let j=i;j>=0&&P[j].x>p.x-win;j--){t+=P[j].y;n++}return{x:p.x,y:t/n}});
const val=(k,v)=>`${nf(v,M[k].d||0)}${M[k].u?`<span class="u">${M[k].u}</span>`:''}`;
function health(){let h='';const t=iso(),when=d=>d===t?'Today':d===add(t,-1)?'Yesterday':fd(d,gap(d,t)>300);
 for(const[n,col,ks]of CAT){const L=ks.map(k=>[k,series(k)]).filter(x=>x[1].length);if(!L.length&&n!=='Body')continue;
  h+=`<section><h2>${n}</h2><div class="g">${L.map(([k,A])=>{const l=A.at(-1),R=A;return`<button class="r" data-met="${k}"><span class="a"><span class="ttl" style="display:block;color:${col}">${esc(M[k].n)}</span><span class="s">${when(l.d)}</span></span>${spark(R.slice(-14),col,50,28,21)}<span class="v" style="min-width:72px"><span class="n">${val(k,l.y)}</span></span>${CH}</button>`}).join('')}${n==='Body'?measH():''}</div></section>`}
 return h||'<div class="g empty">Readings show up here once your Shortcuts have run</div>'}
const measH=()=>{const ms=[...meas].sort((a,b)=>a.date<b.date?1:-1);return Object.keys(ME).map(k=>{const v=ms.filter(x=>x[k]!=null);if(!v.length)return'';const df=v[0][k]-v.at(-1)[k];return`<div class="r"><span class="a"><span class="ttl" style="display:block">${ME[k]}</span><span class="s">${esc(fd(v[0].date,1))}</span></span>${v.length>1?`<span class="s">${df>0?'+':''}${nf(df,1)} since ${esc(fd(v.at(-1).date,1))}</span>`:''}<span class="v"><span class="n">${nf(v[0][k],1)}<span class="u">cm</span></span></span></div>`}).join('')+`<button class="r" data-a="meas" style="color:var(--t);min-height:52px">${I(IC.plus,20,2.6)}<span>Add measurements</span></button>`};
function metSheet(k){const c=catOf(k),m=M[k];let rg=m.food?9999:90;
 open({cls:'tall',title:()=>m.n,body(){const A=series(k),l=A.at(-1),b=A.filter(p=>p.x<l.x&&p.x>=l.x-90).map(p=>p.y),P=A.filter(p=>p.x>xd(iso())-rg).map(p=>p.y);return`<div><div class="n huge" style="color:${c[1]}">${val(k,l.y)}</div><p class="m">${esc(fd(l.d))}${b.length>4?`. Average over the 90 days before: ${nf(mean(b),m.d||0)}${m.u?' '+m.u:''}`:''}</p></div>${seg('rg',[[30,'Month'],[90,'3 months'],[365,'Year'],[9999,'All']],rg)}<div class="ch"></div>${P.length?`<div class="g tri"><div><span class="s">Average</span><span class="n">${nf(mean(P),m.d||0)}</span></div><div><span class="s">Lowest</span><span class="n">${nf(Math.min(...P),m.d||0)}</span></div><div><span class="s">Highest</span><span class="n">${nf(Math.max(...P),m.d||0)}</span></div></div>`:''}`},
  after(d){const P=series(k).filter(p=>p.x>xd(iso())-rg),win=rg>400?30:7,line=P.length>6?roll(P,win):null;chart(d.querySelector('.ch'),{pts:P.map(p=>({...p,t:`${dx(p.x,1)}: ${nf(p.y,m.d||0)} ${m.u}`})),line,brk:win*2,col:c[1],label:m.n+' over time',fx:x=>dx(x,1),mid:line?win+'-day average':''})},on(a,b,h){if(a.k&&b.closest('[data-seg=rg]')){rg=+a.k;h.draw()}}})}
function measSheet(){const v={};open({edit:1,title:()=>'Measurements',sub:()=>'In centimetres. Leave any blank.',dirty:()=>Object.values(v).some(Boolean),body:()=>`<div class="two">${Object.entries(ME).map(([k,n])=>`<label><span class="s">${n}</span><input class="fld" data-m="${k}" inputmode="decimal"></label>`).join('')}</div>`,foot:()=>'<button class="b go" data-a="save">Save measurements</button>',input:t=>v[t.dataset.m]=t.value,
 async on(a,b,h){if(a.a!=='save')return;const o={date:iso()};for(const k in ME){const x=num(v[k]);if(x>0)o[k]=x}if(Object.keys(o).length<2){h.err('Enter at least one measurement');return}if(!db){h.err('Still connecting, try again shortly');return}try{await put(()=>db.collection('measures').add(o));h.close(1);setTimeout(()=>toast('Measurements saved'),300)}catch{h.err('Could not save, try again')}}})}
const AL={restingheartrate:'rhr',heartratevariability:'hrv',heartratevariabilitysdnn:'hrv',bodyweight:'weight',bodymass:'weight',bodyfat:'fat',bodyfatpercentage:'fat',vo2max:'vo2',respiratoryrate:'resp',stepcount:'steps',activeenergy:'move',energy:'kj',dietaryenergy:'kj',carbohydrates:'carbs',fateaten:'fats',totalfat:'fats',sleephours:'sleep'};
function parse(t){const g={};let bad=0;for(const raw of t.split(/\r?\n/)){const l=raw.trim();if(!l)continue;let m=l.match(/^(\d{4})-(\d\d?)-(\d\d?)\S*[\s,;]+/),d;if(m)d=[m[1],m[2],m[3]];else if(m=l.match(/^(\d\d?)\/(\d\d?)\/(\d{4})[\s,;]+/))d=[m[3],m[2],m[1]];if(!d){bad++;continue}
  const z=l.slice(m[0].length).match(/^([a-z0-9 ]*?[a-z]\w*)\s*[,;:\s]\s*(-?[\d.,:]+)\s*([a-z%]*)/i);if(!z){bad++;continue}let k=z[1].toLowerCase().replace(/ /g,'');k=AL[k]||k;const day=d[0]+'-'+d[1].padStart(2,'0')+'-'+d[2].padStart(2,'0');
  let v=z[2].includes(':')?z[2].split(':').reduce((a,x,i)=>a+x/60**i,0):parseFloat(z[2].replace(/,(?=\d{3})/g,''));if(!Object.hasOwn(M,k)||!isFinite(v)||iso(D(day))!==day||day>iso()){bad++;continue}if(k==='sleep'&&/^min/i.test(z[3]))v/=60;((g[day]=g[day]||{})[k]=g[day][k]||[]).push(v)}
 let n=0;const out={};for(const d in g)for(const k in g[d]){let v=g[d][k].reduce((a,b)=>a+b,0);if(M[k].agg==='avg')v/=g[d][k].length;if(k==='sleep'&&v>24)v/=v>1440?3600:60;if(k==='fat'&&v<=1)v*=100;(out[d]=out[d]||{})[k]=+v.toFixed(2);n++}return{out,n,bad}}

/* ---- settings ---- */
let syT='Connecting';
function settings(){open({title:()=>'Settings',body:()=>`<div class="g"><div class="r"><span class="a"><span class="ttl" style="display:block">Health sync</span><span class="s" id="sy">${esc(syT)}</span></span><button class="lk" data-a="sync">Sync now</button></div><button class="r" data-a="how"><span class="a">Add another metric</span>${CH}</button><button class="r" data-a="paste"><span class="a">Paste readings by hand</span>${CH}</button></div><div class="g"><button class="r red" data-a="out">Sign out on this phone</button></div>`,
 async on(a){if(a.a==='sync'){sync();pullSignals();pullWork()}if(a.a==='how')howSheet();if(a.a==='paste')pasteSheet();if(a.a==='out'){const n=window.liftPending?.()||0;if(await ask('Sign out?',n?`${n} ${n===1?'change has':'changes have'} not synced and would be lost.`:'Your log stays safe in your account.','Sign out'))window.liftOut()}}})}
const howSheet=()=>open({title:()=>'Add another metric',body:()=>`<ol><li>Duplicate one of your Lift Shortcuts and change the health type.</li><li>In its web address, change the word after <code>m=</code> to one of these: ${Object.keys(M).filter(k=>k!=='sleep'&&k!=='out').map(k=>`<code>${k}</code>`).join(', ')}.</li><li>Group by Day, and turn Fill Missing off.</li><li>Run it once. It should answer "Health saved". Then add it to Lift All.</li></ol>`});
function pasteSheet(){let v='';const info=h=>{const p=parse(v),ds=Object.keys(p.out).sort();h.el.querySelector('[data-a=save]').disabled=!p.n;h.el.querySelector('.pi').textContent=v.trim()?`${p.n} daily values across ${ds.length} day${ds.length===1?'':'s'}.${p.bad?` ${p.bad} line${p.bad>1?'s':''} not recognised.`:''}`:'One reading per line: date, metric, value.'};
 open({edit:1,title:()=>'Paste readings',dirty:()=>v.trim(),body:()=>'<textarea rows="7" aria-label="Readings" placeholder="2027-01-03, sleep, 6.9&#10;2027-01-03, rhr, 58"></textarea><p class="s fn pi">One reading per line: date, metric, value.</p>',foot:()=>'<button class="b go" data-a="save" disabled>Add readings</button>',input:(t,h)=>{v=t.value;info(h)},
 async on(a,b,h){if(a.a!=='save')return;if(!db){h.err('Still connecting, try again shortly');return}const p=parse(v),by={};for(const d in p.out){const id=d.slice(0,4)+'_'+(d.slice(5,7)<'07'?1:2);(by[id]=by[id]||{})[d.slice(5)]=p.out[d]}b.disabled=true;
  try{for(const id in by)await put(async()=>{const s=await db.doc('health/'+id).get(),c=s.exists?copy(s.data()):{y:id.slice(0,4),h:+id.slice(5),d:{}};for(const k in by[id])c.d[k]={...c.d[k],...by[id][k]};await db.doc('health/'+id).set(c);hdocs[id]=c});build();h.close(1);draw();setTimeout(()=>toast(p.n+' readings added'),300)}catch{b.disabled=false;h.err('Could not save all of it, try again')}}})}

/* ---- compare ---- */
function score(s,g){const v=s.ex.filter(e=>(g==='Everything'||groupOf(e.k,e)===g)&&e.t&&e.sets.length).map(e=>{const R=e.tr||Array(e.t[0]).fill(e.t[1]);return R.reduce((a,q,i)=>a+Math.min(e.sets[i]?.[1]||0,q),0)/R.reduce((a,q)=>a+q,0)});return v.length?mean(v)*100:null}
/* How strong a correlation has to be, given how many things were checked (5% chance across the whole set) */
const bar=n=>{const q=Math.sqrt(-2*Math.log(.025/Math.max(1,n)));return q-(2.515517+.802853*q+.010328*q*q)/(1+1.432788*q+.189269*q*q+.001308*q*q*q)};
const worn=d=>H[d]&&['sleep','move','rhr','hrv','exmin','stand','out'].some(k=>H[d][k]!=null);
const corr=P=>{const a=mean(P.map(p=>p.x)),b=mean(P.map(p=>p.y));let n=0,c=0,d=0;for(const p of P){n+=(p.x-a)*(p.y-b);c+=(p.x-a)**2;d+=(p.y-b)**2}return c&&d?n/Math.sqrt(c*d):0};
function links(){
 const S=all().filter(s=>s.day!=='Test').reverse(),ds=[...new Set(all().map(s=>s.date))].sort(),F=[];
 const addF=(k,n,say,u,d,get)=>{const P=[];for(const s of S){const y=score(s,grp),x=get(s);if(y!=null&&x!=null)P.push({x,y,t:`${fd(s.date)}: ${get.yes?(x?'Yes':'No'):nf(x,d)+(u?' '+u:'')}, ${nf(y)}% of reps`})}if(P.length<6)return;const o=P.map(p=>p.x).sort((a,b)=>a-b),mid=o[Math.floor(o.length/2)],med=get.yes?1:mid>o[0]?mid:o.find(x=>x>o[0]),hi=P.filter(p=>p.x>=med),lo=P.filter(p=>p.x<med),few=get.yes?8:3;if(hi.length<few||lo.length<few)return;const r=corr(P);F.push({k,n,say,u,d,P,med,hi,lo,r,yes:get.yes})};
 for(const k in M)if(M[k].lag!=null)addF(k,M[k].n,M[k].say,M[k].u,M[k].d||0,s=>{const d=add(s.date,-M[k].lag);return H[d]?.[k]??(k==='out'&&worn(d)?0:undefined)});
 addF('out7','Other training','past 7 days','min',0,s=>{let n=0,t=0;for(let i=1;i<8;i++){const d=add(s.date,-i);if(worn(d)){n++;t+=H[d].out||0}}return n>=5?t:null});
 addF('gap','Days since last session','','days',0,s=>{const i=ds.indexOf(s.date);return i>0?Math.min(14,gap(ds[i-1],s.date)):null});
 const mark=a=>{for(const f of a)f.sig=f.P.length>=12&&Math.abs(f.r)*Math.sqrt(f.P.length)>bar(a.length)};mark(F);
 /* background signals: judged as their own set, and only shown when one clears the bar */
 const V=F.splice(0);for(const g of signals){const get=s=>g.v[s.date]??null;get.yes=g.y;addF('x_'+g.k,g.n,'',g.u,0,get)}mark(F);const X=F.filter(f=>f.sig);F.length=0;F.push(...V,...X);
 F.sort((a,b)=>b.sig-a.sig||Math.abs(b.r)-Math.abs(a.r));
 return{S,F}}
const un=u=>u?(/^[\/%]/.test(u)?'':' ')+u:'';
const bars=f=>{const a=mean(f.hi.map(p=>p.y)),b=mean(f.lo.map(p=>p.y)),l=nf(f.med,f.d)+un(f.u);return`<span class="bar"><span>${f.yes?'Yes':esc(l)+' or more'}</span><i style="width:${a}%"></i><b class="n">${nf(a)}%</b></span><span class="bar"><span>${f.yes?'No':'Under '+esc(l)}</span><i class="lo" style="width:${b}%"></i><b class="n">${nf(b)}%</b></span>`};
let LK=null;function compare(){
 let h=seg('grp',Object.keys(GR).map(k=>[k,k]),grp);const{S,F}=LK=links(),box=(a,b)=>`<section><p class="find">${esc(a)}</p><p class="m" style="margin-top:8px">${esc(b)}</p></section>`;
 if(!F.length){const n=S.filter(s=>score(s,grp)!=null).length,g=grp==='Everything'?'':grp.toLowerCase()+' ';return h+box(n<6?`Not enough ${g}sessions yet`:'Not enough health readings yet',n<6?`You have ${n} with target reps to score. It needs at least 6.`:`You have ${n} ${g}sessions, but it needs at least 6 with a health reading from the day before.`)}
 const t=F[0],sg=F.filter(f=>f.sig),grpH=(n,a)=>a.length?`<section>${n?`<h2>${n}</h2>`:''}<div class="g">${a.map(f=>`<button class="cmp" data-f="${esc(f.k)}"><span class="ttl">${esc(f.n)}</span> <span class="s">${esc(f.say)}</span>${bars(f)}</button>`).join('')}</div></section>`:'';
 return h+box(sg.length?`${t.n} shows the strongest link, ${t.r>0?'more':'less'} went with more reps`:'Nothing clearly links to your reps yet',sg.length?'With this many measures checked, one can still look linked by chance, so treat it as something to watch.':'Any gaps below are small enough to be chance.')
  +(sg.length?grpH(sg.length>1?'Possible links':'Possible link',sg)+grpH('No clear link',F.filter(f=>!f.sig)):grpH('',F))+'<p class="s fn">Bars show the share of target reps you hit. Weights kept climbing through the block, so a low score can just mean a heavier bar. These are patterns, not causes.</p>';
}
function cmpSheet(f){open({title:()=>f.n,sub:()=>`${f.say?f.say[0].toUpperCase()+f.say.slice(1)+', ':''}${f.P.length} sessions. ${f.sig?'Possible link':'No clear link'}`,body:()=>`<div class="g" style="padding:4px 16px 14px">${bars(f)}</div><h3 class="h2">Share of target reps hit</h3><div class="ch"></div>`,after:d=>chart(d.querySelector('.ch'),{pts:f.P,y:[0,100],dots:1,label:f.n+' against share of reps hit',fx:x=>f.yes?(x?'Yes':'No'):nf(x,f.d)+un(f.u)})})}

/* ---- automatic feed: sleep and daily numbers the iPhone Shortcuts upload. Read only. ---- */
let busy=false;async function sync(){if(busy)return;busy=true;const note=t=>{syT=t;if($('sy'))$('sy').textContent=t};note('Syncing');
 try{const rows=await window.liftFeed(),f={};let up='';for(const r of rows)if(/^\d{4}-\d\d-\d\d$/.test(r.d)&&Object.hasOwn(M,r.m)&&isFinite(r.v)){(f[r.d]=f[r.d]||{})[r.m]=+r.v;if(r.u>up)up=r.u}
  feed=f;LS.set('feed',f);build();const d=new Date(up.replace(' ','T').replace(/([+-]\d\d)$/,'$1:00'));note(up&&!isNaN(d)?'Last upload '+d.toLocaleString('en-AU',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}):'Nothing uploaded yet');draw()}
 catch(x){note('Could not sync. Check your signal and try again')}busy=false}
async function pullWork(){try{let from=wk.length?add(iso(),-45):'',a=await window.liftWorkouts(from);if(!from&&!a.length&&await window.liftHistory(a))a=await window.liftWorkouts('');
  const m=new Map(wk.map(w=>[w.started,w]));for(const w of a)m.set(w.started,w);wk=[...m.values()];LS.set('wk',wk);build();draw()}catch(e){console.warn('workouts',e)}}
let sigFor='';async function pullSignals(){const d=[...new Set(all().filter(s=>s.day!=='Test').map(s=>s.date))].sort();if(!d.length||sigFor===d.join())return;try{const a=await window.liftSignals(d);if(!Array.isArray(a))return;sigFor=d.join();signals=a;LS.set('sig',a);if(tab==='compare')draw()}catch{}}

/* ---- shell ---- */
const TABS={train:'Train',lifts:'Lifts',compare:'Compare',health:'Health'};
function draw(){
 const d=prog?day():'',ci={Push:0,Pull:1,Legs:2}[d]??Math.max(0,prog?.order.indexOf(d)??0)%4;document.body.classList.remove('c0','c1','c2','c3');document.body.classList.add('c'+ci);
 const T={train:d||'Lift Log',lifts:'Lifts',compare:'Compare',health:'Health'}[tab];$('ttl').textContent=$('bt').textContent=T;
 if(prog){const l=all().find(x=>x.day===d&&x.prog===prog.name),n=all().filter(x=>x.day===d&&x.prog===prog.name).length+1,w=weeks(d)?`, week ${Math.min(wkOf(d),weeks(d))} of ${weeks(d)}`:'';$('sub').textContent={train:draft?`${prog.name}, session ${n}${w}`:`Session ${n}${w}${l?`. Last done ${D(l.date).toLocaleDateString('en-AU',{day:'numeric',month:'short'})}`:''}`,lifts:`${all().length} sessions since ${all().length?mon(all().at(-1).date):'today'}`,compare:'Does recovery show up in the reps?',health:syT}[tab]}
 const mb=$('menu'),run=tab==='train'&&draft;mb.innerHTML=`<span>${I(run?IC.dots:IC.gear,run?20:19,run?3.4:2.2)}</span>`;mb.setAttribute('aria-label',run?'Workout options':'Settings');
 $('view').innerHTML={train,lifts,compare,health}[tab]();$('nav').innerHTML=Object.entries(TABS).map(([k,n])=>`<button data-k="${k}" aria-pressed="${k===tab}">${I(IC[k],24,2.1)}<span>${n}</span></button>`).join('');acc();if(tab==='compare')pullSignals();
}
function go(t){toast();tab=TABS[t]?t:'train';draw();scrollTo(0,0)}
$('nav').onclick=e=>{const b=e.target.closest('[data-k]');if(b){if(b.dataset.k===tab)scrollTo({top:0,behavior:'smooth'});else go(b.dataset.k)}};
$('menu').onclick=()=>tab==='train'&&draft?runMenu():settings();
const act={start,finish,note:noteSheet,meas:measSheet,more:()=>{shown+=40;draw()},log:()=>{const u=upNext();if(u)logSheet(u.e.k,u.i)},'r+':()=>{tEnd=Math.max(tEnd,Date.now())+3e4;tLen=Math.max(tLen,(tEnd-Date.now())/1000);beeped=false;LS.set('rest',[tEnd,tLen]);tick()},r0:stop};
const tap=e=>{const b=e.target.closest('button');if(!b)return;const a=b.dataset,s=b.closest('[data-seg]')?.dataset.seg;
 if(s){if(s==='day')pday=a.k;if(s==='lv'){lview=a.k;shown=40}if(s==='grp')grp=a.k;draw();return}
 if(a.a)act[a.a]?.();else if(a.ex)exSheet(a.ex);else if(a.met)metSheet(a.met);else if(a.lift)liftSheet(a.lift);else if(a.ses)sesSheet(all()[+a.ses]);else if(a.wk)wkSheet(other[+a.wk]);else if(a.f){const f=LK?.F.find(f=>f.k===a.f);if(f)cmpSheet(f)}};
$('view').onclick=$('acc').onclick=tap;
addEventListener('scroll',()=>document.body.classList.toggle('sc',scrollY>34),{passive:true});addEventListener('resize',dock);document.addEventListener('liftnet',()=>setTimeout(dock));
document.addEventListener('visibilitychange',()=>{if(!document.hidden){draw();sync();pullWork()}});
const rows=s=>s.docs.map(d=>({...d.data(),id:d.id}));
async function boot(){
 db=await window.liftDb();ready=true;const sub=(c,f)=>db.collection(c).onSnapshot(s=>{f(s);draw()});
 db.doc('config/program').onSnapshot(s=>{if(s.exists){prog=copy(s.data());LS.set('prog',prog);draw()}});
 sub('history',s=>{hist=s.docs.flatMap(d=>d.data().rows);build()});sub('sessions',s=>{sess=rows(s);build()});sub('measures',s=>meas=rows(s));sub('health',s=>{hdocs={};for(const d of s.docs)hdocs[d.id]=d.data();build()});
 /* a workout started on another device carries on here */
 db.doc('draft/current').onSnapshot(s=>{if(!s.exists)return;const c=copy(s.data());if(c.ts>(LS.get('draft')?.ts||0)){LS.set('draft',c);draft=live(c)?c:null;if(!draft)stop();draw()}});
}
build();go('train');boot();sync();pullWork();
}
