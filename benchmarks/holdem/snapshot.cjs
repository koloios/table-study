'use strict';
// Preserve actual choices and complete synthetic match actions. Regenerate the
// inputs from spots.cjs. The models are never dependencies of the course.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const dir=process.argv[2];
const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json')));
const rows=read('cases');
const result={casesSHA256:createHash('sha256').update(JSON.stringify(rows)).digest('hex'),models:{}};
for(const model of ['mira','sampled','d1','laya']){
  const {summary,data}=read(model);
  const entry=result.models[model]={};
  entry.choices=data.map(d=>d.choice[0]).join('');
  if(!summary.device)continue;
  entry.reversed=data.filter(d=>d.reversed).map(d=>d.reversed[0]).join('');
  const {chrome,loadMs,idleRSSMiB,maxSampleRSSMiB,p50,p95}=summary;
  entry.webgpu={chrome,loadMs,idleRSSMiB,maxSampleRSSMiB,p50,p95};
  const {results,summary:wasm}=read(model+'-wasm');
  entry.wasm={p50:wasm.p50,p95:wasm.p95,choices:results.map(r=>r.direct.choice[0]+r.reversed.choice[0]).join('')};
  const probe=read(model+'-short').data;
  const remaining=read(model+'-remaining').data;
  const short=Array(rows.length).fill(null);
  for(const {i,responses} of [...probe,...remaining]){
    const choice=responses.length===1?responses[0]:responses[Number(rows[i].reverse)];
    if(short[i]!==null)throw Error('Repeated row');
    short[i]=choice?'C':'F';
  }
  if(short.includes(null))throw Error('Incomplete short run');
  entry.short=short.join('');
  entry.shortReversed=probe.map(({i,responses})=>responses[Number(!rows[i].reverse)]?'C':'F').join('');
  const match=read(model+'-match');
  entry.match={pairs:match.pairs,bb100:match.bb100,halfWidth95:match.halfWidth95,
    predictions:match.predictions,actions:match.actions};
}
console.log(JSON.stringify(result,null,2));
