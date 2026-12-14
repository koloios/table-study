'use strict';

// All session decisions are scored against explicit lesson assumptions. No
// outcomes, cards or choices from the free-play table feed the scheduler.
const AdaptivePractice = (() => {
  const lesson = OpponentLessons;
  const key = 'table-study.adaptive-river.v1';
  const kinds = ['bluff','value','catch','kicker'];
  const seats = ['ivo','sol','nia','mira'];
  const topics = lesson.topics;

  // Rank templates keep example holdings disjoint. Each row is a five-card
  // board followed by a hand and any exposed comparison hands.
  const deals = {
    bluff: [
      'Q9632 87','J8523 76','K9742 86','AT642 87',
      'Q9542 76','KJ732 98','T7532 96','A9632 87'
    ],
    value: [
      'Q8532 QT Q9 QA','K9742 KJ KT KA','A8632 AJ AT AK','J9523 JQ JT JK',
      'T7542 TJ T9 TA','Q9643 QJ QT QK','A9752 AQ AJ AK','K8632 KT K9 KQ'
    ],
    catch: [
      'K9532 KJ 87 KA','Q9742 QT 86 QK','A8523 AJ 76 AQ','JT632 JQ 98 JA',
      'K8642 KQ T9 KA','Q7532 Q9 86 QA','A9743 AT 86 AK','J8623 JT 97 JQ'
    ],
    kicker: [
      'J8J83 K6 T4','T5T5A Q7 K4','97974 T6 K3','6Q6QA T5 J3',
      '8K8K4 J6 A2','59593 Q4 T7','T7T7K J3 Q2','48486 A3 T7'
    ]
  };
  const suits = ['♣','♥','♦','♠'];
  function deal(kind, round, follow=false) {
    const n=(round%8+(follow?3:0))%8;
    const rotation=(Math.floor(round/8)+kinds.indexOf(kind)+n)%4;
    const id=seats[(kinds.indexOf(kind)+n)%4];
    const hand=(ranks,offset)=>Array.from(ranks,(rank,i)=>rank+suits[(rotation+offset+i)%4]);
    const [board,hero,one,two]=deals[kind][n].split(' ');
    const d={kind,id,board:hand(board,0),hero:hand(hero,1)};
    if(kind==='kicker')return {...d,other:hand(one,2),pot:12,bet:6};
    if(kind==='bluff'){
      const called=[1,4,6].includes(n);
      const bet=[4,8,6,3,6,12,4,8][n];
      return {...d,called,first:n===2||n===7,pot:called?24:12,bet};
    }
    d.worse=hand(one,2);
    d.better=hand(two,3);
    if(kind==='value'){
      const [pot,bet,weak,strong]=[
        [18,6,6,2],[24,12,2,3],[12,8,4,2],[32,16,1,3],
        [20,15,3,4],[30,10,4,3],[28,14,2,4],[24,6,3,2]
      ][n];
      return {...d,pot,bet,weak,strong};
    }
    const [pot,bet,bluffs]=[
      [24,24,3],[12,6,2],[24,12,1],[18,6,3],
      [20,20,3],[20,5,2],[32,8,2],[18,12,2]
    ][n];
    return {...d,pot,bet,bluffs};
  }

  function label(d,pick){
    if(pick==='them')return HeadsUp.profiles[d.id].name;
    return lesson.labels[pick]+(['call','bet'].includes(pick)?' '+d.bet:'');
  }

  function measure(d,r){
    const kind=d.kind;
    const pct=n=>(n*100).toFixed(1)+'%';
    const headings={
      bluff:['Folds','Bluff needs'],value:['Weaker calls','Stronger calls'],
      catch:['Bluffs','Call needs'],kicker:['Your kicker','Their kicker']
    }[kind];
    const kicker=best=>CardNotes.card(best.cards.find(c=>best.cards.filter(x=>x[0]===c[0]).length===1));
    let pair;
    if(kind==='bluff')pair=[pct(r.forecast.rate),pct(r.forecast.breakEven)];
    if(kind==='value')pair=[d.weak,d.strong];
    if(kind==='catch')pair=[pct(d.bluffs/10),pct(r.breakEven)];
    if(kind==='kicker')pair=[kicker(r.mine),kicker(r.theirs)];
    return {headings,pair};
  }
  return createAdaptivePractice({
    key, kinds, deal, label, measure, topics, attempts:lesson.attempts, maxAttempts:lesson.steps.length,
    analyze:lesson.analyze, question:lesson.question, situation:lesson.situation,
    explain:(d,r)=>lesson.explain(d,r,true),
    options:d=>lesson.options(d.kind),
    street:()=>'River', title:'Adaptive practice', subtitle:'River practice', report:'Your river decisions',
    intro:'Face four opponents. Two follow-up hands focus on misses and decisions you made with a hint.',
    links:'<a href="#intermediate/styles">Revisit playing styles</a> · <a href="#intermediate/draws">Flop and turn practice</a>'
  });
})();

// Four initial decisions and two follow-ups share the same scheduler, review
// and first-answer protection. Each track owns its data and storage key.
function createAdaptivePractice(lesson){
  const {key,kinds,topics,deal,label}=lesson;
  const marks=['miss','lesson','hint','new','clear'];
  const size=6;
  // Preserve the latest result per skill. New Unit 4 misses can raise the
  // priority again, but old lesson errors cannot undo a successful retry.
  function start(previous=null, attempts=lesson.attempts?.()||[]){
    const round=previous?previous.round+1:0;
    const prior=previous?latest(previous):kinds.map(()=>'new');
    for(const attempt of attempts.slice(previous?.seen||0)){
      const i=kinds.indexOf(attempt.kind);
      if(!attempt.correct && prior[i]!=='miss')prior[i]='lesson';
      else if(prior[i]==='new')prior[i]='clear';
    }
    return {round,prior,seen:attempts.length,answers:[],hint:false,at:0};
  }

  function result(d,attempt){
    return lesson.analyze(d).answer!==attempt.pick?'miss':attempt.help?'hint':'clear';
  }

  function order(state){
    const rotated=kinds.slice(state.round%4).concat(kinds.slice(0,state.round%4));
    const priority=kind=>marks.indexOf(state.prior[kinds.indexOf(kind)]);
    return rotated.sort((a,b)=>priority(a)-priority(b));
  }

  function plan(state){
    const opening=order(state);
    const hands=opening.map(kind=>deal(kind,state.round));
    if(state.answers.length<4)return hands;
    // Both retries come from the first four hands. Preserve the opening
    // order on equal scores so an earlier miss gets a longer gap.
    const candidates=hands.map((d,i)=>({kind:d.kind,from:i,mark:result(d,state.answers[i])}));
    candidates.sort((a,b)=>marks.indexOf(a.mark)-marks.indexOf(b.mark));
    for(const {kind,from,mark} of candidates.slice(0,2))
      hands.push({...deal(kind,state.round,true),from,mark});
    return hands;
  }

  function latest(state){
    const report=state.prior.slice();
    const hands=plan(state);
    state.answers.forEach((answer,i)=>{
      report[kinds.indexOf(hands[i].kind)]=result(hands[i],answer);
    });
    return report;
  }

  function valid(s){
    if(!Number.isSafeInteger(s?.round)||s.round<0||s.round>1000000||
       !Number.isInteger(s.seen)||s.seen<0||s.seen>(lesson.maxAttempts||0)||
       !Array.isArray(s.prior)||s.prior.length!==4||!s.prior.every(m=>marks.includes(m))||
       !Array.isArray(s.answers)||s.answers.length>size||typeof s.hint!=='boolean'||
       !Number.isInteger(s.at)||s.at<0||s.at>size||
       !(s.at===s.answers.length||s.at===s.answers.length-1)||
       (s.hint&&(s.at!==s.answers.length||s.at===size)))return false;
    const opening=order(s);
    // Validate all four picks before using them to schedule follow-ups.
    for(const [i,a] of s.answers.entries()){
      if(typeof a?.help!=='boolean')return false;
      const d=i<4?deal(opening[i],s.round):plan(s)[i];
      if(!lesson.options(d).includes(a.pick))return false;
    }
    return true;
  }

  let persistent=true,memory=null;
  function load(){
    if(!persistent)return memory;
    let raw;
    try {raw=localStorage.getItem(key);}catch{persistent=false;return memory;}
    try {const value=JSON.parse(raw);memory=valid(value)?value:null;}catch{memory=null;}
    return memory;
  }
  function status(){
    const saved=load();
    return !saved?'new':saved.at===size?'complete':'resume';
  }

  const phrase={
    miss:'Your last session ended with a miss on this skill.',
    lesson:'You missed this skill in Playing styles.',
    hint:'You used a hint for this skill last time.',
    new:'This is your first check on this skill.',
    clear:'Try applying this skill to different cards.'
  };
  const markText={miss:'Revisit',hint:'With a hint',clear:'Independent'};
  function why(state,d){
    if(d.from===undefined)return phrase[state.prior[kinds.indexOf(d.kind)]];
    return 'Hand '+(d.from+1)+(d.mark==='miss'?' was a miss. Try again against a different opponent.':
      d.mark==='hint'?' used a hint. Try this one on your own.':' went well. See if the same idea applies here.');
  }
  function compare(hands,index){
    const {from}=hands[index];
    if(from===undefined)return '';
    const {headings}=lesson.measure(hands[index],lesson.analyze(hands[index]));
    function row(i){
      const d=hands[i];
      const {pair}=lesson.measure(d,lesson.analyze(d));
      return '<tr><th scope="row">'+(i+1)+' · '+HeadsUp.profiles[d.id].name+'</th><td>'+pair[0]+'</td><td>'+pair[1]+'</td></tr>';
    }
    return '<table class="session-compare"><caption>Compare the two hands</caption>'+
      '<thead><tr><th>Hand</th><th>'+headings[0]+'</th><th>'+headings[1]+'</th></tr></thead>'+
      '<tbody>'+row(from)+row(index)+'</tbody></table>';
  }

  function feedback(hands,index,answer){
    const d=hands[index];
    const r=lesson.analyze(d),mark=result(d,answer);
    const response=mark==='miss'?'Revisit this one. The answer is '+label(d,r.answer)+'.':
      mark==='hint'?'Correct with a hint.':'Correct on your own.';
    return '<p class="feedback" tabindex="-1">You chose <strong>'+label(d,answer.pick)+'</strong>. '+response+'</p>'+
      lesson.explain(d,r,index)+compare(hands,index);
  }

  function summary(state,hands,group){
    const results=hands.map((d,i)=>result(d,state.answers[i]));
    const count=m=>results.filter(v=>v===m).length;
    const next=start(state);
    const topic=order(next)[0];
    const changed=hands.slice(4).filter((d,i)=>d.mark!=='clear'&&results[i+4]==='clear');
    const reason={
      miss:'You missed the most recent decision on this skill.',
      lesson:'You missed this skill in a newer Playing styles exercise.',
      hint:'Try this one without the hint next time.',
      clear:'You solved the latest hand in each skill independently. Change the cards and test your read again.'
    }[next.prior[kinds.indexOf(topic)]];
    const rows=hands.map((d,i)=>{
      const a=state.answers[i];
      return '<details><summary>'+ (i+1)+' · '+topics[d.kind]+' · '+HeadsUp.profiles[d.id].name+
        '<small>'+markText[results[i]]+'</small></summary>'+
        '<div class="grid style-study">'+lesson.situation(d,lesson.analyze(d),group,'Hand '+(i+1))+
        '<div>'+feedback(hands,i,a)+'</div></div></details>';
    }).join('');
    return '<section class="panel session-report"><span class="over">Session '+(state.round+1)+' · Six hands complete</span>'+
      '<h2 tabindex="-1">'+lesson.report+'</h2><div class="session-tally">'+
      ['clear','hint','miss'].map(m=>'<span><b>'+count(m)+'</b> '+markText[m]+'</span>').join('')+'</div>'+
      changed.map(d=>'<p><strong>'+topics[d.kind]+'</strong> · You '+
        (d.mark==='hint'?'used a hint on':'missed')+' hand '+(d.from+1)+' and solved hand '+(hands.indexOf(d)+1)+' on your own.</p>').join('')+
      '<h3>Up next · '+topics[topic]+'</h3><p>'+reason+'</p><div class="actions">'+
      '<button class="btn main" data-session="new">Start next session</button>'+
      '<a class="btn" href="#table">Play at the Practice Table</a><a class="btn" href="#intermediate/review">Your review</a></div>'+
      '<p class="note">Starting another session replaces this review and carries your latest results forward.</p>'+
      '<h3>Review each hand</h3>'+rows+'</section>';
  }

  function handPanel(state,hands,group){
    const {at,answers}=state;
    const d=hands[at], a=answers[at], r=lesson.analyze(d);
    const [title,prompt,hint]=lesson.question(d);
    const intro='<span class="over">Hand '+(at+1)+' of '+size+' · '+(at<4?'Mixed practice':'Follow-up')+'</span>'+
      '<div class="session-steps" aria-hidden="true">'+Array.from({length:size},(_,i)=>
        '<span class="'+(i<answers.length?'done':i===at?'current':'')+'"></span>').join('')+'</div>';
    const actions=a?feedback(hands,at,a)+'<button class="btn main" data-session="next">'+
        (at===size-1?'See session results':'Next hand')+'</button>':
      '<div class="actions">'+lesson.options(d).map(pick=>'<button class="btn" data-pick="'+pick+'">'+
        label(d,pick)+'</button>').join('')+'</div>'+
      (state.hint?'<p class="calc session-hint" tabindex="-1">'+hint+'</p>':
      '<button class="plain style-prev" data-session="hint">Show a hint</button>');
    return '<div class="grid intermediate-grid style-study">'+lesson.situation(d,r,group,lesson.street(d)+' · '+topics[d.kind])+
      '<section class="panel decision-panel">'+intro+'<h2 tabindex="-1">'+title+'</h2><p>'+prompt+'</p>'+actions+
      '<p class="note session-why">'+why(state,d)+'</p></section></div>';
  }

  function mount(root,group){
    document.title=lesson.title+' · Table Study';
    function render(focus){
      const state=load()||start();
      const expected=JSON.stringify(state);
      const hands=plan(state), done=state.at===size;
      root.innerHTML='<section class="intro"><span class="over">Hold’em · '+lesson.subtitle+'</span>'+
        '<h1 tabindex="-1">'+lesson.title+'</h1>'+
        (done?'':'<p>'+lesson.intro+'</p>')+
        '</section>'+(done?summary(state,hands,group):handPanel(state,hands,group))+
        (!persistent?'<p class="note">Storage is unavailable. This session lasts until you reload.</p>':'')+
        '<p class="gameLinks">'+lesson.links+' · <a href="#table">Return to the table</a></p>';
      lesson.bind?.(root,hands);
      root.onclick=event=>{
        const button=event.target.closest('button');
        if(!button)return;
        const {pick,session}=button.dataset;
        const pending=!done&&state.answers.length===state.at;
        let next,target='h1';
        if(pending&&lesson.options(hands[state.at]).includes(pick)){
          next={...state,hint:false,answers:[...state.answers,{pick,help:state.hint}]};
          target='.feedback';
        }else if(pending&&session==='hint'&&!state.hint){
          next={...state,hint:true};
          target='.session-hint';
        }else if(!pending&&!done&&session==='next'){
          next={...state,at:state.at+1};
        }else if(done&&session==='new'){
          next=start(state);
        }else return;
        // Accept only live controls. A later route change must not cancel a queued save.
        if(root.isConnected===false)return;
        return CourseProgress.withLock(key,()=>{
          if(JSON.stringify(load()||start())===expected){
            memory=next;
            if(persistent)try{localStorage.setItem(key,JSON.stringify(next));}catch{persistent=false;}
            if(pick&&typeof SkillReview!=='undefined')SkillReview.sync(true);
          }
          if(root.isConnected!==false)render(target);
        });
      };
      if(focus)(root.querySelector(focus)||root.querySelector('h1')).focus();
    }
    render();
  }

  function evidence(seen){
    const s=load(),events=[];
    const cursor=s?s.round*size+s.answers.length:0;
    if(cursor>seen){
      const hands=plan(s);
      s.answers.forEach((a,i)=>{
        if(s.round*size+i>=seen)events.push({kind:hands[i].kind,mark:result(hands[i],a),
          variant:(s.round+(i>=4?3:0))%8});
      });
    }
    return {events,cursor};
  }
  const completedBefore=()=>load()?.round>0;
  return {mount,completedBefore,status,deal,plan,start,latest,valid,reviewLesson:lesson,evidence};
}
