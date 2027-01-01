// Uses the app on an emulator the way a listener does: real taps through adb, and the web view's
// debugging port only to look at what happened. Needs the debug build installed.
import {execSync} from "child_process";
import fs from "fs";
// adb waits for ever on an emulator that has stopped, so every command gets a limit.
const run=(c,o)=>{try{return execSync("timeout -k 5 60 "+c,{maxBuffer:5e7,...o})}catch(e){throw e.status===124||e.status===137?new Error("no answer "+c.slice(0,60)):e}};
const adb=c=>run("adb "+c,{encoding:"utf8"}),sh=c=>adb(`shell ${JSON.stringify(c)}`),sleep=ms=>new Promise(f=>setTimeout(f,ms));
const APP="com.quranapp.tilawat";let ws,n=0;const wait=new Map();let failed=0;
const ok=(what,good,more="")=>{if(!good)failed++;console.log("RESULT",good?"ok  ":"FAIL",what,more)};
const send=(method,params={})=>new Promise((f,no)=>{const id=++n;wait.set(id,f);ws.send(JSON.stringify({id,method,params}));setTimeout(()=>no(new Error("no answer "+method)),90000)});
const js=async e=>{const r=await send("Runtime.evaluate",{expression:e,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,400));return r.result.result.value};
const until=async(e,s=20)=>{for(let i=0;i<s*4;i++){try{if(await js(e))return true}catch{}await sleep(250)}return false};
const HOOK=`{const O=window.Audio;window.Audio=function(...x){return window.A=new O(...x)}}
  {const W=Worker;window.Worker=function(...x){const w=new W(...x);if(/wake/.test(x[0])){const t=Date.now();window.EAR=null;w.addEventListener("message",e=>{if(e.data.ready||e.data.error)EAR=JSON.stringify(e.data)+" after ms "+(Date.now()-t)})}return w}}`;
async function open(){
  sh(`am start -W -n ${APP}/.MainActivity`);await sleep(3000);
  for(let i=0;i<30;i++)try{
    const pid=sh(`pidof ${APP}`).trim();adb(`forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
    const t=(await(await fetch("http://127.0.0.1:9333/json")).json()).find(x=>x.type==="page"&&x.url.includes("quran-app"));
    ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise((f,no)=>{ws.onopen=f;ws.onerror=no});
    ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id){wait.get(d.id)?.(d);wait.delete(d.id)}else if(d.method==="Runtime.exceptionThrown")console.log("PAGE ERROR",JSON.stringify(d.params).slice(0,300))};
    await send("Runtime.enable");await send("Page.enable");
    await send("Page.addScriptToEvaluateOnNewDocument",{source:HOOK});await send("Page.reload");await sleep(1500);
    if(await until("!!window.A&&document.querySelector('#now').textContent.length>3"))return;
  }catch(e){if(i===29)throw e;await sleep(1000)}
}
const seen={};
function where(label){                     // as a screen reader sees it; the main page never moves
  if(seen[label])return seen[label];
  let why="";
  for(let i=0;i<6;i++){
    try{sh("uiautomator dump /sdcard/u.xml");const x=sh("cat /sdcard/u.xml");
      for(const m of x.matchAll(/<node [^>]*>/g)){const g=k=>m[0].match(new RegExp(` ${k}="([^"]*)"`))?.[1]||"";
        if((g("text").includes(label)||g("content-desc").includes(label))&&/Button/.test(g("class"))){const [a,b,c,d]=g("bounds").match(/\d+/g).map(Number);if(c>a&&d>b)return seen[label]=[(a+c)>>1,(b+d)>>1]}}
      const w=x.match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);if(w)sh(`input tap ${(+w[1]+ +w[3])>>1} ${(+w[2]+ +w[4])>>1}`);
      why=x.length+" "+[...x.matchAll(/text="([^"]+)"/g)].map(m=>m[1]).join(",").slice(0,300);
    }catch(e){why=e.message.slice(0,200);if(/^no answer/.test(why))throw e}execSync("sleep 1")}
  throw new Error("not on screen: "+label+" | "+why);
}
const tap=l=>sh(`input tap ${where(l).join(" ")}`);
const now=()=>js("document.querySelector('#now').textContent"),msg=()=>js("document.querySelector('#msg').textContent");
const pic=f=>{run(`adb exec-out screencap -p > ${f}.png && convert ${f}.png -resize x1000 -quality 45 ${f}.jpg`);console.log("PIC",f,fs.readFileSync(f+".jpg").toString("base64"))};
try{
  sh("svc wifi enable");sh("svc data enable");sh(`pm clear ${APP}`);
  console.log("android",sh("getprop ro.build.version.release").trim());
  sh("settings put global hide_error_dialogs 1");
  // A fresh emulator is busy, and Play services restarts itself early on: wait until it has stayed up for 45 s.
  try{sh("pm disable-user --user 0 com.android.vending")}catch{}
  for(let i=0,same=0,was="";i<48&&same<9;i++){let p="";try{p=sh("pidof com.google.android.gms.persistent").trim()}catch{}same=p&&p===was?same+1:0;was=p;await sleep(5000)}
  await open();await sleep(2500);console.log("RESULT webview",await js("navigator.userAgent.match(/Chrome\\/\\S+/)[0]"));
  ok("opens",/Fatiha, ayat 1/.test(await now()),await now()+" | "+await msg());pic("home");
  ok("whole Sudais inside",/mehfooz/.test(await js("document.querySelector('#saveText').textContent")));
  ok("offline mic inside",/tayyar/.test(await js("document.querySelector('#voiceText').textContent")));
  ok("no download starts",!/download/i.test(await msg()+await js("document.querySelector('#voiceMsg').textContent")));
  for(const l of ["Next ayat","Previous ayat","Resume","Qari","Microphone"])where(l);   // found beforehand: looking takes seconds on a slow emulator
  tap("Play");ok("plays",await until("!A.paused&&A.currentTime>.5"),await now());
  const was=await js("window.N=0;document.querySelector('#next').addEventListener('click',()=>N++);document.querySelector('#now').textContent");tap("Next ayat");ok("next",await until("N===1")&&was!==await now(),was+" -> "+await now());
  ok("media controls",/state=PLAYING|state=3/.test(sh(`dumpsys media_session`)));
  await js("document.querySelector('#q').value='2 282';document.querySelector('#searchForm').requestSubmit()");
  ok("search 2 282",await until("/Baqarah, ayat 282/.test(document.querySelector('#now').textContent)&&!A.paused&&A.currentTime>2"));
  const hold=async(l,ms)=>{const [x,y]=where(l),t=await js("A.currentTime");let live=null;const p=sleep(1700).then(async()=>live=await js("[A.paused,A.duration,A.currentTime]"));
    const run=new Promise(f=>import("child_process").then(c=>c.exec(`adb shell input swipe ${x} ${y} ${x} ${y} ${ms}`,f)));await Promise.all([p,run]);await sleep(700);return [t,live,await js("A.currentTime")]};
  let h=await hold("Next ayat",5000);ok("hold forward, heard",h[2]-h[0]>9&&h[1][0]===false&&/282/.test(await now()),JSON.stringify(h));
  h=await hold("Previous ayat",3000);ok("hold back, heard",h[2]-h[0]<-2&&/282/.test(await now()),JSON.stringify(h));
  // A look elsewhere, then back to where the recitation was left
  const gone=Date.now(),spot=await js("A.currentTime");await js("document.querySelector('#q').value='18 10';document.querySelector('#searchForm').requestSubmit()");
  await until("/Kahf, ayat 10/.test(document.querySelector('#now').textContent)&&!A.paused&&A.currentTime>.5");tap("Resume");
  ok("Resume returns",await until("/282/.test(document.querySelector('#now').textContent)&&!A.paused&&A.currentTime>3"),spot+" -> "+await js("A.currentTime")+" | "+await now()+" | "+await msg()+" | took s "+(Date.now()-gone)/1000);
  // "Suno Quran": the microphone is open only while the recitation plays, also with the screen off
  await js("window.H=0;{const f=quranHear;window.quranHear=b=>{H++;return f(b)}}");sh(`pm grant ${APP} android.permission.RECORD_AUDIO`);
  await js("document.querySelector('#call').click()");ok("calling turned on",await until("/: on/.test(document.querySelector('#callText').textContent)"),await js("document.querySelector('#callText').textContent"));
  ok("listens while playing",await until("!A.paused&&H>10"),"pieces "+await js("H"));ok("words listener ready",await until("/ready/.test(EAR)",40),String(await js("window.EAR")));
  // One sentence of silence and the two words, given the way the microphone gives them
  const word=fs.readFileSync("android/suno.pcm");await js("window.D=atob('"+word.toString("base64")+"')");
  const heard=js("new Promise(async f=>{const on=()=>document.querySelector('#mic').classList.contains('on'),q=window.quranHear;window.quranHear=()=>{};for(let i=0;i+5120<=D.length;i+=5120){q(btoa(D.slice(i,i+5120)));await new Promise(f=>setTimeout(f,120));if(on())break}window.quranHear=q;f(on())})");
  ok("the words stop the recitation and open the mic",await heard&&await js("A.paused"));
  ok("nothing recited: it goes on",await until("!document.querySelector('#mic').classList.contains('on')&&!A.paused&&A.currentTime>1",40),await now()+" | "+await msg());
  // Background and screen off
  await js("document.querySelector('#q').value='112 1';document.querySelector('#searchForm').requestSubmit()");await until("!A.paused");
  sh("input keyevent 3");await sleep(1500);sh("input keyevent 223");await sleep(20000);
  ok("goes on with screen off",!/Ikhlas, (ayat 1$|bism)/.test(await now())&&!await js("A.paused"),await now());
  {const h0=await js("H");await sleep(3000);const h1=await js("H");ok("still listens with the screen off",h1-h0>8,h0+" -> "+h1+" | "+(sh("dumpsys activity services "+APP).match(/types=\S+|foregroundServiceType=\S+/g)||[]).join(" "))}
  await js("window.L=[];{const f=quranControl;window.quranControl=k=>{L.push(k+' '+Math.round(performance.now())+' '+document.querySelector('#now').textContent);return f(k)};for(const t of ['play','pause','ended'])A.addEventListener(t,()=>L.push(t+' '+Math.round(performance.now())+' loop '+A.loop))}");
  const ms=sh("dumpsys media_session"),at=ms.indexOf("Sessions Stack");
  console.log("RESULT sessions:",(ms.match(/Media button session is.*/)||[""])[0],"|",ms.slice(at,at+1500).replace(/\s+/g," "));
  const press=k=>{try{sh("cmd media_session dispatch "+k)}catch(e){console.log("RESULT cannot press",k,"on this Android:",String(e.stderr||e.message).trim().slice(0,200));return false}return true};
  await js("if(A.paused)quranControl('play');L.length=0");await sleep(600);
  if(press("next")){
    await sleep(1500);ok("headset next, screen off",await js("L.some(x=>x.startsWith('next'))"));
    press("pause");await sleep(1500);ok("headset pause, screen off",await js("A.paused&&L.some(x=>x.startsWith('pause ')&&!x.includes('loop'))"),await js("L.join(' ; ')"));
    press("play");await sleep(1500);ok("headset play, screen off",await js("!A.paused"));
  }
  await js("if(!A.paused)document.querySelector('#play').click()");
  sh("input keyevent 224");sh("wm dismiss-keyguard");await sleep(1000);sh(`am start -n ${APP}/.MainActivity`);await sleep(1500);
  tap("Qari");await sleep(1200);ok("menu opens",await js("document.querySelector('#qariMenu').open"));pic("qari");
  sh("input keyevent 4");await sleep(800);ok("Back closes it",!await js("document.querySelector('#qariMenu').open"));
  sh(`pm grant ${APP} android.permission.RECORD_AUDIO`);
  tap("Microphone");await sleep(1500);console.log("RESULT mic online on:",await js("document.querySelector('#mic').classList.contains('on')"));
  await until("!document.querySelector('#mic').classList.contains('on')",40);await sleep(600);console.log("RESULT mic online says:",await msg());
  // No internet at all, and a phone where the app has never been opened
  sh("svc wifi disable");sh("svc data disable");await sleep(5000);
  sh(`am force-stop ${APP}`);await open();ok("offline, opened before",/ayat/.test(await now()),"onLine "+await js("navigator.onLine"));
  sh(`pm clear ${APP}`);sh(`pm grant ${APP} android.permission.RECORD_AUDIO`);await open();await sleep(2000);
  ok("offline, first opening ever",/Fatiha, ayat 1/.test(await now()),"onLine "+await js("navigator.onLine"));
  tap("Play");ok("offline plays",await until("!A.paused&&A.currentTime>.5"),await now()+" "+await msg());
  tap("Microphone");await sleep(2500);ok("offline mic opens",await js("document.querySelector('#mic').classList.contains('on')"),await msg());
  await js("document.querySelector('#mic').click()");await sleep(1500);console.log("RESULT offline mic silent says:",await msg());
  await js(`navigator.mediaDevices.getUserMedia=async()=>{const c=window.C=new AudioContext();await c.resume();const b=await c.decodeAudioData(await(await fetch("https://everyayah.com/data/Abdurrahmaan_As-Sudais_64kbps/036012.mp3")).arrayBuffer());
    const d=c.createMediaStreamDestination(),s=c.createBufferSource();s.buffer=b;s.connect(d);s.start(c.currentTime+.8);return d.stream}`);
  const t=Date.now();tap("Microphone");ok("offline mic finds the verse",await until("/Yaseen, ayat 12/.test(document.querySelector('#now').textContent)&&!A.paused",45),await now()+" | "+await js("document.querySelector('#q').value")+" | "+await msg()+" | s "+(Date.now()-t)/1000);
  pic("offline");
}catch(e){
  failed++;console.log("RESULT FAIL stopped:",e.message);
  // A frozen emulator says nothing about the app; the workflow starts over on code 3, twice at most.
  // So does Play services updating itself on a new emulator: Android then closes the apps that used it.
  let why="";try{why=sh(`dumpsys activity exit-info ${APP}`)}catch{}
  if(/DEPENDENCY DIED[^]{0,200}com\.google\.android\.gms/.test(why)){console.log("RESULT Play services restarted and took the app with it");process.exit(3)}
  if(/no answer/.test(e.message)){console.log("RESULT emulator froze");process.exit(3)}
}
console.log("RESULT failures",failed);
if(failed){
  const show=(t,x)=>console.log("WHY",t,x.slice(0,9000).replace(/\n/g,"\nWHY "));
  try{show("exit info",sh(`dumpsys activity exit-info ${APP}`))}catch{}
  try{show("crashes",adb("logcat -b crash -d -t 120"))}catch{}
  try{show("log",adb("logcat -d -t 6000").split("\n").filter(l=>/quranapp|AndroidRuntime|chromium|WebView|renderer|lowmemorykiller|FATAL/i.test(l)).slice(-60).join("\n"))}catch{}
}
process.exit(failed?1:0);
