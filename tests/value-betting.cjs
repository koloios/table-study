'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function tab(storage, locks) {
  const context = vm.createContext({
    document:{}, localStorage:storage, navigator:{locks},
    FormData:class { constructor(input) {return input;} }
  });
  for (const file of ['progress','poker','card-notes','value-betting']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',file+'.js'),'utf8'),context);
  }
  return vm.runInContext('ValueBetting',context);
}
function root() {
  let html, nodes;
  return {
    set innerHTML(markup) {html=markup; nodes=new Map();},
    get innerHTML() {return html;},
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector,{focus(){}});
      return nodes.get(selector);
    }
  };
}
const records = new Map();
const storage = {getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
const lesson = tab(storage);
const {guided,independent,firstRead,secondRead} = lesson;
for (const [deal, calls, expected, expectedFolds] of [
  [guided,firstRead,[18,22,26],[0,0,0]],
  [guided,secondRead,[18,22,18],[0,0,2]],
  [independent[0],independent[0].calls,[18,15,6],[0,1,2]],
  [independent[1],independent[1].calls,[24,28,36],[0,0,0]],
  [independent[2],independent[2].calls,[30,35,30],[0,0,2]]
]) {
  assert.equal(new Set(deal.hands.map(h=>h.join())).size,4);
  for (const h of deal.hands) assert.equal(new Set([...deal.board,...deal.hero,...h]).size,9);
  const reports = lesson.analyze(deal,calls);
  assert.deepEqual(Array.from(reports,r=>r.ev),expected);
  assert.deepEqual(Array.from(reports,r=>r.rows.filter(row=>row.folded).length),expectedFolds);
  for (const report of reports) {
    const wager = deal[report.action] || 0;
    for (const {folded,result,chips} of report.rows) {
      const finalPot = deal.pot + (folded ? 0 : 2*wager);
      const gains = folded ? deal.pot : finalPot*(result+1)/2 - wager;
      assert.equal(chips,gains);
    }
  }
}
const submit = (el,action,count) => el.querySelector('form').onsubmit({
  preventDefault(){},target:new Map([['action',action],['count',count]])
});
const next = el => el.querySelector('[data-next]').onclick();
const key = 'table-study.intermediate.value.v1';
function checkStage(stage) {assert.equal(JSON.parse(records.get(key)).stage,stage);}
const a = root(), b = root(), other = tab(storage);
assert.equal(lesson.status(),'new');
lesson.mount(a);
other.mount(b);
const stale = b.querySelector('form').onsubmit;
assert.match(a.innerHTML,/Which hands call/);
assert.match(a.innerHTML,/aria-label="king of hearts"/);
assert.doesNotMatch(a.innerHTML,/data-next|chips on average<\/summary>/);
submit(a,'large');
assert.match(a.innerHTML,/prediction checks out/);
assert.match(a.innerHTML,/26 chips on average/);
next(a);
checkStage(1);
stale({preventDefault(){},target:new Map([['action','large']])});
assert.match(b.innerHTML,/Same hand · new read/);
assert.equal(JSON.parse(records.get(key)).pick,null);
assert.doesNotMatch(b.innerHTML,/chips on average<\/summary>/);
submit(b,'small');
other.mount(b);
assert.match(b.innerHTML,/prediction checks out/);
assert.match(b.innerHTML,/2 of 4 hands call. Once Mira calls, you beat 1 of those 2/);
next(b);
checkStage(2);
assert.doesNotMatch(b.innerHTML,/chips on average<\/summary>/);
submit(b,'check','');
assert.equal(JSON.parse(records.get(key)).pick,null);
submit(b,'check','1');
assert.match(b.innerHTML,/You predicted 1 weaker hand would call/);
assert.match(b.innerHTML,/Try this decision again/);
next(b);
checkStage(2);
submit(b,'check','0');
assert.match(b.innerHTML,/prediction checks out/);
const staleNext = b.querySelector('[data-next]').onclick;
other.mount(a);
next(a);
assert.equal(lesson.status(),'complete');
assert.match(a.innerHTML,/class="btn main" href="#intermediate\/mixed-river"/);
assert.match(a.innerHTML,/href="#table"/);
assert.match(a.innerHTML,/worked through the fresh hand/);
a.querySelector('[data-replay]').onclick();
staleNext();
assert.match(b.innerHTML,/Guided hand/);
assert.equal(lesson.status(),'resume');
for(const action of ['large','small']) {submit(b,action);next(b);}
assert.match(b.innerHTML,/32 in pot/);
submit(b,'large','3');
next(b);
assert.match(b.innerHTML,/first prediction/);
const blocked = tab({getItem(){throw new Error('denied');}});
const privateRoot = root();
blocked.mount(privateRoot);
submit(privateRoot,'large');
assert.equal(blocked.status(),'resume');
blocked.mount(privateRoot);
assert.match(privateRoot.innerHTML,/prediction checks out/);

// A detached lesson must ignore an action that was waiting for its Web Lock.
let queued;
const delayed = tab(storage,{request(k,fn){assert.equal(k,key);queued=fn;return Promise.resolve();}});
const detached = root();
delayed.mount(detached);
detached.querySelector('[data-replay]').onclick();
detached.isConnected=false;
queued();
assert.equal(delayed.status(),'complete');
console.log('River value-bet payouts, independent predictions, replay and stale-tab checks passed.');
