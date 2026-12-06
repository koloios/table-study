'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
function runtime(storage=new Map()) {
  const box=vm.createContext({document:{},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  for(const name of ['card-notes','progress','bridge','bridge-foundations','bridge-strategy','bridge-board','bridge-labs','bridge-course']) {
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
