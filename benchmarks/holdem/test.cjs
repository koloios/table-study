'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {deck,score,exact}=require('./equity.cjs');
const {cases,engine,request,random,shuffled,mira,sampled}=require('./spots.cjs');
const {menu,question,match}=require('./match.cjs');
const poker=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../assets/poker.js'),'utf8')+'\nPoker');
const reference=poker.best;
const production=require('../../assets/heads-up.js')(poker);

test('The fast seven-card evaluator orders hands and ties like the live evaluator',()=>{
  assert.deepEqual([...poker.deck],deck);
  const rng=random(999);
  const hands=['A♠ 2♠ 3♠ 4♠ 5♠ K♦ Q♠','A♠ 2♣ 3♦ 4♣ 5♦ 8♠ T♣','A♠ A♣ A♥ K♠ K♣ K♥ 5♠',
    '8♠ 8♣ 8♥ 8♦ A♠ T♠ 2♣','J♠ J♦ 9♠ 9♦ 8♠ 8♦ A♥','A♠ K♠ 9♠ 7♠ 3♠ 2♠ 4♠'].map(s=>s.split(' '));
  for(let i=0;i<4000;i++)hands.push(shuffled(deck,rng).slice(0,7));
  const samples=hands.map(cards=>[reference(cards).score,score(cards)]).sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<samples.length;i++)assert.equal(Math.sign(samples[i][1]-samples[i-1][1]),Math.sign(samples[i][0]-samples[i-1][0]));
  const split=exact(['2♠','3♠'],['A♥','K♥','Q♥','J♥','T♥'],['A♠','A♦']);
  assert.deepEqual(split,{wins:0,ties:1,total:1,equity:0.5});
});

test('Exact labels change within each pair, with no overlap between possible private and visible cards',()=>{
  const all=[...cases()];
  assert.equal(all.length,512);
  const {casesSHA256,models}=require('./results.json');
  assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(all)).digest('hex'),casesSHA256);
  for(const [name,{choices}] of Object.entries(models)){
    assert.match(choices,/^[CF]{512}$/);
    if(['sampled','mira'].includes(name)){
      const policy=name==='sampled'?sampled:mira;
      assert.equal(all.map(s=>policy(s,194817+s.pair)[0]).join(''),choices);
    }else{
      const {short,reversed,wasm}=models[name];
      assert.equal(all.filter((s,i)=>(short[i]==='C')===(s.ev>0)).length,name==='laya'?512:251);
      assert.equal([...reversed].filter((c,i)=>c!==choices[8*i]).length,name==='laya'?0:53);
      assert.equal([...wasm.choices].length,32);
      for(let j=0;j<16;j++)assert.equal(wasm.choices.slice(j*2,j*2+2),choices[j*32]+reversed[j*4]);
    }
    const correct=all.filter((s,i)=>(choices[i]==='C')===(s.ev>0)).length;
    assert.equal(correct,{laya:256,d1:252,mira:291,sampled:496}[name]);
  }
  const seen=new Set();
  const totals=[1712304,990,44,1];
  for(let i=0;i<all.length;i+=2){
    const a=all[i],b=all[i+1];
    assert.equal(a.pair,i/2);
    assert.equal(a.pair,b.pair);
    assert.deepEqual([...a.hand,...a.board,...a.opponents.flat()],[...b.hand,...b.board,...b.opponents.flat()]);
    assert.equal(new Set([...a.hand,...a.board,...a.opponents.flat()]).size,6+a.board.length);
    assert(a.ev*b.ev<0);
    assert.equal(a.cost===b.cost,a.change==='range');
    assert.equal(a.weight===b.weight,a.change==='price');
    assert.deepEqual(request(a).choices,request(b).choices);
    const idx=['preflop','flop','turn','river'].indexOf(a.street);
    if(!seen.has(a.street)){
      seen.add(a.street);
      assert.equal(exact(a.hand,a.board,a.opponents[0]).total,totals[idx]);
      const action=production.chooseAction({seat:0,actor:0,hand:a.hand,board:a.board,
        legal:{minRaiseTo:null,toCall:a.cost,potIfCalled:a.pot}},random(194817+a.pair));
      assert.equal(action.type,mira(a,194817+a.pair).toLowerCase());
    }
    for(const s of [a,b]){
      assert(s.cost>0 && s.cost<=s.pot/2-4);
      assert(Math.abs(s.ev)>=0.025*s.pot);
      const prompt=request(s);
      assert.deepEqual(Object.keys(prompt),['state','instructions','choices']);
      assert.equal(Math.sign(s.ev),Math.sign(Math.round(s.share*10000)-Math.round(10000*s.cost/s.pot)));
    }
  }
  assert.equal(seen.size,4);
});

test('The model gets only its own hand, public betting and legal unique options',()=>{
  for(let seed=0;seed<80;seed++){
    const rng=random(seed);
    const g=engine.create({button:seed%2,stacks:[seed+1,199-seed],rng});
    while(!g.view(0).result){
      const v=g.view(g.view(0).actor),moves=menu(v),actions=[...moves.values()];
      const original=question(v,0.5,[...moves.keys()]);
      const altered=question({...v,opponentHand:['A♣','K♥'],deck:deck,deckSeed:22,result:{winner:1}},0.5,[...moves.keys()]);
      assert.deepEqual(original,altered);
      assert.equal(new Set(actions.map(a=>a.to??a.type)).size,actions.length);
      for(const a of actions)if(a.type==='raise')assert(a.to>=v.legal.minRaiseTo && a.to<=v.legal.maxRaiseTo);
      g.act(actions[Math.floor(rng()*actions.length)]);
    }
  }
});

test('Switching seats on an identical deal cancels self-play profit exactly',async()=>{
  const result=await match(null,64);
  assert.equal(result.bb100,0);
  assert.equal(result.halfWidth95,0);
  for(let i=0;i<result.actions.length;i+=2)assert.deepEqual(result.actions[i],result.actions[i+1]);
  await assert.rejects(match(async()=>({choice:'invalid'}),2),/Invalid choice/);
});

test('The sampled policy never consumes the oracle fields',()=>{
  const row={hand:['J♣','9♣'],board:['K♦','J♥','8♣','4♠','2♦'],opponents:[['K♠','K♥'],['7♥','5♥']],pot:80,cost:20};
  assert.equal(sampled({...row,weight:1,ev:99,share:1},1),'Fold');
  assert.equal(sampled({...row,weight:0,ev:-99,share:0},1),'Call');
});

test('The saved model traces play legally in the unmodified table engine',()=>{
  const {models}=require('./results.json');
  for(const m of [models.laya,models.d1]){
    const {actions,pairs,bb100,predictions}=m.match;
    assert.equal(actions.length,pairs*2);
    let net=0,choices=0;
    for(const [j,history] of actions.entries()){
      const i=Math.floor(j/2),seat=j%2;
      const stacks=[[100,100],[60,140],[160,40],[20,180]][i%4];
      const g=production.create({button:(i>>2)%2,stacks,rng:random(279031+i*9733)});
      for(const a of history){
        if(g.view(0).actor===seat)choices++;
        g.act(typeof a==='number'?{type:'raise',to:a}:{type:a});
      }
      const end=g.view(seat);
      assert(end.result);
      net+=end.stacks[seat]-stacks[seat];
    }
    assert.equal(choices,predictions);
    assert.equal(net/2/actions.length*100,bb100);
  }
});
