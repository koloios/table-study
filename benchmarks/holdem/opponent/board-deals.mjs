// Keep the original player mix and change the seed for validation and final testing.
import {simulate} from './profiles.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {engine} from '../spots.cjs';
const dir=new URL('artifacts/',import.meta.url);
mkdirSync(dir,{recursive:true});
const plan={train:[1326401,100000],validation:[809412,30000],randomBet:[853129,55000],selfPlay:[853129,50000]};
const ids=process.argv.slice(2);
for(const id of ids.length?ids:Object.keys(engine.profiles)){
  if(!Object.hasOwn(engine.profiles,id))throw Error('Unknown opponent');
  for(const [split,[seed,n]] of Object.entries(plan)){
    const rows=[];
    simulate(id,split,n,r=>rows.push(r),seed);
    writeFileSync(new URL(id+'-'+split+'.json',dir),JSON.stringify(rows));
    console.log(id,split,rows.length);
  }
}
