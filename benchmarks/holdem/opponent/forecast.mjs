// Pure, browser-compatible forecasting functions. Call observe only after the reply.
export const emptyHistory=()=>({n:0,folds:0,expected:0,bySize:[[0,0],[0,0],[0,0]]});
const bucket=({bet,pot})=>bet*2<=pot?0:bet<=pot?1:2;
export function context({board,bet,pot,turnBet}){
  if(!Array.isArray(board)||board.length!==5||new Set(board).size!==5||
    !board.every(c=>/^[2-9TJQKA][♥♠♦♣]$/.test(c))||
    ![0,6,12].includes(turnBet)||pot!==12+2*turnBet||
    ![pot/3,pot/2,pot,1.5*pot].includes(bet))throw Error('Outside the controlled river experiment');
  const price=bet/(pot+2*bet);
  const ranks=board.map(c=>c[0]);
  const suits=board.map(c=>c[1]);
  const most=Math.max(...suits.map(c=>suits.filter(s=>c===s).length));
  return [1,price*4-1,Number(turnBet===6),Number(turnBet===12),
    Number(new Set(ranks).size<5),Number(most>=3),Number(most>=4),
    Number(ranks.slice(0,4).includes(ranks[4])),Number(turnBet>0)*(price*4-1)];
}
export function probability(weights,features){
  if(weights.length!==features.length)throw Error('Wrong model width');
  const z=weights.reduce((s,w,j)=>s+w*features[j],0);
  if(!Number.isFinite(z))throw Error('Nonfinite model score');
  return 1/(1+Math.exp(-z));
}
export function features(spot,history){
  const [n,delta]=history.bySize[bucket(spot)];
  // Partial pooling toward zero residual protects the first few observations.
  // Each residual uses the context prediction at the time of that bet.
  const overall=(history.folds-history.expected)/(history.n+8);
  return [...context(spot),overall,delta/(n+8)];
}
export function observe(history,spot,action,contextPrediction){
  if(!['call','raise','fold'].includes(action)||!(contextPrediction>=0&&contextPrediction<=1))
    throw Error('Expected a completed response');
  const y=Number(action==='fold');
  const [n,delta]=history.bySize[bucket(spot)];
  return {n:history.n+1,folds:history.folds+y,expected:history.expected+contextPrediction,
    bySize:history.bySize.map((v,i)=>i===bucket(spot)?[n+1,delta+y-contextPrediction]:v)};
}
export function forecast(model,spot,history){
  return {
    constant:model.rate,
    public:probability(model.context,context(spot)),
    frequency:(history.folds+8*model.rate)/(history.n+8),
    adaptive:probability(model.adaptive,features(spot,history))
  };
}
