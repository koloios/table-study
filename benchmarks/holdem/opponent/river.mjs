// Browser-safe research inference. Only public events and the proposed size are used.
import {probability} from './forecast.mjs';

export function offer(view,bet){
  const {seat,street,actor,legal,committed,stacks,pot,history,board}=view;
  if(street!=='river'||seat!==actor||legal.minRaiseTo===null||
     committed.some(n=>n!==0)||!Number.isSafeInteger(bet)||
     bet<legal.minRaiseTo||bet>Math.min(legal.maxRaiseTo,stacks[1-seat]))
    throw Error('Expected a legal opening river bet');
  const actions=history.filter(a=>a.seat!==seat);
  const line=['preflop','flop','turn'].flatMap(stage=>{
    const moves=actions.filter(a=>a.street===stage);
    return [Number(moves.some(e=>['bet','raise'].includes(e.type))),
            Number(moves.some(e=>e.type==='call'))];
  });
  const price=bet/(pot+2*bet);
  const suits=board.map(c=>c[1]);
  const most=Math.max(...suits.map(s=>suits.filter(t=>s===t).length));
  const ranks=board.map(c=>c[0]);
  const features=[1,price*4-1,Number(bet===Math.min(...stacks)),Math.log(pot/12),
    Number(new Set(ranks).size<5),Number(ranks.slice(0,4).includes(ranks[4])),
    Number(most>=3),Number(most>=4)];
  const checked=Number(actions.some(e=>e.street==='river'&&e.type==='check'));
  return {price:features.slice(0,2),board:features,line:[...features,...line,checked]};
}
export function riverForecast(weights,view,bet){
  return probability(weights,offer(view,bet).line);
}
