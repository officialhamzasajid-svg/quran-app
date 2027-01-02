// Turns recitation into Arabic letters on the phone itself. Nothing is sent anywhere.
import * as ort from "./ort.mjs";
import {features,letters} from "./features.js";
const ready=(async()=>{
  const box=await caches.open("quran-voice-1"),get=async f=>{const at=new URL(f,import.meta.url).href,r=await box.match(at)||await fetch(at);if(!r.ok)throw new Error("missing "+f);return r.arrayBuffer()};
  ort.env.wasm.numThreads=1;ort.env.wasm.wasmBinary=await get("ort.wasm");
  return ort.InferenceSession.create(new Uint8Array(await get("model.onnx")),{executionProviders:["wasm"]});
})();
ready.catch(()=>{});
// One at a time, in the order asked; the answer carries the number of the question.
let turn=Promise.resolve();
onmessage=e=>{turn=turn.then(async()=>{
  const {id,wave}=e.data;
  try{
    const s=await ready,f=features(wave);
    const o=await s.run({x:new ort.Tensor("float32",f.data,[1,f.frames,f.bands]),x_lens:new ort.Tensor("int64",BigInt64Array.of(BigInt(f.frames)),[1])});
    postMessage({id,text:letters(o.log_probs.data,o.log_probs.dims[1],o.log_probs.dims[2])});
  }catch(x){postMessage({id,error:String(x?.message||x)})}
})};
