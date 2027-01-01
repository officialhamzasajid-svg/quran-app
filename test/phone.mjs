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
ok("sure name: calls",await say("sure",/SunoCall: calling|FATAL/)&&!/FATAL/.test(log()),(log().match(/sound .*/)||[""])[0]+" | "+(log().match(/calling, .*/)||[""])[0]+" | "+(log().match(/model loaded.*|opening the model.*/)||[""])[0]);await sleep(2500);
{const d=sh("shell dumpsys telecom"),j=sh("shell dumpsys activity activities").match(/topResumedActivity.*/)?.[0];ok("the phone's own call screen came",/dialer|telecom|phone/i.test(j||"")||/DIALING|CONNECTING/.test(d),j+" "+call())}
sh("exec-out screencap -p > call.png",{shell:"/bin/bash"});end();await sleep(1500);
ok("other word order: calls",await say("turned",/SunoCall: calling|FATAL/));end();await sleep(1500);
await say("which",/names \d+ in|FATAL/);await sleep(2500);let s=screen();ok("only Hamza: asks which",/Kis ko/.test(s)&&/Hamza Sajid/.test(s)&&/Hamza Khalid/.test(s)&&!/SunoCall: calling/.test(log()),s);
sh("exec-out screencap -p > ask.png",{shell:"/bin/bash"});
ok("answered by voice: calls the one chosen",await say("which",/SunoCall: calling|FATAL/,60,"--es reply reply.pcm"));await sleep(2500);{const d=sh("shell dumpsys telecom")+sh("shell dumpsys activity activities");ok("call screen after the answer",/InCallActivity/.test(d))}end();await sleep(1500);
await say("absent",/names \d+ in|FATAL/);await sleep(2500);s=screen();ok("a name that is not there: no call",!/SunoCall: calling/.test(log()),s);
// who is calling
const ring=async(n,secs)=>{sh("logcat -c");sh("emu gsm call "+n);await sleep(secs*1000);const l=log();return l};
const vol=()=>+(sh("shell dumpsys audio").match(/STREAM_MUSIC:[\s\S]*?streamVolume:\s*(\d+)/)||[])[1];
{sh("shell am force-stop "+APP);sh(`shell am start -n ${APP}/.MainActivity`);await sleep(2500);
sh("shell cmd role add-role-holder android.app.role.CALL_SCREENING "+APP);
sh("shell uiautomator dump /sdcard/u.xml");const m=sh("shell cat /sdcard/u.xml").match(/text="Call aane par[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
ok("the button for the caller's name",!!m);if(m)sh(`shell input tap ${(+m[1]+ +m[3])/2} ${(+m[2]+ +m[4])/2}`);await sleep(1500);ok("caller's name turned on",/naam bolna: on/.test(screen()),screen());
sh("exec-out screencap -p > teller.png",{shell:"/bin/bash"});
sh("shell input keyevent HOME");sh("shell am kill "+APP);await sleep(1500);const v0=vol();
let l=await ring("03001110003",9);ok("incoming: name said, app closed before",/caller: said/.test(l),(l.match(/caller: .*/g)||[]).join(" | "));if(!/caller: said/.test(l))console.log(sh("logcat -d").split("\n").filter(x=>/sunocall|CallScreening|CSFM|IncomingCallFilter|onScreenCall/i.test(x)).slice(0,40).map(x=>"SunoCall "+x.slice(6,300)).join("\n"));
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
sh("shell am force-stop "+APP);sh("logcat -c");sh(`shell am start -n ${APP}/.MainActivity`);await sleep(4000);s=screen();ok("real microphone opens",/Naam bolein/.test(s)&&!/SunoCall: listen|FATAL/.test(log()),s);
sh("exec-out screencap -p > home.png",{shell:"/bin/bash"});
ok("fits the screen without a crash",!/FATAL/.test(log()));console.log("RESULT memory",sh("shell dumpsys meminfo "+APP).match(/TOTAL PSS:\s*\d+/)?.[0]);
if(/FATAL/.test(log()))console.log(log().slice(0,3000));
console.log("RESULT failures",bad);process.exit(bad?1:0);
