'use strict';
const PracticeTable = (() => {
  const streets = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' };
  const opponent = () => HeadsUp.profiles[replay.profile];
  const playerName = seat => seat === 0 ? 'You' : opponent().name;
  const validProfile = id => typeof id === 'string' && Object.hasOwn(HeadsUp.profiles, id);
  const canChoose = () => handNumber === 1 && !replay.moves.length;
  const modes = [
    ['table', 'Coached table'], ['dashboard', 'Your progress'], ['intermediate/review', 'Your review'], ['intermediate/training', 'Training plan'], ['intermediate/draws', 'Flop and turn practice'], ['intermediate/styles', 'Playing styles'], ['intermediate/adaptive', 'Adaptive practice'], ['table/river', 'River bluff lab'], ['table/slumbot', 'Play Slumbot']
  ];
  let game, handNumber = 0, decisions = [], reviewIndex = null, pending;
  // A live hand survives route changes. Its current decision must do so too.
  function newDecision() {
    return {wager:null, hint:false, estimate:null, shown:false};
  }
  let replay, drill = null;
  const reviewKey = 'table-study.completed-table.v1';
  let opponentTimer;
  const percentage = n => (n * 100).toFixed(1) + '%';
  const predictions = {call:'Call', fold:'Fold', even:'Both earn the same'};
  const hasRangeExercise = view => view.street === 'river' && view.legal.toCall > 0;

  let study,questions,foldNote,studySerial=0;
  function newStudyId(){
    // The check must never advance the deck or opponent's random stream.
    const crypto=globalThis.crypto;
    if(crypto?.randomUUID)return crypto.randomUUID();
    if(crypto?.getRandomValues)return crypto.getRandomValues(new Uint32Array(4)).join('-');
    return Date.now().toString(36)+'-'+(++studySerial).toString(36);
  }
  function prepareStudy(saved){
    const status=SkillReview.tableStatus();
    const order=Array.isArray(saved?.order)?saved.order:status.due;
    const id=typeof saved?.id==='string'&&/^[a-zA-Z0-9-]{1,64}$/.test(saved.id)?saved.id:newStudyId();
    // Saved picks and duplicate-tab receipts are indices into this exact order.
    const version=saved ? (saved.version ?? 1) : HandCheck.version;
    questions=HandCheck.plan(decisions,order,{id,version});
    foldNote=decisions.length?HandCheck.certainFold(decisions.at(-1)):'';
    const answers=[];
    for(const q of questions){
      const a=saved?.answers?.[answers.length];
      if(a?.kind!==q.kind||!Number.isInteger(a.pick)||!q.choices[a.pick]||
        !(q.answer===a.pick?['clear','guided','hint']:['miss']).includes(a.mark))break;
      answers.push({kind:q.kind,pick:a.pick,mark:a.mark});
    }
    const at=Number.isInteger(saved?.at)&&saved.at>=0&&saved.at<=answers.length?saved.at:0;
    const shown=decisions.map((d,i)=>d.shown||saved?.shown?.[i]===true);
    study={id,version,order:questions.map(q=>q.kind),answers,at,shown,
      open:!!questions.length&&saved?.open===true&&reviewIndex===null,help:saved?.help===true&&at===answers.length};
  }

  function randomSeed() { return Math.floor(Math.random() * 0x100000000); }
  function randomFrom(seed) {
    return () => {
      seed = (Math.imul(1664525,seed) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
  }
  function startHand(setup) {
    game = HeadsUp.create({button:setup.button,stacks:setup.stacks,rng:randomFrom(setup.deckSeed)});
    replay = {...setup, profile:setup.profile ?? 'mira', moves:[]};
    handNumber = setup.number;
    decisions = [];
    study = questions = null;
    reviewIndex = null;
    drill = null;
    pending = newDecision();
  }
  function deal(button, stacks, profile = replay?.profile ?? 'mira') {
    startHand({button,stacks,profile,number:handNumber+1,deckSeed:randomSeed(),coachSeed:randomSeed()});
    try { sessionStorage.removeItem(reviewKey); } catch {}
  }

  function play(action) {
    const view=game.view(0);
    game.act(action);
    replay.moves.push(action);
    if(view.actor!==0)return;
    const label=action.type==='raise'?(view.committed.every(n=>n===0)?'bet ':'raise to ')+action.to:
      action.type==='call'?'call '+view.legal.toCall:action.type;
    const bet = action.type === 'raise' && view.street === 'river' && view.committed.every(n => n === 0)
      ? action.to : null;
    decisions.push({view,label,estimate:pending.estimate,shown:pending.shown,bet});
    pending = newDecision();
  }
  function saveReview() {
    const rangeAnswers = decisions.map(d => d.prediction ?? null);
    try {sessionStorage.setItem(reviewKey,JSON.stringify({replay,reviewIndex,drill,rangeAnswers,study}));} catch {}
  }
  function restoreReview() {
    try {
      const saved=JSON.parse(sessionStorage.getItem(reviewKey));
      if(!saved)return false;
      const setup=saved.replay;
      if(setup.profile !== undefined && !validProfile(setup.profile))return false;
      if(![setup.deckSeed,setup.coachSeed,setup.number].every(Number.isSafeInteger) || setup.number<1 ||
         !Array.isArray(setup.moves) || setup.stacks[0]+setup.stacks[1]!==200)return false;
      startHand(setup);
      for(const move of setup.moves)play(move);
      if(!game.view(0).result)return false;
      if(Array.isArray(saved.rangeAnswers))decisions.forEach((d, i) => {
        const answer = saved.rangeAnswers[i];
        if(hasRangeExercise(d.view) && typeof answer === 'string' && Object.hasOwn(predictions, answer))d.prediction = answer;
      });
      if(Number.isInteger(saved.reviewIndex) && decisions[saved.reviewIndex]){
        reviewIndex=saved.reviewIndex;
        const d=decisions[reviewIndex];
        const prior=saved.drill;
        if(prior && skillsFor(d.view).includes(prior.skill) && Number.isSafeInteger(prior.seed) && prior.seed>=0){
          const task=Practice.build(prior.skill,prior.seed);
          drill={skill:prior.skill,seed:prior.seed,answer:task.choices.includes(prior.answer)?prior.answer:null};
        }
      }
      prepareStudy(saved.study);
      return true;
    } catch {return false;}
  }

  function skillsFor(view) {
    const skills=[];
    if(view.legal.toCall)skills.push('price');
    if(view.street==='turn')skills.push('outs');
    return skills;
  }

  function moveText(move) {
    switch (move.type) {
      case 'raise': return 'raised to ' + (move.to ?? move.amount);
      case 'bet': return 'bet ' + (move.to ?? move.amount);
      case 'call': return 'called ' + move.amount;
      case 'check': return 'checked';
      case 'fold': return 'folded';
      case 'return': return 'received ' + move.amount + ' uncalled';
      default: return 'posted the ' + move.type + ' · ' + move.amount;
    }
  }

  function controls(v) {
    const { canFold, canCheck, toCall, minRaiseTo, maxRaiseTo } = v.legal;
    const quick = (type, label, main = false) => '<button class="btn' + (main ? ' main' : '') +
      '" data-move="' + type + '">' + label + '</button>';
    const verb = v.committed.every(n => n === 0) ? 'Bet' : 'Raise to';
    const raise = maxRaiseTo > 0 && minRaiseTo > 0 && maxRaiseTo >= minRaiseTo
      ? '<form class="wager"><label>' + verb + ' <input name="amount" type="number" required step="1" min="' +
        minRaiseTo + '" max="' + maxRaiseTo + '" value="' + minRaiseTo + '"> chips</label>' +
        '<button class="btn" type="submit">' + (verb === 'Bet' ? 'Bet' : 'Raise') + '</button></form>'
      : '';
    return '<div class="actions">' + (canCheck ? quick('check', 'Check', true) : quick('call', 'Call ' + toCall, true)) +
      (canFold ? quick('fold', 'Fold') : '') + '</div>' + raise;
  }

  function price(v) {
    const cost = v.legal.toCall;
    if (!cost) return '<p>Checking costs 0 chips and keeps the pot the same.</p>';
    const finalPot = v.legal.potIfCalled;
    const closesBetting = v.street === 'river' || v.stacks[0] === cost || v.stacks[1] === 0;
    return '<p class="calc">Call ' + cost + ' to contest ' + finalPot + ' chips.<br>' +
      cost + ' ÷ ' + finalPot + ' = <strong>' + percentage(cost / finalPot) + '</strong></p><p>' +
      (closesBetting ? 'This call closes the betting. A call earns chips on average when your expected share of the pot exceeds that price.'
        : 'This is the immediate price. Later bets and folds can change what this call earns.') + '</p>';
  }

  function estimateShare(v,index) {
    return v.street === 'river' ? HeadsUp.riverEquity(v) : HeadsUp.equity(v, {samples:400,rng:randomFrom(replay.coachSeed+index)});
  }

  function math(v, estimate) {
    const river = v.street === 'river';
    const {toCall, potIfCalled} = v.legal;
    let comparison = '';
    if (toCall && (river || v.stacks[0] === toCall || v.stacks[1] === 0)) {
      const value = callValue(estimate, v.legal);
      const verdict = value.action === 'even' ? 'Both actions break even' :
        value.action === 'call' ? 'Calling earns more than folding' : 'Folding earns more than calling';
      comparison = '<p class="calc">Call value = pot share × ' + potIfCalled + ' − ' + toCall +
        ' ≈ <strong>' + value.display + ' chips</strong>. Folding earns 0. ' + verdict +
        ' under this random-hand assumption' + (river ? '.' : ' in this sample.') + value.note + '</p>';
    }
    return price(v) + '<p>Assume ' + opponent().name + ' could hold any two unseen cards with equal probability. ' +
      (river ? 'Count every possible pair of unseen cards.' : 'Deal the remaining board at random.') +
      ' A tie counts as half a win.</p><p class="calc">(' +
      estimate.wins + ' wins + ½ × ' + estimate.ties + ' ties) ÷ ' + estimate.samples +
      (river ? ' possible hands' : ' simulated deals') + ' ≈ <strong>' + percentage(estimate.equity) +
      (river ? ' exact' : ' estimated') + ' equity</strong></p><p class="note">' +
      (river ? '' : 'Repeated samples can differ. ') + 'Earlier bets can narrow the range of hands your opponent holds.</p>' + comparison;
  }

  function callValue(range, legal) {
    // Compare integer counts before rounding the chip values for display.
    const denominator = 2 * range.samples;
    const net = (2 * range.wins + range.ties) * legal.potIfCalled - denominator * legal.toCall;
    const chips = net / denominator;
    const display = net !== 0 && Math.abs(chips) < 0.005 ? chips.toPrecision(3) : chips.toFixed(2);
    const priceLabel = percentage(legal.toCall / legal.potIfCalled);
    const note = net !== 0 && priceLabel === percentage(range.equity) ?
      ' Both percentages round to ' + priceLabel + '. Before rounding, your share is just ' +
      (net > 0 ? 'above' : 'below') + ' the call price.' : '';
    return {display, note, action: net > 0 ? 'call' : net < 0 ? 'fold' : 'even'};
  }

  function rangeExercise(d) {
    const {legal} = d.view;
    const intro = '<h3>What if ' + opponent().name + ' bets a stronger range?</h3>' + price(d.view) +
      '<p>A range is a set of possible hands. First allow any two unseen cards. Then suppose ' + opponent().name + ' only bets the strongest quarter of those hands, ranked by their best five cards on this board. Include every hand tied at the cutoff. Give each included card combination equal weight.</p>';
    if (!d.prediction) {
      return intro + '<details><summary>How can I estimate this?</summary><p>Read your best five cards. Name one possible hand you beat and one that beats you, if you can. Which would survive the cutoff? Estimate whether your share against the hands left clears the call price.</p></details>' +
        '<div class="intermediate-fields"><fieldset><legend>Against that stronger range, which earns more on average from here?</legend><div class="actions">' +
        Object.entries(predictions).map(([key, label]) => '<button class="btn" data-prediction="' + key + '">' +
          label + '</button>').join('') + '</div></fieldset></div>';
    }
    const {uniform, strongest, example} = d.comparison ||= HeadsUp.riverRangeComparison(d.view);
    const baseline = callValue(uniform, legal);
    const narrower = callValue(strongest, legal);
    const describe = key => key === 'even' ? 'Both actions break even' : key === 'call' ? 'Calling earns more' : 'Folding earns more';
    const row = (title, range, value) => '<h4>' + title + '</h4><p class="calc">(' + range.wins +
      ' wins + ½ × ' + range.ties + ' ties) ÷ ' + range.samples + ' hands ≈ <strong>' + percentage(range.equity) +
      ' equity</strong>.<br>Call value = pot share × ' + legal.potIfCalled + ' − ' + legal.toCall + ' ≈ <strong>' +
      value.display + ' chips</strong>. ' + describe(value.action) + '.' + value.note + '</p>';
    return intro + '<p class="feedback" tabindex="-1">Your prediction was “' + predictions[d.prediction] + '”. ' +
      (d.prediction === narrower.action ? 'Correct. ' : '') + describe(narrower.action) + ' against the stronger range.</p>' +
      '<p>You know seven cards. That leaves 45 choices for your opponent’s first card and 44 for the second. Each pair appears in both orders, so 45 × 44 ÷ 2 = 990 possible hands. Half the pot goes to you on a tie.</p>' +
      row('Any two unseen cards', uniform, baseline) + row('Strongest quarter, including cutoff ties', strongest, narrower) +
      '<p>Folding earns 0 additional chips. ' + (strongest.samples === uniform.samples ?
        'Including every hand tied at the cutoff keeps all possible combinations on this board.' :
        baseline.action === narrower.action ? 'The smaller range leaves the call-or-fold conclusion the same at this price.' :
          'The price stays the same. Removing weaker hands changes which action earns more.') + '</p>' +
      '<p>One possible hand at the cutoff is ' + CardNotes.hand(example.cards) +
      ' (' + example.category + '). This exercise uses a hypothetical betting range. Your opponent can also bluff.</p>';
  }

  function forecastFor(d) {
    return d.bet && RiverForecast.review(replay.profile, d.view, d.bet);
  }

  function foldReview(d, estimate) {
    const {name} = opponent();
    const {view, bet} = d;
    const {pot} = view;
    const {key, folds, total, rate, low, high, breakEven, board, matched, baseline} = estimate;
    const context = '<p class="board-read">' + CardNotes.hand(board.cards) + ' · ' + board.label +
      (matched ? '. With similar betting across all boards, the estimate is ' + percentage(baseline) + '.' :
        '. Fewer than 250 simulations matched this board group. This estimate uses the betting history alone.') + '</p>';
    const count = n => n.toLocaleString('en-US');
    const boardNote = board.id.startsWith('two-') ?
      'Both players can use the two shared pairs. The fifth card is the kicker. A high shared kicker can let more hands tie.' :
      board.id==='riverPair' ? 'The river paired an earlier card. Someone holding another card of that rank now has at least three of a kind.' :
      board.id==='trips' ? 'Every hand can use the shared three of a kind. A pair in hand can make a full house.' :
      board.id==='pair' ? 'The board already had a pair before the last card. The river did not make a second pair or trips.' :
      'The five shared cards have different ranks and make neither a straight nor a flush.';
    const [line, checked] = key.split('-');
    const description = {
      quiet:'put no chips in on the flop or turn and made no preflop raise',
      preflop:'raised preflop and put no chips in on the flop or turn',
      call:'last put chips in by calling on the flop or turn',
      flop:'last put chips in by betting or raising on the flop',
      turn:'last put chips in by betting or raising on the turn'
    }[line];
    const sizes = [...new Set([Math.round(pot/3), pot/2, pot, bet])].sort((a,b) => a-b);
    const rows = sizes.map(size => RiverForecast.review(replay.profile, view, size)).filter(Boolean);
    const styles = Object.entries(HeadsUp.profiles).map(([id,p]) =>
      ({id, p, result:RiverForecast.review(id, view, bet)})).filter(row => row.result);
    const compareStyles = styles.length > 1 ? '<details><summary>Compare opponents</summary>' +
      '<table><caption>Bet ' + bet + ' into ' + pot + ' after similar actions</caption><thead><tr>' +
      '<th>Opponent</th><th>Folds</th></tr></thead><tbody>' +
      styles.map(({id,p,result}) => '<tr' + (id === replay.profile ? ' class="played-size"' : '') +
        '><th scope="row">' + p.name + ' · ' + p.style + (result.matched ? '' : ' (history only)') + '</th><td>' + percentage(result.rate) +
        '</td></tr>').join('') + '</tbody></table><p>Each style reaches this point with a different mix of hands. ' +
      'A selective player who bet earlier may now hold mostly strong hands.</p></details>' : '';
    const compare = rows.length > 1 ? '<details><summary>Compare bet sizes</summary>' +
      '<table><caption>Same simulated hands, pot of ' + pot + '</caption>' +
      '<thead><tr><th>Bet</th><th>Folds</th><th>Bluff needs</th></tr></thead><tbody>' +
      rows.map(r => '<tr' + (r.bet === bet ? ' class="played-size"' : '') + '><th scope="row">' +
        r.bet + (r.bet === bet ? ' · Yours' : '') + '</th><td>' + percentage(r.rate) +
        '</td><td>' + percentage(r.breakEven) + '</td></tr>').join('') +
      '</tbody></table><p>A larger bet can win more folds, but it also risks more chips.</p></details>' : '';
    return '<section class="fold-review" aria-label="River fold estimate"><h3>How often would ' + name +
      ' fold?</h3><div class="fold-split"><strong>' + percentage(rate) + ' fold</strong><span>' +
      percentage(1-rate) + (bet === Math.min(...view.stacks) ? ' call' : ' call or raise') +
      '</span></div><div class="fold-track" aria-hidden="true"><span style="width:' + percentage(rate) +
      '"></span></div><p>' + name + ' would fold in ' + count(folds) + ' of ' + count(total) +
      ' simulations with similar betting' + (matched ? ' and the same board group' : '') + '.</p>' + context +
      (folds === 0 ? '<p class="note">We saw no folds in this sample. A fold is still possible.</p>' : '') +
      '<p class="calc">A pure bluff risks ' + bet + ' to win ' + pot + '.<br>Break-even = <strong>' +
      bet + ' ÷ (' + pot + ' + ' + bet + ') ≈ ' + percentage(breakEven) + ' folds</strong>.</p>' +
      '<p class="note">' + (low <= breakEven && high >= breakEven ?
        'The break-even point is within the estimate’s sampling interval.' :
        'The estimated fold rate is ' + (rate < breakEven ? 'below' : 'above') + ' that mark.') +
      ' A pure bluff loses every time ' + name + ' continues. Your hand may still win when called.</p>' +
      compare + compareStyles +
      '<details><summary>Where does the estimate come from?</summary><p>' + boardNote + '</p><p>In these hands, ' + name + ' ' +
      description + (checked ? ' and checked the river.' : ' and faced the first river action.') +
      ' We apply the same cost to call relative to the final pot across those hands.</p>' +
      '<p>' + count(folds) + ' ÷ ' + count(total) + ' ≈ ' + percentage(rate) + '. The approximate 95% interval for this group is ' +
      percentage(low) + ' to ' + percentage(high) + '. It measures sampling uncertainty only.</p>' +
      '<p>The estimate ignores both players’ private cards and the actual reply. Exact suits, ranks and earlier bet sizes can change the odds. One result cannot grade your bet.</p></details>' +
      '<p class="style-link"><a href="#intermediate/styles">Learn to adapt to playing styles</a></p></section>';
  }

  function mount(app, mode, card) {
    clearTimeout(opponentTimer);
    document.title = modes.find(([id]) => id === mode)[1] + ' · Table Study';
    app.innerHTML = '<section class="intro table-intro"><span class="over">Texas Hold’em / Heads-up</span>' +
      '<h1>Practice Table</h1></section><nav class="table-modes" aria-label="Practice mode">' +
      modes.map(([id, label]) => '<a href="#' + id + '"' + (mode === id ? ' aria-current="page"' : '') +
        '>' + label + '</a>').join('') + '</nav><div class="table-mode"></div>';
    const root = app.querySelector('.table-mode');
    if (mode === 'table/river') { RiverLab.mount(root); return; }
    if (mode === 'table/slumbot') { HostedOpponent.mount(root); return; }
    if (!game && !restoreReview()) {handNumber=0;deal(0,[100,100],'mira');}

    function player(v, seat) {
      const cards = seat === 0 ? v.hand : v.opponentHand;
      const role = v.button === seat ? 'Dealer · Small blind' : 'Big blind';
      return '<div class="table-player"><div class="pocket" aria-label="' + (seat === 0 ? 'Your' : opponent().name + '’s') + ' cards">' +
        (cards ? cards.map(c => card(c)).join('') : '<span class="covered-pair" role="img" aria-label="Two face-down cards"></span>') +
        '</div><div><b>' + playerName(seat) + '</b> <span class="stack">' + v.stacks[seat] + ' chips</span><small>' +
        role + (seat === 1 ? ' · ' + opponent().style : '') + '</small></div></div>';
    }

    function felt(v) {
      const shown = v.board.map(c => card(c)).join('');
      const slots = '<span class="board-slot" aria-hidden="true"></span>'.repeat(5 - v.board.length);
      const log = v.history.map(h => '<li><small>' + streets[h.street] + '</small> ' +
        playerName(h.seat) + ' ' + moveText(h) + '</li>').join('');
      return '<section class="felt live-felt" aria-label="Current table"><div class="row"><span class="over">Hand ' +
        handNumber + ' · ' + streets[v.street] + '</span><span class="badge">Blinds 1 / 2</span></div>' +
        player(v, 1) + '<div class="table-board"><div class="pot-chip">Pot <b>' + (v.result?.pot ?? v.pot) +
        '</b></div><div class="board-cards" aria-label="Community cards">' + shown + slots + '</div></div>' +
        player(v, 0) + '</section><details class="table-history"><summary>Hand history</summary><ol>' + log + '</ol></details>';
    }

    function actionPanel(v) {
      const last = v.history.at(-1);
      let before = '';
      if (last && last.street !== v.street) before = 'The '+v.street+' is dealt. You act first. ';
      else if (last?.seat === 1) before = opponent().name + ' ' + moveText(last) + '. ';
      const turn = v.legal.toCall ? 'It costs ' + v.legal.toCall + ' more to call.' : 'You can check for free.';
      const next = v.street === 'preflop' ? 'The dealer posts the small blind and acts first before the flop.'
        : 'The big blind acts first on the flop, turn and river.';
      const chooser = '<div class="choose-rival"><label>Opponent<select data-profile>' +
        Object.entries(HeadsUp.profiles).map(([id,p]) => '<option value="' + id + '"' +
          (replay.profile === id ? ' selected' : '') + '>' + p.name + ' · ' + p.style + '</option>').join('') +
        '</select></label><p class="note">' + opponent().read + '</p></div>';
      return (canChoose() ? chooser : '<span class="over">Coached table · Local opponent</span>') +
        '<h2>Your turn</h2><p>' + before + turn +
        '</p>' + controls(v) + '<div class="table-coach"><button class="plain" data-ui="hint" aria-expanded="' + pending.hint +
        '">' + (pending.hint ? 'Hide hint' : 'Get a hint') + '</button>' + (pending.hint ? '<p>' + next + ' ' +
        (v.legal.toCall ? 'Compare the chips you owe with the pot you could win.' : 'Consider which weaker hands would call a bet.') +
        '</p>' + (pending.estimate ? math(v, pending.estimate) : '<button class="btn" data-ui="math">Show the math</button>') : '') +
        '</div>';
    }

    function checkOffer(){
      if(!questions.length)return '';
      const done=study.at===questions.length;
      return '<section class="check-offer"><span class="over">From this hand · '+questions.length+
        (questions.length===1?' question':' questions')+'</span><p>'+questions.map(q=>q.name).join(' · ')+
        '</p><button class="btn" data-ui="study">'+(done?'See hand check':(study.at||study.answers.length||study.help)?'Resume hand check':'Check this hand')+
        '</button><p class="note">Only your first answers affect Your review. Bets and pot results carry no score.</p></section>';
    }
    const marks={clear:'Independent',hint:'With a hint',guided:'Guided',miss:'Missed'};
    function checkSummary(){
      const status=SkillReview.tableStatus();
      const due=status.due.find(kind=>study.order.includes(kind));
      const topic=due==='horizon'?'flop probabilities':due&&status.name(due).toLowerCase();
      const rows=questions.map((q,i)=>'<details><summary>'+q.name+' · '+marks[study.answers[i].mark]+
        '</summary><p>Your cards '+CardNotes.hand(decisions[q.index].view.hand)+
        (decisions[q.index].view.board.length?'<br>Board '+CardNotes.hand(decisions[q.index].view.board):'')+'</p><p>'+q.prompt+'</p>'+feedback(q,study.answers[i])+'</details>').join('');
      const follow=status.running?'<a class="btn main" href="#intermediate/review">Resume review</a>':
        due?'<button class="btn main" data-ui="follow">Practise '+topic+'</button>':
        '<a class="btn" href="#intermediate/review">See review schedule</a>';
      return '<span class="over">Hand '+handNumber+' · Check complete</span><h2>Your next practice</h2>'+
        '<p>'+(status.running?'Finish your current review first. Your hand check keeps its place in your skill history.':
          due?'Practise '+topic+' on a fresh hand. Your review starts there and includes up to three other due skills.':
          'You have no more checks due for these skills today.')+'</p>'+follow+
        '<p class="note"><a href="#'+status.trainingRoute+'">'+status.training+'</a> · Three decisions based on your recent answers.</p>'+
        '<div class="check-report">'+rows+'</div>'+
        (status.notice?'<p class="note" role="status">'+status.notice+'</p>':'')+
        (!status.persistent?'<p class="note">Storage unavailable. This history lasts until you reload.</p>':'');
    }
    function choice(q,i){
      return q.cardChoices?CardNotes.card(q.choices[i]):q.choices[i];
    }
    function feedback(q,a){
      const tip=q.mistakes?.[q.choices[a.pick]];
      return '<p class="feedback" tabindex="-1">You chose '+choice(q,a.pick)+'. '+
        (a.mark==='miss'?'The answer is '+choice(q,q.answer)+'.':a.mark==='clear'?'Correct on your own.':
          a.mark==='hint'?'Correct with a hint.':'Correct after seeing the calculation.')+'</p>'+(tip?'<p>'+tip+'</p>':'')+q.explain+
        '<p class="note">Your review · '+q.name+' · '+(SkillReview.tableStatus().next(q.kind)||'History unavailable')+'</p>';
    }
    function checkPanel(q){
      const back='<div class="actions"><button class="btn" data-ui="leave-study">Back to result</button></div>';
      if(!q)return checkSummary()+back;
      const {at,answers,help}=study,d=decisions[q.index],a=answers[at];
      const options=q.choices.map((_,i)=>'<button class="btn" data-check="'+i+'">'+choice(q,i)+'</button>').join('');
      const action=a?feedback(q,a)+'<button class="btn main" data-ui="advance">'+
        (at+1===questions.length?'See hand check results':'Next question')+'</button>':
        '<div class="actions">'+options+'</div>'+(help?'<p class="calc session-hint" tabindex="-1">'+q.hint+'</p>':
        '<button class="plain style-prev" data-ui="check-hint">Show a hint</button>')+
        (guided(q)?'<p class="note">You saw this calculation earlier. A correct answer counts as guided.</p>':'');
      return '<span class="over">Hand check · '+(at+1)+' of '+questions.length+' · '+streets[d.view.street]+
        '</span><h2>'+q.title+'</h2><p class="note">At this decision you chose to '+d.label+'.</p><p>'+q.prompt+'</p>'+action+back;
    }
    function guided(q){
      return study.shown[q.index]&&['price','bluff'].includes(q.kind);
    }
    async function studyAction(b){
      const q=questions[study.at],current=study;
      if(current.busy)return;
      const action=b.dataset.ui;
      if(action==='leave-study'){
        study.open=false;
        render('[data-ui="study"]');
      }else if(action==='follow'&&!q){
        current.busy=true;
        try{await SkillReview.followTable(SkillReview.tableStatus().due.filter(k=>study.order.includes(k)));}
        finally{current.busy=false;}
        if(root.isConnected&&current===study)location.hash='#intermediate/review';
      }else if(q&&action==='advance'&&study.answers[study.at]){
        study.at++;
        study.help=false;
        render('.decision-panel');
      }else if(q&&!study.answers[study.at]){
        if(action==='check-hint'){
          study.help=true;
          render('.session-hint');
        }else if(b.dataset.check!==undefined){
          const pick=Number(b.dataset.check);
          if(!Number.isInteger(pick)||!q.choices[pick])return;
          const mark=pick!==q.answer?'miss':study.help?'hint':guided(q)?'guided':'clear';
          current.busy=true;
          let first;
          try{first=await SkillReview.tableAnswer({id:study.id,kind:q.kind,pick,mark});}
          finally{current.busy=false;}
          if(current!==study)return;
          study.answers.push(first);
          study.help=false;
          saveReview();
          if(root.isConnected)render('.feedback');
        }
      }
    }

    function resultPanel(v) {
      const r = v.result, won = r.winner === null ? 'Split pot' : r.winner === 0 ? 'You won the pot' : opponent().name + ' won the pot';
      const forecastIndex = decisions.findIndex(forecastFor);
      const switcher = '<details><summary>Change opponent</summary><p>Start a fresh match with 100 chips each. This replaces the current hand review.</p>' +
        Object.entries(HeadsUp.profiles).filter(([id]) => id !== replay.profile).map(([id,p]) =>
          '<button class="btn switch-rival" data-match="' + id + '">' + p.name + ' · ' + p.style +
          '<span>' + p.read + '</span></button>').join('') + '</details>';
      return '<span class="over">Hand complete</span><h2>' + won + '</h2><p>' +
        (r.reason === 'fold' ? (r.winner === 0 ? opponent().name + ' folded.' : 'You folded.') :
          'Your best hand was ' + r.categories[0] + '. ' + opponent().name + ' showed ' + r.categories[1] + '.') +
        '</p><p class="note">Each stack includes the chips awarded.</p><div class="actions"><button class="btn main" data-ui="next">' +
        (v.stacks.includes(0) ? 'Start a new match' : 'Deal next hand') + '</button>' +
        (decisions.length ? '<button class="btn" data-ui="review">Review a decision</button>' : '') + '</div>' +
        (forecastIndex < 0 ? '' : '<button class="plain review-bet" data-ui="forecast">Review your river bet and fold estimate</button>') +
        foldNote + checkOffer() + switcher;
    }

    function reviewPanel() {
      const d = decisions[reviewIndex];
      const options = decisions.map((d, i) => '<option value="' + i + '"' + (i === reviewIndex ? ' selected' : '') +
        '>' + (i + 1) + ' · ' + streets[d.view.street] + ' · ' + d.label + '</option>').join('');
      const forecast = forecastFor(d);
      const equity = () => math(d.view, d.estimate ||= estimateShare(d.view, reviewIndex));
      const explanation = hasRangeExercise(d.view) ? rangeExercise(d) : forecast ?
        foldReview(d, forecast) + '<details><summary>Your equity against a random hand</summary>' + equity() + '</details>' :
        (d.bet ? '<p class="note">No fold estimate for this bet. The board, size, stacks or betting history fall outside our simulation coverage.</p>' : '') + equity();
      const summary = forecast ? 'You bet ' + d.bet + ' into a pot of ' + d.view.pot +
        (forecast.key.endsWith('-checked') ? ' after ' + opponent().name + ' checked.' : ' to open the river.') :
        'At this point you chose to ' + d.label + '.';
      return '<span class="over">Hand review</span><h2>Your decision</h2><label>Decision <select data-review>' +
        options + '</select></label><p>' + summary + '</p>' + explanation +
        '<div class="actions">'+skillsFor(d.view).map(skill=>'<button class="btn" data-drill="'+skill+'">'+
          (skill==='price'?'Practise this call price on a fresh hand':'Practise counting winning rivers')+'</button>').join('')+
        '<button class="btn" data-ui="back">Back to result</button></div>';
    }

    function renderDrill() {
      const task=Practice.build(drill.skill,drill.seed);
      const {board,you,opp}=task.visual.deal;
      const group=(label,cards)=>'<div class="group"><small>'+label+'</small><div class="cards">'+cards.map(c=>card(c)).join('')+'</div></div>';
      const response=drill.answer===null?
        '<div class="actions">'+task.choices.map(answer=>'<button class="btn" data-response="'+answer+'">'+answer+'</button>').join('')+'</div>':
        '<p class="feedback" tabindex="-1">You chose '+drill.answer+'. '+(drill.answer===task.answer?'Correct. ':'The answer is '+task.answer+'. ')+CardNotes.text(task.explain)+'</p>';
      root.innerHTML='<div class="grid practice-grid"><section class="felt"><span class="over">Fresh exercise · Exposed hands</span>'+
        group('Turn board',board)+group('Your cards',you)+group('Mira’s cards',opp)+'</section>'+
        '<section class="panel decision-panel"><span class="over">From hand '+handNumber+' · Decision '+(reviewIndex+1)+'</span><h2 tabindex="-1">'+
        Practice.skills[drill.skill]+'</h2><p>'+task.body+'</p>'+response+
        '<div class="actions"><button class="btn" data-ui="return-review">Return to this decision</button></div></section></div>';
    }
    function render(focus) {
      const v = game.view(0);
      if(v.result){
        if(!study)prepareStudy();
        if(reviewIndex!==null){
          const d=decisions[reviewIndex];
          if(d.view.legal.toCall||forecastFor(d))study.shown[reviewIndex]=true;
        }
        saveReview();
      }
      if(drill){
        renderDrill();
        if(focus)root.querySelector(focus)?.focus();
        return;
      }
      const reviewing = reviewIndex !== null;
      const thinking = !v.result && v.actor === 1;
      const checking=v.result&&study.open;
      const question=checking&&questions[study.at];
      const panel = checking ? checkPanel(question) : reviewing ? reviewPanel() : v.result ? resultPanel(v) : thinking ?
        '<span class="over">Coached table · Local opponent</span><h2>' + opponent().name +
        '’s turn</h2><p>' + opponent().name + ' is choosing an action.</p>' : actionPanel(v);
      root.innerHTML = '<div class="grid practice-grid"><div>' + felt(question ? decisions[question.index].view : reviewing ? decisions[reviewIndex].view : v) +
        '</div><section class="panel decision-panel" aria-label="Decision controls" tabindex="-1">' + panel +
        '</section></div><details class="table-rules"><summary>How does ' + opponent().name + ' play?</summary>' +
        '<p>' + opponent().read + ' Each computer opponent estimates hand strength against random unseen cards and weighs the cost of calling. All decisions run on this device.</p>' +
        '<p>Start with 100 play chips each and swap the button every hand. You can switch opponents between hands. After you open the betting on the river, look for a fold estimate in the review.</p></details>';
      if (!v.result && !thinking && pending.wager !== null) {
        const field = root.querySelector('.wager input[name=amount]');
        if (field) field.value = pending.wager;
      }
      if (focus) (root.querySelector(focus) || root.querySelector('.decision-panel')).focus({preventScroll:true});
      if (thinking) {
        clearTimeout(opponentTimer);
        opponentTimer = setTimeout(() => {
          if (!root.isConnected) return;
          play(HeadsUp.chooseAction(game.view(1), Math.random, replay.profile));
          render('.decision-panel');
        }, 360);
      }
    }

    function take(action) {
      const view = game.view(0);
      if (view.actor !== 0 || view.result) return;
      play(action);
      render('.decision-panel');
    }

    root.addEventListener('input', event => {
      if (event.target.matches('.wager input[name=amount]')) pending.wager = event.target.value;
    });
    root.addEventListener('submit', event => {
      event.preventDefault();
      if (event.target.matches('.wager') && event.target.reportValidity())
        take({type:'raise', to:event.target.elements.amount.valueAsNumber});
    });
    root.addEventListener('change', event => {
      if (event.target.matches('[data-profile]') && canChoose() && validProfile(event.target.value)) {
        replay.profile = event.target.value;
        render('[data-profile]');
      }
      if (event.target.matches('[data-review]')) {
        reviewIndex = Number(event.target.value);
        render('[data-review]');
      }
    });
    root.addEventListener('click', event => {
      const b = event.target.closest('button');
      if (!b) return;
      if(study?.open)return studyAction(b);
      if (b.dataset.move) { take({type:b.dataset.move}); return; }
      const v = game.view(0);
      if (v.result && reviewIndex === null && validProfile(b.dataset.match)) {
        handNumber = 0;
        deal(0, [100,100], b.dataset.match);
        render('[data-profile]');
        return;
      }
      if(b.dataset.prediction && reviewIndex !== null && !drill){
        const d = decisions[reviewIndex];
        if(!d.prediction && hasRangeExercise(d.view) && Object.hasOwn(predictions, b.dataset.prediction)){
          d.prediction = b.dataset.prediction;
          render('.feedback');
        }
        return;
      }
      if(b.dataset.drill && reviewIndex!==null && skillsFor(decisions[reviewIndex].view).includes(b.dataset.drill)){
        drill={skill:b.dataset.drill,seed:randomSeed(),answer:null};
        render('h2');return;
      }
      if(drill && b.dataset.response && !drill.answer){
        const task=Practice.build(drill.skill,drill.seed);
        if(task.choices.includes(b.dataset.response))drill.answer=b.dataset.response;
        render('.feedback');return;
      }
      switch (b.dataset.ui) {
        case 'study':
          if(!v.result||!questions.length||reviewIndex!==null)return;
          study.open=true;
          render('.decision-panel');break;
        case 'return-review': drill=null;render('[data-review]');break;
        case 'hint': pending.hint = !pending.hint; render('[data-ui="hint"]'); break;
        case 'math':
          pending.estimate ||= estimateShare(v,decisions.length);
          if (v.legal.toCall) pending.shown = true;
          render('[data-ui="hint"]'); break;
        case 'review':
          if (!v.result || !decisions.length) return;
          reviewIndex = decisions.length - 1;
          render('[data-review]'); break;
        case 'forecast': {
          if (!v.result) return;
          const index = decisions.findIndex(forecastFor);
          if (index < 0) return;
          reviewIndex = index;
          render('[data-review]'); break;
        }
        case 'back': reviewIndex = null; render('[data-ui="review"]'); break;
        case 'next':
          deal(1 - v.button, v.stacks.includes(0) ? [100, 100] : v.stacks);
          render('.decision-panel'); break;
      }
    });
    render();
  }

  return {mount};
})();
