'use strict';
const {deck,exact,score}=require('./equity.cjs');
const engine=require('../../assets/heads-up.js')({deck,best:cards=>({score:score(cards)})});
function random(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}
function shuffled(cards,rng){
  const a=cards.slice();
  for(let i=a.length-1;i;i--){
    const j=Math.floor(rng()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
// Each pair has identical private and community cards. Change either the
// all-in price or the distribution over the same two possible holdings.
function* cases(){
  const rng=random(183950);
  let pair=0;
  for(const [street,n,goal] of [['preflop',0,16],['flop',3,64],['turn',4,64],['river',5,112]]){
    let accepted=0;
    while(accepted<goal){
      const price=accepted%2===0 || street==='preflop';
      const cards=shuffled(deck,rng);
      const hand=cards.slice(0,2),board=cards.slice(2,n+2);
      const opponents=[cards.slice(n+2,n+4),cards.slice(n+4,n+6)];
      // Avoid rejection-sampling millions of preflop boards. Use a premium pair
      // in two suits as the specified opponent range for the opening exercises.
      if(!n){
        const premium=Array.from('AKQ').find(r=>!hand.some(c=>c[0]===r));
        opponents[0]=[premium+'♣',premium+'♠'];
        opponents[1]=[premium+'♥',premium+'♦'];
      }
      const [a,b]=opponents.map(o=>exact(hand,board,o).equity);
      const stack=[20,30,50,75,100][Math.floor(rng()*5)];
      const pot=2*stack;
      const fraction=[0.15,0.2,0.25,0.3,0.35,0.4][Math.floor(rng()*6)];
      const w=price?(n===0?0.5:(rng()<0.5?0.25:0.75)):0.1;
      const equity=w*a+(1-w)*b;
      const gap=0.035+rng()*0.09;
      const opts=price?[[w,Math.round((equity-gap)*pot)],[w,Math.round((equity+gap)*pot)]]:
        [[w,Math.round(fraction*pot)],[1-w,Math.round(fraction*pot)]];
      const rows=opts.map(([weight,cost])=>{
        const share=weight*a+(1-weight)*b;
        return {pair,street,change:price?'price':'range',hand,board,opponents,weight,cost,pot,share,ev:share*pot-cost};
      });
      if(rows.some(r=>r.cost<1 || stack-r.cost<4 || Math.abs(r.ev)<pot*0.025) || rows[0].ev*rows[1].ev>=0)continue;
      if(rng()<0.5)rows.reverse();
      const reverse=rng()<0.5;
      for(const row of rows)yield {...row,reverse};
      pair++;accepted++;
    }
  }
}
function request(s,reverse=s.reverse){
  const pct=x=>(100*x).toFixed(2)+'%';
  const range=s.opponents.map((cards,i)=>cards.join(' ')+' '+pct(i?1-s.weight:s.weight)).join(', ');
  return {state:'Heads-up Texas Hold’em, '+s.street+'. Hand '+s.hand.join(' ')+'. Board '+(s.board.join(' ')||'none')+
    '. Opponent all-in. Assumed range: '+range+'. Pot '+(s.pot-s.cost)+'. Call costs '+s.cost+'. No further betting or rake.'+
    ' Your showdown equity including ties: '+pct(s.share)+'. Break-even equity: '+pct(s.cost/s.pot)+'.',
    instructions:'Maximize expected chips. Call if equity exceeds break-even equity. Otherwise fold.',
    choices:reverse?['Fold','Call']:['Call','Fold']};
}
function mira(s,seed){
  // Mira's original policy has no range input. Use common Monte Carlo
  // draws within a pair to isolate the change in the decision.
  const view={hand:s.hand,board:s.board,seat:0,actor:0,legal:{toCall:s.cost,potIfCalled:s.pot,minRaiseTo:null}};
  return engine.chooseAction(view,random(seed)).type==='call'?'Call':'Fold';
}
// Same sample budget as Mira, with the specified two-hand range instead of
// a uniform opponent. Neither the exact share nor the expected value is used.
function sampled({hand,board,opponents,weight,cost,pot},seed){
  const rng=random(seed);
  const pools=opponents.map(cards=>deck.filter(c=>![...hand,...board,...cards].includes(c)));
  let points=0;
  for(let i=0;i<96;i++){
    const j=rng()<weight?0:1;
    const runout=board.concat(shuffled(pools[j],rng).slice(0,5-board.length));
    const diff=score([...hand,...runout])-score([...opponents[j],...runout]);
    points+=diff>0?1:diff===0?0.5:0;
  }
  return points*pot>96*cost?'Call':'Fold';
}
module.exports={engine,random,shuffled,cases,request,mira,sampled};
if(require.main===module){
  const rows=[...cases()];
  require('node:fs').writeFileSync(process.argv[2],JSON.stringify(rows));
  console.log(rows.length,request(rows[0]));
}
