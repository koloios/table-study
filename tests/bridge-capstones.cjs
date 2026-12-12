'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const storage=new Map();
const ctx=vm.createContext({localStorage:{getItem:key=>storage.get(key)}});
for(const file of ['card-notes','progress','bridge','bridge-foundations','bridge-strategy','bridge-board','bridge-labs','bridge-workshop','bridge-bidding','bridge-course']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',file+'.js'),'utf8'),ctx);
}
const B=vm.runInContext('BridgeBoard',ctx);
const course=vm.runInContext('BridgeCourse',ctx);
const declarer='declare-board',defender='defend-board';
const render=s=>{
  const host={querySelector:()=>({focus(){}}),querySelectorAll:()=>[]};
  B.mount(host,s.id,s.variant,()=>{},s.actions);
  return host.innerHTML;
};
const hcp=cards=>cards.reduce((n,c)=>n+({A:4,K:3,Q:2,J:1}[c[0]]||0),0);
function deal(id,variant,edit=()=>{}){
  let s=B.resume(id,variant);
  const phases={};
  while(s.phase!=='done'){
    const p=B.panel(s);
    let a=p.answer || p.options[0];
    if(s.phase==='auction' && id===declarer)a=s.auction.length && variant%4>=2?'Pass':p.options[1];
    if(s.phase==='leader')a=s.turn;
    if(s.phase==='play')a=!s.tricks.length && !s.trick.length?s.b.lead:B.legal(s.hands[s.turn],s.trick)[0];
    if(s.phase==='score')a=String(B.result(s).southScore);
    phases[s.phase]=s;
    const pick=edit(s,p,a)??a;
    s=B.resume(id,variant,[...s.actions,pick]);
    assert(s,'Unexpected action '+pick);
    assert(s.actions.length<120);
  }
  return {phases,s,record:{actions:s.actions,result:B.result(s)}};
}
test('The live auction determines roles, target and the opening lead before any cards are revealed',()=>{
  for(const [id,v,contract,role,target,lead] of [
    [declarer,0,'4♠','South',10,'West'],[declarer,1,'3NT','South',9,'West'],
    [declarer,2,'2♥','South',8,'West'],[declarer,3,'2NT','South',8,'West'],
    [defender,0,'3NT','East',9,'South'],[defender,1,'3NT','West',9,'North']
  ]){
    const {phases,s}=deal(id,v);
    assert.equal(s.contract,contract);
    assert.equal(B.panel(phases.roles).answer,role+' declares · '+({South:'North',East:'West',West:'East'})[role]+' dummy · '+target+' tricks');
    assert.equal(phases.leader.turn,lead);
    const html=render(phases.roles);
    assert.match(html,/auction-grid/);
    assert.doesNotMatch(html,/· (South|East|West) declares|· Dummy|score-slip|Correct\./);
    assert.equal((html.match(/class="note-card/g)||[]).length,13);
    assert.match(render(phases.plan),/· Dummy/);
    assert.doesNotMatch(render(phases.score),/score-slip/);
    assert.match(render(s),/score-slip/);
  }
  const stopped=B.resume(declarer,0,['1♠','Pass']);
  assert.equal(stopped.contract,'2♠');
  assert.match(B.panel(stopped).answer,/8 tricks/);
  const wrong=B.resume(declarer,0,[...stopped.actions,'North declares · South dummy · 8 tricks']);
  assert.equal(wrong.decisions.at(-1).correct,false);
  assert.equal(wrong.declarer,'South');
  assert.equal(wrong.turn,'West');
});
test('Additional boards mix strength and shape and show only deductions available to South',()=>{
  for(let v=0;v<12;v++){
    const start=B.resume(declarer,v);
    const {South,North}=start.hands;
    assert.equal(new Set(Object.values(start.hands).flat()).size,52);
    assert.equal(hcp(South),[19,17,13,15][v%4]);
    assert.equal(hcp(North),[8,9,9,9][v%4]);
    assert.equal(South.length,13);
    if(v%2){
      assert.equal(Math.max(...Array.from('♠♥♦♣',suit=>South.filter(c=>c[1]===suit).length)),4);
    }else{
      assert.equal(South.filter(c=>c[1]===start.b.strain).length,5);
      assert.equal(North.filter(c=>c[1]===start.b.strain).length,3);
    }
    const {phases,s,record}=deal(declarer,v);
    assert(record.result.skills.bid && record.result.skills.plan);
    const mid=phases.midway,p=B.panel(mid);
    if(v%2){
      const rank=c=>'23456789TJQKA'.indexOf(c[0]);
      const leads=mid.hands.South.filter(c=>mid.hands.North.some(n=>n[1]===c[1] && rank(n)>rank(c) &&
        ![...mid.hands.West,...mid.hands.East].some(x=>x[1]===c[1] && rank(x)>rank(n))));
      assert.deepEqual([...p.valid],leads.length?[...leads]:['No guaranteed entry']);
      for(const choice of p.options){
        const after=B.resume(declarer,v,[...mid.actions,choice]);
        assert.equal(after.decisions.at(-1).correct,p.valid.includes(choice));
      }
    }else{
      assert.equal(parseInt(p.answer,10),[...mid.hands.West,...mid.hands.East].filter(c=>c[1]===s.contract[1]).length);
    }
    assert.match(render(s),/What if you chose the other level/);
  }
});
test('A defensive comparison follows the public trick and leaves the actual result intact',()=>{
  for(const v of [0,1,2,3]){
    const {phases,s,record}=deal(defender,v);
    const m=phases.midway,suit=m.tricks[0].plays[0].card[1];
    assert.equal(Number(B.panel(m).answer),[...m.hands.North,...m.hands[m.declarer]].filter(c=>c[1]===suit).length);
    const decision=s.decisions.find(d=>d.continuation);
    assert(decision);
    assert.match(render(s),new RegExp('Compare plays on trick '+decision.trick));
    const review=B.reviewBoard(defender,v,s.actions);
    assert(review.indexOf('Compare plays')<review.indexOf('Reveal the four'));
    assert.deepEqual(B.result(s),record.result);
  }
});
test('A saved auction without the new role question retains the original mid-board question',()=>{
  const old=deal(declarer,0,s=>s.phase==='roles'?'West':undefined);
  assert.match(B.panel(old.phases.midway).title,/Recount/);
  assert.equal(old.s.decisions.filter(d=>d.skill==='turn').length,1);
  assert.match(B.reviewBoard(declarer,0,old.s.actions),/Reveal the four/);
  const recovery=deal(declarer,2,s=>s.phase==='auction'?'Pass':undefined);
  assert(recovery.s.recovery);
  assert.deepEqual(recovery.phases.leader.hands,B.resume(declarer,2,['Pass','0','assigned']).hands);
  assert.doesNotMatch(render(recovery.s),/What if you chose the other level/);
});
test('A defensive pass cannot mask a missed rebid. Extra declarer evidence preserves earlier attempts',()=>{
  const save=(id,boards)=>storage.set('table-study.bridge-course.v1.'+id,JSON.stringify({
    at:course.byId.get(id).steps.length,marks:{},boards:boards.slice(0,2),extraDeclarerBoards:boards.slice(2),version:5
  }));
  const missed=deal(declarer,0,s=>s.phase==='auction' && s.auction.length?'Pass':undefined).record;
  save(declarer,[missed]);
  save(defender,[deal(defender,0).record]);
  assert.equal(course.certification().bid,'Revisit on a fresh board');
  save(declarer,[missed,deal(declarer,1,s=>s.phase==='auction' && s.auction.length?'Pass':undefined).record,deal(declarer,2).record]);
  assert.equal(course.certification().bid,'Independent');
  const saved=course.load(course.byId.get(declarer));
  assert.equal(saved.boards.length,3);
  assert.equal(saved.boards[0].result.skills.bid,false);
});
