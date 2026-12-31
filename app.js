{
const $=id=>document.getElementById(id);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const say=t=>{$("msg").textContent="";setTimeout(()=>$("msg").textContent=t,60)};
const esc=t=>t.replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
const pad=n=>String(n).padStart(3,"0");
const name=(s,a)=>`Surah ${NAMES[s-1]}, ayat ${a}`;

const MIC="Bol kar ayat dhoondein";

/* ---- place and settings ---- */
const saved=store.get("quran.place",null);
let s=saved?.s||1,a=saved?.a||1;
let bism=false;              // true while the opening bismillah plays, before ayat 1
let wanted=false;            // the listener wants sound
let repeat=false;
let rec=null;                // speech recognition in progress
let qari=store.get("quran.qari",QARIS[0][0]);
if(!QARIS.some(q=>q[0]===qari))qari=QARIS[0][0];
let quran=null;
const quranReady=fetch("quran.json").then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{quran=j;drawList();return j});
quranReady.catch(()=>{});

/* ---- audio: one element, next verses fetched ahead ---- */
const audio=new Audio();audio.preload="auto";
const cache=new Map();
const url=(s,a)=>`https://everyayah.com/data/${qari}/${pad(s)}${pad(a)}.mp3`;
const opens=s=>s!==1&&s!==9;
const after=(s,a)=>a<COUNTS[s-1]?[s,a+1]:s<114?[s+1,1]:null;
const before=(s,a)=>a>1?[s,a-1]:s>1?[s-1,COUNTS[s-2]]:null;
const current=()=>bism?url(1,1):url(s,a);
function ahead(){
  const need=[];let p=[s,a];
  if(bism)need.push(url(s,a));
  while(need.length<3&&(p=after(...p))){if(p[1]===1&&opens(p[0]))need.push(url(1,1));need.push(url(...p))}
  for(const [k,v] of cache)if(!need.includes(k)&&k!==current()){v.stop.abort();if(v.blob)URL.revokeObjectURL(v.blob);cache.delete(k)}
  for(const u of need)if(!cache.has(u)){
    const e={stop:new AbortController(),blob:null};cache.set(u,e);
    fetch(u,{signal:e.stop.signal}).then(r=>{if(!r.ok)throw 0;return r.blob()})
      .then(b=>{if(cache.get(u)===e)e.blob=URL.createObjectURL(b)}).catch(()=>{if(cache.get(u)===e)cache.delete(u)});
  }
}
function load(){
  const u=current();audio.src=cache.get(u)?.blob||u;
  store.set("quran.place",{s,a});show();
}
function start(){
  if(rec){rec.onend=null;rec.abort();rec=null;$("mic").textContent=MIC}
  wanted=true;show();
  audio.play().catch(e=>{if(e.name==="NotAllowedError"){wanted=false;show();say("Chalayein ka button dabayein.")}});
}
function jump(ns,na,withBism=na===1&&opens(ns)){s=ns;a=na;bism=withBism;$("results").hidden=true;load();start()}
function step(n){
  let p=[s,a];
  if(n>0&&bism){bism=false;n--;if(!n)return jump(s,a,false)}
  for(let i=Math.abs(n);i>0;i--){const q=(n>0?after:before)(...p);if(!q)break;p=q}
  if(p[0]===s&&p[1]===a&&n>0)return say("Yeh Quran ki aakhri ayat hai.");
  // Stepping back never replays the bismillah.
  jump(...p,n>0&&p[1]===1&&opens(p[0]));
}
function toggle(){
  if(wanted){wanted=false;audio.pause();show();return}
  if(rec||!audio.getAttribute("src")||audio.error)load();
  start();
}
audio.addEventListener("playing",()=>rec||ahead());
audio.addEventListener("ended",()=>{
  if(rec||!wanted)return;
  if(bism)return jump(s,a,false);
  if(repeat)return jump(s,a,false);
  const p=after(s,a);
  if(p)jump(...p);else{wanted=false;show();say("Quran mukammal ho gaya.")}
});
// A call or another app can stop the sound; keep the button honest.
audio.addEventListener("pause",()=>{if(!audio.ended&&wanted&&audio.readyState>2){wanted=false;show()}});
audio.addEventListener("play",()=>{if(!rec&&!wanted){wanted=true;show()}});
audio.addEventListener("error",()=>{
  if(rec||!audio.getAttribute("src"))return;
  wanted=false;show();say("Tilawat nahi chal saki. Internet check karein, phir Chalayein dabayein.");
});

function show(){
  const t=name(s,a);
  $("now").textContent=bism?`Surah ${NAMES[s-1]}, bismillah`:t;
  $("play").textContent=wanted?"Rokein":"Chalayein";
  if("mediaSession" in navigator){
    navigator.mediaSession.metadata=new MediaMetadata({title:t,artist:QARIS.find(q=>q[0]===qari)[1],album:"Quran Tilawat",artwork:[{src:"icon.png",sizes:"512x512",type:"image/png"}]});
    navigator.mediaSession.playbackState=wanted?"playing":"paused";
  }
}
if("mediaSession" in navigator)for(const [k,f] of [["play",()=>wanted||toggle()],["pause",()=>wanted&&toggle()],["nexttrack",()=>step(1)],["previoustrack",()=>step(-1)]])try{navigator.mediaSession.setActionHandler(k,f)}catch{}

$("play").onclick=toggle;
$("next").onclick=()=>step(1);
$("prev").onclick=()=>step(-1);
$("fwd5").onclick=()=>step(5);
$("back5").onclick=()=>step(-5);
$("repeat").onclick=e=>{repeat=!repeat;e.currentTarget.setAttribute("aria-pressed",repeat)};
$("where").onclick=()=>{
  let p=0;PARA_START.forEach(([x,y],i)=>{if(s>x||s===x&&a>=y)p=i+1});
  say(`${name(s,a)}, kul ${COUNTS[s-1]} ayat. Para ${p}.`);
};

/* ---- menu ---- */
$("qari").innerHTML=QARIS.map(q=>`<option value="${q[0]}">${q[1]}</option>`).join("");
$("qari").value=qari;
$("qari").onchange=e=>{qari=e.target.value;store.set("quran.qari",qari);load();if(wanted)start()};
let mode=store.get("quran.mode","surah");
const item=(s,a,label,ar)=>`<li><button type="button" data-s="${s}" data-a="${a}"><span>${label}</span>${ar?`<span class="ar" lang="ar" dir="rtl" aria-hidden="true">${esc(ar)}</span>`:""}</button></li>`;
function drawList(){
  const surah=mode!=="para";
  $("bySurah").setAttribute("aria-pressed",surah);$("byPara").setAttribute("aria-pressed",!surah);
  $("listHead").textContent=surah?"Tamam surtein":"Tamam paray";
  $("list").innerHTML=surah?NAMES.map((n,i)=>item(i+1,1,`${i+1}. ${n}`,quran?.[i].n)).join(""):PARA_NAMES.map((n,i)=>item(...PARA_START[i],`Para ${i+1}. ${n}`)).join("");
}
const setMode=m=>{mode=m;store.set("quran.mode",m);drawList()};
$("bySurah").onclick=()=>setMode("surah");
$("byPara").onclick=()=>setMode("para");
function pick(e){
  const b=e.target.closest("button[data-s]");if(!b)return;
  jump(+b.dataset.s,+b.dataset.a);
  $("next").focus({preventScroll:true});
}
$("list").onclick=pick;$("resultList").onclick=pick;

/* ---- search ---- */
async function search(text,spoken){
  $("results").hidden=true;
  if(!text.trim())return say("Pehle kuch likhein, misaal ke taur par 2 255.");
  if(!quran){
    say("Quran ka matan khul raha hai.");
    try{await quranReady}catch{return say("Quran ka matan nahi khul saka. Internet check kar ke page dobara kholein.")}
  }
  const r=Search.find(text,quran);
  if(r.type==="go"){say(name(r.s,r.a));jump(r.s,r.a);$("next").focus({preventScroll:true});return}
  if(r.type==="bad")return say(r.why);
  if(r.type==="none")return say(spoken?`Main ne suna: ${text}. Yeh ayat nahi mili. Dobara boliye, thori lambi ayat parhein.`:"Kuch nahi mila. Ayat ke zyada alfaaz likhein, ya surah aur ayat ka number.");
  const some=r.items.slice(0,60);
  $("resultsHead").textContent=`${r.items.length} jagah mili${r.items.length>60?", pehli 60 yeh hain":""}. Aik chunein`;
  $("resultList").innerHTML=some.map(x=>item(x.s,x.a,name(x.s,x.a),quran[x.s-1].v[x.a-1].slice(0,60))).join("");
  $("results").hidden=false;$("resultsHead").focus();
}
$("searchForm").onsubmit=e=>{e.preventDefault();search($("q").value)};

/* ---- voice ---- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const KEYBOARD="Is ke bajaye talash ke khane mein Arabic keyboard ka mic istemal karein.";
const SILENT="data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
$("mic").onclick=()=>{
  if(!SR)return say("Is browser mein bol kar talash karna mumkin nahi. "+KEYBOARD);
  if(rec)return rec.stop();
  wanted=false;audio.pause();show();
  // Play silence inside the tap so Safari lets the recitation start by itself afterwards.
  const r=rec=new SR();
  audio.src=SILENT;audio.play().catch(()=>{});
  let heard="",err="",quiet,limit;
  r.lang="ar-SA";r.interimResults=true;r.continuous=true;r.maxAlternatives=1;
  r.onresult=e=>{
    heard=[...e.results].map(x=>x[0].transcript).join(" ");
    clearTimeout(quiet);quiet=setTimeout(()=>r.stop(),1800);
  };
  r.onerror=e=>err=e.error;
  r.onend=()=>{
    clearTimeout(quiet);clearTimeout(limit);rec=null;$("mic").textContent=MIC;
    wanted=false;audio.pause();audio.removeAttribute("src");show();
    if(heard.trim()){$("q").value=heard.trim();return search(heard,true)}
    say(err==="not-allowed"||err==="service-not-allowed"?"Mic ki ijazat nahi mili. "+KEYBOARD
      :err==="network"?"Internet ki wajah se awaaz nahi pehchani gayi. Dobara koshish karein."
      :err==="audio-capture"?"Mic nahi mila. "+KEYBOARD:"Kuch sunai nahi diya. Dobara button daba kar ayat parhein.");
  };
  try{r.start();$("mic").textContent="Sun raha hoon, rokne ke liye dabayein";limit=setTimeout(()=>r.stop(),20000)}
  catch{rec=null;say("Mic shuru nahi ho saka. "+KEYBOARD)}
};

drawList();show();
}
