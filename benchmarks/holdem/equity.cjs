'use strict';
// Exact showdown enumeration for the lab, independent of the course's
// five-card evaluator. Four 13-bit rank masks, one per suit.
const ranks='23456789TJQKA', suits='♥♠♦♣';
const deck=Array.from({length:52},(_,i)=>ranks[i%13]+suits[i/13|0]);
const hi=m=>1<<(31-Math.clz32(m));
const straight=new Uint16Array(8192), count=new Uint8Array(8192);
const top=Array.from({length:6},()=>new Uint16Array(8192));
for(let m=1;m<8192;m++){
  count[m]=1+count[m&(m-1)];
  for(let n=1;n<=5;n++)top[n][m]=hi(m)|top[n-1][m^hi(m)];
  const runs=m&(m<<1)&(m<<2)&(m<<3)&(m<<4);
  straight[m]=runs?hi(runs):(m&4111)===4111?8:0;
}
const category=1<<26;
function rank(a,b,c,d){
  const all=a|b|c|d;
  const flush=count[a]>=5?a:count[b]>=5?b:count[c]>=5?c:count[d]>=5?d:0;
  if(flush && straight[flush])return 8*category+straight[flush];
  const four=a&b&c&d;
  if(four)return 7*category+(four<<13)+hi(all^four);
  const triples=((a&b)&(c|d))|((c&d)&(a|b));
  const pairs=(a&b)|(c&d)|((a|b)&(c|d));
  if(triples && (pairs^hi(triples)))return 6*category+(hi(triples)<<13)+hi(pairs^hi(triples));
  if(flush)return 5*category+top[5][flush];
  if(straight[all])return 4*category+straight[all];
  if(triples)return 3*category+(triples<<13)+top[2][all^triples];
  if(count[pairs]>=2)return 2*category+(top[2][pairs]<<13)+hi(all^top[2][pairs]);
  if(pairs)return category+(pairs<<13)+top[3][all^pairs];
  return top[5][all];
}
function masks(cards){
  const bits=[0,0,0,0];
  for(const card of cards)bits[suits.indexOf(card[1])]|=1<<ranks.indexOf(card[0]);
  return bits;
}
const score=cards=>rank(...masks(cards));
function exact(hand,board,other){
  const used=new Set([...hand,...board,...other]);
  if(used.size!==4+board.length || [...used].some(c=>!deck.includes(c)))throw Error('Invalid deal');
  const left=deck.map((c,i)=>used.has(c)?null:i).filter(i=>i!==null);
  const mine=masks([...hand,...board]), theirs=masks([...other,...board]);
  let wins=0,ties=0,total=0;
  function enumerate(start,need){
    if(!need){
      const diff=rank(...mine)-rank(...theirs);
      if(diff>0)wins++;
      if(diff===0)ties++;
      total++;
      return;
    }
    for(let i=start;i<=left.length-need;i++){
      const suit=left[i]/13|0, bit=1<<(left[i]%13);
      mine[suit]^=bit;theirs[suit]^=bit;
      enumerate(i+1,need-1);
      mine[suit]^=bit;theirs[suit]^=bit;
    }
  }
  enumerate(0,5-board.length);
  return {wins,ties,total,equity:(wins+ties/2)/total};
}
module.exports={score,exact,deck};
