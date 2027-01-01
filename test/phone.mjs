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
for(const f of ["sure","which","turned","absent","reply"]){sh(`push test/${f}.pcm /data/local/tmp/${f}.pcm`);sh(`shell "run-as ${APP} mkdir -p files; cat /data/local/tmp/${f}.pcm | run-as ${APP} sh -c 'cat > files/${f}.pcm'"`)}
const end=()=>{try{sh("shell input keyevent KEYCODE_ENDCALL")}catch(e){}};
ok("sure name: calls",await say("sure",/SunoCall: calling|FATAL/)&&!/FATAL/.test(log()),(log().match(/sound .*/)||[""])[0]);await sleep(2500);
{const d=sh("shell dumpsys telecom"),j=sh("shell dumpsys activity activities").match(/topResumedActivity.*/)?.[0];ok("the phone's own call screen came",/dialer|telecom|phone/i.test(j||"")||/DIALING|CONNECTING/.test(d),j+" "+call())}
sh("exec-out screencap -p > call.png",{shell:"/bin/bash"});end();await sleep(1500);
ok("other word order: calls",await say("turned",/SunoCall: calling|FATAL/));end();await sleep(1500);
await say("which",/names \d+ in|FATAL/);await sleep(2500);let s=screen();ok("only Hamza: asks which",/Kis ko/.test(s)&&/Hamza Sajid/.test(s)&&/Hamza Khalid/.test(s)&&!/SunoCall: calling/.test(log()),s);
sh("exec-out screencap -p > ask.png",{shell:"/bin/bash"});
ok("answered by voice: calls the one chosen",await say("which",/SunoCall: calling|FATAL/,60,"--es reply reply.pcm"));await sleep(2500);{const d=sh("shell dumpsys telecom")+sh("shell dumpsys activity activities");ok("call screen after the answer",/InCallActivity/.test(d))}end();await sleep(1500);
await say("absent",/names \d+ in|FATAL/);await sleep(2500);s=screen();ok("a name that is not there: no call",!/SunoCall: calling/.test(log()),s);
sh("shell am force-stop "+APP);sh("logcat -c");sh(`shell am start -n ${APP}/.MainActivity`);await sleep(4000);s=screen();ok("real microphone opens",/Naam bolein/.test(s)&&!/SunoCall: listen|FATAL/.test(log()),s);
sh("exec-out screencap -p > home.png",{shell:"/bin/bash"});
ok("fits the screen without a crash",!/FATAL/.test(log()));console.log("RESULT memory",sh("shell dumpsys meminfo "+APP).match(/TOTAL PSS:\s*\d+/)?.[0]);
if(/FATAL/.test(log()))console.log(log().slice(0,3000));
console.log("RESULT failures",bad);process.exit(bad?1:0);
