'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const records=new Map();
const sessionStorage={getItem:key=>records.get(key)??null,setItem:(key,v)=>records.set(key,v),removeItem:key=>records.delete(key)};
function openTable(betStreet='turn',configure){
  const events={};
  const root={innerHTML:'',isConnected:true,addEventListener:(k,fn)=>events[k]=fn,querySelector:()=>({focus(){}})};
  const app={querySelector:()=>root};
  let timer;
  const box=vm.createContext({document:{},sessionStorage,betStreet,setTimeout:fn=>timer=fn,clearTimeout:()=>{timer=null;}});
  for(const file of ['poker','heads-up','river-samples','board-samples','river-forecast','flop-lesson', 'lessons','practice','card-notes','progress','opponent-lessons','adaptive-practice','draw-practice','multi-street','training-plan','dashboard','skill-review','hand-check','practice-table']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',file+'.js'),'utf8'),box);
  }
  // Keep this test on a supported board. The real engine processes every move.
  vm.runInContext('Math.random=()=>1015568748/4294967296',box);
  vm.runInContext("HeadsUp.chooseAction = v => v.street===betStreet ? {type:'raise',to:v.legal.minRaiseTo} : {type:v.legal.canCheck?'check':'call'}",box);
  if(configure)configure(vm.runInContext('({HeadsUp,Poker,createHeadsUpEngine})',box));
  const mount=vm.runInContext('PracticeTable.mount',box);
  mount(app,'table',code=>'<i>'+code+'</i>');
  function click(dataset){events.click({target:{closest:()=>({dataset})}});}
  function bet(chips){events.submit({preventDefault(){},target:{matches:()=>true,reportValidity:()=>true,elements:{amount:{valueAsNumber:chips}}}});}
  function opponent(){assert(timer);const fn=timer;timer=null;fn();}
  function select(index){events.change({target:{matches:s=>s==='[data-review]',value:String(index)}});}
  return {root,click,bet,opponent,select,engine:vm.runInContext('HeadsUp',box)};
}
let page=openTable();
page.click({move:'call'});page.opponent();page.opponent(); // preflop and flop checks
page.click({move:'check'});page.opponent(); // Mira bets on the turn
assert.match(page.root.innerHTML,/Your turn/);
page.click({move:'fold'});
page.click({ui:'review'});
const review=page.root.innerHTML;
assert.match(review,/Hand 1 · Turn/);
assert.match(review,/Two face-down cards/);
assert.match(review,/data-drill="price"/);
assert.match(review,/data-drill="outs"/);
for(const skill of ['price','outs']){
  page.click({drill:skill});
  const exercise=page.root.innerHTML;
  assert.match(exercise,/From hand 1 · Decision 3/);
  assert.match(exercise,/Fresh exercise · Exposed hands/);
  assert.doesNotMatch(exercise,/You chose/);
  const answer=exercise.match(/data-response="([^"]+)"/)[1];
  page.click({response:answer});
  const graded=page.root.innerHTML;
  assert(graded.includes('You chose '+answer));
  page=openTable(); // A full reload replays the hand, exercise, and response.
  assert.equal(page.root.innerHTML,graded);
  page.click({ui:'return-review'});
  assert.equal(page.root.innerHTML,review);
}
page.click({ui:'back'});
page.click({ui:'next'});
assert.match(page.root.innerHTML,/Hand 2/);
assert.equal(records.size,0);

// On hand two the learner is the big blind. Mira's last action can belong
// to a completed street, even though it is still the latest history entry.
page.opponent(); // Mira limps, the big blind has the option.
assert.match(page.root.innerHTML,/<h2>Your turn<\/h2><p>Mira called 1\./);
page.click({move:'check'});
assert.match(page.root.innerHTML,/The flop is dealt\. You act first\./);
page.bet(2); page.opponent();
assert.match(page.root.innerHTML,/The turn is dealt\. You act first\./);
assert.doesNotMatch(page.root.innerHTML,/<h2>Your turn<\/h2><p>Mira called 2\./);

function reachRiver(betStreet) {
  const page = openTable(betStreet);
  page.click({move:'call'}); page.opponent(); page.opponent(); // Reach the flop.
  page.click({move:'check'}); page.opponent(); // Turn.
  page.click({move:'check'}); page.opponent(); // River.
  return page;
}

page = reachRiver('river');
page.click({move:'call'}); // Reach showdown, then return to the decision with Mira's cards hidden.
page.click({ui:'review'});
assert.match(page.root.innerHTML, /Hand 1 · River/);
assert.match(page.root.innerHTML, /Two face-down cards/);
assert.match(page.root.innerHTML, /data-prediction="fold"/);
assert.doesNotMatch(page.root.innerHTML, /Call value =|% equity|Your prediction was|at the cutoff is/);
page.click({prediction:'fold'});
const answered = page.root.innerHTML;
assert.match(answered, /Your prediction was “Fold”/);
assert.match(answered, /÷ 990 hands/);
assert.match(answered, /Strongest quarter, including cutoff ties/);
assert.match(answered, /One possible hand at the cutoff/);
assert.match(answered, /Two face-down cards/);
assert.doesNotMatch(answered, /data-prediction=|Mira showed/);
page.select(1);
assert.doesNotMatch(page.root.innerHTML, /Your prediction was|stronger range/);
page = openTable('river');
page.select(3);
assert.equal(page.root.innerHTML, answered);
page.click({ui:'back'});
page.click({ui:'next'});
assert.equal(records.size,0);

page = reachRiver(null);
page.click({move:'check'});
page.click({ui:'review'});
assert.match(page.root.innerHTML, /Checking costs 0 chips/);
assert.doesNotMatch(page.root.innerHTML, /data-prediction=|stronger range|Folding earns/);

// On four aces the opponent's kicker alone decides. Four kings beat our queen,
// three unseen queens tie, and no stronger holdings are blocked by the exposed deuce.
const view = {hand:['Q♥','3♠'],board:['A♥','A♠','A♣','A♦','2♥']};
const ranges = page.engine.riverRangeComparison(view);
const counts = range => [range.wins, range.ties, range.losses, range.samples];
assert.deepEqual(counts(ranges.uniform), [703,117,170,990]);
assert.deepEqual(counts(ranges.strongest), [0,117,170,287]);
assert.equal(ranges.uniform.equity, (703+117/2)/990);
assert.equal(ranges.strongest.equity, (117/2)/287);
assert(ranges.uniform.equity > 0.25 && ranges.strongest.equity < 0.25);
assert(ranges.example.cards.some(c=>c[0]==='Q'));
assert(ranges.example.cards.every(c=>![...view.hand,...view.board].includes(c)));
assert.deepEqual(page.engine.riverRangeComparison({...view,opponentHand:['K♦','K♣'],result:{winner:1}}),ranges);
const boardPlays = page.engine.riverRangeComparison({hand:['2♠','3♠'],board:['A♦','K♦','Q♦','J♦','T♦']});
assert.deepEqual(counts(boardPlays.strongest), [0,990,0,990]);
assert.equal(boardPlays.strongest.equity,0.5);

// Same pre-action state, three different replies. The estimate and the
// decision-time view must be independent of the actual response.
records.clear();
page=reachRiver(null);
page.bet(2);
assert.doesNotMatch(page.root.innerHTML,/fold-review|Compare bet sizes/);
page.opponent();
page.click({ui:'forecast'});
const key='table-study.completed-table.v1';
const saved=JSON.parse(records.get(key));
assert.equal(saved.replay.profile,'mira');
const riverBet=page.root.innerHTML;
assert.match(riverBet,/How often would Mira fold/);
assert.match(riverBet,/2 ÷ \(4 \+ 2\) ≈ 33.3%/);
assert.match(riverBet,/Two face-down cards/);
assert.doesNotMatch(riverBet,/data-prediction|Mira showed/);
function replayWith(profile,moves){
  const prior=JSON.parse(JSON.stringify(saved));
  prior.replay.profile=profile;
  prior.replay.moves.splice(-1,1,...moves);
  records.set(key,JSON.stringify(prior));
  return openTable(null);
}
assert.equal(replayWith(undefined,[{type:'fold'}]).root.innerHTML,riverBet);
page=replayWith('mira',[{type:'raise',to:4},{type:'call'}]);
const forecastText=html=>html.match(/<section class="fold-review".*?<\/section>/)[0];
assert.equal(forecastText(page.root.innerHTML),forecastText(riverBet));
page.select(4);
assert.match(page.root.innerHTML,/stronger range/);
assert.doesNotMatch(page.root.innerHTML,/fold-review/);
page.click({ui:'back'});
page.click({ui:'forecast'});
assert.equal(forecastText(page.root.innerHTML),forecastText(riverBet));
page=replayWith('ivo',[{type:'call'}]);
assert.match(page.root.innerHTML,/How often would Ivo fold/);
assert.notEqual(forecastText(page.root.innerHTML),forecastText(riverBet));
page.click({ui:'back'});
page.click({ui:'next'});
assert.match(page.root.innerHTML,/Hand 2/);
assert.match(page.root.innerHTML,/Ivo’s turn/);
page=replayWith('constructor',[{type:'fold'}]);
assert.match(page.root.innerHTML,/Your turn/);
assert.equal(records.size,0);
page=reachRiver(null);
page.bet(20);
page.opponent();
page.click({ui:'review'});
assert.match(page.root.innerHTML,/No fold estimate/);
assert.doesNotMatch(page.root.innerHTML,/fold-review/);

// Deal the audit example through the engine, including three burn cards.
// Only the deck order and the opponent's actions are scripted.
records.clear();
page=openTable('river',({HeadsUp,Poker,createHeadsUpEngine})=>{
  const order=['5♣','A♣','6♥','7♣','2♣','9♠','K♣','3♥','2♦','8♠','2♥','T♦'];
  const deck=Poker.deck.filter(c=>!order.includes(c)).concat(order.reverse());
  const engine=createHeadsUpEngine({...Poker,deck});
  HeadsUp.create=options=>engine.create({...options,rng:()=>0.999});
  HeadsUp.chooseAction=v=>v.street==='river'?{type:'raise',to:17}:{type:v.legal.canCheck?'check':'call'};
});
page.click({ui:'hint'});
page.click({ui:'math'});
page.bet(11);
page.opponent();
page.opponent();
assert.match(page.root.innerHTML,/Get a hint/);
assert.doesNotMatch(page.root.innerHTML,/simulated deals/);
page.click({move:'check'});page.opponent();
page.click({move:'check'});page.opponent();
page.click({ui:'hint'});
page.click({ui:'math'});
assert.match(page.root.innerHTML,/272 wins \+ ½ × 57 ties\) ÷ 990/);
assert.match(page.root.innerHTML,/-0.00202 chips<\/strong>. Folding earns 0. Folding earns more/);
assert.match(page.root.innerHTML,/Both percentages round to 30.4%. Before rounding, your share is just below/);
page.click({move:'call'});
assert.deepEqual(JSON.parse(records.get(key)).study.shown,[true,false,false,true]);
page.click({ui:'review'});
page.click({prediction:'fold'});
assert.match(page.root.innerHTML,/-0.00202 chips<\/strong>. Folding earns more/);
assert.match(page.root.innerHTML,/Both percentages round to 30.4%. Before rounding, your share is just below/);

// For a two-chip call into a final pot of eight, a half win either
// side of the exact threshold changes the sign by just 4/990 chips.
for(const [wins,ties,value,verdict] of [
  [247,0,'-0.00404','Folding earns more'],
  [247,1,'0.00','Both actions break even'],
  [248,0,'0.00404','Calling earns more']
]){
  records.clear();
  const table=reachRiver('river');
  const uniform={wins,ties,samples:990,equity:(wins+ties/2)/990};
  const compare=table.engine.riverRangeComparison;
  table.engine.riverEquity=()=>uniform;
  table.engine.riverRangeComparison=v=>({...compare(v),uniform});
  table.click({ui:'hint'});
  table.click({ui:'math'});
  const expected=value+' chips</strong>. ';
  assert(table.root.innerHTML.includes(expected+'Folding earns 0. '+verdict));
  table.click({move:'call'});
  table.click({ui:'review'});
  table.click({prediction:'fold'});
  assert(table.root.innerHTML.includes(expected+verdict));
}
console.log('Fresh drills, river range predictions, decision privacy and completed-hand replay passed.');
