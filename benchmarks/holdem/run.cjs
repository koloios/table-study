'use strict';
const fs=require('node:fs');
const {withBrowser}=require('./browser.cjs');
const {request,mira,sampled}=require('./spots.cjs');
const {performance}=require('node:perf_hooks');
const {strict:assert}=require('node:assert');
const [model,device='webgpu',input,output]=process.argv.slice(2);
async function bench(predict,info){
  const rows=JSON.parse(fs.readFileSync(input));
  const data=[];
  if(predict){
    for(const color of ['red','green']){
      const r=await predict({state:'The traffic light is '+color+'.',instructions:'What should the driver do at the light?',choices:['Stop','Go']});
      assert.equal(r.choice,color==='red'?'Stop':'Go');
      if(color==='red')info.firstMs=r.ms;
    }
  }
  const simulate=(s)=>{
    const start=performance.now();
    const policy=model==='sampled'?sampled:mira;
    const choice=model==='math'?(s.share>s.cost/s.pot?'Call':'Fold'):policy(s,194817+s.pair);
    return {choice,ms:performance.now()-start};
  };
  for(const [i,s] of rows.entries()){
    const result=predict?await predict(request(s)):simulate(s);
    assert(['Call','Fold'].includes(result.choice));
    const row={...result,correct:result.choice===(s.ev>0?'Call':'Fold')};
    if(i%8===0 && predict)row.reversed=(await predict(request(s,!s.reverse))).choice;
    data.push(row);
    if(data.length%64===0)console.log(model,data.length,data.filter(r=>r.correct).length,'correct');
  }
  const latency=data.map(r=>r.ms).sort((a,b)=>a-b);
  const summary={...info,n:data.length,correct:data.filter(r=>r.correct).length,
    calls:data.filter(r=>r.choice==='Call').length,
    bothCorrect:data.filter((r,i)=>i%2 && r.correct && data[i-1].correct).length,
    orderProbes:data.filter(r=>r.reversed).length,orderChanges:data.filter(r=>r.reversed && r.reversed!==r.choice).length,
    p50:latency[Math.floor(data.length/2)],p95:latency[Math.floor(data.length*0.95)],
    meanLostBB:data.reduce((sum,r,i)=>sum+(r.correct?0:Math.abs(rows[i].ev)/2),0)/data.length};
  console.log(summary);
  fs.writeFileSync(output,JSON.stringify({summary,data}));
}
if(['mira','math','sampled'].includes(model))bench(null,{model});
else if(['laya','d1'].includes(model))withBrowser(model,device,bench);
else throw Error('Choose mira, math, sampled, laya or d1');
