{
const $=id=>document.getElementById(id);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
// A modal hides the page behind it from VoiceOver, so messages go inside an open search.
let sayTimer;
const say=t=>{
  const box=$($("searchMenu").open?"searchMsg":"msg");
  clearTimeout(sayTimer);$("msg").textContent=$("searchMsg").textContent="";
  sayTimer=setTimeout(()=>box.textContent=t,60);
};
const esc=t=>t.replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
const pad=n=>String(n).padStart(3,"0");
const name=(s,a)=>`Surah ${NAMES[s-1]}, ayat ${a}`;

/* ---- place and settings ---- */
const saved=store.get("quran.place",null);
let s=saved?.s||1,a=saved?.a||1;
let bism=false;              // true while the opening bismillah plays, before ayat 1
let wanted=false;            // the listener wants sound
let rec=null;                // speech recognition in progress
let qari=store.get("quran.qari",QARIS[0][0]);
if(!QARIS.some(q=>q[0]===qari))qari=QARIS[0][0];
let quran=null;
const quranReady=fetch("quran.json").then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{quran=j;drawLists();return j});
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
  if(rec)rec.cancel();
  wanted=true;show();
  audio.play().catch(e=>{if(e.name==="NotAllowedError"){wanted=false;show();say(`${name(s,a)}. Sunne ke liye Play dabayein.`);$("play").focus()}});
}
function jump(ns,na,withBism=na===1&&opens(ns)){s=ns;a=na;bism=withBism;load();start()}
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
  const p=after(s,a);
  if(p)jump(...p);else{wanted=false;show();say("Quran mukammal ho gaya.")}
});
// A call or another app can stop the sound; keep the button honest.
audio.addEventListener("pause",()=>{if(!audio.ended&&wanted&&audio.readyState>2){wanted=false;show()}});
audio.addEventListener("play",()=>{if(!rec&&!wanted){wanted=true;show()}});
audio.addEventListener("error",()=>{
  if(rec||!audio.getAttribute("src"))return;
  wanted=false;show();say("Tilawat nahi chal saki. Internet check karein, phir Play dabayein.");
});

function show(){
  const t=name(s,a);
  $("now").textContent=bism?`Surah ${NAMES[s-1]}, bismillah`:t;
  $("playText").textContent=wanted?"Pause":"Play";
  $("playIcon").setAttribute("d",wanted?"M5 4h5v16H5zM14 4h5v16h-5z":"M6 3v18l15-9z");
  if("mediaSession" in navigator){
    navigator.mediaSession.metadata=new MediaMetadata({title:t,artist:QARIS.find(q=>q[0]===qari)[1],album:"Quran Tilawat",artwork:[{src:"icon.png",sizes:"512x512",type:"image/png"}]});
    navigator.mediaSession.playbackState=wanted?"playing":"paused";
  }
}
if("mediaSession" in navigator)for(const [k,f] of [["play",()=>wanted||toggle()],["pause",()=>wanted&&toggle()],["nexttrack",()=>step(1)],["previoustrack",()=>step(-1)]])try{navigator.mediaSession.setActionHandler(k,f)}catch{}

$("play").onclick=toggle;
$("next").onclick=()=>step(1);
$("prev").onclick=()=>step(-1);

/* ---- menu ---- */
$("qari").innerHTML=QARIS.map(q=>`<option value="${q[0]}">${q[1]}</option>`).join("");
$("qari").value=qari;
$("qari").onchange=e=>{qari=e.target.value;store.set("quran.qari",qari);load();if(wanted)start()};
const item=(s,a,label,ar)=>`<li><button type="button" data-s="${s}" data-a="${a}"><span>${label}</span>${ar?`<span class="ar" lang="ar" dir="rtl" aria-hidden="true">${esc(ar)}</span>`:""}</button></li>`;
function drawLists(){
  $("surahList").innerHTML=NAMES.map((n,i)=>item(i+1,1,`${i+1}. ${n}`,quran?.[i].n)).join("");
  $("paraList").innerHTML=PARA_NAMES.map((n,i)=>item(...PARA_START[i],`${i+1}. ${n}`)).join("");
}
function open(menu,focus){if(rec)rec.cancel();$(menu).showModal();$(menu).scrollTop=0;$(focus).focus()}
function closeAll(){for(const d of document.querySelectorAll("dialog[open]"))d.close()}
function playFrom(s,a){closeAll();$("next").focus();jump(s,a)}
$("openSurah").onclick=()=>open("surahMenu","surahHead");
$("openPara").onclick=()=>open("paraMenu","paraHead");
$("openSearch").onclick=()=>{clearResults();open("searchMenu","q");$("q").select()};
for(const b of document.querySelectorAll(".close"))b.onclick=closeAll;
for(const id of ["surahList","paraList","resultList"])$(id).onclick=e=>{const b=e.target.closest("button[data-s]");if(b)playFrom(+b.dataset.s,+b.dataset.a)};

/* ---- search ---- */
function clearResults(){$("resultsHead").hidden=true;$("resultList").innerHTML="";$("searchMsg").textContent=""}
async function search(text,spoken){
  clearResults();
  if(!text.trim())return say("Pehle kuch likhein, misaal ke taur par 2 255.");
  if(!quran){
    say("Quran ka matan khul raha hai.");
    try{await quranReady}catch{return say("Quran ka matan nahi khul saka. Internet check kar ke page dobara kholein.")}
  }
  const r=Search.find(text,quran);
  if(r.type==="go")return playFrom(r.s,r.a);
  if(r.type==="bad")return say(r.why);
  if(r.type==="none")return say(spoken?`Main ne suna: ${text}. Yeh ayat nahi mili. Dobara boliye, thori lambi ayat parhein.`:"Kuch nahi mila. Ayat ke zyada alfaaz likhein, ya surah aur ayat ka number.");
  const some=r.items.slice(0,60);
  $("resultsHead").textContent=`${r.items.length} jagah mili${r.items.length>60?", pehli 60 yeh hain":""}. Aik chunein`;
  $("resultList").innerHTML=some.map(x=>item(x.s,x.a,name(x.s,x.a),quran[x.s-1].v[x.a-1].slice(0,60))).join("");
  $("resultsHead").hidden=false;
  if(!$("searchMenu").open)$("searchMenu").showModal();
  $("resultsHead").focus();
}
$("searchForm").onsubmit=e=>{e.preventDefault();search($("q").value)};

/* ---- voice ---- */
// iOS cannot hear while the page holds the speaker, so the player lets go of the sound
// completely before listening starts, and nothing is played or spoken during it.
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const KEYBOARD="Is ke bajaye Search khol kar Arabic keyboard ka mic istemal karein.";
const session=t=>{try{if(navigator.audioSession)navigator.audioSession.type=t}catch{}};
session("playback");
function listen(){
  if(!SR)return say("Is browser mein mic se talash mumkin nahi. App ko Safari mein kholein. "+KEYBOARD);
  wanted=false;audio.pause();audio.removeAttribute("src");audio.load();show();
  session("play-and-record");
  $("msg").textContent="";$("mic").classList.add("on");
  const began=Date.now();
  let r,kept="",heard="",err="",sound=false,done=false,quiet;
  const finish=()=>{done=true;clearTimeout(quiet);clearTimeout(limit);rec=null;$("mic").classList.remove("on");session("playback")};
  const end=()=>{
    if(done)return;finish();
    const t=heard.trim();
    if(t){$("q").value=t;return setTimeout(()=>search(t,true),250)}
    say(err==="not-allowed"?"Mic ki ijazat nahi mili. Safari ki settings mein is site ko Microphone ki ijazat dein."
      :err==="service-not-allowed"?"iPhone ki awaaz pehchanne wali service band hai. Settings, General, Keyboard mein Enable Dictation chalu karein, aur app ko Safari mein kholein."
      :err==="network"?"Internet ki wajah se awaaz nahi pehchani gayi. Dobara koshish karein."
      :err==="audio-capture"?"Mic nahi khul saka. Dobara koshish karein."
      :sound?"Awaaz aayi, magar alfaaz samajh nahi aaye. Dobara thori lambi ayat parhein."
      :"Mic tak awaaz nahi pahunchi. Dobara koshish karein. "+KEYBOARD);
  };
  const limit=setTimeout(()=>{r.stop();setTimeout(end,1500)},20000);
  const stop=()=>{try{r.stop()}catch{}setTimeout(end,1200)};
  function begin(){
    r=new SR();r.lang="ar-SA";r.interimResults=true;r.continuous=true;
    r.onsoundstart=r.onspeechstart=()=>sound=true;
    r.onresult=e=>{
      sound=true;heard=(kept+" "+[...e.results].map(x=>x[0].transcript).join(" ")).trim();
      clearTimeout(quiet);quiet=setTimeout(stop,1800);
    };
    r.onerror=e=>err=e.error;
    r.onend=()=>{
      if(done)return;
      // Safari often gives up early; keep listening until something is heard.
      const retry=!heard&&["","no-speech","aborted"].includes(err)&&Date.now()-began<12000&&!r.stopped;
      if(!retry)return end();
      err="";setTimeout(()=>{if(!done)try{begin()}catch{end()}},300);
    };
    r.start();
  }
  rec={stop(){r.stopped=true;stop()},cancel(){finish();r.onend=null;try{r.abort()}catch{}}};
  try{begin()}catch{finish();say("Mic shuru nahi ho saka. "+KEYBOARD)}
}
$("mic").onclick=()=>rec?rec.stop():listen();

drawLists();show();
}
