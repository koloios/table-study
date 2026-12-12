'use strict';

// A small set of uncontested auctions. Each deal lists ranks in spade,
// heart, diamond and club order. North's hand is used only to make calls
// and for the optional review after all the checks.
const BridgeBidding=(()=>{
  const titles={open:'Count a hand and open',respond:'Practise no-trump invitations',fit:'Bid with North'};
  const suits=['♠','♥','♦','♣'], names=['Spades','Hearts','Diamonds','Clubs'];
  const points=c=>({A:4,K:3,Q:2,J:1}[c[0]] || 0);
  function hand(ranks){
    const groups=ranks.split(' ').map((group,i)=>[...group].map(rank=>rank+suits[i]));
    const cards=groups.flat();
    const shape=groups.map(g=>g.length).sort((a,b)=>b-a).join('–');
    return {groups,cards,shape,total:cards.reduce((n,c)=>n+points(c),0)};
  }
  const support='A72 983 K75 J862', invite='Q84 K53 J762 K95';
  const deals={
    open:[
      {south:'K84 76 A2 KQJ853',opening:'1♣',why:'You have opening strength and six clubs. Name your long minor. The two doubletons rule out a balanced hand.'},
      {south:'AJ4 K72 KQJ96 Q4',opening:'1NT',why:'A five-card minor can fit a balanced 5–3–3–2 shape. With 16 points, 1NT tells North both the shape and the 15–17 range.'},
      {south:'97432 865 Q3 J95',opening:'Pass',why:'Five spades meet the length requirement, but three points are far short of opening strength. Pass.'}
    ],
    respond:[
      {south:'Q84 K53 J762 K85',north:'AJ3 Q86 AQ4 Q763',dealer:'North',start:['1NT','Pass']},
      {south:'Q84 K53 K762 K85',north:'AJ3 Q86 AQ4 Q763',dealer:'North',start:['1NT','Pass']},
      {south:'AJ3 Q74 AQ3 Q862',north:invite,dealer:'South',start:['1NT','Pass','2NT','Pass']},
      {south:'AJ3 Q74 AQ3 A862',north:invite,dealer:'South',start:['1NT','Pass','2NT','Pass']}
    ],
    fit:[
      {south:'K84 AQJ65 J32 Q4',north:support,dealer:'South',start:[]},
      {south:'K84 AKQJ65 A2 Q4',north:support,dealer:'South',start:[]},
      {south:'832 K76 A92 J864',north:'AK965 83 KJ4 Q73',dealer:'North',start:['1♠','Pass']},
      {south:'K73 Q975 62 Q843',north:'AQ2 K842 AJ83 76',dealer:'North',start:['1♦','Pass']},
      {south:'AQ2 K84 J83 K765',north:'K73 Q975 62 Q843',dealer:'South',start:[]}
    ]
  };
  function partner(north,calls){
    const bids=calls.filter(c=>c!=='Pass');
    const h=hand(north);
    // Only the agreements needed by these teaching hands are modelled.
    if(bids.length===1){
      if(bids[0]==='1♥' && h.groups[1].length>=3 && h.total>=6 && h.total<=9)return '2♥';
      if(bids[0]==='1♣' && h.groups[1].length>=4 && h.total>=6)return '1♥';
      if(bids[0]==='1NT' && h.total>=8 && h.total<=9)return '2NT';
    }
    if(bids.join(' ')==='1NT 2NT' && h.total===17)return '3NT';
    if(bids.join(' ')==='1♦ 1♥' && h.groups[1].length>=4)return '2♥';
    return 'Pass';
  }
  function afterCall(deal,calls,choice){
    const log=[...calls,choice];
    let a=BridgeBoard.readAuction(deal.dealer,log);
    while(a && !a.ended && a.turn!=='South'){
      log.push(a.turn==='North'?partner(deal.north,log):'Pass');
      a=BridgeBoard.readAuction(deal.dealer,log);
    }
    return a?log:null;
  }
  function openTask(s,deal){
    if(s.step===0 && s.round===0)return {
      title:'Which cards earn points?',kind:'count',
      text:'Select every card worth high-card points. Check your count when you’re ready.',
      hint:'Look for aces, kings, queens and jacks in each suit. Tens score zero.',
      why:'Spades contribute 3, diamonds 4 and clubs 3 + 2 + 1. That gives you 13 high-card points (HCP).'
    };
    if(s.round===0 && s.step===2)return {
      title:'What would 1♣ tell North?',options:['Exactly six clubs','At least three clubs','At least five clubs'],answer:'At least three clubs',last:true,
      hint:'Distinguish your actual cards from the shortest holding allowed by the agreement.',
      why:'Your hand has six clubs. A natural one-minor opening here promises at least three. North needs another clue to know the exact length.'
    };
    if(s.round===1 && s.step===0)return {
      title:'How is this hand divided?',text:'Count each suit and list the lengths from longest to shortest.',
      options:['4–4–3–2','5–3–3–2','5–4–2–2'],answer:hand(deal.south).shape,
      hint:'Start with diamonds. Then find the two suits of equal length.',
      why:'Five diamonds, three spades, three hearts and two clubs make a balanced hand in this course.'
    };
    return {title:'How would you open?',text:'You deal. Choose the call that describes this hand under your partnership agreement.',
      options:[['Pass','1♣','1NT'],['Pass','1♦','1NT'],['Pass','1♠','1NT']][s.round],answer:deal.opening,
      hint:'Check strength first. A balanced 15–17 suggests 1NT. With opening strength outside that range, look for a long suit.',
      why:deal.why,last:s.round!==0};
  }
  function responseTask(s,deal){
    const total=hand(deal.south).total;
    if(!s.round && !s.step)return {
      title:'What is your combined range?',text:'North’s 1NT shows 15–17. Add your high-card points to each end.',
      options:['15–17','23–25','24–26'],answer:'24–26',bounds:[15,17],
      hint:'You have a queen, two kings and a jack. Add their values before including North.',
      why:'The range crosses 25, our guide for trying game. Points cannot guarantee tricks.'
    };
    if(deal.dealer==='North')return {
      kind:'call',title:'Answer North’s 1NT',text:s.round?'One card has changed. You now hold the diamond king in place of the jack. Choose your response.':'Your hand is balanced with no four-card major. How much room should you leave North?',
      options:['Pass','2NT','3NT'],answer:total<8?'Pass':total<10?'2NT':'3NT',bounds:[15,17],
      hint:'Invite with 8–9. With 10–15, bid game directly on these balanced hands.',
      why:total===9?'Nine points invite with 2NT. North can pass with 15 or bid 3NT with 17.':
        'The king adds two points over the jack. Even the bottom of North’s range gives you 26 together. Bid 3NT.'
    };
    return {kind:'call',title:'Will you accept the invitation?',text:'You opened 1NT and North invited with 2NT. Count your hand and decide where to stop.',
      options:['Pass','3NT'],answer:total===17?'3NT':'Pass',bounds:[8,9],
      hint:'North shows 8–9. Where are you in the 15–17 range?',
      why:total===15?'With 15 opposite at most nine, stop at 2NT.':'With 17 opposite at least eight, bid 3NT. With 16, use judgement.'};
  }
  function fitTask(s,deal,a){
    const h=hand(deal.south);
    if(a.ended)return {title:'Who declares this contract?',options:['North','South'],answer:a.declarer,
      hint:'Find the first player on your side to name the final strain.',
      why:a.declarer+' first named the strain of '+a.contract+'. '+a.dummy+' will be dummy and '+a.leader+' leads.',last:true};
    if(!s.calls.length){
      const major=h.groups[1].length>=5;
      return {kind:'call',title:'Open the auction',text:'You deal. The opponents will pass. Choose among the calls shown for this exercise.',
        options:major?['Pass','1♥']:['Pass','1♣','1NT'],answer:major?'1♥':'1♣',
        hint:'Check the length of your major suits and whether a balanced hand is strong enough for 1NT.',
        why:major?'With '+h.total+' points and '+h.groups[1].length+' hearts, open 1♥. North can count on at least five hearts.':
          'With 13 points, three cards in each major and four clubs, open the longer minor. You lack the 15–17 needed for 1NT.'};
    }
    if(s.round===0 && s.step===1)return {
      title:'What did North promise?',text:'Translate the raise before deciding how high to bid.',
      options:['Exactly three hearts and eight points','At least three hearts and 6–9 points','Four hearts and 10–15 points'],
      answer:'At least three hearts and 6–9 points',hint:'A simple raise gives a lower bound on support and a range for points.',
      why:'North showed at least three hearts. Your five plus three give you at least eight trumps. The exact length and strength remain hidden.'};
    if(s.round<=1)return {kind:'call',title:'Stop or bid game?',text:'North has made a simple raise. How high should you take this fit?',
      options:['Pass','4♥'],answer:h.total===13?'Pass':'4♥',bounds:[6,9],
      hint:'Add North’s minimum to your count. Check your own trump length too.',
      why:'Your '+h.groups[1].length+' hearts plus at least three give you at least '+(h.groups[1].length+3)+' trumps. '+
        (h.total===13?'A minimum opening facing a simple raise can stop at 2♥.':'Six strong hearts and at least 25 points together support 4♥.')};
    if(s.round===2)return {kind:'call',title:'Support North or change suits?',
      text:'North opened a major. Count your support and choose the response that describes your hand.',
      options:['Pass','1NT','2♠'],answer:'2♠',hint:'Add your spades to the minimum promised by North. Do your points fit a simple raise?',
      why:'North has at least five spades. With three spades and eight points, raise to 2♠. That tells North you have support and 6–9 points.'};
    if(s.round===3){
      if(s.calls.length===2)return {kind:'call',title:'Respond to 1♦',text:'You have a four-card major. Which call asks partner to speak again?',
        options:['Pass','1♥','1NT'],answer:'1♥',hint:'A new suit at the one level shows at least four cards and 6+ points.',
        why:'With seven points and four hearts, say 1♥. It shows at least four hearts and asks North to bid again.'};
      return {kind:'call',title:'Place the contract',text:'North has raised your new suit. Do you have enough to go further?',
        options:['Pass','4♥'],answer:'Pass',hint:'Your seven points face a minimum opening with four-card support.',
        why:'You found an eight-card fit. With just seven points opposite a minimum opening, pass 2♥.'};
    }
    return {kind:'call',title:'Describe your minimum',text:'North has introduced hearts. Which rebid tells partner about your strength and shape?',
      options:['Pass','2♥','1NT'],answer:'1NT',hint:'A raise here promises four hearts. Can you show four spades instead?',
      why:'North’s new suit asks for a rebid. You have three hearts and three spades. A 1NT rebid describes a balanced 12–14, unlike a 15–17 opening.'};
  }

  const current=s=>deals[s.id][s.round];
  const auction=s=>s.calls && BridgeBoard.readAuction(current(s).dealer,s.calls);
  function start(id,round=0){
    return {id,round,step:0,calls:deals[id][round].start?.slice(),history:[],hint:false,revealed:false,marked:[]};
  }
  function task(s){
    const deal=current(s);
    if(s.id==='open')return openTask(s,deal);
    if(s.id==='respond')return responseTask(s,deal);
    return fitTask(s,deal,auction(s));
  }
  const final=s=>s.endDeal && s.round===deals[s.id].length-1;
  function advance(s,action){
    if(typeof action!=='string')return false;
    if(s.revealed){
      if(action!=='next' || final(s))return false;
      if(s.endDeal){
        const history=s.history;
        Object.assign(s,start(s.id,s.round+1),{history,endDeal:false});
      }else{
        s.step++;
        s.revealed=false;
        s.hint=false;
      }
      return true;
    }
    const t=task(s);
    if(action==='hint' && !s.hint && t.hint){s.hint=true;return true;}
    const h=hand(current(s).south);
    let choice=action, answer=t.answer;
    if(t.kind==='count'){
      if(action.startsWith('mark:')){
        const cards=action.slice(5).split(' ').filter(Boolean);
        if(cards.some(c=>!h.cards.includes(c)) || new Set(cards).size!==cards.length)return false;
        s.marked=cards;
        return true;
      }
      if(action!=='count')return false;
      choice=h.cards.filter(c=>s.marked.includes(c)).join(' ') || 'No cards';
      answer=h.cards.filter(points).join(' ');
    }else if(!t.options.includes(action))return false;
    if(t.kind==='call'){
      const log=afterCall(current(s),s.calls,choice);
      if(!log)return false;
      s.calls=log;
    }
    const a=auction(s);
    // A wrong legal bid stands. Read the roles of the contract actually reached.
    s.endDeal=Boolean(t.last || a?.ended && (s.id==='respond' || !a.contract));
    s.history.push({round:s.round,title:t.title,kind:t.kind,choice,answer,why:t.why,hint:s.hint,
      bounds:t.bounds,calls:s.calls?.slice()});
    s.revealed=true;
    return true;
  }
  function resume(id,actions){
    if(!Object.hasOwn(deals,id) || !Array.isArray(actions) || actions.length>64)return null;
    const s=start(id);
    for(const action of actions)if(!advance(s,action))return null;
    return s;
  }
  // A draft selection is a snapshot. Repeated taps should never fill the log.
  function append(actions,action){
    if(!action.startsWith('mark:'))return [...actions,action];
    return [...actions.filter(a=>!a.startsWith('mark:')),action];
  }

  function layout(h,{select=false,marked=[],showCount=false,focusCard}={}){
    const rows=h.groups.map((g,i)=>{
      const cards=g.map(c=>{
        if(!select)return CardNotes.card(c);
        const pressed=marked.includes(c);
        return '<button type="button" data-mark="'+c+'" aria-label="'+CardNotes.name(c)+'" aria-pressed="'+pressed+'"'+
          (focusCard===c?' data-focus':'')+'>'+CardNotes.card(c)+'</button>';
      });
      return '<div><span>'+names[i]+'</span><span class="bid-ranks">'+cards.join(' ')+'</span>'+
        (showCount?'<b>'+g.reduce((sum,c)=>sum+points(c),0)+' HCP</b>':'')+'</div>';
    });
    return '<div class="bid-hand">'+rows.join('')+'</div>'+
      (showCount?'<p class="bid-total"><strong>'+h.total+' HCP</strong> · Shape '+h.shape+'</p>':'');
  }
  function countFeedback(d){
    const selected=d.choice==='No cards'?[]:d.choice.split(' '), expected=d.answer.split(' ');
    const missed=expected.filter(c=>!selected.includes(c));
    const extra=selected.filter(c=>!expected.includes(c));
    return (missed.length?'Still to count · '+CardNotes.text(missed.join(' '))+'. ':'')+
      (extra.length?'Worth zero · '+CardNotes.text(extra.join(' '))+'. ':'');
  }
  function combined(h,bounds){
    const [lo,hi]=bounds;
    return '<div class="bid-range"><strong>Combined · '+(h.total+lo)+'–'+(h.total+hi)+' HCP</strong><p>South holds '+h.total+'. North showed '+lo+'–'+hi+'.</p>'+
      '<div>'+Array.from({length:hi-lo+1},(_,i)=>'<span>'+h.total+' + '+(lo+i)+' = <b>'+(h.total+lo+i)+'</b></span>').join('')+'</div></div>';
  }
  function compareInvitation(deal){
    const south=hand(deal.south).total;
    // Replay the invitation at both ends of the opening range. South signs off
    // after an acceptance. Neither hypothetical auction touches the saved calls.
    const lines=[deal.north,'AJ3 Q86 AQ4 A763'].map(north=>{
      const alt={...deal,north}, total=hand(north).total;
      let log=afterCall(alt,alt.start,'2NT');
      if(!BridgeBoard.readAuction(alt.dealer,log).ended)log=afterCall(alt,log,'Pass');
      const a=BridgeBoard.readAuction(alt.dealer,log);
      return '<p><strong>'+total+' + '+south+' = '+(total+south)+'</strong> · North '+(a.contract==='2NT'?'passes':'accepts')+
        '<br>'+a.contract+' needs '+a.target+' tricks.</p>';
    });
    return '<details class="bid-compare"><summary>Compare North’s replies to 2NT</summary>'+
      '<p>Keep your nine points and imagine two different openers. North knows only that you have eight or nine.</p>'+
      lines.join('')+'<p>With 16, North could be looking at 24 or 25 combined. That takes judgement.</p></details>';
  }
  function choiceLabel(d){
    return d.kind==='count'?CardNotes.text(d.choice):d.choice;
  }
  function feedback(d){
    const correct=d.choice===d.answer;
    const headline=correct?'Correct · '+(d.kind==='count'?'13 HCP':d.choice):
      d.kind==='count'?'Recheck your count':'You chose '+d.choice+' · '+(d.kind==='call'?'Agreed call':'Answer')+' · '+d.answer;
    return '<div class="feedback" tabindex="-1" data-feedback><strong>'+headline+'</strong><p>'+
      (d.kind==='count'?countFeedback(d):'')+d.why+'</p></div>';
  }
  function outcome(a){
    if(!a?.ended)return '';
    if(!a.contract)return '<p>Four passes · No contract · Both sides score zero.</p>';
    return '<p>'+a.contract+' by '+a.declarer+' · '+a.target+' tricks needed<br>'+a.dummy+' is dummy · '+a.leader+' leads</p>';
  }
  function mount(host,s,act,finish,replay,focusCard){
    const h=hand(current(s).south), a=auction(s);
    const last=s.history.at(-1);
    const t=s.revealed?last:task(s);
    const select=t.kind==='count' && !s.revealed;
    const showCount=s.revealed || s.step>0;
    const ending=s.revealed && s.endDeal;
    const handTitle=s.id==='open'?'South · Your hand':a.ended?'Auction closed':'South to call';
    const table='<section class="felt"><span class="over">Hand '+(s.round+1)+' of '+deals[s.id].length+'</span><h2>'+handTitle+'</h2>'+
      layout(h,{select,marked:s.marked,showCount,focusCard})+
      (a?BridgeWorkshop.auctionGrid(a):'')+(ending?outcome(a):'')+'</section>';
    let contents;
    if(s.revealed){
      const label=final(s)?(replay?'Finish practice':'Continue to the checks'):s.endDeal?'Next hand':'Continue';
      contents=feedback(last)+(last.bounds?combined(h,last.bounds):'')+
        (s.id==='respond' && !s.round && last.kind==='call'?compareInvitation(current(s)):'')+
        '<button class="btn main" data-work="'+(final(s)?'finish':'next')+'">'+label+'</button>';
    }else{
      const sum=s.marked.reduce((n,c)=>n+points(c),0);
      const controls=select?'<p class="bid-key">Ace 4 · King 3 · Queen 2 · Jack 1</p>'+
        '<p role="status">Selected · '+s.marked.length+(s.marked.length===1?' card':' cards')+' · '+sum+(sum===1?' point':' points')+'</p>'+
        '<button class="btn main" data-work="count">Check my count</button>':
        '<div class="actions">'+t.options.map((option,i)=>'<button class="btn" data-work="'+i+'">'+option+'</button>').join('')+'</div>';
      contents=(t.text?'<p>'+t.text+'</p>':'')+controls+(t.hint?(s.hint?'<p class="note">Hint · '+t.hint+'</p>':'<button class="plain" data-work="hint">Hint</button>'):'');
    }
    host.innerHTML='<div class="grid bridge-work">'+table+'<section class="panel"><span class="over">Partnership practice</span>'+
      '<h2 tabindex="-1" data-focus>'+t.title+'</h2>'+contents+'</section></div>';
    host.querySelectorAll('[data-mark]').forEach(b=>b.onclick=()=>{
      const c=b.dataset.mark;
      const marked=s.marked.includes(c)?s.marked.filter(card=>card!==c):[...s.marked,c];
      act('mark:'+marked.join(' '),c);
    });
    host.querySelectorAll('[data-work]').forEach(b=>b.onclick=()=>{
      const cmd=b.dataset.work;
      if(cmd==='finish')return finish();
      act(t.options?.[cmd]??cmd);
    });
  }
  function review(s){
    return '<details class="bridge-reference"><summary>Review your partnership practice</summary>'+deals[s.id].map((deal,round)=>{
      const decisions=s.history.filter(d=>d.round===round);
      const calls=decisions.at(-1)?.calls;
      const a=calls && BridgeBoard.readAuction(deal.dealer,calls);
      return '<section><h3>Hand '+(round+1)+'</h3><div class="felt"><strong>South · You</strong>'+layout(hand(deal.south),{showCount:true})+
        (a?BridgeWorkshop.auctionGrid(a)+outcome(a):'')+'</div>'+
        decisions.map(d=>'<p><strong>'+d.title+'</strong> · '+choiceLabel(d)+(d.hint?' · Hint used':'')+
          '<br>'+(d.choice===d.answer?'Correct. ':d.kind==='count'?countFeedback(d):'Expected '+d.answer+'. ')+d.why+'</p>').join('')+
        (deal.north?'<details><summary>See North’s actual hand</summary><div class="felt">'+layout(hand(deal.north),{showCount:true})+'</div></details>':'')+'</section>';
    }).join('')+'</details>';
  }
  function openingHand(cards,accepted){
    const ranks=suits.map(suit=>cards.filter(c=>c[1]===suit).map(c=>c[0]).join('')).join(' ');
    return '<h3>South · You</h3>'+layout(hand(ranks),{showCount:accepted});
  }
  return {titles,resume,append,mount,review,openingHand};
})();
