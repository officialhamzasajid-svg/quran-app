// Listens for "Suno Quran" or "Hey Quran" while the recitation plays, on the phone itself.
// Sound -> mel spectrum -> Google's speech embedding (one vector each 80 ms) -> our own small nets.
import * as ort from "./ort.mjs";
const at=f=>new URL(f,import.meta.url).href,get=async f=>{const r=await fetch(at(f));if(!r.ok)throw new Error("missing "+f);return r};
let mel,emb,net,raw,mels,steps,hits,rest,left,busy=Promise.resolve();
const reset=()=>{raw=new Float32Array(480);left=new Float32Array(0);mels=new Float32Array(76*32).fill(1);steps=[];hits=0;rest=25};
reset();
const ready=(async()=>{
  ort.env.wasm.numThreads=1;ort.env.logLevel="error";
  const [w,m,e,n]=await Promise.all([get("ort.wasm").then(r=>r.arrayBuffer()),get("wake-mel.onnx").then(r=>r.arrayBuffer()),get("wake-emb.onnx").then(r=>r.arrayBuffer()),get("wake.json").then(r=>r.json())]);
  ort.env.wasm.wasmBinary=w;
  mel=await ort.InferenceSession.create(new Uint8Array(m),{executionProviders:["wasm"]});
  emb=await ort.InferenceSession.create(new Uint8Array(e),{executionProviders:["wasm"]});
  net={...n,nets:n.nets.map(o=>Object.fromEntries(Object.entries({...o,mean:n.mean,std:n.std,h:n.h}).map(([k,v])=>[k,Array.isArray(v)?Float32Array.from(v):v])))};
})();
ready.catch(()=>{});
// 16 steps of 96 numbers in, how sure it is out (log odds). Same sums as the training program.
export function score(rows,n){
  const H=n.h,K=5,T=16,O=T-K+1,x=new Float32Array(T*H),f=new Float32Array(96);
  for(let t=0;t<T;t++){
    let m=0,v=0;for(let i=0;i<96;i++){f[i]=(rows[t][i]-n.mean[i])/n.std[i];m+=f[i]/96}
    for(let i=0;i<96;i++)v+=(f[i]-m)**2/96;v=Math.sqrt(v+1e-5);
    for(let j=0;j<H;j++){let s=n.ab[j];for(let i=0;i<96;i++)s+=n.aw[j*96+i]*(f[i]-m)/v;x[t*H+j]=Math.max(0,s)}
  }
  const c=new Float32Array(H*O);
  for(let j=0;j<H;j++)for(let t=0;t<O;t++){let s=n.cb[j];for(let i=0;i<H;i++)for(let k=0;k<K;k++)s+=n.cw[(j*H+i)*K+k]*x[(t+k)*H+i];c[j*O+t]=Math.max(0,s)}
  let z=n.zb[0];const R=n.ob.length;
  for(let j=0;j<R;j++){let s=n.ob[j];for(let i=0;i<c.length;i++)s+=n.ow[j*c.length+i]*c[i];z+=n.zw[j]*Math.max(0,s)}
  return z;
}
async function hear(x){                    // 80 ms, 1280 samples
  const w=new Float32Array(1760);w.set(raw);for(let i=0;i<1280;i++)w[480+i]=x[i]*32767;raw=w.slice(1280);
  const m=(await mel.run({input:new ort.Tensor("float32",w,[1,1760])})).output.data;
  mels.copyWithin(0,8*32);for(let i=0;i<256;i++)mels[68*32+i]=m[i]/10+2;
  const e=(await emb.run({input_1:new ort.Tensor("float32",mels.slice(),[1,76,32,1])})).conv2d_19.data;
  steps.push(Float32Array.from(e));if(steps.length>16)steps.shift();
  if(rest>0){rest--;return 0}
  return steps.length<16?0:1/(1+Math.exp(-net.nets.reduce((z,o)=>z+score(steps,o),0)/net.nets.length));
}
export async function feed(x){
  await ready;const all=new Float32Array(left.length+x.length);all.set(left);all.set(x,left.length);
  let i=0,best=0,hit=false;
  for(;i+1280<=all.length;i+=1280){
    const p=await hear(all.subarray(i,i+1280));best=Math.max(best,p);
    hits=p>net.limit?hits+1:0;if(hits>=net.need){hit=true;hits=0;rest=25}
  }
  left=all.slice(i);return {hit,best};
}
// Once a second: the loudest sound and the best likeness, so a missed call can be explained.
let top=0,loud=0,n=0;
function tell(x,best){top=Math.max(top,best);loud=Math.max(loud,Math.sqrt(x.reduce((p,v)=>p+v*v,0)/x.length));n+=x.length;if(n>=16000){postMessage({best:top,level:loud});top=loud=n=0}}
if(typeof WorkerGlobalScope!=="undefined"){
  ready.then(()=>postMessage({ready:true}),x=>postMessage({error:String(x?.message||x)}));
  onmessage=e=>{busy=busy.then(async()=>{if(e.data==="reset")return reset();const r=await feed(e.data);if(r.hit)postMessage(r);tell(e.data,r.best)}).catch(x=>postMessage({error:String(x?.message||x)}))};
}
