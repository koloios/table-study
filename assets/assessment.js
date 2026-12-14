'use strict';

const Assessment = (() => {
  const key = 'table-study.assessment.v1';
  const skills = ['Position and call cost', 'Draw odds and the next bet', 'River range and call price'];
  let memory = null;
  let storageAvailable = true;

  function deal(seed, index) {
    const alternate = seed % 2 === 1;
    const rotate = cards => cards.map(card => card[0] + Poker.suits[(Poker.suits.indexOf(card[1]) + seed) % 4]);
    const actions = ['Call', 'Fold'];
    if (index === 0) {
      const posted = alternate ? 1 : 2;
      const raised = alternate ? 8 : 6;
      const owed = raised - posted;
      const seat = alternate ? 'small blind' : 'big blind';
      const order = alternate ? 'The big blind still acts after me.' : 'My call closes the preflop betting.';
      return {street:'Preflop', hero:rotate(alternate ? ['Q♣','T♠'] : ['J♠','9♦']), board:[], actions, cost:owed,
        scene:'Four players, blinds 1/2. You are the '+seat+'. The cutoff folds. The button raises to '+raised+
          (alternate ? '. The big blind has yet to act.' : ' and the small blind folds.')+
          ' You have already posted '+posted+'. Consider a flat call or a fold.',
        question:'What would calling cost you, and who would still have a decision?',
        reasons:[owed+' more chips. '+order, raised+' more chips. '+order,
          owed+' more chips. '+(alternate ? 'My call closes the preflop betting.' : 'The small blind still acts after me.')],
        explanation:'The button’s total is '+raised+'. Subtract your '+posted+' already in the middle to get '+owed+' more. '+
          (alternate ? 'Action runs clockwise to the big blind, who can fold, call or raise.' :
            'The small blind has folded and the button has already acted. A flat call takes you to the flop, where you act before the button.')};
    }
    if (index === 1) {
      return {street:'Flop', hero:rotate(alternate ? ['A♥','8♥'] : ['Q♥','8♥']), board:rotate(['J♥','5♣','2♥']),
        actions, cost:10, scene:'Heads-up with 20 in the pot. Your opponent bets 10'+
          (alternate ? ', their last chips. You cover the bet.' : ' and both of you have 40 left to play after a call.')+
          ' Assume the bet gives no clues about the hidden cards. Consider calling or folding.',
        question:'If you call, what is your chance of making a flush over the cards you are guaranteed to see?',
        reasons:alternate ? ['About 35% by the river. Both cards will be dealt for this price.',
          'About 19% on the turn. I might face another bet before the river.', 'About 38% by the river. I can add the two one-card chances.'] :
          ['About 19% on the turn. I might face another bet before the river.', 'About 35% by the river. Calling once guarantees both cards.',
            'About 25% on the turn. The call price gives the chance of a flush.'],
        explanation:'You see five cards, four of the same suit. That leaves 13 − 4 = 9 flush cards among 52 − 5 = 47 unseen cards. '+
          'On the turn the chance is 9 ÷ 47 ≈ 19.1%. By the river, the chance of missing twice is (38 ÷ 47) × (37 ÷ 46). Subtract that from 1 to get 35.0%. '+
          'The call costs 10 for a final pot of 40 if no more money goes in, a 25% price. '+
          (alternate ? 'The bet is all-in, so paying 10 buys both cards.' : 'Chips remain, so paying 10 buys the turn. Seeing the river could cost more.')+
          ' A flush can lose, and other improvements can win. To value the call you also need to consider which hands your opponent holds.'};
    }
    const hero = rotate(['K♦','8♣']);
    const board = rotate(['K♠','Q♥','6♣','4♦','2♠']);
    const range = [['A♠','K♥'], ['J♣','T♣'], ['Q♣','Q♦'], alternate ? ['A♦','J♦'] : ['K♣','J♦']].map(rotate);
    const heroScore = Poker.best([...hero,...board]).score;
    const winners = range.filter(hand => heroScore > Poker.best([...hand,...board]).score);
    const equity = winners.length / range.length;
    const wager = alternate ? 12 : 18;
    const price = Poker.callPrice(24,wager,equity);
    const threshold = price.breakEven * 100 + '%';
    const percent = equity * 100 + '%';
    const rightAction = equity > price.breakEven ? 'Call' : 'Fold';
    return {street:'River', hero, board, range, actions, cost:wager, rightAction,
      scene:'Heads-up. The pot is 24 before your opponent bets their last '+wager+'. They hold exactly one of these four hands, each equally likely.',
      question:'Which comparison tells you whether calling earns chips on average?',
      reasons:[percent+' winning hands against a '+threshold+' call price.', (alternate ? '25%' : '50%')+' winning hands against a '+threshold+' call price.',
        percent+' winning hands against a '+(wager / 24 * 100)+'% call price.'],
      explanation:'You beat '+winners.map(hand => hand.join(' ')).join(' and ')+'. You lose to the other holdings. Your share is '+
        winners.length+' ÷ 4 = '+percent+'. A call puts 24 + '+wager+' + '+wager+' = '+price.finalPot+' in the middle. You need '+wager+' ÷ '+price.finalPot+' = '+threshold+' to break even. Calling averages '+
        percent+' × '+price.finalPot+' − '+wager+' = '+price.ev+' chips. Folding adds 0 chips from here. '+rightAction+'ing earns more under the stated range.'};
  }

  function fresh(seed, run) { return {seed,run,at:0,answers:[],drilling:false,drill:null}; }

  function target(state) {
    const missed = state.answers.findIndex((answer, i) => {
      const hand = deal(state.seed,i);
      return answer.reason !== 0 || (hand.rightAction && hand.rightAction !== answer.action);
    });
    return missed < 0 ? 1 : missed;
  }

  function validAnswer(answer) {
    return answer && ['Call','Fold'].includes(answer.action) && Number.isInteger(answer.reason) && answer.reason >= 0 && answer.reason < 3;
  }

  function valid(state) {
    return state && Number.isInteger(state.seed) && state.seed >= 0 && state.seed < 12 &&
      Number.isSafeInteger(state.run) && state.run >= 0 && Number.isInteger(state.at) && state.at >= 0 && state.at <= 3 &&
      Array.isArray(state.answers) && state.answers.length >= state.at && state.answers.length <= Math.min(3,state.at+1) &&
      state.answers.every(validAnswer) && typeof state.drilling === 'boolean' && (!state.drilling || state.at === 3) &&
      (state.drill === null || (state.drilling && validAnswer(state.drill)));
  }

  function read() {
    if (storageAvailable) {
      let raw;
      try { raw = localStorage.getItem(key); } catch { storageAvailable = false; return memory; }
      try { const parsed = JSON.parse(raw); memory = valid(parsed) ? parsed : null; } catch { memory = null; }
    }
    return memory;
  }

  function write(state) {
    memory = state;
    if (storageAvailable) {
      try { localStorage.setItem(key,JSON.stringify(state)); } catch { storageAvailable = false; }
    }
  }

  function status() {
    const state = read();
    return state?.at === 3 ? 'complete' : state ? 'resume' : 'new';
  }

  function fields(hand, seed, index) {
    const group = (name, label, choices) => '<fieldset><legend>'+label+'</legend>'+
      choices.map(([value,text])=>'<label><input type="radio" name="'+name+'" value="'+value+'" required> '+text+'</label>').join('')+'</fieldset>';
    const order = [0,1,2].map(i=>(i+seed+index)%3);
    return '<form class="intermediate-fields">'+group('action','Your decision',hand.actions.map(a=>[a,a]))+
      group('reason',hand.question,order.map(i=>[i,hand.reasons[i]]))+'<button class="btn main">Check my decision</button></form>';
  }

  function review(hand, answer) {
    const action = answer.action;
    const outcome = action === 'Fold' ? 'You folded. Your hand ends here.' : 'You called '+hand.cost+'.';
    let text = '<p>'+outcome+' Your reasoning choice was “'+hand.reasons[answer.reason]+'”</p>';
    text += '<p><strong>'+(answer.reason === 0 ? 'Reasoning correct.' : 'Review the calculation.')+'</strong> '+CardNotes.text(hand.explanation)+'</p>';
    if (hand.rightAction) text += '<p>Your action '+(action === hand.rightAction ? 'earns the most' : 'earns fewer')+' chips on average '+
      (action === hand.rightAction ? 'against this range.' : 'than the alternative against this range.')+'</p>';
    return text;
  }

  function mount(root) {
    let saved = read();
    let state = saved || fresh(Math.floor(Math.random()*12),0);
    let revision = 0;
    function render(notice = '') {
      const version = ++revision;
      const expected = JSON.stringify(saved);
      function change(fn) {
        const apply = () => {
          if (version !== revision || root.isConnected === false) return;
          const current = read();
          if (JSON.stringify(current) !== expected) {
            saved = current;
            state = current || fresh(state.seed,0);
            render('Your saved decisions changed in another tab. Showing the latest hand.');
            return;
          }
          fn();
          write(state);
          saved = state;
          render();
        };
        return CourseProgress.withLock(key, apply);
      }
      const finished = state.at === 3;
      const drill = finished && state.drilling;
      const showingHand = !finished || drill;
      const index = finished ? target(state) : state.at;
      const seed = drill ? (state.seed+1)%12 : state.seed;
      const answer = drill ? state.drill : state.answers[index];
      const hand = showingHand ? deal(seed,index) : null;
      const button = (id,label) => '<button class="btn main" type="button" data-'+id+'>'+label+'</button>';
      let html = '<section class="intro"><div class="over">Hold’em Foundations</div><h1 tabindex="-1">Independent assessment</h1><p>'+
        (finished && !drill ? 'Review what you knew on your first try, then practise one fresh deal.' :
          'Choose an action and explain your reasoning before seeing feedback. Each hand starts a new situation.')+'</p></section>';
      if (notice) html += '<p class="feedback" role="status">'+notice+'</p>';
      if (showingHand) {
        html += '<div class="grid"><section class="paper"><div class="over">'+(drill?'Fresh drill':'Hand '+(index+1)+' of 3')+
          ' · '+hand.street+'</div><h2>'+skills[index]+'</h2><h3>Your hand</h3><p>'+CardNotes.hand(hand.hero)+'</p>'+
          (hand.board.length ? '<h3>Board</h3><p>'+CardNotes.hand(hand.board)+'</p>' : '')+'<p>'+hand.scene+'</p>'+
          (hand.range ? '<h3>Possible holdings</h3><p>'+hand.range.map(CardNotes.hand).join(' · ')+'</p>' : '')+'</section><section class="panel"><h2 tabindex="-1" data-decision-heading>'+
          (answer ? 'Decision review' : 'Your turn')+'</h2>'+
          (answer ? review(hand,answer) : fields(hand,seed,index))+
          (answer && !drill ? button('next',index===2?'See my results':'Next hand') : '')+'</section></div>';
      }
      if (finished && (!drill || answer)) {
        html += '<section class="paper"><h2>First-try results</h2><ul>'+state.answers.map((a,i)=>{
          const h = deal(state.seed,i);
          return '<li><strong>'+skills[i]+'</strong> · '+(a.reason===0?'Reasoning correct':'Revisit reasoning')+' · You chose '+a.action.toLowerCase()+
            (h.rightAction?' ('+(h.rightAction===a.action?'higher':'lower')+' expected value)':'')+'</li>';
        }).join('')+'</ul>';
        if (!drill) html += '<p>Fresh drill · '+skills[index]+'</p>';
        else html += '<p>Fresh drill · '+(answer.reason===0?'Reasoning correct':'Revisit reasoning')+'. Your first-try results are saved separately.</p>';
        html += '<div class="actions">'+(!drill ? button('drill','Try the fresh drill') : '')+
          '<a class="btn" href="#preflop">Next · Choose a preflop line</a>'+button('replay','Replay three hands')+'</div></section>';
      }
      root.innerHTML = html;
      const form = root.querySelector('form');
      if (form) form.onsubmit = event => {
        event.preventDefault();
        const action = form.elements.action.value;
        const rawReason = form.elements.reason.value;
        if (!['0','1','2'].includes(rawReason) || !hand.actions.includes(action)) return;
        return change(()=>{
          const choice = {action,reason:Number(rawReason)};
          if (drill) state.drill = choice;
          else state.answers.push(choice);
        });
      };
      const bind = (selector, fn) => { const el = root.querySelector(selector); if (el) el.onclick = () => change(fn); };
      bind('[data-next]',()=>{ state.at++; });
      bind('[data-drill]',()=>{ state.drilling = true; });
      bind('[data-replay]',()=>{ state = fresh((state.seed+1)%12,state.run+1); });
      if (version > 1) root.querySelector(showingHand && answer ? '[data-decision-heading]' : 'h1')?.focus();
    }
    render();
  }
  const completedBefore=()=>read()?.run>0;
  return {mount,completedBefore,status};
})();
