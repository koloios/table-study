'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {score,exact,deck}=require('../benchmarks/holdem/equity.cjs');
const box=vm.createContext({});
for(const name of ['poker','card-notes','heads-up','hand-check']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',name+'.js'),'utf8'),box);
}
const H=vm.runInContext('HandCheck',box);
const view=(args={})=>({street:'preflop',hand:['A♠','4♥'],board:[],pot:3,stacks:[99,98],
  legal:{toCall:1,potIfCalled:4},button:0,...args});
const decision=args=>({view:view(args)});
const question=(d,k)=>H.plan([d]).find(q=>q.kind===k);
const answer=q=>q.choices[q.answer];
const check=(q,ratio)=>{
  assert.equal(new Set(q.choices).size,3);
  assert(q.explain.includes(answer(q)));
  assert(Math.abs(parseFloat(answer(q))-ratio*100)<0.050001);
};
const flop={street:'flop',board:['Q♦','K♣','2♥'],pot:18,legal:{toCall:6,potIfCalled:24}};
const turn={...flop,street:'turn',board:[...flop.board,'Q♥'],pot:12,legal:{toCall:0}};
const river={...turn,street:'river',board:[...turn.board,'K♠']};
const opening={...decision({...river,stacks:[94,94]}),bet:6};
const cards=html=>Array.from(html.matchAll(/>(10|[2-9AKQJ])([♥♠♦♣])<\/span>/g),m=>(m[1]==='10'?'T':m[1])+m[2]);

test('Every legal call price and effective opening risk stays distinguishable through 200 chips',()=>{
  for(let p=4;p<=200;p+=2)for(let c=1;c<p/2;c++){
    check(question(decision({pot:p-c,legal:{toCall:c,potIfCalled:p}}),'price'),c/p);
    const pot=p-2*c;
    check(question({view:view({...river,pot,stacks:[c,c]}),bet:c},'bluff'),c/(pot+c));
  }
  const short=question(decision({pot:130,legal:{toCall:10,potIfCalled:80},stacks:[10,60]}),'price');
  assert.match(short.explain,/130 − 60 \+ 10 = 80/);
  check(short,0.125);
  check(question({view:view({...river,stacks:[170,18]}),bet:50},'bluff'),18/30);
});

test('Flop questions count only guaranteed cards, handle blockers, and never assume an opening check ends betting',()=>{
  for(const [board,n] of [[flop.board,3],[['A♥','3♦','5♣'],2],[['A♥','A♣','5♣'],1]]){
    check(question(decision({...flop,board}),'horizon'),n/47);
    for(const stacks of [[6,100],[20,0],[6,0]]){
      check(question(decision({...flop,board,stacks}),'horizon'),1-(47-n)*(46-n)/(47*46));
    }
  }
  assert(!question(decision({...flop,legal:{toCall:0},button:1}),'horizon'));
  assert(!question(decision({...flop,board:['A♥','A♣','A♦']}),'horizon'));
  assert.equal(H.plan([]).length,0);
});

test('A frozen plan prefers due concepts, uses no hidden or future cards, and reproduces on reload',()=>{
  const ds=[decision(),decision({...flop,legal:{toCall:0}}),decision(turn),opening];
  const plan=H.plan(ds);
  const kinds=items=>Array.from(items,q=>q.kind);
  assert.deepEqual(kinds(plan),['price','outs','bluff']);
  assert.deepEqual(kinds(H.plan(ds,['horizon','outs'])),['price','horizon','outs']);
  assert.deepEqual(H.plan(ds,kinds(plan)),plan);
  for(const d of ds){
    for(const key of ['opponentHand','result','deckSeed','burn'])Object.defineProperty(d.view,key,{get(){throw Error(key);}});
    d.estimate={equity:1};d.prediction='fold';
  }
  assert.deepEqual(H.plan(ds),plan);
  assert.deepEqual(question(ds[2],'outs').prompt,plan[1].prompt);
  assert.deepEqual(H.plan(ds.slice(0,3)).find(q=>q.kind==='outs').choices,plan[1].choices);
});

test('An independent evaluator agrees with the winning card, all 44 rivers and hypothetical calling ranges',()=>{
  const outcomes=new Set();
  let examples=0,seed=47;
  for(let i=0;i<50;i++){
    const pool=deck.slice();
    const take=()=>pool.splice((seed=(Math.imul(1664525,seed)+1013904223)>>>0)%pool.length,1)[0];
    const hand=[take(),take()],board=[take(),take(),take(),take()];
    const q=question(decision({...turn,hand,board}),'outs');
    if(q){
      examples++;
      const opp=cards(q.prompt),{wins,ties}=exact(hand,board,opp);
      assert(q.explain.includes(wins+' wins ÷ 44'));
      assert(q.explain.includes(ties+' splits'));
      for(const card of q.choices){
        assert.equal(new Set([...board,...hand,...opp,card]).size,9);
        assert.equal(score([...hand,...board,card])>score([...opp,...board,card]),answer(q)===card);
      }
    }
    board.push(take());
    const c=i%2?6:5,p=12+2*c;
    const a=question(decision({...river,hand,board,pot:p-c,legal:{toCall:c,potIfCalled:p}}),'catch');
    if(!a)continue;
    const hands=cards(a.prompt);
    const n=Number(a.prompt.match(/(\d+) times in 10/)[1]);
    assert(score([...hands.slice(0,2),...board])<score([...hand,...board]));
    assert(score([...hands.slice(2),...board])>score([...hand,...board]));
    assert.equal(answer(a),n*p>10*c?'Call':n*p===10*c?'Break even':'Fold');
    outcomes.add(answer(a));
  }
  assert(examples>20);
  assert(outcomes.has('Call')&&outcomes.has('Fold'));
});

test('Only a strictly profitable worst-case river call warrants a fold warning, including a guaranteed split',()=>{
  const note=(board,hand,label='fold')=>H.certainFold({...decision({...river,board,hand,pot:18,legal:{toCall:6,potIfCalled:24}}),label});
  assert.match(note(['A♥','K♥','Q♥','J♥','T♥'],['4♣','4♦']),/24 ÷ 2 − 6 = 6/);
  assert.match(note(['A♥','K♥','Q♥','J♥','2♠'],['T♥','4♦']),/24 − 6 = 18/);
  assert.equal(note(['A♥','K♥','Q♥','J♥','2♠'],['9♥','4♦']),'');
  assert.equal(note(['A♥','K♥','Q♥','J♥','T♥'],['4♣','4♦'],'call 6'),'');
});

test('Paired checks shuffle by hand and skill, independently of other questions and the game RNG',()=>{
  const isolated=vm.createContext({});
  for(const name of ['poker','card-notes','heads-up','hand-check']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',name+'.js'),'utf8'),isolated);
  }
  const checks=vm.runInContext('Math.random=()=>{throw Error("game RNG")}; HandCheck',isolated);
  for(const street of [flop,{...flop,street:'river',board:['9♠','K♣','3♥','8♠','T♦']}]){
    const ds=[decision(street)],pairs=new Set(),orders=[new Set(),new Set()];
    const expected=checks.plan(ds).map(answer);
    assert.equal(expected.length,2);
    for(let n=0;n<120;n++){
      const options={id:'hand-'+n};
      const qs=checks.plan(ds,[],options);
      const restored=checks.plan(ds,[qs[1].kind],options);
      assert.deepEqual(qs.map(answer),expected);
      for(const [i,q] of qs.entries()){
        assert.deepEqual(restored.find(item=>item.kind===q.kind),q);
        orders[i].add(q.choices.join('|'));
      }
      pairs.add(qs.map(q=>q.answer).join(','));
    }
    assert.equal(pairs.size,9);
    assert.deepEqual(orders.map(set=>set.size),[6,6]);
  }
});
