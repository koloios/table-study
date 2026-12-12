'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const board=require('../assets/bridge-board.js');
const ctx=vm.createContext({BridgeBoard:board});
for(const file of ['card-notes','bridge-workshop','bridge-bidding']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/'+file+'.js'),'utf8'),ctx);
}
const B=vm.runInContext('BridgeBidding',ctx);
const render=state=>{
  const host={innerHTML:'',querySelectorAll:()=>[]};
  B.mount(host,state);
  return host.innerHTML;
};
const between=answers=>answers.flatMap((a,i)=>i?['next',a]:[a]);
const clubCount='mark:K♠ A♦ K♣ Q♣ J♣';
const opening=[clubCount,...between(['count','1♣','At least three clubs','5–3–3–2','1NT','Pass'])];
const nt=between(['24–26','2NT','3NT','Pass','3NT']);
const hearts='At least three hearts and 6–9 points';
const fit=between(['1♥',hearts,'Pass','South','1♥','4♥','South','2♠','North','1♥','Pass','South','1♣','1NT','South']);
const fixtures={open:opening,respond:nt,fit};
const finished=id=>B.resume(id,fixtures[id]);

test('Practice hands have 13 distinct cards, the stated points and shape, and no overlap with North',()=>{
  const expected={
    open:[[[13,'6322']],[[16,'5332']],[[3,'5332']]],
    respond:[[[9,'4333'],[15,'4333']],[[11,'4333'],[15,'4333']],[[15,'4333'],[9,'4333']],[[17,'4333'],[9,'4333']]],
    fit:[[[13,'5332'],[8,'4333']],[[19,'6322'],[8,'4333']],[[8,'4333'],[13,'5332']],[[7,'4432'],[14,'4432']],[[13,'4333'],[7,'4432']]]
  };
  for(const [id,examples] of Object.entries(expected)){
    const sections=B.review(finished(id)).split('<section>').slice(1);
    assert.equal(sections.length,examples.length);
    for(const [n,html] of sections.entries()){
      const hands=Array.from(html.matchAll(/<div class="bid-hand">(.+?)<p class="bid-total">/g),m=>
        Array.from(m[1].matchAll(/>(10|[2-9AKQJ])([♥♣♦♠])<\/span>/g),c=>c[1]+c[2]));
      assert.equal(hands.length,examples[n].length);
      assert.equal(new Set(hands.flat()).size,13*hands.length);
      for(const [i,hand] of hands.entries()){
        assert.equal(hand.length,13);
        const hcp=hand.reduce((total,c)=>total+({A:4,K:3,Q:2,J:1}[c[0]]||0),0);
        const count=suit=>hand.filter(c=>c.endsWith(suit)).length;
        const shape=Array.from('♣♦♥♠',count).sort((a,b)=>b-a).join('');
        assert.deepEqual([hcp,shape],examples[n][i],id+' hand '+(n+1));
        if(id==='respond' && hcp<=11)assert(Math.max(count('♥'),count('♠'))<=3);
        if(id==='fit'){
          assert.equal(count('♥'),[[5,3],[6,3],[3,2],[4,4],[3,4]][n][i]);
          if(n===2)assert.equal(count('♠'),[3,5][i]);
        }
      }
    }
  }
});

test('Count exact honors, flag stray cards even at the same total and retain only the current draft',()=>{
  let draft=['hint'];
  for(let i=0;i<100;i++)draft=B.append(draft,'mark:K♠ '+(i%2?'A♦':'8♠'));
  assert.deepEqual([...draft],['hint','mark:K♠ A♦']);
  const assisted=B.resume('open',[...draft,'count']);
  assert.equal(assisted.history[0].hint,true);
  assert.match(render(assisted),/Still to count/);
  const extra=B.resume('open',[clubCount+' 7♥','count']);
  assert.notEqual(extra.history[0].choice,extra.history[0].answer);
  assert.match(render(extra),/Worth zero/);
  assert.equal(B.resume('open',['mark:A♥']),null);
  assert.equal(B.resume('open',['mark:A♦ A♦']),null);
  assert.equal(B.resume('open',['count','count']),null);
  assert.equal(B.resume('respond',['mark:Q♠']),null);
  assert.equal(B.resume('fit',['<img>']),null);
});

test('The agreed lines end in the intended contract, with the right declarer and opening leader',()=>{
  const expected={
    respond:[['2NT','North','East'],['3NT','North','East'],['2NT','South','West'],['3NT','South','West']],
    fit:[['2♥','South','West'],['4♥','South','West'],['2♠','North','East'],['2♥','South','West'],['1NT','South','West']]
  };
  for(const [id,actions] of Object.entries(fixtures)){
    for(let i=0;i<=actions.length;i++){
      const s=B.resume(id,actions.slice(0,i));
      assert(s);
      const html=render(s);
      assert(!html.includes('actual hand'));
      assert.equal((html.match(/class="note-card/g)||[]).length,13);
    }
    const s=finished(id);
    assert(s.endDeal && s.revealed);
    assert.equal(B.resume(id,[...actions,'next']),null);
    assert(s.history.every(d=>d.choice===d.answer && !d.hint));
    if(id==='open')continue;
    for(const [r,triple] of expected[id].entries()){
      const calls=[...s.history.filter(d=>d.round===r).at(-1).calls];
      const dealer=id==='fit'?(r===2||r===3?'North':'South'):r<2?'North':'South';
      const a=board.readAuction(dealer,calls);
      assert(a.ended);
      assert.deepEqual([a.contract,a.declarer,a.leader],triple);
      assert(a.auction.every(c=>!['East','West'].includes(c.seat)||c.bid==='Pass'));
    }
  }
  assert.deepEqual([...finished('fit').calls],['1♣','Pass','1♥','Pass','1NT','Pass','Pass','Pass']);
  assert.deepEqual([...finished('respond').calls],['1NT','Pass','2NT','Pass','3NT','Pass','Pass','Pass']);
});

test('A different legal call stands and the role question follows the changed auction',()=>{
  const passed=B.resume('fit',['Pass']);
  assert(passed.endDeal);
  assert.match(render(passed),/No contract/);
  assert.deepEqual([...passed.calls],Array(4).fill('Pass'));
  const third=fit.slice(0,fit.indexOf('2♠'));
  const changed=B.resume('fit',[...third,'1NT','next','South']);
  assert.equal(changed.history.at(-1).answer,'South');
  assert.match(render(changed),/1NT by South/);
  const fourth=fit.slice(0,fit.indexOf('North')+2);
  const decline=B.resume('fit',[...fourth,'Pass','next','North']);
  assert.equal(decline.history.at(-1).answer,'North');
  assert.match(render(decline),/1♦ by North/);
  const final=fit.slice(0,fit.lastIndexOf('1NT'));
  const raise=B.resume('fit',[...final,'2♥','next','North']);
  assert.equal(raise.history.at(-2).answer,'1NT');
  assert.match(render(raise),/2♥ by North/);
  const stopped=B.resume('respond',['24–26','next','Pass']);
  assert.match(render(stopped),/1NT by North/);
  assert.equal(stopped.history.at(-1).answer,'2NT');
  assert.match(render(stopped),/15 [+] 9 = 24.*North passes.*2NT needs 8 tricks/);
  assert.match(render(stopped),/17 [+] 9 = 26.*North accepts.*3NT needs 9 tricks/);
  assert.deepEqual([...stopped.calls],['1NT','Pass','Pass','Pass']);
});
