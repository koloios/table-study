'use strict';

const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const score = require('./helpers/bridge-score.cjs');

const source = readFileSync(path.join(__dirname, '../assets/bridge-strategy.js'), 'utf8');
const lessons = JSON.parse(JSON.stringify(vm.runInNewContext(source + '\nBridgeStrategy')));
const unit = id => lessons.find(l => l.id === id);
function decision(id, promptFragment) {
  const items = unit(id).steps.filter(s => s.prompt.includes(promptFragment));
  assert.equal(items.length, 1, id + ': ' + promptFragment);
  return items[0];
}
const accepted = s => s.correct.map(i => s.choices[i]);
const answer = (id, fragment) => accepted(decision(id, fragment))[0];

test('each authored unit has a guided comparison, independent assessment and a fresh retry for every assessed skill', () => {
  assert.equal(lessons.map(l => l.id).join(' '),
    'score game auction open respond fit declare-board defend-board finesse distribution manage-lead suit-plan signals conventions competition mixed-boards');
  for (const l of lessons) {
    assert(l.title && l.intro);
    assert.deepEqual(new Set(l.steps.map(s => s.phase)), new Set(['Guided','Compare','Check','Retry']), l.id);
    const skills = new Set(['turn','plan','defence','score','bid']);
    for (const s of l.steps) {
      assert(skills.has(s.skill), l.id);
      assert(s.scene && s.prompt && s.hint && s.why, l.id);
      assert(s.choices.length >= 2 && new Set(s.choices).size === s.choices.length, s.prompt);
      assert(s.correct.length && s.correct.every(n => Number.isInteger(n) && n >= 0 && n < s.choices.length), s.prompt);
      if (s.phase === 'Check') {
        assert(l.steps.some(t => t.phase === 'Retry' && t.skill === s.skill && (t.scene !== s.scene || t.hand?.join() !== s.hand?.join()) && t.prompt !== s.prompt), s.prompt);
      }
    }
    assert(new Set(l.steps.map(s => s.correct[0])).size > 1, l.id);
  }
  const mixed = unit('mixed-boards').steps.filter(s => s.phase === 'Check');
  assert.deepEqual(mixed.map(s => s.skill), ['bid','plan','defence']);
  assert.match(accepted(mixed[0])[0], /best unbid suit/);
  assert.match(accepted(mixed[1])[0], /Q♦.*West/);
  assert.match(accepted(mixed[2])[0], /K♦.*A♦/);
});

test('every opening hand has thirteen distinct cards, the advertised strength and the agreed opening', () => {
  const opening = unit('open').steps;
  const expected = [
    [16,'4333','1NT'], [16,'6322','1♠'], [13,'6322','1♦'],
    [13,'4432','1♣'], [16,'4432','1NT'], [3,'4333','Pass'], [15,'5332','1NT']
  ];
  assert.equal(opening.length, expected.length);
  for (const [i,s] of opening.entries()) {
    assert.equal(s.hand.length, 13);
    assert.equal(new Set(s.hand).size, 13);
    assert(s.hand.every(c => /^[2-9TJQKA][♠♥♦♣]$/.test(c)));
    const points = s.hand.reduce((sum,c) => sum + ({A:4,K:3,Q:2,J:1}[c[0]] || 0), 0);
    const shape = Array.from('♠♥♦♣', suit => s.hand.filter(c => c[1] === suit).length).sort((a,b) => b-a).join('');
    assert.deepEqual([points,shape,accepted(s)[0].split(',')[0]], expected[i], s.hand.join(' '));
  }
});

test('scored decisions use the contracted trick count, correct bonus, vulnerability and scoring side', () => {
  const cases = [
    ['score','score slip',2,'♥',8,false,false,1],
    ['score','does your side record',3,'♣',8,true,false,-1],
    ['score','Score it',2,'♦',9,false,false,1],
    ['score','do the defenders score',1,'NT',6,false,false,-1],
    ['game','How much do you earn',3,'NT',9,false,false,1],
    ['defend-board','Record the score',4,'♠',9,true,false,-1],
    ['defend-board','score do you record',2,'♠',8,false,false,-1],
    ['competition','What do the defenders score?',2,'♥',6,true,true,-1],
    ['competition','score for South’s side',2,'♥',6,false,true,-1]
  ];
  for (const [id, fragment, level, strain, tricks, vulnerable, doubled, side] of cases) {
    const step = unit(id).steps.find(s => s.prompt.includes(fragment) &&
      !(id === 'competition' && s.phase === 'Compare'));
    assert.equal(Number(accepted(step)[0].replace('−','-')), side * score(level,strain,tricks,vulnerable,doubled), step.prompt);
  }
  assert.equal(score(2,'NT',9,false), 150);
  assert.equal(score(3,'NT',9,true) - score(2,'NT',9,true), parseInt(answer('game','What is the gain')));
  assert.equal(score(2,'NT',8,false) - score(3,'NT',8,false), Number(answer('game','How much does trying')));
});

test('worked auctions advance legally and identify declarer, dummy and leader by seat', () => {
  const seats = ['North','East','South','West'];
  const bids = /([1-7])(NT|[♣♦♥♠])/g;
  const rank = ([,level,strain]) => (+level-1) * 5 + ['♣','♦','♥','♠','NT'].indexOf(strain);
  function roles(id, prompt, bidSeats) {
    const s = decision(id,prompt);
    const calls = Array.from(s.scene.matchAll(bids));
    assert.equal(calls.length, bidSeats.length, s.scene);
    assert(calls.every((call,i) => i === 0 || rank(call) > rank(calls[i-1])), s.scene);
    const final = calls.at(-1)[2];
    const side = seats.indexOf(bidSeats.at(-1)) % 2;
    const index = calls.findIndex((call,i) => call[2] === final && seats.indexOf(bidSeats[i]) % 2 === side);
    const decl = seats.indexOf(bidSeats[index]);
    return [seats[decl],seats[(decl+2)%4],seats[(decl+1)%4]];
  }
  assert.deepEqual(roles('auction','Who declares', ['South','North']), ['South','North','West']);
  assert.match(answer('auction','Who declares'), /^South, eight/);
  const [, , leader] = roles('auction','Who makes the opening lead', ['North','South','North']);
  assert.equal(answer('auction','Who makes the opening lead'), leader);
  const [d, dummy, lead] = roles('auction','Where are declarer', ['East','West','East']);
  assert.equal(answer('auction','Where are declarer'), d+' declares, '+dummy+' is dummy, '+lead+' leads');
  const [, , retryLeader] = roles('auction','Where does the opening lead', ['North','South']);
  assert(answer('auction','Where does the opening lead').startsWith(retryLeader));
});

test('suit splits enumerate hidden slots and a low-card observation filters the finesse sample', () => {
  let total = 0, split = 0;
  for (let first=0; first<26; first++)
    for (let second=first+1; second<26; second++)
      for (let third=second+1; third<26; third++) {
        total++;
        const west = [first,second,third].filter(n => n < 13).length;
        if (west === 1 || west === 2) split++;
      }
  assert.equal(total, 2600);
  const splitDecision = decision('distribution','How many ways');
  assert.equal(Number(accepted(splitDecision)[0].replace(',','')),split);
  assert(splitDecision.why.includes((split / total * 100)+'%'));
  const westKing = Array.from({length:50}, (_,i) => ({west:true, playsLow:i<25}));
  const eastKing = Array.from({length:50}, () => ({west:false, playsLow:true}));
  const observed = westKing.concat(eastKing).filter(deal => deal.playsLow);
  assert.equal(answer('finesse','Within this model'), observed.filter(deal => deal.west).length+' out of '+observed.length);
});

test('the mixed declarer checkpoint works against both guarded king placements and every legal East reply', () => {
  const item = decision('mixed-boards','Which line can still deliver two diamond tricks?');
  assert.match(item.scene, /2♦.*A♦ Q♦.*West follows low/);
  const choice = accepted(item)[0].match(/([AQ])♦/)[1];
  const beats = (a,b) => '23456789TJQKA'.indexOf(a) > '23456789TJQKA'.indexOf(b);
  function takesBoth(dummyCard, westKing) {
    // After South's two and West's three: all remaining cards in these two tricks are diamonds.
    const westLeft = westKing ? 'K' : '7';
    const east = westKing ? ['6','7'] : ['6','K'];
    const dummyLeft = dummyCard === 'Q' ? 'A' : 'Q';
    return east.every((eastFirst,i) =>
      beats(dummyCard,eastFirst) && [westLeft,east[1-i],'4'].every(c => beats(dummyLeft,c)));
  }
  assert.equal(takesBoth(choice,true), true);
  assert.equal(takesBoth(choice,false), false);
  assert.equal(takesBoth('A',true), false);
  assert.equal(takesBoth('A',false), false);
});

test('The club ruff in the suit-plan retry wins against every permitted defensive response',()=>{
  const B=require('../assets/bridge-board.js');
  const retry=unit('suit-plan').steps.find(s=>s.phase==='Retry');
  assert.match(retry.scene,/four spades/i);
  assert.match(retry.scene,/West and East must both follow clubs/);
  assert.match(retry.scene,/void in clubs/);
  assert.deepEqual(accepted(retry),['A club to ruff in dummy']);
  const ranks=[...'23456789TJQKA'];
  let responses=0;
  for(const south of ranks)for(const west of ranks)for(const east of ranks){
    if(new Set([south,west,east]).size!==3)continue;
    for(const trump of ranks){
      const trick=[{seat:'South',card:south+'♣'}];
      for(const [seat,card] of [['West',west+'♣'],['North',trump+'♠'],['East',east+'♣']]){
        if(seat!=='North')assert.deepEqual(B.legal([card,trump==='A'?'K♠':'A♠'],trick),[card]);
        trick.push({seat,card});
      }
      assert.equal(B.winner(trick,'♠'),'North');
      responses++;
    }
  }
  assert.equal(responses,13*12*11*13);
});
