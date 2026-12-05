'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const files=['progress','card-notes','poker','value-betting','mixed-river'];
const key='table-study.intermediate.mixed-river.v1';
const records=new Map();
const storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
function openTab(storage,locks) {
  const context=vm.createContext({localStorage:storage,navigator:{locks},document:{},
    FormData:class {constructor(entries){return entries;}}});
  for(const f of files)vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',f+'.js'),'utf8'),context);
  const lesson=vm.runInContext('MixedRiver',context);
  let html,nodes;
  const root={
    set innerHTML(markup){html=markup;nodes=new Map();},
    querySelector(name){if(!nodes.has(name))nodes.set(name,{focus(){}});return nodes.get(name);}
  };
  const mount=()=>lesson.mount(root,(label,cards)=>'<div>'+label+' '+cards.join(' ')+'</div>');
  mount();
  const handler=()=>root.querySelector('form').onsubmit;
  return {root,lesson,mount,handler,html:()=>html,
    submit:(read,action,chips)=>handler()(event(read,action,chips)),
    next:()=>root.querySelector('[data-next]').onclick(), replay:()=>root.querySelector('[data-replay]').onclick()};
}
function event(read,action,chips) {
  return {preventDefault(){},target:new Map(Object.entries({read,action,chips}))};
}
const a=openTab(storage),b=openTab(storage);
assert.equal(a.lesson.status(),'new');
const stale=b.handler();
for(const invalid of [['bad','call','4'],['bet','check','4'],['bet','call',' '],['bet','call','Infinity']]) {
  a.submit(...invalid);assert.equal(a.lesson.status(),'new');
}
const initialMove=a.handler();
const expected=[
  ['bet','call','4','¼ × 48 − 8 = <strong>+4', 'Call'],
  ['check','large','30','(−24 + 56 + 56 + 32) ÷ 4 = <strong>+30','Bet 24'],
  ['bet','fold','-4','¼ × 80 − 24 = <strong>−4','Fold'],
  ['check','small','24','(−24 + 56 + 32 + 32) ÷ 4 = <strong>+24','Bet 8']
];
const originalTables=[];
for(const [i,[read,action,chips,calculation,best]] of expected.entries()) {
  const before=a.html();
  originalTables.push(before.split('<section class="panel decision-panel">')[0].replace(/Decision [1-4] of 4/,'Decision'));
  assert.match(before,/<h2 data-focus tabindex="-1">Decision/);
  assert.match(before,new RegExp('Decision '+(i+1)+' of 4'));
  assert.doesNotMatch(before,/class="calc"|data-next|earns the most\.<\/strong>/);
  a.submit(read,action,chips);
  const answered=a.html();
  assert.match(answered,/All three predictions match/);
  assert(answered.includes(calculation));
  assert(answered.includes('<strong>'+best+' earns the most.'));
  if(i%2)assert(answered.includes('= <strong>+28 chips</strong>'));
  if(i===2)assert(answered.includes('Calling went from +4 to −4'));
  if(i===3)assert(answered.includes('Betting 24 went from +30 to +24'));
  a.mount();assert.equal(a.html(),answered);
  if(i===0) {
    stale(event('random','fold','9'));
    assert.equal(b.html(),answered);
    assert.equal(b.lesson.status(),'resume');
  }
  a.next();
}
assert.equal(originalTables[0].replace('bets 8 into','bets 24 into'),originalTables[2]);
const fromBigCall=originalTables[1].lastIndexOf('Calls 24');
assert.equal(originalTables[1].slice(0,fromBigCall)+'Folds to 24'+originalTables[1].slice(fromBigCall+'Calls 24'.length),originalTables[3]);
assert.match(a.html(),/matched on 4 of 4/);
assert.equal(a.lesson.status(),'complete');
assert.match(a.html(),/href="#table"/);
a.replay();
assert.match(a.html(),/bets 24 into/);
assert.equal(a.lesson.status(),'resume');
initialMove(event('bet','call','4'));
assert.equal(JSON.parse(records.get(key)).answers.length,0);
for(const i of [2,3,0,1]) {
  const [read,action,chips]=expected[i];
  if(i===2) a.submit('random','call','7');
  else a.submit(read,action,chips);
  if(i===2) assert.match(a.html(),/Review your prediction/);
  a.next();
}
assert.match(a.html(),/matched on 3 of 4/);
assert.match(a.html(),/Your estimate for calling 24: \+7/);

let queued;
const c=openTab(storage,{request(k,fn){assert.equal(k,key);queued=fn;return Promise.resolve();}});
c.replay();c.root.isConnected=false;queued();
assert.equal(c.lesson.status(),'complete');
for(const raw of ['bad json',JSON.stringify({at:1,run:0,answers:[]})]) {
  records.set(key,raw);
  assert.equal(openTab(storage).lesson.status(),'new');
}
const privateTab=openTab({getItem(){return null;},setItem(){throw Error('QuotaExceeded');}});
privateTab.submit('bet','call','4');privateTab.mount();
assert.equal(privateTab.lesson.status(),'resume');
assert.match(privateTab.html(),/All three predictions match/);
console.log('Four river decisions, single-change replays, exact EVs, first predictions and saved progress passed.');

// Each kind of miss offers one fresh problem tied to the decision that produced it.
for(const [i,overrides,title,answer] of [
  [2,{read:'random',action:'call',chips:0},'Find the hands behind the bet',1],
  [1,{read:'random'},'Separate checks from calls',1],
  [0,{action:'fold'},'Compare your wins with the call price',1],
  [1,{action:'check'},'Find the weaker callers',1],
  [2,{chips:0},'Price one fresh call',0],
  [3,{chips:0},'Count the chips when she folds',1]
]) {
  const answers=expected.map(([read,action,chips])=>({read,action,chips:Number(chips)}));
  Object.assign(answers[i],overrides);
  records.set(key,JSON.stringify({at:4,run:0,answers}));
  const tab=openTab(storage);
  assert(tab.html().includes('<h3>'+title+'</h3>'));
  assert.equal((tab.html().match(/<form data-drill/g)||[]).length,1);
  const submit=tab.root.querySelector('[data-drill]').onsubmit;
  submit({preventDefault(){},target:new Map([['choice',String(answer)]])});
  assert.match(tab.html(),/<strong>Correct\.<\/strong>/);
  assert.doesNotMatch(tab.html(),/<form data-drill/);
  tab.mount();
  assert.match(tab.html(),/<strong>Correct\.<\/strong>/);
}
