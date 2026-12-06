'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../assets/bridge-foundations.js'),'utf8');
const lessons = vm.runInNewContext(source+'\nBridgeFoundations');
const seats=['North','East','South','West'];
const card=/^(?:[2-9TJQKA])[♣♦♥♠]$/;

assert.equal(Array.from(lessons,l=>l.id).join(' '),'seat follow contract save-winner count establish entry full-nt trump draw-trumps opening-lead defend');
for(const unit of lessons) {
  assert(unit.title && unit.intro);
  for(const phase of ['Guided','Compare','Check','Retry']) assert(unit.steps.some(s=>s.phase===phase),unit.id+' needs '+phase);
  assert(unit.steps.findIndex(s=>s.phase==='Guided')<unit.steps.findIndex(s=>s.phase==='Check'));
  for(const step of unit.steps) {
    assert(step.scene && step.prompt && step.hint && step.why);
    assert(step.choices.length>=2 && step.correct.length);
    assert(step.correct.every(i=>Number.isInteger(i)&&i>=0&&i<step.choices.length));
    if(step.phase==='Check')assert(unit.steps.some(s=>s.phase==='Retry'&&s.skill===step.skill));
    if(step.seat)assert(seats.includes(step.seat));
    if(step.trick) {
      assert(step.trick.length>0 && step.trick.length<=4);
      for(const [i,[actor,played]] of step.trick.entries()) {
        assert(seats.includes(actor) && card.test(played));
        if(i>0)assert.equal(actor,seats[(seats.indexOf(step.trick[i-1][0])+1)%4]);
        assert(!step.hand?.includes(played),'A played card must leave South’s hand');
      }
      assert.equal(new Set(step.trick.map(p=>p[1])).size,step.trick.length);
      if(step.seat && step.trick.length<4)assert.equal(step.seat,seats[(seats.indexOf(step.trick.at(-1)[0])+1)%4]);
    }
    if(step.hand)assert(step.hand.every(c=>card.test(c))&&new Set(step.hand).size===step.hand.length);
  }
}
const question=(id,words)=>lessons.find(l=>l.id===id).steps.find(s=>s.prompt.includes(words));
const answer=(id,words)=>{const s=question(id,words);return s.choices[s.correct[0]];};
assert.equal(question('seat','It is your turn').hand.join(' '),'A♣');
assert.equal(question('seat','It is your turn').seat,'South');
assert.equal(question('seat','It is your turn').trick.map(([seat,c])=>seat+' '+c).join(' / '),'West 5♣ / North Q♣ / East 8♣');
assert.equal(question('seat','Who plays the second card?').seat,undefined);
assert.equal(question('contract','Which hand does South choose').seat,undefined);
assert.equal(answer('follow','Play a card'),'A♥');
assert.equal(answer('trump','Choose a legal play'),'4♥');
assert.equal(answer('trump','Choose your card'),'3♣');
assert.equal(answer('trump','Which card wins this trick now?'),'9♦');

// Verify the authored sure-trick claims against every legal defensive reply.
// All four hands are known to this checker. Only the author’s public clues go on screen.
function canMake(hands, firstCard, needed, trump='') {
  const size=hands[0].length;
  assert(hands.every(h=>h.length===size));
  assert.equal(new Set(hands.flat()).size,4*size);
  const rank=c=>'23456789TJQKA'.indexOf(c[0]);
  function solve(hands,actor,trick,target) {
    if(target===0)return true;
    if(Math.max(...hands.map(h=>h.length))<target && !trick.length)return false;
    const held=hands[actor];
    if(!held.length)return false;
    const following=held.filter(c=>trick.length&&c[1]===trick[0].card[1]);
    const legal=following.length?following:held;
    const test=chosen=>{
      const remaining=hands.slice();
      remaining[actor]=held.filter(c=>c!==chosen);
      const plays=[...trick,{seat:actor,card:chosen}];
      if(plays.length<4)return solve(remaining,(actor+1)%4,plays,target);
      const led=plays[0].card[1];
      const power=c=>(c[1]===trump?32:c[1]===led?16:0)+rank(c);
      const win=plays.reduce((a,b)=>power(b.card)>power(a.card)?b:a).seat;
      return solve(remaining,win,[],target-(win%2===0?1:0));
    };
    if(held.length===size && !trick.length && actor===2 && hands.every(h=>h.length===size)){
      assert(legal.includes(firstCard));return test(firstCard);
    }
    return actor%2===0?legal.some(test):legal.every(test);
  }
  return solve(hands,2,[],needed);
}
const layout=(north,east,south,west)=>[north,east,south,west].map(h=>h.split(' '));
const safe=layout('2♣ 3♣ 4♣ K♦ 3♦','8♣ 7♣ 6♣ 7♦ 6♦','K♣ Q♣ J♣ A♦ 2♦','A♣ Q♦ J♦ T♦ 9♦');
const unsafe=safe.map(h=>h.map(c=>c==='9♦'?'A♠':c));
assert(canMake(safe,'K♣',4));
assert(!canMake(unsafe,'K♣',4));
assert.deepEqual(Array.from(question('establish','What happens if you lead').hand),safe[2]);
const entry=layout('K♣ Q♣ J♣','9♣ K♦ 3♠','A♣ 2♣ 2♦','T♣ A♦ 2♠');
assert(canMake(entry,'A♣',3));assert(!canMake(entry,'2♣',3));
const extra=entry.map(h=>h.map(c=>c==='2♦'?'A♦':c==='A♦'?'2♦':c));
assert(canMake(extra,'A♣',3));assert(canMake(extra,'2♣',3));
const cross=layout('A♠ A♣','9♠ 7♣','2♠ 5♦','K♠ A♦');
assert(canMake(cross,'2♠',2));
assert(!canMake(cross.map(h=>h.map(c=>c==='A♠'?'3♠':c)),'2♠',2));
const trumps=layout('2♥ 3♥ 4♥','5♠ K♥ Q♥','A♠ A♣ K♣','Q♣ J♣ 2♦');
assert(canMake(trumps,'A♠',3,'♠'));
assert(!canMake(trumps,'A♣',3,'♠'));
console.log('Bridge Foundations first turns, legal plays, prerequisites and exact end positions passed.');
