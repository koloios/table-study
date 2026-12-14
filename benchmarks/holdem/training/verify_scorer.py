"""Independently reattach the saved scorer and spot-check its FP32 CPU decisions."""
from pathlib import Path
import argparse
import hashlib
import json

import torch
from laya import train
from safetensors.torch import load_file

from experiment import CHECKSUMS, read, validate, verify
from full import evaluate


def replay(data, base, scorer, evidence):
    validate(data)
    verify(base, CHECKSUMS)
    weights = load_file(str(scorer))
    digest = hashlib.sha256(scorer.read_bytes()).hexdigest()
    if digest != evidence["scorer_sha256"]:
        raise ValueError("This scorer does not match the saved run")
    torch.set_num_threads(4)
    model, tok, _ = train.load_checkpoint(str(base))
    model.scorer.load_state_dict(weights, strict=True)
    results = {}
    for split in ("test", "close"):
        for flipped in (False, True):
            rows = read(data, split, flipped)
            indices = [len(rows)*i//16 for i in range(16)]
            picks, _ = evaluate(model, tok, [rows[i] for i in indices], torch.device("cpu"), 4)
            field = "flipped" if flipped else "predictions"
            original = evidence[split]["trained"][field]
            results[split + "/" + field] = sum(original[i] == c for i,c in zip(indices, picks, strict=True))
    print("CPU FP32 agreements with the saved pilot out of 16 in each group", results)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for name in ["data", "base", "scorer", "evidence"]:
        p.add_argument(name, type=Path)
    a = p.parse_args()
    replay(a.data, a.base, a.scorer, json.loads(a.evidence.read_text()))
