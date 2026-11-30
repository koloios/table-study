/* Run with node tests/assessment.cjs. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const key = 'table-study.assessment.v1';
function tab(storage, seed) {
  const context = vm.createContext({localStorage:storage});
  for (const file of ['poker','card-notes','progress','assessment']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/'+file+'.js'),'utf8'),context);
  }
  vm.runInContext('Math.random = () => '+(seed+0.1)/12,context);
  const api = vm.runInContext('Assessment',context);
  const root = {
    nodes:{}, isConnected:true,
    set innerHTML(value) {
      this.html=value;
      this.nodes={'h1':{focus(){}}};
      for (const m of value.matchAll(/data-(next|drill|replay)>/g)) this.nodes['[data-'+m[1]+']']={};
      if (value.includes('<form')) this.nodes.form={elements:{action:{value:''},reason:{value:''}}};
    },
    querySelector(name) {return this.nodes[name] || null;}
  };
  const click = name => root.nodes['[data-'+name+']'].onclick();
  function answer(action,reason) {
    const form=root.nodes.form;
    form.elements.action.value=action;
    form.elements.reason.value=String(reason);
    form.onsubmit({preventDefault(){}});
  }
  api.mount(root);
  return {api,root,click,answer};
}
function storage() {
  const values=new Map();
  return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
}

// Both orders of the flop cases charge the same price. Replays switch the correct horizon
// and change the river action, so memorising the first action cannot pass the next run.
for (let seed=0;seed<12;seed++) {
  const store=storage();
  const learner=tab(store,seed);
  const state=()=>JSON.parse(store.getItem(key));
  const {root,click,answer,api}=learner;
  assert.equal(api.status(),'new');
  assert.ok(!root.html.includes('Decision review'));
  assert.match(root.html,/name="action" value="Call" required> Call<\/label>/);
  assert.doesNotMatch(root.html,/Call [0-9]+<\/label>/);
  answer('Fold','');
  answer('',0);
  assert.equal(state(),null);
  answer('Fold',1);
  assert.match(root.html,/You folded. Your hand ends here/);
  assert.match(root.html,/Review the calculation/);
  assert.match(root.html,seed%2?/7 more/:/4 more/);
  assert.equal(api.status(),'resume');
  const reopened=tab(store,5);
  assert.match(reopened.root.html,/Decision review/);
  click('next');
  assert.ok(root.html.includes('Heads-up with 20'));
  assert.match(root.html,seed%2?/their last chips/:/40 left/);
  answer('Fold',0);
  assert.match(root.html,/9 ÷ 47 ≈ 19.1%/);
  assert.match(root.html,/37 ÷ 46/);
  assert.match(root.html,seed%2?/buys both cards/:/buys the turn/);
  click('next');
  answer(seed%2?'Fold':'Call',0); // Right count and wrong action must be recorded independently.
  assert.match(root.html,/Reasoning correct/);
  assert.match(root.html,/earns fewer chips/);
  assert.match(root.html,seed%2?/12 ÷ 48 = 25%/:/18 ÷ 60 = 30%/);
  assert.match(root.html,seed%2?/2 ÷ 4 = 50%/:/1 ÷ 4 = 25%/);
  click('next');
  assert.equal(api.status(),'complete');
  assert.match(root.html,/Next · Choose a preflop line/);
  assert.match(root.html,/Fresh drill · Position and call cost/);
  const firstAnswers=state().answers;
  click('drill');
  assert.match(root.html,seed%2?/You are the big blind/:/You are the small blind/);
  answer('Call',0);
  assert.deepEqual(firstAnswers,state().answers);
  assert.equal(state().drill.reason,0);
  assert.match(tab(store,seed).root.html,/First-try results/);
  click('replay');
  assert.match(root.html,/Hand 1 of 3/);
  assert.equal(state().answers.length,0);
  answer('Call',0);click('next');
  assert.match(root.html,seed%2?/40 left/:/their last chips/);
  answer('Call',0);click('next');
  answer(seed%2?'Fold':'Call',0);
  assert.match(root.html,/earns the most chips/);
  click('next');
  assert.match(root.html,/Fresh drill · Draw odds/);
}

// A correct river count paired with a lower-EV action warrants a fresh river problem.
for (const missed of ['flop','river']) {
  const {root,answer,click}=tab(storage(),0);
  answer('Fold',0);click('next');
  answer('Fold',missed==='flop'?2:0);click('next');
  answer(missed==='river'?'Call':'Fold',0);click('next');
  click('drill');
  if (missed==='flop') {
    assert.match(root.html,/their last chips/);
    answer('Call',0);
    assert.match(root.html,/buys both cards/);
  } else {
    assert.match(root.html,/bets their last 12/);
    answer('Call',0);
    assert.match(root.html,/2 ÷ 4 = 50%/);
    assert.match(root.html,/earns the most chips/);
  }
}

// A stale answer, stale navigation, and a callback from a detached route cannot overwrite the latest response.
{
  const store=storage();
  const first=tab(store,0), second=tab(store,1);
  first.answer('Fold',2);
  second.answer('Call',0);
  assert.match(second.root.html,/another tab/);
  assert.match(second.root.html,/You folded/);
  first.click('next');
  second.click('next');
  assert.match(second.root.html,/Hand 2 of 3/);
  second.root.isConnected=false;
  second.answer('Call',0);
  assert.equal(JSON.parse(store.getItem(key)).answers.length,1);
}

// Corrupt records recover cleanly. A blocked store can still resume within the session.
{
  const store=storage();
  for (const bad of ['{','null','{"at":0,"seed":0,"answers":[{}]}']) {
    store.setItem(key,bad);
    const learner=tab(store,3);
    assert.equal(learner.api.status(),'new');
    assert.match(learner.root.html,/Hand 1 of 3/);
  }
  const disabled=tab({getItem(){throw Error('denied');}},0);
  disabled.answer('Fold',0);
  assert.equal(disabled.api.status(),'resume');
  disabled.click('next');
  disabled.api.mount(disabled.root);
  assert.match(disabled.root.html,/Hand 2 of 3/);
}
console.log('Independent assessment passed for every seed, replay, first answers, remediation, recovery and stale actions.');
