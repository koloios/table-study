'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const files=['poker','card-notes','heads-up','river-samples','board-samples','river-forecast','progress','opponent-lessons','adaptive-practice'];
const scripts=files.map(id=>new vm.Script(readFileSync(path.join(__dirname,'../assets',id+'.js'),'utf8'),{filename:id}));
function setup(localStorage){
  const box=vm.createContext({document:{},localStorage});
  for(const script of scripts)script.runInContext(box);
  return vm.runInContext('({A:AdaptivePractice,L:OpponentLessons,P:Poker})',box);
}
const skills=['bluff','value','catch','kicker'];
const {A,L,P}=setup();
const pickFor=(d,mark)=>{
  const best=L.analyze(d).answer;
  return {pick:mark==='miss'?L.options(d.kind).find(a=>a!==best):best,help:mark==='hint'};
};
const grade=(state,mark)=>{
  const d=A.plan(state)[state.answers.length];
  state.answers.push(pickFor(d,mark));
  state.at++;
};
test('Every rotation uses legal cards, the quoted price and one unambiguous answer',()=>{
  const variants=new Set();
  for(const kind of skills){
    const choices=new Set();
    for(let round=0;round<32;round++){
      const d=A.deal(kind,round);
      variants.add(JSON.stringify(d));
      const seen=[...d.hero,...d.board,...(d.other||[]),...(d.worse||[]),...(d.better||[])];
      assert.equal(seen.length,new Set(seen).size,JSON.stringify(d));
      assert(seen.every(card=>P.deck.includes(card)));
      const hand=h=>P.best([...d.board,...h]);
      const r=L.analyze(d);
      choices.add(r.answer);
      if(kind==='kicker'){
        assert.equal(hand(d.hero).category,'two pair');
        assert.equal(hand(d.other).category,'two pair');
        const kicker=h=>Math.max(...[...h,d.board[4]].map(c=>'23456789TJQKA'.indexOf(c[0])));
        const delta=kicker(d.hero)-kicker(d.other);
        assert.equal(r.answer,delta===0?'tie':delta>0?'you':'them');
        continue;
      }
      let expected;
      if(kind==='bluff'){
        assert.equal(hand(d.hero).category,'high card');
        const f=r.forecast;
        assert.equal(f.matched,true);
        assert.equal(f.key,d.called?'call-checked':d.first?'quiet':'quiet-checked');
        assert.equal(f.breakEven,d.bet/(d.pot+d.bet));
        assert(f.low>f.breakEven||f.high<f.breakEven);
        expected=(d.pot*f.folds-d.bet*(f.total-f.folds))/f.total;
      }else{
        assert.equal(hand(d.hero).category,'one pair');
        assert(hand(d.worse).score<hand(d.hero).score);
        assert(hand(d.better).score>hand(d.hero).score);
        if(kind==='value'){
          assert(d.weak+d.strong<10);
          const check=(10-d.strong)*d.pot;
          const bet=d.weak*(d.pot+d.bet)+(10-d.strong-d.weak)*d.pot-d.strong*d.bet;
          expected=(bet-check)/10;
        }else expected=(d.bluffs*(d.pot+d.bet)-(10-d.bluffs)*d.bet)/10;
      }
      assert(Math.abs(expected)>0.01);
      assert(Math.abs(expected-r.gain)<1e-9);
      assert.equal(r.answer,kind==='catch'?(expected>0?'call':'fold'):(expected>0?'bet':'check'));
    }
    assert.deepEqual(choices,new Set(L.options(kind)));
  }
  assert.equal(variants.size,128);
});

test('All 81 patterns of misses, hints and independent answers schedule two distinct fresh follow-ups',()=>{
  for(let pattern=0;pattern<81;pattern++){
    const s=A.start(null,[]);
    const marks=skills.map((_,i)=>['miss','hint','clear'][Math.floor(pattern/3**i)%3]);
    marks.forEach(m=>grade(s,m));
    const hands=Array.from(A.plan(s));
    assert.equal(new Set(hands.slice(0,4).map(d=>d.id)).size,4);
    assert.equal(new Set(hands.slice(0,4).map(d=>d.kind)).size,4);
    assert.equal(new Set(hands.map(d=>d.board.join(''))).size,6);
    const order=['miss','hint','clear'];
    const follow=hands.slice(4);
    assert.deepEqual(follow.map(d=>d.mark),marks.slice().sort((a,b)=>order.indexOf(a)-order.indexOf(b)).slice(0,2));
    assert.notEqual(follow[0].kind,follow[1].kind);
    for(const d of follow){
      const prior=hands[d.from];
      assert.equal(prior.kind,d.kind);
      assert.notEqual(prior.id,d.id);
      assert.notDeepEqual(prior.board,d.board);
    }
    grade(s,'clear');
    grade(s,'miss');
    assert(A.valid(s));
    const next=A.start(s,[]);
    assert.equal(next.prior[skills.indexOf(follow[0].kind)],'clear');
    assert.equal(next.prior[skills.indexOf(follow[1].kind)],'miss');
    assert.equal(next.prior[skills.indexOf(A.plan(next)[0].kind)],'miss');
  }
});

test('Unit errors guide a new session once, fresh errors carry forward, and ties rotate',()=>{
  const attempts=[{kind:'value',correct:true},{kind:'catch',correct:false}];
  let s=A.start(null,attempts);
  assert.equal(A.plan(s)[0].kind,'catch');
  for(let i=0;i<6;i++)grade(s,'clear');
  const same=A.start(s,attempts);
  assert(same.prior.every(m=>m==='clear'));
  const changed=A.start(s,[...attempts,{kind:'kicker',correct:false}]);
  assert.equal(A.plan(changed)[0].kind,'kicker');
  const first=new Set();
  s=same;
  for(let i=0;i<32;i++){
    const hands=A.plan(s);
    first.add(hands[0].kind);
    assert.equal(new Set(Array.from(hands,d=>d.id)).size,4);
    for(let k=0;k<6;k++)grade(s,'clear');
    assert.equal(new Set(Array.from(A.plan(s),d=>d.board.join(''))).size,6);
    s=A.start(s,attempts);
  }
  assert.equal(first.size,4);
});

test('Malformed data cannot skip a hand and unavailable storage retains first choices in memory',()=>{
  const key='table-study.adaptive-river.v1';
  const raw=new Map([[key,JSON.stringify({at:6,answers:[]})]]);
  const localStorage={getItem:k=>raw.get(k)??null,setItem(){throw Error('Quota');}};
  const {A}=setup(localStorage);
  assert.equal(A.status(),'new');
  const root={querySelector:()=>({focus(){}})};
  const click=dataset=>root.onclick({target:{closest:()=>({dataset})}});
  A.mount(root,()=> '');
  click({session:'next'});
  click({pick:'constructor'});
  assert.equal(A.status(),'new');
  click({session:'hint'});
  click({pick:'bet'});
  click({pick:'check'});
  assert.match(root.innerHTML,/Correct with a hint/);
  assert.match(root.innerHTML,/until you reload/);
  click({session:'next'});
  A.mount(root,()=> '');
  assert.match(root.innerHTML,/Hand 2 of 6/);
  const blank=A.start(null,[]);
  for(const invalid of [{prior:['miss']},{at:-1},{round:-1},{seen:300},{answers:[{pick:'call',help:true}]},
    {hint:true,answers:[{pick:'bet',help:true}]},{answers:[null]}]){
    assert.equal(A.valid({...blank,...invalid}),false);
  }
});
