// Produce the review tables and audit them against independent, legal replies.
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {engine,random} from '../spots.cjs';
import forecast from '../../../assets/river-forecast.js';

const design={train:100000,randomBet:25000,selfPlay:20000};
const seed=1326401;
const styles=Object.keys(engine.profiles);

export function simulate(id,split,n,collect,studySeed=seed,dealStream=random){
  // Each split and deal has independent streams for cards, policy and sizing.
  const live=split==='selfPlay';
  let openings=0;
  for(let i=0;i<n;i++){
    const hash=createHash('sha256').update([studySeed,split,i].join('/')).digest();
    const cards=dealStream(hash.readUInt32LE(0));
    const [learner,opponent,sizing]=[4,8,12].map(offset=>random(hash.readUInt32LE(offset)));
    const chips=i%3===0?100:10+Math.floor(sizing()*181);
    const game=engine.create({rng:cards,button:i%2,stacks:[chips,200-chips]});
    const learnerId=styles[Math.floor(sizing()*styles.length)];
    const mode=live?'natural':['natural','passive','varied'][Math.floor(sizing()*3)];
    for(let step=0;step<200;step++){
      const v=game.view(0);
      if(v.result)break;
      if(v.actor===1){
        game.act(engine.chooseAction(game.view(1),opponent,id));
        continue;
      }
      const {toCall,minRaiseTo,maxRaiseTo}=v.legal;
      const passive={type:toCall?'call':'check'};
      const natural=()=>engine.chooseAction(v,learner,learnerId);
      if(v.street!=='river'){
        let move=mode==='natural'?natural():passive;
        if(mode==='varied' && minRaiseTo!==null && sizing()<(toCall?0.15:0.35)){
          const target=v.committed[0]+toCall+Math.round((0.25+sizing())*v.legal.potIfCalled);
          move={type:'raise',to:Math.min(maxRaiseTo,Math.max(minRaiseTo,target))};
        }
        game.act(move);
        continue;
      }
      if(toCall || minRaiseTo===null)break;
      // Training snapshots cover all eligible opportunities. A test bet is
      // picked independently or by a learner policy using its own cards.
      const minimum=Math.max(minRaiseTo,Math.ceil(v.pot/10));
      const maximum=Math.min(...v.stacks,Math.floor(1.5*v.pot));
      const move=live?natural():{type:'raise',to:minimum+Math.floor(sizing()*(maximum-minimum+1))};
      if(move.type!=='raise')break;
      openings++;
      if(minimum>maximum)break;
      const group=forecast.group(v,move.to);
      if(!group)break;
      game.act(move);
      if(split==='train'){
        // 96 trials give an integer number of half-wins. Above 50%,
        // all profiles continue against every supported opening size.
        const {wins,ties}=engine.equity(game.view(1),{samples:engine.policySamples,rng:opponent});
        collect({board:v.board,group,index:Math.min(engine.policySamples,2*wins+ties)});
      }else{
        const reply=engine.chooseAction(game.view(1),opponent,id);
        game.act(reply);
        collect({board:v.board,group,bet:move.to,pot:v.pot,short:Math.min(chips,200-chips)<50,
          y:Number(reply.type==='fold')});
      }
      break;
    }
  }
  return openings;
}

export function run(id){
  const counts={},tests={};
  simulate(id,'train',design.train,({group,index})=>{
    const row=counts[group]??=Array(engine.policySamples+1).fill(0);
    row[index]++;
  });
  for(const split of ['randomBet','selfPlay']){
    const rows=[];
    const openings=simulate(id,split,design[split],({board,...r})=>rows.push(r));
    tests[split]={openings,rows};
  }
  return {seed,design,id,counts,tests};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const dir=new URL('artifacts/',import.meta.url);
  mkdirSync(dir,{recursive:true});
  for(const id of styles){
    const data=run(id);
    writeFileSync(new URL(id+'.json',dir),JSON.stringify(data));
    console.log(id,Object.entries(data.counts).map(([k,row])=>[k,row.reduce((a,b)=>a+b)]));
  }
}
