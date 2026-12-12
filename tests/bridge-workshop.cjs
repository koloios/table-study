'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const B=require('../assets/bridge-board.js');
const score=require('./helpers/bridge-score.cjs');
const W=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/bridge-workshop.js'),'utf8')+'\nBridgeWorkshop',{BridgeBoard:B});

test('Undoubled score slips agree with independent scoring for all 700 partscore and game outcomes',()=>{
  for(const suit of ['♣','♦','♥','♠','NT'])for(let level=1;level<=5;level++){
    for(let tricks=0;tricks<=13;tricks++)for(const vul of [false,true]){
      const q=B.scoreSheet(level+suit,tricks,vul);
      assert.equal(q.total,score(level,suit,tricks,vul));
      assert.equal(q.total,q.contracted+q.over+q.bonus+q.penalty);
      assert.equal(q.target,level+6);
      if(tricks<q.target)assert.equal(q.contracted+q.bonus+q.over,0);
      else assert.equal(q.penalty,0);
    }
  }
  assert.equal(B.points(null,0,true),0);
  assert.equal(B.points('6♠',12,false),980);
  assert.equal(B.points('7NT',13,true),2220);
  assert.equal(B.points('6♣',11,true),-100);
  assert.equal(B.scoreSheet('2NT',9,true).bonus,50);
  assert.equal(B.scoreSheet('3NT',9,true).bonus,500);
  assert.equal(B.scoreSheet('4♥',10,false).value,120);
  assert.equal(B.scoreSheet('5♣',11,false).value,100);
});

test('The auction accepts only higher bids, resets passes and finds the first bidder on the winning side',()=>{
  const bids=Array.from({length:7},(_,i)=>['♣','♦','♥','♠','NT'].map(s=>(i+1)+s)).flat();
  for(const [i,first] of bids.entries())for(const [j,second] of bids.entries())
    assert.equal(Boolean(B.readAuction('South',[first,'Pass',second])),j>i);
  for(const invalid of ['1X','0♠','8NT','2H','Double','',null])assert.equal(B.readAuction('North',[invalid]),null);
  for(const dealer of ['North','East','South','West']){
    const passes=Array(4).fill('Pass');
    assert.equal(B.readAuction(dealer,passes.slice(1)).ended,false);
    const passed=B.readAuction(dealer,passes);
    assert.equal(passed.ended,true);
    assert.equal(passed.last,null);
    assert.equal(passed.turn,null);
    assert.equal(B.readAuction(dealer,[...passes,'1NT']),null);
  }
  const a=B.readAuction('West',['1♥','Pass','Pass','2♥','Pass','3♥','Pass','Pass','Pass']);
  assert.deepEqual([a.contract,a.declarer,a.dummy,a.leader,a.target],['3♥','South','North','West',9]);
  assert.equal(B.readAuction('North',['1♥','Pass','1♠','Pass','2♠']).passes,0);
  assert.equal(B.readAuction('East',['1♥','Pass','Pass','Pass','Pass']),null);
});

test('Every South call has a legal continuation, including a raised new suit and a fourth-seat opening',()=>{
  const west='Show West’s call',north='Show North’s call',east='Show East’s call';
  const bad=W.resume('auction',['1♥']);
  assert(bad.illegal);
  assert.deepEqual([...bad.calls],['1♥','Pass']);
  assert.equal(W.resume('auction',['1♥','1♥']),null);
  const choices=[
    [['Pass',west],'1♥','North','South','East','7'],
    [['2♥',west,north,east],'2♥','North','South','East','8'],
    [['1♥','1♠',west,north,east,'Pass',west],'2♠','South','North','West','8'],
    [['1♠',west,north,east,'3♠',west,north,east],'3♠','South','North','West','9']
  ];
  for(const [calls,...answers] of choices){
    const first=[...calls,...answers.flatMap(v=>[v,'next'])];
    for(const ending of [['Pass','Deal passed out · 0 points'],['1NT',west,north,east,'1NT','next','South','next','North','next','West','next','7']]){
      const all=[...first,...ending];
      for(let i=0;i<all.length;i++)assert(W.resume('auction',all.slice(0,i)));
      const state=W.resume('auction',all);
      assert(state.revealed && state.round===1);
      assert(state.history.every(d=>d.choice===d.answer));
      assert.equal(W.resume('auction',[...all,'next']),null);
      assert.equal(W.resume('auction',[...all,'hint']),null);
      assert.match(W.review(state),/North deals.*West deals/s);
    }
  }
});

test('A score prediction stays separate from the answer and the correct partnership sign',()=>{
  const actions=['hint','Down 1','next','+140','next','Down 2','next','+200'];
  const state=W.resume('score',actions);
  assert.deepEqual(Array.from(state.history,d=>d.answer),['Made with 1 overtrick','+140','Down 2','+200']);
  assert.equal(state.history[0].choice,'Down 1');
  assert.equal(state.history[0].hint,true);
  assert.equal(state.history[1].hint,false);
  assert.equal(W.resume('score',['+140']),null);
  assert.equal(W.resume('score',['hint','hint']),null);
  assert.equal(W.resume('score',Array(65).fill('next')),null);
  assert.equal(W.resume('auction',['<i>']),null);
  assert.equal(W.resume('game',['120 points']).history[0].answer,'220 points');
});
