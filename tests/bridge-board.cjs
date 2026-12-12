'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const B=require('../assets/bridge-board.js');
const declarerScore=require('./helpers/bridge-score.cjs');
const names=['North','East','South','West'];
const ids=['full-nt','draw-trumps','defend','declare-board','defend-board'];
const next=seat=>names[(names.indexOf(seat)+1)%4];
const side=seat=>names.indexOf(seat)%2;
const strength=c=>'23456789TJQKA'.indexOf(c[0]);
function checkDeal(s){
  assert.deepEqual(Object.values(s.hands).map(h=>h.length),[13,13,13,13]);
  assert.equal(new Set(Object.values(s.hands).flat()).size,52);
}
function verifyRound(s){
  const cards=s.tricks.flatMap(t=>t.plays.map(p=>p.card));
  assert.equal(new Set(cards).size,52);
  let leader=next(s.declarer);
  const held=Object.fromEntries(names.map(seat=>[seat,s.tricks.flatMap(t=>t.plays.filter(p=>p.seat===seat).map(p=>p.card))]));
  for (const t of s.tricks){
    assert.equal(t.plays[0].seat,leader);
    const suit=t.plays[0].card[1];
    let winner=t.plays[0], top=-1;
    for(const p of t.plays){
      assert.equal(p.seat,leader);leader=next(leader);
      const cards=held[p.seat];
      assert(cards.includes(p.card));
      if(cards.some(c=>c[1]===suit))assert.equal(p.card[1],suit);
      cards.splice(cards.indexOf(p.card),1);
      const rank=(p.card[1]===s.contract.slice(1)?30:p.card[1]===suit?15:0)+strength(p.card);
      if(rank>top){top=rank;winner=p;}
    }
    assert.equal(t.winner,winner.seat);leader=winner.seat;
  }
  assert.equal(s.nsTricks,s.tricks.filter(t=>side(t.winner)===0).length);
}
function simulate(id,variant,branch,style){
  const actions=[];let s=B.resume(id,variant);
  checkDeal(s);
  let normalAuctions=[],wrongRole=false;
  for(let turn=0;s.phase!=='done';turn++){
    assert(turn<90);
    const p=B.panel(s);let choice;
    switch(s.phase){
      case 'auction':{
        const bid=p.options.find(c=>c!=='Pass');
        choice=(id==='declare-board' && branch!=='recovery') || (id==='defend-board' && branch==='recovery')?bid || 'Pass':'Pass';
        if(branch==='partscore' && s.auction.length>0)choice='Pass';
        break;
      }
      case 'roles':choice=p.answer;break;
      case 'leader':
        checkDeal(s);
        if(s.auction.length){
          const calls=s.auction;
          for(let i=1;i<calls.length;i++)assert.equal(calls[i].seat,next(calls[i-1].seat));
          let best=-1;
          const nonPass=calls.filter(a=>a.bid!=='Pass');
          for(const a of nonPass){
            const n=5*Number(a.bid[0])+['♣','♦','♥','♠','NT'].indexOf(a.bid.slice(1));
            assert(n>best);best=n;
          }
          assert.deepEqual(calls.slice(-3).map(a=>a.bid),['Pass','Pass','Pass']);
          const high=nonPass.at(-1);
          assert.equal(s.contract,high.bid);
          assert.equal(s.declarer,nonPass.find(a=>side(a.seat)===side(high.seat)&&a.bid.slice(1)===high.bid.slice(1)).seat);
          normalAuctions.push(s.contract);
        }
        choice=next(s.declarer);break;
      case 'plan':
        assert.equal(s.tricks.length,0);assert.equal(s.trick.length,1);
        choice=p.answer;break;
      case 'midway':choice=p.answer;break;
      case 'play':{
        const legal=B.legal(s.hands[s.turn],s.trick);
        const bad=s.hands[s.turn].find(c=>!legal.includes(c));
        if(bad){
          assert.equal(B.resume(id,variant,[...actions,bad]),null);
          const attempt=B.resume(id,variant,[...actions,'attempt:'+bad]);
          assert.deepEqual(attempt.hands,s.hands);
          assert.equal(attempt.turn,s.turn);
          assert.equal(attempt.decisions.at(-1).correct,false);
          assert.equal(attempt.decisions.at(-1).skill,'turn');
          assert.equal(B.resume(id,variant,[...actions,'attempt:'+bad,'attempt:'+bad]),null);
        }
        const expectedLead=!s.tricks.length && !s.trick.length && s.b.lead;
        choice=legal.includes(expectedLead)?expectedLead:legal[(turn*style)%legal.length];
        break;
      }
      case 'collect':choice='collect';break;
      case 'score':
        if(s.contract)verifyRound(s);
        if(id.endsWith('-board')){
          let expected=0;
          if(s.contract){
            const declarerSide=side(s.declarer);
            const tricks=s.tricks.filter(t=>side(t.winner)===declarerSide).length;
            const points=declarerScore(Number(s.contract[0]),s.contract.slice(1),tricks,variant%2===1);
            expected=declarerSide===0?points:-points;
          }
          assert.equal(B.result(s).southScore,expected,`${s.contract || 'Passed out'} by ${s.declarer}: North–South score`);
          choice=String(expected);
          assert(p.options.includes(choice),'The learner must be able to submit the correct score');
          if(expected!==0){
            const opposite=B.resume(id,variant,[...actions,String(-expected)]);
            assert.equal(opposite.decisions.at(-1).correct,false,'The opposing score must earn no credit');
          }
        }
        else {
          assert(!p.text.includes('score'));
          const margin=B.result(s).declarerTricks-6-Number(s.contract[0]);
          choice=margin<0?'Defeated':margin===0?'Made exactly':'Made with overtricks';
        }
        break;
      case 'reassign':
        wrongRole=true;choice='assigned';break;
      default:assert.fail(s.phase);
    }
    actions.push(choice);
    s=B.resume(id,variant,actions);assert(s);
  }
  const out=B.result(s);
  assert.equal(out.skills.score,id.endsWith('-board')?true:undefined);
  assert.equal(out.decisions.some(d=>d.skill==='turn'),true);
  assert(out.decisions.filter(d=>d.skill==='defence' || d.skill==='plan').length>=2);
  assert.deepEqual(out.actions,actions);
  if(id==='defend-board')assert.equal(side(out.declarer),1);
  if(id==='declare-board')assert.equal(out.declarer,'South');
  assert.equal(wrongRole,branch==='recovery');
  if(branch==='partscore')assert.equal(normalAuctions[0],variant?'2NT':'2♠');
  if(branch==='recovery'){
    assert.equal(out.skills.bid,false);
    assert.equal(out.previousBoard.contract,id==='defend-board'?'1♦':null);
  }
  assert.deepEqual(B.result(B.resume(id,variant,actions)),out);
}
for(const id of ids)for(const v of [0,1]){
  for(const style of [0,1,7]) simulate(id,v,'normal',style);
  if(id.endsWith('-board'))simulate(id,v,'recovery',1);
  if(id==='declare-board')simulate(id,v,'partscore',1);
}
// Further attempts use reproducible new layouts and the same full-board rules.
for(const variant of [2,3,4,5]){
  const state=B.resume('defend-board',variant);
  assert.equal(state.phase,'leader');
  assert.notDeepEqual(state.hands,B.resume('defend-board',variant-2).hands);
  assert.deepEqual(state.hands,B.resume('defend-board',variant).hands);
  simulate('defend-board',variant,'normal',1);
}
assert.equal(B.points('3NT',9,false),400);
assert.equal(B.points('3NT',9,true),600);
assert.equal(B.points('2NT',9,false),150);
assert.equal(B.points('4♥',8,true),-200);
assert.equal(B.points('4♠',11,false),450);
assert.equal(B.points('5♣',11,true),600);
assert.equal(B.points(null,0,true),0);
// The public UI hides all other seats before the opening lead, then shows
// dummy but never the defending partner. Original, unsaved setups resume.
const ctx=vm.createContext({});
for(const f of ['card-notes','bridge-board','bridge-workshop'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',f+'.js'),'utf8'),ctx);
const mount=vm.runInContext('BridgeBoard.mount',ctx);
function screen(id,variant,actions){
  const root={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>({focus(){}})};
  mount(root,id,variant,()=>{},actions,()=>{});
  return root.innerHTML;
}
const opening=screen('declare-board',0,[]);
assert(opening.includes('Your call as South'));
assert(!opening.includes('North · Dummy'));
assert(!opening.includes('queen of spades'));
const info=screen('defend',0,['North']);
assert(info.includes('East · Dummy'));
assert(!info.includes('North · Dummy'));
assert(info.includes('Defend a full deal'));
assert(info.includes('Suit led'));
assert.equal(B.resume('full-nt',0,['Finish']),null);
console.log('Full Bridge deals, auctions, unassisted recovery, legal play, trick totals, scoring and dummy visibility passed.');

// Lesson 8 must grade the public position even after a different line of play.
const nt=(actions,v=0)=>B.resume('full-nt',v,actions);
const openingPlan=B.panel(nt(['West'])).answer;
const start=['West',openingPlan,'3♠','A♠','collect','5♦','K♦','collect'];
const pause=nt(start);
assert.equal(pause.phase,'midway');
assert.equal(pause.turn,'East');
assert.equal(pause.nsTricks,1);
assert.deepEqual(pause.tricks.map(t=>t.winner),['South','East']);
assert.deepEqual(B.panel(pause).valid.slice().sort(),['8♠','5♠','7♥','3♥','6♦'].sort());
const concealed=structuredClone(pause);
[concealed.hands.East,concealed.hands.West]=[concealed.hands.West,concealed.hands.East];
assert.deepEqual(B.panel(concealed),B.panel(pause));
for(const lead of B.panel(pause).options){
  const state=nt([...start,lead]);
  assert.equal(state.decisions.at(-1).correct,B.panel(pause).valid.includes(lead));
  assert.equal(state.turn,'South');
  assert.deepEqual(state.trick,[{seat:'East',card:'A♣'}]);
}
assert.equal(nt([...start,'hint','6♦']).decisions.at(-1).hint,true);
assert.equal(nt([...start,'hint','hint']),null);
const lostEarly=nt(['West',openingPlan,'3♠','5♠','collect']);
assert.equal(lostEarly.phase,'midway');
assert.equal(B.panel(lostEarly).answer,'Remove the ace of diamonds first');
const spent=nt(['West',openingPlan,'K♠','A♠','collect','5♦','K♦','collect']);
assert(!B.panel(spent).valid.some(c=>c.endsWith('♠')));
assert(B.panel(spent).valid.includes('6♦'));
const old='Establish the suit by forcing out the ace';
const legacy=['West',old,...start.slice(2),'7',...'2♣ 4♣ collect A♥ 4♥ collect 6♦ Q♦ collect J♦ J♣ collect T♦ 8♣ collect 9♦ 6♣ collect K♠ 5♠ collect K♥ 3♥ collect 4♠ 8♠ collect 7♥ 8♥ collect 7♣ K♣ collect'.split(' '),'Made with overtricks'];
assert.equal(B.panel(nt(legacy.slice(0,8))).answer,'7');
assert.equal(nt(legacy).nsTricks,9);
assert.equal(nt(legacy).phase,'done');
assert(vm.runInContext('BridgeBoard.reviewBoard',ctx)('full-nt',0,legacy).includes(old));
const newLine=[...start,'6♦',...legacy.slice(9)];
assert.equal(nt(newLine).phase,'done');
assert.match(B.result(nt(newLine)).entry,/6♦.*Q♦/);
const second=B.panel(nt(['West'],1));
assert(!second.text.includes('club'));
for(const lead of ['3♣','4♣','5♣','7♣']){
  for(const honor of ['A♣','K♣','Q♣','J♣','T♣']){
    const s=nt(['West',second.answer,'2♥','K♥','collect',lead,honor,'collect'],1);
    assert.equal(s.turn,'North');
    assert.equal(s.nsTricks,2);
  }
}
const exhausted=nt(['West',second.answer,...'2♥ K♥ collect 3♣ A♣ collect K♣ 4♣ collect Q♣ 5♣ collect J♣ 7♣ collect T♣ 3♥ collect'.split(' ')],1);
assert.equal(B.panel(exhausted).answer,'3');

// Fixed public traces and legacy action logs for the two teaching roles.
const words=line=>line.split(' ');
const suit=(actions,v=0)=>B.resume('draw-trumps',v,actions);
const defence=(actions,v=0)=>B.resume('defend',v,actions);
const drawing=['West','Lose up to three tricks and draw trumps',...words('5♦ K♦ collect A♥ 3♥ collect K♥ 7♥ collect')];
const ruffing=['West','Keep a heart in dummy to ruff a spade',...words('5♠ 7♠ collect 3♥ 4♠ collect 7♥ A♥ collect 2♠ J♥ collect 2♦ K♦ collect K♥ 5♦ collect')];
const partnerLed=['North','5 tricks',...words('4♥ collect A♦ collect')];
const southLed=['South','J♥','6 tricks',...words('collect 8♣ collect 5♠ collect 2♦ collect')];
for(const [s,answer,a,b] of [
  [suit(drawing),'1','East','West'],[suit(ruffing,1),'2','East','West'],
  [defence(partnerLed),'5','North','West'],[defence(southLed,1),'3','North','East']
]){
  assert.equal(s.phase,'midway');
  assert.equal(B.panel(s).answer,answer);
  const swapped=structuredClone(s);
  [swapped.hands[a],swapped.hands[b]]=[swapped.hands[b],swapped.hands[a]];
  assert.deepEqual(B.panel(swapped),B.panel(s));
  assert.ok(B.panel(s).hint);
}
assert.equal(suit([...drawing,'hint','hint']),null);
assert.equal(suit([...drawing,'hint','1']).decisions.at(-1).hint,true);
assert.equal(suit([...drawing,'5']).decisions.at(-1).correct,false);
assert(!screen('draw-trumps',0,drawing).includes('trump-tally'));
assert.match(screen('draw-trumps',0,[...drawing,'1','Q♥']),/5 − 5 = <strong>0 left/);
const cleared=suit([...drawing,'1',...words('Q♥ J♥ collect Q♣ 4♣ collect A♠ 2♠ collect 3♠ K♠ collect A♦ 4♦ collect K♣ 2♣ collect T♣ 5♣ collect 8♣ J♣ collect 8♥ 4♠ collect 5♥ 6♦ collect'),'Made with overtricks']);
const ruffed=suit([...ruffing,'2',...words('Q♥ 6♦ collect 8♥ 4♣ collect 5♥ 6♣ collect 4♦ A♦ collect Q♦ 2♣ collect 8♣ A♣ collect J♣ K♣ collect'),'Made with overtricks'],1);
for(const s of [cleared,ruffed]){
  verifyRound(s);
  assert.equal(s.nsTricks,12);
  assert.equal(B.result(s).skills.plan,true);
}
assert.match(screen('draw-trumps',1,ruffed.actions),/dummy ruffed a spade/);
assert.match(screen('draw-trumps',0,cleared.actions),/fell on trick 4/);
const oldTrumps=['West','Draw opposing trumps',...words('A♦ K♦ collect K♠ A♠ collect 3♠ 4♠ collect 8 A♥ 2♠ collect K♥ J♥ collect Q♥ 7♥ collect 8♥ 3♥ collect 6♦ 4♦ collect 5♦ 5♥ collect Q♣ K♣ collect J♣ T♣ collect 5♣ 8♣ collect 2♣ 4♣ collect Defeated')];
assert.equal(suit(oldTrumps).phase,'done');
assert.match(vm.runInContext('BridgeBoard.reviewBoard',ctx)('draw-trumps',0,oldTrumps),/Draw opposing trumps/);
const oldDefence=['North','5',...words('5♥ collect T♦ collect J♠ collect A♦ collect'),'Which honors have fallen and whether partner can still win',...words('6♣ collect 7♠ collect T♣ collect 4♥ collect 9♣ collect 4♦ collect 2♠ collect 7♥ collect 8♣ collect Defeated')];
assert.equal(defence(oldDefence).phase,'done');
assert.match(vm.runInContext('BridgeBoard.reviewBoard',ctx)('defend',0,oldDefence),/Which honors have fallen/);
assert(!screen('defend',0,['North']).includes('Target 5'));
assert(!screen('defend',1,['South']).includes('West · Dummy'));
assert(screen('defend',1,['South','J♥']).includes('West · Dummy'));
for(const [v,prefix,good] of [
  [0,[...partnerLed,'5'],['5♥','7♥']],
  [1,[...southLed,...words('3 6♠ collect T♣ collect A♥ collect')],['T♥','9♥','8♥']]
]){
  const atLead=defence(prefix,v);
  assert.equal(atLead.turn,'South');
  assert.equal(atLead.trick.length,0);
  assert(B.panel(atLead).hint);
  for(const c of atLead.hands.South){
    const next=defence([...prefix,c],v);
    assert.equal(next.continuationCorrect,good.includes(c),c);
    assert.equal(next.decisions.at(-1).trick,v?8:3);
  }
  const assisted=defence([...prefix,'hint',good[0]],v);
  assert.equal(assisted.decisions.at(-1).hint,true);
  assert.equal(B.result(assisted).skills.defence,false);
}
const returned=defence([...partnerLed,...words('5 5♥ collect J♠ collect T♦ collect 6♣ collect T♣ collect 7♠ collect 9♣ collect 4♦ collect 2♠ collect 7♥ collect 8♣ collect'),'Made with overtricks']);
verifyRound(returned);
assert.equal(returned.nsTricks,3);
assert.equal(B.result(returned).skills.defence,true);
assert.equal(B.result(returned).made,true);
assert.match(screen('defend',0,returned.actions),/North won with .*9♥/);
const alternatives=vm.runInContext('BridgeBoard.reviewBoard',ctx)('defend',0,returned.actions);
assert.match(alternatives,/Compare returns on trick 3/);
assert.match(alternatives,/5♥.*6♥.*North wins · Your play/);
assert.match(alternatives,/7♥.*A♥.*West wins/);
assert(!screen('defend',0,[...partnerLed,'5','7♥']).includes('Compare returns'));
