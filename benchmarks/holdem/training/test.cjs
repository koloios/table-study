'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {deck,exact}=require('../equity.cjs');
const {cases}=require('../spots.cjs');
const {key,sizes,generate,bundle,row}=require('./generate.cjs');

test('Equivalent hands stay together under suit renaming and card reordering',()=>{
  const a={hand:['J♥','Q♦'],board:['9♥','T♦','K♥']};
  const b={hand:['Q♠','J♣'],board:['K♣','9♣','T♠']};
  assert.equal(key(a),key(b));
  assert.notEqual(key(a),key({...b,board:['K♣','9♠','T♠']}));
});

test('All generated pairs are isolated, labelled from exact showdowns and unambiguous after rounding',()=>{
  const data=generate();
  const seen=new Set(Array.from(cases(),key));
  assert.deepEqual(JSON.parse(bundle(data)['manifest.json']),require('./manifest.json'));
  for(const [split,spots] of Object.entries(data)){
    assert.equal(spots.length,2*sizes[split]);
    for(let i=0;i<spots.length;i+=2){
      const [a,b]=spots.slice(i,i+2);
      const id=key(a);
      assert(!seen.has(id));
      seen.add(id);
      for(const field of ['hand','board','opponents','pot','reverse','change','street','pair'])
        assert.deepEqual(a[field],b[field]);
      assert.equal(a.pair,i/2);
      assert.equal(a.cost===b.cost,a.change==='range');
      assert.equal(a.weight===b.weight,a.change==='price');
      const cards=[...a.hand,...a.board,...a.opponents.flat()];
      assert.equal(new Set(cards).size,cards.length);
      assert(cards.every(c=>deck.includes(c)));
      assert(a.ev*b.ev<0);
      const [x,y]=a.opponents.map(o=>exact(a.hand,a.board,o));
      assert.equal(x.total,{flop:990,turn:44,river:1}[a.street]);
      for(const s of [a,b]){
        assert(s.weight>0&&s.weight<1);
        assert(Number.isInteger(s.cost)&&s.cost>=2&&s.pot/2-s.cost>=2);
        const equity=(s.weight*(2*x.wins+x.ties)+(1-s.weight)*(2*y.wins+y.ties))/(2*x.total);
        const ev=equity*s.pot-s.cost;
        assert(Math.abs(ev-s.ev)<1e-10);
        const margin=Math.abs(ev)/s.pot;
        assert(split==='close'?margin>=0.003-1e-12&&margin<0.025+1e-12:margin>=0.025-1e-12);
        const prompt=row(s);
        assert.deepEqual(Object.keys(prompt),['state','questions','expected']);
        assert.deepEqual(Object.keys(prompt.questions.action.criteria),s.reverse?['Fold','Call']:['Call','Fold']);
        const [w1,w2,actual,required]=[...prompt.state.matchAll(/([\d.]+)%/g)].map(m=>Number(m[1]));
        assert(Math.abs(w1+w2-100)<1e-9&&Math.abs(w1/100-s.weight)<1e-9);
        assert.equal(Math.sign(actual-required),Math.sign(ev));
        assert.equal(prompt.expected.action,ev>0?'Call':'Fold');
      }
    }
  }
});
