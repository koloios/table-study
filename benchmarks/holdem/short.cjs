'use strict';
// Exploratory follow-up. First two roots per block of sixteen in both
// menu orders, then the remaining cases with one order chosen per pair.
const {withBrowser}=require('./browser.cjs');
const fs=require('node:fs');
const [model,input,output,mode='probe']=process.argv.slice(2);
const holdout=mode==='remaining';
const rows=JSON.parse(fs.readFileSync(input));
withBrowser(model,'webgpu',async(predict,info)=>{
  const data=[];
  for(const [i,row] of rows.entries()){
    if((row.pair%16>1)!==holdout)continue;
    const pct=x=>(100*x).toFixed(1)+'%';
    const state='Poker. Estimated equity '+pct(row.share)+'. Required equity '+pct(row.cost/row.pot)+'.';
    const instructions='Is the estimated equity higher than the required equity?';
    const choices=['Yes: call','No: fold'];
    const responses=[];
    const orders=[choices,[...choices].reverse()];
    for(const opts of holdout?[orders[Number(row.reverse)]]:orders){
      const r=await predict({state,instructions,choices:opts});
      responses.push(r.choice===choices[0]);
    }
    data.push({i,responses,correct:responses.filter(x=>x===(row.ev>0)).length});
  }
  console.log(model,data.length*(holdout?1:2),'short questions',data.reduce((n,r)=>n+r.correct,0),'correct',
    holdout?'':data.filter(r=>r.responses[0]!==r.responses[1]).length+' flips');
  fs.writeFileSync(output,JSON.stringify({info,data}));
});
