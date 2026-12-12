'use strict';

// Guided practice between the worked examples and the independent checks.
// Replay only known actions. Changing a comparison after a prediction is local
// to the illustration, so it cannot replace the original decision.
const BridgeWorkshop=(()=>{
  const titles={score:'Fill in a score slip',game:'Compare two contracts',auction:'Take a seat in the auction'};
  const seats=['North','East','South','West'];
  const signed=n=>(n<0?'−':n>0?'+':'')+Math.abs(n);
  const button=(label,i)=>'<button type="button" class="btn" data-work="'+i+'">'+label+'</button>';
  const handName={'♣':'clubs','♦':'diamonds','♥':'hearts','♠':'spades',NT:'no-trump'};
  function resultName(d){
    return d===0?'Made exactly':d>0?'Made with '+d+' overtrick'+(d===1?'':'s'):'Down '+(-d);
  }
  function slip(q,side){
    const row=(label,value)=>'<div><span>'+label+'</span><strong>'+value+'</strong></div>';
    const bid=q.strain==='NT'?'40'+(q.level>1?' + '+(q.level-1)+' × 30':''):q.level+' × '+q.rate;
    const parts=q.made?row('Bid tricks · '+bid,q.contracted)+
      (q.over?row('Extra tricks · '+q.difference+' × '+q.rate,q.over):'')+
      row(q.game?'Game bonus':'Partscore bonus',q.bonus):
      row('Undertricks · '+(-q.difference)+' × '+(q.vul?100:50),signed(q.penalty));
    return '<div class="score-slip"><strong>'+q.contract+' · '+resultName(q.difference)+'</strong>'+parts+
      '<div class="score-pair"><span>North–South <b>'+signed(side*q.total)+'</b></span><span>East–West <b>'+signed(-side*q.total)+'</b></span></div></div>';
  }
  function strip(q,side){
    return '<span class="over">Undoubled · '+(q.vul?'Vulnerable':'Non-vulnerable')+' declarer</span>'+
      '<h2>'+q.contract+' by '+(side===1?'South':'East')+'</h2>'+
      '<p>'+q.tricks+' tricks won by declarer · '+(side===1?'You declare':'You defend')+'</p>'+
      '<div class="score-strip" aria-hidden="true">'+Array.from({length:13},(_,i)=>'<i class="'+(i<q.tricks?'taken ':'')+(i===q.target-1?'target':'')+'"></i>').join('')+'</div>'+
      '<small>Target · 6 + '+q.level+' = '+q.target+' tricks</small>';
  }
  function scoreTask(s){
    const side=s.round?-1:1;
    const q=s.round?BridgeBoard.scoreSheet('3♦',7,true):BridgeBoard.scoreSheet('2♠',9,false);
    const outcome=resultName(q.difference);
    const table=strip(q,side);
    if(s.step===0)return {table,title:'Mark the result',options:s.round?['Down 1','Down 2','Made exactly']:['Down 1','Made exactly','Made with 1 overtrick'],
      answer:outcome,hint:'Count the difference between the tricks won and the target.',
      why:'Declarer took '+q.tricks+' and needed '+q.target+'. '+outcome+'.'};
    return {table:table+(s.revealed?'':'<h3>'+outcome+'</h3>'),title:'Enter North–South’s score',
      text:s.round?'East–West are vulnerable. Each trick short of the target costs them 100 points.':'Spades pay 30 per trick above six. Add the 50-point bonus for making a partscore.',
      options:s.round?['−200','+200','+100']:['+140','+110','−140'],answer:signed(q.total*side),
      hint:s.round?'A penalty for East–West is a gain for North–South.':'Count two bid tricks and one extra trick, then add the bonus.',
      why:s.round?'East–West lose 200. Your side gains the same amount.':'The overtrick earns another 30. Your contract stays at 2♠.',
      reveal:slip(q,side),penalties:s.round===1,last:true};
  }
  function gameTask(){
    return {title:'What does the higher bid cost?',table:strip(BridgeBoard.scoreSheet('2NT',8,true),1)+
      '<h3>Or play 3NT</h3><p>Same eight tricks · Target 9</p>',
      text:'Your side is vulnerable. You make 2NT exactly. In 3NT you fall one trick short and lose 100 points. How many points do you give up by choosing 3NT?',
      options:['100 points','120 points','220 points'],answer:'220 points',
      hint:'In 2NT you earn 70 plus 50. In 3NT you pay a 100-point penalty. Measure the distance between those scores.',
      why:'2NT scores +120. The failed 3NT scores −100. The change is −100 − 120 = −220. Try nine tricks next and watch which contract pays more.',
      last:true,explore:true};
  }

  function compare(host){
    const pairs=[['2NT','3NT'],['3♥','4♥'],['4♣','5♣']];
    let pair=0,tricks=8,vul=true;
    function switches(group,label,items){
      return '<div class="prob-switch" role="group" aria-label="'+label+'">'+items.map((x,i)=>
        '<button type="button" data-'+group+'="'+i+'">'+x+'</button>').join('')+'</div>';
    }
    host.innerHTML='<h3>Keep the tricks the same</h3>'+
      switches('pair','Contracts',['No-trump','Hearts · Major','Clubs · Minor'])+
      switches('won','Tricks won',[8,9,10,11].map(n=>n+' tricks'))+
      switches('vul','Declarer vulnerability',['Non-vulnerable','Vulnerable'])+
      '<div data-comparison role="status"></div>';
    function draw(){
      const scores=pairs[pair].map(c=>BridgeBoard.scoreSheet(c,tricks,vul));
      const diff=scores[1].total-scores[0].total;
      const rows=scores.map(q=>'<section><h3>'+q.contract+' · Target '+q.target+'</h3>'+
        '<p>Bid value · '+q.value+' points</p><div class="game-meter" aria-hidden="true"><i style="width:'+q.value/1.2+'%"></i></div>'+
        slip(q,1)+'</section>').join('');
      host.querySelector('[data-comparison]').innerHTML='<p>The line marks 100 bid points. Only a made contract earns a bonus.</p>'+
        '<div class="score-compare">'+rows+'</div><p><strong>Choosing '+scores[1].contract+' changes your score by '+signed(diff)+' points.</strong> '+
        (scores[1].made?'The higher contract earns the game bonus. Overtricks in the lower contract cannot earn it.':
          'The higher contract falls short, so you pay a penalty instead of earning bid points.')+'</p>';
      for(const [group,selected] of [['pair',pair],['won',tricks-8],['vul',Number(vul)]])
        host.querySelectorAll('[data-'+group+']').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
    }
    host.querySelectorAll('button').forEach(b=>b.onclick=()=>{
      if(b.dataset.pair!==undefined)pair=Number(b.dataset.pair);
      if(b.dataset.won!==undefined)tricks=8+Number(b.dataset.won);
      if(b.dataset.vul!==undefined)vul=b.dataset.vul==='1';
      draw();
    });
    draw();
  }

  // Keep dealer first and move clockwise. South is the only human caller.
  function auctionGrid(a){
    const first=seats.indexOf(a.auction[0]?.seat || a.turn);
    const order=seats.slice(first).concat(seats.slice(0,first));
    const cells=a.auction.map(c=>c.bid);
    if(!a.ended)cells.push('To call');
    let rows='';
    for(let i=0;i<cells.length;i+=4){
      rows+='<tr>'+order.map((seat,j)=>{
        const value=cells[i+j];
        return '<td'+(value==='To call'?' class="to-call"':'')+'>'+(value||'')+'</td>';
      }).join('')+'</tr>';
    }
    return '<table class="auction-grid"><caption>'+order[0]+' deals · Read each row from left to right</caption><thead><tr>'+
      order.map(seat=>'<th scope="col">'+seat+(seat==='South'?' · You':'')+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
  }
  function auctionTask(s){
    const a=BridgeBoard.readAuction(s.round?'West':'North',s.calls);
    const table='<span class="over">South · Your seat</span><h2>'+(a.ended?'Auction closed':a.turn+' to call')+'</h2>'+
      auctionGrid(a)+'<p>'+(a.ended?'':(a.last?'Last bid · '+a.last.bid+' by '+a.last.seat:'No bid yet')+' · ')+
      a.passes+' consecutive '+(a.passes===1?'pass':'passes')+'</p>';
    if(!a.ended){
      if(a.turn!=='South'){
        const call=a.turn==='North' && a.last?.bid==='1♠'?'2♠':'Pass';
        return {table,title:'Follow the calls',text:'After a bid, three passes in a row close the auction. A new bid starts the pass count again.',
          options:['Show '+a.turn+'’s call'],call};
      }
      const opening=!a.last,raised=a.last?.bid==='2♠';
      return {table,title:'Your call as South',text:opening?
        'Three players have passed without a bid. You are the fourth player. Try passing or opening 1NT and see what happens.':
        raised?'North has raised your spades. Pass or raise again. The other seats will pass after your call.':
        'Try one of these calls. You can pass, raise partner’s hearts or name spades. This exercise tests call order. You’ll choose bids from your cards in the next lesson.',
        options:opening?['Pass','1NT']:raised?['Pass','3♠']:['Pass','1♥','1♠','2♥'],human:true};
    }
    if(!a.last)return {table,title:'What happens now?',options:['North leads','Deal passed out · 0 points','West must open'],
      answer:'Deal passed out · 0 points',hint:'Has anyone named a contract?',why:'Four opening passes end the board. There is no declarer or opening lead. Both sides score zero.',last:true};
    const {contract,declarer,dummy,leader,target}=a;
    const strain=handName[contract.slice(1)];
    const tasks=[
      ['Find the final contract',[...new Set([...a.auction.map(x=>x.bid).filter(b=>b!=='Pass'),'1♣','2NT'])],contract,
        'Find the last bid before the closing passes.','The last bid was '+contract+' by '+a.last.seat+'.'],
      ['Who declares?',seats,declarer,'Look for the first player on the winning side to name '+strain+'.',declarer+' named '+strain+' first for the winning side.'],
      ['Who is dummy?',seats,dummy,'Find declarer’s partner across the table.',dummy+' sits opposite '+declarer+'. Dummy appears after the lead.'],
      ['Who leads first?',seats,leader,'Move clockwise one seat from declarer.',leader+' sits on '+declarer+'’s left and makes the opening lead.'],
      ['How many tricks must declarer take?',['7','8','9','10'],String(target),'Start with six, then add the level.','6 + '+contract[0]+' = '+target+' tricks.']
    ];
    const [title,options,answer,hint,why]=tasks[s.step];
    const facts=['Contract · '+contract,'Declarer · '+declarer,'Dummy · '+dummy,'Lead · '+leader,'Target · '+target];
    return {table:table+'<p>'+facts.slice(0,s.step+Number(s.revealed)).join(' · ')+'</p>',title,options,answer,hint,why,last:s.step===4};
  }

  const task=s=>s.id==='auction'?auctionTask(s):s.id==='score'?scoreTask(s):gameTask();
  function initial(id,round=0){
    return {id,round,step:0,history:[],calls:round?['Pass','Pass','Pass']:['1♥','Pass'],revealed:false,hint:false};
  }
  const finalRound=s=>s.id==='game'||s.round===1;
  function advance(s,action){
    const t=task(s);
    if(s.revealed){
      if(action!=='next' || t.last && finalRound(s))return false;
      if(t.last){
        const history=s.history;
        Object.assign(s,initial(s.id,1),{history});
      }
      else {s.step++;s.revealed=false;s.hint=false;}
      return true;
    }
    if(action==='hint' && t.hint && !s.hint){s.hint=true;return true;}
    if(!t.options.includes(action))return false;
    if(t.human || t.call){
      const call=t.call || action;
      if(!BridgeBoard.readAuction(s.round?'West':'North',[...s.calls,call])){
        if(s.illegal)return false;
        s.illegal=true;return true;
      }
      s.illegal=false;
      s.calls.push(call);
      return true;
    }
    s.history.push({title:t.title,choice:action,answer:t.answer,hint:s.hint,why:t.why,round:s.round,
      calls:s.id==='auction' && s.step===0?s.calls.slice():null});
    s.revealed=true;
    return true;
  }
  function resume(id,actions){
    if(!Object.hasOwn(titles,id) || !Array.isArray(actions) || actions.length>64)return null;
    const s=initial(id);
    for(const action of actions)if(!advance(s,action))return null;
    return s;
  }
  function mount(host,s,act,finish,replay){
    const t=task(s), last=s.history.at(-1);
    const final=t.last && finalRound(s);
    const label=final?(replay?'Finish practice':'Continue to the checks'):t.last?(s.id==='score'?'Score as a defender':'Try three opening passes'):'Continue';
    const controls=s.revealed?'<div class="feedback" tabindex="-1" data-feedback>'+
      '<strong>'+(last.choice===last.answer?'Correct · '+last.answer:'You chose '+last.choice+'. The answer is '+last.answer+'.')+'</strong><p>'+last.why+'</p></div>'+
      (t.explore?'<p>Change one fact in the comparison below.</p>':'')+
      '<button class="btn main" data-work="'+(final?'finish':'next')+'">'+label+'</button>':
      '<div class="actions">'+t.options.map(button).join('')+'</div>'+
      (s.illegal?'<p class="feedback" role="status">North already bid 1♥. A bid must be higher. At the same level, spades outrank hearts. You can also bid at a higher level or pass. South still calls.</p>':'')+
      (t.hint?(s.hint?'<p class="note">Hint · '+t.hint+'</p>':'<button class="plain" data-work="hint">Hint</button>'):'');
    host.innerHTML='<div class="grid bridge-work"><section class="felt">'+t.table+(s.revealed && t.reveal || '')+'</section>'+
      '<section class="panel"><span class="over">Practice'+(s.id==='game'?'':' · '+(s.round+1)+' of 2')+'</span><h2 tabindex="-1" data-focus>'+t.title+'</h2>'+
      (t.text?'<p>'+t.text+'</p>':'')+controls+'</section></div>'+
      (s.revealed && t.explore?'<section class="prob-study" data-explore></section>':'')+
      (s.revealed && t.penalties?'<section class="prob-study"><h3>If East–West were non-vulnerable</h3><p>East still takes seven tricks in 3♦. Compare the two penalties from your seat.</p><div class="score-compare">'+
        [false,true].map(v=>'<section><strong>East–West '+(v?'vulnerable':'non-vulnerable')+'</strong>'+slip(BridgeBoard.scoreSheet('3♦',7,v),-1)+'</section>').join('')+'</div></section>':'');
    if(s.revealed && t.explore)compare(host.querySelector('[data-explore]'));
    host.querySelectorAll('[data-work]').forEach(b=>b.onclick=()=>{
      const cmd=b.dataset.work;
      if(cmd==='finish')return finish();
      const action=t.options[cmd]??cmd;
      if(s.illegal && action==='1♥')return;
      act(action);
    });
  }
  function review(s){
    return '<details class="bridge-reference"><summary>Review your practice</summary>'+s.history.map(h=>
      (s.id==='score' && h.title==='Mark the result'?'<h3>'+(h.round?'East played 3♦ · 7 tricks':'South played 2♠ · 9 tricks')+'</h3>':'')+
      (h.calls?'<div class="felt">'+auctionGrid(BridgeBoard.readAuction(h.round?'West':'North',h.calls))+'</div>':'')+
      '<p><strong>'+h.title+'</strong> · '+h.choice+(h.hint?' · Hint used':'')+'<br>'+h.why+'</p>').join('')+'</details>';
  }
  // Match the public calls and outcomes in the original written examples.
  // Keep the score hidden until the learner has chosen an answer.
  function illustration(id,i,accepted){
    if(id==='auction'){
      const examples=[
        ['South','1♥ Pass 2♥ Pass Pass Pass'],
        ['North','1♦ Pass 1♠ Pass 2♠ Pass Pass Pass'],
        ['East','Pass Pass Pass'],
        ['East','1♣ Pass 1♥ Pass 2♥ Pass Pass Pass'],
        null,['North','1NT Pass 3NT Pass Pass Pass']
      ];
      const example=examples[i];
      return example?auctionGrid(BridgeBoard.readAuction(example[0],example[1].split(' '))):'';
    }
    if(!accepted)return '';
    if(id==='score'){
      const examples=[['2♥',8,false,1],['2♥',9,false,1],null,['3♣',8,true,-1],['2♦',9,false,1],['1NT',6,false,-1]];
      if(i===2)return '<p>Down one · East–West declare</p><div class="score-pair"><span>Non-vulnerable <b>+50 for you</b></span><span>Vulnerable <b>+100 for you</b></span></div>';
      const [contract,tricks,vul,side]=examples[i];
      return slip(BridgeBoard.scoreSheet(contract,tricks,vul),side);
    }
    if(id==='game' && i<2)return slip(BridgeBoard.scoreSheet(i?'3NT':'2NT',9,false),1);
    return '';
  }
  return {titles,resume,mount,review,illustration,auctionGrid,slip};
})();
