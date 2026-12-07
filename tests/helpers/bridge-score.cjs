'use strict';

const assert = require('node:assert/strict');

// Independent raw duplicate scoring for the partscore and game exercises.
function declarerScore(level, strain, tricks, vulnerable, doubled=false) {
  const difference = tricks - (level + 6);
  if (difference < 0) {
    if (!doubled) return difference * (vulnerable ? 100 : 50);
    const penalties = vulnerable ? [200,300,300] : [100,200,200];
    return -Array.from({length:-difference}, (_,i) => penalties[i] || 300).reduce((a,b) => a+b);
  }
  assert(!doubled, 'This fixture scores only undoubled makes');
  const per = ['♣','♦'].includes(strain) ? 20 : 30;
  const contracted = level * per + (strain === 'NT' ? 10 : 0);
  const bonus = contracted < 100 ? 50 : (vulnerable ? 500 : 300);
  return contracted + per * difference + bonus;
}

module.exports = declarerScore;
