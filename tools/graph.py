"""Makes graph.onnx from model.onnx: the same network, already optimised, whose large weights are not copied but
point into model.onnx as it lies inside the installed app file (base.apk). Opening the model then takes a third
of the time. Offsets carry 700000000000 on top; the app puts the real place in, digit for digit (Model.java)."""
import sys, onnx, onnxruntime as ort
from onnx import TensorProto
src, out = sys.argv[1:3]
o = ort.SessionOptions(); o.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED; o.optimized_model_filepath = out
ort.InferenceSession(src, o, providers=["CPUExecutionProvider"])
m = onnx.load(out); whole = open(src, "rb").read(); n = big = at = 0
for t in m.graph.initializer:
    raw = t.raw_data
    if t.data_type not in (TensorProto.UINT8, TensorProto.INT8) or len(raw) < 65536: continue   # numbers of 4 bytes need an even place
    p = whole.find(raw, at)
    if p < 0: p = whole.find(raw)
    if p < 0: continue
    at = p + len(raw); t.ClearField("raw_data"); t.data_location = TensorProto.EXTERNAL
    for k, v in (("location", "base.apk"), ("offset", str(700000000000 + p)), ("length", str(len(raw)))):
        e = t.external_data.add(); e.key, e.value = k, v
    n += 1; big += len(raw)
open(out, "wb").write(m.SerializeToString())
import os; print(n, "weights,", big, "bytes in place; graph", os.path.getsize(out)); assert big > 300e6
