'use strict';
const fs=require('node:fs');
const {engine,random,shuffled}=require('./spots.cjs');
const {withBrowser}=require('./browser.cjs');
const bb=2;
// Build choices from this seat's public view. Translate bet targets to
// total street commitments, and remove duplicates and uncallable overbets.
function menu(v){
  const l=v.legal;
  const moves=new Map(l.toCall?[['Fold',{type:'fold'}],['Call',{type:'call'}]]:[['Check',{type:'check'}]]);
  if(l.minRaiseTo===null)return moves;
  const high=v.committed[v.seat]+l.toCall;
  const max=Math.max(l.minRaiseTo,Math.min(l.maxRaiseTo,v.stacks[1-v.seat]+v.committed[1-v.seat]));
  for(const to of new Set([0.5,1,Infinity].map(f=>Math.min(max,Math.max(l.minRaiseTo,high+Math.round(l.potIfCalled*f)))))){
    moves.set((high?'Raise':'Bet')+' to '+to,{type:'raise',to});
  }
  return moves;
}
function question(v,equity,choices){
  const last=v.history.slice(-10).map(e=>(e.seat===v.seat?'You':'Rival')+' '+e.street+' '+e.type+' '+e.amount).join(', ');
  return {state:'Heads-up no-limit Hold’em. '+v.street+'. You have '+v.hand.join(' ')+'. Board '+(v.board.join(' ')||'none')+
    '. Button: '+(v.button===v.seat?'you':'rival')+'. Pot '+v.pot+'. To call '+v.legal.toCall+
    '. Stacks behind: you '+v.stacks[v.seat]+', rival '+v.stacks[1-v.seat]+'. Estimated showdown equity vs random hand '+
    (equity*100).toFixed(1)+'%. Recent actions: '+last+'.',
    instructions:'Pick the legal poker action that maximizes expected chips for your hand.',choices};
}
async function match(predict,pairs){
  const profits=[],actions=[],samples=[];
  const counts={};
  for(let i=0;i<pairs;i++){
    const stacks=[[100,100],[60,140],[160,40],[20,180]][i%4];
    let net=0;
    for(const seat of [0,1]){
      const game=engine.create({button:(i>>2)%2,stacks,rng:random(279031+i*9733)});
      const rngs=[random(i*3581+5801),random(i*5003+6701)];
      const history=[];
      for(let n=0;n<200;n++){
        const state=game.view(0);
        if(state.result){
          if(state.stacks[0]+state.stacks[1]!==200)throw Error('Chip leak');
          net+=(state.stacks[seat]-stacks[seat])/bb;
          break;
        }
        const v=game.view(state.actor),rng=rngs[v.seat];
        let action;
        if(v.seat===seat && predict){
          const moves=menu(v);
          const share=engine.equity(v,{samples:96,rng}).equity;
          // Randomize the legal menu independently of both dealing and equity.
          const choices=shuffled([...moves.keys()],random(907+i*9283+n*397));
          const p=await predict(question(v,share,choices));
          action=moves.get(p.choice);
          if(!action)throw Error('Invalid choice');
          samples.push(p.ms);
        }else action=engine.chooseAction(v,rng);
        const key=(v.seat===seat?'candidate':'mira')+'/'+v.street+'/'+action.type;
        counts[key]=(counts[key]||0)+1;
        history.push(action.to??action.type);
        game.act(action);
        if(n===199)throw Error('Hand did not terminate');
      }
      actions.push(history);
    }
    profits.push(net/2);
    if((i+1)%50===0)console.log(i+1,'pairs',samples.length,'predictions');
  }
  const mean=profits.reduce((a,b)=>a+b,0)/pairs;
  const se=Math.sqrt(profits.reduce((n,x)=>n+(x-mean)**2,0)/((pairs-1)*pairs));
  return {bb100:mean*100,halfWidth95:1.96*se*100,pairs,counts,predictions:samples.length,profits,actions};
}
module.exports={menu,question,match};
if(require.main===module){
  const [model,pairs,file]=process.argv.slice(2);
  if(!Number.isInteger(+pairs)||+pairs<2)throw Error('Need at least two pairs');
  async function run(predict,info){
    const report=await match(predict,+pairs);
    console.log(model,report.bb100,report.halfWidth95,report.counts);
    fs.writeFileSync(file,JSON.stringify({info,...report}));
  }
  if(model==='mira')run(null,{model});
  else if(['laya','d1'].includes(model))withBrowser(model,'webgpu',run);
  else throw Error('Unknown model');
}
