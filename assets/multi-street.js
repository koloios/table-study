'use strict';

const MultiStreet = (() => {
  const key='table-study.multi-street.v1';
  const {card,hand}=CardNotes;
  const pct=x=>(100*x).toFixed(1)+'%';
  const chips=x=>(x<0?'−':'+')+Math.abs(x).toFixed(2);
  const play=ev=>ev>0?'call':'fold';
  const title='From flop to river';
  const hands=[
    {name:'Mira',hero:['K♣','Q♠'],board:['K♦','8♥','3♥'],range:[['A♠','K♠'],['J♥','T♥']],
      rates:[4,1],pot:16,bet:4,jam:12,example:'Q♦'},
    {name:'Ivo',hero:['Q♥','J♥'],board:['T♥','6♥','3♣'],range:[['T♠','T♣'],['A♥','9♥']],
      rates:[3,1],pot:20,bet:4,jam:10,example:'8♠'},
    {name:'Nia',hero:['8♠','7♠'],board:['K♦','6♥','5♣'],range:[['K♠','K♣'],['A♠','K♥']],
      rates:[1,3],pot:12,bet:14,jam:20,example:'2♦'}
  ];
  // The selected runout illustrates a decision. It never enters the model.
  const examples=[
    {turn:'2♣',river:'4♦',seat:1,why:'A quiet turn left your pair ahead of the heart draw. The all-in made the stronger king four times as likely as that draw.'},
    {turn:'9♥',river:'6♣',seat:0,why:'You made a flush. The nine of hearts on the board also rules out the only higher flush in this range. The set can still improve.'},
    {turn:'8♦',river:'9♣',seat:1,why:'You paired your eight. Against one pair you can also win with an eight or a seven. The all-in gives that holding three times the weight of the set.'}
  ];

  // Equal priors, 45 turns per holding and four equally likely action slots.
  // Group by visible turn BEFORE deciding whether to call. The player can
  // see the shove but cannot choose separately against each hidden hand.
  function analyze(d){
    const pot=d.pot+2*d.bet, finalPot=pot+2*d.jam;
    const turns=new Map(Poker.deck.filter(c=>![...d.hero,...d.board].includes(c)).map(c=>[c,{card:c,rows:[]}]));
    for(const [i,opp] of d.range.entries()){
      const available=[...turns.keys()].filter(c=>!opp.includes(c));
      const rows=available.map(c=>{
        const row={i,opp,rate:d.rates[i],wins:[],ties:[]};
        turns.get(c).rows.push(row);
        return row;
      });
      // Both orders give the same showdown, but different turn decisions.
      for(let a=0;a<available.length;a++)for(let b=a+1;b<available.length;b++){
        const board=[...d.board,available[a],available[b]];
        const delta=Poker.best([...d.hero,...board]).score-Poker.best([...opp,...board]).score;
        if(delta<0)continue;
        const outcome=delta?'wins':'ties';
        rows[a][outcome].push(available[b]);
        rows[b][outcome].push(available[a]);
      }
    }
    let free=0,paid=0,always=0,slots=0;
    for(const t of turns.values()){
      let weight=0,share=0;
      for(const row of t.rows){
        slots+=4;
        row.equity=(row.wins.length+row.ties.length/2)/44;
        weight+=row.rate;
        share+=row.rate*row.equity;
        free+=(4-row.rate)*pot*row.equity;
      }
      t.weight=weight;
      t.equity=share/weight;
      t.read=String(t.rows.reduce((best,r)=>r.rate>best.rate?r:best).i);
      t.uniform=t.rows.reduce((s,row)=>s+row.equity,0)/t.rows.length;
      Object.assign(t,Poker.callPrice(pot,d.jam,t.equity));
      t.play=play(t.ev);
      paid+=weight*Math.max(0,t.ev);
      always+=weight*t.ev;
    }
    const ev=(free+paid)/slots-d.bet;
    return {pot,finalPot,turns,slots,free:free/slots,paid:paid/slots,ev,play:play(ev),always:(free+always)/slots-d.bet};
  }
  const cache=new Map();
  function model(i){
    if(!cache.has(i))cache.set(i,analyze(hands[i]));
    return cache.get(i);
  }
  const fresh=()=>({at:0,answers:[]});
  const moves=['call','fold'];
  const prices=['both','final','faced'];
  const reads=['0','1','equal'];
  function validPick(step,a){
    if(!moves.includes(a?.play))return false;
    if(step===1)return prices.includes(a.price);
    if(step===2)return reads.includes(a.read);
    return step===0;
  }
  function valid(s){
    if(!Number.isInteger(s?.at)||s.at<0||s.at>12||!Array.isArray(s.answers))return false;
    const done=s.at-Math.floor(s.at/4);
    // Keep the committed range read even if the tab closes before the call.
    if(s.read!==undefined&&(!reads.includes(s.read)||s.at%4!==2||s.answers.length!==done))return false;
    return (s.answers.length===done||(s.at%4<3&&s.at<12&&s.answers.length===done+1))&&
      s.answers.every((a,i)=>validPick(i%3,a));
  }
  let memory=fresh(),persistent=true;
  function load(){
    if(!persistent)return memory;
    let raw,s;
    try{raw=localStorage.getItem(key);}catch{persistent=false;return memory;}
    try{s=JSON.parse(raw);}catch{}
    memory=valid(s)?s:fresh();
    return memory;
  }
  function status(){
    const s=load();
    return s.at===12?'complete':s.answers.length?'resume':'new';
  }
  const response=(d,step,action)=>action==='call'?'Call '+(step?d.jam:d.bet):'Fold';
  const priceOptions=(d,m)=>({both:pct(d.jam/(m.finalPot+2*d.bet)),final:pct(d.jam/m.finalPot),faced:pct(d.jam/(m.pot+d.jam))});
  const readLabel=(d,id)=>id==='equal'?'Equally likely':hand(d.range[Number(id)]);
  function score(i,answers){
    const d=hands[i],m=model(i),t=m.turns.get(examples[i].turn),plan=m.turns.get(d.example);
    const [flop,before,turn]=answers;
    return [flop.play===m.play,before.price==='final',before.play===plan.play,turn.read===t.read,turn.play===t.play];
  }
  function rangeNote(d,t){
    const rows=d.range.map((opp,i)=>{
      const row=t?.rows.find(r=>r.i===i);
      const rate=d.rates[i];
      const marks=Array.from({length:4},(_,k)=>'<i class="'+(k<rate?'filled':'')+'"></i>').join('');
      return '<div class="holding-row">'+hand(opp)+'<div>All-in '+rate+' of 4<span class="weight-marks" aria-hidden="true">'+marks+'</span></div>'+
        (!t?'':row?'<b>'+row.wins.length+' wins'+(row.ties.length?' · '+row.ties.length+' splits':'')+'</b>':'<b>Blocked</b>')+'</div>';
    }).join('');
    return '<section class="prob-study"><small>Practice assumptions · Two possible hands</small>'+
      '<p>Both start equally likely after the flop bet. On every legal turn, '+d.name+' goes all-in at these rates and checks otherwise.</p>'+
      rows+(t?'<p>Counts show your wins out of 44 rivers for each possible hand. A split returns half the pot.</p>':'')+'</section>';
  }
  function felt(i,step,answers,group,read){
    const d=hands[i],m=model(i),x=examples[i];
    const board=[...d.board,...(step>=2?[x.turn]:[]),...(step===3?[x.river]:[])];
    const replay=answers[0]?.play==='fold'||(step===3&&answers[2]?.play==='fold');
    const heading=[d.name+' bets '+d.bet,'Plan before the turn',d.name+' goes all-in','River example'][step];
    const story=[
      'You raised to '+d.pot/2+' on the button. '+d.name+' called from the big blind and now bets '+d.bet+' into '+d.pot+'. You each started the flop with '+(d.bet+d.jam)+' chips behind.',
      'A call makes the pot '+d.pot+' + '+d.bet+' + '+d.bet+' = '+m.pot+'. Both players have '+d.jam+' left.',
      d.name+' bets the last '+d.jam+' into '+m.pot+'. You have '+d.jam+' left. Calling takes you to showdown.',
      'With both bets called, the pot is '+m.finalPot+'.'
    ][step];
    return '<div><section class="felt line-felt"><span class="over">'+(step&&replay?'Call replay · ':'')+['Flop','Flop','Turn','Showdown'][step]+'</span>'+
      '<h2>'+heading+'</h2><div class="group">'+group('Board',board)+'</div><div class="group draw-hands">'+group('Your cards',d.hero)+
      (step===3?group(d.name+'’s cards',d.range[x.seat]):'')+'</div><p>'+story+'</p>'+
      (step===3?showdown(d,x,board,replay):rangeNote(d,step===2&&(read!==undefined||answers[2])?m.turns.get(x.turn):null))+'</section></div>';
  }
  function showdown(d,x,board,replay){
    const mine=Poker.best([...d.hero,...board]),other=Poker.best([...d.range[x.seat],...board]);
    const result=mine.score===other.score?'Split pot':mine.score>other.score?
      (replay?'You would have won':'You win'):(d.name+(replay?' would have won':' wins'));
    return '<section class="prob-study"><small>One possible outcome</small><h3>'+result+'</h3><p>You · '+mine.category+'</p>'+hand(mine.cards)+
      '<p>'+d.name+' · '+other.category+'</p>'+hand(other.cards)+'</section>';
  }
  function choices(name,legend,options){
    return '<fieldset><legend>'+legend+'</legend>'+options.map(([value,text])=>
      '<label><input type="radio" name="'+name+'" value="'+value+'" required> '+text+'</label>').join('')+'</fieldset>';
  }
  function question(i,step,a,read){
    const d=hands[i],m=model(i),plan=m.turns.get(d.example);
    const price=priceOptions(d,m);
    const inputs=moves.map(v=>[v,response(d,step,v)]);
    if(step===0)return '<h2>Is the flop call worth it?</h2>'+
      '<p>Compare calling with folding. If '+d.name+' checks the turn, assume both players check through to showdown. Against an all-in, take the better of calling and folding for that turn.</p>'+
      '<div class="line-cost"><strong>Average chips returned per flop call</strong>'+
      '<div><span>From checked turns</span><b>'+m.free.toFixed(3)+'</b></div>'+
      '<div><span>From all-ins, after any turn cost</span><b>'+m.paid.toFixed(3)+'</b></div></div>'+
      '<p>Both amounts already include how often each path happens. Add them, then subtract the '+d.bet+' you pay now. Folding earns 0.</p>'+
      '<div class="actions">'+inputs.map(([value,text])=>'<button class="btn" data-flop="'+value+'">'+text+'</button>').join('')+'</div>';
    const folded=a[0].play==='fold';
    const prefix=folded?'<p class="note">Your fold stands. Study the call as a separate replay.</p>':'';
    if(step===1)return '<h2>Set your call price</h2>'+prefix+
      '<p>Suppose the turn is '+card(d.example)+' and '+d.name+' goes all-in for '+d.jam+'. Your estimated share against that bet is <strong>'+pct(plan.equity)+'</strong>.</p>'+
      '<form class="intermediate-fields">'+choices('price','What share would you need to break even?',prices.slice(i).concat(prices.slice(0,i)).map(k=>[k,price[k]]))+
      choices('play','Your plan on '+card(d.example),inputs)+
      '<button class="btn main">Commit my plan</button></form>';
    const t=m.turns.get(examples[i].turn);
    const change='<p>On '+card(d.example)+' you planned to '+a[1].play+'. The turn is '+card(t.card)+'. Your call needs '+price.final+'.</p>';
    if(read===undefined)return '<h2>Update your read</h2>'+prefix+change+
      '<form class="intermediate-fields">'+choices('read','Which hand is more likely after this bet?',reads.map(v=>[v,readLabel(d,v)]))+
      '<button class="btn main">Commit my read</button></form>'+
      '<details><summary>What should I check first?</summary><p>Look for a card that is already on the board. Then compare how often each remaining hand goes all-in.</p></details>';
    return '<h2>Does the plan still fit?</h2>'+prefix+change+
      '<p class="feedback" tabindex="-1">Your read · '+readLabel(d,read)+' · '+(read===t.read?'Correct':'Revisit')+'<br>'+rangeUpdate(d,t)+'</p>'+
      '<form class="intermediate-fields">'+choices('play','What earns more from here?',inputs)+
      '<button class="btn main">Commit my decision</button></form>'+
      '<details><summary>How do I weight the hands?</summary><p>Multiply each remaining win count by its all-in frequency. Divide the sum by 44 times the sum of those frequencies.</p></details>';
  }
  function flopMath(d,m){
    return '<p class="calc">('+m.free.toFixed(3)+' + '+m.paid.toFixed(3)+') − '+d.bet+' ≈ <strong>'+chips(m.ev)+' chips</strong> per call.</p>'+
      '<p>Folding earns 0. '+(m.ev>0?'Calling pays for the chance to see the turn.':'Even good turn decisions cannot recover the price of this call.')+'</p>'+
      '<details><summary>Where do those averages come from?</summary>'+
      '<p>For each possible hand, seven cards are known. For each of 45 turns, picture four repeats. An all-in rate of 1 in 4 means one bet and three checks. That gives 2 × 45 × 4 = '+m.slots+' cases.</p>'+
      '<p>After checks, count your average share of '+m.pot+' across 44 rivers. Against an all-in, group both possible hands for the turn you can see. Count the better return from calling or folding. Divide each path’s total by all '+m.slots+' cases.</p>'+
      '<p class="calc">Checked turns contribute '+(m.free*m.slots).toFixed(2)+' ÷ '+m.slots+' ≈ '+m.free.toFixed(3)+
      '<br>All-ins contribute '+(m.paid*m.slots).toFixed(2)+' ÷ '+m.slots+' ≈ '+m.paid.toFixed(3)+'</p>'+
      '<p>Always calling the all-in would give '+chips(m.always)+' chips per flop call. Choosing separately on each turn gives '+chips(m.ev)+'.</p></details>';
  }
  function rangeUpdate(d,t){
    const blocked=d.range.find(opp=>opp.includes(t.card));
    return blocked?hand(blocked)+' is impossible because '+card(t.card)+' is on the board. Only '+hand(t.rows[0].opp)+' remains.':
      t.rows.map(r=>hand(r.opp)+' accounts for '+r.rate+' of '+t.weight+' all-ins').join('. ')+'.';
  }
  function turnMath(d,m,t){
    const win=r=>r.ties.length?'('+r.wins.length+' + '+r.ties.length+' ÷ 2)':String(r.wins.length);
    const terms=t.rows.map(r=>r.rate+' × '+win(r)).join(' + ');
    const c=t.rows.length===1?win(t.rows[0])+' ÷ 44':'('+terms+') ÷ ('+t.weight+' × 44)';
    const weights=t.rows.length>1&&Math.abs(t.uniform-t.equity)>1e-9?'<p>With equal weights you would have '+pct(t.uniform)+'. The betting frequencies change that to '+pct(t.equity)+'.</p>':'';
    return '<p>'+rangeUpdate(d,t)+'</p><p class="calc">Your share = '+c+' ≈ <strong>'+pct(t.equity)+'</strong><br>'+
      'Call needs '+d.jam+' ÷ '+m.finalPot+' ≈ <strong>'+pct(t.breakEven)+'</strong></p>'+
      '<div class="bar" aria-hidden="true"><b style="width:'+pct(t.equity)+'"></b><i style="left:'+pct(t.breakEven)+'"></i></div>'+
      '<small>Your share in green · Mark at the call price</small>'+weights+
      '<p>Calling earns your share of '+m.finalPot+' minus '+d.jam+', or <strong>'+chips(t.ev)+' chips</strong> on average. Folding earns 0.</p>';
  }
  function feedback(i,step,a){
    const d=hands[i],m=model(i),plan=m.turns.get(d.example),t=m.turns.get(examples[i].turn);
    const price=priceOptions(d,m);
    const mark=ok=>ok?'Correct':'Revisit';
    const pick=a[step],chosen=response(d,step,pick.play);
    let text,math,next;
    if(step===0){
      text='You chose '+chosen+'. '+mark(pick.play===m.play)+' · '+response(d,step,m.play)+' earns more.';
      math=flopMath(d,m);
      next=pick.play==='fold'?'Study the call':'Plan the turn';
    }else if(step===1){
      text='You chose '+price[pick.price]+' and '+chosen+'. '+mark(pick.price==='final'&&pick.play===plan.play)+' · '+price.final+' and '+response(d,1,plan.play)+'.';
      math='<p>You only owe the new bet. The flop call is already in the pot.</p>'+
        '<p class="calc">Final pot = '+m.pot+' + '+d.jam+' + '+d.jam+' = '+m.finalPot+'<br>Call needs '+d.jam+' ÷ '+m.finalPot+' ≈ '+price.final+'</p>'+
        '<p>On the example turn '+card(d.example)+', your share of '+pct(plan.equity)+' is '+(plan.ev>0?'above':'below')+' the price. Keep the price in mind as the card changes.</p>'+
        '<details><summary>How did we estimate your share?</summary>'+
        plan.rows.map(r=>'<p>Against '+hand(r.opp)+' you win '+r.wins.length+' of 44 rivers.</p>').join('')+
        turnMath(d,m,plan)+'</details>';
      next='Reveal the turn';
    }else{
      text='Your read · '+readLabel(d,pick.read)+' · '+mark(pick.read===t.read)+'<br>Your play · '+chosen+' · '+mark(pick.play===t.play);
      math='<p>'+examples[i].why+'</p>'+turnMath(d,m,t)+'<p><strong>'+response(d,2,t.play)+'</strong> earns more on this turn.</p>';
      next=a[0].play==='fold'||a[2].play==='fold'?'Explore the river':'See the river';
    }
    return '<h2>Review the '+['flop','plan','turn'][step]+'</h2><p class="feedback" tabindex="-1">'+text+'</p>'+math+
      '<div class="actions"><button class="btn main" data-next>'+next+'</button></div>';
  }

  const skills=['Flop decision','Call price','Plan','Range update','Turn decision'];
  function recap(i,a,group,browsing){
    const d=hands[i],m=model(i),x=examples[i],t=m.turns.get(x.turn),plan=m.turns.get(d.example);
    const marks=score(i,a);
    const fold=a[0].play==='fold'?'flop':a[2].play==='fold'?'turn':'';
    const note=(fold?'You folded on the '+fold+'. This is a replay. ':'')+[
      'The draw missed, but calling would lose '+Math.abs(t.ev).toFixed(2)+' chips on average against the whole betting range.',
      'The river gave Ivo a full house. Calling still earns '+t.ev.toFixed(2)+' chips on average across all 44 rivers.',
      'The straight came in. Seeing it cost too much on the flop, even though the turn call alone was profitable.'
    ][i];
    const price=priceOptions(d,m);
    const yours=[response(d,0,a[0].play),price[a[1].price],response(d,1,a[1].play),readLabel(d,a[2].read),response(d,2,a[2].play)];
    const best=[response(d,0,m.play),price.final,response(d,1,plan.play),readLabel(d,t.read),response(d,2,t.play)];
    const labels=['Flop',skills[1],card(d.example)+' plan','Read on '+card(x.turn),card(x.turn)+' play'];
    return '<div class="grid intermediate-grid style-study">'+felt(i,3,a,group)+
      '<section class="panel"><h2>How your plan changed</h2><p>'+note+'</p>'+
      '<table class="session-compare line-review"><caption>First decisions · '+marks.filter(Boolean).length+' of 5 matched</caption>'+
      '<thead><tr><th>Step</th><th>You</th><th>At decision</th></tr></thead><tbody>'+
      labels.map((label,k)=>'<tr><th scope="row">'+label+'</th><td>'+yours[k]+'</td><td>'+best[k]+'</td></tr>').join('')+
      '</tbody></table><p>At the same '+price.final+' price, your share moved from '+pct(plan.equity)+' on '+card(d.example)+' to '+pct(t.equity)+' on '+card(x.turn)+'.</p>'+
      '<p>'+x.why+'</p><details><summary>Revisit the flop calculation</summary>'+flopMath(d,m)+'</details>'+
      '<details class="line-explore"><summary>Compare other turns</summary><p>Keep the flop and all-in size fixed. Change only the turn.</p>'+
      '<label>Turn card <select>'+[...m.turns.keys()].map(c=>'<option value="'+c+'"'+(c===x.turn?' selected':'')+'>'+CardNotes.name(c)+'</option>').join('')+'</select></label>'+
      '<div data-math aria-live="polite"></div></details>'+
      '<div class="actions"><button class="btn main" '+(browsing?'data-back':'data-next')+'>'+
        (browsing?'Back to results':i===2?'See results':'Next hand')+'</button></div></section></div>';
  }
  function bindTurns(root,i){
    const select=root.querySelector('.line-explore select');
    const m=model(i),d=hands[i];
    function show(){
      const t=m.turns.get(select.value);
      const details=t.rows.map(r=>'<p>'+hand(r.opp)+' · '+r.wins.length+' wins, '+r.ties.length+' splits out of 44</p>'+
        (r.wins.length?'<div class="draw-cards">'+hand(r.wins)+'</div>':'')+
        (r.ties.length?'<div class="draw-cards">Splits '+hand(r.ties)+'</div>':'')).join('');
      root.querySelector('[data-math]').innerHTML='<h3>'+card(t.card)+' · '+response(d,2,t.play)+'</h3>'+
        turnMath(d,m,t)+'<details><summary>Inspect the river counts</summary>'+details+'</details>';
    }
    select.onchange=show;
    show();
  }
  function results(s){
    const grades=hands.map((_,i)=>score(i,s.answers.slice(i*3,i*3+3)));
    const counts=skills.map((_,k)=>grades.filter(g=>g[k]).length);
    const first=counts.indexOf(Math.min(...counts));
    const retry=grades.findIndex(g=>!g[first]);
    return '<section class="panel style-results"><h2>Your three hands</h2>'+
      '<p>Each hand records five first decisions. The river card does not affect your score.</p>'+
      '<ul class="style-list">'+skills.map((name,k)=>'<li class="row"><span>'+name+'</span><b>'+counts[k]+' of 3</b></li>').join('')+'</ul>'+
      '<h3>'+(retry<0?'All five skills matched':'Revisit '+skills[first].toLowerCase()+' in hand '+(retry+1))+'</h3>'+
      '<p>'+(retry<0?'Try a different turn in any review and predict the play before you change the card.':
        ['Compare both future paths with the cost of calling now.','Divide the new bet by the pot after both players pay.','Compare the example share with the price you calculated.','Rule out impossible holdings before using the all-in frequencies.','Use the new card and the betting range to update your share.'][first])+'</p>'+
      '<div class="actions">'+hands.map((d,i)=>'<button class="btn'+(i===retry?' main':'')+'" data-review="'+i+'">Hand '+(i+1)+' · '+d.name+'</button>').join('')+'</div>'+
      '<div class="actions"><a class="btn main" href="#intermediate/adaptive">River practice</a><a class="btn" href="#intermediate/review">Your review</a></div></section>';
  }
  function mount(root,group){
    document.title=title+' · Table Study';
    function render(review,focus=false){
      const s=load(),expected=JSON.stringify(s);
      const browsing=s.at===12&&Number.isInteger(review)&&review>=0&&review<3;
      const done=s.at===12&&!browsing;
      const i=browsing?review:Math.floor(s.at/4),step=browsing?3:s.at%4;
      const a=s.answers.slice(i*3,i*3+3);
      const answered=step<3&&a.length>step;
      const page=done?results(s):step===3?recap(i,a,group,browsing):
        '<div class="grid intermediate-grid style-study">'+felt(i,step,a,group,s.read)+
        '<section class="panel decision-panel"><span class="over">'+['Flop decision','Your plan','Turn decision'][step]+'</span>'+
        (answered?feedback(i,step,a):question(i,step,a,s.read))+'</section></div>';
      root.innerHTML='<section class="intro"><span class="over">Hold’em · '+(done?'Session review':'Hand '+(i+1)+' of 3')+'</span>'+
        '<h1 tabindex="-1">'+title+'</h1>'+(done?'':'<ol class="line-steps">'+['Flop','Plan','Turn','Review'].map((label,j)=>
          '<li'+(j===step?' aria-current="step"':'')+'>'+label+'</li>').join('')+'</ol>')+'</section>'+page+
        (!persistent?'<p class="note">Progress lasts in this tab until you reload.</p>':'')+
        '<p class="gameLinks"><a href="#intermediate/draws">Flop and turn practice</a> · <a href="#table">Return to the table</a></p>';
      if(step===3)bindTurns(root,i);
      function advance(pick){
        if(s.at===12)return;
        const pending=!answered&&step<3;
        const reading=pending&&step===2&&s.read===undefined;
        if(reading){
          if(!reads.includes(pick?.read))return;
        }else if(pending){
          if(step===2)pick={read:s.read,play:pick?.play};
          if(!validPick(step,pick))return;
        }else if(pick!==undefined)return;
        // Accept only live controls. A later route change must not cancel a queued save.
        if(root.isConnected===false)return;
        return CourseProgress.withLock(key,()=>{
          if(JSON.stringify(load())===expected){
            memory=reading?{...s,read:pick.read}:pending?{at:s.at,answers:[...s.answers,pick]}:{...s,at:s.at+1};
            if(persistent)try{localStorage.setItem(key,JSON.stringify(memory));}catch{persistent=false;}
            if(step===2&&pending&&!reading&&typeof SkillReview!=='undefined')SkillReview.sync(true);
          }
          if(root.isConnected!==false)render(null,true);
        });
      }
      root.onclick=e=>{
        const b=e.target.closest('button');
        if(!b)return;
        if(b.hasAttribute('data-review')&&done)render(Number(b.dataset.review),true);
        else if(b.hasAttribute('data-back')&&browsing)render(null,true);
        else if(b.hasAttribute('data-next'))advance();
        else if(b.dataset.flop&&step===0)advance({play:b.dataset.flop});
      };
      root.onsubmit=e=>{
        e.preventDefault();
        if(step===1||step===2)advance(Object.fromEntries(new FormData(e.target)));
      };
      if(focus)(root.querySelector('.feedback')||root.querySelector('h1')).focus();
    }
    render();
  }
  // Each review spot is separate from the three authored walkthroughs.
  // The same two-holding model supplies the odds and the explanations.
  const reviewTopics={continue:'Facing a flop bet',price:'Call price',plan:'Planning a turn',range:'Updating a range',weighted:'Weighted turn call'};
  const reviewKinds=Object.keys(reviewTopics);
  const spots=[
    ['Q♣J♠','Q♦7♥2♥','A♠Q♠','T♥9♥',[4,1],16,4,12,'3♣'],
    ['9♠8♠','A♦7♥6♣','A♠A♣','K♠A♥',[1,3],12,14,20,'9♦'],
    ['A♥8♥','Q♥6♥3♣','Q♠Q♣','K♥J♥',[3,1],20,4,10,'J♥'],
    ['J♦T♣','9♠7♦2♥','K♦K♣','9♦9♣',[2,4],16,12,12,'4♥'],
    ['K♠J♠','T♠5♠2♦','T♣T♥','A♠Q♠',[1,3],12,6,12,'T♣'],
    ['A♦Q♣','A♣9♣4♥','K♣J♣','A♥K♠',[3,2],18,6,10,'5♦'],
    ['8♦7♠','K♣9♠6♥','A♠K♥','K♦K♠',[4,1],24,8,18,'5♣'],
    ['J♥T♥','8♥5♥2♣','8♠8♦','A♥K♥',[4,2],14,10,14,'3♠']
  ];
  const reviewCache=new Map();
  function reviewDeal(kind,n){
    const [hero,board,one,two,rates,pot,bet,jam,turn]=spots[n%spots.length];
    const cards=s=>s.match(/../gu);
    return {kind,n,hero:cards(hero),board:cards(board),range:[cards(one),cards(two)],rates,pot,bet,jam,turn,
      name:['Mira','Nia','Ivo','Sol'][n%4]};
  }
  function reviewAnalysis(d){
    if(!reviewCache.has(d.n))reviewCache.set(d.n,analyze(d));
    const m=reviewCache.get(d.n),t=m.turns.get(d.turn);
    const answer={continue:m.play,price:'final',plan:t.play,range:t.read,weighted:t.play}[d.kind];
    return {m,t,answer};
  }
  function reviewScene(d,{m,t},group,stamp){
    const onTurn=['range','weighted'].includes(d.kind);
    const story=d.kind==='continue'?d.name+' bets '+d.bet+' into '+d.pot+'. You each started the flop with '+(d.bet+d.jam)+' chips behind.':
      'You called '+d.bet+' into '+d.pot+' on the flop. The pot is now '+m.pot+'. '+(onTurn?d.name+' goes all-in for '+d.jam+'.':'Each player has '+d.jam+' left.');
    return '<div><section class="felt line-felt"><span class="over">'+stamp+'</span><h2>'+d.name+' · '+(onTurn?'Turn':'Flop')+'</h2>'+
      '<div class="group">'+group('Board',onTurn?[...d.board,d.turn]:d.board)+'</div><div class="group">'+group('Your cards',d.hero)+'</div><p>'+story+'</p>'+
      (d.kind==='price'?'':rangeNote(d,d.kind==='weighted'?t:null))+'</section></div>';
  }
  function reviewQuestion(d){
    const {m,t}=reviewAnalysis(d);
    if(d.kind==='continue')return ['Is the flop call worth it?',
      'Checked turns go to showdown. They contribute '+m.free.toFixed(3)+' chips per flop call. Taking the better play against each all-in contributes another '+m.paid.toFixed(3)+' after turn costs. Which action earns more now?',
      'The two amounts already include their frequencies. Add them and subtract the flop call. Folding earns 0.'];
    if(d.kind==='price')return ['What share do you need?',
      'If '+d.name+' bets the last '+d.jam+' on the turn, what share of the final pot makes a call break even?',
      'Only the new bet remains to be paid. Add both players’ turn bets to the current pot.'];
    if(d.kind==='plan')return ['Plan for '+card(d.turn),
      'Suppose '+card(d.turn)+' comes next and '+d.name+' bets the last '+d.jam+'. Your estimated share is '+pct(t.equity)+'. What is your plan?',
      'Compare your share with the cost divided by the pot after calling.'];
    if(d.kind==='range')return ['Update your read',
      'Which holding is more likely after this turn and all-in?',
      'Remove any hand that uses a card on the board. Then compare all-in frequencies.'];
    return ['Call or fold?','Use the new turn and the all-in frequencies. What earns more now?',
      'Weight each possible hand’s win count by how often it bets. Compare your share with the cost divided by the final pot.'];
  }
  const reviewLesson={
    topics:reviewTopics,deal:reviewDeal,analyze:reviewAnalysis,situation:reviewScene,question:reviewQuestion,
    options:d=>d.kind==='price'?prices.slice(d.n%3).concat(prices.slice(0,d.n%3)):d.kind==='range'?reads:moves,
    label(d,v){
      if(d.kind==='price')return priceOptions(d,reviewAnalysis(d).m)[v];
      if(d.kind==='range')return readLabel(d,v);
      return response(d,d.kind==='continue'?0:2,v);
    },
    explain(d,{m,t}){
      if(d.kind==='continue')return flopMath(d,m);
      if(d.kind==='range')return '<p>'+rangeUpdate(d,t)+'</p>';
      if(d.kind==='price')return '<p>Both turn bets enter the final pot. The flop call is already in the pot.</p>'+
        '<p class="calc">Final pot = '+m.pot+' + '+d.jam+' + '+d.jam+' = '+m.finalPot+
        '<br>Call needs '+d.jam+' ÷ '+m.finalPot+' ≈ '+pct(t.breakEven)+'</p>';
      return (d.kind==='plan'?'<p>On '+card(d.turn)+' the possible hands give these river counts.</p>'+
        t.rows.map(r=>'<p>'+hand(r.opp)+' · '+r.wins.length+' wins and '+r.ties.length+' splits of 44</p>').join(''):'')+turnMath(d,m,t);
    }
  };
  function evidence(seen){
    const s=load(),events=[];
    const finished=Math.floor(s.answers.length/3);
    for(let i=seen;i<finished;i++){
      score(i,s.answers.slice(i*3,i*3+3)).forEach((ok,j)=>events.push({kind:reviewKinds[j],mark:ok?'clear':'miss'}));
    }
    return {events,cursor:finished};
  }
  return {mount,status,analyze,hands,examples,valid,score,reviewLesson,evidence};
})();
