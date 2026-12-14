'use strict';

const OpponentLessons = (() => {
  const key = 'table-study.intermediate.styles.v1';
  const pct = n => (100*n).toFixed(1)+'%';
  const chips = n => (n<0?'−':'+')+Math.abs(n).toFixed(2);
  const cards = CardNotes.hand;
  const first = {kind:'bluff', title:'Will a bluff work?', pot:12, bet:6,
    board:['K♥','9♠','6♦','3♣','2♥'], hero:['8♣','7♣']};
  const second = {kind:'value', title:'Who pays you off?', pot:24, bet:12,
    board:['K♣','8♦','6♠','4♥','2♣'], hero:['K♥','J♦'], worse:['K♦','9♠'], better:['A♣','K♠'], strong:3};
  const third = {kind:'catch', title:'Is the bet a bluff?', pot:16, bet:8,
    board:['Q♥','T♦','7♠','3♦','2♣'], hero:['Q♣','J♣'], worse:['9♣','8♥'], better:['A♦','Q♠']};
  const fourth = {kind:'kicker', title:'Who owns the kicker?', pot:12, bet:6,
    hero:['J♠','7♥'], other:['9♠','8♥'], id:'mira'};
  const steps = [
    {...first,id:'ivo'}, {...first,id:'sol'},
    {...second,id:'sol',weak:5}, {...second,id:'ivo',weak:1},
    {...third,id:'mira',bluffs:2}, {...third,id:'nia',bluffs:4},
    {...fourth,board:['Q♦','K♣','Q♥','K♠','2♣']},
    {...fourth,board:['Q♦','K♣','Q♥','K♠','A♣']},
    {kind:'bluff',title:'A call on the flop',id:'ivo',pot:24,bet:12,called:true,
      board:['J♣','8♦','7♠','2♥','8♣'],hero:['6♥','5♦']},
    {kind:'catch',title:'A bigger bet',id:'nia',pot:20,bet:20,bluffs:3,
      board:['A♦','J♣','8♥','3♠','2♦'],hero:['A♣','9♥'],worse:['T♠','9♣'],better:['A♥','K♠']},
    {kind:'value',title:'A smaller bet',id:'mira',pot:30,bet:10,strong:2,weak:4,
      board:['J♥','9♦','6♣','4♠','2♦'],hero:['J♠','Q♦'],worse:['J♣','8♥'],better:['K♠','J♦']}
  ];
  const guided = 8;
  const labels = {bet:'Bet',check:'Check',call:'Call',fold:'Fold',you:'You',them:'Mira',tie:'Split pot'};
  const options = kind => kind==='catch'?['fold','call']:kind==='kicker'?['you','them','tie']:['check','bet'];
  const topics = {bluff:'Bluffing',value:'Value betting',catch:'Catching bluffs',kicker:'Reading the board'};

  // Replay a legal check-through or flop call to get the same public inputs as
  // the table. Only the public board is substituted for these teaching deals.
  function lookup(d) {
    const game=HeadsUp.create({button:d.first?1:0,rng:()=>0.5});
    if(d.first)game.act({type:'call'});
    game.act({type:'raise',to:6});
    game.act({type:'call'});
    game.act({type:'check'});
    if(d.called){
      game.act({type:'raise',to:6});
      game.act({type:'call'});
    }else game.act({type:'check'});
    for(let i=0;i<(d.first?2:3);i++)game.act({type:'check'});
    const {hand,opponentHand,...view}=game.view(0);
    return RiverForecast.review(d.id,{...view,board:d.board},d.bet);
  }

  function analyze(d) {
    const {pot,bet}=d;
    if(d.kind==='bluff'){
      const forecast=lookup(d);
      const gain=forecast.rate*(pot+bet)-bet;
      return {forecast,gain,answer:gain>0?'bet':'check'};
    }
    if(d.kind==='value'){
      const gain=(d.weak-d.strong)*bet/10;
      return {gain,answer:gain>0?'bet':'check'};
    }
    if(d.kind==='catch'){
      const {ev,breakEven,finalPot}=Poker.callPrice(pot,bet,d.bluffs/10);
      return {gain:ev,breakEven,finalPot,answer:ev>0?'call':'fold'};
    }
    const mine=Poker.best([...d.board,...d.hero]),theirs=Poker.best([...d.board,...d.other]);
    return {mine,theirs,forecast:lookup(d),answer:mine.score===theirs.score?'tie':mine.score>theirs.score?'you':'them'};
  }

  function notes(d,r) {
    const {name}=HeadsUp.profiles[d.id];
    if(d.kind==='bluff'){
      const f=r.forecast;
      return '<small>Practice Table simulations</small><h3>'+pct(f.rate)+' folds</h3><p>For a bet of '+d.bet+' into '+d.pot+', '+
        name+' would fold in '+f.folds.toLocaleString('en-US')+' of '+f.total.toLocaleString('en-US')+
        ' simulations with similar betting and '+f.board.label+'.</p>';
    }
    if(d.kind==='kicker')return '<small>Exposed hand</small><h3>'+HeadsUp.profiles[d.id].name+' holds '+cards(d.other)+'</h3><p>Each player uses the best five cards available. You may use all five community cards.</p>';
    const value=d.kind==='value';
    const weaker=value?d.weak:d.bluffs, better=value?d.strong:10-d.bluffs;
    const row=(n,description,example)=>'<div class="style-count"><b>'+n+'</b><span>'+description+'</span>'+cards(example)+'</div>';
    return '<small>Teaching example · 10 equally likely cases</small><h3>'+(value?'If you bet '+d.bet:'Inside this bet')+'</h3>'+
      row(weaker,value?'Weaker hands call':'Bluffs',d.worse)+row(better,value?'Stronger hands call':'Value bets',d.better)+
      (value?'<p>The other '+(10-weaker-better)+' hands are weaker and fold. Nobody raises.</p>':'')+
      '<p class="note">Cards show examples. The counts are assumptions for this exercise.</p>';
  }

  function question(d) {
    const {name}=HeadsUp.profiles[d.id];
    if(d.kind==='bluff')return ['Check or bluff?',
      'Assume checking earns 0 and your hand loses whenever '+name+' continues. Which action earns more on average under the estimate?',
      'Divide the amount at risk by the pot plus your bet. Compare that target with the estimated fold rate.'];
    if(d.kind==='value')return ['Check or bet for value?',
      'Checking takes you to showdown. Which choice earns more chips on average?',
      'A worse hand that folds gives you the same pot as checking. Count only the extra chips won or lost when called.'];
    if(d.kind==='catch')return ['Call or fold?',
      'You beat every bluff and lose to every value bet. Compare a call with folding.',
      'Divide the call by the final pot including both bets. Compare that price with the fraction of bluffs among the bets.'];
    return ['Who wins at showdown?',
      'Both players have the same two pairs. Which fifth card breaks the tie, if any?',
      'A kicker is the remaining card beside the two pairs. Compare the best kicker each player can use, including the one on the board.'];
  }

  function explain(d,r,practice=false){
    const {name}=HeadsUp.profiles[d.id];
    const {pot,bet}=d;
    if(d.kind==='bluff'){
      const f=r.forecast;
      return '<p>You win '+pot+' on a fold and lose '+bet+' otherwise. The bluff needs '+bet+' ÷ ('+pot+' + '+bet+') ≈ <strong>'+pct(f.breakEven)+' folds</strong> to break even.</p>'+
        '<p class="calc">Average gain = ('+f.folds+' × '+pot+' − '+(f.total-f.folds)+' × '+bet+') ÷ '+f.total+' ≈ <strong>'+chips(r.gain)+' chips</strong>.</p>'+
        '<p>'+(practice?(f.rate>f.breakEven?'The estimated fold rate clears the price of this bluff.':'The estimated fold rate falls short of the price of this bluff.'):
          d.called?'Ivo called earlier. A selective player who stayed can have a stronger range. Recheck the numbers after each action.':
          d.id==='ivo'?'Ivo folds often enough in these simulations. Now keep the bet and cards fixed and change the opponent.':
          'Sol continues more often than Ivo. The same bet needs just as many folds.')+
        ' A real hand may still win when called.</p>';
    }
    if(d.kind==='value')return '<p>'+cards(d.worse)+' pays you an extra '+bet+'. Against '+cards(d.better)+' you lose an extra '+bet+'. A weaker hand that folds would lose at showdown anyway.</p>'+
      '<p class="calc">Betting instead of checking earns<br>('+d.weak+' × '+bet+' − '+d.strong+' × '+bet+') ÷ 10 = <strong>'+chips(r.gain)+' chips</strong> on average.</p>'+
      '<p>The bet gains chips when more calls come from weaker hands than from stronger ones. A high fold rate alone cannot tell you whether to bet for value.</p>';
    if(d.kind==='catch')return '<p>'+cards(d.worse)+(practice?' loses to your pair. ':' missed a straight. ')+cards(d.better)+' beats you with a higher kicker. You win '+d.bluffs+' of 10 calls, or '+(10*d.bluffs)+'%.</p>'+
      '<p class="calc">Call price = '+bet+' ÷ ('+pot+' + '+bet+' + '+bet+') ≈ <strong>'+pct(r.breakEven)+'</strong>.<br>Call value = '+d.bluffs+'/10 × '+r.finalPot+' − '+bet+' = <strong>'+chips(r.gain)+' chips</strong>.</p>'+
      '<p>Folding earns 0 from here. '+name+'’s style is a starting clue. The size and bluff frequency decide this call.</p>';
    if(practice){
      const single=hand=>hand.find(c=>hand.filter(x=>c[0]===x[0]).length===1);
      const mine=single(r.mine.cards),theirs=single(r.theirs.cards);
      const detail=r.answer==='tie'?'The board supplies the best kicker for both hands. Split the pot.':
        (r.answer==='you'?'You win. ':name+' wins. ')+'The two pairs match, so only the higher kicker matters.';
      return '<p>You play '+cards(r.mine.cards)+'. '+name+' plays '+cards(r.theirs.cards)+'.</p>'+
        '<p class="calc">Your kicker '+CardNotes.card(mine)+' · '+name+'’s kicker '+CardNotes.card(theirs)+'</p><p>'+detail+'</p>';
    }
    return '<p>You play '+cards(r.mine.cards)+'. Mira plays '+cards(r.theirs.cards)+'. '+
      (r.answer==='tie'?'The shared ace beats both private kickers. Neither player can improve the board.':'Your jack beats Mira’s nine. Both replace the shared deuce.')+'</p>'+
      '<p>Now hide both hands. After the same checks, Mira’s estimated fold rate against a bet of 6 into 12 is <strong>'+pct(r.forecast.rate)+'</strong> for this board group. '+
      (r.answer==='tie'?'Many hands can share the best five cards here. Even a weak private hand may be worth a call.':'Change only the river to an ace and compare the two kickers.')+'</p>'+
      '<p class="note">The estimate uses simulations across similar boards. It cannot tell you who won this showdown.</p>';
  }

  let memory={at:0,answers:[]}, persistent=true;
  function load(){
    if(!persistent)return memory;
    let raw;
    try {raw=localStorage.getItem(key);} catch {persistent=false;return memory;}
    let saved;
    try {saved=JSON.parse(raw);} catch {}
    if(Number.isInteger(saved?.at) && saved.at>=0 && Array.isArray(saved.answers) &&
       saved.answers.length<=steps.length && saved.at<=saved.answers.length &&
       saved.answers.every((a,i)=>options(steps[i].kind).includes(a))){
      memory={at:saved.at,answers:saved.answers};
    }else memory={at:0,answers:[]};
    return memory;
  }
  function status(){
    const n=load().answers.length;
    return n===steps.length?'complete':n?'resume':'new';
  }

  function contrast(at,r){
    if(at>=guided || at%2===0)return '';
    const prior=steps[at-1],before=analyze(prior);
    const heads=at===7?['Deuce kicker','Ace kicker']:[HeadsUp.profiles[prior.id].name,HeadsUp.profiles[steps[at].id].name];
    const values=[before,r].map(x=>at===7?pct(x.forecast.rate):chips(x.gain));
    const measure=['Average bluff gain','Extra chips vs checking','Average call gain','Estimated folds'][Math.floor(at/2)];
    return '<div class="style-compare"><small>'+measure+'</small><div>'+heads.map((label,i)=>'<span>'+label+' <b>'+values[i]+'</b></span>').join('')+'</div></div>';
  }

  function summary(answers){
    const correct=steps.map((d,i)=>answers[i]===analyze(d).answer);
    const count=xs=>xs.filter(Boolean).length+' of '+xs.length;
    const missed=correct.indexOf(false);
    return '<section class="panel style-results"><h2 tabindex="-1">Your first decisions</h2>'+
      '<p>'+count(correct.slice(0,guided))+' guided and '+count(correct.slice(guided))+' independent decisions matched the assumptions.</p>'+
      '<p>'+(missed===-1?'Try a match. After your first river bet, compare the fold estimate with your bluff price.':'Start with the first decision marked “Revisit”. Compare the action with its price before reading the explanation.')+'</p>'+
      '<div class="actions">'+(missed===-1?'':'<button class="btn main" data-at="'+missed+'">Review first miss</button>')+
      '<a class="btn main" href="#intermediate/adaptive">Adaptive practice</a><a class="btn" href="#table">Play at the Practice Table</a></div>'+
      '<ol class="style-list">'+steps.map((d,i)=>'<li><button class="plain" data-at="'+i+'">'+
        (i+1)+' · '+d.title+' · '+(d.kind==='kicker'?CardNotes.card(d.board[4]):HeadsUp.profiles[d.id].name)+'<b>'+(correct[i]?'Matched':'Revisit')+'</b></button></li>').join('')+'</ol></section>';
  }

  function situation(d,r,group,stamp){
    const {name,style}=HeadsUp.profiles[d.id];
    const history=d.kind==='catch'?name+' bets '+d.bet+' into '+d.pot+'.':d.kind==='value'?name+' checks. You can bet '+d.bet+' into '+d.pot+' or check back.':
      d.first?name+' called from the button. You raised to 6 from the big blind and '+name+' called. Both checked the flop and turn. You act first on the river.':
      'You raised to 6 and '+name+' called. '+(d.called?'You bet 6 on the flop and '+name+' called. You both checked the turn.':'You both checked the flop and turn.')+
      (d.kind==='kicker'?' Both players checked the river.':' '+name+' checks the river. You can bet '+d.bet+' into '+d.pot+' or check back.');
    return '<div><section class="felt"><span class="over">'+stamp+'</span>'+
      '<h2>'+name+' · '+style+'</h2><div class="group">'+group('Board',d.board)+'</div><div class="group">'+group('Your cards',d.hero)+'</div>'+
      '<p>'+history+'</p><section class="prob-study">'+notes(d,r)+'</section></section></div>';
  }

  // Let practice read the graded choices without moving the lesson cursor.
  function attempts(){
    return load().answers.map((answer,i)=>({kind:steps[i].kind,correct:answer===analyze(steps[i]).answer}));
  }

  function mount(root,group){
    document.title='Adapt to playing styles · Table Study';
    function render(focus){
      const state=load(), {at,answers}=state, expected=JSON.stringify(state);
      const done=answers.length===steps.length;
      const d=steps[at];
      const intro='<section class="intro"><span class="over">Intermediate Hold’em · Unit 4</span><h1 tabindex="-1">Adapt to playing styles</h1>'+
        '<p>Play four pairs of river decisions, then try three on your own. Watch what changes when the cards, price or opponent change.</p></section>';
      if(!d)root.innerHTML=intro+summary(answers);
      else{
        const r=analyze(d), picked=answers[at], guidedStep=at<guided;
        const [title,prompt,hint]=question(d);
        const stamp=guidedStep?'Lesson '+(Math.floor(at/2)+1)+' of 4 · '+topics[d.kind]+' · '+(at%2?'Second':'First')+' hand':
          'On your own · '+(at-guided+1)+' of '+(steps.length-guided);
        const feedback=picked?'<p class="feedback" tabindex="-1">You chose <strong>'+labels[picked]+'</strong>. '+
          (picked===r.answer?'Correct.':(d.kind==='kicker'?'Result · '+labels[r.answer]+'.':labels[r.answer]+' earns more under these assumptions.'))+
          '</p>'+explain(d,r)+contrast(at,r)+'<div class="actions">'+
          (at+1<steps.length?'<button class="btn main" data-at="'+(at+1)+'">'+
            (at===guided-1?'Try three on your own':guidedStep&&at%2?'Next lesson':'Next hand')+'</button>':'')+
          (done?'<button class="btn" data-at="'+steps.length+'">See results</button>':'')+'</div>':
          '<div class="actions">'+options(d.kind).map(a=>'<button class="btn" data-choice="'+a+'">'+labels[a]+
            (a==='bet'||a==='call'?' '+d.bet:'')+'</button>').join('')+'</div>'+
          (guidedStep?'<details><summary>How do I decide?</summary><p>'+hint+'</p></details>':'');
        root.innerHTML=intro+'<div class="grid intermediate-grid style-study">'+situation(d,r,group,stamp)+
          '<section class="panel decision-panel"><span class="over">Decision '+(at+1)+' of '+steps.length+'</span><h2>'+title+'</h2><p>'+prompt+'</p>'+feedback+
          (at?'<button class="plain style-prev" data-at="'+(at-1)+'">Previous hand</button>':'')+
          (!persistent?'<p class="note">Progress is available in this tab until reload.</p>':'')+'</section></div>';
      }
      root.innerHTML+='<p class="gameLinks"><a href="#intermediate">Intermediate Hold’em</a> · <a href="#table">Return to the table</a></p>';
      root.onclick=event=>{
        const b=event.target.closest('button');
        if(!b)return;
        const choice=b.dataset.choice, target=Number(b.dataset.at);
        const pick=d && at===answers.length && options(d.kind).includes(choice);
        if(!pick && !(Number.isInteger(target)&&target>=0&&target<=answers.length))return;
        // Accept only live controls. A later route change must not cancel a queued save.
        if(root.isConnected===false)return;
        return CourseProgress.withLock(key,()=>{
          if(JSON.stringify(load())===expected){
            memory=pick?{at,answers:[...answers,choice]}:{at:target,answers};
            if(persistent)try {localStorage.setItem(key,JSON.stringify(memory));}catch{persistent=false;}
            if(pick&&typeof SkillReview!=='undefined')SkillReview.sync(true);
          }
          if(root.isConnected!==false)render(pick?'.feedback':'h1');
        });
      };
      if(focus)(root.querySelector(focus)||root.querySelector('h1')).focus();
    }
    render();
  }
  function evidence(seen){
    const {answers}=load(),events=[];
    for(let i=seen;i<answers.length;i++){
      const d=steps[i];
      events.push({kind:d.kind,mark:answers[i]!==analyze(d).answer?'miss':i<guided?'guided':'clear'});
    }
    return {events,cursor:answers.length};
  }
  return {steps,analyze,mount,status,attempts,topics,options,labels,question,explain,situation,evidence};
})();
