"""Validate Colab prediction exports against local synthetic cases without loading any weights."""
import argparse
import json
from pathlib import Path
from zipfile import ZipFile

from experiment import BASE, metrics, passes_standard_gate, report, validate


def pair_results(spots, seqs):
    if len(seqs) != 2 or any(len(s) != len(spots) for s in seqs):
        raise ValueError("Expected two complete test orderings")
    return {
        "normal": metrics(spots, seqs[0]),
        "reversed": metrics(spots, seqs[1]),
        "order_changes": sum(a != b for a, b in zip(*seqs, strict=True)),
    }


def validate_result(data, result):
    validate(data)
    summary = result["summary"]
    if (summary["revision"] != BASE or summary["smoke"] or summary["train_rows"] != 5000
            or summary["validation_rows"] != 500 or len(summary["losses"]) != 4):
        raise ValueError("Unexpected training configuration")
    if summary["passes_standard_gate"] != passes_standard_gate(summary["test"]):
        raise ValueError("Inconsistent test verdict")
    for split in ["test", "close"]:
        choices = result["choices"][split]
        if len(choices) != 2 or report(data, split, *choices) != summary[split]:
            raise ValueError(f"Incorrect scores for {split}")
    probes = result["probe"]
    keys = {f"{m}/{p}" for m in ["original", "tuned"] for p in ["numbers", "yesno"]}
    if set(probes) != keys:
        raise ValueError("Missing prompt comparison")
    sample = json.loads((data / "test.audit.json").read_text())[:256]
    comparison = {key: pair_results(sample, seqs) for key, seqs in probes.items()}
    comparison["tuned/full"] = pair_results(sample, [s[:256] for s in result["choices"]["test"]])
    return comparison


def collect(data, archive):
    with ZipFile(archive) as z:
        if any(i.file_size > 1_000_000 for i in z.infolist()):
            raise ValueError("Expected the small prediction archive")
        summary = json.loads(z.read("summary.json"))
        choices = {split: z.read(split + ".txt").decode().splitlines() for split in ["test", "close"]}
        probe = json.loads(z.read("probe.json"))
        config = json.loads(z.read("model/rl_agent_config.json"))["training"]
    if config["freeze_encoder"] or config["epochs"] != 4 or config["micro_batch"] * config["grad_accum"] != 16:
        raise ValueError("Expected the full training job with an effective batch of 16")
    result = dict(summary=summary, training=config, choices=choices, probe=probe)
    result["comparison"] = validate_result(data, result)
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("data", type=Path)
    p.add_argument("archive", type=Path)
    args = p.parse_args()
    print(json.dumps(collect(args.data, args.archive), indent=2, allow_nan=False))
