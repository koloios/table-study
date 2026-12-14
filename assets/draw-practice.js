'use strict';

// Flop and turn exercises have their own history. The hidden-hand exercises
// measure a named draw. All showdown decisions reveal both hands.
const DrawPractice = (() => {
  const topics={horizon:'One card or two?',outs:'Winning rivers',flop:'Flop call',turn:'Turn call'};
  const kinds=Object.keys(topics);
  const seats=['mira','ivo','sol','nia'];
  const pct=n=>(n*100).toFixed(1)+'%';
  const {hand}=CardNotes;
  // Your hand, board, exposed hand (or target ranks for a hidden hand),
  // pot before the bet and amount to call. The first suit is the flush suit.
  const bank={
    horizon:[
      ['A♥8♥','J♥6♥2♠','',12,4],
      ['8♠7♣','6♥9♣K♦','5T',16,8],
      ['J♣T♠','8♥7♣A♦','9',24,6],
      ['K♦Q♦','J♦6♠3♦','',20,10],
      ['9♣8♥','T♠7♣2♥','6J',18,6],
      ['Q♠8♠','A♠J♠3♦','',24,8],
      ['T♣5♣','K♣9♠3♣','',16,4],
      ['6♦5♣','3♠7♦Q♥','4',12,6]
    ],
    outs:[
      ['A♥8♥','J♥6♥2♠9♣','J♣J♦'],
      ['Q♠J♠','8♠5♠2♣3♥','A♠A♦'],
      ['A♦8♦','Q♦6♦3♠T♣','Q♥J♣'],
      ['K♣7♣','J♣8♣2♥4♦','A♠A♥'],
      ['J♥8♥','K♥5♥2♦3♣','5♦5♣'],
      ['A♣6♣','Q♣9♣4♦2♠','K♥K♠'],
      ['K♦9♦','8♦3♦Q♠2♣','Q♣Q♥'],
      ['Q♠7♠','K♠3♠9♦4♣','A♠K♥']
    ],
    flop:[
      ['A♣8♣','K♣5♣2♦','K♠Q♥',20,10],
      ['8♥7♠','9♦6♣K♠','K♥K♣',12,12],
      ['J♠T♠','Q♠9♠3♦','Q♥9♥',18,18],
      ['A♦6♦','J♦8♦2♣','J♥J♠',16,16],
      ['7♣6♠','8♥5♠A♣','A♥K♥',24,8],
      ['Q♥J♣','T♠8♥4♣','Q♣Q♠',20,14],
      ['9♦8♦','T♣7♦3♦','T♥T♠',16,8],
      ['K♠9♠','A♠6♠4♦','A♥6♥',12,18]
    ],
    turn:[
      ['A♠6♠','K♠9♠3♦2♥','K♥K♦',16,6],
      ['8♣7♥','9♠6♥K♣2♦','K♥Q♠',24,5],
      ['A♣4♠','9♣8♥7♠6♦','K♦K♥',20,4],
      ['A♦7♦','Q♦5♦2♠8♣','K♥K♣',20,8],
      ['7♥6♠','8♣5♦K♠3♥','K♣K♥',12,6],
      ['K♣Q♣','A♣9♣4♦2♥','A♦J♠',24,6],
      ['T♠9♦','J♣8♥5♣4♠','A♣A♥',18,9],
      ['A♥8♥','Q♥T♥5♦2♣','Q♦J♠',24,8]
    ]
  };
  function deal(kind,round,follow=false){
    const n=(round+(follow?3:0))%bank[kind].length;
    const [hero,board,other,pot,bet]=bank[kind][n];
    const rotate=text=>text.match(/../gu).map(c=>c[0]+Poker.suits[(Poker.suits.indexOf(c[1])+Math.floor(round/8))%4]);
    const hidden=kind==='horizon';
    return {kind,hero:rotate(hero),board:rotate(board),other:hidden?[]:rotate(other),
      id:seats[(kinds.indexOf(kind)+n)%4],pot,bet,ranks:hidden?other:'',both:hidden&&n%2===1};
  }

  const unseen=d=>Poker.deck.filter(c=>![...d.hero,...d.board,...d.other].includes(c));
  const street=d=>d.board.length===3?'Flop':'Turn';
  const rival=d=>HeadsUp.profiles[d.id].name;
  const suitNames={'♥':'heart','♠':'spade','♦':'diamond','♣':'club'};
  const rankNames={T:'ten',J:'jack',Q:'queen',K:'king',A:'ace'};
  const rankName=r=>rankNames[r]||r;
  function drawOdds(d){
    const left=unseen(d);
    const hits=left.filter(c=>d.ranks?d.ranks.includes(c[0]):c[1]===d.hero[0][1]);
    const n=left.length, misses=n-hits.length;
    const one=hits.length/n, two=1-misses/n*((misses-1)/(n-1));
    return {hits,misses,one,two,double:2*one,answer:d.both?'two':'one'};
  }

  // Once betting ends the order of the last two cards cannot change the
  // payout. Score each unordered pair once. Keep a small cache for replay.
  const cache=new Map();
  function analyze(d){
    if(d.kind==='horizon')return drawOdds(d);
    const key=[d.kind,...d.hero,...d.board,...d.other,d.pot,d.bet].join('/');
    if(cache.has(key))return cache.get(key);
    const left=unseen(d);
    let wins=0,ties=0,total=0,winning=[],dirty=[];
    function score(board){
      const mine=Poker.best([...d.hero,...board]);
      const theirs=Poker.best([...d.other,...board]);
      total++;
      if(mine.score>theirs.score)wins++;
      if(mine.score===theirs.score)ties++;
      return mine.score-theirs.score;
    }
    if(d.board.length===3){
      for(let i=0;i<left.length;i++)
        for(let j=i+1;j<left.length;j++)score([...d.board,left[i],left[j]]);
    }else{
      for(const c of left){
        const delta=score([...d.board,c]);
        if(delta>0)winning.push(c);
        else if(d.kind==='outs'&&c[1]===d.hero[0][1])dirty.push(c);
      }
    }
    const equity=(wins+ties/2)/total;
    const price=d.kind==='outs'?{}:Poker.callPrice(d.pot,d.bet,equity);
    const answer=d.kind==='outs'?String(wins):price.ev>0?'call':'fold';
    const r={wins,ties,total,winning,dirty,equity,answer,...price};
    if(cache.size>=8)cache.delete(cache.keys().next().value);
    cache.set(key,r);
    return r;
  }

  const options=d=>d.kind==='horizon'?['one','two','double']:
    d.kind==='outs'?['7','8','9','12']:['fold','call'];
  function label(d,pick){
    if(d.kind==='horizon')return pct(drawOdds(d)[pick]);
    if(d.kind==='outs')return pick+' cards';
    return pick==='call'?'Call '+d.bet:'Fold';
  }
  function question(d){
    if(d.kind==='horizon'){
      const event=d.ranks?'hit '+Array.from(d.ranks,rankName).join(' or ')+' to complete your straight':'complete your flush';
      return ['What does a call buy?',
        'How likely are you to '+event+' on the cards you are guaranteed to see if you call?',
        'Can another bet stop you from seeing the river? Count only guaranteed cards. For two chances, subtract the chance of missing twice from 100%.'];
    }
    if(d.kind==='outs')return ['Which rivers win?',
      'How many different river cards give you the pot outright? Count every way to win.',
      'Start with 13 cards of your suit. Remove all visible ones. Look for stronger hands that beat your flush and pairs that could put you ahead.'];
    return ['Call or fold?',
      'You can cover the bet. Which play earns more chips on average? Folding earns 0 from here.',
      'Your share of the pot is (wins + half the splits) ÷ total. Compare that with the call divided by the final pot, including both bets.'];
  }
  function situation(d,r,group,stamp){
    const name=rival(d), hidden=d.kind==='horizon', counting=d.kind==='outs';
    const heading=hidden?'Cards face down':'Both hands exposed';
    const action=counting?'One card left. Compare both hands at showdown.':
      name+(hidden&&!d.both?' bets ':' goes all-in for ')+d.bet+' into '+d.pot+'. '+
      (hidden&&!d.both?'After a call you each have 20 left to bet.':'Calling ends the betting.');
    let note;
    if(hidden)note='Assume a fair shuffle. The bet gives no clue about the hidden cards.';
    else if(counting)note=name+' has '+Poker.best([...d.board,...d.other]).category+'. You have a flush draw.';
    else note='<small>All '+r.total+' possible '+(d.kind==='flop'?'final boards':'rivers')+'</small>'+
      '<div class="draw-counts"><span><b>'+r.wins+'</b> wins</span><span><b>'+r.ties+'</b> splits</span>'+
      '<span><b>'+(r.total-r.wins-r.ties)+'</b> losses</span></div>';
    return '<div><section class="felt"><span class="over">'+stamp+'</span><h2>'+name+' · '+heading+'</h2>'+
      '<div class="group">'+group(street(d),d.board)+'</div><div class="group draw-hands">'+group('Your cards',d.hero)+
      (hidden?'':group(name+'’s cards',d.other))+'</div><p>'+action+'</p>'+
      '<section class="prob-study">'+(hidden||counting?'<p>'+note+'</p>':note)+'</section></section></div>';
  }
  function measure(d,r){
    if(d.kind==='horizon')return {headings:['Cards to see','Draw hits'],pair:[d.both?2:1,pct(r[r.answer])]};
    if(d.kind==='outs')return {headings:['Win outright','Chance'],pair:[r.wins+' of '+r.total,pct(r.equity)]};
    return {headings:['Pot share','Call needs'],pair:[pct(r.equity),pct(r.breakEven)]};
  }
  function horizonReview(d,r){
    const hits=r.hits.length,m=r.misses;
    const count=d.ranks?'Each missing rank has four suits.':'Four '+suitNames[d.hero[0][1]]+'s are visible, leaving 13 − 4 = 9.';
    const reason=d.both?'The all-in guarantees the turn and river. Count every way to hit at least once.':
      'You can face another bet on the turn. Only the turn is guaranteed.';
    return '<p>'+reason+'</p><p>'+count+' These '+hits+' cards complete the draw.</p>'+
      '<div class="draw-cards">'+hand(r.hits)+'</div>'+
      '<p>Five cards are visible. The two face-down cards are among the 52 − 5 = 47 unseen cards.</p>'+
      '<p class="calc">Turn alone = '+hits+' ÷ 47 ≈ '+pct(r.one)+
      '<br>By the river = 1 − ('+m+' ÷ 47) × ('+(m-1)+' ÷ 46) ≈ '+pct(r.two)+'</p>'+
      '<p>After one miss, '+(m-1)+' of 46 cards still miss. Subtract the chance of two misses from 1. Doubling the first chance counts some hits twice.</p>'+
      '<p class="note">Completing a draw can still leave you behind at showdown.</p>';
  }
  function outsReview(d,r){
    const suit=d.hero[0][1],name=rival(d);
    const visible=[...d.hero,...d.board,...d.other].filter(c=>c[1]===suit);
    const extra=r.winning.filter(c=>c[1]!==suit);
    const blocked=d.other.filter(c=>c[1]===suit);
    const bad=r.dirty.map(c=>{
      const made=Poker.best([...d.other,...d.board,c]).category;
      return CardNotes.card(c)+' gives '+name+(made==='full house'?' a ':' ')+made+'.';
    });
    return '<p>There are 52 − 8 = 44 unseen cards. '+
      (blocked.length?name+' holds '+hand(blocked)+'. ':'')+
      'You can see '+visible.length+' '+suitNames[suit]+'s, leaving '+(13-visible.length)+'.</p>'+
      (r.dirty.length?'<p>Two flush cards still lose. '+bad.join(' ')+'</p>':
        '<p>Every remaining '+suitNames[suit]+' makes a winning flush.</p>')+
      (extra.length?'<p>'+hand(extra)+' also win by giving you a pair of aces.</p>':'')+
      '<p class="calc">Winning rivers = 13 − '+visible.length+(r.dirty.length?' − '+r.dirty.length:'')+
        (extra.length?' + '+extra.length:'')+' = '+r.wins+'<br>Win chance = '+r.wins+' ÷ 44 ≈ '+pct(r.equity)+'</p>'+
      '<div class="draw-cards">'+hand(r.winning)+'</div>';
  }
  function priceReview(d,r){
    const universe=d.kind==='flop'?'Seven cards are visible. Of 45 unseen cards, any two can finish the board. Each pair appears in two orders, so 45 × 44 ÷ 2 = 990 final boards.':
      'Eight cards are visible, leaving 52 − 8 = 44 possible rivers.';
    const num=r.ties?'('+r.wins+' + '+r.ties+' ÷ 2)':r.wins;
    return '<p>'+universe+(r.ties?' A split returns half the pot to each player.':'')+'</p>'+
      '<p class="calc">Your average share = '+num+' ÷ '+r.total+' ≈ <strong>'+pct(r.equity)+'</strong><br>'+
      'Final pot = '+d.pot+' + '+d.bet+' + '+d.bet+' = '+r.finalPot+'<br>'+
      'Call needs '+d.bet+' ÷ '+r.finalPot+' ≈ <strong>'+pct(r.breakEven)+'</strong></p>'+
      '<p>'+(r.ev>0?'Your share clears the price.':'Your share falls short of the price.')+
      ' Multiply your share by the final pot and subtract the call.</p>'+
      '<p class="calc">('+num+' ÷ '+r.total+') × '+r.finalPot+' − '+d.bet+' ≈ <strong>'+
      (r.ev>0?'+':'−')+Math.abs(r.ev).toFixed(2)+' chips</strong> per call.</p>';
  }
  function explain(d,r,index){
    if(d.kind==='horizon')return horizonReview(d,r);
    return (d.kind==='outs'?outsReview(d,r):priceReview(d,r)+
      '<details class="runout" data-price="'+index+'"><summary>Try another call price</summary>'+
      '<div class="runout-body"></div></details>')+
      '<details class="runout" data-runout="'+index+'"><summary>Try a different '+(d.kind==='flop'?'turn and river':'river')+
      '</summary><div class="runout-body"></div></details>';
  }

  // This sandbox opens only after commitment. Its controls never change a
  // saved choice. Recount the 44 rivers each time the learner picks a turn.
  function explore(host,d){
    const flop=d.board.length===3;
    const select=label=>'<label>'+label+' <select aria-label="'+label+'"></select></label>';
    const option=c=>'<option value="'+c+'">'+CardNotes.name(c)+'</option>';
    host.innerHTML='<div class="draw-selects">'+(flop?select('Turn'):'')+select('River')+'</div>'+
      '<div aria-live="polite"><div class="draw-odds"></div><div class="draw-result"></div></div>';
    const turn=host.querySelector('[aria-label="Turn"]'),river=host.querySelector('[aria-label="River"]');
    const odds=host.querySelector('.draw-odds'),result=host.querySelector('.draw-result');
    function update(){
      const board=flop?[...d.board,turn.value]:d.board;
      const rivers=Poker.rivers({you:d.hero,opp:d.other,board});
      const wins=rivers.filter(r=>r.result>0).map(r=>r.card);
      const splits=rivers.filter(r=>!r.result).map(r=>r.card);
      const previous=river.value;
      river.innerHTML=rivers.map(r=>option(r.card)).join('');
      river.value=rivers.some(r=>r.card===previous)?previous:
        (!flop&&analyze(d).dirty[0])||splits[0]||wins[0]||rivers[0].card;
      const losses=rivers.filter(r=>r.result<0).map(r=>r.card);
      const share=(wins.length+splits.length/2)/rivers.length;
      const list=(label,cards)=>cards.length?'<div class="draw-cards"><strong>'+label+'</strong> '+hand(cards)+'</div>':'';
      odds.innerHTML=d.kind==='outs'?'':'<p>Of 44 rivers, '+wins.length+' win, '+splits.length+' split and '+losses.length+' lose. '+
        'Your average share is '+pct(share)+(flop?' after this turn, compared with '+pct(analyze(d).equity)+' on the flop':'')+'.</p>'+
        (wins.length<=losses.length?list('Wins',wins):list('Losses',losses))+list('Splits',splits);
      function show(){
        const final=[...board,river.value];
        const mine=Poker.best([...d.hero,...final]),theirs=Poker.best([...d.other,...final]);
        const winner=mine.score===theirs.score?'Split pot':(mine.score>theirs.score?'You win':rival(d)+' wins');
        const line=(name,best)=>'<p>'+name+' · '+best.category+'</p><div class="draw-cards">'+hand(best.cards)+'</div>';
        result.innerHTML='<p><strong>'+winner+'</strong></p><div class="draw-cards">Board '+hand(final)+'</div>'+
          line('You',mine)+line(rival(d),theirs);
      }
      river.onchange=show;
      show();
    }
    if(turn){
      turn.innerHTML=unseen(d).map(option).join('');
      turn.onchange=update;
    }
    update();
  }
  function reprice(host,d){
    const {equity}=analyze(d);
    const {pot,bet}=d;
    // Include a price beyond the break-even point if a finite one exists.
    const threshold=equity<0.5?pot*equity/(1-2*equity):0;
    const limit=Math.max(2*pot,Math.ceil(threshold)+5);
    host.innerHTML='<p>Keep both hands and the pot of '+pot+' fixed. Change the all-in amount. Assume you can cover it.</p>'+
      '<label>Call <b></b> chips<input type="range" min="1" max="'+limit+'" value="'+bet+'"></label>'+
      '<div aria-live="polite"></div>';
    const slider=host.querySelector('input');
    function update(){
      const amount=Number(slider.value);
      const {ev,finalPot,breakEven}=Poker.callPrice(pot,amount,equity);
      const bar=(label,n)=>'<div class="draw-bar">'+label+' · '+pct(n)+
        '<span><i style="width:'+pct(n)+'"></i></span></div>';
      const advice=Math.abs(ev)<1e-8?'Both earn the same':ev>0?'Call':'Fold';
      host.querySelector('b').textContent=amount;
      host.querySelector('div').innerHTML=bar('Your average share',equity)+bar('Call needs '+amount+' ÷ '+finalPot,breakEven)+
        '<p><strong>'+advice+'</strong> · Calling earns '+(ev>0?'+':'')+ev.toFixed(2)+' chips on average. Folding earns 0.</p>';
    }
    slider.oninput=update;
    update();
  }
  function bind(root,hands){
    for(const details of root.querySelectorAll('.runout')){
      details.ontoggle=()=>{
        const host=details.querySelector('.runout-body');
        if(!details.open||host.firstChild)return;
        if(details.dataset.price!==undefined)reprice(host,hands[details.dataset.price]);
        else explore(host,hands[details.dataset.runout]);
      };
    }
  }
  const track=createAdaptivePractice({
    key:'table-study.adaptive-draws.v1',kinds,topics,
    deal,analyze,options,label,measure,question,situation,explain,bind,street,
    title:'Flop and turn practice',subtitle:'Adaptive practice · Six hands',
    intro:'Count your chances, then decide what a call is worth. Two follow-ups revisit the skills that gave you trouble.',
    report:'Your flop and turn decisions',
    links:'<a href="#intermediate/multi-street">From flop to river</a> · <a href="#intermediate/adaptive">River practice</a>'
  });
  return {...track,analyze,options,label,measure};
})();
