'use strict';

const ValueBetting = (() => {
  const key = 'table-study.intermediate.value.v1';
  // Each listed combination has equal weight after Mira checks the river.
  const guided = {
    board:['K♥','T♠','6♦','3♣','2♥'], hero:['K♦','Q♣'], pot:24, small:8, large:16,
    hands:[['K♣','A♠'],['K♠','J♦'],['T♦','9♠'],['T♣','8♦']]
  };
  const firstRead = {small:[0,1,2,3], large:[0,1,2,3]};
  const secondRead = {small:[0,1,2,3], large:[0,1]};
  const independent = [
    {
      board:['Q♥','9♠','6♦','3♣','2♥'], hero:['Q♦','J♣'], pot:36, small:12, large:24,
      hands:[['Q♣','A♠'],['Q♠','T♦'],['9♦','8♠'],['Q♣','K♦']],
      calls:{small:[0,1,3], large:[0,3]}
    },
    {
      board:['J♦','8♣','5♥','3♠','2♦'], hero:['J♥','Q♠'], pot:32, small:8, large:24,
      hands:[['8♥','7♣'],['J♠','A♣'],['J♣','T♦'],['8♦','9♣']],
      calls:{small:[0,1,2,3], large:[0,1,2,3]}
    },
    {
      board:['A♠','9♦','6♣','4♥','2♦'], hero:['A♥','Q♦'], pot:40, small:10, large:30,
      hands:[['9♥','8♣'],['A♣','J♥'],['A♦','K♣'],['9♣','T♠']],
      calls:{small:[0,1,2,3], large:[1,2]}
    }
  ];
  const actions = ['check','small','large'];
  const label = (deal, action) => action === 'check' ? 'Check back' : 'Bet ' + deal[action];
  function analyze(deal, calls) {
    const heroScore = Poker.best([...deal.board,...deal.hero]).score;
    const results = deal.hands.map(hand => Math.sign(heroScore - Poker.best([...deal.board,...hand]).score));
    return actions.map(action => {
      const wager = action === 'check' ? 0 : deal[action];
      const rows = results.map((result, index) => {
        const folded = wager > 0 && !calls[action].includes(index);
        let chips = deal.pot / 2;
        if (folded) chips = deal.pot;
        else if (result > 0) chips = deal.pot + wager;
        else if (result < 0) chips = -wager || 0;
        return {hand:deal.hands[index], result, folded, chips};
      });
      const ev = rows.reduce((sum, row) => sum + row.chips, 0) / rows.length;
      return {action, rows, ev};
    });
  }
  function opening() { return {stage:0, attempt:0, pick:null, count:null, clean:true, revision:0}; }
  let memory = opening();
  let storageAvailable = true;
  function read() {
    if (!storageAvailable) return memory;
    let raw;
    try { raw = localStorage.getItem(key); } catch { storageAvailable = false; return memory; }
    try {
      const r = JSON.parse(raw);
      if (r && [0,1,2,3].includes(r.stage) && Number.isSafeInteger(r.attempt) && r.attempt >= 0 &&
          Number.isSafeInteger(r.revision) && r.revision >= 0 && (r.pick === null || actions.includes(r.pick)) &&
          (r.count === null || [0,1,2,3,4].includes(r.count)) && typeof r.clean === 'boolean') return r;
    } catch {}
    return opening();
  }
  function save(record) {
    memory = record;
    if (storageAvailable) {
      try { localStorage.setItem(key, JSON.stringify(record)); } catch { storageAvailable = false; }
    }
  }
  function status() {
    const r = read();
    return r.stage === 3 ? 'complete' : r.revision > 0 ? 'resume' : 'new';
  }
  function dealCards(hand) {
    return '<div class="cards">' + hand.map(code => '<span class="card ' + ('♥♦'.includes(code[1]) ? 'red' : '') +
      '" role="img" aria-label="' + CardNotes.name(code) + '">' + (code[0] === 'T' ? '10' : code[0]) +
      '<span>' + code[1] + '</span></span>').join('') + '</div>';
  }
  function opponent(deal, calls) {
    return '<section class="prob-study"><h3>Which hands call?</h3><p>After her check, give each of these four possible holdings a 1 in 4 chance. Mira can call or fold. She never raises in this exercise.</p>' +
      deal.hands.map((hand, i) => '<div class="holding-row">' + CardNotes.hand(hand) + '<span>' +
        (calls.small.includes(i) ? 'Calls ' : 'Folds to ') + deal.small + '</span><span>' +
        (calls.large.includes(i) ? 'Calls ' : 'Folds to ') + deal.large + '</span></div>').join('') + '</section>';
  }
  function select(name, prompt, options) {
    return '<label>' + prompt + '<select name="' + name + '" required><option value="">Choose…</option>' +
      options.map(([value, text]) => '<option value="' + value + '">' + text + '</option>').join('') + '</select></label>';
  }
  const term = chips => chips < 0 ? '− ' + Math.abs(chips) : '+ ' + chips;
  function review(deal, reports, best) {
    return '<h3>Chips earned from this decision</h3><p>A fold earns the ' + deal.pot +
      ' already in the pot. Your uncalled bet comes back. After a call, a win earns the old pot plus Mira’s bet, and a loss costs your bet. Checking takes your hand straight to showdown.</p>' +
      reports.map(({action,rows,ev}) => {
        const sum = rows.map((row,i) => i === 0 ? String(row.chips).replace('-', '−') : term(row.chips)).join(' ');
        const callers = rows.filter(row => !row.folded);
        const conditional = action === 'check' ? '' : '<p>' + callers.length + ' of 4 hands call. Once Mira calls, you beat ' +
          callers.filter(row => row.result > 0).length + ' of those ' + callers.length + ' equally likely holdings.</p>';
        return '<details><summary>' + label(deal, action) + ' · ' + ev + ' chips on average</summary>' + conditional + '<ul>' +
          rows.map(row => '<li>' + CardNotes.hand(row.hand) + ' ' + (row.folded ? 'folds' :
            ((action === 'check' ? '' : 'calls and ') + (row.result > 0 ? 'loses' : row.result < 0 ? 'wins' : 'ties'))) +
            ' · ' + (row.chips < 0 ? 'you lose ' + Math.abs(row.chips) : row.chips === 0 ? 'you gain 0' : 'you gain ' + row.chips) + '</li>').join('') +
          '</ul><p>Each holding has a 25% chance. (' + sum + ') ÷ 4 = ' + ev + ' chips.</p></details>';
      }).join('') + '<p><strong>' + label(deal,best.action) + '</strong> averages ' + best.ev +
      ' chips, the most of the three choices. ' + (best.action === 'large' ?
        'The weaker hands keep calling as the price rises. Their extra chips cover what you lose to a better hand.' :
        best.action === 'small' ? 'Two weaker hands stop paying at the higher price. The smaller bet gets more value from them.' :
        'Both better hands call either bet. Too few weaker hands pay you to make betting profitable compared with checking.') + '</p>';
  }
  function mount(root) {
    document.title = 'Choose a river value bet · Table Study';
    let record = read();
    function render(focus) {
      const {stage, attempt, pick, count, revision} = record;
      const fresh = stage === 2;
      const intro = '<section class="intro"><a href="#intermediate">Intermediate Hold’em</a><h1>Choose a river value bet</h1></section>';
      function change(update) {
        const apply = () => {
          if (root.isConnected === false) return;
          record = read();
          if (record.revision === revision) {
            record = {...record, ...update, revision:revision+1};
            save(record);
          }
          render(true);
        };
        return CourseProgress.withLock(key,apply);
      }
      if (stage === 3) {
        root.innerHTML = intro + '<section class="paper"><h2 tabindex="-1" data-focus>Lesson complete</h2><p>' +
          (record.clean ? 'You read the fresh hand on your first prediction.' : 'You worked through the fresh hand and its calling range.') +
          ' In the mixed session, you will face a river bet and then choose a price of your own.</p>' +
          '<div class="actions"><a class="btn main" href="#intermediate/mixed-river">Play the mixed river session</a><a class="btn" href="#table">Play at the practice table</a><button class="btn" data-replay>Replay with a new hand</button></div></section>';
        root.querySelector('[data-replay]').onclick = () => change({...opening(), attempt:attempt+1});
      } else {
        const deal = fresh ? independent[attempt % independent.length] : guided;
        const calls = fresh ? deal.calls : stage === 0 ? firstRead : secondRead;
        const reports = analyze(deal,calls);
        const best = reports.reduce((a,b) => b.ev > a.ev ? b : a);
        const worseCallers = reports[2].rows.filter(r => !r.folded && r.result > 0).length;
        const correct = pick === best.action && (!fresh || count === worseCallers);
        const prompt = ['What will a bigger bet earn?', 'Would you keep the same size?', 'Which play earns the most?'][stage];
        root.innerHTML = intro + '<div class="grid intermediate-grid"><section class="felt"><div class="row"><span class="over">' +
          ['Guided hand','Same hand · new read','Independent hand'][stage] + ' · River</span><span class="badge">' + deal.pot +
          ' in pot</span></div><h2>At the table</h2><small>Community cards</small>' + dealCards(deal.board) +
          '<small>Your hand</small>' + dealCards(deal.hero) + '<p>Mira checks to you. Only the two of you remain, and both stacks cover either bet.</p>' +
          opponent(deal,calls) + '</section><section class="panel decision-panel"><h2 tabindex="-1"' + (!pick ? ' data-focus' : '') + '>' + prompt + '</h2>' +
          (pick ? '<div class="feedback" tabindex="-1" data-focus><strong>' + (correct ? 'Your prediction checks out.' : 'Compare your prediction with the payouts.') +
            '</strong><p>You chose ' + label(deal,pick).toLowerCase() + '.' + (fresh ? ' You predicted ' + count +
            (count === 1 ? ' weaker hand' : ' weaker hands') + ' would call ' + deal.large + '. You beat ' + worseCallers +
            ' of the hands that call that size.' : '') + '</p></div>' + review(deal,reports,best) +
            '<div class="actions"><button class="btn main" data-next>' + (correct ? ['Change Mira’s calling range','Try an independent hand','Finish lesson'][stage] : 'Try this decision again') + '</button></div>' :
            '<form class="intermediate-fields"><p>' + ['A value bet earns extra chips when a weaker hand calls. Predict which action earns the most on average over these four holdings.',
              'Your cards, the pot and the four possible holdings stay the same. Use Mira’s new responses to choose a price.',
              'Read the four holdings, then compare what a check or either bet will earn.'][stage] + '</p>' +
              select('action','Which action earns the most chips on average?',actions.map(action => [action,label(deal,action)])) +
              (fresh ? select('count','How many hands you beat will call ' + deal.large + '?',[0,1,2,3,4].map(n => [n,n])) : '') +
              '<button type="submit" class="btn main">Check my prediction</button></form>') + '</section></div>';
        if (pick) {
          root.querySelector('[data-next]').onclick = () => change({stage:stage + (correct ? 1 : 0),pick:null,count:null});
        } else {
          root.querySelector('form').onsubmit = event => {
            event.preventDefault();
            const data = new FormData(event.target);
            const action = data.get('action'), n = data.get('count');
            if (!actions.includes(action) || (fresh && !['0','1','2','3','4'].includes(n))) return;
            const accurate = action === best.action && Number(n) === worseCallers;
            return change({pick:action, count:fresh ? Number(n) : null, clean:record.clean && (!fresh || accurate)});
          };
        }
      }
      if (focus) root.querySelector('[data-focus]').focus();
    }
    render(false);
  }
  const completedBefore=()=>read().attempt>0;
  return {mount,completedBefore,status,analyze,guided,firstRead,secondRead,independent};
})();
