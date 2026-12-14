'use strict';

// A compact record per skill, plus one resumable review. Source cursors count
// committed answers (complete hands for MultiStreet), never page visits.
const SkillReview=createSkillReview();
function createSkillReview(clock=()=>new Date()){
  const key='table-study.skill-review.v1';
  const sources={styles:OpponentLessons,draws:DrawPractice,river:AdaptivePractice,line:MultiStreet};
  const tracks=[
    ['Flop and turn',DrawPractice.reviewLesson],
    ['From flop to river',MultiStreet.reviewLesson],
    ['River',AdaptivePractice.reviewLesson]
  ];
  const skills=new Map();
  for(const [title,lesson] of tracks)for(const [kind,name] of Object.entries(lesson.topics))
    skills.set(kind,{title,lesson,name});
  const intervals=[1,3,7,14,30];
  const labels={clear:'Independent',hint:'With a hint',miss:'Missed',guided:'Guided'};
  const dayMs=86400000;
  // Calendar dates in the browser's timezone, independent of daylight saving.
  const today=(date=clock())=>Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/dayMs;
  function when(date,day){
    if(date<=day)return 'Due now';
    if(date===day+1)return 'Tomorrow';
    return new Date(date*dayMs).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
  }
  const fresh=()=>({seen:{},stats:{},run:null});
  const number=n=>Number.isSafeInteger(n)&&n>=0;
  const variant=n=>number(n)&&n<8;
  function validStat(s){
    return s&&number(s.count)&&s.count>0&&number(s.clear)&&s.clear<=s.count&&
      number(s.level)&&s.level<=intervals.length&&number(s.due)&&s.due<100000000&&
      number(s.last)&&s.last<=s.due&&s.due<=s.last+30&&
      (s.reviewed===null||number(s.reviewed)&&s.reviewed<=s.last)&&
      Array.isArray(s.recent)&&s.recent.length===Math.min(s.count,5)&&s.recent.every(m=>typeof m==='string'&&Object.hasOwn(labels,m))&&
      Array.isArray(s.used)&&s.used.length<=3&&s.used.every(variant);
  }
  function validRun(r){
    if(!r||!number(r.id)||!Array.isArray(r.items)||!r.items.length||r.items.length>4||
        !number(r.at)||r.at>r.items.length||!Array.isArray(r.answers)||r.answers.length>r.items.length||
        !(r.answers.length===r.at||r.answers.length===r.at+1)||typeof r.hint!=='boolean'||
        r.hint&&(r.at===r.items.length||r.answers.length>r.at))return false;
    const unique=new Set();
    return r.items.every((item,i)=>{
      if(!skills.has(item?.kind)||!variant(item.n)||unique.has(item.kind)||
          !['starter','repeat','miss','hint','spaced'].includes(item.reason))return false;
      unique.add(item.kind);
      if(i>=r.answers.length)return true;
      const a=r.answers[i],{lesson}=skills.get(item.kind);
      return typeof a?.help==='boolean'&&lesson.options(lesson.deal(item.kind,item.n)).includes(a.pick);
    });
  }
  function valid(b){
    return b?.stats&&typeof b.stats==='object'&&!Array.isArray(b.stats)&&
      Object.entries(b.stats).every(([k,v])=>skills.has(k)&&validStat(v))&&
      b.seen&&typeof b.seen==='object'&&!Array.isArray(b.seen)&&
      Object.entries(b.seen).every(([k,v])=>Object.hasOwn(sources,k)&&number(v))&&
      (b.run===null||validRun(b.run)&&b.run.answers.every((_,i)=>Object.hasOwn(b.stats,b.run.items[i].kind)));
  }
  function record(book,{kind,mark,variant:n},date,review=false,dated=true){
    const s=book.stats[kind]??={count:0,clear:0,level:0,due:date,last:date,reviewed:null,recent:[],used:[]};
    const day=Math.max(s.last,date);
    // A quick retry can repair a miss, but cannot gain another spacing
    // level that day. A review always gives this skill a night's rest.
    if(review)s.reviewed=day;
    if(mark==='miss'||mark==='hint'){
      s.level=0;
      s.due=day+Number(s.reviewed===day);
    }else if(mark==='clear'){
      s.clear++;
      // A guided attempt updates last without using the due review. Only
      // advancing the due date consumes it, including across tabs/reloads.
      if(s.level===0||day>=s.due){
        s.level=Math.min(intervals.length,s.level+1);
        s.due=day+intervals[s.level-1];
      }
    }else s.due=s.count?Math.max(s.due,day):day+1;
    s.last=day;
    s.count++;
    if(dated)dashboard.append(s,day,mark);
    s.recent=[...s.recent,mark].slice(-5);
    if(variant(n))s.used=[...s.used,n].slice(-3);
  }
  function collect(book,day,live=false){
    let changed=false;
    for(const [source,module] of Object.entries(sources)){
      const seen=book.seen[source]||0;
      const {events,cursor}=module.evidence(seen);
      if(cursor<=seen)continue;
      // An old lesson imported at startup has no original answer date.
      for(const event of events)record(book,event,day,false,live);
      book.seen[source]=cursor;
      changed=true;
    }
    return changed;
  }
  let persistent=true,memory=fresh(),notice='',original=null;
  function recover(raw){
    let b;
    try{b=JSON.parse(raw);}catch{}
    const book=fresh();
    for(const [kind,stat] of Object.entries(b?.stats??{})){
      if(skills.has(kind)&&validStat(stat))book.stats[kind]=stat;
    }
    for(const [source,cursor] of Object.entries(b?.seen??{})){
      if(Object.hasOwn(sources,source)&&number(cursor))book.seen[source]=cursor;
    }
    if(validRun(b?.run)&&b.run.answers.every((_,i)=>book.stats[b.run.items[i].kind]))book.run=b.run;
    if(training.valid(b?.plan,book.stats))book.plan=b.plan;
    if(Array.isArray(b?.table))book.table=b.table.filter(receipt).slice(-64);
    if(!valid(b)||b.plan!=null&&!book.plan||b.table!=null&&(!book.table||b.table.length!==book.table.length)){
      original=raw;
      notice='Some practice history could not be read. Usable records were recovered and the original was kept.';
    }
    return book;
  }
  function load(){
    if(!persistent)return memory;
    let raw;
    try{raw=localStorage.getItem(key);}catch{persistent=false;return memory;}
    original=null;
    memory=raw==null?fresh():recover(raw);
    return memory;
  }
  function save(book){
    memory=book;
    if(!persistent)return;
    try{
      // Leave the damaged source in place if the backup cannot be saved.
      if(original!==null){
        const backup=key+'.recovery',prior=localStorage.getItem(backup);
        if(prior!==null&&prior!==original){persistent=false;return;}
        if(prior===null)localStorage.setItem(backup,original);
        original=null;
      }
      localStorage.setItem(key,JSON.stringify(book));
    }catch{persistent=false;}
  }
  function sync(live=false){
    return CourseProgress.withLock(key,()=>{
      const book=load();
      if(collect(book,today(),live))save(book);
    });
  }
  const active=r=>r&&r.at<r.items.length;
  const misses=s=>s.recent.filter(m=>m==='miss').length;
  function reason(s){
    if(!s)return 'starter';
    if(misses(s)>=2)return 'repeat';
    const last=s.recent.at(-1);
    return last==='miss'||last==='hint'?last:'spaced';
  }
  function queue(book,day){
    const stats=book.stats;
    const rank=s=>['repeat','miss','hint','spaced'].indexOf(reason(s));
    return Object.keys(stats).filter(k=>stats[k].due<=day).sort((a,b)=>
      stats[a].due-stats[b].due||rank(stats[a])-rank(stats[b])||stats[a].last-stats[b].last);
  }
  function start(book,day,preferred=[]){
    const due=queue(book,day);
    const priority=preferred.filter(k=>due.includes(k));
    const kinds=Object.keys(book.stats).length?[...new Set([...priority,...due])].slice(0,4):['horizon','outs','kicker'];
    if(active(book.run)||!kinds.length)return;
    const used=new Set();
    const reserved=active(book.plan)?book.plan.items[book.plan.at]:null;
    const items=kinds.map((kind,i)=>{
      const s=book.stats[kind];
      // Avoid recent templates and use different cards within the batch.
      const offset=s?.used.length?(s.used.at(-1)+5)%8:(i+4)%8;
      const candidates=Array.from({length:8},(_,k)=>(offset+k)%8);
      const n=candidates.find(n=>!used.has(n)&&!s?.used.includes(n)&&!(reserved?.kind===kind&&reserved.n===n));
      used.add(n);
      return {kind,n,reason:reason(s)};
    });
    book.run={id:(book.run?.id||0)+1,items,answers:[],at:0,hint:false};
  }

  // A duplicate tab can restore the same completed hand. Keep only opaque
  // identifiers and choice indices in the shared ledger, never a deal seed.
  const tableKinds=['horizon','outs','bluff','price','catch'];
  const receipt=r=>r&&typeof r.id==='string'&&/^[a-zA-Z0-9-]{1,64}$/.test(r.id)&&
    tableKinds.includes(r.kind)&&number(r.pick)&&r.pick<3&&['miss','hint','clear','guided'].includes(r.mark);
  function tableAnswer(answer){
    if(!receipt(answer))throw Error('Invalid hand check');
    return CourseProgress.withLock(key,()=>{
      const book=load(),day=today();
      const history=Array.isArray(book.table)?book.table.filter(receipt):[];
      const first=history.find(r=>r.id===answer.id&&r.kind===answer.kind);
      if(first)return first;
      collect(book,day);
      const {id,kind,mark,pick}=answer;
      const result={id,kind,mark,pick};
      record(book,result,day);
      const stat=book.stats[kind];
      stat.tableCount=(number(stat.tableCount)?stat.tableCount:0)+1;
      book.table=[...history,result].slice(-64);
      save(book);
      return result;
    });
  }
  function tableStatus(){
    const book=load(),day=today();
    return {due:queue(book,day),running:!!active(book.run),persistent,notice,
      next:kind=>book.stats[kind]?when(book.stats[kind].due,day):'',
      name:kind=>skills.get(kind).name,training:active(book.plan)?'Resume training':'See training plan',
      trainingRoute:training.destination(book)};
  }
  function followTable(kinds){
    return CourseProgress.withLock(key,()=>{
      const book=load(),day=today();
      collect(book,day);
      if(kinds.some(k=>queue(book,day).includes(k)))start(book,day,kinds);
      save(book);
    });
  }

  const reasons={
    starter:'A first check to build your schedule.',
    repeat:'You missed this skill at least twice in your last five attempts.',
    miss:'You missed this skill last time. Try a different hand.',
    hint:'You used a hint last time. Try this one on your own.',
    spaced:'Time to check this skill again.'
  };
  function exercise(item){
    const {kind,n}=item,{lesson,name,title}=skills.get(kind);
    const d=lesson.deal(kind,n);
    return {d,name,title,lesson,r:lesson.analyze(d)};
  }
  const grade=(r,a,coached=false)=>a.pick!==r.answer?'miss':coached?'guided':a.help?'hint':'clear';
  const training=createTrainingPlan({skills,exercise,grade,record,active,when,receipt,variant,labels});
  const dashboard=createLearningDashboard({skills,training,queue,active,labels,when,
    read:render=>CourseProgress.withLock(key,()=>{
      const book=load(),day=today();
      // Other tabs can announce a lesson save before its dated evidence
      // is committed. Only the writer or the startup sync imports it.
      render({book,day,persistent,notice});
    })
  });
  function act(book,day,action,pick){
    if(action==='start')return start(book,day);
    const run=book.run;
    if(!active(run))return;
    const {at,items,answers}=run;
    if(answers.length>at){
      if(action==='next')run.at++;
      return;
    }
    if(action==='hint')run.hint=true;
    if(action!=='answer')return;
    const item=items[at],{lesson,d,r}=exercise(item);
    if(!lesson.options(d).includes(pick))return;
    const a={pick,help:run.hint};
    answers.push(a);
    run.hint=false;
    record(book,{kind:item.kind,variant:item.n,mark:grade(r,a)},day,true);
  }

  function overview(book,day){
    const due=queue(book,day),stats=Object.values(book.stats),run=book.run;
    if(active(run))return {heading:'Continue your review',line:'Decision '+(run.at+1)+' of '+run.items.length+' · '+skills.get(run.items[run.at].kind).name,button:'Resume review'};
    if(!stats.length)return {heading:'Start a review schedule',line:'Try three decisions, or start with the course. Your results will shape future reviews.',button:'Try three decisions'};
    if(due.length){
      const n=Math.min(4,due.length),kind=due[0];
      return {heading:due.length+(due.length===1?' skill due':' skills due'),line:'First up · '+skills.get(kind).name+' · '+reasons[reason(book.stats[kind])],
        button:'Review '+n+(n===1?' decision':' decisions')};
    }
    const next=Object.keys(book.stats).sort((a,b)=>book.stats[a].due-book.stats[b].due||
      misses(book.stats[b])-misses(book.stats[a]))[0];
    const {name,lesson}=skills.get(next);
    const destination=lesson===DrawPractice.reviewLesson?['draws','Flop and turn practice']:
      lesson===MultiStreet.reviewLesson?['multi-street','From flop to river']:['adaptive','River practice'];
    return {heading:'All caught up',line:'Next review · '+when(book.stats[next].due,day)+' · '+name,button:'',destination};
  }
  function banner(){
    const book=load(),day=today();
    // A lock request to import earlier sessions can still be in flight.
    collect(book,day);
    const {heading,line}=overview(book,day);
    return '<div class="review-link"><div><strong>'+heading+'</strong><div>'+line+'</div></div>'+
      '<a class="btn" href="#intermediate/review">'+(active(book.run)?'Resume review':'Your review')+'</a></div>'+training.invitation(book,day);
  }
  function breakdown(book,day){
    const names={miss:'×',hint:'?',clear:'✓',guided:'G'};
    const groups=tracks.map(([name,lesson])=>{
      const rows=Object.keys(lesson.topics).filter(k=>book.stats[k]).map(k=>{
        const s=book.stats[k];
        const marks=s.recent.map(m=>'<span class="mark-'+m+'" title="'+labels[m]+'"><span aria-hidden="true">'+names[m]+'</span><span class="screen-reader">'+labels[m]+' </span></span>').join('');
        return '<li><div><strong>'+skills.get(k).name+'</strong><small>'+s.clear+' of '+s.count+' correct on your own'+
          (number(s.tableCount)&&s.tableCount?' · '+s.tableCount+' from the Practice Table':'')+
          (misses(s)>=2?' · Repeated misses':'')+'</small></div>'+
          '<div class="review-marks">'+marks+'</div><b>'+when(s.due,day)+'</b></li>';
      }).join('');
      return rows?'<h3>'+name+'</h3><ul class="review-skills">'+rows+'</ul>':'';
    }).join('');
    return groups?'<section class="panel"><h2>Skill history</h2><p class="note">Up to five recent answers, newest on the right. Counts include all recorded attempts.</p>'+
      '<p class="review-key">✓ Independent &nbsp; ? Hint &nbsp; × Missed &nbsp; G Guided</p>'+groups+'</section>':'';
  }
  function response(item,a,i,coached=false){
    const {lesson,d,r}=exercise(item),mark=grade(r,a,coached);
    return '<p class="feedback" tabindex="-1">You chose <strong>'+lesson.label(d,a.pick)+'</strong>. '+
      (mark==='miss'?'The answer is '+lesson.label(d,r.answer)+'.':mark==='hint'?'Correct with a hint.':mark==='guided'?'Correct with guidance.':'Correct on your own.')+'</p>'+
      lesson.explain(d,r,i);
  }
  function report(run,group,plan=false){
    if(!run)return '';
    const rows=run.items.map((item,i)=>{
      const {lesson,name,d,r}=exercise(item),a=run.answers[i];
      const coached=plan&&training.coached(run,i);
      return '<details><summary>'+(plan?(i+1)+' · ':'')+name+' · '+labels[grade(r,a,coached)]+'</summary>'+
        '<div class="grid style-study">'+lesson.situation(d,r,group,(plan?'Training':'Review')+' · '+name)+'<div>'+response(item,a,i,coached)+'</div></div></details>';
    }).join('');
    return '<section class="panel session-report"><h2>'+(plan?'Replay your training':'Last review')+'</h2>'+rows+'</section>';
  }
  function home(book,day,group){
    const info=overview(book,day);
    return '<section class="review-home"><div class="grid"><section class="felt"><span class="over">Spaced practice</span><h2>'+info.heading+'</h2><p>'+info.line+'</p>'+
      (info.button?'<button class="btn main" data-review-action="start">'+info.button+'</button>':'<a class="btn main" href="#intermediate/'+info.destination[0]+'">'+info.destination[1]+'</a>')+
      '</section><section class="panel"><h2>How reviews work</h2>'+
      '<p>Misses and hints bring a skill back sooner. Answer on your own on different review days to stretch the gap from 1 to 3, 7, 14 and 30 days.</p>'+
      '<details><summary>What gets recorded?</summary><p>Training plans, playing styles, flop and turn practice, river practice and completed hands in From flop to river contribute answers. At the Practice Table, only your first answer to each optional hand check counts. Opening the calculation first makes a correct answer guided. Your bets and pot results carry no score. Earlier saved answers count from the day they are first read.</p>'+
      '<p>One review per skill each day. Extra practice can flag a mistake, but cannot advance the interval early. A new review replaces the last replay and keeps your skill totals.</p></details></section></div>'+
      training.invitation(book,day)+breakdown(book,day)+report(book.run,group)+'</section>';
  }
  function panel(book,day,group,plan){
    const run=plan?book.plan:book.run;
    const {items,at,hint,answers}=run,item=items[at],a=answers[at];
    const {name,title,lesson,d,r}=exercise(item);
    const [question,prompt,clue]=lesson.question(d);
    const buttons=lesson.options(d).map(p=>'<button class="btn" data-review-action="answer" data-pick="'+p+'">'+lesson.label(d,p)+'</button>').join('');
    const coached=plan&&training.coached(run,at);
    const why=plan?(at===0?training.why(run.focus):at===1?
      (coached?'This example follows a miss or hint on the first hand. A correct answer counts as guided.':training.routes[run.focus.kind][2]):
      'A fresh hand tests the original skill. Try to solve it independently.'):reasons[item.reason];
    const actions=a?response(item,a,at,coached)+'<p class="note">Next check · '+when(book.stats[item.kind].due,day)+'</p>'+
      '<button class="btn main" data-review-action="next">'+(at+1===items.length?(plan?'See training results':'See review results'):'Next decision')+'</button>':
      (coached?'<p class="calc"><strong>Work it through</strong><br>'+training.method(d,r)+'</p>':'')+
      '<div class="actions">'+buttons+'</div>'+(coached?'':hint?'<p class="calc session-hint" tabindex="-1">'+clue+'</p>':
        '<button class="plain style-prev" data-review-action="hint">Show a hint</button>');
    const steps=plan?'<div class="session-steps" aria-hidden="true">'+items.map((_,i)=>'<span class="'+(i<at?'done':i===at?'current':'')+'"></span>').join('')+'</div>':'';
    return steps+'<div class="grid intermediate-grid style-study">'+lesson.situation(d,r,group,title+' · '+name)+
      '<section class="panel decision-panel"><span class="over">Decision '+(at+1)+' of '+items.length+(plan?' · '+training.stage(run,at):'')+'</span><h2>'+question+'</h2><p>'+prompt+'</p>'+
      actions+'<p class="note session-why">'+why+'</p></section></div>';
  }
  function mount(root,group,plan=false,upcoming=false){
    const field=plan?'plan':'run',title=plan?'Training plan':'Your review';
    document.title=title+' · Table Study';
    const snapshot=(book,day)=>JSON.stringify([book[field],plan&&!active(book.plan)?training.suggest(book,day):null]);
    function render(focus){
      const book=load(),day=today(),run=book[field];
      if(upcoming&&active(run)){
        upcoming=false;
        if(location.hash==='#intermediate/training/next')history.replaceState(null,'','#intermediate/training');
      }
      const expected=snapshot(book,day);
      const links=plan?'<a href="#intermediate/review">Your review</a> · ':
        active(run)?'<a href="#intermediate/training">Training plan</a> · ':'';
      root.innerHTML='<section class="intro"><span class="over">Hold’em · Intermediate</span><h1 tabindex="-1">'+title+'</h1></section>'+
        (active(run)?panel(book,day,group,plan):plan?training.home(book,day,group,report,upcoming):home(book,day,group))+
        (notice?'<p class="note" role="status">'+notice+'</p>':'')+
        (!persistent?'<p class="note">Storage unavailable. This history lasts until you reload.</p>':'')+
        '<p class="gameLinks"><a href="#dashboard">Your progress</a> · '+links+'<a href="#table">Back to Practice Table</a> · <a href="#intermediate/draws">Flop and turn practice</a> · <a href="#intermediate/multi-street">From flop to river</a> · <a href="#intermediate/adaptive">River practice</a></p>';
      if(run&&!upcoming)DrawPractice.reviewLesson.bind(root,run.items.map(({kind,n})=>variant(n)?skills.get(kind).lesson.deal(kind,n):null));
      root.onclick=e=>{
        const b=e.target.closest('[data-review-action]');
        if(!b)return;
        const {reviewAction,pick}=b.dataset;
        // Accept only live controls. A later route change must not cancel a queued save.
        if(root.isConnected===false)return;
        return CourseProgress.withLock(key,()=>{
          const current=load(),date=today();
          collect(current,date);
          if(snapshot(current,date)===expected)(plan?training.act:act)(current,date,reviewAction,pick);
          save(current);
          if(root.isConnected!==false)render(reviewAction==='hint'?'.session-hint':reviewAction==='answer'?'.feedback':'h1');
        });
      };
      if(focus)(root.querySelector(focus)||root.querySelector('h1')).focus();
    }
    return CourseProgress.withLock(key,()=>{
      if(root.isConnected===false)return;
      const book=load();
      if(collect(book,today()))save(book);
      render();
    });
  }
  return {sync,mount,dashboard,training:{...training,mount:(root,group)=>mount(root,group,true)},
    nextTraining:{mount:(root,group)=>mount(root,group,true,true)},
    banner,today,record,queue,act,overview,valid,fresh,exercise,tableAnswer,tableStatus,followTable};
}
