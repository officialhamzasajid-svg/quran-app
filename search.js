// Turns typed or spoken input into a place in the Quran.
// find(query, quran) -> {type:"go", s, a} | {type:"list", items:[{s,a}]} | {type:"none"} | {type:"bad", why}
const Search=(()=>{
  const digits=t=>t.replace(/[٠-٩]/g,d=>d.charCodeAt(0)-0x660).replace(/[۰-۹]/g,d=>d.charCodeAt(0)-0x6f0);
  // Basic Arabic/Urdu letter folding. Keeps alif.
  const fold=t=>t.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g,"")
    .replace(/[أإآٱ]/g,"ا").replace(/ء/g,"").replace(/ؤ/g,"و").replace(/[ئىیيےۓ]/g,"ي")
    .replace(/[ةہۃھۂە]/g,"ه").replace(/ک/g,"ك").replace(/ں/g,"ن").replace(/[^\u0621-\u064a\s]/g," ").replace(/\s+/g," ").trim();
  // Skeleton without alif or spaces, so Uthmani and everyday spelling meet.
  const skel=t=>fold(t.replace(/\u0648\u0670/g,"")).replace(/[\u0627\s]/g,"");
  const isAr=t=>/[\u0600-\u06ff]/.test(t);
  const roman=t=>t.toLowerCase().replace(/^(al|an|ar|as|ash|at|az|ad|adh)[\s-]+/,"").replace(/[^a-z]/g,"")
    .replace(/ee|ii/g,"i").replace(/oo|ou/g,"u").replace(/th/g,"s").replace(/dh/g,"z").replace(/q/g,"k").replace(/ai|ei/g,"e").replace(/au|aw/g,"o").replace(/(.)\1+/g,"$1").replace(/h$/,"");
  const dist=(a,b)=>{let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];for(let j=1;j<=b.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=c}return p[b.length]};

  let idx;
  function build(quran){
    if(idx)return idx;
    let all="";const start=[],ref=[];
    quran.forEach((s,i)=>s.v.forEach((t,j)=>{start.push(all.length);ref.push([i+1,j+1]);all+=skel(t)}));
    const tri=new Map();
    for(let i=0;i+3<=all.length;i++){const k=all.substr(i,3);let l=tri.get(k);if(!l)tri.set(k,l=[]);l.push(i)}
    const names=quran.map((s,i)=>{
      const al=ALIASES[i+1]||[];
      const ar=[s.n,...al.filter(isAr)].map(fold);
      return {ar:[...new Set(ar.flatMap(x=>[x,x.replace(/^ال/,"")]))],ro:[NAMES[i],...al.filter(x=>!isAr(x))].map(roman)};
    });
    return idx={all,start,ref,tri,names};
  }
  const at=pos=>{let lo=0,hi=idx.start.length-1;while(lo<hi){const m=(lo+hi+1)>>1;idx.start[m]<=pos?lo=m:hi=m-1}return lo};

  // A misheard first letter or two lines up with the tail of the verse before. Reading that
  // barely touches a verse's end and runs on into the next one began at the next one.
  function begins(pos,len){
    const v=at(pos),end=idx.start[v+1],k=end-pos;
    return end!==undefined&&len-k>=3&&k<(end-idx.start[v])/2&&(k<=4||k<len*.2)?v+1:v;
  }

  function byName(t){
    const {names}=idx;
    if(isAr(t)){
      const f=fold(t),g=f.replace(/^ال/,"");
      let r=names.findIndex(n=>n.ar.includes(f)||n.ar.includes(g));
      if(r<0){const k=g.replace(/[ا\s]/g,""),h=names.flatMap((n,i)=>k&&n.ar.some(x=>x.replace(/[ا\s]/g,"")===k)?[i]:[]);if(h.length===1)r=h[0]}
      return r<0?[]:[r+1];
    }
    const r=roman(t);if(!r)return[];
    let best=9,hit=[];
    names.forEach((n,i)=>{const d=Math.min(...n.ro.map(x=>dist(r,x)));if(d<best){best=d;hit=[i+1]}else if(d===best)hit.push(i+1)});
    if(best<=(r.length<4?0:r.length<7?1:2))return hit;
    return r.length>2?names.flatMap((n,i)=>n.ro.some(x=>x.startsWith(r))?[i+1]:[]):[];
  }

  function byText(t){
    // Reciters often begin with ta'awwuz and bismillah; drop them when more follows,
    // even if the recogniser misheard the last letters.
    let f=fold(t);
    for(const p of [/^اعوذ بالله\s.*?الرجي\S*\s*/,/^بسم الله\s+الرح\S*\s+الرح\S*\s*/]){const r=f.replace(p,"");if(skel(r).length>3)f=r}
    let q=skel(f);
    if(q.length<3)return[];
    const {all,tri}=idx,hits=[],seen=new Set();
    // For deciding while the reciter is still reading: how many letters there are to go by (none when it
    // is only the opening words so far), how far off they are, and by how many letters the next best verse is worse.
    const sure={n:/^(ا?عوذ|بسم)/.test(f)?0:q.length,err:0,gap:q.length};
    const add=(pos,err)=>{const v=begins(pos,q.length);if(!seen.has(v)){seen.add(v);hits.push({v,err})}};
    for(let p=all.indexOf(q);p>=0;p=all.indexOf(q,p+1))add(p,0);
    if(q.length>=6&&hits.length<2){
      const votes=new Map();
      for(let i=0;i+3<=q.length;i++)for(const p of tri.get(q.substr(i,3))||[]){const b=(p-i)>>3;votes.set(b,(votes.get(b)||0)+1)}
      const top=[...votes].map(([b,n])=>[b,n+(votes.get(b+1)||0)]).sort((x,y)=>y[1]-x[1]).slice(0,40);
      const found=[];
      for(const [b] of top){
        const from=Math.max(0,b*8-10),w=all.slice(from,from+q.length*1.4+30);
        // Best substring alignment, remembering where it starts.
        let c=[...Array(w.length+1)].map((_,j)=>[0,j]);
        for(let i=1;i<=q.length;i++){const n=[[i,0]];for(let j=1;j<=w.length;j++){
          const m=[c[j-1][0]+(q[i-1]!==w[j-1]),c[j-1][1]],d=[c[j][0]+1,c[j][1]],e=[n[j-1][0]+1,n[j-1][1]];
          n[j]=m[0]<=d[0]&&m[0]<=e[0]?m:d[0]<=e[0]?d:e}c=n}
        const m=c.reduce((x,y)=>y[0]<x[0]?y:x);
        found.push([m[0]/q.length,from+m[1]]);
      }
      found.sort((x,y)=>x[0]-y[0]);
      const best=found[0];
      if(!hits.length&&best&&best[0]<=.4)for(const f of found)if(f[0]<=best[0]+.03)add(f[1],f[0]);
      if(hits.length&&best){sure.err=best[0];const next=found.find(f=>!seen.has(begins(f[1],q.length)));if(next)sure.gap=(next[0]-best[0])*q.length}
    }
    return Object.assign(hits.map(h=>({s:idx.ref[h.v][0],a:idx.ref[h.v][1]})),{sure});
  }

  const go=(s,a)=>s<1||s>114?{type:"bad",why:"Surah number 1 se 114 tak hota hai."}
    :a<1||a>COUNTS[s-1]?{type:"bad",why:`Surah ${NAMES[s-1]} mein ${COUNTS[s-1]} ayat hain.`}:{type:"go",s,a};

  function find(raw,quran){
    build(quran);
    const t=digits(raw).trim();if(!t)return{type:"none"};
    const nums=(t.match(/\d+/g)||[]).map(Number);
    if(/(^|\s)(para|parah|juz|sipara)(?=\s|\d|$)|پارہ|پاره|سپارہ|جزء|الجزء/i.test(t)&&nums.length===1){
      const p=nums[0];return p>=1&&p<=30?go(...PARA_START[p-1]):{type:"bad",why:"Para number 1 se 30 tak hota hai."};
    }
    const words=t.replace(/\d+/g," ").replace(/[:.,،\-–]/g,m=>m==="-"?"-":" ")
      .replace(/(^|\s)(surah|surat|sura|soorat|soorah|ayat|ayah|aayat|ayaat|number|no|nambar|ki|ka|se|سورۃ|سورة|سورت|سورہ|سوره|آیت|ایت|آية|اية|الآية|آیات|نمبر|رقم|کی|کا|سے)(?=\s|$)/gi,"$1")
      .replace(/(^|\s)(surah|surat|sura|soorat|soorah|ayat|ayah|aayat|ayaat|number|no|nambar|ki|ka|se|سورۃ|سورة|سورت|سورہ|سوره|آیت|ایت|آية|اية|الآية|آیات|نمبر|رقم|کی|کا|سے)(?=\s|$)/gi,"$1").replace(/\s+/g," ").trim();
    if(!/[a-z\u0621-\u06d3]/i.test(words)){
      if(nums.length>=2)return go(nums[0],nums[1]);
      if(nums.length===1)return go(nums[0],1);
      return{type:"none"};
    }
    const n=byName(words);
    if(n.length===1)return go(n[0],nums[0]||1);
    if(n.length>1)return{type:"list",items:n.map(s=>({s,a:Math.min(nums[0]||1,COUNTS[s-1])}))};
    if(isAr(t)){
      const h=byText(t.replace(/\d+/g," "));
      if(h.length===1)return{type:"go",...h[0],text:true,sure:h.sure};
      if(h.length)return{type:"list",items:h,sure:h.sure};
    }
    return{type:"none"};
  }
  return{find};
})();
if(typeof module!=="undefined")module.exports=Search;
