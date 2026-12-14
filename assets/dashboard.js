'use strict';

// Calendar dates use SkillReview's local day numbers. Earlier totals keep
// their meaning even when individual answers have no recoverable date.
function createLearningDashboard({skills,training,queue,active,labels,when,read}){
  const marks=['clear','hint','guided','miss'];
  const empty=()=>({clear:0,hint:0,guided:0,miss:0});
  const total=row=>marks.reduce((n,key)=>n+row[key],0);
  const name=kind=>skills.get(kind).name;
  const date=day=>new Date(day*86400000).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
  function history(s){
    if(!Array.isArray(s.days)||s.days.length>28)return [];
    let last=-1,attempts=0,independent=0;
    for(const row of s.days){
      if(!Number.isSafeInteger(row?.day)||row.day<=last||row.day>s.last||
        !marks.every(k=>Number.isSafeInteger(row[k])&&row[k]>=0)||!total(row))return [];
      last=row.day;
      attempts+=total(row);
      independent+=row.clear;
    }
    return attempts<=s.count&&independent<=s.clear&&attempts-independent<=s.count-s.clear?s.days:[];
  }
  function append(s,day,mark){
    const days=history(s).filter(row=>row.day>day-28);
    if(days.at(-1)?.day!==day)days.push({day,...empty()});
    days.at(-1)[mark]++;
    s.days=days;
  }
  function series(book,day,kind='',span=7){
    const size=span===28?7:1;
    const bins=Array.from({length:span/size},(_,i)=>({day:day+1-span+i*size,...empty()}));
    for(const [key,s] of Object.entries(book.stats)){
      if(kind&&key!==kind)continue;
      for(const row of history(s)){
        const bin=bins[Math.floor((row.day-bins[0].day)/size)];
        if(bin)for(const mark of marks)bin[mark]+=row[mark];
      }
    }
    return bins;
  }

  function recommend(book,day,course){
    const due=queue(book,day),focus=training.suggest(book,day);
    const review='intermediate/review',plan=training.destination(book);
    for(const [run,id,label] of [[book.run,review,'Resume review'],[book.plan,plan,'Resume training']]){
      if(active(run))return {id,label,title:name(run.items[run.at].kind),
        why:'Decision '+(run.at+1)+' of '+run.items.length+' · '+(run.answers.length>run.at?
          'Your answer is saved. Read the explanation and continue.':'Pick up where you left off.')};
    }
    if(due.length){
      if(focus.reason==='repeat'&&due.includes(focus.kind)&&book.stats[due[0]].due===day){
        return {id:plan,title:name(focus.kind),label:'Open training plan',why:training.why(focus)+' Try three decisions on this topic.'};
      }
      return {id:review,title:name(due[0]),label:'Open your review',why:due.length===1?
        'One skill is due for a fresh check. Try an example on your own.':
        due.length+' skills are due. Start with '+Math.min(4,due.length)+' decisions, beginning with the oldest due skills.'};
    }
    if(course&&course.next.id!=='table'){
      const {id,title,resume}=course.next;
      return {id,title,label:resume?'Continue':course.started?'Start next activity':'Start first lesson',why:resume?'Continue your course from the saved step.':
        !course.started?'Learn who posts the blinds, who acts first and how the button moves.':'This is the next activity on your Hold’em course map.'};
    }
    if(!course||focus.reason==='new')return {id:plan,title:name(focus.kind),label:'Open training plan',why:training.why(focus)};
    return {id:'table',title:'Play a hand',label:'Open Practice Table',why:'Your reviews are up to date. Play against a local opponent and check a decision afterwards.'};
  }
  function courseCard(course){
    if(!course)return '';
    const rows=course.groups.map(({name,done,count})=>'<li><div><span>'+name+'</span><strong>'+done+' / '+count+
      '</strong></div><div class="course-meter" aria-hidden="true"><i style="width:'+100*done/count+'%"></i></div></li>').join('');
    return '<section class="panel dash-course"><div class="row"><h2>Course progress</h2><a href="#holdem">Course map</a></div>'+
      '<ul>'+rows+'</ul>'+(course.retries.length?'<details><summary>Foundation retries · '+course.retries.length+'</summary>'+
        course.retries.map(({id,title})=>'<a href="#practice/'+id+'">'+title+'</a>').join('')+'</details>':'')+'</section>';
  }
  function schedule(book,day){
    const due=queue(book,day);
    const groups=new Map();
    for(const k of [...due,...Object.keys(book.stats).filter(k=>book.stats[k].due>day).sort((a,b)=>book.stats[a].due-book.stats[b].due)]){
      const at=Math.max(day,book.stats[k].due);
      if(!groups.has(at))groups.set(at,[]);
      groups.get(at).push(name(k));
    }
    const rows=Array.from(groups,([at,names])=>'<li><strong>'+when(at,day)+'</strong><span>'+names.join(' · ')+'</span></li>');
    return '<section class="panel dash-dates"><div class="row"><h2>Review schedule</h2><a href="#intermediate/review">Your review</a></div>'+
      (rows.length?'<p class="dash-due">'+(due.length?due.length+(due.length===1?' skill due':' skills due'):'All caught up')+'</p>'+
        '<ul>'+rows.slice(0,3).join('')+'</ul>'+(rows.length>3?'<details><summary>Later reviews</summary><ul>'+rows.slice(3).join('')+'</ul></details>':''):
        '<p>Answer a practice question or a hand check to set your first review date.</p>')+'</section>';
  }
  function graph(book,day,kind,span){
    const bins=series(book,day,kind,span);
    const sum=key=>bins.reduce((n,b)=>n+b[key],0);
    const n=bins.reduce((n,b)=>n+total(b),0);
    const peak=Math.max(1,...bins.map(total));
    const rows=[];
    const bars=bins.map((bin,i)=>{
      const label=span===7?(i===6?'Today':date(bin.day)):date(bin.day)+' – '+date(bin.day+6);
      const amounts=marks.map(k=>labels[k]+' '+bin[k]).join(', ');
      rows.push('<li><b>'+label+'</b> · '+(total(bin)?amounts:'No recorded answers')+'</li>');
      return '<li><span class="screen-reader">'+label+' · '+amounts+'</span><div aria-hidden="true" title="'+amounts+'">'+
        '<b>'+(total(bin)||'')+'</b><div class="dash-stack" style="height:'+100*total(bin)/peak+'%">'+
        marks.map(k=>'<i class="dash-'+k+'" style="flex:'+bin[k]+'"></i>').join('')+'</div></div><small aria-hidden="true">'+label+'</small></li>';
    }).join('');
    const previous=span===7?series(book,day-7,kind):[];
    const prevCount=previous.reduce((count,bin)=>count+total(bin),0);
    const prevClear=previous.reduce((count,bin)=>count+bin.clear,0);
    const comparison=prevCount?'<small>Previous 7 days · '+prevClear+' of '+prevCount+' on your own</small>':'';
    return '<div class="dash-total">'+(n?'<strong>'+sum('clear')+' of '+n+'</strong> correct on your own':'No dated answers in this period')+comparison+'</div>'+
      '<ol class="dash-bars" aria-label="Answers by '+(span===7?'day':'week')+'">'+bars+'</ol>'+
      '<ul class="dash-legend">'+marks.map(k=>'<li><i class="dash-'+k+'"></i>'+labels[k]+' <strong>'+sum(k)+'</strong></li>').join('')+'</ul>'+
      '<details><summary>Counts by '+(span===7?'day':'week')+'</summary><ul class="dash-counts">'+rows.join('')+'</ul></details>';
  }
  function trends(book,day,kind,span){
    const options=Object.keys(book.stats).map(k=>'<option value="'+k+'"'+(kind===k?' selected':'')+'>'+name(k)+'</option>').join('');
    return '<section class="panel dash-trends"><div class="row"><h2>Practice history</h2>'+
      '<select data-dash-kind aria-label="Skill to chart"><option value="">All skills</option>'+options+'</select></div>'+
      '<div class="dash-range" role="group" aria-label="Time period">'+[7,28].map(n=>'<button type="button" data-span="'+n+'" aria-pressed="'+(n===span)+'">'+n+' days</button>').join('')+'</div>'+
      '<div data-graph aria-live="polite">'+graph(book,day,kind,span)+'</div>'+
      '<p class="note">Bars count first answers to practice questions and hand checks. Undated answers appear only in skill totals.</p></section>';
  }
  function patterns(book){
    const hits=s=>s.recent.filter(m=>m==='miss').length;
    const attempted=Object.keys(book.stats).sort((a,b)=>hits(book.stats[b])-hits(book.stats[a])||book.stats[a].due-book.stats[b].due);
    if(!attempted.length)return '';
    const rows=attempted.map(k=>{
      const s=book.stats[k],m=hits(s),n=s.recent.length;
      const recent=s.recent.map(mark=>'<span class="mark-'+mark+'" title="'+labels[mark]+'"><span aria-hidden="true">'+
        ({clear:'✓',miss:'×',hint:'?',guided:'G'})[mark]+'</span><span class="screen-reader">'+labels[mark]+' </span></span>').join('');
      const detail=m>=2?m+' misses in '+n+(s.recent.at(-1)==='clear'?' · Last one independent':''):
        'Latest · '+labels[s.recent.at(-1)];
      return '<li><div><strong>'+name(k)+'</strong><small>'+s.clear+' of '+s.count+' correct on your own</small></div>'+
        '<div class="review-marks">'+recent+'</div><span'+(m>=2?' class="dash-repeat"':'')+'>'+detail+'</span>'+
        '<button type="button" class="plain" data-chart="'+k+'" aria-label="Chart '+name(k)+'">View chart</button></li>';
    });
    return '<section class="panel dash-patterns"><div class="row"><h2>Skill patterns</h2><a href="#intermediate/training">Training plan</a></div>'+
      '<p class="note">'+attempted.length+' of '+skills.size+' skills tried. Up to five recent answers, newest on the right.</p>'+
      '<p class="review-key">✓ Independent &nbsp; ? Hint &nbsp; × Missed &nbsp; G Guided</p>'+
      '<ul>'+rows.join('')+'</ul></section>';
  }
  // Track controls by purpose, since another tab may reorder skill rows or
  // change the recommended link while the learner is reading the dashboard.
  const panels=['.dash-course','.dash-dates','.dash-trends'];
  function controlKey(el){
    if(!el)return '';
    const panel=el.closest('section')?.className;
    if(el.matches('summary'))return panel+'-summary';
    if(el.matches('a'))return el.closest('.dash-focus')?'recommendation':panel+el.hash;
    if(el.matches('[data-dash-kind]'))return 'skill';
    if(el.dataset.chart)return 'chart-'+el.dataset.chart;
    if(el.dataset.span)return 'span-'+el.dataset.span;
    return '';
  }
  const rendered=new WeakMap();
  function mount(root,course){
    document.title='Your progress · Table Study';
    return read(({book,day,persistent,notice})=>{
      if(root.isConnected===false)return;
      const stamp=JSON.stringify([day,book,course,persistent,notice]);
      if(rendered.get(root)===stamp)return;
      rendered.set(root,stamp);
      const next=recommend(book,day,course);
      const started=Object.keys(book.stats).length>0;
      const previous=root.querySelector('[data-dash-kind]')?.value;
      const focused=root.contains(document.activeElement)?document.activeElement:null;
      const keep=controlKey(focused);
      const expanded=panels.filter(panel=>root.querySelector(panel+' details[open]'));
      let kind=Object.hasOwn(book.stats,previous)?previous:'';
      let span=Number(root.querySelector('[data-span][aria-pressed=true]')?.dataset.span)||7;
      const current='<div class="dash grid"><section class="felt dash-focus"><span class="over">Recommended next</span><h2>'+next.title+
          '</h2><p>'+next.why+'</p><a class="btn main" href="#'+next.id+'">'+next.label+'</a></section>'+
        (courseCard(course)||schedule(book,day))+
        (started?trends(book,day,kind,span):'<section class="panel"><h2>Practice history</h2><p>Your skill history starts with a practice answer. Course completion is tracked separately.</p><a href="#intermediate/training">Try a three-decision training plan</a></section>')+
        (course?schedule(book,day):'')+patterns(book)+'</div>';
      root.innerHTML='<section class="intro"><span class="over">Texas Hold’em · Learning dashboard</span><h1 tabindex="-1">Your progress</h1></section>'+
        (notice?'<p class="note" role="status">'+notice+'</p>':'')+
        current+'<p class="note dash-storage">'+(!persistent?'Storage unavailable. This history lasts until you reload.':course?.persistent===false?'Some course progress lasts only until you reload.':'Saved in this browser. Clearing site data removes your history.')+'</p>';
      for(const panel of expanded){
        const details=root.querySelector(panel+' details');
        if(details)details.open=true;
      }
      if(keep){
        const controls=Array.from(root.querySelectorAll('a,button,select,summary'));
        (controls.find(el=>controlKey(el)===keep)||root.querySelector('h1')).focus({preventScroll:true});
      }
      function update(){
        root.querySelector('[data-dash-kind]').value=kind;
        for(const b of root.querySelectorAll('[data-span]'))b.setAttribute('aria-pressed',String(Number(b.dataset.span)===span));
        const host=root.querySelector('[data-graph]'),open=host.querySelector('details').open;
        host.innerHTML=graph(book,day,kind,span);
        host.querySelector('details').open=open;
      }
      root.onchange=event=>{
        if(!event.target.matches('[data-dash-kind]'))return;
        kind=event.target.value;
        update();
      };
      root.onclick=event=>{
        const b=event.target.closest('[data-span],[data-chart]');
        if(!b)return;
        if(b.dataset.chart){
          kind=b.dataset.chart;
          update();
          root.querySelector('[data-dash-kind]').focus();
          root.querySelector('.dash-trends').scrollIntoView({block:'nearest'});
        }else{
          span=Number(b.dataset.span);
          update();
        }
      };
    });
  }
  return {mount,history,series,append,recommend};
}
