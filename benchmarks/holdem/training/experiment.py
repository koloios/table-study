"""Shared evaluation for a last-layer pilot and the full Colab run."""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = "ed6524f5ce8961e6b8dbd25004fa9b8ac8e80ec5"
CHECKSUMS = {
    "encoder/config.json": "bf3ab80598fdccf414855a2ce80f22859e4492d06ca8a62ddd1cfb63972f8979",
    "rl_agent_config.json": "ae287b56bbcf5f8c4f4541ae9dfd00c914c4c48b940b8398c3058af37ba92bbd",
    "tokenizer/tokenizer_config.json": "50044de60daaa73df97d262e15a40d4faf0160e7d742df64b377877a1320dd12",
    "tokenizer/tokenizer.json": "6c8aaa9a542084f2457eab775d4eeb51f92a70c0fd9de28d5edb0ddec3c08d30",
    "model.safetensors": "891102d372688fc2a094dac56a384bc537b87c63f21f9f3dac0be2b7cbc8d86c",
}


def verify(folder, hashes):
    for name, expected in hashes.items():
        with (Path(folder) / name).open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"Checksum mismatch for {name}")


def validate(data):
    verify(data, json.loads((HERE / "manifest.json").read_text())["sha256"])


def read(data, split, reverse=False):
    rows = [json.loads(line) for line in (data / f"{split}.jsonl").read_text().splitlines()]
    if reverse:
        for row in rows:
            q = row["questions"]["action"]
            q["criteria"] = dict(reversed(list(q["criteria"].items())))
    return rows


def metrics(spots, choices):
    if len(spots) != len(choices) or len(spots) % 2 or set(choices) - set("CF"):
        raise ValueError("Expected a C or F prediction per decision")
    correct = [(s["ev"] > 0) == (c == "C") for s, c in zip(spots, choices)]
    result = dict(rows=len(spots), calls=choices.count("C"), correct=sum(correct),
                  pairs_correct=sum(a and b for a, b in zip(correct[::2], correct[1::2])),
                  mean_lost_bb=round(sum(abs(s["ev"]) for s, ok in zip(spots, correct)
                                         if not ok) / (2 * len(spots)), 5))
    for key in ("street", "change"):
        result[key] = {}
        for val in sorted({s[key] for s in spots}):
            group = [ok for s, ok in zip(spots, correct) if s[key] == val]
            result[key][val] = [sum(group), len(group)]
    return result


def report(data, split, choices, flipped=None):
    spots = json.loads((data / f"{split}.audit.json").read_text())
    result = metrics(spots, choices)
    if flipped is not None:
        result["reversed"] = metrics(spots, flipped)
        result["order_changes"] = sum(a != b for a, b in zip(choices, flipped))
    return result


def items_for(tok, rows):
    from laya import train
    items, skipped = train.items_from_rows(tok, rows, 256, 192)
    if skipped or len(items) != len(rows):
        raise ValueError(f"Skipped questions {skipped}")
    for row, item in zip(rows, items, strict=True):
        encoded = train.encode_item(tok, item, 256, 192)
        if not tok.decode(encoded["ids"]).endswith(row["state"] + tok.sep_token):
            raise ValueError("The tokenizer changed or truncated a poker state")
        label = list(item["q"]["crit"])[encoded["target"].index(1.0)]
        if label != row["expected"]["action"]:
            raise ValueError("Mismatch between action and option order")
    return items


def passes_standard_gate(test):
    """Apply the 98% / 95% thresholds in both menu orders."""
    return all(m["rows"] == 1000 and m["correct"] >= 980 and m["pairs_correct"] >= 475
               for m in (test, test["reversed"])) and test["order_changes"] <= 10
