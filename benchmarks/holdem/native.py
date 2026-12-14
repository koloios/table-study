"""Independent CPU/tokenizer replay of short held-out browser parity checks."""
import json
from pathlib import Path
import subprocess
import sys
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

root = Path(sys.argv[1]).resolve()
here = Path(__file__).resolve().parent
samples = json.loads(subprocess.check_output([
    'node', '-e',
    """const {request}=require('./spots.cjs');
       const rows=require(process.argv[1]);
       console.log(JSON.stringify(rows.map((r,i)=>({i,...request(r)}))
         .filter(r=>r.i%64===0 || r.i%64===1)));""",
    str(root / "cases.json")], cwd=here))


def profile(model):
    laya = model == "laya"
    tokenizer = Tokenizer.from_file(str(root / ("l/tokenizer/tokenizer.json" if laya else "d/tokenizer.json")))
    config = ort.SessionOptions()
    config.intra_op_num_threads = 3
    session = ort.InferenceSession(str(root / ("l/laya_fp16.onnx" if laya else "d/onnx/model_quantized.onnx")),
                                   config, providers=["CPUExecutionProvider"])
    web = json.loads((root / (model + ".json")).read_text())["data"]
    token = tokenizer.token_to_id

    def encode(text):
        return tokenizer.encode(text, add_special_tokens=False).ids

    matches = 0
    for q in samples:
        if laya:
            ids = [token("[CLS]"), *encode("choice question: " + q["instructions"]), token("[SEP]")]
        else:
            ids = [1, 17, *encode(q["state"]), 18, *encode(q["instructions"])]
        marks = []
        for choice in q["choices"]:
            if not laya:
                ids.append(19)
            marks.append(len(ids))
            ids += [token("[MASK]") if laya else 16, *encode(" " + choice)]
            if not laya:
                ids.append(20)
        ids += [token("[SEP]"), *encode(q["state"]), token("[SEP]")] if laya else [21]
        x = dict(input_ids=np.array([ids], np.int64), attention_mask=np.ones((1, len(ids)), np.int64),
                 marker_pos=np.array([marks], np.int64), marker_mask=np.ones((1, len(marks)), bool if laya else np.int64),
                 qtype=np.array([0], np.int64))
        if not laya:
            x["prefix_len"] = np.array([0], np.int64)
        logits = session.run(["logits"], x)[0]
        original = web[q["i"]]
        assert len(ids) == original["tokens"], (len(ids), original)
        matches += int(q["choices"][int(logits.argmax())] == original["choice"])
    print(model, matches, "of", len(samples), "agree with Chrome", flush=True)


for name in ["d1", "laya"]:
    profile(name)
