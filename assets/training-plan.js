'use strict';

// All items use the same authored examples and answer keys as spaced review.
// Keep the evidence that prompted a plan fixed until the last decision.
function createTrainingPlan({skills,exercise,grade,record,active,when,receipt,variant,labels}){
  // Each skill has a goal, a related application and a reason for the link.
  const routes={
    price:['Find the share of the final pot that covers a call.','turn','Use the price to decide whether a turn call earns chips.'],
    horizon:['Count the cards you are guaranteed to see.','outs','With just one card left, count which rivers actually win.'],
    outs:['Separate winning rivers from splits and losses.','turn','Compare the value of those rivers with the cost of a call.'],
    turn:['Compare your river chances with the price of a turn call.','flop','Try the same comparison with two cards still to come.'],
    flop:['Value a flop call when both remaining cards are guaranteed.','horizon','Check how many cards the price of a flop call guarantees.'],
    kicker:['Read the best five cards when the board shows two pairs.','value','Use hand strength to decide which calls would pay you.'],
    catch:['Compare bluff frequency with the price of calling.','bluff','Take the bettor’s seat and work out how often a bluff must succeed.'],
    bluff:['Compare expected folds with the break-even point for a bluff.','catch','Switch seats and decide whether to call a possible bluff.'],
    value:['Weigh calls from weaker hands against calls from stronger hands.','kicker','Check which player wins when the board supplies both pairs.'],
    range:['Update the possible hands after a new card and a bet.','weighted','Use the updated weights to price a turn call.'],
    weighted:['Weight the possible hands before valuing a call.','range','Check why one holding becomes more likely after a bet.'],
    plan:['Decide in advance how to respond to a turn bet.','continue','Bring that turn plan back to the original flop decision.'],
    continue:['Include future turn decisions in the value of a flop call.','plan','Make the turn decision that affects the flop call.']
  };
  const kinds=Object.keys(routes);
  const count=(list,mark)=>list.filter(m=>m===mark).length;
  const name=k=>skills.get(k).name;
  const repeated=e=>count(e.recent,'miss')>=2||e.tableMiss>=2&&e.recent.includes('miss');
  function evidence(book,kind){
    const recent=book.stats[kind]?.recent.slice()||[];
    const hands=new Map();
    if(Array.isArray(book.table))for(const r of book.table){
      if(receipt(r)&&r.kind===kind&&!hands.has(r.id))hands.set(r.id,r.mark);
    }
    const table=[...hands.values()].slice(-5);
    return {recent,tableCount:table.length,tableMiss:count(table,'miss')};
  }
  function suggest(book,day){
    const options=kinds.map(kind=>{
      const s=book.stats[kind],e=evidence(book,kind),last=e.recent.at(-1);
      const due=s&&s.due<=day;
      // A successful retry gets a rest. A fresh miss can reopen it.
      const rested=last==='clear'&&!due;
      const hints=count(e.recent,'hint'),misses=count(e.recent,'miss');
      const rank=rested?8:repeated(e)?0:misses&&hints?1:last==='miss'?2:
        hints>=2?3:last==='hint'?4:last==='guided'?5:due?6:7;
      return {kind,e,rank,errors:misses,day:s?.due??0};
    });
    options.sort((a,b)=>a.rank-b.rank||(a.rank===8?0:b.errors-a.errors)||a.day-b.day);
    const {kind,e,rank}=options[0];
    return {kind,...e,reason:['repeat','mixed','miss','hints','hint','guided','due','new','extra'][rank]};
  }
  function why(f){
    const n=f.recent.length;
    if(f.reason==='repeat'&&f.tableMiss>=2)return 'You missed this skill in '+f.tableMiss+' of the last '+f.tableCount+' Practice Table hands where you checked it.';
    if(f.reason==='repeat'||f.reason==='mixed'||f.reason==='hints'){
      const m=count(f.recent,'miss'),h=count(f.recent,'hint');
      return 'Last '+n+' attempts · '+[m&&m+(m===1?' miss':' misses'),h&&h+(h===1?' hint':' hints')].filter(Boolean).join(' · ')+'.';
    }
    return {
      miss:'You missed the last question on this skill. Try another example.',
      hint:'You used a hint last time. Try the first decision on your own.',
      guided:'Your last correct answer was guided. Try this skill independently.',
      due:'This skill is due for another check.',
      new:f.kind==='price'?'Start with the price of a call. You’ll use it on every street.':'You haven’t tried this skill yet. It’s next in the practice sequence.',
      extra:'You’re caught up. This optional session revisits a skill coming due soon.'
    }[f.reason];
  }
  function start(book,day){
    if(active(book.plan))return;
    const focus=suggest(book,day);
    const items=Array.from({length:3},()=>({kind:focus.kind}));
    book.plan={id:(book.plan?.id||0)+1,focus,items,answers:[],at:0,hint:false};
    items[0].n=choose(book,0);
  }
  // Exclude three recent templates, earlier steps and a queued review of
  // the same skill. A retest uses a different deal even after an interruption.
  function choose(book,i){
    const {items}=book.plan,kind=items[i].kind;
    const used=book.stats[kind]?.used||[];
    const blocked=new Set([...used,...items.slice(0,i).map(m=>m.n)]);
    if(active(book.run))for(const item of book.run.items)if(item.kind===kind)blocked.add(item.n);
    const offset=used.length?(used.at(-1)+5)%8:(i+4)%8;
    const choices=Array.from({length:8},(_,k)=>(offset+k)%8).filter(n=>!blocked.has(n));
    if(i&&kind==='price'){
      const price=n=>{
        const d=skills.get(kind).lesson.deal(kind,n);
        return d.jam/(d.pot+2*d.bet+2*d.jam);
      };
      const earlier=items.slice(0,i).filter(item=>item.kind===kind).map(item=>price(item.n));
      return choices.find(n=>!earlier.includes(price(n)))??choices.find(n=>price(n)!==earlier[0])??choices[0];
    }
    if(i===2&&kind==='horizon')return choices.find(n=>n%2!==items[0].n%2)??choices[0];
    return choices[0];
  }
  const coached=(plan,i)=>i===1&&plan.items[1].kind===plan.focus.kind;
  function act(book,day,action,pick){
    if(action==='start')return start(book,day);
    const plan=book.plan;
    if(!active(plan))return;
    const {at,answers,items}=plan;
    if(answers.length>at){
      if(action==='next'){
        plan.at++;
        if(active(plan))items[plan.at].n=choose(book,plan.at);
      }
      return;
    }
    if(action==='hint'&&!coached(plan,at))plan.hint=true;
    if(action!=='answer')return;
    const item=items[at],{lesson,d,r}=exercise(item);
    if(!lesson.options(d).includes(pick))return;
    const a={pick,help:plan.hint};
    answers.push(a);
    plan.hint=false;
    const mark=grade(r,a,coached(plan,at));
    if(at===0&&mark==='clear')items[1].kind=routes[item.kind][1];
    record(book,{kind:item.kind,variant:item.n,mark},day);
  }
  function valid(plan,stats){
    const f=plan?.focus,at=plan?.at;
    const small=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
    if(!Number.isSafeInteger(plan?.id)||plan.id<1||!kinds.includes(f?.kind)||!small(at,3)||
      !['repeat','mixed','miss','hints','hint','guided','due','new','extra'].includes(f.reason)||
      !Array.isArray(f.recent)||f.recent.length>5||f.recent.some(m=>!['miss','hint','clear','guided'].includes(m))||
      !small(f.tableCount,5)||!small(f.tableMiss,f.tableCount)||
      !Array.isArray(plan.items)||plan.items.length!==3||!Array.isArray(plan.answers)||
      plan.answers.length>3||![at,at+1].includes(plan.answers.length)||typeof plan.hint!=='boolean'||
      plan.hint&&(at===3||plan.answers.length>at||plan.items[1]?.kind===f.kind&&at===1))return false;
    const used=new Set();
    let middle=f.kind;
    return plan.items.every((item,i)=>{
      if(item?.kind!==(i===1?middle:f.kind))return false;
      if(i>at)return item.n===undefined;
      if(!variant(item.n)||used.has(item.n))return false;
      used.add(item.n);
      if(i>=plan.answers.length)return true;
      const a=plan.answers[i],{lesson}=skills.get(item.kind);
      if(!stats[item.kind]||coached(plan,i)&&a?.help||typeof a?.help!=='boolean'||!lesson.options(lesson.deal(item.kind,item.n)).includes(a.pick))return false;
      if(i===0&&grade(exercise(item).r,a)==='clear')middle=routes[f.kind][1];
      return true;
    });
  }
  // Work the first step with the learner, leaving the final comparison open.
  function method(d,r){
    const {kind,bet,pot,jam}=d;
    const cards=CardNotes.hand;
    const pct=n=>(100*n).toFixed(1)+'%';
    if(kind==='price')return 'Start with the current '+r.m.pot+' chips. The bet and call add '+jam+' each.<br>Final pot = '+r.m.pot+' + '+jam+' + '+jam+' = '+r.m.finalPot+'<br>Now divide '+jam+' by '+r.m.finalPot+'.';
    if(kind==='horizon')return (d.both?'Calling ends the betting. Count two chances.':'A turn bet could stop you. Count one chance.')+
      ' The '+r.hits.length+' cards that complete your draw are '+cards(r.hits)+'.<br>'+
      (d.both?'Subtract the chance of missing twice from 1. Start with '+r.misses+' misses out of 47.':'Divide '+r.hits.length+' by the 47 unseen cards.');
    if(kind==='outs')return 'Start with the suit of '+CardNotes.card(d.hero[0])+'. Of the 13 cards of that suit, '+
      [...d.hero,...d.board,...d.other].filter(c=>c[1]===d.hero[0][1]).length+' are visible. Remove rivers that give your opponent a better hand, then look for wins without a flush.';
    if(kind==='flop'||kind==='turn')return 'A split earns half the pot. Your average share is ('+r.wins+' + ½ × '+r.ties+') ÷ '+r.total+' ≈ '+pct(r.equity)+'.<br>Compare that share with '+bet+' ÷ '+r.finalPot+'.';
    if(kind==='bluff')return 'Risk '+bet+' to win '+pot+'. Break-even folds = '+bet+' ÷ ('+pot+' + '+bet+') ≈ '+pct(r.forecast.breakEven)+'. Is the estimated fold rate higher?';
    if(kind==='catch')return 'Bluffs account for '+d.bluffs+' of ten bets, so you win '+pct(d.bluffs/10)+' of calls. Compare that with the price of '+bet+' ÷ '+r.finalPot+'.';
    if(kind==='value')return 'Each weaker call adds '+bet+' chips compared with checking. Each stronger call costs '+bet+'. Compare '+d.weak+' weaker calls with '+d.strong+' stronger calls.';
    if(kind==='kicker')return 'Set aside the four cards forming two pairs. Compare the fifth board card '+CardNotes.card(d.board[4])+' with your '+cards(d.hero)+' and the other hand '+cards(d.other)+'.';
    if(kind==='range')return 'The new card is '+CardNotes.card(d.turn)+'. Remove any holding that contains it. If both remain, compare how frequently each bets.';
    if(kind==='plan'||kind==='weighted')return 'Calling costs '+jam+' for a final pot of '+r.m.finalPot+'. The price is '+pct(r.t.breakEven)+'. '+(kind==='plan'?'Compare it with your estimated share.':'Weight the surviving hands by their betting frequencies before comparing your share.');
    return 'Add the two contributions. Take '+r.m.free.toFixed(3)+' plus '+r.m.paid.toFixed(3)+' chips, then subtract the '+bet+' chips needed to call.';
  }
  const destination=book=>book.plan&&!active(book.plan)?'intermediate/training/next':'intermediate/training';
  function invitation(book,day){
    const run=book.plan,ongoing=active(run),f=ongoing?run.focus:suggest(book,day);
    const line=ongoing?'Decision '+(run.at+1)+' of 3':why(f);
    return '<div class="review-link plan-link"><div><strong>Training plan · '+name(f.kind)+'</strong><div>'+line+'</div></div>'+
      '<a class="btn" href="#'+destination(book)+'">'+(ongoing?'Resume training':'See training plan')+'</a></div>';
  }
  function preview(f){
    const [goal,related]=routes[f.kind];
    return '<div class="grid plan-preview"><section class="felt"><span class="over">Your focus · 3 decisions</span>'+
      '<h2>'+name(f.kind)+'</h2><p>'+goal+'</p><p class="plan-reason">'+why(f)+'</p>'+
      '<button class="btn main" data-review-action="start">Start training</button></section>'+
      '<section class="panel"><h2>How this plan works</h2><ol class="plan-steps">'+
      '<li><strong>Try it</strong><span>Make one decision. Ask for a hint if you need it.</span></li>'+
      '<li><strong>Build on it</strong><span>A miss or hint leads to a guided example. A correct answer on your own leads to “'+name(related)+'”.</span></li>'+
      '<li><strong>Try again</strong><span>Return to the first skill with different cards. Compare both attempts.</span></li></ol></section></div>';
  }
  const stages=['First try','Guided example','Try again'];
  const stage=(p,i)=>i===1&&!coached(p,i)?'Related skill':stages[i];
  function home(book,day,group,report,upcoming=false){
    const plan=book.plan,focus=suggest(book,day),next=preview(focus);
    const note='<details><summary>How is my focus chosen?</summary><p>We look at the latest five answers per skill, including hand checks, and the latest five available checks of that skill on separate Practice Table hands. Repeated misses come first, followed by other misses and hints. A correct answer on your own gives that skill a rest until it comes due.</p>'+
      '<p>When you have no trouble spots, the plan picks a due skill or introduces a new one. Your first answers update Your review. A new plan replaces this plan’s replay and keeps your skill history.</p></details>';
    if(!plan||upcoming)return '<div class="review-home">'+next+
      (plan?'<p>Starting a new plan replaces the previous replay. Your skill history stays intact. <a href="#intermediate/training">Review previous training</a></p>':'')+note+'</div>';
    const marks=plan.answers.map((a,i)=>grade(exercise(plan.items[i]).r,a,coached(plan,i)));
    const clear=marks.filter(m=>m==='clear').length;
    const kind=plan.focus.kind,stat=book.stats[kind];
    const improvement={
      clear:'You solved both focus hands independently.',
      miss:'You missed the first hand and solved the last one on your own.',
      hint:'You needed a hint at first and solved the final hand independently.'
    };
    const summary=marks[2]==='clear'?improvement[marks[0]]:
      marks[2]==='hint'?'You solved the final hand with a hint. Try it again without help when it comes due.':
      'Reopen the final hand below. Work through its calculation before trying another example.';
    return '<div class="review-home"><div class="grid"><section class="felt"><span class="over">Training complete · '+clear+' of 3 independent</span>'+
      '<h2>'+name(kind)+'</h2><p>'+summary+'</p><p class="plan-reason">Next check · '+when(stat.due,day)+'</p>'+
      '<a class="btn main" href="#intermediate/review">'+(active(book.run)?'Resume review':'See review schedule')+'</a></section>'+
      '<section class="panel"><h2>What changed?</h2><p>'+why(plan.focus)+'</p>'+
      '<ol class="plan-steps">'+marks.map((mark,i)=>'<li><strong>'+stage(plan,i)+' · '+labels[mark]+'</strong><span>'+name(plan.items[i].kind)+'</span></li>').join('')+'</ol></section></div>'+
      '<details class="plan-next"><summary>Next training plan · '+name(focus.kind)+'</summary>'+next+'</details>'+report(plan,group,true)+note+'</div>';
  }
  return {suggest,why,act,valid,coached,routes,stage,home,invitation,method,destination};
}
