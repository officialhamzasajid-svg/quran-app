// Keeps the app itself on the phone. Network first, so updates arrive; saved copy when offline or slow.
const NAME="quran-shell-26";
const FILES=["./","style.css","data.js","search.js","app.js","quran.json","baleela.json","voice/listen.js","voice/features.js","voice/wake.js","voice/ort.mjs","icon.png","manifest.webmanifest"];
self.addEventListener("install",e=>e.waitUntil(caches.open(NAME).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith("quran-shell-")&&n!==NAME).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin)return;
  if(/\/call\//.test(u.pathname))return;                                   // the download page of the other app
  if(/\/voice\/(.*\.(wasm|onnx)|wake\.json)$/.test(u.pathname))return;      // large; the page keeps these itself
  const saved=()=>caches.match(e.request,{ignoreSearch:true});
  // These change only together with NAME, so the saved copy is right, and the mic never waits for the internet.
  if(/\/voice\//.test(u.pathname))return e.respondWith(saved().then(r=>r||fetch(e.request)));
  const net=fetch(e.request).then(r=>{
    if(r.ok){const copy=r.clone();caches.open(NAME).then(c=>c.put(u.origin+u.pathname,copy))}
    return r;
  });
  const slow=new Promise(f=>setTimeout(f,4000)).then(saved).then(r=>r||net);
  e.respondWith(Promise.race([net,slow]).catch(()=>saved().then(r=>r||Response.error())));
});
