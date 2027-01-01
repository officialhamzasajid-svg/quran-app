#!/bin/bash
# Gathers what the app carries inside: the site itself, the offline mic and one whole reciter.
set -euo pipefail
cd "$(dirname "$0")"
Q=Abdurrahmaan_As-Sudais_64kbps
rm -rf bundle && mkdir -p bundle/audio/$Q bundle/www
cp -R ../index.html ../*.css ../*.js ../*.json ../icon.png ../manifest.webmanifest ../voice bundle/www/
curl -fsSL --retry 5 -o all.zip https://everyayah.com/data/$Q/000_versebyverse.zip
unzip -qoj all.zip '*.mp3' -d bundle/audio/$Q && rm all.zip
cd bundle/audio/$Q
find . -name '*.mp3' ! -regex './[0-9][0-9][0-9][0-9][0-9][0-9]\.mp3' -delete
node -e '
const fs=require("fs"),C=eval(fs.readFileSync("../../../../data.js","utf8").match(/const COUNTS=(\[[\s\S]*?\]);/)[1]),p=n=>String(n).padStart(3,"0");
const want=new Set(C.flatMap((n,i)=>Array.from({length:n},(_,j)=>p(i+1)+p(j+1)+".mp3")));
for(const f of fs.readdirSync("."))if(!want.has(f))fs.unlinkSync(f);
const bad=[...want].filter(f=>!fs.existsSync(f)||fs.statSync(f).size<1500);
console.log("verses",want.size,"missing or broken",bad.length,bad.slice(0,20).join(" "));
if(want.size!==6236||bad.length)process.exit(1)'
