"""Fine-tune Laya's scorer only. Cache marker representations once, in RAM."""
import argparse
import copy
import json
import time
from pathlib import Path

import torch
from laya import train
from safetensors.torch import save_file

from experiment import BASE, CHECKSUMS, items_for, read, report, validate, verify


@torch.no_grad()
def extract(model, tok, rows, device, batch_size):
    # The scorer receives two 1024-dimensional marker embeddings per row.
    items = items_for(tok, rows)
    features = []
    hook = model.scorer.register_forward_pre_hook(lambda _, args: features.append(args[0].detach()))
    started = time.monotonic()
    try:
        for start in range(0, len(rows), batch_size):
            batch_items = [train.encode_item(tok, item, 256, 192) for item in items[start:start+batch_size]]
            batch = train.collate_items([batch_items], tok.pad_token_id)
            args = [batch[k].to(device) for k in ("input_ids", "attention_mask", "marker_pos", "marker_mask", "qtype")]
            logits, _ = model(*args)
            # Store in canonical Call, Fold order, irrespective of the input order.
            reverse = [next(iter(item["q"]["crit"])) == "Fold" for item in items[start:start+batch_size]]
            x = features[-1].float().cpu()
            if not torch.isfinite(x).all() or not torch.isfinite(logits).all():
                raise ValueError("Non-finite activations")
            x[reverse] = x[reverse].flip(1)
            features[-1] = x
            if start == 0 or (start // batch_size + 1) % 25 == 0:
                print("encoded", start + len(x), "of", len(rows), round(time.monotonic()-started, 2), flush=True)
    finally:
        hook.remove()
    return torch.cat(features), torch.tensor([int(r["expected"]["action"] == "Fold") for r in rows])


@torch.no_grad()
def decisions(scorer, x):
    logits = scorer(x).squeeze(-1)
    if not torch.isfinite(logits).all():
        raise ValueError("Non-finite scores")
    return "".join("CF"[i] for i in logits.argmax(1))


def main(args):
    validate(args.data)
    verify(args.base, CHECKSUMS)
    args.out.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(12122026)
    torch.set_num_threads(4)
    started = time.monotonic()
    model, tok, _ = train.load_checkpoint(str(args.base))
    model.eval().requires_grad_(False)
    base = copy.deepcopy(model.scorer)
    model.to(args.device)
    if args.device != "cpu":
        model.half()
    print("Loaded", sum(p.numel() for p in model.parameters()), "parameters", flush=True)

    def encode(split, reverse=False):
        rows = read(args.data, split, reverse)
        if args.smoke:
            rows = rows[:16]
        print(split, "reversed" if reverse else "original", flush=True)
        return extract(model, tok, rows, args.device, args.batch)

    x, y = encode("train")
    v, vy = encode("validation")
    if args.smoke:
        print("smoke", x.shape, y.shape, decisions(base, x))
        return
    scorer = copy.deepcopy(base).requires_grad_(True).train()
    optimizer = torch.optim.AdamW(scorer.parameters(), lr=0.0003)
    best, best_loss, losses = None, float("inf"), []
    for epoch in range(12):
        for batch in torch.randperm(len(y)).split(64):
            optimizer.zero_grad(set_to_none=True)
            loss = torch.nn.functional.cross_entropy(scorer(x[batch]).squeeze(-1), y[batch])
            loss.backward()
            optimizer.step()
        with torch.no_grad():
            vl = torch.nn.functional.cross_entropy(scorer(v).squeeze(-1), vy).item()
        losses.append(round(vl, 6))
        if vl < best_loss:
            best, best_loss, best_epoch = copy.deepcopy(scorer).eval(), vl, epoch + 1
        print("epoch", epoch + 1, "validation loss", vl, flush=True)
    save_file(best.state_dict(), str(args.out / "scorer.safetensors"))
    results = dict(base=BASE, device=args.device, batch=args.batch, best_epoch=best_epoch,
                   trainable=sum(p.numel() for p in scorer.parameters()), validation_loss=losses)
    for split in ["test", "close"]:
        normal, _ = encode(split)
        flipped, _ = encode(split, True)
        results[split] = {}
        for name, head in [("base", base), ("trained", best)]:
            picks = decisions(head, normal)
            rev = decisions(head, flipped)
            results[split][name] = report(args.data, split, picks, rev)
            print(split, name, results[split][name], flush=True)
            (args.out / f"{split}-{name}.txt").write_text(picks + "\n" + rev + "\n")
    results["seconds"] = round(time.monotonic()-started, 1)
    (args.out / "pilot.json").write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["data", "base", "out"]:
        parser.add_argument(name, type=Path)
    parser.add_argument("--device", choices=["mps", "cuda", "cpu"], default="mps")
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--smoke", action="store_true")
    main(parser.parse_args())
