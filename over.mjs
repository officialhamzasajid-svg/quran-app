// The released file itself, put over version 1.3 as on the real phone.
import {execSync} from "node:child_process";
const A="com.sunocall.app",sh=c=>{try{return execSync("adb "+c,{encoding:"utf8",timeout:120000,maxBuffer:1e8,stdio:["ignore","pipe","pipe"]})}catch(e){return "ERR "+(e.stdout||"")+(e.stderr||"")}},z=t=>new Promise(r=>setTimeout(r,t));
let bad=0;const ok=(n,v,x="")=>{console.log("RESULT",v?"ok  ":"FAIL",n,x);if(!v)bad++};
const ver=()=>sh("shell dumpsys package "+A).match(/versionName=(\S+)/)?.[1],log=()=>sh("logcat -d -s SunoCall:V AndroidRuntime:E");
const dump=()=>{sh("shell uiautomator dump /sdcard/u.xml");return sh("shell cat /sdcard/u.xml")};
for(const c of ["settings put global hide_error_dialogs 1","svc power stayon true","input keyevent KEYCODE_WAKEUP","wm dismiss-keyguard"])sh("shell "+c);
console.log("RESULT abis",sh("shell getprop ro.product.cpu.abilist").trim());
console.log("RESULT old",sh("install old.apk").trim().slice(-120),ver());
const r=sh("install -r new.apk").trim();ok("installs over 1.3",/Success/.test(r)&&ver()==="1.6",r.slice(-200)+" "+ver());
for(const p of ["RECORD_AUDIO","READ_CONTACTS","CALL_PHONE"])sh(`shell pm grant ${A} android.permission.${p}`);
sh("logcat -c");sh(`shell am start -n ${A}/.MainActivity`);for(let i=0;i<40&&!/model loaded|FATAL|long way/.test(log());i++)await z(500);
ok("opens, the model loads the fast way",/model loaded/.test(log())&&!/FATAL|long way/.test(log()),log().split("\n").slice(1,6).join(" | ").slice(0,500));
sh("shell cmd role add-role-holder android.app.role.CALL_SCREENING "+A);
const m=dump().match(/text="Call aane par[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);ok("button",!!m);if(m)sh(`shell input tap ${(+m[1]+ +m[3])/2} ${(+m[2]+ +m[4])/2}`);await z(1500);
ok("turned on",/naam bolna: on/.test(dump()));sh("shell input keyevent HOME");
for(const k of [1,2,3]){sh("shell am kill "+A);await z(1000);sh("logcat -c");sh("emu gsm call 03009998887");await z(7000);const l=log();ok("incoming "+k,/caller: said/.test(l),(l.match(/caller: .*/g)||[]).join(" | "));sh("emu gsm cancel 03009998887");await z(2500)}
console.log("RESULT failures",bad);process.exit(bad?1:0);
