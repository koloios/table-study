import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {engine,random} from '../spots.cjs';
import {simulate,plan} from './deals.mjs';
import {simulateMira} from './mira.mjs';
import {predict,stats,interval} from './study.mjs';

const prior=JSON.parse(readFileSync(new URL('./results.json',import.meta.url)));
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fields=['public','adaptive','price','table','simulation'];

export function fitTable(sessions,conditionTurn){
  const groups={};
  const label=({turnBet,bet,pot})=>[conditionTurn?turnBet:0,bet/pot].join('/');
  for(const {deals} of sessions)for(const {spot,action} of deals){
    const g=groups[label(spot)]??={n:0,folds:0};
    g.n++;g.folds+=Number(action==='fold');
  }
  return {groups,probability:spot=>{
    const {folds,n}=groups[label(spot)];
    return (folds+0.5)/(n+1);
  }};
}
function results(rows){
  return {n:rows.length,actual:rows.reduce((s,r)=>s+r.y,0)/rows.length,
    ...Object.fromEntries(fields.map(f=>[f,stats(rows,f)]))};
}

export function repeat(){
  const seen=new Set();
  const initial=simulate(plan,seen);
  for(const [split,rows] of Object.entries(initial)){
    if(digest(rows)!==prior.sha256[split])throw Error('Changed discovery split');
  }
  const price=fitTable(initial.mira,false),table=fitTable(initial.mira,true);
  const sessions=simulate({'mira-repeat':100},seen)['mira-repeat'];
  const samples=96;
  let fallbacks=0,kept=0;
  const runs=sessions.map(({deals},s)=>{
    const general=predict(prior.model,deals);
    return deals.map(({spot},i)=>{
      const rng=random(421139+Math.imul(s*50+i,982451653));
      const trial=simulateMira(spot,engine.chooseAction,rng,samples);
      if(trial.probability===null)fallbacks++;
      kept+=trial.accepted;
      return {...general[i],price:price.probability(spot),table:table.probability(spot),
        simulation:trial.probability??table.probability(spot),turnBet:spot.turnBet};
    });
  });
  const rows=runs.flat();
  return {sha256:digest(sessions),samples,fallbacks,kept,groups:table.groups,
    overall:results(rows),
    cells:Object.keys(table.groups).sort().map(label=>{
      const matches=rows.filter(r=>[r.turnBet,r.ratio].join('/')===label);
      return {label,n:matches.length,folds:matches.reduce((s,r)=>s+r.y,0),
        predicted:Number(matches[0].table.toFixed(6))};
    }),
    byTurn:[0,6,12].map(turnBet=>({turnBet,...results(rows.filter(r=>r.turnBet===turnBet))})),
    bySize:[1/3,0.5,1,1.5].map(ratio=>({ratio,...results(rows.filter(r=>r.ratio===ratio))})),
    delta95vsTable:Object.fromEntries(fields.filter(f=>f!=='table').map(f=>[f,interval(runs,f,'table')]))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(repeat(),null,2));
