'use strict';

// Single-dummy play. Computer seats choose cards using their own hand and the public trick.
const BridgeBoard = (() => {
  const seats = ['North','East','South','West'];
  const suits = ['♠','♥','♦','♣'];
  const names = {'♠':'spades','♥':'hearts','♦':'diamonds','♣':'clubs',NT:'no-trump'};
  const ranks = '23456789TJQKA';
  const next = seat => seats[(seats.indexOf(seat)+1)%4];
  const partner = seat => next(next(seat));
  const ns = seat => seat==='North' || seat==='South';
  const rank = c => ranks.indexOf(c[0]);
  const deck = suits.flatMap(s=>Array.from(ranks,r=>r+s));
  // Hands list spades, hearts, diamonds and clubs. The other seats take the
  // shuffled remainder, preserving the same deal on reload.
  const boards = {
    'full-nt':[
      {S:'A85 A73 65 KJ862', N:'K43 K84 KQJT9 74', strain:'NT', level:2, source:'♦', plan:'establish'},
      {S:'KQ4 K73 A85 7543', N:'A85 82 764 AKQJT', strain:'NT', level:3, source:'♣', plan:'cash'}
    ],
    'draw-trumps':[
      {S:'A3 AKQ85 K4 QJ52', N:'K42 J73 A65 KT84', strain:'♥', level:4, plan:'draw'},
      {S:'742 AKQ85 K4 AJ2', N:'5 J73 AQ652 K864', strain:'♥', level:4, plan:'ruff'}
    ],
    'defend':[
      {W:'AK3 A62 KJ8 K742', E:'Q65 K83 Q953 AQ3', N:'T984 QJT9 762 J5', strain:'NT', level:3, declarer:'West', lead:'Q♥'},
      {E:'AJ3 Q53 KJ7 AK53', W:'Q72 K42 QT5 QJ74', S:'T65 AJT98 832 T8', strain:'NT',level:2,declarer:'East',lead:'J♥'}
    ],
    'declare-board':[
      {S:'AKJ85 AK43 A6 82', N:'Q72 65 K832 K743', strain:'♠', level:4, plan:'draw'},
      {S:'AQ3 K84 KQ4 K752', N:'J82 Q52 A63 Q964', strain:'NT',level:3,source:'♣',plan:'establish'}
    ],
    'defend-board':[
      {E:'A83 K82 AQ7 K652', W:'754 A94 K83 QJ83', S:'KQJT9 T53 J64 74', strain:'NT',level:3,declarer:'East',lead:'K♠'},
      {W:'AK5 A62 K83 K742', E:'Q43 873 AQ6 QJ83', N:'76 KQJT9 J74 T65', strain:'NT',level:3,declarer:'West',lead:'K♥'}
    ]
  };

  // Recovery boards are separate from both original capstones. The learner
  // cannot use cards disclosed by an unexpected auction to plan this board.
  const recoveryBoards={
    'declare-board':[
      {S:'AQ743 AK2 85 Q73', N:'KJ8 873 A64 KJ82', strain:'♠',level:4},
      {S:'AK3 QJ8 863 AQT5', N:'872 A65 KQJT2 76', strain:'NT',level:3,source:'♦'}
    ],
    'defend-board':[
      {W:'AQ5 K43 A75 K643', E:'K83 AQ7 964 Q852', N:'JT96 95 KQJ8 J97', strain:'NT',level:3,declarer:'West',lead:'K♦'},
      {E:'KQ4 AK8 K94 JT86', W:'A96 Q74 QT5 Q752', S:'J53 JT962 AJ82 4', strain:'NT',level:3,declarer:'East',lead:'J♥'}
    ]
  };
  function deal(id,variant,recovery=false) {
    const extra=id==='defend-board' && Number.isSafeInteger(variant) && variant>=2;
    const v=extra?variant%2:variant===1 || variant==='fresh' ? 1 : 0;
    let b=(recovery?recoveryBoards:boards)[id]?.[v];
    if (!b) throw new RangeError('Unknown Bridge board');
    // Further practice assigns the contract. Keep declarer and the opening
    // leader's teaching hands, then deal the other two hands from a new seed.
    if(extra){
      b={...b};
      const fixed=[b.declarer,next(b.declarer)];
      for(const seat of seats)if(!fixed.includes(seat))delete b[seat[0]];
    }
    const hands={};
    for (const seat of seats) if (b[seat[0]]) {
      hands[seat]=b[seat[0]].split(' ').flatMap((group,i)=>Array.from(group,r=>r+suits[i]));
    }
    const known=new Set(Object.values(hands).flat());
    const remaining=deck.filter(c=>!known.has(c));
    let seed=981+Object.keys(boards).indexOf(id)*271+(extra?variant:v)*47+(recovery?61:0);
    for(let i=remaining.length-1;i>0;i--){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const j=Math.floor(seed/4294967296*(i+1));
      [remaining[j],remaining[i]]=[remaining[i],remaining[j]];
    }
    for(const seat of seats) if(!hands[seat]) hands[seat]=remaining.splice(0,13);
    return {b,hands,v};
  }

  function winner(trick,trump) {
    const priority=c=>(c[1]===trump?32:c[1]===trick[0].card[1]?16:0)+rank(c);
    return trick.reduce((best,p)=>priority(p.card)>priority(best.card)?p:best).seat;
  }
  function legal(hand,trick) {
    const follow=hand.filter(c=>c[1]===trick[0]?.card[1]);
    return follow.length?follow:hand;
  }
  function points(contract,tricks,vul) {
    if(!contract) return 0;
    const level=Number(contract[0]), strain=contract.slice(1), extra=tricks-6-level;
    if(extra<0) return extra*(vul?100:50);
    const rate=['♣','♦'].includes(strain)?20:30;
    const base=level*rate+(strain==='NT'?10:0);
    return base+extra*rate+(base>=100?(vul?500:300):50)+(level===6?(vul?750:500):level===7?(vul?1500:1000):0);
  }
  function firstBid(s) { return s.id==='defend-board'?'1♦':'1'+s.b.strain; }
  function auctionChoices(s) {
    if(!s.auction.length) return ['Pass',firstBid(s)];
    if(s.id==='declare-board' && s.auction.some(a=>a.seat==='North' && a.bid!=='Pass')){
      return ['Pass',s.v?'3NT':'4♠'];
    }
    return ['Pass'];
  }
  function computerBid(s) {
    const bids=s.auction.filter(a=>a.bid!=='Pass');
    if(s.id==='declare-board'){
      if(s.turn==='North' && bids.length===1 && bids[0].seat==='South')return s.v?'2NT':'2♠';
    }else{
      if(!bids.length && s.turn===s.b.declarer)return '1NT';
      if(bids.length===1 && bids[0].seat===s.b.declarer && s.turn===partner(s.b.declarer))return '3NT';
    }
    return 'Pass';
  }
  function bid(s,call) {
    s.auction.push({seat:s.turn,bid:call});s.turn=next(s.turn);
    const last=s.auction.filter(a=>a.bid!=='Pass').at(-1);
    const ended=s.auction.length>=4 && s.auction.slice(-3).every(a=>a.bid==='Pass');
    if(!ended)return;
    if(!last){s.phase='score';s.turn=null;return;}
    s.contract=last.bid;
    const strain=last.bid.slice(1);
    s.declarer=s.auction.find(a=>ns(a.seat)===ns(last.seat) && a.bid.slice(1)===strain).seat;
    s.turn=next(s.declarer);s.phase='leader';
  }
  function record(s,skill,choice,correct,explanation){ s.decisions.push({skill,choice,correct,explanation}); }
  function play(s,card) {
    const seat=s.turn;
    s.hands[seat].splice(s.hands[seat].indexOf(card),1);
    s.trick.push({seat,card});s.turn=next(seat);
    if(s.tricks.length===0 && s.trick.length===1)s.phase='plan';
    if(s.trick.length===4) s.phase='collect';
  }
  function computerCard(s) {
    const hand=s.hands[s.turn], cards=legal(hand,s.trick);
    if(!s.tricks.length && !s.trick.length && cards.includes(s.b.lead))return s.b.lead;
    const low=cards.slice().sort((a,b)=>rank(a)-rank(b));
    if(!s.trick.length) {
      // Lead the highest card in the longest suit.
      const groups=suits.map(suit=>low.filter(c=>c[1]===suit)).sort((a,b)=>b.length-a.length);
      return groups[0].at(-1);
    }
    if(winner(s.trick,s.contract.slice(1))===partner(s.turn))return low[0];
    return low.find(card=>winner([...s.trick,{seat:s.turn,card}],s.contract.slice(1))===s.turn) || low[0];
  }
  function human(s) {return s.turn==='South' || s.declarer==='South' && s.turn===partner(s.declarer);}
  function auto(s) {
    while(s.phase==='auction' && s.turn!=='South')bid(s,computerBid(s));
    while(s.phase==='play' && !human(s))play(s,computerCard(s));
  }
  function openingPlan(s) {
    if(s.v===0){
      const options=['Four sure tricks, then develop diamonds','Eight sure tricks in spades and hearts','Four sure tricks, then cash four clubs immediately'];
      return {title:'Plan your source of tricks',text:'How many tricks can you count in spades and hearts? Where could the rest of your eight come from?',
        options,answer:options[0],hint:'Count each ace and king once. Look for five cards in a row in dummy.',
        why:'A♠ K♠ and A♥ K♥ can win four separate tricks. North has K♦ Q♦ J♦ 10♦ 9♦. Once A♦ takes one of them, four can win. Keep a way back to North.'};
    }
    const options=['Lead a low spade to North','Lead a low club to North','Lead a low diamond to North'];
    return {title:'Plan your source of tricks',text:'Which suit can give you five immediate tricks? Lead that same suit from South to reach North.',
      options,answer:options[1],hint:'Find a sequence in North that starts with the ace and has no gaps.',
      why:'North holds A♣ K♣ Q♣ J♣ 10♣. Any small club from South reaches those five winners. With three separate spade tricks and A♦, that gives you a route to nine.'};
  }
  // At the pause all four cards have been collected. Only the two visible
  // hands and cards already played can establish a guaranteed crossing.
  function crossingPlan(s) {
    const {North,South}=s.hands;
    const played=new Set(s.tricks.flatMap(t=>t.plays.map(p=>p.card)));
    const suit=s.b.source;
    const holding=North.filter(c=>c[1]===suit);
    if(!holding.length)return null;
    if(suit==='♦' && !played.has('A♦')){
      const options=['Cash all of North’s diamonds now','Remove the ace of diamonds first'];
      return {title:'Recheck your diamonds',text:'Look at the tricks already played. What still stands between North and a run of diamond winners?',
        options,answer:options[1],hint:'Is the top diamond in the trick history?',
        why:'A♦ is still out. A defender can win a diamond trick. Keep a way back to North for the remaining diamonds.'};
    }
    if(s.turn==='North'){
      const options=['Spades','Hearts','Diamonds','Clubs'];
      return {title:'Dummy has the lead',text:'Which five-card suit from North’s starting hand still has winners you can take now?',
        options,answer:options[suits.indexOf(suit)],hint:'Look at the high cards left in the planned suit.',
        why:'North is already on lead. The remaining '+names[suit]+' in dummy are high, so you can take them now.'};
    }
    const unseen=deck.filter(c=>!played.has(c) && !North.includes(c) && !South.includes(c));
    const leads=South.filter(c=>North.some(n=>n[1]===c[1] && rank(n)>rank(c) &&
      !unseen.some(u=>u[1]===n[1] && rank(u)>rank(n))));
    const none='No sure crossing in one trick';
    const options=[...South,none];
    const valid=leads.length?leads:[none];
    const source=suit==='♦'?'The diamond ace has gone.':'North still holds winning clubs.';
    return {title:'How can you reach dummy?',text:source+' Imagine South on lead with these cards still in hand. Choose any lead that guarantees North wins this trick.',
      options,answer:valid[0],valid,hint:'North must beat your lead and every card the defenders could still hold in that suit.',
      why:leads.length?'South can lead '+leads.join(', ')+'. Play a higher winner in North to reach the '+names[suit]+'.':
        'No single lead guarantees a crossing. Look for a defender’s return or a chance to establish another entry.'};
  }
  function entryReview(s) {
    const suit=s.b.source;
    for(const [i,t] of s.tricks.entries()){
      const lead=t.plays[0];
      if(lead.seat!=='South' || t.winner!=='North')continue;
      const win=t.plays.find(p=>p.seat==='North').card;
      const later=s.tricks.slice(i+1).some(trick=>trick.plays.some(p=>p.seat==='North' && p.card[1]===suit));
      if(later || win[1]===suit)return 'Trick '+(i+1)+' · South led '+lead.card+' and North won with '+win+'. '+(later?'Dummy still had '+names[suit]+' to lead.':'That used dummy’s last '+names[suit].slice(0,-1)+'.');
    }
    const spent=s.tricks.find(t=>t.winner==='South' && t.plays.some(p=>p.seat==='North' && ['K♠','K♥'].includes(p.card) && p.card[1]===t.plays[0].card[1]));
    if(spent && !s.v)return 'Trick '+(s.tricks.indexOf(spent)+1)+' · South’s ace and North’s king fell on the same trick. Those two honors won one trick together and the king could no longer bring you back to dummy.';
    return 'No direct crossing from South to dummy’s long suit was observed. Check the trick history to see how North gained or lost the lead.';
  }
  function plan(s) {
    if(s.id==='full-nt' && !s.legacyPlan)return openingPlan(s);
    const dummy=partner(s.declarer), strain=s.contract.slice(1);
    if(s.declarer!=='South') {
      const target=14-(6+Number(s.contract[0]));
      return {title:'Plan the defence',text:'Dummy is now visible. How many tricks must North–South win to defeat this contract?',options:[target-1,target,target+1].map(String),answer:String(target),
        why:'Declarer needs '+(14-target)+' tricks out of 13. Winning '+target+' denies the contract.'};
    }
    if(s.id==='defend-board' && !s.recovery){
      return {title:'Read your alternative contract',text:'Your opening bought the contract. Which suit can win a trick by trumping?',options:suits.map(suit=>names[suit]),answer:names[strain],why:'The strain of the final contract sets the trump suit.'};
    }
    if(strain!=='NT'){
      const short=suits.find(suit=>suit!==strain && (s.hands[dummy].filter(c=>c[1]===suit).length<=1) && s.hands.South.filter(c=>c[1]===suit).length>=3);
      const options=['Draw opposing trumps','Save dummy’s trumps for a ruff'];
      return {title:'Plan the trump play',text:'Look for a short side suit in dummy opposite length in South. Which plan fits the two visible hands?',options,answer:options[short?1:0],why:short?'Dummy is short in '+names[short]+'. Keep a trump there to win a later loser.':'Dummy has no singleton or void opposite three or more side cards in South. Drawing trumps can protect your side winners.'};
    }
    const suit=s.b.source || '♦';
    const owned=[...s.hands.South,...s.hands.North].filter(c=>c[1]===suit);
    const options=['Cash a run of top cards','Establish the suit by forcing out the ace'];
    const hasRun=['A','K','Q'].every(r=>owned.includes(r+suit));
    return {title:'Plan your source of tricks',text:'Examine '+names[suit]+' in the two visible hands. Which plan fits that suit?',options,answer:options[hasRun?0:1],why:hasRun?'Your two hands hold the top honors together. Check which hand will remain on lead as you cash them.':'The defenders hold the ace. Force it out while you have an entry to the remaining high cards.'};
  }
  function midway(s) {
    if(s.id==='full-nt' && !s.legacyPlan){
      const task=crossingPlan(s);
      if(task)return task;
    }
    if(!ns(s.declarer)) {
      const plays=s.tricks.flatMap(t=>t.plays.slice(1).filter(p=>p.card[1]!==t.plays[0].card[1]).map(p=>({seat:p.seat,suit:t.plays[0].card[1]})));
      const p=plays.at(-1);
      if(p) return {title:'Review the defensive evidence',text:p.seat+' discarded on a '+names[p.suit]+' lead. What did that play establish?',options:['That seat had no '+names[p.suit],'That seat holds the ace of the suit'],answer:'That seat had no '+names[p.suit],why:'A player holding the suit led must follow it. A discard proves that seat was void.'};
      const led=s.tricks[0].plays[0];
      return {title:'Look for a defensive continuation',text:'Your opening suit was '+names[led.card[1]]+'. Before returning it, what should you check in the public play?',options:['Which honors have fallen and whether partner can still win','Whether partner certainly has every missing winner'],answer:'Which honors have fallen and whether partner can still win',why:'A lead shows a suit of interest. Played honors and dummy help you judge whether it can produce another trick.'};
    }
    const needed=Math.max(0,6+Number(s.contract[0])-s.nsTricks);
    return {title:'Recount before continuing',text:'Your side has won '+s.nsTricks+' tricks. How many more do you need to make '+s.contract+'?',options:[needed,needed+1,needed+2].map(String),answer:String(needed),why:'The target is '+(6+Number(s.contract[0]))+'. Subtract the tricks your side already holds, stopping at zero.'};
  }

  function totals(s) {
    if(!s.contract)return {southScore:0,made:false,declarerTricks:0};
    const declarerTricks=ns(s.declarer)?s.nsTricks:13-s.nsTricks;
    const score=points(s.contract,declarerTricks,s.v===1);
    return {southScore:ns(s.declarer)?score:-score,made:declarerTricks>=6+Number(s.contract[0]),declarerTricks};
  }
  const capstone = id => id==='declare-board' || id==='defend-board';
  function contractOutcome(s) {
    const difference=totals(s).declarerTricks-6-Number(s.contract[0]);
    return difference>0?'Made with overtricks':difference<0?'Defeated':'Made exactly';
  }
  function scoreOptions(s) {
    if(!capstone(s.id))return ['Defeated','Made exactly','Made with overtricks'];
    const n=totals(s).southScore;
    return [...new Set([n,-n,n+50,n-50])].sort((a,b)=>a-b).map(String);
  }
  function returnWinners(s) {
    if(s.phase!=='play' || s.contract.slice(1)!=='NT' || !s.tricks.length || ns(s.declarer) || s.turn!=='South' || s.trick.length || s.returnAsked)return [];
    const suit=s.tricks[0].plays[0].card[1];
    const played=new Set(s.tricks.flatMap(t=>t.plays.map(p=>p.card)));
    const remaining=deck.filter(c=>c[1]===suit && !played.has(c)).sort((a,b)=>rank(b)-rank(a));
    const wins=[];
    for(const c of remaining){if(!s.hands.South.includes(c))break; wins.push(c);}
    return wins;
  }
  function defenceChoice(s) {
    if(s.phase!=='play' || ns(s.declarer) || s.turn!=='South' || s.returnAsked)return null;
    const cash=returnWinners(s);
    if(cash.length)return {good:cash,prompt:'South has regained the lead. Cash an established winner in the opening suit. Check the history for honors already played.',
      why:'The public play leaves '+cash.join(' or ')+' high in the opening suit. Any of these cards cashes a defensive trick now.'};
    if(s.trick.length!==3)return null;
    const options=legal(s.hands.South,s.trick);
    if(options.length<2)return null;
    const ahead=winner(s.trick,s.contract.slice(1)), partnerAhead=ahead==='North';
    const good=options.filter(card=>{
      const w=winner([...s.trick,{seat:'South',card}],s.contract.slice(1));
      return partnerAhead?w==='North':w==='South';
    });
    if(!good.length || good.length===options.length)return null;
    return {good,prompt:partnerAhead?'South plays last. Leave North on lead while keeping your higher winner.':
      'South plays last. Take this defensive trick now if you can.',
      why:partnerAhead?'North already has the winning card. Playing '+good.join(' or ')+' lets North keep the lead.':
      'The three cards already played show the card to beat. '+good.join(' or ')+' takes the trick.'};
  }
  function apply(s,choice) {
    if(typeof choice!=='string')return false;
    const decisionCount=s.decisions.length;
    if(choice.startsWith('attempt:')){
      const card=choice.slice(8);
      if(s.phase!=='play' || s.illegalThisTurn || !human(s) || !s.hands[s.turn].includes(card) || legal(s.hands[s.turn],s.trick).includes(card))return false;
      const why='You hold '+names[s.trick[0].card[1]]+'. Follow that suit before discarding. The card stays in your hand.';
      record(s,'turn',card,false,why);s.feedback=s.decisions.at(-1);
      s.actions.push(choice);s.illegalThisTurn=true;return true;
    }
    if(s.id==='full-nt' && (s.phase==='plan' || s.phase==='midway') && choice==='hint'){
      if(s.hinted || !panel(s).hint)return false;
      s.hinted=true;
      s.actions.push(choice);
      return true;
    }
    if(s.phase==='auction'){
      if(!auctionChoices(s).includes(choice))return false;
      if(!s.auction.length){
        const expected=s.id==='declare-board'?firstBid(s):'Pass';
        record(s,'bid',choice,choice===expected,s.id==='declare-board'?
          (s.v?'South has 17 high-card points and a balanced hand. Open 1NT under this agreement.':'South has five spades and opening strength. Open one spade.'):
          'This course uses natural openings. South has fewer than 12 high-card points. Pass and listen.');
      }else if(auctionChoices(s).length>1){
        const expected=s.v?'3NT':'4♠';
        record(s,'bid',choice,choice===expected,s.v?'With a maximum 17, accept partner’s balanced invitation to game.':'Partner has shown support. With 19 high-card points, partner’s minimum six gives 25 together. Bid game in the agreed spade fit.');
      }
      bid(s,choice);
    }else if(s.phase==='leader'){
      if(!seats.includes(choice))return false;
      record(s,'turn',choice,choice===s.turn,'The opening lead comes from '+s.turn+', one seat clockwise from declarer '+s.declarer+'.');
      s.phase='play';
    }else if(s.phase==='plan' || s.phase==='midway'){
      if(s.id==='full-nt' && s.phase==='plan' && ['Cash a run of top cards','Establish the suit by forcing out the ace'].includes(choice))s.legacyPlan=true;
      const task=s.phase==='plan'?plan(s):midway(s);
      if(!task.options.includes(choice))return false;
      const correct=task.valid?task.valid.includes(choice):choice===task.answer;
      record(s,ns(s.declarer)?'plan':'defence',choice,correct,task.why);
      if(s.hinted){s.decisions.at(-1).hint=true;s.hinted=false;}
      s.phase='play';
    }else if(s.phase==='play'){
      if(!human(s) || !legal(s.hands[s.turn],s.trick).includes(choice))return false;
      if(!s.trick.length && !s.tricks.length && s.b.lead && !ns(s.declarer)){
        record(s,'defence',choice,choice===s.b.lead,'The agreed opening lead on this board is '+s.b.lead+', the top of the touching sequence.');
      }
      const task=defenceChoice(s);
      if(task){
        record(s,'defence',choice,task.good.includes(choice),task.why);
        s.returnAsked=true;s.continuationCorrect=task.good.includes(choice);
      }
      s.illegalThisTurn=false;play(s,choice);
    }else if(s.phase==='collect'){
      if(choice!=='collect')return false;
      const w=winner(s.trick,s.contract.slice(1));
      s.tricks.push({plays:s.trick,winner:w});s.trick=[];s.turn=w;
      if(ns(w))s.nsTricks++;
      const earliestPause=s.id==='full-nt' && !s.legacyPlan?1:2;
      const defenceWon=s.tricks.length>=earliestPause && ns(w)!==ns(s.declarer);
      if(s.tricks.length===13)s.phase='score';
      else if(!s.reviewed && (s.tricks.length===6 || defenceWon)){
        s.reviewed=true;s.phase='midway';
      }else s.phase='play';
    }else if(s.phase==='score'){
      if(!scoreOptions(s).includes(choice))return false;
      const score=totals(s).southScore;
      if(!capstone(s.id)){
        const target=6+Number(s.contract[0]),tricks=totals(s).declarerTricks;
        record(s,'turn',choice,choice===contractOutcome(s),'Declarer needed '+target+' tricks and won '+tricks+'. The result was '+contractOutcome(s).toLowerCase()+'.');
      }else record(s,'score',choice,Number(choice)===score,s.contract?
        s.contract+' by '+s.declarer+' took '+totals(s).declarerTricks+' tricks, giving North–South '+score+' points.':
        'All four seats passed. Both partnerships score zero.');
      const intendedRole=s.id==='declare-board'?s.declarer==='South':s.id==='defend-board'?s.declarer && !ns(s.declarer):true;
      s.phase=intendedRole?'done':'reassign';
    }else if(s.phase==='reassign'){
      if(choice!=='assigned')return false;
      s.previousBoard={contract:s.contract,declarer:s.declarer,...totals(s),auction:s.auction.slice()};
      const {b,hands}=deal(s.id,s.v,true);
      s.b=b;s.hands=hands;s.recovery=true;s.contract=String(b.level)+b.strain;s.declarer=b.declarer || 'South';
      s.auction=[];s.trick=[];s.tricks=[];s.nsTricks=0;s.turn=next(s.declarer);
      s.phase='leader';s.reviewed=false;s.returnAsked=false;s.continuationCorrect=null;
    }else return false;
    s.feedback=s.decisions.length>decisionCount?s.decisions.at(-1):null;
    s.actions.push(choice);auto(s);return true;
  }

  function resume(id,variant,actions=[]) {
    if(!Object.hasOwn(boards,id) || !Array.isArray(actions) || actions.length>160)return null;
    const {b,hands,v}=deal(id,variant);
    const bidding=id==='declare-board' || (id==='defend-board' && !(Number.isSafeInteger(variant) && variant>=2));
    const declarer=bidding?null:b.declarer || 'South';
    const s={id,b,hands,v,auction:[],declarer,contract:bidding?null:String(b.level)+b.strain,
      phase:bidding?'auction':'leader',turn:bidding?'South':next(declarer),trick:[],tricks:[],nsTricks:0,
      recovery:false,previousBoard:null,continuationCorrect:null,reviewed:false,returnAsked:false,illegalThisTurn:false,feedback:null,actions:[],decisions:[]};
    for(const choice of actions)if(!apply(s,choice))return null;
    return s;
  }

  function result(s) {
    const skills={};
    for (const d of s.decisions)skills[d.skill]=(skills[d.skill]??true) && d.correct && !d.hint;
    return {...totals(s),contract:s.contract,declarer:s.declarer,nsTricks:s.nsTricks,
      ...(s.id==='full-nt'?{entry:entryReview(s)}:{}),
      previousBoard:s.previousBoard,continuationCorrect:s.continuationCorrect,skills,decisions:s.decisions.map(d=>({...d})),actions:[...s.actions]};
  }
  const title={
    'full-nt':'Play a full no-trump deal','draw-trumps':'Choose a trump plan','defend':'Defend a full deal',
    'declare-board':'Declarer capstone','defend-board':'Defender capstone'
  };
  function panel(s) {
    if(s.phase==='auction'){
      const options=auctionChoices(s);
      return {title:'Your call as South',text:'Call clockwise from South, the dealer. The other seats use the course partnership agreements.',
        help:'Use 1NT with a balanced 15–17. A one-major opening shows at least five cards and opening strength. A simple raise shows support and about 6–9. An invitation over 1NT asks a maximum to bid game.',
        options};
    }
    if(s.phase==='leader')return {title:'Who makes the opening lead?',text:(s.recovery?'This new board has a preassigned contract. Your earlier auction is included in the board review. ':'')+'The contract is '+s.contract+' by '+s.declarer+'. Identify who plays before dummy comes down.',options:seats};
    if(s.phase==='plan')return plan(s);
    if(s.phase==='midway')return midway(s);
    if(s.phase==='play'){
      const first=!s.trick.length && !s.tricks.length;
      const task=defenceChoice(s);
      const text=first && !ns(s.declarer)?'Lead the top of a touching honor sequence under this board’s agreement. Dummy appears after the lead.':
        task?task.prompt:
        s.trick.length?'Follow '+names[s.trick[0].card[1]]+' if you can.':'Choose a suit to lead.';
      return {title:(s.turn==='South'?'Play from South':'Play from dummy')+' · Trick '+(s.tricks.length+1),text,options:[]};
    }
    if(s.phase==='collect'){
      const w=winner(s.trick,s.contract.slice(1));
      return {title:w+' wins trick '+(s.tricks.length+1),text:s.tricks.length===12?'The play is complete. Add this last trick before scoring.':w+' leads the next trick.',options:['collect']};
    }
    if(s.phase==='reassign')return {title:'Take the assigned seat on a new board',text:'Your calls produced '+(s.contract?s.contract+' by '+s.declarer:'a passed-out board')+'. The score for that board stands. Play a different, preassigned deal as '+(s.id==='declare-board'?'declarer':'a defender')+' to complete the play portion of this capstone.',options:['assigned']};
    if(s.phase==='score'){
      if(!capstone(s.id))return {title:'Did the contract make?',text:s.declarer+' played '+s.contract+' and took '+totals(s).declarerTricks+' tricks. Compare this with the contract target.',options:scoreOptions(s)};
      return {title:'Score the board from South’s side',text:s.contract?
        'Declarer took '+totals(s).declarerTricks+' tricks in '+s.contract+'. '+(s.v?'Both sides are vulnerable.':'Neither side is vulnerable.')+' Which undoubled duplicate score goes to North–South?':
        'The board was passed out. What does North–South score?',options:scoreOptions(s),
        help:'For a made contract, count 20 per minor trick bid or 30 per major trick bid above six. No-trump adds 10 to the first trick. Add 50 for partscore, or the game bonus of 300 non-vulnerable or 500 vulnerable when the bid is worth at least 100. Overtricks earn the suit rate. Each undoubled undertrick costs 50 non-vulnerable or 100 vulnerable. Reverse the sign when South defends.'};
    }
    return {title:'Board review',text:s.contract?s.contract+' by '+s.declarer+' · '+totals(s).declarerTricks+' tricks · '+(capstone(s.id)?'North–South '+totals(s).southScore+' points':contractOutcome(s))+'.':'Passed out · North–South 0 points.',options:[]};
  }

  function reviewBoard(id,variant,actions) {
    const s=resume(id,variant);
    const reviews=[];
    const prose=value=>id==='full-nt'?CardNotes.text(value):value;
    for(const action of actions) {
      const n=s.decisions.length;
      const dummy=s.declarer && partner(s.declarer);
      const visible=[['South',s.hands.South]];
      if(dummy && dummy!=='South' && (s.trick.length || s.tricks.length))visible.push([dummy+' · Dummy',s.hands[dummy]]);
      const snapshot=visible.map(([seat,cards])=>'<p>'+seat+' · '+(cards.length?cards.map(c=>CardNotes.card(c)).join(' '):'No cards left')+'</p>').join('');
      const trick=s.trick.map(p=>p.seat+' '+CardNotes.card(p.card)).join(' · ');
      const auction=s.auction.map(a=>a.seat+' '+a.bid).join(' · ');
      const played=s.tricks.map(t=>t.plays.map(p=>p.seat+' '+CardNotes.card(p.card)).join(' · ')+' ('+t.winner+')');
      const stage=s.phase,contract=s.contract,number=s.tricks.length+1;
      const legacy=stage==='plan' && id==='full-nt' && action!=='hint' && !openingPlan(s).options.includes(action);
      const prompt=legacy?plan({...s,legacyPlan:true}).text:panel(s).text;
      if(!apply(s,action))return '';
      if(s.decisions.length>n){
        const d=s.decisions.at(-1);
        const label=stage==='auction'?'Auction':stage==='score'?'Score':stage==='leader'?'Opening leader':'Trick '+number;
        reviews.push('<details><summary>'+label+' · '+d.choice+'</summary><p>'+prompt+'</p>'+
          (auction?'<p>Auction · '+auction+'</p>':'')+(contract?'<p>Contract · '+contract+'</p>':'')+snapshot+
          (trick?'<p>Current trick · '+trick+'</p>':'')+(played.length?'<details><summary>Tricks already played</summary><ol>'+played.map(t=>'<li>'+t+'</li>').join('')+'</ol></details>':'')+
          '<p><strong>Your choice · '+prose(d.choice)+(d.hint?' · Hint used':'')+'</strong></p><p>'+prose(d.explanation)+'</p></details>');
      }
    }
    if(s.phase!=='done')return '';
    const original=deal(id,variant,s.recovery).hands;
    return (id==='full-nt'?'<p>'+CardNotes.text(entryReview(s))+'</p>':'')+reviews.join('')+'<details><summary>Reveal the four starting hands'+(s.recovery?' on the assigned board':'')+'</summary>'+
      seats.map(seat=>'<p>'+seat+' · '+original[seat].map(c=>CardNotes.card(c)).join(' ')+'</p>').join('')+'</details>';
  }
  function tableStatus(s,task){
    const target=6+Number(s.contract[0]), left=13-s.tricks.length, need=target-s.nsTricks;
    const count=s.nsTricks+' won · Target '+target+' · '+left+(left===1?' trick left':' tricks left');
    let status=need<=0?'Contract secured':need>left?'Contract down':need+' more needed';
    if(s.phase==='midway' && !task.hint)status='Count the shortfall';
    if(s.phase==='score')return '<p class="nt-count">'+count+'</p>';
    const previous=s.tricks.at(-1);
    let turn=previous?previous.winner+' won trick '+s.tricks.length+'. ':'';
    if(s.phase==='midway')turn+=s.turn+' leads next.';
    if(s.phase==='play' || s.phase==='plan'){
      const lead=s.trick[0];
      turn+=lead?lead.seat+' led '+lead.card+' · '+(s.turn==='North'?'North (dummy)':s.turn)+' to play.':s.turn+' leads.';
    }
    if(s.phase==='collect')turn='Collect trick '+(s.tricks.length+1)+' to update the count.';
    return '<p class="nt-count">'+count+' · '+status+'</p>'+(turn?'<p class="nt-turn" id="nt-turn">'+CardNotes.text(turn)+'</p>':'');
  }
  function mount(root,id,variant,onFinish,initialActions=[],onSave){
    if(!Object.hasOwn(boards,id))throw new RangeError('Unknown Bridge board.');
    let s=resume(id,variant,initialActions) || resume(id,variant);
    let saving=false;
    function choose(choice){
      if(saving)return;
      if(s.phase==='play' && s.hands[s.turn].includes(choice) && !legal(s.hands[s.turn],s.trick).includes(choice))choice='attempt:'+choice;
      if(!apply(s,choice)){
        root.querySelector('[role=status]').textContent=s.feedback?.explanation || 'Choose one of the available actions.';
        return;
      }
      const saved=onSave?.([...s.actions]);
      if(saved && typeof saved.then==='function'){
        saving=true;
        return saved.then(()=>{
          saving=false;
          if(root.isConnected!==false)render(true);
        },error=>{saving=false;throw error;});
      }
      render(true);
    }
    function text(value){return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');}
    function render(focus=false){
      const task=panel(s);
      const lesson8=id==='full-nt';
      const prose=value=>lesson8?CardNotes.text(value):text(value);
      const dummy=s.contract?partner(s.declarer):null;
      const showDummy=dummy && (s.trick.length || s.tricks.length || s.phase==='done');
      function hand(seat){
        const active=s.phase==='play' && s.turn===seat && human(s);
        const cards=s.hands[seat].slice().sort((a,b)=>suits.indexOf(a[1])-suits.indexOf(b[1]) || rank(b)-rank(a));
        return '<h3>'+seat+(seat===dummy?' · Dummy':'')+'</h3><div class="cards">'+cards.map(c=>active?
          '<button type="button" class="card '+('♥♦'.includes(c[1])?'red':'')+'" data-board-card="'+c+'" aria-describedby="'+(lesson8?'nt-turn ':'')+'bridge-board-instruction" aria-label="'+CardNotes.name(c)+'">'+(c[0]==='T'?'10':c[0])+'<span>'+c[1]+'</span></button>':CardNotes.card(c)).join(' ')+'</div>';
      }
      const earlier=s.previousBoard?'<details><summary>Earlier auction and result</summary><p>'+s.previousBoard.auction.map(a=>a.seat+' '+a.bid).join(' · ')+'</p><p>North–South scored '+s.previousBoard.southScore+' on that board.</p></details>':'';
      function tricks(t){return t.map(p=>p.seat+' '+CardNotes.card(p.card)).join(' · ');}
      const auction=s.auction.length?'<details open><summary>Auction</summary><ol>'+s.auction.map(a=>'<li>'+a.seat+' · '+a.bid+'</li>').join('')+'</ol></details>':'';
      const history=s.tricks.length?'<details><summary>Trick history</summary><ol>'+s.tricks.map(t=>'<li>'+tricks(t.plays)+' · '+t.winner+' won</li>').join('')+'</ol></details>':'';
      const header=lesson8?(s.v?'Board 2 of 2 · On your own':'Board 1 of 2 · Guided play'):title[id]+' · '+(s.v?'Both vulnerable':'Neither vulnerable');
      const hint=task.hint?(s.hinted?'<p class="note">'+prose(task.hint)+'</p>':'<button type="button" class="plain" data-board-hint>Hint</button>'):'';
      root.innerHTML='<div class="grid"><section class="felt"><span class="over">'+header+'</span><h2>'+
        (s.contract?(s.recovery?'Assigned contract · ':'')+s.contract+' · '+s.declarer+' declares':s.phase==='auction'?'Dealer · South':'Passed out')+'</h2>'+
        (lesson8?tableStatus(s,task):'<p>Tricks won · North–South '+s.nsTricks+' · East–West '+(s.tricks.length-s.nsTricks)+'</p>')+
        (showDummy && dummy!=='South'?hand(dummy):'')+hand('South')+(s.trick.length?'<p>Suit led · '+names[s.trick[0].card[1]]+'</p><p>'+tricks(s.trick)+'</p>':'')+
        '</section><section class="panel"><h2 tabindex="-1" data-board-focus>'+task.title+'</h2><p id="bridge-board-instruction">'+task.text+'</p>'+
        (task.help?'<details><summary>'+(s.phase==='score'?'Score card':'Partnership card')+'</summary><p>'+task.help+'</p></details>':'')+
        '<div class="actions">'+task.options.map((value,i)=>'<button type="button" class="btn" data-board-choice="'+i+'">'+(value==='collect'?'Collect the trick':value==='assigned'?'Play the assigned board':prose(value))+'</button>').join('')+'</div>'+hint+
        '<div class="feedback" role="status">'+(lesson8 && s.feedback?.skill==='plan'?(s.feedback.correct?'Correct. ':'Recheck your plan. '):'')+prose(s.feedback?.explanation || '')+'</div>'+
        (s.phase==='done'?(lesson8?'<h3>Getting to dummy</h3><p>'+prose(entryReview(s))+'</p>':'')+'<details><summary>Review your decisions</summary><ol>'+s.decisions.map(d=>'<li>'+prose(d.choice)+(d.hint?' · Hint used':'')+' · '+prose(d.explanation)+'</li>').join('')+'</ol></details><button type="button" class="btn main" data-board-finish>Finish board</button>':'')+
        '</section></div>'+auction+earlier+history;
      for(const b of root.querySelectorAll('[data-board-choice]'))b.onclick=()=>choose(task.options[Number(b.dataset.boardChoice)]);
      if(task.hint && !s.hinted)root.querySelector('[data-board-hint]').onclick=()=>choose('hint');
      for(const b of root.querySelectorAll('[data-board-card]'))b.onclick=()=>choose(b.dataset.boardCard);
      if(s.phase==='done')root.querySelector('[data-board-finish]').onclick=()=>onFinish?.(result(s));
      if(focus){
        const target=s.phase==='play'?root.querySelector('[data-board-card]'):root.querySelector('[data-board-focus]');
        target?.focus();
      }
    }
    render(true);
  }
  return {mount,resume,result,panel,legal,winner,points,reviewBoard};
})();
if(typeof module!=='undefined' && module.exports)module.exports=BridgeBoard;
