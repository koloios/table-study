'use strict';
// Terminal heads-up postflop decisions. The two holdings are mutually
// exclusive hypotheses, never the actual private cards of a second player.
const fs=require('node:fs'), path=require('node:path');
const {createHash}=require('node:crypto');
const {deck,exact}=require('../equity.cjs');
const {cases,random,shuffled,request}=require('../spots.cjs');
const sizes={train:2500,validation:250,test:500,close:250}; // pairs
const seed=12122026;
function permutations(s){
  return s.length?[...s].flatMap(c=>permutations(s.replace(c,'')).map(rest=>c+rest)):[''];
}
const suits='♥♠♦♣',names=permutations('abcd');
function key({hand,board}){
  // Conservative grouping also ignores board order, prices and range.
  return names.map(name=>{
    const canon=cards=>cards.map(c=>c[0]+name[suits.indexOf(c[1])]).sort().join('');
    return canon(hand)+'/'+canon(board);
  }).sort()[0];
}
function row(s){
  const {instructions,choices,state}=request(s);
  return {state,questions:{action:{type:'choice',instructions,
    criteria:Object.fromEntries(choices.map(c=>[c,'']))}},expected:{action:s.ev>0?'Call':'Fold'}};
}
function generate(counts=sizes){
  const seen=new Set(Array.from(cases(),key));
  const rng=random(seed),pick=a=>a[Math.floor(rng()*a.length)];
  const result={};
  for(const [split,n] of Object.entries(counts)){
    const data=result[split]=[];
    const close=split==='close';
    for(let pair=0;pair<n;pair++){
      const street=['flop','turn','river'][pair%3],len=3+pair%3;
      const change=pair%2?'range':'price';
      for(let attempt=0;;attempt++){
        if(attempt===10000)throw Error('No valid deal for '+split+' '+pair);
        const cards=shuffled(deck,rng);
        const hand=cards.slice(0,2),board=cards.slice(2,2+len);
        const opponents=[cards.slice(2+len,4+len),cards.slice(4+len,6+len)];
        const [a,b]=opponents.map(o=>exact(hand,board,o).equity);
        const pot=2*pick(close?[80,90,100]:[25,35,50,60,75,100]);
        const gap=()=>close?0.005+rng()*0.017:0.035+rng()*0.12;
        let options;
        if(change==='price'){
          const w=(5+Math.floor(rng()*91))/100;
          const share=w*a+(1-w)*b;
          options=[share-gap(),share+gap()].map(x=>[w,Math.round(x*pot)]);
        }else{
          if(Math.abs(a-b)<0.1)continue;
          const cost=Math.round((0.10+0.32*rng())*pot);
          options=[cost/pot-gap(),cost/pot+gap()].map(x=>[Math.round(100*(x-b)/(a-b))/100,cost]);
        }
        // In both scenarios stacks start at pot/2. Each player has already
        // committed pot/2 - cost and the opponent puts in the remainder.
        const reverse=rng()<0.5;
        const rows=options.map(([weight,cost])=>{
          const share=weight*a+(1-weight)*b;
          return {pair,street,change,hand,board,opponents,weight,cost,pot,share,ev:share*pot-cost,reverse};
        });
        if(rows.some(r=>r.weight<=0||r.weight>=1||r.cost<2||r.cost>pot/2-2||
          Math.abs(r.ev)/pot<(close?0.003:0.025)||(close&&Math.abs(r.ev)/pot>=0.025)))continue;
        if(rows[0].ev*rows[1].ev>=0)continue;
        const id=key(rows[0]);
        if(seen.has(id))continue;
        seen.add(id);
        if(rng()<0.5)rows.reverse();
        data.push(...rows);
        break;
      }
    }
  }
  return result;
}
function bundle(data){
  const files={};
  for(const [split,spots] of Object.entries(data)){
    files[split+'.jsonl']=spots.map(s=>JSON.stringify(row(s))+'\n').join('');
    files[split+'.audit.json']=JSON.stringify(spots);
  }
  const manifest={seed,sha256:{}};
  for(const [name,value] of Object.entries(files))manifest.sha256[name]=createHash('sha256').update(value).digest('hex');
  files['manifest.json']=JSON.stringify(manifest,null,2)+'\n';
  return files;
}
if(require.main===module){
  if(!process.argv[2])throw Error('Provide an output directory');
  const dest=path.resolve(process.argv[2]);
  fs.mkdirSync(dest,{recursive:true});
  const files=bundle(generate());
  for(const [name,value] of Object.entries(files))fs.writeFileSync(path.join(dest,name),value);
  console.log(files['manifest.json']);
}
module.exports={sizes,seed,key,row,generate,bundle};
