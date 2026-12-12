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
      {S:'AQ3 K84 KQ4 K752', N:'J82 Q52 A63 Q964', strain:'NT',level:3,source:'♣',plan:'establish'},
      {S:'K73 AQJ86 Q54 J8', N:'A65 T94 K863 Q53', strain:'♥',level:2,plan:'draw'},
      {S:'K73 AQ5 K75 K862', N:'Q65 J84 A62 Q743', strain:'NT',level:2,source:'♣',plan:'establish'}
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
    const extra=capstone(id) && Number.isSafeInteger(variant) && variant>=2;
    const v=extra?variant%2:variant===1 || variant==='fresh' ? 1 : 0;
    const index=extra && id==='declare-board' && !recovery?variant%4:v;
    let b=(recovery?recoveryBoards:boards)[id]?.[index];
    if (!b) throw new RangeError('Unknown Bridge board');
    // Further practice assigns the contract. Keep declarer and the opening
    // leader's teaching hands, then deal the other two hands from a new seed.
    if(extra && id==='defend-board'){
      b={...b};
      const fixed=[b.declarer,next(b.declarer)];
      for(const seat of seats)if(!fixed.includes(seat))delete b[seat[0]];
    }
    const hands={};
    for (const seat of seats) if (b[seat[0]]) {
      hands[seat]=b[seat[0]].split(' ').flatMap((group,i)=>Array.from(group,r=>r+suits[i]));
    }
    let seed=981+Object.keys(boards).indexOf(id)*271+(extra?variant:v)*47+(recovery?61:0);
    function shuffle(cards){
      for(let i=cards.length-1;i>0;i--){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const j=Math.floor(seed/4294967296*(i+1));
        [cards[j],cards[i]]=[cards[i],cards[j]];
      }
      return cards;
    }
    // Preserve strength, support and shape while varying low cards and splits.
    if(extra && id==='declare-board'){
      for(const suit of suits){
        const spots=shuffle(deck.filter(c=>c[1]===suit && rank(c)<8));
        for(const cards of Object.values(hands)){
          cards.forEach((c,i)=>{if(c[1]===suit && rank(c)<8)cards[i]=spots.pop();});
        }
      }
    }
    const known=new Set(Object.values(hands).flat());
    const remaining=shuffle(deck.filter(c=>!known.has(c)));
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
  // Undoubled duplicate scoring, shared by the score slips and full deals.
  function scoreSheet(contract,tricks,vul) {
    if(!contract)return {total:0};
    const level=Number(contract[0]), strain=contract.slice(1), target=6+level;
    const difference=tricks-target, rate=['♣','♦'].includes(strain)?20:30;
    const value=level*rate+(strain==='NT'?10:0);
    const made=difference>=0, game=value>=100;
    const contracted=made?value:0, over=made?difference*rate:0;
    const bonus=made?(game?(vul?500:300):50):0;
    const slam=made && level===6?(vul?750:500):made && level===7?(vul?1500:1000):0;
    const penalty=made?0:difference*(vul?100:50);
    return {contract,tricks,vul,level,strain,target,difference,rate,value,made,game,
      contracted,over,bonus,slam,penalty,total:contracted+over+bonus+slam+penalty};
  }
  function points(contract,tricks,vul) {
    return scoreSheet(contract,tricks,vul).total;
  }
  function firstBid(s) { return s.id==='defend-board'?'1♦':'1'+s.b.strain; }
  function auctionChoices(s) {
    if(!s.auction.length) return ['Pass',firstBid(s)];
    if(s.id==='declare-board' && s.auction.some(a=>a.seat==='North' && a.bid!=='Pass')){
      return ['Pass',s.v?'3NT':'4'+s.b.strain];
    }
    return ['Pass'];
  }
  function computerBid(s) {
    const bids=s.auction.filter(a=>a.bid!=='Pass');
    if(s.id==='declare-board'){
      if(s.turn==='North' && bids.length===1 && bids[0].seat==='South')return '2'+s.b.strain;
    }else{
      if(!bids.length && s.turn===s.b.declarer)return '1NT';
      if(bids.length===1 && bids[0].seat===s.b.declarer && s.turn===partner(s.b.declarer))return '3NT';
    }
    return 'Pass';
  }
  // Read an undoubled auction from the dealer. A bid resets the pass count.
  function readAuction(dealer,calls){
    const order=['♣','♦','♥','♠','NT'];
    if(!seats.includes(dealer))return null;
    let turn=dealer,highest=-1,last=null,passes=0,ended=false;
    const auction=[];
    for(const call of calls){
      if(ended)return null;
      const entry={seat:turn,bid:call};
      if(call==='Pass')passes++;
      else{
        if(typeof call!=='string' || !/^[1-7](?:NT|[♣♦♥♠])$/.test(call))return null;
        const n=Number(call[0])*5+order.indexOf(call.slice(1));
        if(n<=highest)return null;
        highest=n;
        last=entry;
        passes=0;
      }
      auction.push(entry);
      turn=next(turn);
      ended=passes===(last?3:4);
    }
    const state={auction,passes,ended,turn:ended?null:turn,last};
    if(!ended || !last)return state;
    const strain=last.bid.slice(1);
    const declarer=auction.find(a=>ns(a.seat)===ns(last.seat) && a.bid.slice(1)===strain).seat;
    return {...state,contract:last.bid,declarer,dummy:partner(declarer),leader:next(declarer),target:6+Number(last.bid[0])};
  }
  function bid(s,call) {
    const state=readAuction('South',[...s.auction.map(a=>a.bid),call]);
    s.auction=state.auction;
    s.turn=state.turn;
    if(!state.ended)return;
    if(!state.last){s.phase='score';return;}
    s.contract=state.contract;
    s.declarer=state.declarer;
    s.turn=state.leader;s.phase='roles';
  }
  function roles(s){
    const target=6+Number(s.contract[0]);
    const label=(seat,n)=>seat+' declares · '+partner(seat)+' dummy · '+n+' tricks';
    const options=[s.declarer,partner(s.declarer)].sort().flatMap(seat=>
      [target,target+(target%2?1:-1)].sort((a,b)=>a-b).map(n=>label(seat,n)));
    return {title:'Read the final contract',text:'Who declares, who becomes dummy and how many tricks must declarer win?',
      options,answer:label(s.declarer,target),why:s.declarer+' first named '+names[s.contract.slice(1)]+
        ' for the winning side. '+partner(s.declarer)+' is dummy. The target is 6 + '+s.contract[0]+' = '+target+' tricks.'};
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
  const coached=id=>['full-nt','draw-trumps','defend'].includes(id);
  function suitPlan(s){
    const options=s.v?['Use every heart in dummy to draw trumps','Keep a heart in dummy to ruff a spade','Ruff the first spade in dummy']:
      ['Lose up to four tricks and draw trumps','Lose up to three tricks and draw trumps','Lose up to three tricks and ruff a club in dummy now'];
    return s.v?{title:'Find a use for dummy’s hearts',text:'West leads a spade. South has three low spades. Which plan could turn one of them into a trick?',
      options,answer:options[1],hint:'North must follow this spade. Count how many spades will be left there.',
      why:'North must play 5♠ now. On a later spade, dummy can ruff with a heart. An opponent playing after dummy could still overruff with a higher heart.'}:
      {title:'Plan for ten tricks',text:'How many tricks can you afford to lose in this deal? Which plan protects your high side cards from a ruff?',
        options,answer:options[1],hint:'Subtract ten from thirteen. Compare the length of the clubs in the two hands.',
        why:'13 − 10 = 3 losses available. Count one likely club loser to A♣ above K♣ Q♣ J♣. Both hands have four clubs, so dummy must follow clubs for now. Draw hearts to protect the later club winners.'};
  }
  // Reconstruct the starting count from the two visible hands and play, including ruffs and discards.
  function trumpCount(s){
    const suit=s.b.strain;
    const played=[...s.tricks.flatMap(t=>t.plays),...s.trick].filter(p=>p.card[1]===suit);
    const seen=played.filter(p=>!ns(p.seat));
    const own=[...s.hands.North,...s.hands.South].filter(c=>c[1]===suit).length+
      played.length-seen.length;
    return {initial:13-own,seen,left:13-own-seen.length};
  }
  function recountTrumps(s){
    const {initial,seen,left}=trumpCount(s);
    const options=Array.from({length:initial+1},(_,i)=>String(i));
    const short=s.v && !s.hands.North.some(c=>c[1]==='♠') && s.hands.North.some(c=>c[1]==='♥') && s.hands.South.some(c=>c[1]==='♠');
    const nextPlay=short?'Dummy can still ruff a spade. Consider that use before drawing every heart.':
      left?'A defender might still ruff a side winner. Check whether you can draw the remaining hearts.':'Neither defender can ruff now. Look for side winners.';
    return {title:'Count the opposing trumps',text:'Your side started with eight hearts. Look through the tricks so far. How many hearts do West and East still hold together?',
      options,answer:String(left),hint:'Start with thirteen hearts. Subtract your side’s starting eight, then subtract each heart played by West or East, even on a side suit.',
      why:'13 − 8 = '+initial+' opposing hearts at the start. '+(seen.length?'You saw '+seen.map(p=>p.card).join(' ')+'. ':'Neither defender played a heart. ')+initial+' − '+seen.length+' = '+left+' left. '+nextPlay};
  }
  function trumpReview(s){
    const count=trumpCount(s);
    const ruff=s.tricks.findIndex(t=>t.plays[0].card[1]!=='♥' && t.winner==='North' && t.plays.some(p=>p.seat==='North' && p.card[1]==='♥'));
    const last=count.seen.at(-1);
    const cleared=s.tricks.findIndex(t=>t.plays.includes(last));
    const summary=cleared<0?'':'The last opposing heart, '+last.card+', fell on trick '+(cleared+1)+'. ';
    if(ruff>=0){
      const t=s.tricks[ruff], card=t.plays.find(p=>p.seat==='North').card;
      return summary+'On trick '+(ruff+1)+', dummy ruffed a '+names[t.plays[0].card[1]].slice(0,-1)+' with '+card+' and won the lead.';
    }
    const cut=s.tricks.findIndex(t=>!ns(t.winner) && t.plays[0].card[1]!=='♥' && t.plays.some(p=>p.seat===t.winner && p.card[1]==='♥'));
    if(cut>=0)return summary+'On trick '+(cut+1)+', '+s.tricks[cut].winner+' won by ruffing while an opposing trump was still out.';
    const rounds=s.tricks.filter(t=>t.plays[0].card[1]==='♥' && ns(t.plays[0].seat)).length;
    return summary+'Your side led hearts '+rounds+' '+(rounds===1?'time':'times')+'. '+(s.v?'Dummy never won a trick by ruffing.':'Neither defender won a side suit by ruffing.');
  }
  function defensiveEvidence(s){
    const plays=s.tricks.flatMap(t=>t.plays);
    const lead=plays[0], suit=lead.card[1];
    const label=names[suit];
    const voidPlay=s.tricks.flatMap(t=>t.plays.slice(1).filter(p=>t.plays[0].card[1]===suit && p.card[1]!==suit)).at(-1);
    if(voidPlay){
      const options=['Has no '+label,'Still holds the highest '+label.slice(0,-1),'Must hold another '+names[voidPlay.card[1]].slice(0,-1)];
      return {title:'Read the discard',text:'On a '+label.slice(0,-1)+' lead, '+voidPlay.seat+' played '+voidPlay.card+'. What does the discard alone prove?',
        options,answer:options[0],hint:'Could that seat legally throw another suit while holding the suit led?',
        why:voidPlay.seat+' had to follow suit if possible. The discard proves a void in '+label+'. It does not tell you the length of another suit.'};
    }
    const dummy=partner(s.declarer);
    const visible=new Set([...s.hands.South,...s.hands[dummy],...plays.map(p=>p.card)]);
    const missing=deck.filter(c=>c[1]===suit && !visible.has(c));
    const shown=plays.filter(p=>p.card[1]===suit);

    const ours=s.hands.South.filter(c=>c[1]===suit).length;
    const theirs=s.hands[dummy].filter(c=>c[1]===suit).length;
    // Include common slips such as omitting dummy or the played cards.
    const options=[...new Set([missing.length,missing.length-1,missing.length+1,13-shown.length-ours,13-ours-theirs])]
      .filter(n=>n>=0 && n<=13).sort((a,b)=>a-b).map(String);
    return {title:'Read the opening suit',text:lead.seat+' led '+lead.card+'. How many '+label+' remain in the two hidden hands, North and '+s.declarer+', combined?',
      options,answer:String(missing.length),hint:'Subtract all the '+label+' played so far, then those still in South and dummy, from thirteen.',
      why:'Played '+shown.map(p=>p.card).join(' ')+'. South still has '+ours+' and dummy has '+theirs+'. 13 − '+shown.length+' − '+ours+' − '+theirs+' = '+missing.length+' hidden. '+(missing.length?'The hidden hands share '+missing.join(' ')+'.':'All thirteen are accounted for.')};
  }
  function defenceReview(s){
    const d=s.decisions.find(d=>d.continuation);
    if(!d)return 'No continuation was tested on this line. The contract result alone cannot show which card you would return.';
    const t=s.tricks[d.trick-1];
    const win=t.plays.find(p=>p.seat===t.winner);
    return 'Trick '+d.trick+' · South played '+d.choice+'. '+t.winner+' won with '+win.card+'. '+d.explanation;
  }
  // Explore the same decision only after the last trick. The returned
  // cards are legal alternatives at that moment, played against the same
  // local opponents. No hypothetical action goes into the learner's log.
  function compareReturns(s){
    if(s.phase!=='done' || s.id!=='defend' || s.v)return '';
    const decision=s.decisions.find(d=>d.continuation);
    if(!decision)return '';
    const prefix=s.actions.slice(0,s.actions.indexOf(decision.choice));
    const before=resume(s.id,s.v,prefix);
    const options=defenceChoice(before).good;
    if(options.length<2)return '';
    const lines=options.map(card=>{
      const trial=resume(s.id,s.v,[...prefix,card]);
      const w=winner(trial.trick,'NT');
      const log=trial.trick.map(p=>p.seat+' '+CardNotes.card(p.card)).join(' · ');
      return '<li>'+log+'<br><strong>'+w+' wins'+(card===decision.choice?' · Your play':'')+'</strong></li>';
    });
    return '<details class="bridge-reference"><summary>Compare returns on trick '+decision.trick+'</summary>'+
      '<p>Same deal, same computer players. Each return follows North’s suit. Watch which card West plays next.</p>'+
      '<ul class="bridge-plays">'+lines.join('')+'</ul><p>These replies belong to this deal. You could choose the suit before seeing West’s hand, but you could not know West’s reply.</p></details>';
  }
  function playReview(s){
    if(capstone(s.id)){
      if(!ns(s.declarer))return {title:'Your defensive choice',body:defenceReview(s)};
      const suit=s.contract.slice(1);
      if(suit==='NT'){
        const source=s.b.source;
        const ace=s.tricks.findIndex(t=>t.plays.some(p=>p.card==='A'+source));
        const tricks=s.tricks.slice(ace+1).filter(t=>ns(t.winner) && t.plays.some(p=>p.seat===t.winner && p.card[1]===source));
        return {title:'Developing '+names[source],body:'A'+source+' appeared on trick '+(ace+1)+'. After that you won '+
          tricks.length+' more '+names[source].slice(0,-1)+' trick'+(tricks.length===1?'':'s')+'. Check the history for which hand could reach those winners.'};
      }
      const last=s.tricks.findLastIndex(t=>t.plays.some(p=>!ns(p.seat) && p.card[1]===suit));
      const cut=s.tricks.findIndex(t=>!ns(t.winner) && t.plays[0].card[1]!==suit && t.plays.some(p=>p.seat===t.winner && p.card[1]===suit));
      return {title:'Tracking trumps',body:'The last opposing trump appeared on trick '+(last+1)+'. '+
        (cut<0?'Neither defender won a side suit by ruffing.':s.tricks[cut].winner+' ruffed and won trick '+(cut+1)+'.')};
    }
    if(s.id==='full-nt')return {title:'Getting to dummy',body:entryReview(s)};
    if(s.id==='draw-trumps')return {title:'Where the trumps went',body:trumpReview(s)};
    if(s.id==='defend' && !s.legacyPlan)return {title:'Your continuation',body:defenceReview(s)};
    return null;
  }
  function plan(s) {
    if(s.id==='draw-trumps' && !s.legacyPlan)return suitPlan(s);
    if(s.id==='defend' && !s.legacyPlan){
      const needed=6+Number(s.contract[0]), target=14-needed;
      const options=['4 tricks','5 tricks','6 tricks','7 tricks'];
      return {title:'Set a defensive target',text:'South plays only for South. North is your partner. How many tricks must you win together to defeat '+s.contract+'?',
        options,answer:target+' tricks',hint:'Find declarer’s target first. Leave declarer one trick short out of thirteen.',
        why:'Declarer needs '+needed+'. Leave declarer at most '+(needed-1)+'. That takes 13 − '+(needed-1)+' = '+target+' defensive tricks.'};
    }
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
    if(capstone(s.id) && !s.legacyPlan && s.trick[0].card==='A'+suit){
      return {title:'Read the opening lead',text:'What changes when you see the ace of '+names[suit]+' on the table?',
        options:['Force out that ace later','Keep the king to win a later trick'],answer:'Keep the king to win a later trick',
        why:'The ace is already out. Follow low from each hand to keep your high cards for later.'};
    }
    const owned=[...s.hands.South,...s.hands.North].filter(c=>c[1]===suit);
    const options=['Cash a run of top cards','Establish the suit by forcing out the ace'];
    const hasRun=['A','K','Q'].every(r=>owned.includes(r+suit));
    return {title:'Plan your source of tricks',text:'Examine '+names[suit]+' in the two visible hands. Which plan fits that suit?',options,answer:options[hasRun?0:1],why:hasRun?'Your two hands hold the top honors together. Check which hand will remain on lead as you cash them.':'The defenders hold the ace. Force it out while you have an entry to the remaining high cards.'};
  }
  function boardPause(s){
    if(!ns(s.declarer)){
      const {hint,...task}=defensiveEvidence(s);
      return task;
    }
    if(s.contract.slice(1)!=='NT'){
      const {initial,seen,left}=trumpCount(s);
      const suit=names[s.contract.slice(1)];
      return {title:'How many trumps are out?',text:'Count the '+suit+' that East and West still hold together. Include every trump played so far.',
        options:Array.from({length:initial+1},(_,i)=>i+' left'),answer:left+' left',
        why:'You started with '+(13-initial)+' trumps. The defenders played '+(seen.length?seen.map(p=>p.card).join(' '):'none')+
          '. That leaves 13 − '+(13-initial)+' − '+seen.length+' = '+left+' opposing trumps.'};
    }
    const {South,North}=s.hands;
    const seen=new Set([...South,...North,...s.tricks.flatMap(t=>t.plays.map(p=>p.card))]);
    const high=North.filter(n=>!deck.some(c=>c[1]===n[1] && rank(c)>rank(n) && !seen.has(c)));
    const entry=c=>high.find(n=>n[1]===c[1] && rank(n)>rank(c));
    const leads=South.filter(entry);
    const none='No guaranteed entry';
    return {title:'Check the route to dummy',text:'Suppose South could lead now. Choose any card that lets North win this trick for certain in no-trump.',
      options:[...South,none],answer:leads[0] || none,valid:leads.length?leads:[none],
      why:leads.length?'South to North · '+leads.map(c=>c+' → '+entry(c)).join(', ')+'. North can beat your lead and every missing card in that suit.':
        'No lead from South guarantees the crossing. North needs to beat your card and every outstanding card in that suit.'};
  }
  function midway(s) {
    if(capstone(s.id) && !s.legacyPause && !(s.id==='defend-board' && ns(s.declarer)))return boardPause(s);
    if(!s.legacyPlan && s.id==='draw-trumps')return recountTrumps(s);
    if(!s.legacyPlan && s.id==='defend')return defensiveEvidence(s);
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
    if(s.id==='defend' && !s.legacyPlan && !s.v){
      if(s.trick.length || !s.tricks.length)return null;
      const suit=s.tricks[0].plays[0].card[1];
      const good=s.hands.South.filter(c=>c[1]===suit);
      if(!good.length || good.length===s.hands.South.length)return null;
      return {good,prompt:'You won the lead. Try to develop partner’s opening suit. Which card would you return?',
        hint:'Look at North’s first lead in the history. Lead that suit back if you still have it.',
        why:'North led '+s.tricks[0].plays[0].card+'. '+good.join(' or ')+' returns that suit. Even if declarer wins now, the return can help establish partner’s cards.'};
    }
    const cash=returnWinners(s);
    if(s.id==='defend' && !s.legacyPlan){
      if(!cash.length || cash.length===s.hands.South.length)return null;
      return {good:cash,prompt:'You are back on lead. Take a sure trick in the opening suit.',
        hint:'Start with the ace in that suit. Cross out ranks already played. Which top ranks do you still hold?',
        why:'The cards already played leave '+cash.join(' or ')+' high in the opening suit. Each wins immediately in no-trump.'};
    }
    if(cash.length && cash.length<s.hands.South.length)return {good:cash,prompt:'You are back on lead. Which card in the opening suit is certain to win now?',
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
    return {good,prompt:'South plays last. Win this trick for your side while keeping North on lead if possible.',
      why:partnerAhead?'North already has the winning card. Playing '+good.join(' or ')+' lets North keep the lead.':
      'The three cards already played show the card to beat. '+good.join(' or ')+' takes the trick.'};
  }
  // The first plan in older saves used different option labels. Keep their
  // original questions and continuation rules for the whole replay.
  function oldOpening(s,choice){
    return s.phase==='plan' && !s.hinted && coached(s.id) && choice!=='hint' &&
      !plan(s).options.includes(choice) && plan({...s,legacyPlan:true}).options.includes(choice);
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
    if(coached(s.id) && choice==='hint'){
      if(s.hinted || !panel(s).hint)return false;
      s.hinted=true;
      s.actions.push(choice);
      return true;
    }
    if(s.phase==='auction'){
      if(!auctionChoices(s).includes(choice))return false;
      if(!s.auction.length){
        const expected=s.id==='declare-board'?firstBid(s):'Pass';
        const hcp=s.hands.South.reduce((n,c)=>n+({A:4,K:3,Q:2,J:1}[c[0]]||0),0);
        record(s,'bid',choice,choice===expected,s.id==='declare-board'?
          (s.v?'South has '+hcp+' high-card points and a balanced hand. Open 1NT under this agreement.':
            'South has five '+names[s.b.strain]+' and '+hcp+' points. Open '+expected+'.'):
          'This course uses natural openings. South has fewer than 12 high-card points. Pass and listen.');
      }else if(auctionChoices(s).length>1){
        const stop=s.b.level===2;
        const expected=stop?'Pass':s.b.level+s.b.strain;
        record(s,'bid',choice,choice===expected,s.v?
          (stop?'With 15 opposite 8–9, you have 23–24 together. Pass 2NT.':'With 17 opposite 8–9, you have 25–26 together. Accept the invitation with 3NT.'):
          (stop?'With 13 opposite 6–9, you have 19–22 together. Pass the simple raise.':
            'Partner showed support. Your 19 plus at least six give 25 or more. Bid game in the agreed fit.'));
      }
      bid(s,choice);
    }else if(s.phase==='roles' && !seats.includes(choice)){
      const task=roles(s);
      if(!task.options.includes(choice))return false;
      record(s,'turn',choice,choice===task.answer,task.why);
      s.phase='leader';
    }else if(s.phase==='leader' || s.phase==='roles'){
      if(!seats.includes(choice))return false;
      // Earlier releases went straight from a live auction to a seat name.
      if(s.phase==='roles'){s.legacyPause=true;s.legacyPlan=true;}
      record(s,'turn',choice,choice===s.turn,'The opening lead comes from '+s.turn+', one seat clockwise from declarer '+s.declarer+'.');
      s.phase='play';
    }else if(s.phase==='plan' || s.phase==='midway'){
      if(oldOpening(s,choice))s.legacyPlan=true;
      let task=s.phase==='plan'?plan(s):midway(s);
      if(capstone(s.id) && !task.options.includes(choice)){
        // Assigned boards had no auction. Recognize their older saved answers
        // by the wording used before the public-card questions were introduced.
        if(s.phase==='midway')s.legacyPause=true;
        else s.legacyPlan=true;
        task=s.phase==='plan'?plan(s):midway(s);
      }
      if(!task.options.includes(choice))return false;
      const correct=task.valid?task.valid.includes(choice):choice===task.answer;
      record(s,ns(s.declarer)?'plan':'defence',choice,correct,task.why);
      if(s.hinted){s.decisions.at(-1).hint=true;s.hinted=false;}
      s.phase='play';
    }else if(s.phase==='play'){
      if(!human(s) || !legal(s.hands[s.turn],s.trick).includes(choice))return false;
      if(!s.trick.length && !s.tricks.length && s.b.lead && !ns(s.declarer)){
        record(s,'defence',choice,choice===s.b.lead,s.id==='defend'?
          'Our agreement here uses J♥, the top of J♥ 10♥ 9♥ below the ace. Keep A♥ as a later winner.':
          'The agreed opening lead on this board is '+s.b.lead+', the top of the touching sequence.');
      }
      const task=defenceChoice(s);
      if(task){
        record(s,'defence',choice,task.good.includes(choice),task.why);
        if(capstone(s.id) || s.id==='defend' && !s.legacyPlan){
          Object.assign(s.decisions.at(-1),{continuation:true,trick:s.tricks.length+1});
          if(s.hinted){s.decisions.at(-1).hint=true;s.hinted=false;}
        }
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
      const counted=s.id==='draw-trumps' && !s.legacyPlan &&
        s.tricks.filter(t=>t.plays[0].card[1]===s.b.strain).length>=2;
      if(s.tricks.length===13)s.phase='score';
      else if(!s.reviewed && (s.tricks.length===6 || defenceWon || counted)){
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
      const {b,hands}=deal(s.id,s.variant,true);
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
    const s={id,b,hands,v,variant,auction:[],declarer,contract:bidding?null:String(b.level)+b.strain,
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
      ...(s.id==='draw-trumps' && !s.legacyPlan?{countedTrumps:s.reviewed}:{}),
      previousBoard:s.previousBoard,continuationCorrect:s.continuationCorrect,skills,decisions:s.decisions.map(d=>({...d})),actions:[...s.actions]};
  }
  const title={
    'full-nt':'Play a full no-trump deal','draw-trumps':'Choose a trump plan','defend':'Defend a full deal',
    'declare-board':'Declarer capstone','defend-board':'Defender capstone'
  };
  function panel(s) {
    if(s.phase==='auction'){
      const options=auctionChoices(s);
      return {title:'Your call as South',text:'South deals. Choose from the calls taught for this board. Your bids stand. Review your decisions after scoring.',
        help:'Use 1NT with a balanced 15–17. A one-major opening shows at least five cards and opening strength. A simple raise shows support and about 6–9. An invitation over 1NT asks a maximum to bid game.',
        options};
    }
    if(s.phase==='roles')return roles(s);
    if(s.phase==='leader')return {title:'Who makes the opening lead?',text:(s.recovery?'This new board has a preassigned contract. Your earlier auction is included in the board review. ':'')+'The contract is '+s.contract+' by '+s.declarer+'. Identify who plays before dummy comes down.',options:seats};
    if(s.phase==='plan')return plan(s);
    if(s.phase==='midway')return midway(s);
    if(s.phase==='play'){
      const first=!s.trick.length && !s.tricks.length;
      const task=defenceChoice(s);
      const text=first && s.id==='defend'?'Lead from your longest suit. Under this agreement, lead the top of a three-card sequence below the ace. West becomes dummy after your lead.':
        first && !ns(s.declarer)?'Lead the top of a touching honor sequence under this board’s agreement. Dummy appears after the lead.':
        task?task.prompt:
        s.trick.length && s.id==='draw-trumps' && !s.hands[s.turn].some(c=>c[1]===s.trick[0].card[1])?
          'You have no '+names[s.trick[0].card[1]]+'. '+(s.hands[s.turn].some(c=>c[1]==='♥')?'You may play a heart or discard if you hold another suit.':'Choose a discard.'):
        s.trick.length?'Follow '+names[s.trick[0].card[1]]+' if you can.':'Choose a suit to lead.';
      return {title:(s.turn==='South'?'Play from South':'Play from dummy')+' · Trick '+(s.tricks.length+1),text,options:[],hint:task?.hint};
    }
    if(s.phase==='collect'){
      const w=winner(s.trick,s.contract.slice(1));
      const win=s.trick.find(p=>p.seat===w).card;
      const ruff=s.id==='draw-trumps' && win[1]==='♥' && s.trick[0].card[1]!=='♥';
      const trumpNote=ruff?w+' was out of '+names[s.trick[0].card[1]]+' and ruffed with '+win+'. ':'';
      return {title:w+' wins trick '+(s.tricks.length+1),text:trumpNote+(s.tricks.length===12?'The play is complete. Add this last trick before scoring.':w+' leads the next trick.'),options:['collect']};
    }
    if(s.phase==='reassign')return {title:'Take the assigned seat on a new board',text:'Your calls produced '+(s.contract?s.contract+' by '+s.declarer:'a passed-out board')+'. The score for that board stands. Play a different, preassigned deal as '+(s.id==='declare-board'?'declarer':'a defender')+' to complete the play portion of this capstone.',options:['assigned']};
    if(s.phase==='score'){
      if(!capstone(s.id))return {title:'Did the contract make?',text:s.declarer+' played '+s.contract+' and took '+totals(s).declarerTricks+' tricks. Compare this with '+(ns(s.declarer)?'the contract target.':'declarer’s target of '+(6+Number(s.contract[0]))+'.'),options:scoreOptions(s)};
      return {title:'Score the board from South’s side',text:s.contract?
        'Declarer took '+totals(s).declarerTricks+' tricks in '+s.contract+'. '+(s.v?'Both sides are vulnerable.':'Neither side is vulnerable.')+' Which undoubled duplicate score goes to North–South?':
        'The board was passed out. What does North–South score?',options:scoreOptions(s),
        help:'For a made contract, count 20 per minor trick bid or 30 per major trick bid above six. No-trump adds 10 to the first trick. Add 50 for partscore, or the game bonus of 300 non-vulnerable or 500 vulnerable when the bid is worth at least 100. Overtricks earn the suit rate. Each undoubled undertrick costs 50 non-vulnerable or 100 vulnerable. Reverse the sign when South defends.'};
    }
    if(capstone(s.id)){
      const d=s.decisions.at(-1);
      return {title:'Board review',text:'Your score entry · '+signed(Number(d.choice))+' for North–South. '+
        (d.correct?'Correct.':ns(s.declarer)?'Check the level and vulnerability on the score slip.':'Reverse declarer’s score to get your side’s result.'),options:[]};
    }
    return {title:'Board review',text:s.contract+' by '+s.declarer+' · '+totals(s).declarerTricks+' tricks · '+contractOutcome(s)+'.',options:[]};
  }

  const signed=n=>(n>0?'+':n<0?'−':'')+Math.abs(n);
  function finishSlip(s){
    if(!capstone(s.id) || s.phase!=='done')return '';
    const q=scoreSheet(s.contract,totals(s).declarerTricks,s.v===1);
    const slip=BridgeWorkshop.slip(q,ns(s.declarer)?1:-1);
    if(!ns(s.declarer) || s.recovery)return slip;
    const strain=s.contract.slice(1);
    const levels=[2,strain==='NT'?3:4];
    const comparison=levels.map(level=>{
      const contract=level+strain;
      return '<span>'+contract+(contract===s.contract?' · Played':'')+' <b>'+signed(points(contract,q.tricks,q.vul))+'</b></span>';
    });
    return slip+'<details class="bridge-reference"><summary>What if you chose the other level?</summary>'+
      '<p>Keep your '+q.tricks+' tricks and the same vulnerability. Compare the two scores for North–South.</p>'+
      '<div class="score-pair">'+comparison.join('')+'</div><p>Only the bid changes in this calculation. At the table a different auction can change the lead and play.</p></details>';
  }
  function compareDefence(s){
    if(!capstone(s.id) || s.phase!=='done')return '';
    const d=s.decisions.find(d=>d.continuation);
    if(!d)return '';
    // A reassigned deal can contain the same card as the earlier deal.
    const prefix=s.actions.slice(0,s.actions.lastIndexOf(d.choice));
    const before=resume(s.id,s.variant,prefix);
    const good=defenceChoice(before).good;
    const other=legal(before.hands.South,before.trick).find(c=>!good.includes(c));
    const cards=[...new Set([d.choice,good[0],other].filter(Boolean))];
    const lines=cards.map(card=>{
      const trial=resume(s.id,s.variant,[...prefix,card]);
      const trick=trial.trick.map(p=>p.seat+' '+CardNotes.card(p.card)).join(' · ');
      return '<li>'+trick+'<br><strong>'+winner(trial.trick,'NT')+' wins'+(card===d.choice?' · Your play':'')+'</strong></li>';
    });
    return '<details class="bridge-reference"><summary>Compare plays on trick '+d.trick+'</summary>'+
      '<p>Same position and same computer players. These replies show what happens on this deal. You could only rely on cards visible when you chose.</p>'+
      '<ul class="bridge-plays">'+lines.join('')+'</ul></details>';
  }
  function reviewBoard(id,variant,actions) {
    const s=resume(id,variant);
    const reviews=[];
    const prose=value=>CardNotes.text(value);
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
      const legacy=oldOpening(s,action);
      let prompt=legacy?plan({...s,legacyPlan:true}).text:panel(s).text;
      if(stage==='roles' && seats.includes(action))prompt='Who makes the opening lead?';
      if(stage==='midway' && capstone(id) && !midway(s).options.includes(action))prompt=midway({...s,legacyPause:true}).text;
      if(!apply(s,action))return '';
      if(s.decisions.length>n){
        const d=s.decisions.at(-1);
        const label=stage==='auction'?'Auction':stage==='score'?'Score':stage==='leader'?'Opening leader':stage==='roles'?'Contract':'Trick '+number;
        const mark=d.correct?(d.hint?'With help':'Correct'):'Revisit';
        reviews.push('<details><summary>'+label+' · '+d.choice+' · '+mark+'</summary><p>'+prompt+'</p>'+
          (auction?'<p>Auction · '+auction+'</p>':'')+(contract?'<p>Contract · '+contract+'</p>':'')+snapshot+
          (trick?'<p>Current trick · '+trick+'</p>':'')+(played.length?'<details><summary>Tricks already played</summary><ol>'+played.map(t=>'<li>'+t+'</li>').join('')+'</ol></details>':'')+
          '<p><strong>Your choice · '+(stage==='auction'?d.choice:prose(d.choice))+(d.hint?' · Hint used':'')+'</strong></p><p>'+
          (['bid','score'].includes(d.skill)?d.explanation:prose(d.explanation))+'</p></details>');
      }
    }
    if(s.phase!=='done')return '';
    const original=deal(id,variant,s.recovery).hands;
    const summary=playReview(s);
    return (summary?'<p>'+CardNotes.text(summary.body)+'</p>':'')+finishSlip(s)+compareReturns(s)+compareDefence(s)+reviews.join('')+'<details><summary>Reveal the four starting hands'+(s.recovery?' on the assigned board':'')+'</summary>'+
      seats.map(seat=>'<p>'+seat+' · '+original[seat].map(c=>CardNotes.card(c)).join(' ')+'</p>').join('')+'</details>';
  }
  function tableStatus(s,task){
    const defending=!ns(s.declarer);
    if(defending && (s.phase==='plan' || !s.trick.length && !s.tricks.length)){
      return '<p class="nt-turn" id="nt-turn">North–South defend · '+(s.phase==='leader'?'South is your seat.':s.trick.length?s.trick[0].seat+' led '+CardNotes.card(s.trick[0].card)+'.':'South leads.')+'</p>';
    }
    const declarerTarget=6+Number(s.contract[0]);
    const target=defending?14-declarerTarget:declarerTarget;
    const left=13-s.tricks.length, need=target-s.nsTricks;
    const count=(defending?'Defence · ':'')+s.nsTricks+' won · Target '+target+' · '+left+(left===1?' trick left':' tricks left');
    let status=need<=0?'Contract secured':need>left?'Contract down':need+' more needed';
    if(defending)status=need<=0?'Contract defeated':need>left?'Declarer has made the contract':need+' more to defeat '+s.contract;
    if(s.phase==='midway' && !task.hint && !defending && (!capstone(s.id) || s.legacyPause || s.id==='defend-board'))status='Count the shortfall';
    if(s.phase==='score')return '<p class="nt-count">'+count+'</p>';
    if(s.phase==='done' && capstone(s.id))return '<p class="nt-count">Declarer won '+totals(s).declarerTricks+
      ' · Target '+declarerTarget+' · '+contractOutcome(s)+'</p>';
    const previous=s.tricks.at(-1);
    let turn=previous?previous.winner+' won trick '+s.tricks.length+'. ':'';
    if(s.phase==='midway')turn+=s.turn+' leads next.';
    if(s.phase==='play' || s.phase==='plan'){
      const lead=s.trick[0];
      turn+=lead?lead.seat+' led '+lead.card+' · '+(s.turn==='North'?'North (dummy)':s.turn)+' to play.':s.turn+' leads.';
    }
    if(s.phase==='collect')turn='Collect trick '+(s.tricks.length+1)+' to update the count.';
    let tally='';
    if(s.id==='draw-trumps' && !s.legacyPlan && s.reviewed && s.phase!=='midway'){
      const {initial,seen,left}=trumpCount(s);
      tally='<div class="trump-tally"><span>Opposing hearts · '+initial+' − '+seen.length+' = <strong>'+left+' left</strong></span>'+
        '<span>'+seen.map(p=>CardNotes.card(p.card)).join(' ')+'</span></div>';
    }
    return '<p class="nt-count">'+count+' · '+status+'</p>'+tally+(turn?'<p class="nt-turn" id="nt-turn">'+CardNotes.text(turn)+'</p>':'');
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
      const teaching=coached(id);
      const finalBoard=capstone(id);
      const prose=value=>teaching || s.phase==='midway' || s.phase==='collect'?CardNotes.text(value):text(value);
      const dummy=s.contract?partner(s.declarer):null;
      const showDummy=dummy && (s.trick.length || s.tricks.length || s.phase==='done');
      function hand(seat){
        const active=s.phase==='play' && s.turn===seat && human(s);
        const cards=s.hands[seat].slice().sort((a,b)=>suits.indexOf(a[1])-suits.indexOf(b[1]) || rank(b)-rank(a));
        return '<h3>'+seat+(seat===dummy?' · Dummy':'')+'</h3><div class="cards">'+cards.map(c=>active?
          '<button type="button" class="card '+('♥♦'.includes(c[1])?'red':'')+'" data-board-card="'+c+'" aria-describedby="nt-turn bridge-board-instruction" aria-label="'+CardNotes.name(c)+'">'+(c[0]==='T'?'10':c[0])+'<span>'+c[1]+'</span></button>':CardNotes.card(c)).join(' ')+'</div>';
      }
      const earlier=s.previousBoard?'<details><summary>Earlier auction and result</summary><p>'+s.previousBoard.auction.map(a=>a.seat+' '+a.bid).join(' · ')+'</p><p>North–South scored '+s.previousBoard.southScore+' on that board.</p></details>':'';
      function tricks(t){return t.map(p=>p.seat+' '+CardNotes.card(p.card)).join(' · ');}
      const bidding=['auction','roles'].includes(s.phase);
      const auction=s.auction.length?BridgeWorkshop.auctionGrid(readAuction('South',s.auction.map(a=>a.bid))):'';
      const history=s.tricks.length?'<details><summary>Trick history</summary><ol>'+s.tricks.map(t=>'<li>'+tricks(t.plays)+' · '+t.winner+' won</li>').join('')+'</ol></details>':'';
      const pause=!s.legacyPlan && id!=='full-nt' && s.phase==='midway';
      const evidence=pause?'<ol class="bridge-plays" aria-label="Collected tricks">'+s.tricks.map(t=>'<li>'+tricks(t.plays)+'</li>').join('')+'</ol>':'';
      const header=id==='full-nt'?(s.v?'Board 2 of 2 · On your own':'Board 1 of 2 · Guided play'):
        teaching?title[id]+(s.v?' · Another deal':' · Guided play'):title[id]+' · '+(s.v?'Both vulnerable':'Neither vulnerable');
      const summary=s.phase==='done'?playReview(s):null;
      const complete=finalBoard && s.phase==='done';
      const feedback=finalBoard && s.phase!=='reassign' && !s.illegalThisTurn?null:s.feedback;
      const review=complete?s.decisions.slice(0,-1).find(d=>!d.correct):null;
      const status=bidding?auction:s.contract && s.phase!=='reassign'?tableStatus(s,task):'';
      const hint=task.hint?(s.hinted?'<p class="note">'+prose(task.hint)+'</p>':'<button type="button" class="plain" data-board-hint>Hint</button>'):'';
      root.innerHTML='<div class="grid"><section class="felt"><span class="over">'+header+'</span><h2>'+
        (s.phase==='roles'?'Auction closed':s.contract?(s.recovery?'Assigned contract · ':'')+s.contract+' · '+s.declarer+' declares':s.phase==='auction'?'Dealer · South':'Passed out')+'</h2>'+status+
        (complete?finishSlip(s):(showDummy && dummy!=='South'?hand(dummy):'')+hand('South'))+(s.trick.length?'<p>Suit led · '+names[s.trick[0].card[1]]+'</p><p>'+tricks(s.trick)+'</p>':'')+
        (auction && !bidding?'<details><summary>Auction</summary>'+auction+'</details>':'')+
        '</section><section class="panel"><h2 tabindex="-1" data-board-focus>'+task.title+'</h2><p id="bridge-board-instruction">'+(s.phase==='collect' || pause?prose(task.text):task.text)+'</p>'+evidence+
        (task.help?'<details><summary>'+(s.phase==='score'?'Score card':'Partnership card')+'</summary><p>'+task.help+'</p></details>':'')+
        '<div class="actions">'+task.options.map((value,i)=>'<button type="button" class="btn" data-board-choice="'+i+'">'+(value==='collect'?'Collect the trick':value==='assigned'?'Play the assigned board':prose(value))+'</button>').join('')+'</div>'+hint+
        '<div class="feedback" role="status">'+(teaching && ['plan','defence'].includes(feedback?.skill)?(feedback.correct?'Correct. ':'Recheck your choice. '):'')+prose(feedback?.explanation || '')+'</div>'+
        (s.phase==='done'?(review?'<h3>One decision to revisit</h3><p>You chose '+text(review.choice)+'. '+text(review.explanation)+'</p>':'')+
          (summary?'<h3>'+summary.title+'</h3><p>'+CardNotes.text(summary.body)+'</p>':'')+compareReturns(s)+compareDefence(s)+
          '<details><summary>Review your decisions</summary><ol>'+s.decisions.map(d=>'<li>'+(d.correct?'Correct':'Revisit')+' · '+prose(d.choice)+(d.hint?' · Hint used':'')+' · '+prose(d.explanation)+'</li>').join('')+'</ol></details><button type="button" class="btn main" data-board-finish>Finish board</button>':'')+
        '</section></div>'+earlier+history;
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
  return {mount,resume,result,panel,legal,winner,points,scoreSheet,readAuction,reviewBoard};
})();
if(typeof module!=='undefined' && module.exports)module.exports=BridgeBoard;
