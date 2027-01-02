# The voice (Supertonic 3, voice F1) made small for the app: every large weight is kept in 8 bits, one scale for
# each channel, and becomes an ordinary number again when the model is opened. The sums themselves are not rounded.
import sys,json,numpy as np,onnx
from onnx import numpy_helper as H,helper as h,TensorProto as T
src,out=sys.argv[1:3]
for name in("duration_predictor","text_encoder","vector_estimator","vocoder"):
    m=onnx.load(f"{src}/{name}.onnx");g=m.graph;head=[];keep=[]
    for i in g.initializer:
        a=H.to_array(i)
        if i.data_type!=T.FLOAT or a.size<4096 or a.ndim<2:keep.append(i);continue
        ax=int(np.argmin([s if s>1 else 1<<30 for s in a.shape])) if name=="vector_estimator" and a.ndim==2 else 0
        if a.shape[ax]==1:ax=int(np.argmax(a.shape))
        r=tuple(k for k in range(a.ndim) if k!=ax);s=np.maximum(abs(a).max(axis=r,keepdims=True)/127,1e-12).astype("f4")
        keep+=[H.from_array(np.round(a/s).astype("i1"),i.name+"_q"),H.from_array(s,i.name+"_s")]
        head+=[h.make_node("Cast",[i.name+"_q"],[i.name+"_f"],to=T.FLOAT),h.make_node("Mul",[i.name+"_f",i.name+"_s"],[i.name])]
    nodes=head+list(g.node);del g.node[:];g.node.extend(nodes);del g.initializer[:];g.initializer.extend(keep);del g.value_info[:]
    onnx.save(m,f"{out}/{name}.onnx")
ix=np.array(json.load(open(f"{src}/unicode_indexer.json")),"<i4");assert ix.min()>=-1 and len(ix)==65536;ix.astype("<i2").tofile(f"{out}/letters.bin")
s=json.load(open(sys.argv[3]));b=b"".join(np.array(s[k]["data"],"<f4").ravel().tobytes() for k in("style_ttl","style_dp"));assert len(b)==4*(50*256+8*16);open(f"{out}/f1.bin","wb").write(b)
