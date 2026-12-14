// Transfer test with no scripted opening. Use the live decision policy from the first blind.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {engine,random} from '../spots.cjs';
import {key} from '../training/generate.cjs';
import {fit,stats,interval} from './study.mjs';
import {probability} from './forecast.mjs';

import {offer} from './river.mjs';

const design={train:32000,randomBet:8000,selfPlay:8000};
const seed=13122028;

function stream(name,i,purpose){
  return random(createHash('sha256').update([seed,name,i,purpose].join('/')).digest().readUInt32LE());
}

export function generate(split,n,seen){
  const rows=[];
  let duplicates=0;
  for(let i=0;i<n;i++){
    const game=engine.create({button:i%2,rng:stream(split,i,'cards')});
    const students=stream(split,i,'learner'),rivals=stream(split,i,'rival');
    const size=stream(split,i,'size');
    const passive=split!=='selfPlay'&&Math.floor(i/2)%2===1;
    for(let step=0;step<200;step++){
      const v=game.view(0);
      if(v.result)break;
      if(v.actor===1){
        game.act(engine.chooseAction(game.view(1),rivals));
        continue;
      }
      const ordinary=()=>passive?{type:v.legal.toCall?'call':'check'}:engine.chooseAction(v,students);
      if(v.street==='river'&&v.committed.every(x=>x===0)&&v.legal.minRaiseTo!==null){
        const bound=Math.min(v.legal.maxRaiseTo,v.stacks[1]);
        if(bound<v.legal.minRaiseTo)break;
        // Preserve natural selection into betting in the final test set.
        const move=split==='selfPlay'?ordinary():{type:'raise',to:Math.min(bound,
          Math.max(v.legal.minRaiseTo,Math.round(v.pot*[1/3,0.5,1,1.5][Math.floor(size()*4)])))};
        if(move.type!=='raise')break;
        const boardId=key({board:v.board,hand:[]});
        if(seen.has(boardId)){duplicates++;break;}
        seen.add(boardId);
        const predictors=offer(v,move.to);
        game.act(move);
        const response=engine.chooseAction(game.view(1),rivals);
        game.act(response);
        rows.push({predictors,y:Number(response.type==='fold')});
        break;
      }
      if(v.street==='river')break; // Mira opened first. This is a different decision.
      game.act(ordinary());
      if(step===199)throw Error('Action limit');
    }
  }
  return {rows,duplicates,sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};
}
export function experiment(){
  const seen=new Set();
  const training=generate('train',design.train,seen);
  const models={},results={};
  const fields=['price','board','line'];
  for(const name of fields)models[name]=fit(training.rows.map(({predictors,y})=>({x:predictors[name],y})));
  const base=training.rows.reduce((a,r)=>a+r.y,0)/training.rows.length;
  for(const name of ['randomBet','selfPlay']){
    const {rows,sha256,duplicates}=generate(name,design[name],seen);
    const scores=rows.map(({y,predictors})=>({y,base,...Object.fromEntries(
      fields.map(k=>[k,probability(models[k],predictors[k])]))}));
    const groups=scores.map(row=>[row]);
    const summary={sha256,duplicates,n:rows.length,actual:scores.reduce((s,r)=>s+r.y,0)/scores.length};
    for(const k of ['base',...fields])summary[k]=stats(scores,k);
    summary.lineMinusBoard95=interval(groups,'line','board');
    summary.lineMinusPrice95=interval(groups,'line','price');
    summary.calibration=[];
    let error=0;
    for(let bin=0;bin<10;bin++){
      const group=scores.filter(r=>Math.floor(10*r.line)===bin);
      if(!group.length)continue;
      const folds=group.reduce((s,r)=>s+r.y,0);
      const expected=group.reduce((s,r)=>s+r.line,0);
      error+=Math.abs(expected-folds);
      summary.calibration.push({from:bin/10,n:group.length,folds,predicted:stats(group,'line').predicted});
    }
    summary.meanBinGap=Number((error/scores.length).toFixed(6));
    results[name]=summary;
  }
  return {seed,design,train:{n:training.rows.length,sha256:training.sha256,duplicates:training.duplicates,base},models,results};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(experiment(),null,2));
