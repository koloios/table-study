'use strict';
const fs=require('node:fs');
const {request}=require('./spots.cjs');
const {withBrowser}=require('./browser.cjs');
const [model,input,webgpu,output]=process.argv.slice(2);
const rows=JSON.parse(fs.readFileSync(input));
const {data}=JSON.parse(fs.readFileSync(webgpu));
const indices=rows.map((_,i)=>i).filter(i=>i%32===0);
withBrowser(model,'wasm',async(predict,info)=>{
  const results=[];
  for(const i of indices){
    const direct=await predict(request(rows[i]));
    const reversed=await predict(request(rows[i],!rows[i].reverse));
    results.push({i,direct,reversed});
    if(results.length%4===0)console.log(model,results.length);
  }
  const orderChanges=results.filter(r=>r.direct.choice!==r.reversed.choice).length;
  const agreements=results.filter(r=>r.direct.choice===data[r.i].choice).length+
    results.filter(r=>r.reversed.choice===data[r.i].reversed).length;
  const ms=results.flatMap(r=>[r.direct.ms,r.reversed.ms]).slice(1).sort((a,b)=>a-b);
  const summary={...info,n:results.length,orderChanges,agreements,p50:ms[Math.floor(ms.length/2)],p95:ms[Math.floor(ms.length*.95)]};
  console.log(summary);
  fs.writeFileSync(output,JSON.stringify({summary,results}));
});
