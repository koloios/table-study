'use strict';

// These short tables are replayed from learner actions, just like a full board.
const BridgeLabs=(()=>{
  const seats=['North','East','South','West'];
  const next=seat=>seats[(seats.indexOf(seat)+1)%4];
  const allies=seat=>seat==='South'||seat==='North';
  const rank=c=>'23456789TJQKA'.indexOf(c[0]);
  const starts=[
    {North:['K♣','Q♣','J♣'],East:['9♣','K♦','3♠'],South:['A♣','2♣','2♦'],West:['T♣','A♦','2♠']},
    {North:['K♣','Q♣','J♣','A♦'],East:['9♣','K♦','K♥','3♠'],South:['A♣','2♣','2♦','2♥'],West:['T♣','3♦','A♥','2♠']}
  ];
  function ending(board=0){
    return {board,hands:Object.fromEntries(seats.map(seat=>[seat,[...starts[board][seat]]])),turn:'South',trick:[],history:[],won:0};
  }
  function play(s,card){
    const hand=s.hands[s.turn];
    hand.splice(hand.indexOf(card),1);
    s.trick.push({seat:s.turn,card});s.turn=next(s.turn);
  }
  function defend(s){
    while(!allies(s.turn) && s.trick.length<4){
      const cards=Bridge.legalCards(s.hands[s.turn],s.trick).slice().sort((a,b)=>rank(a)-rank(b));
      // Lead high; following suit, spend the cheapest winning card if partner needs help.
      let pick=cards[0];
      if(!s.trick.length)pick=cards.at(-1);
      else if(allies(Bridge.winner(s.trick))){
        pick=cards.find(c=>Bridge.winner([...s.trick,{seat:s.turn,card:c}])===s.turn) || pick;
      }
      play(s,pick);
    }
  }
  function advance(s,action){
    if(!s.hands.South.length && !s.trick.length){
      return s.board===0 && action==='other'?ending(1):null;
    }
    if(s.trick.length===4){
      if(action!=='collect')return null;
      const winner=Bridge.winner(s.trick);
      s.history.push({trick:s.trick,winner});
      if(allies(winner))s.won++;
      s.trick=[];s.turn=winner;
      if(s.hands.South.length)defend(s);
    } else {
      if(!allies(s.turn) || !Bridge.legalCards(s.hands[s.turn],s.trick).includes(action))return null;
      play(s,action);defend(s);
    }
    return s;
  }
  function entry(root,actions,act,finish){
    let s=ending();
    for(const a of actions){
      s=advance(s,a);
      if(!s){root.textContent='This ending could not be restored.';return;}
    }
    const completed=s.history.length===starts[s.board].South.length;
    const four=s.trick.length===4;
    function hand(seat) {
      const interactive=!completed && !four && s.turn===seat;
      return '<h3>'+seat+(seat==='North'?' · Dummy':' · You')+'</h3><div class="cards">'+s.hands[seat].map(c=>interactive?
        '<button type="button" class="btn" data-lab="'+c+'">'+CardNotes.card(c)+'</button>':CardNotes.card(c)).join(' ')+'</div>';
    }
    const log=trick=>trick.map(p=>p.seat+' '+CardNotes.card(p.card)).join(' · ');
    const guidance=s.board?'Nine tricks are over. North–South took four. Now dummy also has the ace of diamonds. Can you get back to its last club?':
      'Ten tricks are over. North–South took four. Play for the last three tricks in 1NT. South leads.';
    const title=completed?'Count your tricks':four?Bridge.winner(s.trick)+' wins this trick':'Play from '+s.turn;
    root.innerHTML='<div class="grid"><section class="felt"><span class="over">1NT · South declares</span><h2>Reach dummy’s clubs</h2><p>'+guidance+'</p>'+hand('North')+hand('South')+
      (s.trick.length?'<p>'+log(s.trick)+'</p>':'')+'</section><section class="panel"><h2 tabindex="-1" data-focus>'+title+'</h2><p>'+
      (completed?'Your side took '+s.won+' of the final '+s.history.length+' tricks and finished with '+(4+s.won)+' of the seven needed.':
        four?'Collect the trick and let its winning seat lead.':s.trick.length?'Follow the suit led when you can.':'Choose a card to lead.')+'</p>'+
      (completed?'<p>'+(s.board?'A low diamond from South to dummy’s ace can reach a remaining club.':'Taking the ace of clubs first leaves a small club to reach dummy. Leading low first forces South’s ace on the second club.')+'</p><button type="button" class="btn main" data-lab="'+(s.board?'finish':'other')+'">'+(s.board?'Finish the endings':'Try a side entry')+'</button>':
        four?'<button type="button" class="btn main" data-lab="collect">Collect trick</button>':'')+
      '<p class="feedback" role="status"></p></section></div>'+
      (s.history.length?'<details><summary>Tricks played</summary><ol>'+s.history.map(t=>'<li>'+log(t.trick)+' · '+t.winner+' won</li>').join('')+'</ol></details>':'');
    root.querySelectorAll('[data-lab]').forEach(b=>b.onclick=()=>{
      const a=b.dataset.lab;
      if(a==='finish'){finish();return;}
      if(a!=='collect' && a!=='other' && !Bridge.legalCards(s.hands[s.turn],s.trick).includes(a)){
        root.querySelector('[role=status]').textContent='You can follow the suit led. Choose a card of that suit.';return;
      }
      act(a);
    });
  }
  function splitReview(count){
    const rows=[3,2,1,0].map(west=>{
      const ways=west===3 || west===0?286:1014;
      const percent=ways/26;
      return '<li><span>'+west+'–'+(3-west)+(west===count?' · Yours':'')+'</span>'+
        '<span class="fraction-bar" aria-hidden="true"><span style="width:'+percent+'%"></span></span>'+
        '<strong>'+percent+'%</strong></li>';
    }).join('');
    return '<p>You placed '+count+' in West and '+(3-count)+' in East. At the start of a random deal each defender has 13 spaces.</p>'+
      '<small>Hearts in West – East</small><ul class="split-counts">'+rows+'</ul>'+
      '<p>Either defender can have the longer holding. Add the two middle rows for a 2–1 split (78%) or the two outer rows for 3–0 (22%).</p>'+
      '<details><summary>Where does 78% come from?</summary>'+
      '<p>Pick three of 26 spaces. Order does not matter, so divide 26 × 25 × 24 by 3 × 2 × 1 to get 2,600 sets.</p>'+
      '<p>Two in West gives 13 × 12 ÷ 2 = 78 pairs. Each can go with any of 13 East spaces. That gives 1,014 sets, or 39%. Reverse the seats for another 39%.</p>'+
      '<p>All three in one hand gives 13 × 12 × 11 ÷ 6 = 286 sets per side, or 11% each.</p></details>'+
      '<button class="btn main" data-lab="finish">Finish the exercise</button>';
  }
  function distribution(root,actions,act,finish){
    const holding=['J♥','7♥','2♥'];
    const assignments=actions.slice(0,3),reveal=actions.length>=4;
    const count=assignments.filter(s=>s==='West').length;
    const question=assignments.length<3?'Place '+CardNotes.card(holding[assignments.length]):'Classify your split';
    const seatsView=['West','East'].map(seat=>'<h3>'+seat+'</h3><p>'+ (holding.filter((_,i)=>assignments[i]===seat).map(c=>CardNotes.card(c)).join(' ')||'No cards placed')+'</p>').join('');
    root.innerHTML='<div class="grid"><section class="felt"><span class="over">Missing trumps</span><h2>Three hearts, two defenders</h2><p>North and South have ten hearts. Place the three missing cards to build one possible holding.</p>'+seatsView+'</section>'+
      '<section class="panel"><h2 tabindex="-1" data-focus>'+(reveal?'How often does that split occur?':question)+'</h2>'+
      (reveal?splitReview(count):
       (assignments.length<3?'<p>Choose a defender to hold this card.</p>':'<p>How are the hearts divided, in either order?</p>')+
       '<div class="actions">'+(assignments.length<3?['West','East']:['2–1','3–0']).map(v=>'<button class="btn" data-lab="'+v+'">'+v+'</button>').join('')+'</div>')+
       '<p class="feedback" role="status"></p></section></div>';
    if(reveal){
      const host=document.createElement('section');
      root.querySelector('.felt').append(host);
      Probability.mount(host,'trumps',count===0?1:count===3?2:0);
    }
    root.querySelectorAll('[data-lab]').forEach(b=>b.onclick=()=>{
      const a=b.dataset.lab;
      if(a==='finish')finish();
      else if(assignments.length===3 && a!==(count===0||count===3?'3–0':'2–1'))root.querySelector('[role=status]').textContent='Count the hearts in each hand again.';
      else act(a);
    });
  }
  return {entry,distribution};
})();
