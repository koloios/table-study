'use strict';

const RiverRead = (() => {
  const key='table-study.intermediate.river-read.v1';
  const deals=[
    {board:['K♥','9♠','6♦','3♣','2♥'], hero:['K♣','Q♦'], value:['A♠','K♦'], draw:['8♣','7♣'],
      pot:24, bet:12, calledFlop:true, changedDraw:4, changedValue:5, changedBet:16},
    {board:['Q♠','T♦','7♣','3♥','2♠'], hero:['Q♥','J♦'], value:['A♣','Q♦'], draw:['9♥','8♥'],
      pot:32, bet:16, calledFlop:false, changedDraw:3, changedBet:12}
  ];
  const histories=[
    {called:true,label:'Mira called your flop bet',valueBets:6,drawBets:1},
    {called:false,label:'You both checked the flop',valueBets:4,drawBets:5}
  ];
  const reads={value:'Stronger made hands occur more often.',draw:'Missed draws occur more often.',equal:'The two groups occur equally often.'};
  const plays={call:'Call',fold:'Fold'};
  const pct=n=>Number((100*n).toFixed(1))+'%';
  const chips=n=>(n>=0?'+':'−')+Math.abs(n).toFixed(2);
  function analyze(deal,valueBets,drawBets,bet) {
    const chance=drawBets/(valueBets+drawBets);
    return {chance,...Poker.callPrice(deal.pot,bet,chance)};
  }
  function assumptions(d) {
    return {
      draws:'She bets '+d.changedDraw+' of the six missed draws.',
      made:d.calledFlop?'She bets '+d.changedValue+' of the six stronger made hands.':
        'Six times as many made hands as missed draws reach this river. Her betting frequencies stay the same.',
      price:'She bets '+d.changedBet+' chips with the original betting frequencies.'
    };
  }
  const fresh=(run=0)=>({run});
  let memory=fresh(),persistent=true;
  function validAnswer(d,a) {
    return a && Object.hasOwn(reads,a.read) && Object.hasOwn(plays,a.play) && Object.hasOwn(assumptions(d),a.change);
  }
  function load() {
    if(persistent) {
      let raw;
      try { raw=localStorage.getItem(key); } catch {persistent=false;return memory;}
      try {
        const r=JSON.parse(raw);
        memory=Number.isSafeInteger(r?.run) && r.run>=0 && (!r.answer || validAnswer(deals[r.run%2],r.answer))?r:fresh();
      } catch {memory=fresh();}
    }
    return memory;
  }
  function status() {
    const r=load();
    return r.answer?'complete':r.run?'resume':'new';
  }
  function situation(d,group) {
    return '<section class="felt"><span class="over">Heads-up · River</span><h2>The hand so far</h2>'+
      group('Your hand',d.hero)+group('Board',d.board)+
      '<p>You raised on the button. Mira called from the big blind. '+(d.calledFlop?'On the flop she checked, you bet and she called.':'You both checked the flop.')+
      ' You both checked the turn. On the river she bets '+d.bet+' into '+d.pot+'. Compare calling with folding.</p>'+
      '<section class="prob-study"><h3>Your notes on Mira</h3><p>On comparable boards, six stronger made hands and six missed straight draws reach the river after either flop line and a checked turn. Possible holdings here include '+
      CardNotes.hand(d.value)+' and '+CardNotes.hand(d.draw)+'. Your pair beats the missed draws.</p><p>At this river price, your notes give these betting frequencies. Use the line you saw.</p>'+
      histories.map(h=>'<p><strong>'+h.label+'</strong><br>She bets '+h.valueBets+' of 6 made hands and '+h.drawBets+' of 6 missed draws.</p>').join('')+'</section></section>';
  }
  function choices(name,title,entries) {
    return '<fieldset><legend>'+title+'</legend>'+entries.map(([k,v])=>'<label><input type="radio" name="'+name+'" value="'+k+'" required> '+v+'</label>').join('')+'</fieldset>';
  }
  function prediction(d) {
    const changes=Object.entries(assumptions(d));
    if(d===deals[0])changes.reverse();
    return '<h2>Your river decision</h2><form class="intermediate-fields">'+
      choices('read','After seeing her bet, which range is more plausible?',Object.entries(reads))+
      choices('play','Which play earns more at this price?',Object.entries(plays))+
      choices('change','Which single change would reverse the better play?',changes)+
      '<button class="btn main">Commit my read</button></form>';
  }
  function review(d,a) {
    const history=histories.find(h=>h.called===d.calledFlop);
    const {valueBets,drawBets}=history;
    const base=analyze(d,valueBets,drawBets,d.bet);
    const read=valueBets>drawBets?'value':'draw',play=base.ev>0?'call':'fold';
    const changes=assumptions(d);
    const alternatives=[
      ['draws',valueBets,d.changedDraw,d.bet],
      ['made',d.calledFlop?d.changedValue:6*valueBets,drawBets,d.bet],
      ['price',valueBets,drawBets,d.changedBet]
    ];
    const rows=alternatives.map(([id,v,b,price])=>{
      const result=analyze(d,v,b,price);
      const counts=id==='made' && !d.calledFlop?' In 36 made hands and six draws, 36 × 4/6 = 24 made hands bet and five draws bet.':'';
      return {id,text:changes[id]+counts+' Your call earns '+chips(result.ev)+' chips ('+b+'/'+(v+b)+' × '+result.finalPot+' − '+price+').',flip:(base.ev>0)!==(result.ev>0)};
    });
    const reversal=rows.find(row=>row.flip);
    const mark=(ok)=>ok?'Matched':'Revisit';
    return '<h2 data-focus tabindex="-1">Review your read</h2><ul><li>'+mark(a.read===read)+' · Your read was “'+reads[a.read]+'”</li>'+
      '<li>'+mark(a.play===play)+' · You chose to '+a.play+'.</li><li>'+mark(a.change===reversal.id)+' · Your assumption was “'+changes[a.change]+'”</li></ul>'+
      '<h3>Count just the hands that bet</h3><p>'+history.label+'. Use that row of your notes. '+CardNotes.hand(d.value)+' beats your pair with a higher kicker. '+CardNotes.hand(d.draw)+' missed its straight. Both groups reached the river equally often. Once Mira bets, '+valueBets+' made hands and '+drawBets+(drawBets===1?' missed draw':' missed draws')+' remain. '+reads[read]+' You win '+drawBets+' ÷ '+(valueBets+drawBets)+' ≈ '+pct(base.chance)+' of showdowns against this betting range.</p>'+
      '<h3>Price your call</h3><p>The final pot is '+d.pot+' + '+d.bet+' + '+d.bet+' = '+base.finalPot+'. You pay '+d.bet+' to see the showdown, so the break-even win rate is '+d.bet+' ÷ '+base.finalPot+' = '+pct(base.breakEven)+'.</p>'+
      '<div class="bar" aria-hidden="true"><b style="width:'+pct(base.chance)+'"></b><i style="left:'+pct(base.breakEven)+'"></i></div><small>Win chance '+pct(base.chance)+' · Mark at '+pct(base.breakEven)+' to break even</small>'+
      '<p class="calc">Call earns ('+drawBets+' ÷ '+(valueBets+drawBets)+') × '+base.finalPot+' − '+d.bet+' ≈ <strong>'+chips(base.ev)+' chips</strong>. Folding earns 0. <strong>'+plays[play]+'</strong> earns more under this read.</p>'+
      '<h3>What would change the decision?</h3><p>'+reversal.text+'</p><details><summary>Check the other assumptions</summary>'+rows.filter(row=>!row.flip).map(row=>'<p>'+row.text+'</p>').join('')+'</details>'+
      '<p>At a live table the frequencies are estimates. This line can fit both a value bet and a bluff. Your decision depends on how often each takes it.</p>'+
      '<div class="actions"><a class="btn main" href="#intermediate/styles">Adapt to playing styles</a><a class="btn" href="#table">Play at the Practice Table</a><button class="btn" data-replay>Try the other hand</button></div>';
  }
  function mount(root,group) {
    document.title='Read an unfamiliar river · Table Study';
    function render(focus=false) {
      const record=load(),d=deals[record.run%2],expected=JSON.stringify(record);
      function change(next) {
        return CourseProgress.withLock(key,()=>{
          if(root.isConnected===false)return;
          if(JSON.stringify(load())===expected) {
            memory=next;
            if(persistent)try {localStorage.setItem(key,JSON.stringify(next));} catch {persistent=false;}
          }
          render(true);
        });
      }
      root.innerHTML='<section class="intro"><a href="#intermediate">Intermediate Hold’em</a><h1 tabindex="-1">Read an unfamiliar river</h1>'+
        '<p>Follow the hand, decide what the river bet tells you, and pick a change that would make you switch plays.</p></section>'+
        '<div class="grid intermediate-grid">'+situation(d,group)+'<section class="panel decision-panel">'+(record.answer?review(d,record.answer):prediction(d))+'</section></div>';
      if(record.answer)root.querySelector('[data-replay]').onclick=()=>change(fresh(record.run+1));
      else root.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const data=new FormData(event.target);
        const answer={read:data.get('read'),play:data.get('play'),change:data.get('change')};
        if(validAnswer(d,answer))return change({...record,answer});
      };
      if(focus)root.querySelector(record.answer?'[data-focus]':'h1').focus();
    }
    render();
  }
  const completedBefore=()=>load().run>0;
  return {mount,completedBefore,status};
})();
