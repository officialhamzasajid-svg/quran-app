// 80-band log-mel features from 16 kHz mono sound, by the Kaldi recipe the model was trained on:
// 25 ms povey window every 10 ms, edges reflected, pre-emphasis 0.97, 20 to 7600 Hz.
const LEN=400,SHIFT=160,FFT=512,BANDS=80;
const mel=f=>1127*Math.log(1+f/700);
const WINDOW=Float64Array.from({length:LEN},(_,i)=>(.5-.5*Math.cos(2*Math.PI*i/(LEN-1)))**.85);
const BANKS=(()=>{
  const lo=mel(20),d=(mel(7600)-lo)/(BANDS+1);
  return Array.from({length:BANDS},(_,b)=>{
    const l=lo+b*d,c=l+d,r=c+d,w=[];let from=-1;
    for(let i=0;i<FFT/2;i++){const m=mel(16000/FFT*i);if(m>l&&m<r){if(from<0)from=i;w.push(m<=c?(m-l)/d:(r-m)/d)}}
    return [from,w];
  });
})();
const REV=Uint16Array.from({length:FFT},(_,i)=>{let r=0;for(let b=0;b<9;b++)r|=(i>>b&1)<<(8-b);return r});
const COS=Float64Array.from({length:FFT/2},(_,i)=>Math.cos(2*Math.PI*i/FFT)),SIN=Float64Array.from({length:FFT/2},(_,i)=>-Math.sin(2*Math.PI*i/FFT));
function fft(re,im){
  for(let n=2;n<=FFT;n*=2)for(let i=0;i<FFT;i+=n)for(let j=0,k=0;j<n/2;j++,k+=FFT/n){
    const a=i+j,b=a+n/2,x=re[b]*COS[k]-im[b]*SIN[k],y=re[b]*SIN[k]+im[b]*COS[k];
    re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y;
  }
}
export function features(wave){
  const n=wave.length,T=Math.floor((n+SHIFT/2)/SHIFT),out=new Float32Array(T*BANDS),f=new Float64Array(LEN),re=new Float64Array(FFT),im=new Float64Array(FFT);
  for(let t=0;t<T;t++){
    let mean=0;
    for(let i=0;i<LEN;i++){let p=t*SHIFT+SHIFT/2-LEN/2+i;if(p<0)p=-p-1;if(p>=n)p=2*n-1-p;f[i]=wave[Math.max(0,Math.min(n-1,p))];mean+=f[i]}
    mean/=LEN;re.fill(0);im.fill(0);
    for(let i=0;i<FFT;i++){const j=REV[i];if(j<LEN){const x=f[j]-mean;re[i]=(j?x-.97*(f[j-1]-mean):x*(1-.97))*WINDOW[j]}}
    fft(re,im);
    for(let b=0;b<BANDS;b++){const [from,w]=BANKS[b];let e=0;for(let i=0;i<w.length;i++){const k=from+i;e+=w[i]*(re[k]*re[k]+im[k]*im[k])}out[t*BANDS+b]=Math.log(Math.max(e,1.1920929e-7))}
  }
  return {data:out,frames:T,bands:BANDS};
}
// The likeliest letter at each step, repeats and blanks dropped.
const SIGNS=["",..."ءابتثجحخدذرزسشصضطظعغفقكلمنهوي"," "];
export function letters(p,steps,size){
  let s="",last=0;
  for(let t=0;t<steps;t++){let b=0;for(let i=1;i<size;i++)if(p[t*size+i]>p[t*size+b])b=i;if(b!==last)s+=SIGNS[b];last=b}
  return s.replace(/\s+/g," ").trim();
}
