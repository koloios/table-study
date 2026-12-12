'use strict';

// Optional experiments live beside the decision that motivates them. Each
// change gets a fresh prediction. The graded lesson keeps its own record.
const Probability = (() => {
  function draw(index) {
    const hearts=Poker.deck.filter(c=>c[1]==='♥' && !['A♥','7♥','K♥','4♥'].includes(c));
    const hits=hearts.length, unseen=47, misses=unseen-hits;
    const both=index===1;
    const total=both?unseen*(unseen-1):index===0?unseen:unseen-1;
    const wins=both?hits*(unseen-1)+misses*hits:hits;
    return {
      scene:['Mira has chips left and can bet again. Count only the turn.','Mira is all-in on the flop. You will see both cards.','The turn was 5♠. Count only the river.'][index],
      prompt:'How often will the guaranteed cards complete your flush?',
      options:['9 in 47','756 in 2,162','9 in 46'],answer:index,
      cards:hearts,caption:both?'At least one heart by the river':'Chance of a heart on the next card',wins,total,
      why:both?'A heart on the turn works with any river. A miss needs a heart on the river. The two groups never overlap.':
        index===0?'Five cards are visible. Mira’s hidden cards are still among the 47 unknown cards.':'The spade removes one unknown card and leaves all nine hearts available.',
      math:both?'9 × 46 + 38 × 9 = 756. There are 47 × 46 = 2,162 ordered pairs. Doubling the one-card chance counts the 9 × 8 pairs of hearts twice.':
        '13 − 4 = 9 hearts. Divide by 52 − '+(52-total)+' = '+total+' unknown cards.'
    };
  }

  function outs(index) {
    const deal={...Course.base,opp:index?['K♣','K♦']:Course.base.opp};
    const rivers=Course.outcomes(deal);
    const winners=rivers.filter(r=>r.result>0).map(r=>r.card);
    const dirty=rivers.filter(r=>r.card[1]==='♥' && r.result<0).map(r=>r.card);
    const price=Poker.callPrice(12,4,winners.length/rivers.length);
    return {
      scene:'You hold '+deal.you.join(' ')+' on '+deal.board.join(' ')+'. Mira shows '+deal.opp.join(' ')+' and bets her last 4 into 12.',
      prompt:'At this price, which play earns more on average?',
      options:['Call 4','Fold'],answer:price.ev>0?0:1,
      cards:winners,caption:'Chance of winning on the river',wins:winners.length,total:rivers.length,
      why:(dirty.length?dirty.join(' ')+' complete your flush but pair the board. Mira makes a full house. These are dirty outs.':'All nine hearts beat the aces. Each is a clean out.')+
        ' You need 4 ÷ 20 = 20% to call. Folding adds 0 chips.',
      math:'12 + 4 + 4 = 20 in the final pot. Expected gain = ('+winners.length+' ÷ '+rivers.length+') × 20 − 4 ≈ '+(price.ev>0?'+':'')+price.ev.toFixed(2)+' chips per call. There are no ties.'
    };
  }

  function finesse(index) {
    const kept=[0,25,50][index];
    return {
      scene:'Start with 50 deals where West has K♠ and 50 where East has it. West always plays low without the king. With it, West plays low '+['0%','50%','100%'][index]+' of the time.',
      prompt:'West played low. In the deals that fit, how often does West hold the king?',
      options:['Never','One third','Half'],answer:index,
      caption:'West holds the king after a low play',wins:kept,total:kept+50,
      why:'Keep '+kept+' deals with the king in West and all 50 with it in East. '+(kept===50?'Both groups always produce a low card, so the play tells you nothing new.':'The low play is more common when East has the king.'),
      math:'Of 100 deals, discard the '+(50-kept)+' where West played the king. Divide '+kept+' by the remaining '+(kept+50)+'. This depends on the assumed play with the king.'
    };
  }

  function trumps(index) {
    const rounds=index===0?1:2;
    return {
      scene:'Try a new deal with three missing hearts. You lead A♥. '+['Both defenders follow.','West discards and East follows.','East discards and West follows.'][index]+
        ' You keep the lead with K♥ Q♥. A defender with a trump could ruff your winning club. Dummy needs no ruff.',
      prompt:'How many more rounds of hearts clear the way for the club?',
      options:['One round','Two rounds'],answer:rounds-1,
      caption:'Enemy trumps remaining',wins:rounds,total:3,unit:'cards',
      why:index===0?'Two trumps fell, leaving one. Either defender could hold it. Draw one round, then cash the club.':
        (index===1?'West':'East')+' showed out. '+(index===1?'East':'West')+' started with all three and played one. Draw both before cashing the club.',
      math:'3 − '+(3-rounds)+' = '+rounds+' left. The first trick gives you an exact count. The original 78% described the deal before play.'
    };
  }

  const studies={
    draw:{title:'Replay the flop with a new betting situation',labels:['Turn only','Both cards','After a miss'],build:draw},
    outs:{title:'A new 4-chip call · Does every heart win?',labels:['Mira has aces','Mira has kings'],build:outs},
    finesse:{title:'What did West’s low card tell you?',labels:['Never plays low with K♠','Half the time','Always'],build:finesse},
    trumps:{title:'What changes after one round?',labels:['Both follow','West discards','East discards'],build:trumps}
  };
  function mount(host,kind,initial){
    const study=studies[kind];
    host.classList.add('prob-study','experiment');
    host.innerHTML='<h3>'+study.title+'</h3><div class="prob-switch" role="group" aria-label="'+study.title+'">'+
      study.labels.map(label=>'<button type="button">'+label+'</button>').join('')+'</div>'+
      '<p data-scene></p><p data-question></p><div class="actions" data-predictions></div><div role="status" data-explanation></div>';
    const switches=host.querySelectorAll('.prob-switch button');
    const answerArea=host.querySelector('[data-explanation]');
    function select(index){
      const example=study.build(index);
      switches.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
      host.querySelector('[data-scene]').innerHTML=CardNotes.text(example.scene);
      host.querySelector('[data-question]').textContent=example.prompt;
      const choices=host.querySelector('[data-predictions]');
      choices.innerHTML=example.options.map(option=>'<button type="button" class="btn">'+option+'</button>').join('');
      answerArea.replaceChildren();
      const buttons=choices.querySelectorAll('button');
      buttons.forEach((button,i)=>button.onclick=()=>{
        buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
        const share=example.wins/example.total;
        const count=example.wins.toLocaleString('en-US')+' of '+example.total.toLocaleString('en-US');
        const value=example.unit==='cards'?count:Course.pct(share);
        answerArea.innerHTML='<div class="prob-result"><strong>'+value+'</strong>'+example.caption+'</div>'+
          '<div class="fraction-bar" aria-hidden="true"><span style="width:'+100*share+'%"></span></div>'+
          (example.cards?'<div class="heart-strip">'+CardNotes.hand(example.cards)+'</div>':'')+
          '<p><b>'+(i===example.answer?'Correct. ':'Check again. ')+example.options[example.answer]+'.</b> '+CardNotes.text(example.why)+'</p>'+
          '<details><summary>Show the calculation</summary><p>'+(example.unit==='cards'?'':count+'. ')+example.math+'</p></details>';
      });
    }
    switches.forEach((button,index)=>button.onclick=()=>select(index));
    select(initial ?? (kind==='finesse'?2:kind==='outs'?1:0));
  }
  return {mount,draw,outs,finesse,trumps};
})();
