'use strict';

const MixedRiver = (() => {
  const key = 'table-study.intermediate.mixed-river.v1';
  const defending = {
    board:['K♣','J♥','7♠','4♦','2♣'], hero:['9♠','9♦'], pot:32,
    hands:[['K♥','Q♠'],['J♠','T♠'],['7♣','7♦'],['A♦','Q♦']]
  };
  const betting = {
    board:['Q♥','9♣','6♠','4♦','2♣'], hero:['Q♠','J♦'], pot:32, small:8, large:24,
    hands:[['Q♦','A♠'],['Q♣','T♦'],['9♠','8♥'],['9♥','7♥']]
  };
  const reads = {
    bet:'I face a bet. Compare my hand with the hands Mira bets.',
    check:'I can set the price. Start with the hands Mira checks, then see which call each size.',
    random:'Use every possible pair of unseen cards with equal weight.'
  };
  const names = {fold:'Fold',call:'Call',check:'Check back',small:'Bet 8',large:'Bet 24'};
  const signed = n => n > 0 ? '+' + n : String(n).replace('-', '−');
  function average(rows) {
    const terms=rows.map(({chips},i)=>i===0 ? String(chips).replace('-','−') :
      (chips<0?' − ':' + ')+Math.abs(chips));
    return '('+terms.join('')+') ÷ '+rows.length;
  }
  function spot(index, replay) {
    const changed = (index >= 2) !== replay;
    if (index % 2 === 0) {
      const bet = changed ? 24 : 8;
      const score = Poker.best([...defending.hero,...defending.board]).score;
      const wins = defending.hands.filter(hand => Poker.best([...hand,...defending.board]).score < score);
      // None of these four holdings ties the learner.
      const quote = Poker.callPrice(defending.pot,bet,wins.length/defending.hands.length);
      return {deal:defending, read:'bet', actions:['fold','call'], best:quote.ev > 0 ? 'call' : 'fold',
        chips:quote.ev, bet, wins, quote};
    }
    const calls = {small:[0,1,2,3], large:changed ? [0,1] : [0,1,2]};
    const reports = ValueBetting.analyze(betting,calls);
    const best = reports.reduce((a,b) => a.ev > b.ev ? a : b).action;
    return {deal:betting, read:'check', actions:reports.map(r=>r.action), best,
      chips:reports.find(r=>r.action==='large').ev, calls, reports};
  }

  function start(run=0) { return {run,at:0,answers:[]}; }
  function validChoice(s, a) {
    return a && typeof a.read==='string' && Object.hasOwn(reads,a.read) && s.actions.includes(a.action) && Number.isFinite(a.chips);
  }
  function valid(r) {
    return r && Number.isSafeInteger(r.run) && r.run>=0 && Number.isInteger(r.at) && r.at>=0 && r.at<=4 &&
      Array.isArray(r.answers) && r.answers.length>=r.at && r.answers.length<=Math.min(r.at+1,4) &&
      r.answers.every((a,i)=>validChoice(spot(i,r.run%2===1),a));
  }
  let memory=start(), useStorage=true;
  function load() {
    if (useStorage) {
      let raw;
      try { raw=localStorage.getItem(key); } catch { useStorage=false; return memory; }
      try { const r=JSON.parse(raw); memory=valid(r)?r:start(); } catch { memory=start(); }
    }
    return memory;
  }
  function save(r) {
    memory=r;
    if (useStorage) {
      try { localStorage.setItem(key,JSON.stringify(r)); } catch { useStorage=false; }
    }
  }
  function status() {
    const r=load();
    if (r.at===4) return 'complete';
    return r.answers.length || r.run ? 'resume' : 'new';
  }
  function table(s,group,at,focusTable) {
    const {deal,bet,calls}=s;
    const facing=s.read==='bet';
    const situation=facing ? 'Mira bets '+bet+' into '+deal.pot+'. Compare folding with calling to see the showdown.' :
      'Mira checks the '+deal.pot+'-chip pot to you. Both stacks cover either bet. She can call or fold.';
    return '<section class="felt"><div class="row"><span class="over">Heads-up · River</span></div><h2'+(focusTable?' data-focus tabindex="-1"':'')+'>Decision '+(at+1)+' of 4</h2>'+
      group('Board',deal.board)+group('Your hand',deal.hero)+'<p>'+situation+'</p>'+
      '<section class="prob-study"><h3>Mira’s possible hands</h3><p>After her '+(facing?'bet':'check')+
      ', each holding below has a 1 in 4 chance.</p>'+deal.hands.map((h,i)=>'<div class="holding-row">'+CardNotes.hand(h)+
        (facing?'':['small','large'].map(a=>'<span>'+(calls[a].includes(i)?'Calls ':'Folds to ')+deal[a]+'</span>').join(''))+'</div>').join('')+'</section></section>';
  }
  function options(name,title,choices) {
    return '<fieldset><legend>'+title+'</legend>'+choices.map(([v,label])=>
      '<label><input type="radio" name="'+name+'" value="'+v+'" required> '+label+'</label>').join('')+'</fieldset>';
  }
  const chipTarget = s => s.read==='bet'?'calling '+s.bet:'betting '+s.deal.large;
  function prediction(s) {
    return '<form class="intermediate-fields">'+options('read','Which range should guide your decision?',Object.entries(reads))+
      options('action','Which action earns the most on average?',s.actions.map(a=>[a,names[a]]))+
      '<label>How many chips does '+chipTarget(s)+' earn on average from here?<input required name="chips" type="number" step="any" aria-describedby="chip-help"></label>'+
      '<small id="chip-help">Count the pot already in the middle as chips you can win. Enter a negative number for a loss.</small>'+
      '<div class="actions"><button class="btn main">Check my decision</button></div></form>';
  }
  function correctRead(s,a) {
    return s.read===a.read?'':'<p>The relevant range is the set of hands Mira '+(s.read==='bet'?'bets at this price.':'checks. Each hand can respond differently to your bet.')+'</p>';
  }
  function allCorrect(s,a) { return a.read===s.read && a.action===s.best && a.chips===s.chips; }
  function math(s) {
    if (s.read==='bet') {
      const {deal,bet,quote}=s;
      return '<p>You beat '+CardNotes.hand(s.wins[0])+'. Three hands beat you. Calling wins 1 in 4 times (25%).</p>'+
        '<p>The final pot is '+deal.pot+' + '+bet+' + '+bet+' = '+quote.finalPot+'. You need '+bet+' ÷ '+
        quote.finalPot+' ≈ '+(100*quote.breakEven).toFixed(1)+'% to break even.</p><p class="calc">Call: ¼ × '+quote.finalPot+
        ' − '+bet+' = <strong>'+signed(quote.ev)+' chips</strong>. Fold: 0 chips.</p>';
    }
    const large=s.reports.find(r=>r.action==='large');
    return '<p>Mira’s fold earns you the old pot of '+s.deal.pot+'. When called, a win earns the old pot plus her call. A loss costs your bet.</p>'+
      s.reports.map(r=>'<p class="calc">'+names[r.action]+': '+average(r.rows)+' = <strong>'+signed(r.ev)+' chips</strong></p>').join('')+
      '<details><summary>Where do the four payouts for a bet of '+s.deal.large+' come from?</summary><ul>'+
      large.rows.map(r=>'<li>'+CardNotes.hand(r.hand)+' '+(r.folded?'folds':r.result>0?'calls and loses':'calls and wins')+
        ' · you earn '+signed(r.chips)+' chips</li>').join('')+'</ul></details>';
  }
  function whatChanged(s,previous) {
    if (s.read==='bet') return 'Mira’s bet went from '+previous.bet+' to '+s.bet+'. You still win 1 in 4 times. Calling went from '+
      signed(previous.chips)+' to '+signed(s.chips)+' chips.';
    return 'Only '+CardNotes.hand(s.deal.hands[2])+' changed its response to 24. It now '+(s.calls.large.includes(2)?'calls':'folds')+
      '. Betting 24 went from '+signed(previous.chips)+' to '+signed(s.chips)+' chips. Betting 8 still earns +28.';
  }
  function summary(r) {
    const count=r.answers.filter((a,i)=>allCorrect(spot(i,r.run%2===1),a)).length;
    return '<section class="paper"><h2 data-focus tabindex="-1">Session review</h2><p>All three predictions matched on '+count+' of 4 decisions.</p>'+
      r.answers.map((a,i)=>{
        const s=spot(i,r.run%2===1);
        return '<details><summary>Decision '+(i+1)+' · '+(s.read==='bet'?'Facing '+s.bet:'After a check')+' · '+
          (allCorrect(s,a)?'Correct':'Review')+'</summary><p>Your read: '+reads[a.read]+' Your play: '+names[a.action]+
          '. Your estimate for '+chipTarget(s)+': '+signed(a.chips)+' chips.</p>'+correctRead(s,a)+'<p>'+names[s.best]+' earns the most.</p>'+math(s)+
          (i>=2?'<p>'+whatChanged(s,spot(i-2,r.run%2===1))+'</p>':'')+'</details>';
      }).join('')+'<div class="actions"><a class="btn main" href="#table">Play at the Practice Table</a>'+
      '<button class="btn" data-replay>Replay with the starting assumptions reversed</button></div></section>';
  }
  function mount(root,group) {
    document.title='Mixed river session · Table Study';
    let record=load();
    function render(focus=false) {
      const {at,run,answers}=record;
      const replay=run%2===1;
      const expected=JSON.stringify(record);
      function change(next) {
        return CourseProgress.withLock(key,()=>{
          if (root.isConnected===false) return;
          record=load();
          if (JSON.stringify(record)===expected) { record=next; save(next); }
          render(true);
        });
      }
      const intro='<section class="intro"><a href="#intermediate">Intermediate Hold’em</a><h1>Mixed river session</h1>'+
        '<p>Play two river decisions, then revisit each with one change. Choose your play, then estimate the chips earned by the action named in the question.</p></section>';
      if (at===4) {
        root.innerHTML=intro+summary(record);
        root.querySelector('[data-replay]').onclick=()=>change(start(run+1));
      } else {
        const s=spot(at,replay), a=answers[at];
        const changeNote=at<2?'':s.read==='bet'?'Same board and betting range. Mira offers a different price.':
          'Same cards and prices. One of Mira’s hands responds differently to the larger bet.';
        const review=a?'<p class="feedback"><strong>'+(allCorrect(s,a)?'All three predictions match.':'Review your prediction.')+
          '</strong></p><p>Your read: '+reads[a.read]+' Your play: '+names[a.action]+'. Your estimate for '+chipTarget(s)+': '+signed(a.chips)+
          ' chips.</p>'+correctRead(s,a)+math(s)+'<p><strong>'+names[s.best]+' earns the most.</strong></p>'+
          (at>=2?'<p>'+whatChanged(s,spot(at-2,replay))+'</p>':'')+
          '<button class="btn main" data-next>'+(at===3?'See session review':'Next decision')+'</button>':prediction(s);
        root.innerHTML=intro+'<div class="grid intermediate-grid">'+table(s,group,at,!a)+'<section class="panel decision-panel"><h2'+
          (a?' data-focus tabindex="-1"':'')+'>'+(a?'Decision review':at<2?'Your move':'Play it again')+
          '</h2>'+(changeNote?'<p>'+changeNote+'</p>':'')+review+'</section></div>';
        if (a) root.querySelector('[data-next]').onclick=()=>change({...record,at:at+1});
        else root.querySelector('form').onsubmit=event=>{
          event.preventDefault();
          const data=new FormData(event.target);
          const raw=data.get('chips');
          const choice={read:data.get('read'),action:data.get('action'),chips:Number(raw)};
          if (typeof raw==='string' && raw.trim() && validChoice(s,choice)) return change({...record,answers:[...answers,choice]});
        };
      }
      if (focus) root.querySelector('[data-focus]').focus();
    }
    render();
  }
  return {mount,status};
})();
