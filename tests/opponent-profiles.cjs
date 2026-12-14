'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=file=>readFileSync(path.join(__dirname,'../assets',file+'.js'),'utf8');
const context=vm.createContext({});
for(const file of ['poker','heads-up','river-samples','board-samples','river-forecast'])vm.runInContext(source(file),context);
const {engine,forecast,samples}=vm.runInContext('({engine:HeadsUp,forecast:RiverForecast,samples:RiverSamples})',context);
const ids=Object.keys(engine.profiles);
function random(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
function river(stacks=[100,100],button=0){
  const game=engine.create({stacks,button,rng:random(99)});
  game.act({type:'raise',to:6});
  game.act({type:'call'});
  for(let i=0;i<4+(button===0?1:0);i++)game.act({type:'check'});
  return game.view(0);
}

test('The policies really differ at the same price, with the same cards and samples',()=>{
  // Use controlled shares through a scoring fixture, keeping the real policy logic.
  const deck=Array.from({length:52},(_,i)=>String(i));
  let wins=0,trial=0;
  const fixture=require('../assets/heads-up.js')({deck,best:cards=>({score:cards[0]==='0'?Number(trial++<wins):0.5})});
  const v={seat:0,actor:0,hand:['0','1'],board:deck.slice(2,7),committed:[0,0],stacks:[100,100],
    legal:{minRaiseTo:2,maxRaiseTo:100,toCall:0,potIfCalled:24}};
  const decisions=(w,cost=0)=>ids.map(id=>{
    wins=w;trial=0;
    const view={...v,legal:{...v.legal,toCall:cost},get opponentHand(){throw Error('Hidden hand accessed');}};
    const move=fixture.chooseAction(view,random(12),id);
    return move.to??move.type;
  });
  assert.deepEqual(ids,['mira','ivo','sol','nia']);
  assert.deepEqual(decisions(19,6),['fold','fold','call','fold']);
  assert.deepEqual(decisions(26,6),['call','fold','call','call']);
  assert.deepEqual(decisions(14),['check','check','check',18]);
  assert.deepEqual(decisions(62),['check','check','check',18]);
  assert.deepEqual(decisions(90),[12,12,8,18]);
  assert.throws(()=>fixture.chooseAction(v,random(12),'toString'),/Unknown opponent/);
  assert.equal(fixture.policySamples,96);
});

test('Review uses public actions and board only and declines unsupported bets or thin samples',()=>{
  const v=river();
  const hidden={...v};
  for(const field of ['hand','opponentHand','result','deck','action','deckSeed'])
    Object.defineProperty(hidden,field,{get(){throw Error('Read '+field);}});
  for(const id of ids){
    const r=forecast.review(id,hidden,6);
    assert.equal(r.key,'quiet-checked');
    assert.equal(r.breakEven,1/3);
    assert.equal(r.rate,r.folds/r.total);
    assert(r.low<=r.rate&&r.high>=r.rate);
    assert.deepEqual(r,forecast.review(id,v,6));
    assert.equal(forecast.review(id,river([10,190]),5),null);
    assert.equal(forecast.review(id,river([9,191]),3),null);
    assert(forecast.review(id,river([10,190]),4));
    for(const size of [null,0,1,3.5,19,98])assert.equal(forecast.review(id,v,size),null);
    for(const changes of [{street:'turn'},{actor:null},{committed:[0,2]},{bigBlind:4},{seat:1},
      {stacks:[59,59],pot:82},{stacks:[80,80],pot:40}]){
      assert.equal(forecast.review(id,{...v,...changes},2),null);
    }
  }
  assert.equal(forecast.review('constructor',v,6),null);
  const append=move=>({...v,history:[...v.history.slice(0,-1),{seat:1,...move},v.history.at(-1)]});
  const turn=append({street:'turn',type:'bet'});
  assert.equal(forecast.group(turn,6),'turn-checked');
  assert(forecast.review('mira',turn,6).rate<forecast.review('mira',v,6).rate);
  assert.equal(forecast.group(river([100,100],1),6),'preflop');
  assert.equal(forecast.review('sol',append({street:'preflop',type:'raise'}),6),null);
  assert(forecast.review('ivo',v,6).rate>forecast.review('mira',v,6).rate);
  assert(forecast.review('sol',v,6).rate<forecast.review('mira',v,6).rate);
});

test('All generated distributions respect policy thresholds and ties, with monotone folds',()=>{
  assert.deepEqual(Object.keys(samples),ids);
  for(const id of ids){
    assert.equal(Object.keys(samples[id]).length,10);
    for(const row of Object.values(samples[id])){
      assert.equal(row.length,engine.policySamples+1);
      assert(row.every(n=>Number.isSafeInteger(n)&&n>=0));
      let last=0;
      for(let bet=2;bet<=30;bet++){
        const r=forecast.estimate(engine,id,row,20,bet);
        if(row.reduce((a,b)=>a+b)<250){assert.equal(r,null);continue;}
        assert(r.rate>=last&&r.rate<=1);
        last=r.rate;
      }
    }
  }
  const row=Array(97).fill(0);
  row[47]=100;row[48]=150;
  const estimate=forecast.estimate(engine,'mira',row,12,6);
  assert.equal(estimate.folds,100);
  assert.equal(estimate.total,250);
  assert(Math.abs(estimate.low-0.3412)<0.001);
  assert(Math.abs(estimate.high-0.4618)<0.001);
});

test('River matching recognizes the public kicker, river pair, trips, fallback and unsupported boards',()=>{
  const v=river(), board=['Q♦','K♣','Q♥','K♠','2♣'];
  const read=(board,id='mira')=>forecast.review(id,{...v,board},6);
  const low=read(board),high=read([...board.slice(0,4),'A♣']);
  assert.equal(low.board.id,'two-low');
  assert.equal(high.board.id,'two-A');
  assert.equal(low.baseline,high.baseline);
  assert(low.matched&&high.matched&&low.rate>high.rate);
  assert.equal(high.rate,read(['K♦','Q♥','Q♠','K♥','A♦']).rate);
  assert.equal(read(['Q♦','6♣','K♠','2♥','Q♣']).board.id,'riverPair');
  assert.equal(read(['Q♦','6♣','K♠','Q♣','2♥']).board.id,'pair');
  assert.equal(read(['Q♦','6♣','Q♠','Q♣','2♥']).board.id,'trips');
  for(const cards of [['T♥','J♥','Q♥','K♥','A♥'],['A♥','2♣','3♠','4♥','5♦'],
    ['K♥','K♣','K♠','K♦','2♥'],['2♠','4♠','7♠','T♠','Q♠'],
    ['Q♥','Q♥','K♠','K♣','2♥'],['X♦'],[],null])assert.equal(read(cards),null);
  const history=[...v.history.slice(0,-1),{seat:1,street:'turn',type:'bet'},v.history.at(-1)];
  const sparse=forecast.review('ivo',{...v,history,board},6);
  assert.equal(sparse.matched,false);
  assert.equal(sparse.rate,sparse.baseline);
  for(const [id,lines] of Object.entries(vm.runInContext('BoardSamples',context))){
    for(const [group,types] of Object.entries(lines)){
      assert(samples[id][group]);
      for(const [name,row] of Object.entries(types)){
        assert.match(name,/^(high|pair|riverPair|trips|two-(low|middle|Q|K|A))$/);
        assert.equal(row.length,97);
        assert(row.every(n=>Number.isSafeInteger(n)&&n>=0));
        assert(row.reduce((a,b)=>a+b)>=250);
      }
    }
  }
});

test('Every teaching hand has legal examples, correct chip comparisons and a single best answer',()=>{
  for(const file of ['card-notes','opponent-lessons'])vm.runInContext(source(file),context);
  const {lesson,poker}=vm.runInContext('({lesson:OpponentLessons,poker:Poker})',context);
  assert.equal(lesson.steps.length,11);
  const expected=['bet','check','bet','check','fold','call','you','tie','check','fold','bet'];
  lesson.steps.forEach((d,i)=>{
    const r=lesson.analyze(d);
    const known=[...d.board,...d.hero,...(d.other||[]),...(d.worse||[]),...(d.better||[])];
    assert.equal(new Set(known).size,known.length);
    assert(known.every(c=>poker.deck.includes(c)));
    assert.equal(r.answer,expected[i]);
    const score=hand=>poker.best([...d.board,...hand]).score;
    if(d.worse){
      assert(score(d.worse)<score(d.hero));
      assert(score(d.better)>score(d.hero));
    }
    if(r.forecast){
      assert(r.forecast.matched);
      assert.equal(r.forecast.breakEven,d.bet/(d.pot+d.bet));
    }
    if(d.kind==='bluff'){
      const f=r.forecast;
      assert(Math.abs((d.pot*f.folds-d.bet*(f.total-f.folds))/f.total-r.gain)<1e-10);
      assert(f.low>f.breakEven||f.high<f.breakEven);
    }
    if(d.kind==='value'){
      const check=(10-d.strong)*d.pot;
      const bet=d.weak*(d.pot+d.bet)+(10-d.strong-d.weak)*d.pot-d.strong*d.bet;
      assert.equal(r.gain,(bet-check)/10);
    }
    if(d.kind==='catch'){
      const total=d.bluffs*(d.pot+d.bet)-(10-d.bluffs)*d.bet;
      assert(Math.abs(total/10-r.gain)<1e-10);
    }
  });
});

test('A broken save or unavailable storage cannot skip the lesson or block an answer',()=>{
  for(const blocked of [false,true]){
    let raw=JSON.stringify({at:11,answers:['constructor']});
    const box=vm.createContext({document:{},localStorage:{
      getItem(){if(blocked)throw Error('Storage disabled');return raw;},
      setItem(key,value){if(blocked)throw Error('Storage disabled');raw=value;}
    }});
    for(const file of ['poker','heads-up','river-samples','board-samples','river-forecast','card-notes','progress','opponent-lessons'])
      vm.runInContext(source(file),box);
    const lesson=vm.runInContext('OpponentLessons',box);
    const root={querySelector:()=>({focus(){}})};
    const click=dataset=>root.onclick({target:{closest:()=>({dataset})}});
    assert.equal(lesson.status(),'new');
    lesson.mount(root,()=> '');
    assert.match(root.innerHTML,/Decision 1 of 11/);
    click({at:'11'});
    click({choice:'fold'});
    assert.equal(lesson.status(),'new');
    click({choice:'check'});
    assert.equal(lesson.status(),'resume');
    click({choice:'bet'});
    assert.match(root.innerHTML,/You chose <strong>Check/);
    click({at:'1'});
    assert.match(root.innerHTML,/Decision 2 of 11/);
    lesson.mount(root,()=>'');
    assert.match(root.innerHTML,/Decision 2 of 11/);
    if(blocked)assert.match(root.innerHTML,/until reload/);
  }
});
