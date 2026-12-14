"""Check prompt sensitivity using a fixed prefix of the standard test split."""
import gc, json, sys
from pathlib import Path

import torch
from laya import train
from experiment import read, validate, verify, CHECKSUMS
from full import evaluate


def compact(row, style):
    state = row["state"].split("Your showdown equity including ties: ")[1]
    equity, price = state[:-1].split(". Break-even equity: ")
    if style == "numbers":
        row["state"] = "Your showdown equity including ties: " + state
    else:
        row["state"] = f"Poker. Estimated equity {equity}. Required equity {price}."
        q = row["questions"]["action"]
        q["instructions"] = "Is the estimated equity higher than the required equity?"
        labels = {"Call": "Yes: call", "Fold": "No: fold"}
        q["criteria"] = {labels[c]: "" for c in q["criteria"]}
        row["expected"]["action"] = labels[row["expected"]["action"]]
    return row


def probe(data, base, result, n=256, device="cuda"):
    validate(data)
    verify(base, CHECKSUMS)
    traces = {}
    for name, path in [("original", base), ("tuned", result / "model")]:
        model, tok, _ = train.load_checkpoint(str(path))
        model.to(device).eval()
        for style in ["numbers", "yesno"]:
            key = name + "/" + style
            picks = []
            for rev in [False, True]:
                rows = [compact(r, style) for r in read(data, "test", rev)[:n]]
                seq, _ = evaluate(model, tok, rows, torch.device(device), 8)
                picks.append(seq.translate(str.maketrans("YN", "CF")))
            traces[key] = picks
            print(key, flush=True)
        del model
        gc.collect()
        if device == "cuda":
            torch.cuda.empty_cache()
    return traces


if __name__ == "__main__":
    result = Path(sys.argv[1])
    traces = probe(Path("data"), Path("base"), result)
    (result / "probe.json").write_text(json.dumps(traces))
    print(json.dumps(traces))
