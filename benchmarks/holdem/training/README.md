# Table Study · Laya training experiment

This is an offline research folder for the heads-up practice table. The live game still uses Mira. No learner records, accounts, network services or model downloads are involved in playing the course.

## Result on 13 December 2026

**Keep Mira and the exact calculation.** Both the local scorer and the full Colab fine-tune failed the accuracy and menu-order checks. The full run tested one seed, training recipe and English checkpoint. These results do not rule out other recipes.

| Method | Standard correct | Both scenarios correct | Close calls correct | Standard decisions changed by reversing options |
| --- | ---: | ---: | ---: | ---: |
| Original Laya | 500/1,000 | 0/500 | 250/500 | 0/1,000 |
| Fine-tuned scorer | 514/1,000 | 25/500 | 254/500 | 707/1,000 |
| Full Laya fine-tune | 495/1,000 | 11/500 | 251/500 | 483/1,000 |
| Logistic regression on two numbers | 1,000/1,000 | 500/500 | 498/500 | No menu input |
| Compare the displayed percentages | 1,000/1,000 | 500/500 | 500/500 | No menu input |

Across the two presentations of the standard test, the tuned scorer chose the second option 1,707 times out of 2,000. It got just 158 decisions right in both presentations. A model that becomes willing to fold can still be responding to where Fold appears on the screen.

The M1 Pro run took 446 seconds including encoding and evaluation. It trained 1,052,673 of 421,293,827 parameters, using a batch of 24 for encoding. Epoch nine had the lowest validation loss. Reattaching the saved scorer to the base model in FP32 on CPU reproduced all 64 sampled decisions across both splits and menu orders. See the [per-decision evidence](pilot-results.json).

**Colab run.** The Tesla T4 ran Laya 0.6.0 and PyTorch 2.14.1+cu130. The 32-row preflight took 31.3 seconds and peaked at 7.567 GiB of allocated GPU memory. Full training, checkpoint reload and evaluation took 1,450.3 seconds and peaked at 7.762 GiB, excluding setup and downloads. The encoder was unfrozen. The epoch losses were 0.7019, 0.6934, 0.6933 and 0.6934. Always predicting even odds gives a cross-entropy of about 0.6931. PyTorch warned that the learning-rate scheduler advanced before the first optimizer step. A skipped mixed-precision update is possible. The 1,252 updates are a planned budget, not a verified count. The trainer checked that the scorer weights changed. Reversing the order yielded 490 correct standard decisions and 245 correct close calls.

**Prompt check.** On the first 256 standard test decisions, we kept the equity and price percentages at the same precision. The first variant drops all of the hand context. The second changes the question and options to an explicit yes-or-no comparison. Numbers below count correct answers in each presentation. The last column counts decisions that changed when we reversed the menu.

| Checkpoint | Question | Original order | Reversed order | Changed |
| --- | --- | ---: | ---: | ---: |
| Original | Call or fold, numbers only | 135 | 132 | 9 |
| Original | Is equity higher than the required percentage? | 256 | 256 | 0 |
| Full fine-tune | Call or fold, numbers only | 133 | 129 | 232 |
| Full fine-tune | Is equity higher than the required percentage? | 128 | 128 | 256 |

This exploratory check shows a regression even on a simple comparison. A menu-order problem remains despite shuffling during training. It does not identify a single cause. The [saved Colab outputs](colab-results.json) contain aggregate results from the full prompts and all 2,048 compact decisions. The download timed out and the runtime disconnected. We checked the aggregate totals and recomputed the compact metrics against the local answers. Full-prompt traces and model weights were not retained locally. The regenerated notebook also prints the main traces before export. To validate a fresh ZIP run `python3 -B colab_report.py "$D/data" /path/to/holdem-results.zip`.

**Related experiment.** The [river fold study](../opponent/README.md) evaluates a different task using the public betting line to estimate an opponent's response. Keep hand evaluation, legal moves and expected-value arithmetic in the engine.

## What a passing result would mean

The model receives a full betting prompt with the player's two cards, public board, cost, current pot, two hypothetical opposing holdings and their weights. **Both showdown equity and the break-even percentage are supplied.** This isolates whether Laya can use those quantities amid other details. It cannot establish that a network infers a range, calculates equity from cards, chooses a bet size, or wins against a person.

A price pair changes the call amount with the final pot fixed. A range pair changes the opponent weights with the call amount fixed. Each requires one call and one fold. All hands have a single opponent already all-in, a two-chip big blind and zero rake. For each possible opponent holding, enumerate all legal runouts, split ties evenly and combine the shares using the stated weights. If the final pot is 100 and the call costs 30, 38% equity gives an expected gain of 8 chips from calling. With 22% equity the same call loses 8 chips on average. Folding has zero incremental value in both cases.

| Split | Decisions | Use |
| --- | ---: | --- |
| Training | 5,000 | Fit parameters |
| Validation | 500 | Select the local scorer epoch or calibrate the full model |
| Standard test | 1,000 | Require a margin of at least 2.5 percentage points |
| Close calls | 500 | Separate stress test from 0.3 to under 2.5 percentage points |

The generator reserves the original [browser benchmark](../README.md) hands. It groups the player's hand and board under all 24 suit renamings, ignoring card order and opponent hypotheses. A group appears in one pair only. Neither training nor calibration can use its test counterpart. The trainer receives JSONL decisions. The separate audit files retain the full-precision reference values. No preflop, raises, multiway pots or incomplete action sequences are tested. Pair and class frequencies are deliberately balanced, so they cannot estimate how often a learner should fold.

The standard bar is 980/1,000 decisions and 475/500 complete pairs with **each** option order. At most ten decisions may change after reversing the menu. The close set is reported independently. Lost big blinds measure the average expected cost of mistakes on these selected cases. They cannot be interpreted as a cash-game win rate.

## Reproduce

Start in this directory with Node 24 and Python 3.12. The data, controls and evidence checks use only standard libraries. Direct generated artifacts outside the site.

```sh
D="$(mktemp -d)"
node generate.cjs "$D/data"
node --test ../test.cjs test.cjs
python3 -B test_lab.py
python3 -B control.py "$D/data"
python3 -B notebook.py "$D/data" "$D/Table-Study-Laya.ipynb"
```

The notebook embeds the scripts in plain text and compresses only the JSON dataset. It can run without access to a GitHub checkout. The training dependencies and public base checkpoint need internet access. Use a fresh Colab GPU runtime. The default is a 32-example smoke test with a real parameter update, a save and a reload. Set `RUN_FULL` to true in the full-training cell to run all four epochs and evaluate. The final cell downloads a report. Downloading a model is optional. No Drive integration or paid runtime is required by the code. Runtime storage is temporary, and epoch checkpoints contain weights without optimizer state.

The CUDA path uses the [Laya trainer](https://github.com/NandhaKishorM/laya/blob/main/laya/train.py), cross-entropy, shuffled legal options, FP16 mixed precision, gradient checkpointing and 16 examples per effective update. Start with a micro-batch of four. Use two or one if memory is tight. The run has 1,252 planned updates. GPU time and memory are measured at runtime. The checkpoint is the [English base](https://huggingface.co/convaiinnovations/laya/tree/ed6524f5ce8961e6b8dbd25004fa9b8ac8e80ec5), pinned by revision and SHA-256. The notebook uses the runtime's CUDA PyTorch build.

For the local pilot, install the dependencies in an isolated environment. The reference run used Apple Silicon, PyTorch 2.8.0, Python 3.12 and NumPy 2.3.5. The Mac GPU computes frozen FP16 representations for each option. The CPU trains the original final scorer in FP32 for 12 epochs with AdamW at 0.0003, selecting the lowest validation cross-entropy. The saved scorer is a partial state dictionary and requires the pinned base. The temperature from the base checkpoint has no effect on ranking and should never be used as confidence for this modified scorer.

```sh
python3 -m venv "$D/env"
PY="$D/env/bin/python"
"$PY" -m pip install torch==2.8.0 numpy==2.3.5 -r requirements.txt
"$PY" -B fetch.py "$D/base"
"$PY" -B full.py "$D/data" "$D/base" "$D/check" --cpu --micro 2
"$PY" -B pilot.py "$D/data" "$D/base" "$D/pilot" --device mps --batch 24
"$PY" -B evidence.py "$D/data" "$D/pilot" > "$D/replay.json"
"$PY" -B verify_scorer.py "$D/data" "$D/base" "$D/pilot/scorer.safetensors" "$D/replay.json"
```

The CPU check takes two optimizer steps on a frozen encoder to exercise the trainer and checkpoint lifecycle. The local pilot also supports `--device cpu` and `--device cuda`. Hardware, library versions and floating-point precision can affect results. The fixed dataset has its own byte-level manifest. A new study that changes the generator must regenerate that manifest and reserve a fresh final test set.
