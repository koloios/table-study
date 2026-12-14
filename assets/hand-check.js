'use strict';

// Questions depend only on the public decision snapshot and the learner's
// action. Rebuilding them never consumes the table's random stream.
const HandCheck=(()=>{
  const pct=x=>(100*x).toFixed(1)+'%';
  function percentages(rates){
    // Even a one-chip call into 199 must have distinct displayed choices.
    for(const digits of [1,2,3]){
      const labels=rates.map(x=>(100*x).toFixed(digits)+'%');
      if(new Set(labels).size===rates.length)return labels;
    }
    throw Error('Indistinguishable hand check choices');
  }
  const names={price:'Call price',horizon:'One card or two?',outs:'Winning rivers',bluff:'Bluff price',catch:'Catching bluffs'};
  const unseen=v=>Poker.deck.filter(c=>!v.board.includes(c)&&!v.hand.includes(c));
  const best=(cards,board)=>Poker.best([...cards,...board]);
  const allIn=v=>v.stacks[0]===v.legal.toCall||v.stacks[1]===0;
  function price(v){
    const {toCall:c,potIfCalled:p}=v.legal;
    const excess=v.pot+c-p;
    const choices=percentages([c/p,c/(p-c),c/(p+c)]);
    return {
      title:'What is the call price?',
      prompt:'The pot shows '+v.pot+' chips. You owe '+c+' to call.'+
        (excess?' Your opponent would get '+excess+' unmatched chips back.':'')+' What percentage of the pot after calling would cover your cost?',
      choices,
      mistakes:{[choices[1]]:'You divided by the pot before your call. Your call goes into the pot too.',
        [choices[2]]:'That total includes your call twice. Count the extra chips only once.'},
      hint:'Count the chips you can actually win, including your call. Divide the extra chips you owe by that total.',
      explain:'<p>The pot already includes the opposing bet. '+(excess?'Remove the unmatched chips. ':'')+
        'Add your call once.</p><p class="calc">'+v.pot+(excess?' − '+excess:'')+' + '+c+' = '+p+' chips<br>'+
        c+' ÷ '+p+' ≈ <strong>'+choices[0]+'</strong></p><p>'+
        (v.street==='river'||allIn(v)?'The call ends betting. To earn chips on average, your share including half of ties needs to exceed this price.':
          'This is the immediate price. Later bets can change the value of calling.')+'</p>'
    };
  }
  function horizon(v){
    const c=v.legal.toCall,both=allIn(v),rank=v.hand[0][0];
    const hits=unseen(v).filter(card=>card[0]===rank);
    const n=hits.length,m=47-n;
    // With a single hit, doubling happens to be exactly right.
    const [one,two,extra]=percentages([n/47,1-m/47*((m-1)/46),n===1?1/46:2*n/47]);
    return {
      title:'How far can you count?',
      prompt:(c?'Suppose you call '+c+'. '+(both?'One player will be all-in.':'Both players will have chips left.'):
        'Your opponent checked. Suppose you check back.')+' On the cards you are guaranteed to see, what is the chance of seeing another '+
        (rank==='T'?'10':rank)+'? Treat unseen cards as equally likely.',
      choices:both?[two,one,extra]:[one,two,extra],
      mistakes:{[extra]:n===1?'Before the turn there are 47 unseen cards.':'Doubling the one-card chance counts a hit on both streets twice.'},
      hint:'Can a turn bet still make you fold before the river? For two chances, subtract the chance of missing twice from 100%.',
      explain:'<p>'+ (both?'Betting ends, so count both cards.':'You reach the turn. Another bet could make you fold before the river.')+
        ' You know five cards, leaving 47 unseen. '+(n?'These match the rank of '+CardNotes.card(v.hand[0])+' '+CardNotes.hand(hits)+'.':'')+
        '</p><p class="calc">Turn only · '+n+' ÷ 47 ≈ '+one+'<br>By the river · 1 − ('+m+' ÷ 47 × '+(m-1)+' ÷ 46) ≈ '+two+
        '</p><p>After a miss, one fewer card can miss again. Hitting the rank still might lose the pot.</p>'
    };
  }
  function outs(v){
    // Prefer a plausible hand currently ahead. Bound the work even when
    // the learner has a very strong made hand.
    const pool=unseen(v),mine=best(v.hand,v.board).score;
    const options=pool.map((c,i)=>[c,pool[(i+11)%pool.length]]);
    const opp=options.find(pair=>best(pair,v.board).score>mine)||options[0];
    const rivers=Poker.rivers({board:v.board,you:v.hand,opp});
    const wins=rivers.filter(r=>r.result>0),ties=rivers.filter(r=>!r.result);
    const other=rivers.filter(r=>r.result<=0);
    if(!wins.length||other.length<2)return;
    const choices=[wins[0].card,other[0].card,other.at(-1).card];
    const rows=choices.map(card=>{
      const board=[...v.board,card],a=best(v.hand,board),b=best(opp,board);
      return '<li>'+CardNotes.card(card)+' · '+(a.score>b.score?'Win':a.score===b.score?'Split':'Lose')+
        '<br>You '+CardNotes.hand(a.cards)+'<br>Opponent '+CardNotes.hand(b.cards)+'</li>';
    });
    return {
      title:'Which river wins outright?',
      prompt:'For this example, give your opponent '+CardNotes.hand(opp)+'. These are hypothetical cards. Which river gives you the whole pot?',
      choices,cardChoices:true,hint:'Compare each player’s best five cards. A split pot does not count as a win.',
      explain:'<p>Eight cards are visible in this example, so 52 − 8 = 44 possible rivers. Compare the best five on each one.</p>'+
        '<ul class="check-rivers">'+rows.join('')+'</ul><p class="calc">'+wins.length+' wins ÷ 44 ≈ '+pct(wins.length/44)+
        ' outright<br>'+ties.length+' splits · '+(44-wins.length-ties.length)+' losses</p>'+
        '<details><summary>See all winning rivers</summary><p>'+CardNotes.hand(wins.map(r=>r.card))+'</p>'+
        (ties.length?'<p>These split the pot '+CardNotes.hand(ties.map(r=>r.card))+'.</p>':'')+'</details>'
    };
  }
  function bluff(v,bet){
    const p=v.pot,risk=Math.min(bet,v.stacks[1]);
    const choices=percentages([risk/(p+risk),risk/(p+2*risk),risk<=p?risk/p:risk/(p+3*risk)]);
    return {
      title:'How often must a bluff work?',
      prompt:'You bet '+bet+' into '+p+'. '+(risk<bet?'Only '+risk+' chips can be matched. ':'')+
        'Imagine a pure bluff that loses the amount at risk whenever your opponent continues. What fold rate breaks even?',
      choices,
      mistakes:{[choices[1]]:'That is the caller’s price. A successful bluff wins the existing pot before anyone calls.'},
      hint:'When they fold, you gain the pot. When they continue, you lose the chips at risk. Divide risk by reward plus risk.',
      explain:'<p>A fold earns '+p+' chips. Continuing costs you '+risk+'. At break-even, gains from folds cover all losses.</p>'+
        '<p class="calc">Risk ÷ (reward + risk)<br>'+risk+' ÷ ('+p+' + '+risk+') ≈ <strong>'+choices[0]+
        '</strong></p><p>This is a threshold for a pure bluff. Your hand may win when called, and the actual fold rate is uncertain.</p>'
    };
  }
  function catcher(v){
    const {toCall:c,potIfCalled:p}=v.legal;
    const mine=best(v.hand,v.board),pool=unseen(v);
    let weak,strong;
    for(let i=0;i<pool.length&&!(weak&&strong);i++){
      for(let j=i+1;j<pool.length&&!(weak&&strong);j++){
        const pair=[pool[i],pool[j]],score=best(pair,v.board).score;
        if(score<mine.score)weak??=pair;
        if(score>mine.score)strong??=pair;
      }
    }
    if(!weak||!strong)return;
    const n=Math.max(1,Math.floor(10*c/p)+(Poker.deck.indexOf(v.hand[0])%2));
    const net=n*p-10*c,choices=['Call','Fold','Break even'];
    const answer=choices.splice(net>0?0:net<0?1:2,1)[0];
    return {
      title:'Can you catch this bluff?',
      prompt:'Suppose the bettor has '+CardNotes.hand(weak)+' '+n+' times in 10 and '+CardNotes.hand(strong)+' the other '+(10-n)+
        '. Calling costs '+c+' for a final pot of '+p+'. Which earns more on average?',
      choices:[answer,...choices],hint:'Find the hand you beat. Multiply its frequency by the final pot, then subtract the call.',
      explain:'<p>Your '+mine.category+' beats '+CardNotes.hand(weak)+' and loses to '+CardNotes.hand(strong)+'.</p>'+
        '<p>Your best five '+CardNotes.hand(mine.cards)+'<br>Weaker hand '+CardNotes.hand(best(weak,v.board).cards)+
        '<br>Stronger hand '+CardNotes.hand(best(strong,v.board).cards)+'</p>'+
        '<p class="calc">Call · '+n+' ÷ 10 × '+p+' − '+c+' = '+(net/10).toFixed(1)+' chips<br>Fold · 0 chips</p>'+
        '<p>Those frequencies are assumptions for practice. The real betting range is unknown.</p>'
    };
  }
  const version=2;
  function orderChoices(choices,view,index,kind,id,legacy){
    if(legacy){
      const offset=(Poker.deck.indexOf(view.hand[0])+view.pot+index)%choices.length;
      choices.push(...choices.splice(0,offset));
      return;
    }
    // Each question gets its own shuffle, independent of scheduling and the
    // deck. Mix the hash before taking remainders for the small permutations.
    const key=[id,index,kind,...view.hand,...view.board,view.pot].join('|');
    let seed=2166136261;
    for(let i=0;i<key.length;i++)seed=Math.imul(seed^key.charCodeAt(i),16777619);
    seed=Math.imul(seed^(seed>>>16),0x85ebca6b);
    seed=Math.imul(seed^(seed>>>13),0xc2b2ae35);
    seed=(seed^(seed>>>16))>>>0;
    for(let n=choices.length;n>1;n--){
      const j=seed%n;
      [choices[n-1],choices[j]]=[choices[j],choices[n-1]];
      seed=Math.floor(seed/n);
    }
  }
  function plan(decisions,due=[],{id='',version:orderVersion=version}={}){
    const candidates=new Map();
    decisions.forEach(({view:v,bet},i)=>{
      if(v.legal.toCall)candidates.set('price',i);
      if(v.street==='flop'&&(v.legal.toCall||v.button===0)&&unseen(v).some(c=>c[0]===v.hand[0][0]))candidates.set('horizon',i);
      if(v.street==='turn')candidates.set('outs',i);
      if(bet)candidates.set('bluff',i);
      else if(v.street==='river'&&v.legal.toCall)candidates.set('catch',i);
    });
    const items=[];
    for(const kind of new Set([...due,'price','bluff','catch','outs','horizon'])){
      if(!candidates.has(kind)||items.length===3)continue;
      const index=candidates.get(kind),{view,bet}=decisions[index];
      const q=({price,horizon,outs,bluff,catch:catcher})[kind](view,bet);
      if(!q)continue;
      const answer=q.choices[0],choices=[...q.choices];
      orderChoices(choices,view,index,kind,id,orderVersion===1);
      items.push({...q,index,kind,name:names[kind],choices,answer:choices.indexOf(answer)});
    }
    return items.sort((a,b)=>a.index-b.index);
  }
  function certainFold({view:v,label}){
    if(v.street!=='river'||label!=='fold'||!v.legal.toCall)return '';
    const {losses,ties}=HeadsUp.riverEquity(v);
    if(losses)return '';
    const {potIfCalled:p,toCall:c}=v.legal;
    const gain=(ties?p/2:p)-c;
    if(gain<=0)return '';
    return '<p class="calc">You folded with '+best(v.hand,v.board).category+
      ' on the river. None of the 45 × 44 ÷ 2 = 990 possible hands beats you. Even the worst case earns '+
      (ties?p+' ÷ 2':p)+' − '+c+' = '+gain+' chips by calling. Folding earns 0.</p>';
  }
  return {plan,certainFold,version};
})();
