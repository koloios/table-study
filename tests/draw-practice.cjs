'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const lab=require('../benchmarks/holdem/equity.cjs');

const files=['poker','card-notes','heads-up','river-samples','board-samples','river-forecast','progress','opponent-lessons','adaptive-practice','draw-practice'];
const context=vm.createContext({document:{}});
for(const id of files)vm.runInContext(readFileSync(path.join(__dirname,'../assets',id+'.js'),'utf8'),context,{filename:id});
const D=vm.runInContext('DrawPractice',context);
const kinds=['horizon','outs','flop','turn'];
const near=(a,b)=>assert(Math.abs(a-b)<1e-10,a+' vs '+b);
const visible=d=>[...d.board,...d.hero,...d.other];
const left=d=>lab.deck.filter(c=>!visible(d).includes(c));
const correct=d=>D.analyze(d).answer;

test('All hidden draws count only guaranteed cards and handle overlapping two-card hits',()=>{
  for(let i=0;i<32;i++){
    const d=D.deal('horizon',i);
    const r=D.analyze(d),deck=left(d);
    assert.equal(deck.length,47);
    // Check the target ranks independently by evaluating the actual six cards.
    const hits=deck.filter(c=>lab.score([...d.hero,...d.board,c])>>>26===(d.ranks?4:5));
    assert.deepEqual([...r.hits],hits);
    assert([4,8,9].includes(hits.length));
    let pairs=0;
    for(const a of deck)for(const b of deck)
      if(a!==b&&(hits.includes(a)||hits.includes(b)))pairs++;
    near(r.one,hits.length/47);
    near(r.two,pairs/(47*46));
    assert.equal(r.answer,d.both?'two':'one');
    assert.equal(new Set(D.options(d).map(p=>D.label(d,p))).size,3);
    assert.notEqual(D.deal('horizon',i,true).both,d.both);
  }
});

test('An independent seven-card evaluator agrees on every exposed board, payout and split',()=>{
  const variants=new Set(),choices=new Set();
  let splitsMatter=false;
  const dirtyHands=new Set();
  for(let i=0;i<32;i++)for(const kind of ['outs','flop','turn']){
    const d=D.deal(kind,i);
    variants.add(visible(d).join(''));
    const {wins,ties,total,equity}=lab.exact(d.hero,d.board,d.other);
    const r=D.analyze(d);
    assert.deepEqual([r.wins,r.ties,r.total],[wins,ties,total]);
    assert.equal(total,kind==='flop'?990:44);
    assert(D.options(d).includes(r.answer));
    near(r.equity,equity);
    choices.add(kind+r.answer);
    if(kind!=='flop'){
      const delta=c=>lab.score([...d.hero,...d.board,c])-lab.score([...d.other,...d.board,c]);
      const winning=left(d).filter(c=>delta(c)>0);
      assert.deepEqual([...r.winning],winning);
    }
    if(kind==='outs'){
      assert.equal(ties,0);
      assert.equal(r.answer,String(wins));
      const suit=d.hero[0][1];
      const dirty=left(d).filter(c=>c[1]===suit&&!r.winning.includes(c));
      assert.deepEqual([...r.dirty],dirty);
      if(dirty.length)assert.equal(dirty.length,2);
      for(const c of dirty){
        assert.equal(lab.score([...d.hero,...d.board,c])>>>26,5);
        dirtyHands.add(lab.score([...d.other,...d.board,c])>>>26);
      }
      for(const c of r.winning.filter(c=>c[1]!==suit))assert.equal(c[0],'A');
      continue;
    }
    const {pot,bet}=d;
    const paid=(wins*(pot+bet)+ties*pot/2-(total-wins-ties)*bet)/total;
    assert(Math.abs(paid)>0.1);
    near(r.ev,paid);
    near(r.breakEven,bet/(pot+2*bet));
    assert.equal(r.answer,paid>0?'call':'fold');
    if(paid>0&&wins/total<r.breakEven)splitsMatter=true;
  }
  assert.equal(variants.size,96);
  assert(splitsMatter);
  assert.deepEqual(dirtyHands,new Set([6,7])); // full houses and four of a kind
  assert.deepEqual(choices,new Set(['outs7','outs8','outs9','outs12','flopcall','flopfold','turncall','turnfold']));
});

test('All 81 response patterns pick fresh draw exercises, protect first choices and reward recovery',()=>{
  for(let n=0;n<81;n++){
    const s=D.start();
    const opening=D.plan(s);
    const marks=kinds.map((_,i)=>Math.floor(n/3**i)%3);
    function respond(d,mark){
      const pick=mark===0?D.options(d).find(p=>p!==correct(d)):correct(d);
      s.answers.push({pick,help:mark===1});
      s.at++;
    }
    opening.forEach((d,i)=>respond(d,marks[i]));
    const plan=D.plan(s);
    assert.equal(plan.length,6);
    assert.equal(new Set(plan.map(d=>d.board.join(''))).size,6);
    const expected=[0,1,2,3].sort((i,j)=>marks[i]-marks[j]).slice(0,2);
    assert.deepEqual(Array.from(plan.slice(4),d=>d.from),expected);
    for(const d of plan.slice(4)){
      assert.notEqual(d.id,plan[d.from].id);
      assert.equal(d.kind,plan[d.from].kind);
      respond(d,2);
    }
    assert(D.valid(s));
    const next=D.start(s);
    for(const i of expected)assert.equal(next.prior[i],'clear');
    assert(!D.valid({...s,seen:1}));
    const bad=s.answers.slice();
    bad[4]={pick:'bet',help:false};
    assert(!D.valid({...s,answers:bad}));
  }
});
