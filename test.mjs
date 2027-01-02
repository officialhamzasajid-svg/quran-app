// The old app with a saved place, then this app used by taps only.
import {execSync} from "node:child_process";
const sh=c=>{try{return execSync("timeout 300 adb "+c,{encoding:"utf8",maxBuffer:1e8,stdio:["ignore","pipe","pipe"]})}catch(e){return "ERR "+(e.stdout||"")+(e.stderr||"")}},z=t=>new Promise(r=>setTimeout(r,t));
const Q="com.sunocall.app",A="com.sunocall.update";let bad=0;const ok=(n,v,x="")=>{console.log("RESULT",v?"ok  ":"FAIL",n,x);if(!v)bad++};
const nodes=()=>{sh("shell uiautomator dump /sdcard/u.xml");return [...sh("shell cat /sdcard/u.xml").matchAll(/<node [^>]*>/g)].map(m=>{const g=k=>m[0].match(new RegExp(` ${k}="([^"]*)"`))?.[1]||"";const b=g("bounds").match(/\d+/g)?.map(Number)||[0,0,0,0];return {t:g("text")||g("content-desc"),x:(b[0]+b[2])>>1,y:(b[1]+b[3])>>1}}).filter(n=>n.t)};
const see=async(re,s=60)=>{for(let i=0;i<s;i++){const n=nodes(),w=n.find(x=>/^Wait$/.test(x.t));if(w){sh(`shell input tap ${w.x} ${w.y}`);continue}const f=n.find(x=>re.test(x.t));if(f)return f;await z(800)}console.log("RESULT on screen:",nodes().map(x=>x.t).join(" | ").slice(0,500));return null};
const tap=async(re,s)=>{const n=await see(re,s);if(n)sh(`shell input tap ${n.x} ${n.y}`);return n};
const info=()=>{const d=sh("shell dumpsys package "+Q);return [d.match(/versionName=(\S+)/)?.[1],d.match(/firstInstallTime=(.*)/)?.[1]]},shot=f=>{try{execSync(`adb exec-out screencap -p > ${f}.png`,{shell:"/bin/bash"})}catch{}};
for(const c of ["settings put global hide_error_dialogs 1","svc power stayon true","input keyevent KEYCODE_WAKEUP","wm dismiss-keyguard","svc wifi disable","svc data disable"])sh("shell "+c);
console.log("RESULT old app",sh("install old.apk").trim().slice(-80));sh(`shell pm grant ${Q} android.permission.RECORD_AUDIO`);const was=info();
console.log("RESULT this app",sh("install naam.apk").trim().slice(-80));sh(`shell am start -W -n ${A}/.MainActivity`);
ok("says what it will do",!!await see(/shor mein behtar/));shot("first");await tap(/^Update karein$/);
const leave=process.env.LEAVE==="yes",re=/^Always allow$|Allow from this source|Allow permission/i,src=leave?await see(re,25):await tap(re,25);ok("asks for the permission"+(leave?", left as it is":""),!!src);await z(1200);shot("allow");sh("shell input keyevent 4");
const t=Date.now();let up=null;
for(let i=0;i<5&&!up;i++){const n=await see(/^Update$|^Only this time$|^Settings$|^Dobara koshish karein$/,i?30:60);if(!n)break;console.log("RESULT screen:",nodes().map(x=>x.t).join(" | ").slice(0,300));if(n.t==="Update"){up=n;break}shot("extra");sh(`shell input tap ${n.x} ${n.y}`);await z(1500);if(n.t==="Settings"){await tap(re,15);await z(800);sh("shell input keyevent 4");await z(1500)}}
ok("Android offers the update, no internet",!!up,"after s "+(Date.now()-t)/1000);shot("update");if(!up){console.log("RESULT notes",sh("logcat -d -s SunoUpdate:V").slice(-900));process.exit(1)}sh(`shell input tap ${up.x} ${up.y}`);
ok("says it is done",!!await see(/Ho gaya/,120),"after s "+(Date.now()-t)/1000);shot("done");
const now=info(),path=sh("shell pm path "+Q).trim().replace("package:",""),sum=sh("shell sha256sum "+path).slice(0,64);
ok("version and data kept",now[0]==="1."+process.env.VER&&now[1]===was[1],was+" -> "+now);ok("the very file that was released",sum===process.env.WANT,sum);
ok("microphone permission kept",/RECORD_AUDIO: granted=true/.test(sh("shell dumpsys package "+Q)));
sh(`shell am start -W -n ${Q}/.MainActivity`);ok("the app opens",!!await see(/Naam ya number|Kuch sunai|Samajh nahi|ijazat|allow|qadam/i,40));
sh("shell input keyevent 3");await z(1000);let n=null;for(const c of ["keyevent 284","swipe 540 1300 540 200 150","swipe 540 1500 540 300 400"]){sh("shell input "+c);await z(2500);n=await see(/^Suno Call$/,4);if(n)break}ok("new name among the apps",!!n,nodes().map(x=>x.t).filter(x=>/suno/i.test(x)).join(" | "));shot("apps");
sh(`shell am start -n ${A}/.MainActivity`);await tap(/delete karein$/);ok("offers to remove itself",!!await see(/uninstall/i,15));await tap(/^OK$|^Uninstall$/,10);await z(3000);ok("removed itself",!sh("shell pm list packages "+A).includes(A));
console.log("RESULT notes",sh("logcat -d -s SunoUpdate:V AndroidRuntime:E").split("\n").slice(-14).map(x=>x.slice(31,190)).join(" ; "));
console.log("RESULT failures",bad);process.exit(bad?1:0);
