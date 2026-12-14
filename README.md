# Table Study

[Course library](https://koloios.github.io/table-study/) · [Play Hold’em Foundations](https://koloios.github.io/table-study/#holdem) · [Practice Table](https://koloios.github.io/table-study/#table) · [Bridge Foundations](https://koloios.github.io/table-study/#bridge)

Self-paced browser courses for someone sitting down to Texas Hold’em or contract bridge for the first time. Learn four-handed, play-chip Hold’em through a rotating table, showdowns and decisions about the price of seeing another card. Basic arithmetic is introduced where a player needs it.

[Your progress](https://koloios.github.io/table-study/#dashboard) recommends a next step based on activity saved in this browser. [Download the latest release](https://github.com/koloios/table-study/releases/latest) to run the course locally. Unzip the site and open `index.html`. Your progress stays with the browser and site where you earned it. The standalone previews use simulated progress.

## Hold’em Foundations

Start with [Take your seat](https://koloios.github.io/table-study/#seats) and follow the seven lessons below in order. In the first lesson, focus on who acts next and what it costs to stay in the hand. Probability starts in lesson 3, once you can tell which hand wins. At the end of a lesson, try the fresh hand before opening a hint. If a step is confusing, read the feedback and try again.

| Lesson | Guided task | Variation and independent checkpoint |
| --- | --- | --- |
| 1. Take your seat | Locate the button and blinds. Follow the first player before and after the flop. Practise shuffling, cutting, burning and dealing with a physical deck. | Follow a four-hand orbit. Find the first player on a fresh hand, skip a folded seat, and calculate the cost of calling from a blind. |
| 2. Read a showdown | Build the best five cards from seven and use kickers to settle equal pairs. | Change the board so both players share the best hand. Award a fresh pot and select a valid best five. |
| 3. Count the rivers | Swap an exposed ace, count the remaining hearts, and inspect the 44 possible rivers. | Solve a fresh draw and explain an unseen burn. Then [play the turn hand](https://koloios.github.io/table-study/#rivers/play), call or fold, and compare your winning rivers with the price. |
| 4. [One card or two?](https://koloios.github.io/table-study/#flop-odds) | Play the same flush draw against a flop bet with chips behind and a flop all-in. Count the chance to make the flush over the cards each call guarantees. | Update the count after a missed turn, compare a flush with a full house, and choose the right calculation for a fresh board. |
| 5. Price a call | Compare two all-in prices on the same board. Work from chips owed to final pot, break-even frequency, and average chip gain. | Compute the final pot and choose an action for a new price and pot without the worked solution. |
| 6. Test a prediction | Interpret your own batch, then calculate the chance of missing ten times in a row, (35/44)¹⁰ ≈ 10.1%. | Predict wins over a different number of deals and explain how a reset affects the next river. |
| 7. Play the review hand | Sit in the big blind and play a complete coached hand. Replay the river decision at another price. | Choose call or fold in two different pots, build the final pot, and explain why the bigger call can earn more. Revisit missed skills on a later day. |

Each unit has a worked example before the independent task. Wrong answers explain the specific misconception. Checkpoints allow retries, and the course map separately records first-try answers and checkpoints completed after a retry. Existing completion records and saved hand assignments are preserved. New river checkpoints can include a flush draw against three queens, where two flush cards also make a full house for the opponent. Each deal states which cards are exposed. Calculations assume a fair shuffle and no fees. When a lesson uses an opponent model, it gives the possible holdings and their weights. Browser progress stays on the device. Missed skills appear on the Hold’em course map with focused practice hands. A correct first attempt on a fresh practice hand clears the skill.

After lesson 7, play two four-handed capstones in order. [Play from the button](https://koloios.github.io/table-study/#capstone) starts with a suited ace in late position. Then [defend the big blind](https://koloios.github.io/table-study/#capstone/big-blind). Count what you still owe after posting, act first on the flop, and decide whether your pair can catch a river bluff at the offered price. Each hand saves separately. The result shows which knowledge checks you answered correctly, missed, or never reached. A fold ends the hand normally. You can try one fresh question for a missed or unseen skill. Review any decision with the cards and reads available when you made it. Next, [play three deals on your own](https://koloios.github.io/table-study/#assessment). Commit to an action and a reason about position and price, how many cards a flop call buys, and a river betting range. The result preserves your first decisions and offers a fresh exercise. For open-ended heads-up play, visit the coached Practice Table. The [preflop strategy lesson](https://koloios.github.io/table-study/#preflop) revisits the opening round with a four-handed opponent model. For the transition to Intermediate, play [From one hand to a range](https://koloios.github.io/table-study/#hidden-hand), followed by **Read a weighted range**, **Size a bet and plan the turn**, **Flop and turn practice**, **From flop to river**, and **Choose a river value bet**.

Two optional comparisons let you change one assumption at a time. In [One card or two?](https://koloios.github.io/table-study/#flop-odds), answer the all-in question to compare the turn alone, both streets and the river after a miss. In [Price a call](https://koloios.github.io/table-study/#price), compare Mira’s aces with three kings on the same board. Predict whether a 4-chip call gains chips on average, then inspect which hearts actually win. The weighted-range review also lets you hide the betting history and compare equal weights.

## Practice Table

- **Coached table.** Choose Mira (all-rounder), Ivo (selective), Sol (frequent caller) or Nia (aggressive) before your first action. Switching opponents between hands starts a new match. Both seats start with 100 play chips and blinds of 1 and 2. Each opponent estimates equity locally and uses its own thresholds for calling, betting and bluffing. Your draft amount stays in place through hints and in-app navigation until you act. The optional coach samples 400 deals before the river and counts all 990 possible opposing hands on the river. Both calculations assume a uniformly random opponent hand. After the hand, review any decision with just the information available when it was made. A decision facing a bet offers a fresh call-price drill. A turn decision also offers a winning-rivers drill. When you faced a river bet, predict how narrowing the opponent’s range changes your call. Compare the exact counts and chip results at the same price, then return to the selected decision. A completed hand and its review can resume after a reload in the same browser tab.
- **Check this hand.** After a local deal, try up to three questions using your original cards, stacks and betting history. Skills already due in Your review get priority. The check can cover the price of a call, how many cards a flop call guarantees, winning rivers, a pure bluff’s break-even fold rate or a call against a hypothetical range. Some hands have no suitable question. Each new hand shuffles choices separately for each question. A resumed check keeps its original choices in order. Each question hides future cards and uses clearly labelled examples for unknown holdings. On a river fold, the table also checks whether calling would have earned chips against every possible opposing hand. This observation carries no score.
- **Follow up on a miss.** Your first answer to each hand-check question updates [Your review](https://koloios.github.io/table-study/#intermediate/review). Revealing the calculation makes a correct answer guided, even if you hide it or leave the table and return. A hint or miss brings that skill back sooner. Start a fresh review from the summary to put due skills from this hand first. An unfinished review always resumes where you left it. You can skip the check and deal again at any time from the hand result.
- **Review your river bet.** When you make the first bet on the river, the result can offer a fold estimate. Compare the estimated fold rate with the break-even point for a pure bluff, change the size or compare opponents. The [simulation study](benchmarks/holdem/opponent/README.md#5-board-aware-reviews) groups hands by opponent, public betting history and the five community cards. Reviews compare the board group with the broader history estimate. Only the history estimate appears if fewer than 250 simulations match the board group. A straight or better on the board suppresses the forecast. Neither player’s private cards nor the reply enter the estimate. Unusual bet sizes, stacks and rare histories can leave too few comparable examples. No opponent model grades your play or learns from your sessions.
- **River bluff lab.** A single river bet offers a precisely solvable decision. Compare an equilibrium opponent with one that bluffs more or less often. The explanation derives the bluff frequency and shows the chip value of calling under each assumption.
- **Play Slumbot.** Load Eric Jackson’s independently hosted heads-up table on request. Slumbot handles its own deals and decisions. The local coach and replay are available on the coached table. [Slumbot](https://slumbot.com/)

## Intermediate Hold’em and Bridge

[Read a weighted range](https://koloios.github.io/table-study/#intermediate/ranges) compares two betting histories on the same turn. Remove a blocked combination, count rivers for each remaining hand, weight the results, then choose call or fold. Identify the visible card that rules out a holding before revealing the betting history. The second hand changes both cards and price.

[Size a bet and plan the turn](https://koloios.github.io/table-study/#intermediate/streets) puts the learner on the button. Commit to a flop size, a reason, and plans for two possible turns. Compare the resulting pots, stacks, and showdown equity. Replay the same flop against an opponent who folds a weaker holding to the larger bet. Predict which holdings call, then compare the pot on a fold with the pot and remaining range on a call.

[Flop and turn practice](https://koloios.github.io/table-study/#intermediate/draws) gives you four decisions and two follow-ups from 32 examples with rotating suits. Count the cards a call guarantees, find which rivers win, then price an all-in on the flop and turn. The follow-ups revisit missed skills first, then correct answers that took a hint. This track saves its own progress separately from river practice.

With hidden cards, calculate the chance of hitting the specified draw. With both hands exposed, the app checks all 990 possible final boards from the flop or 44 rivers from the turn. A split earns half the pot. After answering, change the turn or river to inspect both players’ best five cards. Move the call price slider to see what happens to the break-even percentage and average chip gain. Experiments leave your first answer intact.

[From flop to river](https://koloios.github.io/table-study/#intermediate/multi-street) connects three hands against Mira, Ivo and Nia. Each hand saves five first decisions. Choose whether to call the flop, find the break-even price for a turn all-in and commit to a play on an example turn. When the actual turn appears, update your read before revealing the river counts, then call or fold. If you fold, later decisions take place in a separate replay. Review the original plan beside the actual decision or try any of the 47 possible turns.

Each exercise specifies two equally likely hands after the flop bet and a fixed all-in frequency for each holding. These are teaching assumptions. The exercise compares calling and folding, and assumes both players check through to showdown after a turn check. For each holding, 45 turns and 44 rivers remain. The flop calculation averages the checked pots and the better choice against each turn bet, using only information visible to the learner. The selected showdown illustrates one outcome and never changes the grade.

[Choose a river value bet](https://koloios.github.io/table-study/#intermediate/value) starts with a made hand. Predict which weaker hands will call, compare checking with two bet sizes, and see how each result contributes to the average chips earned. A second opponent profile changes what callers will pay.

The [mixed river session](https://koloios.github.io/table-study/#intermediate/mixed-river) alternates between facing a bet and choosing a value bet. Choose the best play and estimate the average return from a specified call or bet. Revisit the first hand at a different price, then the second hand with one caller changed. Each decision saves independently, so you can resume or review all four first attempts. A missed range read, action or chip estimate leads to one short exercise on that skill.

[Read an unfamiliar river](https://koloios.github.io/table-study/#intermediate/river-read) follows a hand from the preflop raise to a river bet. Infer which hands bet from the earlier action and two stated betting frequencies. Commit to a read, a play and a change that would reverse the decision. The review works through the conditional probability, price and average chip return. A second board gives a different opponent profile and best play.

[Adapt to playing styles](https://koloios.github.io/table-study/#intermediate/styles) pairs four guided lessons with three independent river decisions. Bluff against Ivo and Sol, count which hands pay off a value bet, price a call against Mira and Nia, then change the shared kicker on a two-pair board. Bluff examples use the local simulation counts. Calling and value-betting exercises state their own hypothetical ranges. The results preserve first decisions and let you revisit any hand. Open the same unit from **Playing styles** on the Practice Table.

[Adaptive practice](https://koloios.github.io/table-study/#intermediate/adaptive) starts with four river decisions against four opponents. Practise bluffing, value betting, catching bluffs and reading kickers. Misses in Playing styles and your latest practice results help set the order. Two follow-ups change the board and opponent, giving priority to missed decisions and then to correct answers that needed a hint. After you answer, compare both hands side by side.

The session draws from 32 authored examples with rotating suits. Each answer uses the stated simulation estimate, teaching assumptions or exposed cards. Winning or losing a pot at the Practice Table never affects your score. Resume on the same browser or review all six hands. Starting the next session replaces the review and carries forward the latest result for each skill.

### Your progress

Choose **Your progress** from the course library, Hold’em course pages, Practice Table, training plan or spaced review. The Hold’em dashboard at `#dashboard` recommends one activity. An unfinished review or training plan takes priority, followed by overdue reviews. When only today’s reviews are due, repeated misses can lead to a three-decision training plan. With no reviews waiting, the dashboard follows the same route as the course map. New learners start with **Take your seat**.

Course progress counts completed Foundations lessons, capstones and assessment, and strategy activities separately. Starting an extra practice round keeps credit for completed activities and lets you resume the new round. Foundation retries are available below the course counters. The practice chart tracks the 13 skills shared with Your review. Choose a skill or use **View chart** beside a recurring miss. See seven local calendar days with a previous-week comparison, or four consecutive seven-day periods ending today. Open the counts under the chart for exact numbers.

The browser keeps daily counts by skill for independent answers, correct answers with a hint, correct guided answers and misses. Each skill retains up to 28 days ending at its last recorded answer. Previously saved totals and imported answers without dates stay in skill history. They do not create activity on the day you first visit. Pot results never enter these counts.

### Personalized training plans

Open [Training plan](https://koloios.github.io/table-study/#intermediate/training) from the Practice Table, a completed hand check, Intermediate Hold’em or Your review. A new learner starts with call price. Returning learners see one recommended skill and the evidence behind that choice. A dashboard recommendation opens the next plan directly. The previous replay remains available until you start the new plan.

1. Try one decision. You can ask for a hint.
2. After a miss or hint, work through a guided example with a new deal and a calculation or card comparison. An independent correct answer leads to a related decision, such as using the call price to evaluate a turn all-in.
3. Retry the original skill on a different hand. Compare the first and final attempts, reopen the explanations and see when the next check is due.

The planner considers the latest five answers per skill and up to five separate hands for that skill from the available Practice Table history. It prioritizes repeated misses, then other misses, hints and guided work, then due or unfamiliar skills. A successful independent retry lets that skill rest until it comes due. If every skill is resting, another session is optional. These are teaching rules. A short run of answers cannot establish mastery.

Training and spaced review share the same 13 skills and local history. You can resume either session separately. Training uses the existing review exercises, avoids recent examples for that skill and keeps first answers. A correct guided step earns no independent credit. Starting the next plan replaces the previous training replay. Browser storage is optional, and progress lasts only until reload when it is unavailable.

### Spaced review

[Your review](https://koloios.github.io/table-study/#intermediate/review) combines 13 skills from flop and turn practice, From flop to river and adaptive river practice. Playing styles also supplies river results. A new learner can start with three decisions. After that, each review selects up to four due skills, oldest first. Among skills due on the same day, repeated misses (two or more of the last five attempts) come first, followed by recent misses and answers that needed a hint. Eight additional scenarios supply the five multi-street skills. Reviews preserve the original exercises and use different examples from the last three recorded for each skill.

An independent correct answer on a due day schedules the next check in 1, 3, 7, 14 or 30 local calendar days. A guided answer leaves a due review available. An independent success can still advance it that day. Further same-day practice cannot advance the interval again. A miss or hint resets it and makes the skill due now, or tomorrow if already reviewed today. These intervals are teaching defaults. No reminders or accounts are required.

The browser stores counts, the latest five outcomes per skill and one resumable review and one training plan. To avoid counting a copied tab twice, the last 64 hand-check answers also keep a random hand identifier, skill, answer index and outcome. Only the current tab’s completed-hand replay includes the deal and moves. Earlier answers still available in the browser count once from the date the app first reads them. Previously replaced sessions cannot be reconstructed. Free-play wins and losses never change the schedule. Clearing the site’s data also clears this history.

If one skill record is damaged, the app recovers usable skills, practice import positions and first answers. It keeps a copy of the original under `table-study.skill-review.v1.recovery` before saving repaired history. If the browser cannot store a backup or a different recovery copy already exists, the app leaves the original untouched and keeps new review activity in this tab until reload. When storage fails, the course map and dashboard warn about temporary progress.

### Contract Bridge

In [Enter a competitive auction](https://koloios.github.io/table-study/#bridge/competition), the doubled penalty table shows the defenders’ total by tricks down and declarer’s vulnerability. The same totals apply with a minus sign to declarer’s side. See [World Bridge Federation, Law 77](https://www.worldbridge.org/wp-content/uploads/2017/03/2017LawsofDuplicateBridge-withhighlights.pdf#page=57).

An independent short check requires a correct first answer without a hint. A retry can restore credit only for the same objective. For example, choosing a finesse cannot resolve a missed probability question about the missing king. Related practice still appears, and the lesson can be completed with help.

[Start Bridge Foundations](https://koloios.github.io/table-study/#bridge). The 20-lesson route begins with one card and ends with two full deals as South. Play the original three-trick ending in lesson 4. Learn to develop winners and reach dummy, rehearse a complete no-trump deal, then play suit contracts and defend before beginning the auction and scoring units. Each lesson offers a guided decision, a changed situation and a fresh check. A missed check leads to a practice decision on the same skill.

[Lesson 8](https://koloios.github.io/table-study/#bridge/full-nt) starts at the table with a guided 2NT deal and an independent 3NT deal. When the lead changes, use the cards already played to decide whether you can still reach dummy. The review records your plan and a crossing separately from the contract result. In Intermediate, change how often West plays low with a missing king and compare what each defender’s discard tells you about the remaining trumps.

[Play with trumps](https://koloios.github.io/table-study/#bridge/trump) compares two endings where spending the same heart has different consequences. In [Draw trumps or save one?](https://koloios.github.io/table-study/#bridge/draw-trumps), plan a full 4♥ deal and count opposing hearts as they appear. The optional second deal gives dummy a singleton spade. Next, [choose an opening lead](https://koloios.github.io/table-study/#bridge/opening-lead) before dummy appears and [defend as South](https://koloios.github.io/table-study/#bridge/defend). Follow North’s suit, count hidden cards and compare alternative returns after play when more than one was available. Try the optional 2NT board to lead yourself. [Read the lesson design and checks](docs/bridge-trumps-defence.md).

[Score the result](https://koloios.github.io/table-study/#bridge/score) asks you to fill in a duplicate score slip as declarer and defender. In [Bid enough for game](https://koloios.github.io/table-study/#bridge/game), change the tricks, strain or vulnerability and compare the scores on two contracts. Then [read the auction](https://koloios.github.io/table-study/#bridge/auction) one call at a time. Make South’s calls and identify the final contract, declarer, dummy, opening leader and target. These practice exercises appear before the independent checks. You can also replay them from the completed lesson. [Read the lesson design](docs/bridge-scoring-auction.md).

Lessons 16–18 add twelve hands of partnership practice. [Count a hand and open](https://koloios.github.io/table-study/#bridge/open), then [answer North’s 1NT](https://koloios.github.io/table-study/#bridge/respond) and compare how a minimum and a maximum opener respond to the same invitation. [Find a major-suit fit](https://koloios.github.io/table-study/#bridge/fit) from both sides of a raise. The review lets you compare what North promised with the cards North actually held. [Read the lesson design](docs/bridge-partnership.md).

[Declare a fresh board](https://koloios.github.io/table-study/#bridge/declare-board) and [Defend a fresh board](https://koloios.github.io/table-study/#bridge/defend-board) are the last two required lessons. Bid as South, identify declarer, dummy, target and opening leader, then play all thirteen tricks. Track opposing trumps, test an entry to dummy or reconstruct a hidden suit from public play. A different bid changes the contract. If the auction leaves you outside the assessed role, score that board and take the assigned seat on a separate deal.

The review includes an itemized duplicate score, the cards you could see at each decision and a comparison of contract levels or defensive plays where available. The course map records five skills separately and recommends a fresh declarer or defence board when a skill needs another example. Extra boards are optional. You can resume a deal, review your original choices or go straight to Intermediate. [Read the capstone design](docs/bridge-capstones.md).

[Intermediate Bridge](https://koloios.github.io/table-study/#bridge/intermediate) has eight units on developing an extra trick, suit breaks, entries, trump timing, defensive signals, constructive and competitive bidding, and a mixed assessment. [Read the complete syllabus](docs/bridge-syllabus.md).

## Running the site

Open `index.html` directly or serve the repository root with a static web server. The lessons and local table run without a build step or account. Slumbot needs an internet connection and loads only when the learner opens its table. To open a route, append its hash to the address of the local page, for example `index.html#dashboard`. The original guided hand remains accessible at `turn-study/index.html`.

## Roadmap

| Milestone | What to try in this version |
| --- | --- |
| Draws across two streets | [One card or two?](https://koloios.github.io/table-study/#flop-odds) compares one guaranteed card with two and counts the ordered runouts. |
| Four-handed capstones | [Play from the button](https://koloios.github.io/table-study/#capstone), then [defend the big blind](https://koloios.github.io/table-study/#capstone/big-blind). Replay the big-blind hand to face a different river price under the same betting assumptions. |
| Independent assessment | [Play three deals](https://koloios.github.io/table-study/#assessment) after the capstones. Resume between decisions and review your first choices. |
| Foundations to Intermediate | [From one hand to a range](https://koloios.github.io/table-study/#hidden-hand) keeps the board and price fixed while changing what is known about Mira’s hand. A fresh checkpoint leads into the weighted-range unit. |
| Preflop strategy | [Choose a preflop line](https://koloios.github.io/table-study/#preflop) compares the same suited connectors in the cutoff, on the button and facing a raise. Decisions use four seats, 100-big-blind stacks and explicit opponent assumptions. |
| River value betting | [Choose a river value bet](https://koloios.github.io/table-study/#intermediate/value) compares checking and two sizes under stated calling assumptions. |
| Mixed river session | [Play four decisions](https://koloios.github.io/table-study/#intermediate/mixed-river) to compare the effect of a new price with the effect of a changed calling range. |
| Independent river read | [Play the unfamiliar hand](https://koloios.github.io/table-study/#intermediate/river-read) to decide when a pair can catch a bluff and which assumption would change the call. |
| Opponent styles | Compare the same river against four local opponents in `#intermediate/styles`. |
| Adaptive flop and turn practice | [Play a draw](https://koloios.github.io/table-study/#intermediate/draws). Find a river where a flush loses, then change the price of an all-in and check whether your decision changes. |
| Multi-street decisions | [Play three hands](https://koloios.github.io/table-study/#intermediate/multi-street). Commit to a plan, update the likely holding and compare a profitable decision with a losing showdown. |
| Spaced review | [Open your review](https://koloios.github.io/table-study/#intermediate/review) after a missed decision. Try a different example, compare the first answer with its explanation and check the next review date. |
| Adaptive river practice | [Play six hands](https://koloios.github.io/table-study/#intermediate/adaptive). Miss one skill and use a hint on another. Compare the follow-ups and check which skill comes first next time. |
| Hand review to targeted practice | [Coached table](https://koloios.github.io/table-study/#table) reviews offer drills based on the street and cost of the selected decision. The exercise uses a separate exposed deal. |
| Personal training plan | Use `#intermediate/training` to practise three decisions on the recommended skill. |
| Learning dashboard | Open **Your progress** at `#dashboard` to resume unfinished work or follow the next recommendation. |

**Next experiment.** Check whether prior bet sizes improve river fold forecasts on fresh deals, especially after a call. Keep enough examples to distinguish a useful change from sampling error. The [browser model experiments](benchmarks/holdem/README.md) remain separate from the table.

## Release checks

Run from the repository root with Node 24, Python 3.12 and Google Chrome. On pull requests and pushes to main, GitHub Actions runs the course and browser checks alongside a separate saved-data job. These checks need no model weights, GPU or hosted opponent.

```sh
node --test tests/*.cjs
node --test benchmarks/holdem/test.cjs benchmarks/holdem/opponent/test.mjs benchmarks/holdem/training/test.cjs
(cd benchmarks/holdem/training && python3.12 -B -S -m unittest test_lab.py)
driver=$(mktemp -d)
npm install --prefix "$driver" --no-save --ignore-scripts playwright-core@1.57.0
NODE_PATH="$driver/node_modules" node --test tests/browser/*.cjs
```

Chrome tests serve a fresh site under `/table-study/`, exercise both games and check the offline previews. To inspect the exact public files or test an unpacked release, use a new directory and the same driver.

```sh
stage=$(mktemp -d)
node scripts/stage-site.cjs "$stage/table-study"
TABLE_STUDY_SITE="$stage/table-study" NODE_PATH="$driver/node_modules" node --test tests/browser/*.cjs
python3.12 -m http.server 8000 --bind 127.0.0.1 --directory "$stage"
```

Open [the local course library](http://127.0.0.1:8000/table-study/). The staging script prints the public file list and refuses to overwrite a directory. The package includes the two HTML entry points, their JavaScript and CSS, the MIT license and a `.nojekyll` marker for branch-based hosting.

GitHub Pages uses GitHub Actions as its source. On a push to `main` or a manual run on `main`, the workflow uploads the staged directory tested in Chrome. Deployment waits for both test jobs to pass. Pull requests run the checks without publishing. The Pages upload omits hidden files such as `.nojekyll`. To restore a previous version, revert the relevant change on `main` and let the same checks run again.

### Optional local experiments

```sh
node benchmarks/holdem/opponent/review-demo.mjs
node benchmarks/holdem/opponent/build.mjs
```

Open `benchmarks/holdem/opponent/artifacts/Learning-path.html` for the returning learner walkthrough or `mira-folds.html` in the same directory for the fold-rate experiment. The HTML files stay outside the public package. The [opponent study](benchmarks/holdem/opponent/README.md) explains how to regenerate raw deals. The [inference comparison](benchmarks/holdem/README.md) and [training lab](benchmarks/holdem/training/README.md) document separate model experiments. The local opponents use programmed strategies. Their simulated responses are examples for practice and do not measure human behaviour.

## Licensing and external resources

Table Study’s original code and lessons are available under the [MIT License](LICENSE). Keep the copyright and permission notice with copies or substantial portions. Third-party materials and services retain their own terms. Slumbot runs on its own site. The optional experiments reference third-party models including Laya and D1. No model weights or third-party training software are included in the public package.

## Design references

The deals, explanations and exercises are original. Topic coverage was informed by [PokerStars Learn](https://www.pokerstars.com/poker/learn/course/the-basics/), [MIT Poker Theory and Analytics](https://ocw.mit.edu/courses/15-s50-poker-theory-and-analytics-january-iap-2015/resources/lecture-notes/), and [Seeing Theory](https://seeing-theory.brown.edu/basic-probability/index.html). The live-deck exercise follows [PokerStars’ home-game dealing guide](https://www.pokerstars.com/poker/learn/news/how-to-deal-a-poker-hand/).
