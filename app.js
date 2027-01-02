{
const $=id=>document.getElementById(id);
const shell=window.webkit?.messageHandlers?.tap;   // set inside the iPhone app (ios/)
const droid=window.QuranApp;                          // set inside the Android app (android/)
if(droid)document.title="Suno Quran";
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
// A modal hides the page behind it from VoiceOver, so messages go inside an open search.
let sayTimer;
const say=t=>{
  const box=$($("searchMenu").open?"searchMsg":$("qariMenu").open?"saveMsg":"msg");
  clearTimeout(sayTimer);for(const id of ["msg","searchMsg","saveMsg"])$(id).textContent="";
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

/* ---- verses kept on the phone (IndexedDB, key "reciter/002255.mp3") ---- */
const kept=new Set();
const wrap=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
const dbReady=(async()=>{
  const q=indexedDB.open("quran-audio",1);q.onupgradeneeded=()=>q.result.createObjectStore("verses");
  const db=await wrap(q);
  for(const k of await wrap(db.transaction("verses").objectStore("verses").getAllKeys()))kept.add(k);
  return db;
})();
// The Android app carries one reciter whole; its shell answers these addresses from the app itself.
const PACKED=droid?.packed();
if(PACKED)COUNTS.forEach((n,i)=>{for(let j=1;j<=n;j++)kept.add(`${PACKED}/${pad(i+1)}${pad(j)}.mp3`)});
dbReady.catch(()=>{});
const keyOf=u=>u.split("/data/")[1];
const readSaved=async k=>PACKED&&k.startsWith(PACKED+"/")?(await fetch("https://everyayah.com/data/"+k)).blob():new Blob([await wrap((await dbReady).transaction("verses").objectStore("verses").get(k))],{type:"audio/mpeg"});
const writeSaved=async(k,buf)=>{
  const t=(await dbReady).transaction("verses","readwrite");t.objectStore("verses").put(buf,k);
  await new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(t.error||new Error("write"))});
  kept.add(k);
};
const getVerse=async(u,signal)=>{
  if(kept.has(keyOf(u)))return readSaved(keyOf(u));
  if(u.includes("/baleela/"))return sliceVerse(u,signal);
  const r=await fetch(u,{signal});if(!r.ok)throw new Error(r.status);return r.blob();
};

/* Bandar Baleela is published one file per surah. baleela.json holds, per surah, the byte where
   sound begins and the end of each verse in ms; at a steady 128 kbps, 1 ms is 16 bytes. */
let cuts;
const sliced=()=>qari==="baleela";
async function sliceVerse(u,signal){
  cuts??=fetch("baleela.json").then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).catch(e=>{cuts=null;throw e});
  const [,sura,aya]=u.match(/(\d{3})(\d{3})\.mp3$/),c=(await cuts)[sura-1],n=+aya;
  const from=c[0]+(n>1?c[n-1]:0)*16,to=c[0]+c[n]*16-1;
  const r=await fetch(`https://download.quranicaudio.com/quran/bandar_baleela/complete/${sura}.mp3`,{signal,headers:{Range:`bytes=${from}-${to}`}});
  if(!r.ok)throw new Error(r.status);
  let b=new Uint8Array(await r.arrayBuffer());if(r.status===200)b=b.subarray(from,to+1);
  // Start on a whole MP3 frame: a header followed by another exactly one frame later.
  const head=i=>b[i]===0xff&&(b[i+1]&0xfe)===0xfa&&b[i+2]>>4===9;
  let i=0;
  for(;i<2000;i++)if(head(i)){const rate=[44100,48000,32000][b[i+2]>>2&3];if(head(i+Math.floor(144*128000/rate)+(b[i+2]>>1&1)))break}
  return new Blob([b.subarray(i<2000?i:0)],{type:"audio/mpeg"});
}

/* ---- audio: one element, next verses fetched ahead ---- */
const audio=new Audio();audio.preload="auto";
const cache=new Map();
const url=(s,a)=>`https://everyayah.com/data/${qari}/${pad(s)}${pad(a)}.mp3`;
const opens=s=>s!==1&&s!==9&&!sliced();   // Baleela's first verses already include it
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
    getVerse(u,e.stop.signal).then(b=>{if(cache.get(u)===e)e.blob=URL.createObjectURL(b)}).catch(()=>{if(cache.get(u)===e)cache.delete(u)});
  }
}
let turns=0;
const SILENT="data:audio/wav;base64,"+btoa("RIFF\x64\x03\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x40\x1f\0\0\x01\0\x08\0data\x40\x03\0\0"+"\x80".repeat(832));
function load(){
  const u=current(),ready=cache.get(u)?.blob,turn=++turns;
  if(!ready&&(kept.has(keyOf(u))||sliced())){
    // Reading from the phone takes a moment; silence inside the tap keeps Safari's permission to play.
    audio.loop=true;audio.src=SILENT;
    getVerse(u).catch(()=>null).then(b=>{
      if(turn!==turns)return;
      const v=b&&URL.createObjectURL(b);if(v)cache.set(u,{stop:new AbortController(),blob:v});
      audio.loop=false;audio.src=v||u;if(wanted)start();
    });
  }else{audio.loop=false;audio.src=ready||u}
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
audio.addEventListener("playing",()=>rec||audio.loop||cueing()||ahead());
audio.addEventListener("ended",()=>{
  if(cueing())return cueEnded();
  if(rec||audio.loop||!wanted)return;
  if(bism)return jump(s,a,false);
  const p=after(s,a);
  if(p)jump(...p);else{wanted=false;show();say("Quran mukammal ho gaya.")}
});
// A call or another app can stop the sound; keep the button honest.
audio.addEventListener("pause",()=>{if(!cueing()&&!audio.ended&&wanted&&audio.readyState>2){wanted=false;show()}});
audio.addEventListener("play",()=>{if(!rec&&!wanted&&!cueing()){wanted=true;show()}});
audio.addEventListener("error",()=>{
  if(rec||cueing()||!audio.getAttribute("src"))return;
  wanted=false;show();say("Tilawat nahi chal saki. Yeh ayat phone mein mehfooz nahi aur internet nahi mil raha. Internet check karein, phir Play dabayein.");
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
  droid?.state(wanted,$("now").textContent,QARIS.find(q=>q[0]===qari)[1]);
  earSync();
}
if("mediaSession" in navigator)for(const [k,f] of [["play",()=>wanted||toggle()],["pause",()=>wanted&&toggle()],["nexttrack",()=>step(1)],["previoustrack",()=>step(-1)]])try{navigator.mediaSession.setActionHandler(k,f)}catch{}

$("play").onclick=toggle;
// Lock screen, headset and Back button of the Android app.
if(droid)window.quranControl=k=>{
  if(k==="back"){const d=document.querySelector("dialog[open]");if(d)closeAll();return !!d}
  if(k==="next")step(1);else if(k==="previous")step(-1);else if((k==="play")!==wanted)toggle();
};

/* ---- Resume: back to where the recitation was left ---- */
// "here" is the last spot heard. Choosing another place keeps that spot in "left", unless it was
// itself only a glance of under ten seconds. After a minute in the new place, that is where one is.
let here=saved&&{...saved},left=store.get("quran.left",null),fresh=0,seen=0,wrote=0,aim=null;
const setLeft=x=>{left=x;store.set("quran.left",x);showResume()};
function showResume(){
  const p=left||here||{s,a};
  $("resume").setAttribute("aria-label",`Resume, ${name(p.s,p.a)} se`);
}
audio.addEventListener("timeupdate",()=>{
  if(rec||audio.loop||cueing()||!wanted||bism||aim)return;
  const t=audio.currentTime,d=t-seen;seen=t;if(d>0&&d<5)fresh+=d;
  const moved=!here||here.s!==s||here.a!==a;
  here={s,a,t,q:qari};
  if(left&&fresh>60)setLeft(null);
  if(moved||Math.abs(t-wrote)>3){wrote=t;store.set("quran.place",here);showResume()}
});
// Opening a verse part way: wait until the player knows its length.
audio.addEventListener("loadedmetadata",()=>{
  if(!aim||audio.loop||cueing())return;
  if(aim.turn===turns&&aim.t<audio.duration-1)audio.currentTime=aim.t;
  aim=null;
});
function leave(){if(here&&(!left||fresh>=10))setLeft(here);fresh=0}
$("resume").onclick=()=>{
  const p=left||here||{s,a};
  if(!left&&wanted)return say("Tilawat pehle hi wahin se chal rahi hai.");
  here=p;fresh=0;setLeft(null);
  const t=p.q===qari&&p.t>2?p.t-1:0;            // a second early, to catch the thread
  jump(p.s,p.a,t?false:undefined);
  if(t)aim={turn:turns,t};
};

/* ---- hold Next or Previous to move inside the verse ---- */
// Like the cue button on a CD player: short pieces are heard while the place moves about five
// times faster than the clock, either way. The pieces are cut from the verse into one small
// sound and played by the same player as the recitation, the only one iPhone surely lets be heard.
let scrub=null,heldAt=0;
const PIECE=.22;
const cueing=()=>!!scrub?.cue&&!scrub.over;
function hold(dir){
  if(rec)rec.cancel();
  scrub={dir,was:wanted,cue:null,over:false,rate:4+speed};
  prepare(scrub);
}
async function decode(data){
  for(const hz of [22050,44100])try{return await new OfflineAudioContext(1,1,hz).decodeAudioData(data.slice(0))}catch(e){if(hz===44100)throw e}
}
// Pieces from `from` to the end (dir 1) or back to the start (dir -1), as a WAV file.
function cueSound(buf,from,dir,rate){
  const hz=buf.sampleRate,x=buf.getChannelData(0),n=Math.floor(PIECE*hz),fade=Math.floor(.012*hz);
  const count=Math.max(1,Math.ceil((dir>0?buf.duration-from:from)/(PIECE*rate)));
  const v=new DataView(new ArrayBuffer(44+count*n*2)),text=(o,t)=>[...t].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
  text(0,"RIFF");v.setUint32(4,36+count*n*2,true);text(8,"WAVEfmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,hz,true);v.setUint32(28,hz*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,"data");v.setUint32(40,count*n*2,true);
  for(let p=0;p<count;p++){
    const at=Math.max(0,Math.floor((from+dir*p*PIECE*rate)*hz));
    for(let k=0;k<n;k++){
      const g=Math.min(1,k/fade,(n-1-k)/fade);
      v.setInt16(44+(p*n+k)*2,Math.max(-1,Math.min(1,(x[at+k]||0)*g))*32767,true);
    }
  }
  return URL.createObjectURL(new Blob([v.buffer],{type:"audio/wav"}));
}
let opened={};                 // the last verse read, so holding again in it starts at once
async function prepare(me){
  const u=current();let buf;
  try{
    const old=cache.get(u)?.blob,b=old?await(await fetch(old)).blob():await getVerse(u);
    if(!cache.get(u)?.blob)cache.set(u,{stop:new AbortController(),blob:URL.createObjectURL(b)});
    buf=opened.u===u?opened.buf:await decode(await b.arrayBuffer());opened={u,buf};
  }catch{if(scrub===me){me.over=true;say("Yeh ayat abhi load nahi hui.")}return}
  if(scrub!==me)return;
  if(u!==current())return prepare(me);          // the verse ended while its sound was being read
  me.u=u;me.len=buf.duration;me.from=audio.loop?0:Math.min(audio.currentTime||0,me.len);
  me.cue=cueSound(buf,me.from,me.dir,me.rate);
  turns++;audio.loop=false;audio.defaultPlaybackRate=1;audio.src=me.cue;audio.playbackRate=1;
  audio.play().catch(e=>{if(e.name==="NotAllowedError"&&scrub===me){finish(me);place(me,me.from);say("Pehle Play dabayein.")}});
}
function finish(me){me.over=true;fresh+=10;URL.revokeObjectURL(me.cue)}
// Put the player back on the verse, at the given point.
function place(me,at){
  turns++;audio.loop=false;applySpeed();audio.src=cache.get(me.u)?.blob||me.u;
  audio.addEventListener("loadedmetadata",()=>{audio.currentTime=at},{once:true});
  if(me.was)start();else audio.load();
}
function cueEnded(){
  const me=scrub;finish(me);
  if(me.dir<0)return place(me,0);               // the start: read on from here
  const p=bism?[s,a]:after(s,a);                // the end: on to the next verse at normal speed
  if(p&&me.was){applySpeed();jump(...p,!bism&&p[1]===1&&opens(p[0]))}else place(me,Math.max(0,me.len-.3));
}
function release(){
  if(!scrub)return;
  const me=scrub,live=cueing(),t=audio.currentTime;scrub=null;heldAt=performance.now();
  if(live){finish(me);place(me,Math.max(0,Math.min(me.len-.3,me.from+me.dir*me.rate*t)))}
}
let wait,touching=false;
const press=dir=>{clearTimeout(wait);if(scrub)return;heldAt=0;wait=setTimeout(()=>hold(dir),450)};
const lift=()=>{clearTimeout(wait);touching=false;release()};
for(const [id,dir] of [["next",1],["prev",-1]]){
  const b=$(id);
  b.addEventListener("touchstart",()=>{touching=true;press(dir)},{passive:true});
  b.addEventListener("pointerdown",e=>{if(!e.button&&!touching)press(dir)});
  b.addEventListener("contextmenu",e=>e.preventDefault());
  // The click that ends a hold must not also skip a verse.
  b.addEventListener("click",e=>{lift();if(heldAt&&performance.now()-heldAt<800){heldAt=0;e.stopImmediatePropagation()}},true);
}
for(const t of ["touchend","touchcancel","pointerup"])addEventListener(t,lift,true);
// Safari may cancel the pointer while the finger is still down; only touchend tells the truth then.
addEventListener("pointercancel",()=>{if(!touching)lift()},true);
$("next").onclick=()=>step(1);
$("prev").onclick=()=>step(-1);
document.addEventListener("visibilitychange",()=>{if(document.hidden)lift()});

/* ---- menu ---- */
const SPEEDS=[1,1.2,1.5,2,2.5,3];
let speed=store.get("quran.speed",1);if(!SPEEDS.includes(speed))speed=1;
const choice=(v,label,on)=>`<li><button type="button" data-v="${v}" aria-pressed="${on}">${label}</button></li>`;
function drawChoices(){
  $("qariList").innerHTML=QARIS.map(q=>choice(q[0],q[1],q[0]===qari)).join("");
  $("speedList").innerHTML=SPEEDS.map(x=>choice(x,x+"x",x===speed)).join("");
  $("speedText").textContent=`Speed ${speed}x`;
}
// Loading a new verse resets the rate to the default, so both are set.
function applySpeed(){audio.defaultPlaybackRate=audio.playbackRate=speed}
$("qariList").onclick=e=>{
  const b=e.target.closest("button[data-v]");if(!b)return;
  if(b.dataset.v!==qari){
    if(saving)stopSave();
    qari=b.dataset.v;store.set("quran.qari",qari);if(sliced())bism=false;load();if(wanted)start();showSave();
  }
  closeAll();setTimeout(drawChoices);$("openQari").focus();resume();
};
$("speedList").onclick=e=>{
  const b=e.target.closest("button[data-v]");if(!b)return;
  speed=+b.dataset.v;store.set("quran.speed",speed);applySpeed();
  closeAll();setTimeout(drawChoices);$("openSpeed").focus();
};
const item=(s,a,label,ar)=>`<li><button type="button" data-s="${s}" data-a="${a}"><span>${label}</span>${ar?`<span class="ar" lang="ar" dir="rtl" aria-hidden="true">${esc(ar)}</span>`:""}</button></li>`;
function drawLists(){
  $("surahList").innerHTML=NAMES.map((n,i)=>item(i+1,1,`${i+1}. ${n}`,quran?.[i].n)).join("");
  $("paraList").innerHTML=PARA_NAMES.map((n,i)=>item(...PARA_START[i],`${i+1}. ${n}`)).join("");
}
function open(menu,focus){if(rec)rec.cancel();$(menu).showModal();$(menu).scrollTop=0;$(focus).focus()}
function closeAll(){for(const d of document.querySelectorAll("dialog[open]"))d.close()}
function playFrom(s,a){leave();closeAll();$("next").focus();jump(s,a)}
$("openSurah").onclick=()=>open("surahMenu","surahHead");
$("openPara").onclick=()=>open("paraMenu","paraHead");
$("openQari").onclick=()=>{showSave();open("qariMenu","qariHead")};
$("openSpeed").onclick=()=>open("speedMenu","speedHead");
$("openSearch").onclick=()=>{clearResults();open("searchMenu","q");$("q").select()};
for(const b of document.querySelectorAll(".close"))b.onclick=closeAll;
for(const id of ["surahList","paraList","resultList"])$(id).onclick=e=>{const b=e.target.closest("button[data-s]");if(b)playFrom(+b.dataset.s,+b.dataset.a)};

/* ---- search ---- */
function clearResults(){$("resultsHead").hidden=true;$("resultList").innerHTML="";$("searchMsg").textContent=""}
async function search(text,spoken,called){
  clearResults();
  if(!text.trim())return say("Pehle kuch likhein, misaal ke taur par 2 255.");
  if(!quran){
    say("Quran ka matan khul raha hai.");
    try{await quranReady}catch{return say("Quran ka matan nahi khul saka. Internet check kar ke page dobara kholein.")}
  }
  const r=Search.find(text,quran);
  if(r.type==="go")return playFrom(r.s,r.a);
  if(r.type==="bad")return called?called.back(r.why):say(r.why);
  // Hands free there is no list to choose from: the next such verse from here on, in the same surah if it can be.
  if(called&&r.type!=="none"){
    const n=called.near,far=x=>(x.s===n.s?0:1e6)+((x.s-n.s+114)%114)*1e3+(x.a-n.a+1e3)%1e3,x=[...r.items].sort((x,y)=>far(x)-far(y))[0];
    return playFrom(x.s,x.a);
  }
  if(r.type==="none")return (called?called.back:say)(spoken?`Main ne suna: ${text}. Yeh ayat nahi mili. Dobara boliye, thori lambi ayat parhein.`:"Kuch nahi mila. Ayat ke zyada alfaaz likhein, ya surah aur ayat ka number.");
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
// Android's web view has no recogniser of its own; the app lends the phone's.
class DroidSR{
  start(){
    window.quranVoice=(kind,x)=>{
      if(kind==="sound")this.onsoundstart?.();
      else if(kind==="text")this.onresult?.({results:[[{transcript:x}]]});
      else if(kind==="error")this.onerror?.({error:x});
      else this.onend?.();
    };
    droid.listen();
  }
  stop(){droid.stopListening()}
  abort(){window.quranVoice=()=>{};droid.cancelListening()}
}
const SR=droid?DroidSR:window.SpeechRecognition||window.webkitSpeechRecognition;
const NO_MIC=droid?"Mic ki ijazat nahi mili. Phone ki Settings mein Quran app ko Microphone ki ijazat dein.":shell?"Mic ki ijazat nahi mili. iPhone ki Settings mein Quran app ko Microphone ki ijazat dein.":"Mic ki ijazat nahi mili. Safari ki settings mein is site ko Microphone ki ijazat dein.";
const KEYBOARD="Is ke bajaye Search khol kar Arabic keyboard ka mic istemal karein.";
const session=t=>{try{if(navigator.audioSession)navigator.audioSession.type=t}catch{}};
session("playback");
// Without internet the phone does the listening itself (voice/listen.js). Both big files it needs
// are fetched once, in the background, and stay in their own cache across updates of the app.
const VOICE=[["voice/ort.wasm",14848852],["voice/model.onnx",18850806]];
let voiceHere=!!droid,voiceBusy=false,voicePc=0,voiceWhy="";
// On the main page only until it is done; always in the Qari menu.
function showVoice(){
  const t=voiceHere?"Offline mic tayyar hai":voiceBusy?`Offline mic download ho raha hai, ${voicePc} percent`
    :voiceWhy==="full"?"Offline mic ke liye phone mein jagah kam hai. Dobara koshish ke liye dabayein"
    :voiceWhy==="none"?"Is browser mein offline mic mumkin nahi"
    :"Offline mic ka download ruk gaya. Dobara shuru karne ke liye dabayein";
  if($("voiceText").textContent!==t)$("voiceText").textContent=t;
  const m=voiceHere||voiceWhy==="none"?"":voiceBusy?`Offline mic download: ${voicePc} percent`:"Offline mic ruk gaya. Qari menu dekhein";
  if($("voiceMsg").textContent!==m)$("voiceMsg").textContent=m;
}
async function getVoice(asked){
  if(voiceHere||voiceBusy)return;
  if(!window.caches){voiceWhy="none";return showVoice()}
  voiceBusy=true;voiceWhy="";const total=VOICE.reduce((n,v)=>n+v[1],0);let got=0,fresh=false;
  const pc=n=>{voicePc=Math.min(99,Math.floor(n/total*100));showVoice()};
  try{
    const box=await caches.open("quran-voice-1");
    for(const [f,size] of VOICE){
      const at=new URL(f,location.href).href;
      if(!await box.match(at)){
        if(!navigator.onLine)throw new Error("offline");
        pc(got);
        if(!fresh){fresh=true;say("Offline mic ka download shuru ho gaya. App khuli rakhein.")}
        // A connection that goes silent for 30 seconds counts as broken.
        const stop=new AbortController();let idle;const alive=()=>{clearTimeout(idle);idle=setTimeout(()=>stop.abort(),30000)};
        try{
          alive();const r=await fetch(at,{signal:stop.signal});if(!r.ok)throw new Error("http "+r.status);
          const parts=[],from=r.body.getReader();let n=0;
          for(let x;!(x=await from.read()).done;){alive();parts.push(x.value);n+=x.value.length;pc(got+n)}
          if(n!==size)throw new Error("incomplete");
          await box.put(at,new Response(new Blob(parts)));
        }finally{clearTimeout(idle)}
      }
      got+=size;
    }
    voiceHere=true;
    if((fresh||asked)&&!rec)say("Offline mic tayyar hai. Ab mic internet ke baghair bhi chalega.");
  }catch(e){
    voiceWhy=/quota/i.test(e?.name||"")?"full":"net";
    if(!rec&&(fresh||asked))say(voiceWhy==="full"?"Offline mic ke liye phone mein jagah kam hai.":"Offline mic ka download ruk gaya. Internet check karein.");
  }finally{voiceBusy=false;showVoice()}
}
$("getVoice").onclick=()=>voiceHere||voiceBusy?say($("voiceText").textContent):getVoice(true);
if(voiceHere)showVoice();else getVoice();addEventListener("online",()=>getVoice());
document.addEventListener("visibilitychange",()=>{if(!document.hidden)getVoice()});

function quietDown(){
  wanted=false;turns++;audio.pause();audio.removeAttribute("src");audio.load();show();
  session("play-and-record");$("msg").textContent="";$("mic").classList.add("on");
}
// One worker with the offline mic's model in it stays ready: opening it for every recitation cost seconds.
let ready=null,heardTurn=0;
const mind=()=>ready??=new Worker("voice/listen.js",{type:"module"});
const mindless=()=>{ready?.terminate();ready=null};
// Sure enough of one single verse to begin while the reciter is still reading.
const certain=(f,times)=>f?.type==="go"&&!!f.text&&f.sure.gap>=Math.max(2.9,f.sure.n*.15)&&(f.sure.n>=8&&f.sure.err<=.15||f.sure.n>=14&&f.sure.err<=.25&&times>1);
// The likely verse is fetched before the decision, so it can start without a wait.
function soon(s,a){
  for(const u of a===1&&opens(s)?[url(1,1),url(s,a)]:[url(s,a)])if(!cache.has(u)){
    const e={stop:new AbortController(),blob:null};cache.set(u,e);
    getVerse(u,e.stop.signal).then(b=>{if(cache.get(u)===e)e.blob=URL.createObjectURL(b)}).catch(()=>{if(cache.get(u)===e)cache.delete(u)});
  }
}
if(droid)setTimeout(()=>{mind();quranReady.then(q=>Search.find("",q)).catch(()=>{})},1500);
// "called": the listener called (see "Suno Quran" below). The sound then comes from the microphone that is
// already open, and if nothing is found the recitation goes on from where it was.
function listenHere(called){
  if(!voiceHere)return say(voiceBusy?`Offline mic abhi download ho raha hai, ${voicePc} percent. Thori der baad koshish karein.`:"Offline mic abhi download nahi hua. Aik dafa internet ke sath app khol kar rakhein.");
  quietDown();
  // Made inside the tap, or Safari keeps it silent.
  const ctx=called?null:new AudioContext(),hz=ctx?ctx.sampleRate:16000,ears=mind(),parts=[];
  ctx?.resume().catch(()=>{});
  let stream,node,over=false,done=false,floor=1,peak=0,spoke=0,last=0,time=0;
  let busy=false,sent=0,idea=null,key="",times=0;    // what has been made of the recitation so far, while it goes on
  const close=()=>{over=true;clearTimeout(limit);stream?.getTracks().forEach(t=>t.stop());if(node)node.onaudioprocess=null;ctx?.close().catch(()=>{});if(called)droid.hear(false)};
  const finish=()=>{if(done)return;done=true;if(!over)close();ears.onmessage=ears.onerror=null;rec=null;$("mic").classList.remove("on");session("playback")};
  const fail=t=>{if(!done){finish();called?called.back(t):say(t)}};
  const broken=t=>{mindless();fail(t)};
  const settle=t=>{finish();$("q").value=t;if(droid)search(t,true,called);else setTimeout(()=>search(t,true,called),250)};
  async function think(){
    busy=true;sent=time;
    const all=new Float32Array(parts.length*parts[0].length);parts.forEach((p,i)=>all.set(p,i*p.length));
    if(called)return ears.postMessage({id:ears.turn=++heardTurn,wave:all},[all.buffer]);
    try{
      const o=new OfflineAudioContext(1,Math.ceil(all.length*16000/hz),16000),b=o.createBuffer(1,all.length,hz),n=o.createBufferSource();
      b.copyToChannel(all,0);n.buffer=b;n.connect(o.destination);n.start();
      const w=(await o.startRendering()).getChannelData(0).slice();
      if(!done)ears.postMessage({id:ears.turn=++heardTurn,wave:w},[w.buffer]);
    }catch{broken("Awaaz samajhne mein masla hua. Dobara koshish karein.")}
  }
  // No more is listened to: what has been heard decides.
  function stop(){
    if(over)return;close();
    if(!parts.length||spoke<.4&&!words())return fail(time&&peak>.0005?"Awaaz bohat kam thi. Phone ke qareeb ho kar thori lambi ayat parhein.":"Mic tak awaaz nahi pahunchi. Dobara koshish karein.");
    if(!busy){if(idea&&idea.at>=last)end();else think()}
  }
  // Silence often comes out as a letter or two; that is not yet a recitation.
  const words=()=>(idea?.t||"").length>=6;
  const end=()=>idea.t?settle(idea.t):fail("Awaaz aayi, magar alfaaz samajh nahi aaye. Dobara thori lambi ayat parhein.");
  // A verse found only once in the Quran starts at once, even in the middle of the reading. One that could be
  // several waits for more words or a pause. The words themselves tell a pause too: in a noisy room the sound never stops.
  function judge(){
    if(done||over||!idea?.t)return;
    const f=idea.r,n=f?.sure?.n||0,clear=f?.type==="go"&&f.sure?.gap>=1.9,quiet=spoke>=.8&&idea.at>=last-.05?time-last:0,same=idea.at-idea.since;
    if(certain(f,times)||n>=6&&(clear?quiet>=.6||same>=1.2:quiet>=1.2||same>=2)||quiet>=1.8||same>=2.6&&words())settle(idea.t);
  }
  ears.onmessage=e=>{
    if(done||e.data.id!==ears.turn)return;
    busy=false;
    if(e.data.error!==undefined)return broken("Awaaz samajhne mein masla hua. Dobara koshish karein.");
    const t=e.data.text,f=t&&quran?Search.find(t,quran):null,k=f?.type==="go"&&f.text?f.s+":"+f.a:"";
    idea={t,at:sent,since:idea?.t===t?idea.since:sent,r:f};times=k&&k===key?times+1:1;
    if(k&&k!==key&&f.sure.n>=6)soon(f.s,f.a);
    key=k;
    if(over)return sent>=last-.05?end():think();
    judge();
  };
  ears.onerror=()=>broken("Awaaz samajhne mein masla hua. App dobara khol kar koshish karein.");
  const limit=setTimeout(stop,15000);
  const take=x=>{
    if(over)return;
    const d=x.length/hz;parts.push(x);time+=d;
    const v=Math.sqrt(x.reduce((p,y)=>p+y*y,0)/x.length);
    if(time>.3){                     // the first moment is often a click or digital silence
      floor=Math.min(floor*1.01,Math.max(v,1e-5));peak=Math.max(peak*.995,v);
      if(v>Math.max(.003,Math.min(floor*2.5,peak*.25),peak*.12)){   // a long drawn vowel is steady, yet no silence
       spoke+=d;last=time}
    }
    if(!busy&&time>=.8&&time-sent>=.3)think();
    judge();
    if(!over&&spoke<.4&&!words()&&time>(called?8:12))stop();
  };
  rec={stop,cancel:finish,take:called&&take};
  if(called)return droid.hear(true);
  navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:true}}).then(m=>{
    if(over)return m.getTracks().forEach(t=>t.stop());
    stream=m;node=ctx.createScriptProcessor(4096,1,1);
    node.onaudioprocess=e=>take(e.inputBuffer.getChannelData(0).slice());
    ctx.createMediaStreamSource(m).connect(node);node.connect(ctx.destination);
  }).catch(e=>fail(e.name==="NotAllowedError"?NO_MIC:"Mic nahi khul saka. Dobara koshish karein."));
}
/* ---- "Suno Quran" or "Hey Quran": said while the recitation plays or the app is on the screen, it opens the mic (Android app) ---- */
// Each 160 ms of sound comes from the app's own microphone, with the playback taken out. voice/wake.js
// waits for those words; what follows goes to the offline mic. Nothing is kept or sent.
const canCall=!!droid?.wake;
let calls=canCall&&store.get("quran.call",false),caller=null,callerOk=false,calling=false,told=true;
const ears=[];                               // the last ten seconds: loudest sound and best likeness to the words
const attend=()=>calls&&(wanted||!document.hidden);
const callText=()=>{$("callText").textContent=calls?"Suno Quran ya Hey Quran keh kar mic kholna: on. Band karne ke liye dabayein":"Suno Quran ya Hey Quran keh kar mic kholna: off. Chalu karne ke liye dabayein"};
function earSync(){
  if(!canCall||rec||calling)return;
  const on=attend();
  if(on&&!caller){
    callerOk=false;caller=new Worker("voice/wake.js",{type:"module"});
    caller.onmessage=e=>{if(e.data.ready)callerOk=true;else if(e.data.hit)called();else if(e.data.best!==undefined){ears.push(e.data);if(ears.length>10)ears.shift();showEars()}else if(e.data.error){caller?.terminate();caller=null}};
  }
  if(!on)caller?.postMessage("reset");
  droid.hear(on);
}
// For finding out on a phone why a call was missed: read in the Qari menu, never spoken by itself.
function showEars(why){
  if(!$("qariMenu").open)return;
  const v=Math.max(0,...ears.map(x=>x.level)),b=Math.max(0,...ears.map(x=>x.best));
  $("callMsg").textContent=!calls?"":why||!ears.length?why||"Mic se abhi awaaz nahi aayi":`Mic ki awaaz ${Math.round(v*1000)}, pehchan ${Math.round(b*100)} percent. Jagne ke liye 80 percent chahiye`;
}
window.quranHear=b=>{
  const c=atob(b),x=new Float32Array(c.length/2);
  for(let i=0;i<x.length;i++)x[i]=((c.charCodeAt(2*i)|c.charCodeAt(2*i+1)<<8)<<16>>16)/32768;
  if(rec)rec.take&&rec.take(x);else if(attend()&&callerOk)caller?.postMessage(x,[x.buffer]);
};
function called(){
  if(rec||!attend())return;
  const p={s,a,bism,t:audio.currentTime,on:wanted};
  caller?.postMessage("reset");droid.tap();
  calling=true;                              // the microphone stays open across the change
  listenHere({back(why){                     // not understood: the recitation goes on
    if(p.on)jump(p.s,p.a,p.bism);else{bism=p.bism;load()}
    if(p.t>2&&!p.bism)aim={turn:turns,t:p.t-1};
    say(why);
  },near:p});
  calling=false;if(!rec)earSync();           // the stop of the recitation and the buzz say "go on"
}
window.quranWake=k=>{
  if(k==="ok"){calls=true;store.set("quran.call",true);callText();show();if(!told)say("Chalu ho gaya. Suno Quran ya Hey Quran kahein, phir ayat parhein.");told=true}
  else if(k==="permission"){calls=false;store.set("quran.call",false);callText();say(NO_MIC)}
  else if(k==="mic"){ears.length=0;showEars("Mic nahi khul saka. Shayad koi aur app mic istemal kar rahi hai");if(!told)say("Mic nahi khul saka. Dobara koshish karein.");told=true}
};
if(droid&&!canCall){                       // an older copy of the Android app around the new page
  $("call").hidden=false;$("callText").textContent="Suno Quran ke liye app ki nayi file install karein. Yeh app purani hai";
  $("call").onclick=()=>say("Nayi file download kar ke isi app ke upar install karein.");
}
if(canCall){
  $("call").hidden=false;callText();
  $("call").onclick=()=>{
    if(!calls){told=false;return droid.wake(true)}
    calls=false;store.set("quran.call",false);callText();caller?.terminate();caller=null;ears.length=0;showEars();droid.wake(false);show();say("Band ho gaya.");
  };
  if(calls)droid.wake(true);
  document.addEventListener("visibilitychange",earSync);
  $("openQari").addEventListener("click",()=>setTimeout(showEars,50));
}

function listen(){
  // Safari sends speech to Apple for recognition and asks about that every time; no setting stops the
  // question. The offline mic needs only the microphone itself, so in a browser it goes first.
  if(!navigator.onLine||voiceHere&&(!SR||!droid&&!shell))return listenHere();
  if(!SR)return say("Is browser mein mic se talash mumkin nahi. App ko Safari mein kholein. "+KEYBOARD);
  quietDown();
  const began=Date.now();
  let r,kept="",heard="",err="",sound=false,done=false,quiet;
  const finish=()=>{done=true;clearTimeout(quiet);clearTimeout(limit);rec=null;$("mic").classList.remove("on");session("playback")};
  const end=()=>{
    if(done)return;finish();
    const t=heard.trim();
    if(t){$("q").value=t;return setTimeout(()=>search(t,true),250)}
    if(voiceHere&&(["network","service-not-allowed","language-not-supported"].includes(err)||(shell||droid)&&err==="not-allowed"))return listenHere();
    say(err==="not-allowed"?NO_MIC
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
      const f=quran?Search.find(heard,quran):null;
      if(certain(f,1)){const t=heard;finish();r.onend=null;try{r.abort()}catch{}$("q").value=t;return setTimeout(()=>search(t,true),droid?0:250)}
      clearTimeout(quiet);quiet=setTimeout(stop,f?.text&&f.sure.n>=6?700:1800);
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

/* ---- save the whole Quran on the phone ---- */
const TOTAL=6236;
let saving=false,lock=null,run=0;
const allKeys=()=>COUNTS.flatMap((n,i)=>Array.from({length:n},(_,j)=>`${qari}/${pad(i+1)}${pad(j+1)}.mp3`));
const countKept=()=>{let n=0;for(const k of kept)if(k.startsWith(qari+"/"))n++;return n};
const auto=()=>store.get("quran.save",{});
const setAuto=(q,on)=>store.set("quran.save",{...auto(),[q]:on});
function showSave(){
  const n=countKept(),pc=Math.floor(n/TOTAL*100);
  const t=n>=TOTAL?"Poora Quran phone mein mehfooz hai":saving?`Download ${pc} percent. Rokne ke liye dabayein`:n?`Download jari rakhein, ${pc} percent ho gaya`:`Poora Quran download karein, ${QARIS.find(q=>q[0]===qari)[2]} MB`;
  if($("saveText").textContent!==t)$("saveText").textContent=t;
}
const awake=async()=>{try{if(saving&&!document.hidden)lock=await navigator.wakeLock?.request("screen")}catch{}droid?.keepOn(saving)};
function stopSave(){saving=false;droid?.keepOn(false);run++;lock?.release?.().catch(()=>{});lock=null;showSave()}
async function save(quiet){
  if(saving)return;
  try{await dbReady}catch{return quiet||say("Is browser mein phone par mehfooz karna mumkin nahi. Private tab ho to aam tab mein kholein.")}
  const todo=allKeys().filter(k=>!kept.has(k));
  if(!todo.length){setAuto(qari,false);return quiet||say("Poora Quran phone mein mehfooz hai.")}
  saving=true;const my=++run,q=qari;setAuto(q,true);showSave();awake();
  try{navigator.storage?.persist?.()}catch{}
  if(!quiet)say("Poora Quran download ho raha hai. App khuli rakhein.");
  let failed=0,row=0,why="";
  const worker=async()=>{
    while(todo.length&&run===my&&!why){
      const k=todo.shift();let buf=null;
      for(let i=0;i<3&&!buf&&run===my;i++)try{
        buf=await(await getVerse("https://everyayah.com/data/"+k)).arrayBuffer();
      }catch{await new Promise(f=>setTimeout(f,800*(i+1)))}
      if(run!==my)return;
      if(!buf){failed++;if(++row>=6)why="net";continue}
      row=0;
      try{await writeSaved(k,buf)}catch(e){why=/quota/i.test(e?.name||"")?"full":"write"}
      showSave();
    }
  };
  await Promise.all(Array.from({length:6},worker));
  if(run!==my)return;
  stopSave();
  if(why==="full"){setAuto(q,false);return say("Phone mein jagah kam hai. Kuch jagah khali kar ke dobara download dabayein.")}
  if(why==="write"){setAuto(q,false);return say("Phone mein mehfooz nahi ho saka. Dobara download dabayein.")}
  if(why||failed)return quiet||say("Internet ki wajah se download ruk gaya. Internet aate hi khud jari ho jayega.");
  setAuto(q,false);say("Mubarak ho, poora Quran phone mein mehfooz ho gaya. Ab internet ke baghair bhi chalega.");
}
// The chosen reciter downloads by itself unless the listener stopped it. Spoken only the first time.
const resume=()=>{
  const st=auto()[qari];if(droid&&st!==true||document.hidden||!navigator.onLine||st===false)return;
  save(st===true);
};
$("save").onclick=()=>{if(saving){stopSave();setAuto(qari,false);say("Download ruk gaya. Jitna ho chuka woh mehfooz hai.")}else save(false)};
document.addEventListener("visibilitychange",()=>{if(!document.hidden){awake();resume()}});
addEventListener("online",resume);
dbReady.then(()=>{showSave();resume()}).catch(()=>{});
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});

/* ---- haptics ---- */
// Safari has no vibration API, but an iPhone taps when a finger flips a switch control. So every
// button carries an invisible switch over its face. Flipping one from script gives no tap.
function addTaps(){
  if(shell||droid)return;
  for(const b of document.querySelectorAll("button:not(:has(>.tap))")){
    const t=document.createElement("input");
    t.type="checkbox";t.setAttribute("switch","");t.className="tap";t.tabIndex=-1;t.setAttribute("aria-hidden","true");
    b.append(t);
  }
}
new MutationObserver(addTaps).observe(document.body,{childList:true,subtree:true});   // labels and lists get redrawn
addTaps();
document.addEventListener("focusin",e=>{if(e.target.className==="tap")e.target.parentElement.focus({preventScroll:true})});
document.addEventListener("click",e=>{
  const b=e.target.closest?.("button");if(!b)return;
  shell?shell.postMessage(1):droid?droid.tap():navigator.vibrate?.(15);
  // The switch takes the tap, so the browser no longer submits the form for us.
  if(e.target!==b&&e.target.className==="tap"&&b.type==="submit")b.form.requestSubmit();
});

applySpeed();drawLists();drawChoices();show();showSave();showResume();

/* ---- which version this is: always in the Qari menu, and spoken once when a new one has arrived ---- */
const VERSION=26,MADE="2 January 2027";      // goes up together with NAME in sw.js and ?v= in index.html
$("version").textContent=`App version ${VERSION}, ${MADE}`;
if(store.get("quran.version",0)!==VERSION){
  if(saved)setTimeout(()=>{if(!rec&&!wanted)say(`App update ho gayi. Version ${VERSION}.`)},1500);
  store.set("quran.version",VERSION);
}
}
