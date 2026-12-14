# Hold’em decision model experiment

The [training follow-up](training/README.md) uses separate hands, a fitted numeric baseline and the original PyTorch scorer. Its Colab notebook can be rebuilt without model weights.

The [opponent study](opponent/README.md) compares public betting history, simulated responses and observed frequencies on the river. Its interactive preview runs locally.

The practice table uses a generated file of simulated counts from the opponent study. The neural model experiments remain separate from the course. The benchmark deals synthetic play-chip hands, reads no learner data and makes no hosted model calls. The two browser models are [Laya English FP16](https://huggingface.co/wexare/laya-onnx) and [D1 Omni 600M Q8, text graph](https://huggingface.co/onnx-community/d1-omni-600M-ONNX). The pinned third-party exports and their licenses stay in the local cache. No training is needed.

## Decision on 12 December 2026

Keep Mira as the default. Do not use either tested model to choose moves or grade learners. Laya can reliably compare two supplied percentages in the short format, a task already solved by a one-line calculation. Its choices deteriorated when given betting context. D1 was sensitive to option order. These conclusions apply to the pinned graphs, prompts and highest-scoring action rule.

| Policy | Full cases correct / 512 | Pairs both correct / 256 | Short cases correct / 512 | Full prompt order changes / 64 |
|---|---:|---:|---:|---:|
| Mira, random opponent | 291 | 35 | — | — |
| Range-aware sampling, 96 trials | 496 | 240 | — | — |
| Laya English FP16 | 256 | 0 | 512 | 0 |
| D1 Omni 600M Q8 | 252 | 7 | 251 | 53 |

The suite contains exactly 256 calls and 256 folds. Laya called 512 times on the full prompt. D1 picked the first option 468 times. On the short prompt the same models called 256 and 507 times respectively. Neither changed an answer on the short order checks. The sampled control got its range from the test fixture. A learner-facing tool would need to state and vary that assumption explicitly.

**Live decisions.** Each model played 128 hands against Mira on 64 matched deals. Laya never folded in 145 opportunities. D1 never raised preflop. The observed rates were −174 big blinds per 100 hands for Laya (approximate interval −437 to +88) and −111 for D1 (−301 to +79). Both intervals include zero. The original plan called for thousands of neural hands. We stopped at a pilot because of the basic decision failures. The 2,000-hand Mira mirror run independently checked the harness and is excluded from the neural match totals.

**Device results.** Apple M1 Pro with 16 GB, headless Chrome 148, ONNX Runtime Web 1.30.0. Warm times include tokenization and inference, excluding browser automation. Model setup used files on loopback, excluding network download and first inference. Some runs overlapped other checks. Memory is the largest sampled sum of Chrome process resident sizes above idle. Shared pages may count twice and GPU allocations may be missing.

| Browser measurement | Laya | D1 |
|---|---:|---:|
| Graph and weights | 900 MB | 406 MB |
| Setup from local files | 3.47 s | 1.70 s |
| WebGPU median / 95th percentile | 219 / 312 ms | 138 / 145 ms |
| Single-thread WASM median / 95th percentile | 2.43 / 2.44 s | 2.63 / 2.72 s |
| Approximate additional Chrome memory | 2.62 GiB | 1.38 GiB |

Both models matched WebGPU on 32 of 32 CPU browser checks and 16 of 16 native CPU checks each. The D1 graph required the dedicated WASM runtime for CPU inference. No Jev API calls or paid evaluations were made. See [recorded choices and timings](results.json).

**Next experiment.** Keep the exact engine responsible for prices and payouts. Test a transparent range estimate against held-out betting histories, including positions where the betting history is uninformative. Compare it to the uniform assumption and show the learner when changing the range reverses a decision. A future neural test should measure whether the model improves that estimate with the same public information, before attempting a larger match.

## Reproduce the comparison

From this directory, run `node --test test.cjs` with Node 24 to check the saved results without downloading models. The checks compare the benchmark evaluator to Table Study’s regular evaluator, regenerate all decision pairs, test seat isolation and replay every recorded model hand against the actual course engine.

To run fresh inference, use desktop Chrome, Python 3.9+, curl, Node 24 and playwright-core 1.57.0. Choose an empty cache directory outside the checkout. Allow about 2 GB for downloads and extracted libraries. The script verifies the hashes in [files.json](files.json). Use `--offline` after the first download to verify the same files again.

```sh
export TABLE_STUDY_MODELS="$HOME/.cache/table-study-holdem"
D="$TABLE_STUDY_MODELS"
python3 prepare.py "$D"
npm install --prefix "$D/driver" --ignore-scripts --no-save playwright-core@1.57.0
export NODE_PATH="$D/driver/node_modules"
node spots.cjs "$D/cases.json"
for m in math mira sampled; do
  node run.cjs "$m" cpu "$D/cases.json" "$D/$m.json"
done
for m in d1 laya; do
  node run.cjs "$m" webgpu "$D/cases.json" "$D/$m.json"
  node check-backend.cjs "$m" "$D/cases.json" "$D/$m.json" "$D/$m-wasm.json"
  node short.cjs "$m" "$D/cases.json" "$D/$m-short.json"
  node short.cjs "$m" "$D/cases.json" "$D/$m-remaining.json" remaining
  node match.cjs "$m" 64 "$D/$m-match.json"
done
node snapshot.cjs "$D" > "$D/results.json"
```

The optional native check uses Python 3.12 with onnxruntime 1.23.2 and tokenizers 0.22.2. Run `python3 native.py "$D"`. To increase match length, change 64 to the desired number of paired deals. The browser harness serves a small allowlist of local assets on an ephemeral loopback port and blocks external page requests. WebGPU can run some graph operations on the CPU. The WASM check runs single-threaded.

## What the tests measure

**Full prompt.** Each case is a terminal call or fold against an all-in. The learner’s cards, public board, price and a specified range of two possible opposing hands are given. The benchmark enumerates the remaining board combinations separately for each holding, counts ties as half and weights the two equities. The model sees that exact equity and the break-even percentage rounded to two decimal places. It receives no label. A call earns the final pot multiplied by equity, less the cost to call. Folding earns zero additional chips. All decisions are at least 2.5 percentage points from break-even.

There are 16 preflop, 64 flop, 64 turn and 112 river pairs. Each pair has one profitable call and one fold. In 136 pairs the price changes. In 120 pairs only the two range weights change. These are deliberately selected comparisons, not estimates of natural play frequencies. Preflop cases use two suit combinations of a premium pair. The same choice order is used within each pair. Every eighth case is also asked with the menu reversed, yielding 64 price probes. The result uses the highest logit, with no stochastic sampling.

**Short prompt.** After seeing the first results, we asked whether estimated equity exceeded required equity, with yes and no mapped to call and fold. The first two pairs per block of 16 were tested in both orders. Then the same wording was used on the other 448 cases. These are the same numerical tasks as before. Prompt changes include the wording, precision, labels and amount of context. This is an exploratory sensitivity check.

**Controls.** Mira uses the existing policy and its usual 96 random-opponent simulations. The sampled control uses the same budget with the provided range and receives no exact equity. Sampling uses common random numbers within a pair. The math control directly compares the two supplied quantities. It is a sanity check. The rules for the scenarios are known, so these runs do not measure range inference.

**Matched play.** Each neural model faces Mira on identical shuffled deals, with seats exchanged on the second play. Stacks reset for each hand to isolate the deal. Effective starting stacks cycle through 50, 30, 20 and 10 big blinds. The model sees its own hand, public cards, position, stacks, pot, recent actions, call price and a 96-sample estimate against random cards. Action order is randomized independently. The engine validates each choice. The menu offers legal passive actions and half-pot, pot and effective all-in sizes where available. Mira retains its usual sizing policy. The approximate 95% interval uses the standard error over paired deal averages. The sample is a screening pilot, too small for a win-rate ranking.

**Saved evidence.** In [results.json](results.json), C and F denote call and fold in generation order. Reversed entries follow probe order. The WASM string alternates direct and reversed responses for every 32nd case. The short string uses each case’s original menu order. Match traces contain action names and numeric street totals for bets and raises. The two plays of each deal are adjacent, with the model seated first at index zero and then at index one.
