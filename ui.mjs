import {execSync} from "node:child_process";import fs from "node:fs";
const sh=(c,t=120000)=>{try{return execSync("adb "+c,{encoding:"utf8",timeout:t,stdio:["ignore","pipe","pipe"]})}catch(e){return "ERR "+(e.stderr||e.message)+(e.stdout||"")}},sleep=t=>new Promise(r=>setTimeout(r,t));
const dump=()=>{sh("shell uiautomator dump /sdcard/u.xml");return sh("shell cat /sdcard/u.xml")};
const texts=x=>[...x.matchAll(/ text="([^"]+)"/g)].map(m=>m[1]).join(" | ");
const tap=(x,re)=>{for(const m of x.matchAll(/<node [^>]*>/g)){const t=m[0].match(/ text="([^"]*)"/)?.[1];if(t&&re.test(t)){const [a,b,c,d]=m[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);sh(`shell input tap ${(a+c)/2} ${(b+d)/2}`);return t}}return ""};
console.log("RESULT abis",sh("shell getprop ro.product.cpu.abilist").trim());
for(const c of ["settings put global hide_error_dialogs 1","svc power stayon true","appops set com.android.shell REQUEST_INSTALL_PACKAGES allow"])sh("shell "+c);
console.log("RESULT adb install of the real file:",sh("install -r good.apk",300000).trim().slice(-300));
console.log("RESULT uninstall",sh("uninstall com.sunocall.app").trim());
const b=fs.readFileSync("good.apk");
const flip=Buffer.from(b);for(let i=0;i<4096;i++)flip[200000000+i]^=0x5a;fs.writeFileSync("flip.apk",flip);
fs.writeFileSync("cut.apk",b.subarray(0,300000000));
const tail=Buffer.from(b);tail.fill(0,b.length-3000000);fs.writeFileSync("tail.apk",tail);
for(const n of ["good","flip","cut","tail"]){
  sh("logcat -c");sh(`push ${n}.apk /sdcard/Download/${n}.apk`,300000);sh(`shell rm -f /data/local/tmp/x`);
  sh(`shell content call --uri content://media --method scan_volume --arg external_primary`);await sleep(4000);
  const q=sh(`shell "content query --uri content://media/external/downloads --projection _id:_display_name"`),id=q.split("\n").find(l=>l.includes(n+".apk"))?.match(/_id=(\d+)/)?.[1];
  console.log("RESULT",n,"id",id,sh(`shell am start -a android.intent.action.VIEW -t application/vnd.android.package-archive -d content://media/external/downloads/${id} --grant-read-uri-permission`).trim().slice(-160));
  let last="";
  for(let i=0;i<30;i++){await sleep(2000);const x=dump(),t=texts(x);if(t&&t!==last){console.log("RESULT",n,i*2+"s:",t.slice(0,300));last=t}
    if(/problem|can.t install|not installed|invalid|App installed/i.test(t))break;
    tap(x,/^(Install|Update|Settings|Continue|Install anyway|More details)$/i);if(/Allow from this source/i.test(t)){tap(x,/Allow from this source/i);await sleep(800);sh("shell input keyevent BACK")}}
  sh(`exec-out screencap -p > ${n}.png`);
  console.log("RESULT",n,"installed:",/package:/.test(sh("shell pm path com.sunocall.app")));
  console.log(sh("logcat -d").split("\n").filter(l=>/PackageInstaller|PackageManager|INSTALL_|InstallStag|Verif|apk/i.test(l)&&/fail|error|exception|INSTALL_|invalid|reject/i.test(l)).slice(-12).map(l=>"LOG "+l.slice(0,300)).join("\n"));
  sh("uninstall com.sunocall.app");sh("shell input keyevent HOME");sh(`shell rm /sdcard/Download/${n}.apk`);
}
