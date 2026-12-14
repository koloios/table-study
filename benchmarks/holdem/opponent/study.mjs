import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {random} from '../spots.cjs';
import {simulate,seed,plan,opportunities} from './deals.mjs';
import {context,features,probability,emptyHistory,observe,forecast} from './forecast.mjs';

// Newton's method for a small logistic regression. Ridge penalty of one
// on all non-intercept weights. Solve the positive-definite system in place.
function solve(matrix){
  const width=matrix.length;
  for(let j=0;j<width;j++){
    const pivot=matrix[j][j];
    if(!(pivot>1e-10))throw Error('Singular fit');
    for(let k=j;k<=width;k++)matrix[j][k]/=pivot;
    for(let i=0;i<width;i++){
      if(i===j)continue;
      const scale=matrix[i][j];
      for(let k=j;k<=width;k++)matrix[i][k]-=scale*matrix[j][k];
    }
  }
  return matrix.map(row=>row[width]);
}
export function fit(rows){
  const d=rows[0].x.length;
  const weights=Array(d).fill(0);
  for(let iter=0;iter<25;iter++){
    const matrix=weights.map((w,i)=>{
      const row=new Float64Array(d+1);
      if(i){row[i]=1;row[d]=-w;}
      return row;
    });
    for(const {x,y} of rows){
      const p=probability(weights,x);
      for(let i=0;i<d;i++){
        const slope=x[i]*p*(1-p);
        for(let j=0;j<d;j++)matrix[i][j]+=slope*x[j];
        matrix[i][d]+=x[i]*(y-p);
      }
    }
    const step=solve(matrix);
    for(let i=0;i<d;i++)weights[i]+=step[i];
    if(Math.max(...step.map(Math.abs))<1e-8)return weights;
  }
  throw Error('No convergence');
}
export function train(sessions){
  const rows=sessions.flatMap(s=>s.deals.map(d=>({x:context(d.spot),y:Number(d.action==='fold')})));
  const model={rate:rows.reduce((a,r)=>a+r.y,0)/rows.length,context:fit(rows)};
  const chronological=[];
  for(const {deals} of sessions){
    let h=emptyHistory();
    for(const {spot,action} of deals){
      chronological.push({x:features(spot,h),y:Number(action==='fold')});
      h=observe(h,spot,action,probability(model.context,context(spot)));
    }
  }
  model.adaptive=fit(chronological);
  return model;
}
export function predict(model,deals){
  let h=emptyHistory();
  return deals.map(({spot,action})=>{
    const forecasts=forecast(model,spot,h);
    const prior=h.n;
    h=observe(h,spot,action,forecasts.public);
    return {prior,ratio:spot.bet/spot.pot,y:Number(action==='fold'),...forecasts};
  });
}
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const round=x=>Number(x.toFixed(6));
export function stats(rows,field){
  const brier=mean(rows.map(r=>(r.y-r[field])**2));
  const logLoss=-mean(rows.map(r=>Math.log(r.y?r[field]:1-r[field])));
  if(!Number.isFinite(logLoss))throw Error('Invalid prediction');
  return {brier:round(brier),logLoss:round(logLoss),predicted:round(mean(rows.map(r=>r[field])))};
}
function summarize(rows){
  const s={n:rows.length,actual:round(mean(rows.map(r=>r.y)))};
  for(const method of ['constant','frequency','public','adaptive'])s[method]=stats(rows,method);
  return s;
}
export function interval(sessions,method='adaptive',baseline='public'){
  // Resample whole seats, keeping each sequence and paired predictions intact.
  const rng=random(13122027);
  const deltas=sessions.map(rows=>mean(rows.map(r=>(r.y-r[method])**2-(r.y-r[baseline])**2)));
  const resampled=Array.from({length:2000},()=>
    mean(deltas.map(()=>deltas[Math.floor(rng()*deltas.length)]))).sort((a,b)=>a-b);
  return [resampled[49],resampled[1949]].map(round);
}
export function evaluate(model,sessions){
  const runs=sessions.map(s=>predict(model,s.deals));
  const rows=runs.flat();
  const summary=summarize(rows);
  summary.delta95=interval(runs);
  summary.byHistory=[0,1,10,25].map((start,i)=>{
    const stop=[1,10,25,50][i];
    return {start,stop,...summarize(rows.filter(r=>r.prior>=start&&r.prior<stop))};
  });
  summary.byBet=[1/3,0.5,1,1.5].map(ratio=>({ratio:round(ratio),...summarize(rows.filter(r=>r.ratio===ratio))}));
  summary.calibration=[];
  for(let i=0;i<10;i++){
    const group=rows.filter(r=>Math.floor(r.adaptive*10)===i);
    if(group.length)summary.calibration.push({from:i/10,n:group.length,
      predicted:round(mean(group.map(r=>r.adaptive))),actual:round(mean(group.map(r=>r.y)))});
  }
  return summary;
}
export function study(){
  const {train:training,...held}=simulate();
  const model=train(training);
  const results={seed,plan,opportunities,model,sha256:{},evaluation:{}};
  for(const [split,rows] of Object.entries({train:training,...held}))
    results.sha256[split]=createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  for(const [split,sessions] of Object.entries(held))results.evaluation[split]=evaluate(model,sessions);
  for(const family of ['reluctant','overbet-sensitive'])
    results.evaluation[family]=evaluate(model,held.novel.filter(s=>s.family===family));
  return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(study(),null,2));
