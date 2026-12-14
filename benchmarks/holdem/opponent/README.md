# Forecasting a river fold

**Practice Table, 13 December 2026.** The optional post-hand review now uses a small table of simulation counts for each of four playing styles. See [the board study](#5-board-aware-reviews) for coverage and limitations. The first three studies below explore alternatives using Mira and other simulated opponents.

Run `node build.mjs` and open `artifacts/mira-folds.html` for a standalone interactive example. The preview shows the controlled experiment in section 2. It needs no server, model downloads, GPU or account.

## What changed our recommendation

Two kinds of history answer different questions. Previous hands can identify an opponent's style. Mira uses one fixed policy, so the most useful history in that case was **what Mira did earlier in the same hand**. The final test below found that a small model using those actions beat the same model without them.

All labels are observed responses to legal simulated bets. A fold is 1 and a call or raise is 0. A probability of a fold cannot tell us the value of betting a hand with showdown equity. The preview illustrates only the limiting case of losing every time the opponent continues. With 24 in the pot and a bet of 12, that bluff needs 12 ÷ (24 + 12) = 33.3% folds to break even. A defender calling that bet needs 12 ÷ (24 + 12 + 12) = 25% equity. The denominators differ because a successful bluff wins the existing pot while a call competes for the final pot.

In studies 1–3, each forecast uses only public information available before the response. Neither seat's cards, the simulation seed, opponent profile, future cards nor outcome are features. The real heads-up state machine validates moves. The lab uses a fast seven-card evaluator checked against the course evaluator in [the benchmark tests](../test.cjs). Sampling streams for dealing, actions and sizes are separate. Within studies 1–3 we exclude repeats of the same five-card board under card reordering and suit renaming. This makes the test conservative about memorization and changes the mix of boards relative to ordinary play.

We report **Brier score**, the average squared distance between the forecast and the 0 or 1 outcome. Lower is better. For example, a 30% forecast scores 0.09 if called and 0.49 if the opponent folds. These numbers measure probability forecasts, not the percentage of actions correct. In studies 1–3 the JSON files also include log loss. Their approximate 95% intervals use 2,000 paired bootstrap samples with a fixed seed. They describe variation conditional on these trained models, simulator and population choices.

## 1. Does remembering earlier hands help?

[Study results](results.json) cover 1,400 simulated sessions with 50 eligible river bets each. The public script starts with 100 chips each, blinds 1/2, a button raise to 6, a call and two flop checks. On the turn both check or the big blind bets 6 or 12 and the button calls. Other turn responses end the attempt. The river lead is randomly selected from one third, half, one or one and a half times the pot. The response to that lead is the outcome.

Training uses 40,000 examples from simulated opponents who compare estimated strength with a price-dependent threshold. Their thresholds vary by session. Two logistic regressions use regularization. The first sees price, turn action and board features. The second adds how often this opponent previously folded above or below the first model's expectation, overall and in a size bucket. The running totals start empty and update only after a reply. Eight prior observations at the baseline rate soften early swings. At evaluation the weights stay fixed. The frequency baseline uses only the earlier fold count and eight observations at the training rate.

| Fresh sessions | Bets | Constant | Frequency | Public situation | Add earlier hands | 95% interval for change vs public |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| New opponents from the training family | 10,000 | .2011 | .1918 | .1829 | .1763 | −.0088 to −.0046 |
| Two unfamiliar response rules | 10,000 | .1829 | .1725 | .1734 | .1615 | −.0137 to −.0101 |
| Mira's actual turn and river decisions | 10,000 | .1956 | .1994 | .1953 | .1952 | −.0010 to +.0008 |

Whole sessions are resampled. The unfamiliar rules include one group that largely ignores bet size and another whose folding threshold jumps at big bets. The averages hide failure cases. Against the second group, the adaptive forecast for a 1½-pot bet was 41.7% and the observed rate was 70.3%. On the first group, a simple running frequency beat the adaptive model. We would not teach these forecasts as reliable reads on people.

## 2. Can we estimate a fixed opponent more cheaply?

[Confirmation results](repeat.json) use the 10,000 Mira bets from section 1 to estimate rates, then 100 new sessions with 5,000 different boards for testing. The table estimates a probability using (folds + 0.5) ÷ (observations + 1). Its only keys are the turn action and river size.

| Method | Brier | Log loss | Mean predicted fold rate |
| --- | ---: | ---: | ---: |
| Generic model with previous hands | .1932 | .5702 | 27.4% |
| Four size buckets fitted to Mira | .1881 | .5603 | 26.8% |
| Twelve turn and size buckets fitted to Mira | .1855 | .5523 | 26.8% |
| Known-policy simulation | .1857 | .5507 | 27.4% |

Mira folded 26.58% of the time. The last method samples 96 possible private hands from the 47 cards unseen by a public observer. For a turn bet it replays Mira's decision without showing the future river, then retains the holdings with a call and asks how those hands respond on the river. It needs 480,000 candidate holdings across this test. 360,973 survived the turn filter. No trial needed the empty-sample fallback. The Brier difference between simulation and the twelve-entry table had a 95% interval of −.0012 to +.0014. This test provides no clear Brier advantage for the more costly method.

## 3. Does current betting history help beyond a scripted example?

[Full-hand results](play.json) use a separate simulation with 48,000 fresh starting deals. Seats alternate the button, stacks reset to 100/100, and Mira chooses its own moves throughout. Only an opening river bet by the learner is eligible. We stop at the first response. A hand that ends early, a river opened by Mira, a checked river in self-play or an equivalent board already used contributes no prediction.

Training and the random-size test mix passive check/call learners and learners following Mira's policy before the river. On an eligible river they randomly select one of four sizes, limited by legal stack bounds. Self-play uses the bot policy for the learner as well, including the choice to bet or check. Separate logistic models fit a price alone, then price with pot, stack and board context, then all these features plus Mira's prior bets, raises, calls and river check. The last model needs just 15 coefficients. It uses no cross-hand history.

| Test | Eligible bets | Price only | Add context | Add betting history | Forecast vs observed folds |
| --- | ---: | ---: | ---: | ---: | ---: |
| 8,000 new deals with randomized bet size | 4,690 | .2092 | .1916 | .1841 | 31.7% vs 31.5% |
| 8,000 new self-play deals | 1,598 | .1773 | .1735 | .1674 | 25.3% vs 23.0% |

There were 20,709 training bets from 32,000 deals. The history contribution to Brier score had an interval of −.0095 to −.0056 on the first test and −.0105 to −.0020 in self-play. Each resampled unit is one eligible deal. In ten percentage point bins, the mean absolute gap between predicted and observed frequencies, weighted by bin size, was 2.0 and 2.6 percentage points respectively. Self-play had no forecasts above 40%. These checks say little about other stack depths, nonstandard sizes, re-raises, multiway hands or human play.

## 4. Practice Table reviews

Run `node review-demo.mjs` and open `artifacts/River-review.html` for an isolated example against Sol. The preview starts on a completed hand. Reloading restores that example without touching any saved course or table progress.

The browser uses [the grouped counts](../../../assets/river-samples.js) and [the review calculation](../../../assets/river-forecast.js). This keeps the arithmetic inspectable and makes larger bets on the same group win at least as many folds. The counts contain no original cards, predictions about a person or learner history.

[The opponent engine](../../../assets/heads-up.js) uses 96 trials against a uniformly random opposing hand, scoring ties as half. Each profile compares the sampled share with a multiple of the call price, capped at 50%. Equality continues. Mira uses the price directly. Ivo demands 1.4 times that price, Sol 0.6 and Nia 0.95. The profiles also vary their bet size and the strength thresholds for betting, raising and bluffing. These are teaching policies and can make strategic mistakes.

**Counting folds.** Match the local opponent, whether they checked the river and their last action that added chips on the flop or turn. With no such action, separate opponents who raised preflop from those who did not. In each group store one count per number of simulated half-wins, pooling 96 or more because these hands always continue. For a bet of 6 into 12 the raw call price is 6 ÷ 24. Sol folds with a sampled share below 0.6 × 6 ÷ 24 = 15%. Sum the counts below that threshold and divide by the group size. Compare this with the 6 ÷ 18 = 33.3% folds needed by a pure bluff. The review shows an approximate 95% Wilson interval for the grouped proportion, which accounts only for simulation sampling error. A small interval can still be a poor guide to an individual hand.

**Coverage.** Only the learner’s opening river bet qualifies, including after a check. Blinds are 1/2, total chips 200, both starting stacks at least 10, pot at most 80. A legal bet must be 10–150% of the pot and both stacks must cover it. At least 250 simulated opportunities are required per group. This history-only baseline ignores the actual cards, the exact earlier bet sizes and the opponent’s reply. Each opponent comparison uses that opponent’s own distribution of hands. The same public actions can imply different strengths across styles.

**Validation.** For each opponent we ran 100,000 training starts, 25,000 random-size test starts and 20,000 policy-selected test starts. One third start at 100/100. The remainder draw stacks with 10–190 chips per seat, totalling 200. Alternate the button. The learner checks and calls, varies bets randomly or plays one of the four policies. In the policy-selected test the learner uses one policy throughout and can decline to bet. The engine processes each actual test response. Separate seeded deals are used across splits. Opponents share starting deals within a split. Repeated boards are allowed because the lookup never uses the board. The 400,000 training starts give 272,750 opportunities before excluding small groups. [Detailed results](profile-results.json) include shorter and deeper stacks. The baseline pools all histories for that opponent at the given price.

| Opponent | Random bet tests | Brier, pooled → grouped | Policy bet tests | Brier, pooled → grouped | Policy folds, estimate / observed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mira | 16,576 | .2075 → .1851 | 4,115 | .1841 → .1743 | 26.5% / 24.7% |
| Ivo | 16,635 | .2318 → .1976 | 4,059 | .2249 → .2015 | 35.5% / 34.9% |
| Sol | 20,763 | .1565 → .1526 | 5,920 | .1314 → .1300 | 17.0% / 15.6% |
| Nia | 14,081 | .1926 → .1824 | 3,265 | .1731 → .1676 | 23.3% / 22.6% |

The grouped estimate improves the average Brier score in all eight tests. The gain for Sol is small. The estimates tend to run high when the learner chooses whether to bet, especially against Mira. These are simulated opponents only. Section 5 tests a further split by board on new deals.

Regenerate locally from this directory with Node 24 after any change to the policy, sample budget or grouping. Only the generated counts are needed by the site. The second command writes local files only.

```sh
node profiles.mjs
node publish-samples.mjs
node --test ../../../tests/opponent-profiles.cjs ../../../tests/table-review.cjs
```

## 5. Board-aware reviews

Each review now compares the history estimate in section 4 with [counts for the public board group](../../../assets/board-samples.js). We still use the same opponent, prior actions and call price. The review never uses hole cards, the actual reply or any learner data. We group high-card boards, a pair already present on the turn, a pair made on the river and trips separately. Two-pair boards have five kicker groups (2–8, 9–J, Q, K, A). High shared kickers can make ties more common. Cards of the same group can still imply very different hands.

We used the same 400,000 training starts as in section 4. We explored candidate splits including suit counts, ranks and the river card on another 30,000 validation starts per opponent. We added 60,000 training starts per opponent conditional on the five public cards forming two pair. Deck selection uses the normal burn positions. Both seats still play from the blinds without seeing the future board. The extra examples go only into their matching board cells. They never change the history-only counts or the frequency of two-pair deals in testing.

The board estimate requires at least 250 observations. When the history group qualifies but the board group is small, the review labels the history-only fallback. We omit forecasts on boards showing a straight or better because the grouping does not cover those cases. Neither estimates nor uncertainty intervals grade a learner’s action. The Wilson interval describes sampling error within a group. It cannot account for the difference between an individual hand and the group.

**Fresh test.** Each profile faced 55,000 new random-size starts and 50,000 new policy-selected starts. The table compares both methods on the same eligible decisions. [Detailed results](board-results.json) separate two-pair boards and include validation numbers. Each approximate 95% interval for the Brier change uses the mean paired difference in squared error plus or minus 1.96 standard errors, separately for each opponent and split. Starting deals are shared between profiles. The pooled numbers below are descriptive.

| Opponent | Random size decisions | History → board Brier | Policy decisions | History → board Brier |
| --- | ---: | ---: | ---: | ---: |
| Mira | 36,240 | .18542 → .18443 | 10,241 | .18150 → .18034 |
| Ivo | 36,505 | .19856 → .19779 | 10,052 | .20080 → .19960 |
| Sol | 45,605 | .15318 → .15278 | 14,607 | .13214 → .13205 |
| Nia | 30,736 | .18301 → .18075 | 8,083 | .17167 → .17024 |

Of 192,069 decisions, 187,895 matched a board group. The remaining 4,174 used the history estimate. Average Brier moved from .17584 to .17486. The change was larger on the 9,001 two-pair boards (.17833 to .16670). Sol’s policy-selected difference has an interval spanning zero. On boards other than two pair, Sol’s scores were slightly worse in both test splits. The pooled forecast of 30.53% folds still exceeds the observed 29.83%. Results apply only to these simulated styles.

**Rebuild.** Run after section 4 from this directory. The independent count check uses the lab rank evaluator to regroup the raw records and compares all shipped histograms, including the unmodified section 4 baselines.

```sh
node board-deals.mjs
node board-pairs.mjs
node build-boards.mjs
node verify-boards.mjs
node review-demo.mjs
```

Run `node review-demo.mjs` to rebuild the standalone previews from the app assets. Open `artifacts/Playing-styles.html` for the guided lesson, `artifacts/Flop-and-turn.html` for adaptive draw decisions, `artifacts/From-flop-to-river.html` for three multi-street hands, `artifacts/Adaptive-practice.html` for a river session or `artifacts/River-review.html` for a hand review. For the connection between free play and spaced practice, open `artifacts/Hand-check.html`. Choose **Check this hand** after Sol’s showdown. Try 33.3% for the first call, then follow the explanation of why 1 ÷ 4 is 25%. Finish the three questions to open a fresh review. The preview keeps all answers in memory and uses no opponent service. Run `node --test ../../../tests/hand-check.cjs ../../../tests/skill-review.cjs` for the math and scheduling checks.

Open `artifacts/Dashboard.html` for the full Hold’em dashboard with simulated progress isolated from browser storage. Try **View chart** beside Call price and switch to 28 days. Open the recommended plan, answer a question and follow **Your progress** to see the updated counts and resume link. Resetting the demo restores the sample history. Rebuild it with the same `node review-demo.mjs` command as the smaller previews.

Open `artifacts/Training-plan.html` for a three-decision plan based on simulated hand checks. The sample learner missed two call prices on separate hands and answered a winning-rivers question correctly. Try 33.3% on the first decision to see the guided calculation. Restart and try 25.0% to apply the price to a turn all-in. Both paths end with a new call-price decision. The training preview uses in-memory storage and never reads your real practice history.

Open `artifacts/Your-review.html` to test spaced practice. Complete the three starter decisions and advance the preview calendar by one or seven days. Only this preview has date controls. All previews start over on reload. The main app stores the 11 first lesson answers, the current adaptive sessions and all three multi-street hands locally. It saves the last completed free-play hand separately in the current tab.

## Reproduction

Use Node 24 from this directory. There are no external dependencies. Run the scripts in order because the confirmation study checks the first study's hashes.

```sh
node study.mjs > results.json
node repeat.mjs > repeat.json
node play.mjs > play.json
node --test test.mjs
node build.mjs
```

[forecast.mjs](forecast.mjs) and [river.mjs](river.mjs) have no Node dependencies. For a lab replay, pass `play.json`'s `models.line` array, the bettor's pre-action engine view and the proposed opening size to `riverForecast`. The practice table uses the counts from sections 4 and 5 independently of these earlier models.

Open `artifacts/Learning-path.html` after running `node review-demo.mjs` to try the returning learner’s dashboard and jump straight to the action order, flush outs, sample lab, doubled Bridge scores and club ruff. These shortcuts use simulated lesson positions. Reset demo restores the examples.
