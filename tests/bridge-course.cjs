'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
function runtime(storage=new Map()) {
  const box=vm.createContext({document:{},Probability:{mount(){}},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  for(const name of ['card-notes','progress','bridge','bridge-foundations','bridge-strategy','bridge-board','bridge-labs','bridge-workshop','bridge-bidding','bridge-course']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',name+'.js'),'utf8'),box);
  }
  return {course:vm.runInContext('BridgeCourse',box),storage,labs:vm.runInContext('BridgeLabs',box)};
}
function rootNode() {
  let html='',buttons=[];
  return {isConnected:true,set innerHTML(raw){html=raw;buttons=[];
    for(const [,attrs] of raw.matchAll(/<button\b([^>]*)>/g)){
      const dataset={};
      for(const [,key,val] of attrs.matchAll(/data-([a-z-]+)="([^"]*)"/g))dataset[key]=val;
      buttons.push({dataset,disabled:/\sdisabled/.test(attrs),focus(){}});
    }
  },get innerHTML(){return html;},querySelectorAll:s=>buttons.filter(b=>s==='[data-study]'?'study' in b.dataset:s==='[data-lab]'?'lab' in b.dataset:false),
  querySelector(s){return s==='[data-study=alternate]'?buttons.find(b=>b.dataset.study==='alternate'):null;},
  click(command,index){
    const b=buttons.find(b=>!b.disabled && b.dataset.study===command && (index===undefined||b.dataset.choice===String(index)));
    assert(b,'Missing '+command+' '+index);b.onclick();
  }};
}
test('Every authored choice has feedback, independent evidence and a fresh retry on the same skill',()=>{
  const {course}=runtime();
  assert.equal(course.foundation.length,20);assert.equal(course.intermediate.length,8);assert.equal(course.byId.size,28);
  for(const lesson of course.byId.values()){
    for(const phase of ['Guided','Compare','Check','Retry'])assert(lesson.steps.some(s=>s.phase===phase),lesson.id+' '+phase);
    for(const s of lesson.steps){
      for(const k of ['scene','prompt','hint','why'])assert(s[k]?.trim(),lesson.id+' '+k);
      assert(s.correct.length && s.correct.every(c=>Number.isInteger(c)&&c>=0&&c<s.choices.length));
      if(s.phase==='Check')assert(lesson.steps.some(t=>t.phase==='Retry' && t.skill===s.skill && (t.scene!==s.scene || JSON.stringify(t.hand)!==JSON.stringify(s.hand))),lesson.id+' retry '+s.skill);
    }
  }
});
test('Only a missed or assisted skill schedules a retry. A stale tab cannot replace the first answer.',()=>{
  const {course}=runtime(),lesson=course.byId.get('seat');
  const a=rootNode(),b=rootNode();course.mount(a,lesson);course.mount(b,lesson);
  a.click('answer',0);b.click('answer',1);
  assert.deepEqual(Array.from(course.load(lesson).marks[0].picks),[0]);
  a.click('next');a.click('answer',lesson.steps[1].correct[0]);a.click('next');
  a.click('hint');a.click('answer',lesson.steps[2].correct[0]);a.click('next');
  const retry=course.load(lesson).at;assert.equal(lesson.steps[retry].phase,'Retry');
  course.mount(b,lesson);b.click('answer',lesson.steps[retry].correct[0]);b.click('next');
  const saved=course.load(lesson);
  assert(course.done(lesson,saved));assert.equal(course.skillEvidence(lesson,saved).turn,'Independent');
  assert.equal(saved.marks[2].hint,true);assert.match(b.innerHTML,/Review your decisions/);
});
test('Clean checks skip the remedial example; lesson map, saved review and invalid storage recover',()=>{
  const {course,storage}=runtime(),lesson=course.byId.get('seat'),root=rootNode();
  storage.set('table-study.bridge-course.v1.seat','{"at":0,"version":2,"marks":{"0":{"picks":"invalid"}},"boards":[]}');
  course.mount(root,lesson);
  for(const s of lesson.steps.filter(s=>s.phase!=='Retry')){
    root.click('answer',s.correct[0]);root.click('next');
  }
  assert.equal(course.load(lesson).marks[3],undefined);assert.match(root.innerHTML,/Lesson complete/);
  course.map(root);assert.match(root.innerHTML,/1 of 20 lessons complete/);assert.match(root.innerHTML,/href="#bridge\/follow"/);
});

test('The six open endings follow the first winner and play each remaining card once',()=>{
  const {labs}=runtime();
  const outcomes=[
    ['West','West','West','West'],
    ['South','South','West','South'],
    ['South','West','North','South']
  ];
  for(const [i,expected] of outcomes.entries()){
    const seats=['North','East','South','West'];
    const winners=[];
    for(const c of ['4♥',i===2?'5♣':'2♦']){
      const tricks=labs.trumpEnding(i,c);
      const cards=tricks.flatMap(t=>t.plays.map(p=>p.card));
      assert.equal(new Set(cards).size,8);
      assert.equal(tricks[0].plays[3].card,c);
      assert.equal(tricks[1].plays[0].seat,tricks[0].winner);
      for(const t of tricks){
        for(const [n,p] of t.plays.entries())assert.equal(p.seat,seats[(seats.indexOf(t.plays[0].seat)+n)%4]);
        winners.push(t.winner);
      }
    }
    assert.deepEqual(winners,expected);
  }
});

test('Both opening leads come from complete disjoint hands and a legal East auction',()=>{
  const steps=runtime().course.byId.get('opening-lead').steps;
  for(const [n,lead,points] of [[1,'K♦',10],[3,'Q♠',9]]){
    const step=steps[n];
    assert.equal(step.hand.length,13);
    assert.equal(step.dummy.length,13);
    assert.equal(new Set([...step.hand,...step.dummy]).size,26);
    assert.equal(step.dummy.reduce((p,c)=>p+({A:4,K:3,Q:2,J:1}[c[0]]||0),0),points);
    assert.equal(step.auction.map(([seat])=>seat).join(' '),'East South West North East South');
    assert.equal(step.auction.map(([,bid])=>bid).join(' '),'1NT Pass '+(n===1?'3NT':'2NT')+' Pass Pass Pass');
    assert.equal(step.choices[step.correct[0]].split(' ').at(-1),lead);
    assert.equal(step.openingCard,lead);
    assert(step.hand.includes(lead));
    if(step.lead)assert.deepEqual([...step.choices].sort(),[...step.hand].sort());
  }
});

test('A saved learner at the first independent check continues without an inserted exercise',()=>{
  for(const id of ['score','game','auction','open','respond','fit']){
    const {course,storage}=runtime();
    const lesson=course.byId.get(id),at=lesson.steps.findIndex(s=>s.phase==='Check');
    const record={version:9,at,marks:{},boards:[]};
    for(let i=0;i<at;i++)record.marks[i]={picks:[lesson.steps[i].correct[0]],hint:false};
    const key='table-study.bridge-course.v1.'+id;
    storage.set(key,JSON.stringify(record));
    const root=rootNode();
    course.mount(root,lesson);
    assert(root.innerHTML.includes(lesson.steps[at].prompt));
    assert(!root.innerHTML.includes('data-workshop'));
    assert.deepEqual(JSON.parse(storage.get(key)),record);
  }
});

test('A queen-play retry cannot certify a missed or assisted probability check',()=>{
  for(const assist of ['miss','hint']){
    const {course}=runtime(),lesson=course.byId.get('finesse'),root=rootNode();
    course.mount(root,lesson);
    for(const [i,s] of lesson.steps.entries()){
      if(i===3){
        if(assist==='hint')root.click('hint');
        else root.click('answer',0);
      }
      root.click('answer',s.correct[0]);
      root.click('next');
    }
    const saved=course.load(lesson);
    assert(course.done(lesson,saved));
    assert.equal(course.skillEvidence(lesson,saved).plan,'With help');
    assert.match(root.innerHTML,/With help/);
  }
});

test('All Bridge checks require matching evidence, including two objectives under the same broad skill',()=>{
  const {course}=runtime();
  for(const lesson of course.byId.values()){
    const marks={};
    for(const [i,s] of lesson.steps.entries()){
      if(!['Check','Retry'].includes(s.phase))continue;
      assert(s.objective,lesson.id+' '+i);
      marks[i]={picks:[s.correct[0]],hint:false};
    }
    for(const [i,s] of lesson.steps.entries()){
      if(s.phase!=='Check')continue;
      const evidence=()=>course.skillEvidence(lesson,{marks})[s.skill];
      assert.equal(evidence(),'Independent');
      marks[i].hint=true;
      const match=lesson.steps.findIndex(t=>t.phase==='Retry'&&t.skill===s.skill&&t.objective===s.objective);
      assert.equal(evidence(),match<0?'With help':'Independent',lesson.id+' '+i);
      if(match>=0){
        marks[match].hint=true;
        assert.equal(evidence(),'With help');
        marks[match].hint=false;
      }
      marks[i].hint=false;
    }
  }
  const score=course.byId.get('score');
  const marks=Object.fromEntries([3,4,5].map(i=>[i,{picks:[score.steps[i].correct[0]],hint:i===3}]));
  assert.equal(course.skillEvidence(score,{marks}).score,'Independent');
  marks[4].hint=true;
  assert.equal(course.skillEvidence(score,{marks}).score,'With help');
});

test('Doubled penalties are shown before the comparison and agree with both sides of duplicate scoring',()=>{
  const {course}=runtime(),lesson=course.byId.get('competition'),root=rootNode();
  const score=require('./helpers/bridge-score.cjs');
  course.mount(root,lesson);
  for(const step of lesson.steps.slice(0,3)){
    root.click('answer',step.correct[0]);
    root.click('next');
  }
  const rendered=root.innerHTML;
  const table=rendered.match(/<table class="doubled-scores">.*?<\/table>/)?.[0];
  assert(table&&rendered.indexOf(table)<rendered.indexOf(lesson.steps[3].prompt));
  assert.match(rendered,/declarer’s vulnerability/i);
  assert.match(rendered,/declarer’s side.*subtract/i);
  for(let down=1;down<=3;down++){
    const row=table.match(new RegExp('<th scope="row">'+down+'</th>(.*?)</tr>'))[1];
    const scores=[...row.matchAll(/<td>\+(\d+)<\/td>/g)].map(m=>Number(m[1]));
    for(const [i,vul] of [false,true].entries())assert.equal(-scores[i],score(2,'♠',8-down,vul,true));
  }
  const q=lesson.steps[3];
  assert.equal(Number(q.choices[q.correct[0]]),-score(2,'♠',7,true,true));
  assert(rendered.slice(rendered.indexOf('Table reference')).includes(table));
});
