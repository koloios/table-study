// A known-policy benchmark. Never read either seat's actual cards.
// This is only valid for the scripted openings in deals.mjs.
import {deck} from '../equity.cjs';
import {context} from './forecast.mjs';

export function responseView(board,hand,pot,bet){
  // Reconstruct a hypothetical responder view at the first bet of a street.
  const behind=100-pot/2;
  const toCall=bet;
  return {seat:1,actor:1,button:1,street:board.length===4?'turn':'river',
    board,hand,stacks:[behind-bet,behind],pot:pot+bet,committed:[bet,0],
    legal:{canCheck:false,canFold:true,toCall,potIfCalled:pot+2*bet,
      minRaiseTo:Math.min(behind,bet*2),maxRaiseTo:behind}};
}

export function simulateMira(spot,choose,rng,trials=96){
  context(spot);
  if(!Number.isSafeInteger(trials)||trials<1)throw Error('Invalid sample count');
  const {board,pot,bet,turnBet}=spot;
  const pool=deck.filter(card=>!board.includes(card));
  let folds=0,accepted=0;
  for(let i=0;i<trials;i++){
    const a=Math.floor(rng()*pool.length);
    const b=Math.floor(rng()*(pool.length-1));
    const hand=[pool[a],pool[b>=a?b+1:b]];
    // Filter by the observed turn call using a fresh turn simulation.
    // The future river is dead for sampling but invisible to the acting policy.
    if(turnBet&&choose(responseView(board.slice(0,4),hand,12,turnBet),rng).type!=='call')continue;
    accepted++;
    if(choose(responseView(board,hand,pot,bet),rng).type==='fold')folds++;
  }
  return {folds,accepted,probability:accepted?(folds+0.5)/(accepted+1):null};
}
