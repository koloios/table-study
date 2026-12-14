"""Collect and audit the local pilot evidence without distributing any model."""
import hashlib
import json
from pathlib import Path
import sys

from experiment import BASE, passes_standard_gate, report, validate


def collect(data, out):
    validate(data)
    summary = json.loads((out / "pilot.json").read_text())
    result = {key: val for key, val in summary.items() if key not in ("test", "close")}
    result["scorer_sha256"] = hashlib.sha256((out / "scorer.safetensors").read_bytes()).hexdigest()
    for split in ["test", "close"]:
        result[split] = {}
        for name in ["base", "trained"]:
            normal, flipped = (out / f"{split}-{name}.txt").read_text().splitlines()
            result[split][name] = {"predictions": normal, "flipped": flipped, "metrics": summary[split][name]}
    result["passes_standard_gate"] = passes_standard_gate(summary["test"]["trained"])
    audit(data, result)
    return result


def audit(data, result):
    if result["base"] != BASE:
        raise ValueError("Wrong base checkpoint")
    for split in ["test", "close"]:
        for name in ["base", "trained"]:
            trace = result[split][name]
            if trace["metrics"] != report(data, split, trace["predictions"], trace["flipped"]):
                raise ValueError(f"Incorrect metrics for {split} {name}")
    if result["passes_standard_gate"] != passes_standard_gate(result["test"]["trained"]["metrics"]):
        raise ValueError("Gate mismatch")


if __name__ == "__main__":
    print(json.dumps(collect(Path(sys.argv[1]), Path(sys.argv[2])), indent=2))
