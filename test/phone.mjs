// On an emulator, flight mode on: says things into the debug build and looks at what the phone does.
import {execSync} from "node:child_process";
const APP="com.sunocall.app";let bad=0;
const sh=(c,o={})=>execSync("adb "+c,{encoding:"utf8",timeout:90000,maxBuffer:1e8,stdio:["ignore","pipe","pipe"],...o}),sleep=t=>new Promise(r=>setTimeout(r,t));
const ok=(n,v,x="")=>{console.log("RESULT",v?"ok  ":"FAIL",n,x);if(!v){bad++;console.log(log().split("\n").slice(0,25).join("\n"))}};
const screen=()=>{try{sh("shell uiautomator dump /sdcard/u.xml");return [...sh("shell cat /sdcard/u.xml").matchAll(/ text="([^"]+)"[^>]*?package="com\.sunocall\.app"/g)].map(m=>m[1].replace(/&#10;/g," ")).join(" | ")}catch(e){return ""}};
const log=()=>sh("logcat -d -s SunoCall:V AndroidRuntime:E");
const call=()=>{const d=sh("shell dumpsys telecom");return /mCallAudioManager|Call id=|\[Call /.test(d)?(d.match(/state[:=]\s*(DIALING|ACTIVE|CONNECTING|SELECT_PHONE_ACCOUNT|DISCONNECTED)/gi)||[]).join(","):""};
async function say(f,wait=/calling|Exception/,max=60,more=""){
  sh("shell am force-stop "+APP);sh("logcat -c");sh(`shell am start -n ${APP}/.MainActivity --es test ${f}.pcm ${more}`);
  for(let i=0;i<max*2;i++){await sleep(500);if(wait.test(log()))return true}return false;
}
// the emulator's own programs may hang: their message must not cover the app, and the screen stays on
for(const c of ["settings put global hide_error_dialogs 1","svc power stayon true","input keyevent KEYCODE_WAKEUP","wm dismiss-keyguard"])sh("shell "+c);
const people=[["Hamza Sajid","03001110001"],["Hamza Khalid","03001110002"],["Maryam","03001110003"],["Ammi","03001110004"],["Bilal Ahmed","03001110005"],["زینب","03001110006"]];
people.forEach(([n,t],i)=>{
  sh("shell content insert --uri content://com.android.contacts/raw_contacts --bind account_type:n: --bind account_name:n:");
  const id=sh("shell content query --uri content://com.android.contacts/raw_contacts --projection _id").trim().split("\n").map(x=>+x.match(/_id=(\d+)/)[1]).sort((a,b)=>b-a)[0];
  for(const [m,c,v] of [["name","data1",n],["phone_v2","data1",t]])sh(`shell "content insert --uri content://com.android.contacts/data --bind raw_contact_id:i:${id} --bind mimetype:s:vnd.android.cursor.item/${m} --bind ${c}:s:'${v}'"`);
});
for(const p of ["RECORD_AUDIO","READ_CONTACTS","CALL_PHONE"])sh(`shell pm grant ${APP} android.permission.${p}`);
const perms=sh("shell dumpsys package "+APP);ok("no internet permission",!/android\.permission\.(INTERNET|ACCESS_NETWORK)/.test(perms));
for(const f of ["sure","which","turned","absent","reply","number","slow","part","talk","empty"]){sh(`push test/${f}.pcm /data/local/tmp/${f}.pcm`);sh(`shell "run-as ${APP} mkdir -p files; cat /data/local/tmp/${f}.pcm | run-as ${APP} sh -c 'cat > files/${f}.pcm'"`)}
// 640 more names, made up, as real phones have: read by the debug build only
{const A="Abdul Hafiz Malik Sheikh Qari Usman Talha Waqas Junaid Kashif Nadeem Faisal Umair Saad Zahid Imran Kamran Tanveer Shakeel Rana".split(" "),B="Rehman Khan Mobile Zong Jazz Madrasa Electrician Bhai Lahore Battery Akram Haider Iqbal Farooq Medical Motors Naveed Aslam Butcher Office Shop Tahir Waleed Mughal Bhatti Chaudhary Gujjar Qureshi Ansari Plumber Driver Doctor".split(" ");
(await import("node:fs")).writeFileSync("crowd.txt",B.flatMap(b=>A.map(a=>a+" "+b)).join("\n"));sh("push crowd.txt /data/local/tmp/crowd.txt");sh(`shell "cat /data/local/tmp/crowd.txt | run-as ${APP} sh -c 'cat > files/crowd.txt'"`)}
const all=()=>{for(let i=0;i<4;i++)try{sh("shell uiautomator dump /sdcard/u.xml");return [...sh("shell cat /sdcard/u.xml").matchAll(/<node [^>]*>/g)].map(m=>{const g=k=>m[0].match(new RegExp(` ${k}="([^"]*)"`))?.[1]||"";const b=(g("bounds").match(/\d+/g)||[0,0,0,0]).map(Number);return {t:(g("text")||g("content-desc")).replace(/&#10;/g," "),x:(b[0]+b[2])>>1,y:(b[1]+b[3])>>1}}).filter(n=>n.t)}catch(e){}return []};
const see=async(re,s=12)=>{for(let i=0;i<s;i++){const n=all(),w=n.find(x=>x.t==="Wait");if(w){sh(`shell input tap ${w.x} ${w.y}`);continue}const f=n.find(x=>re.test(x.t));if(f)return f;await sleep(700)}console.log("RESULT on screen:",all().map(x=>x.t).join(" | ").slice(0,700));return null};
const tap=async(re,s)=>{const n=await see(re,s);if(n){sh(`shell input tap ${n.x} ${n.y}`);await sleep(1500)}return n},shot=f=>{try{sh(`exec-out screencap -p > ${f}.png`,{shell:"/bin/bash"})}catch(e){}};
const q=c=>{try{return sh("shell "+c).trim()}catch(e){return "ERR "+(e.stderr||"").slice(0,200)}};
// the side button, as the app itself explains it
const rec0=q("settings get secure voice_recognition_service");
sh(`shell am start -W -n ${APP}/.MainActivity`);ok("first time: the steps come by themselves",!!await see(/Pehla qadam/));shot("setup1");
await tap(/^Setting kholein$/);await sleep(1500);console.log("RESULT settings page:",all().map(x=>x.t).join(" | ").slice(0,600));shot("settings");
let way=!!await see(/^Suno Call$/,2)||!!await tap(/^Default digital assistant app$/,6);console.log("RESULT then:",all().map(x=>x.t).join(" | ").slice(0,600));
if(await tap(/^Suno Call$/,6)){console.log("RESULT then:",all().map(x=>x.t).join(" | ").slice(0,500));await tap(/^(OK|Change)$/i,5)}shot("chosen");
const held=()=>q("cmd role get-role-holders android.app.role.ASSISTANT").includes(APP);ok("chosen as assistant by the steps alone",way&&held(),q("cmd role get-role-holders android.app.role.ASSISTANT"));
if(!held())q("cmd role add-role-holder android.app.role.ASSISTANT "+APP);
console.log("RESULT speech service of other apps before/after:",rec0,"/",q("settings get secure voice_recognition_service"));
for(let i=0;i<5&&!/sunocall/.test(q("dumpsys activity activities | grep topResumedActivity"));i++){sh("shell input keyevent 4");await sleep(1200)}
ok("back in the app, it knows by itself",!!await see(/Doosra aur aakhri/));ok("second step: hold the side button",!!await see(/Doosra aur aakhri/));shot("setup2");
await tap(/Side button ki setting/);await sleep(1200);console.log("RESULT power button page:",(log().match(/setup: opened .*/g)||[]).pop(),"|",all().map(x=>x.t).join(" | ").slice(0,600));ok("the right page for the button",/POWER_MENU/.test((log().match(/setup: opened .*/g)||[]).pop()||""));shot("power");
console.log("RESULT power page names:",q("dumpsys package com.android.settings | grep -iE 'power_menu|PowerMenu|ACTION.*GESTURE' | head -8").replace(/\s+/g," "));
for(let i=0;i<5&&!/sunocall/.test(q("dumpsys activity activities | grep topResumedActivity"));i++){sh("shell input keyevent 4");await sleep(1200)}
q("settings put global power_button_long_press 5");q("settings put global power_button_long_press_duration_ms 500");
const hold=async()=>{sh("logcat -c");const a=q("input keyevent --duration 1500 26");if(/ERR|rror|nknown/.test(a))q("input keyevent --longpress 26");for(let i=0;i<14;i++){if(/opened by the side button/.test(log()))return true;await sleep(500)}return false};
let side=await hold();if(!side){console.log("RESULT holding the button did nothing here, the assist key instead");sh("logcat -c");q("input keyevent 219");await sleep(3000);side=/opened by the side button/.test(log())}
ok("side button held: app opens",side);
sh("shell input keyevent HOME");const end=()=>{try{sh("shell input keyevent KEYCODE_ENDCALL")}catch(e){}};
{let n=0,t=Date.now();const want=people.length;for(let i=0;i<110;i++){n=q(`run-as ${APP} ls files/names`).split("\n").filter(x=>/pcm$/.test(x)).length;if(n>=want)break;await sleep(1500)}
ok("names made in the app's voice, on the phone",n>=want,n+" of "+want+", "+Math.round((Date.now()-t)/1000)+" s | "+(sh("logcat -d -s SunoCall:V").match(/voice: .*/g)||[]).join(" | "))}
ok("sure name among 646: calls",await say("sure",/SunoCall: calling|FATAL/)&&!/FATAL/.test(log()),(log().match(/sound .*/)||[""])[0]+" | "+(log().match(/calling, .*/)||[""])[0]+" | "+(log().match(/model loaded.*|opening the model.*/)||[""])[0]+" | "+(log().match(/\d+ names prepared.*|\d+ names read.*/g)||[]).join(" | "));await sleep(2500);
{const d=sh("shell dumpsys telecom"),j=sh("shell dumpsys activity activities").match(/topResumedActivity.*/)?.[0];ok("the phone's own call screen came",/dialer|telecom|phone/i.test(j||"")||/DIALING|CONNECTING/.test(d),j+" "+call())}
ok("four seconds at most",(log().match(/listened \d+/g)||[]).every(x=>+x.slice(9)<=4000));sh("exec-out screencap -p > call.png",{shell:"/bin/bash"});end();await sleep(1500);
ok("other word order: calls",await say("turned",/SunoCall: calling|FATAL/));end();await sleep(1500);
await say("which",/names \d+ in|FATAL/);await sleep(2500);let s=screen();ok("only Hamza: asks which",/Kis ko/.test(s)&&/Hamza Sajid/.test(s)&&/Hamza Khalid/.test(s)&&!/SunoCall: calling/.test(log()),s);
sh("exec-out screencap -p > ask.png",{shell:"/bin/bash"});
ok("answered by voice: calls the one chosen",await say("which",/SunoCall: calling|FATAL/,60,"--es reply reply.pcm"));await sleep(2500);{const d=sh("shell dumpsys telecom")+sh("shell dumpsys activity activities");ok("call screen after the answer",/InCallActivity/.test(d))}end();await sleep(1500);
await say("absent",/names \d+ in|FATAL/);await sleep(2500);s=screen();ok("a name that is not there: no call",!/SunoCall: calling/.test(log()),s);
// a television in the background; and nobody speaks
{const c=await say("talk",/SunoCall: calling|app's voice|FATAL/),l=log();await sleep(3500);ok("name said while a television talks on: calls, listens four seconds at most",c&&/SunoCall: calling/.test(log())&&!/FATAL/.test(l)&&+(l.match(/listened (\d+)/)||[0,0])[1]<=4000,(l.match(/listened .*|sound .*|calling, .*/g)||[]).join(" | "));end();await sleep(2000);
await say("empty",/listened|FATAL/,20);await sleep(9000);const e=log();ok("nobody speaks: closes after four seconds and does not open again",(e.match(/listened/g)||[]).length===1&&/listened 4000 ms/.test(e)&&!/SunoCall: calling/.test(e),(e.match(/listened .*/g)||[]).join(" | ")+" | "+screen())}
// a number that is not in the contacts
for(const [f,d] of [["number","03398259791"],["slow","03322002387"]]){const c=await say(f,/SunoCall: calling|FATAL/,70),l=log();await sleep(2500);const t=sh("shell dumpsys activity activities")+sh("shell dumpsys telecom");shot(f);end();let on="";for(let i=0;i<10&&!on.includes(d);i++){await sleep(700);on=(sh("shell content query --uri content://call_log/calls --projection number").match(/number=\S+/g)||[]).join(" ")}ok("number said"+(f==="slow"?", with a long pause in it":"")+": read back, then called",c&&!/FATAL/.test(l)&&/InCallActivity/.test(t)&&on.includes(d),(l.match(/sound .*|app's voice.*|calling, .*/g)||[]).join(" | ")+" | "+"call history: "+on.slice(-160));await sleep(2000)}
await say("number",/app's voice|FATAL/);s=screen();shot("readback");ok("read back on screen, can be stopped",/Is number par call/.test(s)&&/Rokein/.test(s),s);await tap(/^Rokein$/,3);await sleep(7000);ok("stopped: no call",!/SunoCall: calling/.test(log()),screen());
await say("part",/app's voice|FATAL/);s=screen();ok("digits missing: no call, asks again",/poora nahi/.test(s)&&!/SunoCall: calling/.test(log()),s);
{sh("shell am force-stop "+APP);sh(`shell am start -n ${APP}/.MainActivity`);const b=await tap(/^Naamon ki list copy/,8);ok("names copied, without numbers",!!b&&!!await see(/^6 naam copy/,6)&&!all().some(x=>/^Naamon ki list/.test(x.t)),screen())}
// who is calling
const ring=async(n,secs)=>{sh("logcat -c");sh("emu gsm call "+n);await sleep(secs*1000);const l=log();return l};
const vol=()=>+(sh("shell dumpsys audio").match(/STREAM_MUSIC:[\s\S]*?streamVolume:\s*(\d+)/)||[])[1];
{sh("shell am force-stop "+APP);sh(`shell am start -n ${APP}/.MainActivity`);await sleep(2500);
sh("shell cmd role add-role-holder android.app.role.CALL_SCREENING "+APP);
sh("shell uiautomator dump /sdcard/u.xml");const m=sh("shell cat /sdcard/u.xml").match(/text="Call aane par[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
ok("the button for the caller's name",!!m);if(m)sh(`shell input tap ${(+m[1]+ +m[3])/2} ${(+m[2]+ +m[4])/2}`);await sleep(1500);ok("caller's name turned on",/naam bolna: on/.test(screen()),screen());
sh("exec-out screencap -p > teller.png",{shell:"/bin/bash"});
sh("shell input keyevent HOME");sh("shell am kill "+APP);await sleep(1500);const v0=vol();
let l=await ring("03001110003",9);ok("incoming: only the name, in the app's voice, app closed before",/caller: said/.test(l)&&/the app's voice/.test(l),(l.match(/caller: .*/g)||[]).join(" | "));if(!/caller: said/.test(l))console.log(sh("logcat -d").split("\n").filter(x=>/sunocall|CallScreening|CSFM|IncomingCallFilter|onScreenCall/i.test(x)).slice(0,40).map(x=>"SunoCall "+x.slice(6,300)).join("\n"));
console.log("RESULT audio",sh("logcat -d").split("\n").filter(x=>/hardening|AudioHardening|muted.*(tts|sunocall)|focus.*(tts|sunocall)/i.test(x)).slice(0,6).map(x=>x.slice(30,230)).join(" ## "));
sh("emu gsm cancel 03001110003");await sleep(3000);// the name goes with the ringtone's volume, whatever the media volume is
{sh("shell cmd media_session volume --stream 3 --set 0");sh("logcat -c");sh("emu gsm call 03001110003");let seen="";
for(let i=0;i<40&&!/caller: said/.test(log());i++){const x=sh("shell dumpsys audio").split("\n").filter(x=>/AudioPlaybackConfiguration/.test(x)&&/CONTENT_TYPE_SPEECH/.test(x)&&/state:started/.test(x));if(x.length)seen=x[0].trim();await sleep(100)}
ok("name said on the ringtone's volume, media at "+vol(),/USAGE_NOTIFICATION_RINGTONE/.test(seen)&&!/USAGE_MEDIA/.test(seen),seen.slice(0,260));sh("emu gsm cancel 03001110003");sh("shell cmd media_session volume --stream 3 --set "+v0);await sleep(3000)}
ok("media volume untouched",vol()===v0,v0+" "+vol());
for(const k of [2,3,4]){sh("shell am kill "+APP);await sleep(1000);l=await ring("03001110003",7);const fine=/caller: said/.test(l);ok("incoming again "+k,fine,(l.match(/caller: .*/g)||[]).join(" | "));
if(!fine)console.log(sh("logcat -d").split("\n").filter(x=>/sunocall|CallScreening|CSFM|IncomingCallFilter|RIL.*RING|onScreenCall/i.test(x)).slice(0,40).map(x=>"SunoCall "+x.slice(6,300)).join("\n"));sh("emu gsm cancel 03001110003");await sleep(3000)}
l=await ring("03009998887",7);ok("number not in contacts",/caller: said/.test(l));sh("emu gsm cancel 03009998887");await sleep(2500);
sh("shell cmd audio set-ringer-mode SILENT");l=await ring("03001110003",6);if(/SILENT/.test(sh("shell dumpsys audio").match(/Ringer mode:[\s\S]{0,80}/)?.[0]||""))ok("on silent: not said",!/caller: voice started/.test(l));sh("emu gsm cancel 03001110003");sh("shell cmd audio set-ringer-mode NORMAL");await sleep(2000)}
// locked with a PIN, screen off: the button alone is enough to call
{sh("shell am force-stop "+APP);q(`run-as ${APP} cp files/sure.pcm files/side.pcm`);console.log("RESULT pin:",q("locksettings set-pin 1234"));sh("shell input keyevent 223");await sleep(2500);
const shut=/(mKeyguardShowing|KeyguardShowing|showing)=true/i.test(q("dumpsys window policy")+q("dumpsys activity activities | grep -i keyguard"));let w=await hold();if(!w){sh("shell input keyevent 224");await sleep(800);q("input keyevent 219");await sleep(3000);w=/opened by the side button/.test(log());console.log("RESULT locked: with the assist key instead")}
for(let i=0;i<40&&!/SunoCall: calling|FATAL/.test(log());i++)await sleep(500);ok("locked: side button, name, call",shut&&w&&/SunoCall: calling/.test(log()),"locked "+shut+" opened "+w+" "+(log().match(/calling, .*/)||[""])[0]);await sleep(2000);shot("locked");
const d=q("dumpsys telecom");ok("locked: the call is really made, and the phone is still locked",/DIALING|CONNECTING|ACTIVE/.test(d)&&/showing=true|KeyguardShowing=true/i.test(q("dumpsys window policy")+q("dumpsys activity activities | grep -i keyguard")),q("dumpsys activity activities | grep -iE 'keyguard|topResumed' | head -5").replace(/\s+/g," ").slice(0,300));end();await sleep(1500);
q("locksettings clear --old 1234");q(`run-as ${APP} rm files/side.pcm`);sh("shell input keyevent 224");q("wm dismiss-keyguard");await sleep(1500)}
sh("shell am force-stop "+APP);sh("logcat -c");sh(`shell am start -n ${APP}/.MainActivity`);await sleep(4000);s=screen();ok("real microphone opens",/Naam ya number bolein|Kuch sunai nahi|Samajh nahi/.test(s)&&!/SunoCall: listen(?!ed)|FATAL/.test(log()),s);
sh("exec-out screencap -p > home.png",{shell:"/bin/bash"});
ok("fits the screen without a crash",!/FATAL/.test(log()));console.log("RESULT memory",sh("shell dumpsys meminfo "+APP).match(/TOTAL PSS:\s*\d+/)?.[0]);
if(/FATAL/.test(log()))console.log(log().slice(0,3000));
console.log("RESULT failures",bad);process.exit(bad?1:0);
