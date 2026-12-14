import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {engine,random} from '../spots.cjs';
import {sessionDeals,opportunities} from './deals.mjs';
import {context,features,forecast,emptyHistory,observe} from './forecast.mjs';
import {predict,fit,study} from './study.mjs';
import {simulateMira,responseView} from './mira.mjs';
import {fitTable} from './repeat.mjs';
import {build} from './build.mjs';
const load=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)));
const {model}=load('results.json');
const spot={pot:24,bet:12,board:['Q♥','Q♦','4♠','2♠','A♣'],turnBet:6};

test('Forecast input has no identifiers, actual cards, policy or future action',()=>{
  const session=sessionDeals('mira',1);
  for(const {spot} of session.deals)assert.deepEqual(Object.keys(spot),['board','pot','bet','turnBet']);
  const altered={...spot,hand:['K♦','K♠'],rival:['K♦','K♣'],family:'mira',fold:true};
  const h=emptyHistory();
  assert.deepEqual(forecast(model,altered,h),forecast(model,spot,h));
  assert.deepEqual(context(spot),context({...spot,board:['Q♣','Q♠','4♦','2♦','A♥']}));
  assert.throws(()=>context({...spot,bet:100}));
  assert.throws(()=>context({...spot,board:Array(5).fill('Q♥')}));
  assert.throws(()=>observe(h,spot,'check',0.4));
  const updated=observe(h,spot,'raise',0.2);
  assert.deepEqual(h,emptyHistory());
  assert.equal(updated.n,1);
  assert.equal(updated.folds,0);
  assert.deepEqual(updated,observe(h,spot,'call',0.2));
  assert.deepEqual(features(spot,updated).slice(-2),[-0.2/9,-0.2/9]);
});

test('A prediction precedes its own observation and history resets between opponents',()=>{
  const {deals}=sessionDeals('novel',3);
  const before=predict(model,deals);
  const after=predict(model,deals.map((d,i)=>i<10?d:{...d,action:d.action==='fold'?'call':'fold'}));
  assert.deepEqual(before.slice(0,10),after.slice(0,10));
  for(const key of ['public','frequency','constant','adaptive'])assert.equal(before[10][key],after[10][key]);
  assert.notEqual(before[11].adaptive,after[11].adaptive);
  assert.equal(before[opportunities-1].prior,opportunities-1);
  assert.equal(predict(model,deals.slice(30))[0].prior,0);
  const y=[0,0,0,1].map(y=>({x:[1],y}));
  assert(Math.abs(fit(y)[0]-Math.log(1/3))<1e-9);
});

test('Reconstructed decision inputs match the practice engine for all sizes and turn lines',()=>{
  for(const turn of [0,6,12])for(const size of [1/3,1/2,1,1.5]){
    const game=engine.create({button:1,rng:random(13)});
    for(const type of ['raise','call','check','check'])game.act({type,to:6});
    function check(pot,bet){
      game.act({type:'raise',to:bet});
      const v=game.view(1);
      const fake=responseView(v.board,v.hand,pot,bet);
      for(const k of Object.keys(fake))assert.deepEqual(fake[k],v[k],k);
      assert.deepEqual(engine.chooseAction(fake,random(17)),engine.chooseAction(v,random(17)));
    }
    if(turn){check(12,turn);game.act({type:'call'});}
    else{game.act({type:'check'});game.act({type:'check'});}
    const pot=game.view(0).pot;
    check(pot,Math.round(size*pot));
  }
});

test('Known-policy sampling rejects incompatible turn lines, keeps the same rival hand and masks the river',()=>{
  let previous,calls=0;
  const result=simulateMira(spot,v=>{
    assert.equal(new Set([...spot.board,...v.hand]).size,7);
    if(v.street==='turn'){
      assert.deepEqual(v.board,spot.board.slice(0,4));
      previous=v.hand;
      return {type:++calls%2?'call':'raise'};
    }
    assert.deepEqual(v.hand,previous);
    return {type:'fold'};
  },random(8),20);
  assert.deepEqual(result,{folds:10,accepted:10,probability:10.5/11});
  assert.equal(simulateMira(spot,()=>({type:'fold'}),random(7),3).probability,null);
  const table=fitTable([{deals:[{spot,action:'call'},{spot,action:'raise'},{spot,action:'fold'}]}],true);
  assert.equal(table.probability(spot),1.5/4);
});

test('Independent confirmation has 5000 fresh bets and includes every size',()=>{
  const r=load('repeat.json');
  assert.equal(r.overall.n,5000);
  assert.equal(r.bySize.reduce((a,b)=>a+b.n,0),5000);
  assert.equal(r.byTurn.reduce((a,b)=>a+b.n,0),5000);
  assert.equal(Object.keys(r.groups).length,12);
  assert.equal(r.cells.length,12);
  assert.equal(r.cells.reduce((a,b)=>a+b.n,0),5000);
  assert.equal(r.cells.reduce((a,b)=>a+b.folds,0)/5000,r.overall.actual);
  const html=build();
  assert(!html.includes('DATA_BLOCK'));
  assert(!/<script[^>]*src=|fetch\(/i.test(html));
  for(const {label,n,folds,predicted} of r.cells){
    const group=r.groups[label];
    assert(n>0&&folds<=n);
    assert.equal(predicted,Number(((group.folds+0.5)/(group.n+1)).toFixed(6)));
  }
  assert.equal(Object.values(r.groups).reduce((a,b)=>a+b.n,0),10000);
  assert(r.kept<=r.samples*r.overall.n);
  assert(!Object.values(load('results.json').sha256).includes(r.sha256));
});

test('The complete 70,000-decision experiment reproduces from the fixed seeds',()=>{
  assert.deepEqual(study(),load('results.json'));
});

import {offer,riverForecast} from './river.mjs';
import {experiment} from './play.mjs';

test('Full-hand model forecasts before the bet using only the public view',()=>{
  const {line}=load('play.json').models;
  const game=engine.create({button:1,rng:random(1111)});
  for(const type of ['raise','call','check','check','check','check'])game.act({type,to:6});
  const v=game.view(0);
  const masked={...v,hand:null,opponentHand:['A♠','A♥'],deckSeed:42,action:'fold'};
  assert.deepEqual(offer(v,6),offer(masked,6));
  const p=riverForecast(line,masked,6);
  assert(p>0&&p<1);
  assert.equal(p,riverForecast(line,v,6));
  assert.throws(()=>offer(v,0));
  assert.throws(()=>offer(v,999));
  assert.throws(()=>offer({...v,street:'turn'},6));
  assert.throws(()=>offer(game.view(1),6));
  game.act({type:'raise',to:6});
  assert.throws(()=>offer(game.view(1),12));
});

test('Different bet selection changes the mix of cases and all forecasts can be replayed',()=>{
  const data=experiment();
  assert.deepEqual(data,load('play.json'));
  for(const group of Object.values(data.results)){
    assert.equal(group.calibration.reduce((s,r)=>s+r.n,0),group.n);
    assert.equal(group.calibration.reduce((s,r)=>s+r.folds,0)/group.n,group.actual);
  }
});
