"""Single-GPU Laya experiment. The smoke run never touches either test split."""
import argparse
from dataclasses import asdict
import gc
import json
import math
import time
from pathlib import Path

import laya
import torch
from laya import train
from laya.calibrate import fit_temperature_map

from experiment import BASE, CHECKSUMS, items_for, passes_standard_gate, read, report, validate, verify


@torch.no_grad()
def evaluate(model, tok, rows, device, batch):
    items = items_for(tok, rows)
    records = train.calibration_records(model, tok, items, device, 256, 192, batch_size=batch)
    picks = []
    for item, (_, logits, _, _) in zip(items, records, strict=True):
        if len(logits) != 2 or not all(math.isfinite(x) for x in logits):
            raise ValueError("Invalid action scores")
        picks.append(list(item["q"]["crit"])[int(logits.argmax())][0])
    return "".join(picks), records


def run(data, base, out, smoke=True, cpu=False, micro=4):
    validate(data)
    verify(base, CHECKSUMS)
    if out.exists() and any(out.iterdir()):
        raise ValueError("Choose a fresh output folder to preserve earlier runs")
    if cpu and not smoke:
        raise ValueError("CPU support is for integration checks only")
    device = torch.device("cpu" if cpu else "cuda")
    if cpu:
        torch.set_num_threads(4)
    else:
        if not torch.cuda.is_available():
            raise RuntimeError("Choose a GPU runtime before starting")
        torch.cuda.reset_peak_memory_stats()
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.monotonic()
    torch.manual_seed(12122026)
    model, tok, cfg = train.load_checkpoint(str(base))
    # The built-in row-level calibration split can separate paired hands.
    # Pass explicit items to the trainer and calibrate on our separate deals.
    rows = read(data, "train")
    validation = read(data, "validation")
    if smoke:
        rows, validation = rows[:4 if cpu else 32], validation[:4 if cpu else 16]
    options = train.TrainConfig(
        seed=12122026, epochs=1 if smoke else 4, micro_batch=micro,
        grad_accum=1 if cpu else 16 // micro, max_len=256, head_max_len=192,
        shuffle_options=("choice",), loss="soft-ce", calib_frac=0,
        freeze_encoder=cpu, amp=not cpu, gradient_checkpointing=not cpu,
    )
    items = items_for(tok, rows)
    print(train.update_budget_message(len(items), options), flush=True)
    # A smoke run must demonstrate an actual parameter update.
    first = model.scorer[-1].weight.detach().cpu().clone()

    def checkpoint(epoch, loss):
        if not math.isfinite(loss):
            raise ValueError(f"Invalid training loss at epoch {epoch}")
        if not smoke:
            train.save_checkpoint(model, tok, dict(cfg, epoch=epoch), str(out / "latest"))

    losses = train.train_model(model, tok, items, options, device, 256, 192,
                               on_epoch_end=checkpoint)
    if torch.equal(first, model.scorer[-1].weight.detach().cpu()):
        raise RuntimeError("No change to the scorer")
    # Reload the exact weights that would be exported, including fp16 rounding.
    cfg.update(fine_tuned=True, max_len=256, head_max_len=192, training=asdict(options))
    cfg.pop("temperature_by_options", None)
    cfg["temperature"] = [1.0] * 3
    final = out / "model"
    train.save_checkpoint(model, tok, cfg, str(final))
    del model
    gc.collect()
    if not cpu:
        torch.cuda.empty_cache()
    model, tok, cfg = train.load_checkpoint(str(final))
    model.to(device).eval()
    picks, records = evaluate(model, tok, validation, device, micro)
    summary = dict(revision=BASE, smoke=smoke, torch=torch.__version__, laya=laya.__version__,
                   hardware="cpu" if cpu else torch.cuda.get_device_name(),
                   train_rows=len(rows), validation_rows=len(validation), losses=losses,
                   validation_correct=sum(c == r["expected"]["action"][0]
                                          for c, r in zip(picks, validation, strict=True)))
    if not smoke:
        fitted = fit_temperature_map(records)
        summary["calibration"] = fitted
        for name in ["temperature", "temperature_by_options"]:
            cfg[name] = fitted[name]
        (final / "rl_agent_config.json").write_text(json.dumps(cfg, indent=2))
        (final / "questions.json").write_text(json.dumps(rows[0]["questions"], indent=2))
        for split in ["test", "close"]:
            normal, _ = evaluate(model, tok, read(data, split), device, micro)
            rev, _ = evaluate(model, tok, read(data, split, True), device, micro)
            summary[split] = report(data, split, normal, rev)
            (out / f"{split}.txt").write_text(normal + "\n" + rev + "\n")
        summary["passes_standard_gate"] = passes_standard_gate(summary["test"])
    if not cpu:
        summary["peak_allocated_gib"] = round(torch.cuda.max_memory_allocated()/2**30, 3)
    summary["seconds"] = round(time.monotonic()-t0, 1)
    (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for field in ["data", "base", "out"]:
        p.add_argument(field, type=Path)
    p.add_argument("--full", action="store_true", help="Run 4 epochs and evaluate both held-out splits")
    p.add_argument("--cpu", action="store_true", help="Check a frozen encoder on CPU")
    p.add_argument("--micro", type=int, choices=[1, 2, 4, 8], default=4)
    a = p.parse_args()
    run(a.data, a.base, a.out, not a.full, a.cpu, a.micro)
