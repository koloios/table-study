// Independently regroup the raw simulated deals and verify every shipped cell.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {score} from '../equity.cjs';
const samples=(file,name)=>JSON.parse(runInNewContext(
  readFileSync(new URL('../../../assets/'+file+'.js',import.meta.url),'utf8')+';JSON.stringify('+name+')'));
const base=samples('river-samples','RiverSamples'),boards=samples('board-samples','BoardSamples');
const read=(id,split)=>JSON.parse(readFileSync(new URL('artifacts/'+id+'-'+split+'.json',import.meta.url)));
function type(board){
  const category=score(board)>>>26;
  const ranks=board.map(c=>c[0]);
  switch(category){
    case 0:return 'high';
    case 1:return ranks.slice(0,4).includes(ranks[4])?'riverPair':'pair';
    case 2:{
      const [kicker]=ranks.filter(r=>ranks.filter(x=>x===r).length===1);
      return 'two-'+('AKQ'.includes(kicker)?kicker:'JT9'.includes(kicker)?'middle':'low');
    }
    case 3:return 'trips';
    default:return null;
  }
}
for(const id of Object.keys(base)){
  const prior={},specific={};
  for(const split of ['train','pairs']){
    for(const {board,index,group} of read(id,split)){
      const t=type(board);
      if(split==='pairs')assert(t?.startsWith('two-'));
      else (prior[group]??=Array(97).fill(0))[index]++;
      if(t)((specific[group]??={})[t]??=Array(97).fill(0))[index]++;
    }
  }
  for(const group of Object.values(specific))for(const [name,row] of Object.entries(group))
    if(row.reduce((a,b)=>a+b)<250)delete group[name];
  assert.deepEqual(prior,base[id]);
  assert.deepEqual(specific,boards[id]);
  console.log(id,'all counts verified');
}
