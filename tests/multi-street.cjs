'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const lab=require('../benchmarks/holdem/equity.cjs');
const box=vm.createContext({});
for(const id of ['poker','card-notes','progress','multi-street']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',id+'.js'),'utf8'),box);
}
const M=vm.runInContext('MultiStreet',box);
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' vs '+b);

test('Independent ordered runouts reproduce the three flop decisions and every turn policy',()=>{
  for(const [i,d] of M.hands.entries()){
    const m=M.analyze(d),x=M.examples[i];
    assert.equal(m.turns.size,47);
    assert.equal(m.slots,360);
    assert.equal(new Set([...d.hero,...d.board,...d.range[x.seat],x.turn,x.river]).size,9);
    assert(d.rates[x.seat]>0);
    assert.notEqual(x.turn,d.example);
    const pot=d.pot+2*d.bet,final=pot+2*d.jam;
    assert.equal(m.pot,pot);
    assert.equal(m.finalPot,final);
    // Iterate the two hidden hands separately. Merge payouts by observed
    // turn and action to avoid letting the decision see the hidden hand.
    let checks=0,total=0,paid=0,always=0;
    for(const [card,t] of m.turns){
      let call=0,jams=0;
      assert.equal(t.rows.length,d.range.filter(h=>!h.includes(card)).length);
      for(const [k,opp] of d.range.entries()){
        if(opp.includes(card))continue;
        const row=t.rows.find(r=>r.i===k);
        const known=[...d.hero,...opp,...d.board,card];
        const left=lab.deck.filter(c=>!known.includes(c));
        assert.equal(left.length,44);
        const wins=[],ties=[];
        for(const river of left){
          const board=[...d.board,card,river];
          const delta=lab.score([...d.hero,...board])-lab.score([...opp,...board]);
          if(delta>0)wins.push(river);
          if(delta===0)ties.push(river);
          const share=delta>0?1:delta===0?0.5:0;
          checks+=(4-d.rates[k])*share*pot;
          call+=d.rates[k]*(share*final-d.jam);
          jams+=d.rates[k];
          total+=4;
        }
        assert.deepEqual([...row.wins],wins);
        assert.deepEqual([...row.ties],ties);
      }
      near(t.ev,call/jams);
      near(t.breakEven,d.jam/final);
      assert.equal(t.play,call>0?'call':'fold');
      paid+=Math.max(0,call);
      always+=call;
    }
    assert.equal(total,360*44);
    near(m.free,checks/total);
    near(m.paid,paid/total);
    near(m.ev,(checks+paid)/total-d.bet);
    near(m.always,(checks+always)/total-d.bet);
    assert(m.ev>m.always);
    assert(Math.abs(m.ev)>1);
    assert.equal(m.play,['call','call','fold'][i]);
    const plan=m.turns.get(d.example),actual=m.turns.get(x.turn);
    assert.equal(plan.play,['call','call','fold'][i]);
    assert.equal(actual.play,['fold','call','call'][i]);
    assert.equal(actual.read,['0','0','1'][i]);
    if(i===1){
      assert.equal(actual.rows.length,1);
      assert(!actual.rows[0].wins.includes(x.river));
    }else{
      assert.equal(actual.rows.length,2);
      assert.notEqual(actual.uniform>actual.breakEven,actual.ev>0);
      assert(actual.rows[x.seat].wins.includes(x.river));
    }
    const answers=[{play:m.play},{price:'final',play:plan.play},{read:actual.read,play:actual.play}];
    assert(M.score(i,answers).every(Boolean));
    answers[1].price='faced';
    answers[2].read='equal';
    assert.deepEqual([...M.score(i,answers)],[true,false,true,false,true]);
  }
});

test('Saved checkpoints permit only valid committed answers and completed reviews',()=>{
  const answers=[];
  for(let at=0;at<=12;at++){
    assert(M.valid({at,answers}));
    assert.equal(M.valid({at,answers,read:'equal'}),at%4===2);
    assert(!M.valid({at,answers,read:'none'}));
    assert(!M.valid({at,answers:[...answers,null]}));
    if(at===12||at%4===3){
      assert(!M.valid({at,answers:[...answers,{play:'call'}]}));
      continue;
    }
    const pick=[{play:'fold'},{play:'call',price:'final'},{play:'fold',read:'0'}][at%4];
    assert(!M.valid({at,answers:[...answers,{...pick,play:'bet'}]}));
    assert(!M.valid({at,answers:[...answers,{...pick,price:'constructor',read:'__proto__',play:at%4?'call':'bad'}]}));
    answers.push(pick);
    assert(!M.valid({at,answers,read:'1'}));
    assert(M.valid({at,answers}));
    assert(!M.valid({at,answers:[...answers,pick]}));
  }
  for(const at of [-1,1.5,13,null])assert(!M.valid({at,answers}));
  assert(!M.valid({at:12,answers:[]}));
  assert(!M.valid(null));
});
