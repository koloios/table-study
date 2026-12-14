// Conditional training only. Select two-pair boards before playing, leaving the
// random learner and rival streams alone. Neither seat sees a future card.
import {mkdirSync,writeFileSync} from 'node:fs';
import {engine,random,shuffled} from '../spots.cjs';
import {deck} from '../equity.cjs';
import {simulate} from './profiles.mjs';
function paired(seed){
  const rng=random(seed);
  for(;;){
    const candidate=Math.floor(rng()*4294967296);
    const d=shuffled(deck,random(candidate));
    // Four private cards and a burn, then flop, burn, turn, burn, river.
    const ranks=[6,7,8,10,12].map(i=>d.at(-i)[0]);
    if(new Set(ranks).size===3&&ranks.every(r=>ranks.filter(v=>v===r).length<=2))return random(candidate);
  }
}
const ids=process.argv.slice(2);
const dir=new URL('artifacts/',import.meta.url);
mkdirSync(dir,{recursive:true});
for(const id of ids.length?ids:Object.keys(engine.profiles)){
  const rows=[];
  simulate(id,'train',60000,r=>rows.push(r),713641,paired);
  writeFileSync(new URL(id+'-pairs.json',dir),JSON.stringify(rows));
  console.log(id,rows.length);
}
