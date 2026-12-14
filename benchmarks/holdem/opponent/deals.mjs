// A separate lab environment. The live heads-up engine validates every action.
// Nothing from the rival's seat or the private profile goes into the forecast.
import {createHash} from 'node:crypto';
import {engine,random} from '../spots.cjs';
import {key} from '../training/generate.cjs';

export const plan={train:800, familiar:200, novel:200, mira:200};
export const opportunities=50;
export const seed=13122026;
export const sizes=[1/3,1/2,1,1.5];

function stream(...parts){
  const digest=createHash('sha256').update([seed,...parts].join('/')).digest();
  return random(digest.readUInt32LE());
}

function profile(split,session){
  if(split==='mira'||split==='mira-repeat')return {family:'mira'};
  const rng=stream(split,session,'profile');
  if(split==='novel'){
    // A frequency based on an absolute hand-strength cut and discrete responses to sizing.
    return {family:session%2?'reluctant':'overbet-sensitive', shift:0.18*rng()-0.09};
  }
  return {family:'price',margin:0.50*rng()-0.18,sensitivity:0.55+0.9*rng()};
}

function reply(v,p,rng){
  if(p.family==='mira')return engine.chooseAction(v,rng);
  const {equity}=engine.equity(v,{samples:96,rng});
  const price=v.legal.toCall/v.legal.potIfCalled;
  const fraction=v.legal.toCall/(v.pot-v.legal.toCall);
  let cutoff;
  if(p.family==='price')cutoff=price*p.sensitivity+p.margin;
  else if(p.family==='reluctant')cutoff=0.13+p.shift;
  else cutoff=(fraction>1?0.78:fraction>=1?0.45:0.23)+p.shift;
  cutoff=Math.max(0.02,Math.min(0.98,cutoff));
  const foldChance=1/(1+Math.exp((equity-cutoff)/0.055));
  return {type:rng()<foldChance?'fold':'call'};
}

// Player (seat 0, big blind) is first after the flop. The button opens to
// six. Both check the flop. Use a fixed opening script to control selection.
export function sessionDeals(split,session,seen=new Set(),count=opportunities){
  const p=profile(split,session);
  const deals=[];
  for(let attempt=0;deals.length<count;attempt++){
    if(attempt>=count*50)throw Error('Too few river opportunities');
    const chance=kind=>stream(split,session,attempt,kind);
    const game=engine.create({button:1,rng:chance('deck')});
    const check=()=>game.act({type:'check'});
    game.act({type:'raise',to:6});
    game.act({type:'call'});
    check();check();
    const turn=[0,6,12][Math.floor(chance('turn size')()*3)];
    if(turn){
      game.act({type:'raise',to:turn});
      const response=reply(game.view(1),p,chance('turn reply'));
      game.act(response);
      if(response.type!=='call')continue;
    }else{check();check();}
    const v=game.view(0);
    if(v.street!=='river'||v.actor!==0||!v.legal.canCheck)throw Error('Invalid river');
    // Keep all suit permutations and orderings of a board in just one deal.
    const boardId=key({hand:[],board:v.board});
    if(seen.has(boardId))continue;
    seen.add(boardId);
    const bet=Math.round(v.pot*sizes[Math.floor(chance('river size')()*sizes.length)]);
    const spot={board:v.board,pot:v.pot,bet,turnBet:turn};
    game.act({type:'raise',to:bet});
    const action=reply(game.view(1),p,chance('river reply'));
    game.act(action);
    deals.push({spot,action:action.type});
  }
  return {family:p.family,deals};
}

export function simulate(counts=plan,seen=new Set()){
  const data={};
  for(const [split,count] of Object.entries(counts)){
    data[split]=Array.from({length:count},(_,s)=>sessionDeals(split,s,seen));
  }
  return data;
}
