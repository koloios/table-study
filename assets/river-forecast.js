'use strict';
// A lookup key describes only the opponent's public actions before our bet.
// The same function groups simulated hands and retrieves their counts in review.
const RiverForecast = (() => {
  function group(view, bet) {
    const {seat, actor, street, history, pot, stacks, committed, legal, smallBlind, bigBlind} = view;
    if (seat !== 0 || actor !== seat || street !== 'river' || smallBlind !== 1 || bigBlind !== 2 ||
        committed.some(n => n !== 0) || stacks[0] + stacks[1] + pot !== 200 ||
        Math.min(...stacks) + pot / 2 < 10 || pot > 80 || legal.minRaiseTo === null ||
        !Number.isSafeInteger(bet) || bet < legal.minRaiseTo || bet > Math.min(...stacks) ||
        bet * 10 < pot || bet * 2 > pot * 3) return null;
    let line = 'quiet', checked = false;
    for (const move of history) {
      if (move.seat !== 1) continue;
      if (move.street === 'river') checked = move.type === 'check';
      else if (move.type === 'bet' || move.type === 'raise') line = move.street;
      else if (move.type === 'call' && move.street !== 'preflop') line = 'call';
    }
    return line + (checked ? '-checked' : '');
  }
  // Half-wins keep ties exact. A share equal to the threshold continues.
  function estimate(engine, id, row, pot, bet) {
    if (!row || row.length !== engine.policySamples + 1) return null;
    const threshold = engine.callThreshold(id, bet, pot + 2 * bet);
    const total = row.reduce((sum, n) => sum + n, 0);
    if (total < 250) return null;
    const folds = row.reduce((sum, n, i) =>
      sum + (i / (2 * engine.policySamples) < threshold ? n : 0), 0);
    const rate = folds / total;
    // Wilson interval for the simulated group, conditional on this policy.
    const z = 1.96, k = z * z / total;
    const center = (rate + k / 2) / (1 + k);
    const half = z * Math.sqrt((rate * (1 - rate) + k / 4) / total) / (1 + k);
    return {folds, total, rate, low:Math.max(0, center-half), high:Math.min(1, center+half),
      breakEven:bet / (pot + bet)};
  }

  // Classify only public cards. A straight or better on the board can
  // force ties that the common groups cannot represent.
  function texture(board, poker) {
    if (!Array.isArray(board) || board.length !== 5 || new Set(board).size !== 5 ||
        !board.every(c => poker.deck.includes(c))) return null;
    const category = poker.five(board).category;
    const ranks = board.map(c => c[0]);
    if (category === 'high card') return {id:'high', label:'a high-card board', cards:board};
    if (category === 'one pair' || category === 'three of a kind') {
      const cards = board.filter(c => ranks.indexOf(c[0]) !== ranks.lastIndexOf(c[0]));
      if (cards.length === 3) return {id:'trips', label:'three of a kind', cards};
      return cards.includes(board[4]) ? {id:'riverPair', label:'a pair made on the river', cards} :
        {id:'pair', label:'one pair before the river', cards};
    }
    if (category !== 'two pair') return null;
    const kicker = board.find(c => ranks.indexOf(c[0]) === ranks.lastIndexOf(c[0]));
    const rank = kicker[0];
    const level = '2345678'.includes(rank) ? 'low' : '9TJ'.includes(rank) ? 'middle' : rank;
    const description = {low:'2–8', middle:'9–jack', Q:'queen', K:'king', A:'ace'}[level];
    return {id:'two-'+level, label:'two pair with '+(level==='A'?'an ':'a ')+description+' kicker', cards:[kicker]};
  }

  function review(id, view, bet) {
    const key = group(view, bet);
    if (!key || !Object.hasOwn(HeadsUp.profiles, id)) return null;
    const board = texture(view.board, Poker);
    if (!board) return null;
    const base = estimate(HeadsUp, id, RiverSamples[id]?.[key], view.pot, bet);
    if (!base) return null;
    const row = BoardSamples[id]?.[key]?.[board.id];
    const specific = estimate(HeadsUp, id, row, view.pot, bet);
    return {...(specific || base), key, bet, board, matched:!!specific, baseline:base.rate};
  }
  return {group, estimate, texture, review};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RiverForecast;
