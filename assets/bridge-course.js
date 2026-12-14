'use strict';

const BridgeCourse = (() => {
  const lessons=[...BridgeFoundations,...BridgeStrategy];
  const foundation=lessons.slice(0,20), intermediate=lessons.slice(20);
  const byId=new Map(lessons.map(lesson=>[lesson.id,lesson]));
  const sections=[
    {title:'Take a trick',lessons:foundation.slice(0,4)},
    {title:'Make a no-trump plan',lessons:foundation.slice(4,8)},
    {title:'Play with trumps and defend',lessons:foundation.slice(8,12)},
    {title:'Understand what the auction buys',lessons:foundation.slice(12,15)},
    {title:'Bid with your partner',lessons:foundation.slice(15,18)},
    {title:'Play a table of your own',lessons:foundation.slice(18)}
  ];
  const skillNames={turn:'Turn-taking',score:'Contracts and scoring',bid:'Bidding',plan:'Declarer planning',defence:'Defence'};
  // Step numbers are the keys already used for saved first answers. A related
  // retry is useful practice, but can only repair the objective it tests.
  const objectives={
    seat:{2:'trick-winner',3:'trick-winner'},
    follow:{2:'follow-suit',3:'next-lead',4:'trick-count',5:'infer-void'},
    contract:{3:'opening-leader',4:'tricks-needed',5:'tricks-needed'},
    'save-winner':{2:'save-winner',3:'save-winner'},
    count:{2:'sure-tricks',3:'sure-tricks'},
    establish:{2:'affordable-loss',3:'affordable-loss'},
    entry:{3:'preserve-entry',4:'preserve-entry'},
    'full-nt':{2:'established-suit',3:'sure-tricks'},
    trump:{2:'follow-suit',3:'discard',4:'overruff'},
    'draw-trumps':{2:'draw-trumps',3:'ruff-eligibility'},
    'opening-lead':{3:'sequence-lead',4:'sequence-lead'},
    defend:{2:'infer-void',3:'setting-trick',4:'setting-trick'},
    score:{3:'undertrick',4:'overtrick',5:'undertrick'},
    game:{2:'game-score-difference',3:'game-level',4:'game-score-difference'},
    auction:{2:'legal-bid',3:'auction-roles',4:'legal-bid',5:'opening-leader'},
    open:{2:'suit-opening',5:'pass',6:'notrump-opening'},
    respond:{2:'decline-invite',3:'accept-invite',4:'direct-game'},
    fit:{3:'notrump-rebid',4:'major-fit',5:'dummy',6:'pass-rebid'},
    'declare-board':{2:'preserve-entry',3:'next-lead',4:'next-lead',5:'preserve-entry'},
    'defend-board':{2:'setting-trick',3:'penalty',4:'setting-trick',5:'partscore'},
    finesse:{2:'guaranteed-contract',3:'missing-honor-probability',5:'finesse-play'},
    distribution:{2:'count-trumps',3:'vacant-spaces',4:'protect-winner',5:'count-trumps'},
    'manage-lead':{2:'danger-hand',3:'take-winner'},
    'suit-plan':{2:'dummy-ruff',3:'loser-count',4:'dummy-ruff'},
    signals:{2:'read-attitude',3:'give-attitude'},
    conventions:{3:'transfer',4:'offer-strain',5:'choose-strain'},
    competition:{4:'compete-or-pass',5:'doubled-penalty',6:'answer-double',7:'doubled-penalty'},
    'mixed-boards':{2:'answer-double',3:'finesse-target',4:'cash-winner',5:'takeout-double',6:'finesse-target',7:'give-ruff'}
  };
  for(const lesson of lessons)lesson.steps.forEach((step,i)=>{
    if(step.phase==='Check'||step.phase==='Retry')step.objective=objectives[lesson.id]?.[i];
  });
  const boardCounts={'full-nt':2,'draw-trumps':1,defend:1,'declare-board':1,'defend-board':1};
  const extraKey={'declare-board':'extraDeclarerBoards','defend-board':'extraDefenceBoards'};
  const prefix='table-study.bridge-course.v1.';
  const cache=new Map();
  let persistent=true;
  const empty=()=>({at:0,marks:{},boards:[],version:0});
  const escape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const route=id=>'#bridge/'+id;
  const link=(id,label,main=false)=>'<a class="btn'+(main?' main':'')+'" href="'+route(id)+'">'+escape(label)+'</a>';
  const btn=(label,cmd,main=false)=>'<button type="button" class="btn'+(main?' main':'')+'" data-study="'+cmd+'">'+escape(label)+'</button>';
  const isIntermediate=lesson=>intermediate.includes(lesson);
  const mapHref=advanced=>advanced?'#bridge/intermediate':'#bridge';
  const mapName=advanced=>advanced?'Intermediate Bridge':'Bridge Foundations';
  const validBoard=b=>b && Array.isArray(b.actions) && b.actions.every(a=>typeof a==='string') &&
    (!b.result || (Array.isArray(b.result.decisions) && b.result.skills && Number.isFinite(b.result.southScore)));
  function validRecord(lesson,r) {
    if(!r || !Number.isSafeInteger(r.at) || r.at<0 || r.at>lesson.steps.length ||
      !Number.isSafeInteger(r.version) || r.version<0 || !r.marks || typeof r.marks!=='object' ||
      Array.isArray(r.marks) || !Array.isArray(r.boards) || r.boards.length>2)return false;
    if(r.lab && (!Array.isArray(r.lab) || r.lab.length>80 || !r.lab.every(a=>typeof a==='string')))return false;
    for(const [key,m] of Object.entries(r.marks)) {
      const step=lesson.steps[key];
      if(!step || !m || !Array.isArray(m.picks) || typeof m.hint!=='boolean' ||
        !m.picks.every(i=>Number.isInteger(i) && i>=0 && i<step.choices.length) ||
        new Set(m.picks).size!==m.picks.length)return false;
    }
    return r.boards.every(validBoard);
  }
  function load(lesson) {
    // New learners go straight to West's lead. Keep every existing primer
    // step and answer index intact for learners already working through it.
    const start=()=>lesson.id==='full-nt'?{...empty(),at:lesson.steps.length}:empty();
    if(!persistent)return cache.get(lesson.id) || start();
    let raw;
    try {raw=localStorage.getItem(prefix+lesson.id);} catch {persistent=false;return cache.get(lesson.id) || start();}
    let record;
    try {record=JSON.parse(raw);} catch {}
    if(!validRecord(lesson,record))record=start();
    const extra=extraKey[lesson.id];
    if(extra && record.boards.length===2 && Array.isArray(record[extra]) && record[extra].every(validBoard)){
      record.boards=record.boards.concat(record[extra]);
      delete record[extra];
    }
    cache.set(lesson.id,record);
    return record;
  }
  function save(id,record) {
    record.version++;record.touched=Date.now();
    cache.set(id,record);
    // Older tabs validate a maximum of two boards. Keep the original boards
    // in their original field so a cached release can still read the lesson.
    const stored=record.boards.length>2?{...record,boards:record.boards.slice(0,2),[extraKey[id]]:record.boards.slice(2)}:record;
    if(persistent)try {localStorage.setItem(prefix+id,JSON.stringify(stored));} catch {persistent=false;}
  }
  function pilotFinished() {
    try {return JSON.parse(localStorage.getItem('table-study.bridge-pilot.v1'))?.checkpointComplete===true;} catch {return false;}
  }
  const right=(step,n)=>step.correct.includes(n);
  function independent(lesson,r,i) {
    const m=r.marks[i];
    return Boolean(m && !m.hint && right(lesson.steps[i],m.picks?.[0]));
  }
  function missed(lesson,r,skill) {
    return lesson.steps.some((s,i)=>s.phase==='Check' && s.skill===skill && !independent(lesson,r,i));
  }
  function nextStep(lesson,r) {
    let i=r.at+1;
    while(i<lesson.steps.length && lesson.steps[i].phase==='Retry' && !missed(lesson,r,lesson.steps[i].skill)) i++;
    return i;
  }
  function done(lesson,r) {
    if(r.at!==lesson.steps.length)return false;
    if(Object.hasOwn(BridgeLabs,lesson.id) && !r.labDone)return false;
    if(lesson.id==='save-winner' && !r.pilotDone && !pilotFinished())return false;
    for(let i=0;i<(boardCounts[lesson.id]||0);i++)if(!r.boards[i]?.result)return false;
    return true;
  }
  function skillEvidence(lesson,r) {
    const results={};
    for(const skill of Object.keys(skillNames)) {
      const checks=lesson.steps.map((s,i)=>s.phase==='Check' && s.skill===skill?i:-1).filter(i=>i>=0);
      if(!checks.length || !checks.every(i=>r.marks[i]?.picks?.length))continue;
      const retries=lesson.steps.map((s,i)=>s.phase==='Retry' && s.skill===skill?i:-1).filter(i=>i>=0);
      const clean=checks.every(i=>independent(lesson,r,i)||retries.some(j=>
        lesson.steps[i].objective&&lesson.steps[j].objective===lesson.steps[i].objective&&independent(lesson,r,j)));
      results[skill]=clean?'Independent':'With help';
    }
    return results;
  }
  function resultList(evidence) {
    return '<ul class="bridge-evidence">'+Object.entries(evidence).map(([k,v])=>'<li>'+escape(skillNames[k]||k)+' <strong>'+escape(v)+'</strong></li>').join('')+'</ul>';
  }
  function certification() {
    const evidence={};
    for(const lesson of foundation) {
      const r=load(lesson);
      for(const [k,v] of Object.entries(skillEvidence(lesson,r))) {
        if(evidence[k]!=='Independent')evidence[k]=v;
      }
    }
    const declaring=load(byId.get('declare-board')),defending=load(byId.get('defend-board'));
    for(const skill of Object.keys(skillNames)) {
      // A defensive pass cannot demonstrate an opening and rebid.
      const boards=skill==='plan' || skill==='bid'?declaring.boards:skill==='defence'?defending.boards:[...declaring.boards,...defending.boards];
      const observed=boards.flatMap(b=>typeof b?.result?.skills?.[skill]==='boolean'?[b.result.skills[skill]]:[]);
      if(skill==='defence' && defending.boards.some(b=>b?.result)){
        const results=defending.boards.map(b=>b.result).filter(Boolean);
        if(results.some(r=>r.continuationCorrect===true && r.skills.defence))evidence.defence='Independent';
        else if(results.some(r=>typeof r.continuationCorrect==='boolean'))evidence.defence='Revisit on a fresh board';
        else evidence.defence='Yet to demonstrate a defensive continuation';
        continue;
      }
      if(observed.length)evidence[skill]=observed.includes(true)?'Independent':'Revisit on a fresh board';
      else if(['plan','defence'].includes(skill))evidence[skill]='Yet to observe on a full board';
    }
    return evidence;
  }
  function map(root,advanced=false) {
    const track=advanced?intermediate:foundation, title=mapName(advanced);
    const results=new Map(track.map(l=>[l,load(l)]));
    const completed=track.filter(l=>done(l,results.get(l))).length;
    const unfinished=track.filter(l=>!done(l,results.get(l)));
    const next=unfinished.filter(l=>results.get(l).version).sort((a,b)=>(results.get(b).touched||0)-(results.get(a).touched||0))[0] || unfinished[0];
    const continueLabel=next?(results.get(next).version?'Resume · ':'Start · ')+next.title:'';
    const evidence=!advanced && !next?certification():null;
    let finishActions=advanced?'<a class="btn main" href="#bridge">Review Foundations</a>':'';
    if(evidence){
      const focus=['defence','bid','turn','plan','score'].find(skill=>evidence[skill]!=='Independent');
      const recommended=focus==='defence'?'defend-board':focus?'declare-board':'intermediate';
      const message={
        defence:evidence.defence==='Yet to demonstrate a defensive continuation'?
          'Your boards have yet to show how you choose a defensive continuation. Play another deal as South.':
          'Practise defending again. Use dummy and the cards already played to choose your next card.',
        bid:'Try another auction as South. After your opening, use North’s response to decide whether to stop or bid game.',
        turn:'Read back the contract, locate the opening leader and follow suit from the hand on turn.',
        plan:'Make a plan when dummy appears. Check the remaining trumps or your entries as the cards change.',
        score:'Score another board for North–South. Check the level, vulnerability and tricks taken before choosing the sign.'
      };
      const actions=['intermediate','declare-board','defend-board'].sort((a,b)=>Number(b===recommended)-Number(a===recommended)).map(id=>{
        if(id==='intermediate')return link(id,'Enter Intermediate Bridge',recommended===id);
        const boards=results.get(byId.get(id)).boards;
        const resume=boards.length>1 && !boards.at(-1).result;
        const role=id==='declare-board'?'declarer':'defence';
        return link(id+'/'+(resume?boards.length:boards.length+1),(resume?'Resume your ':'Play a fresh ')+role+' board',recommended===id);
      });
      finishActions=(focus?'<p>'+message[focus]+'</p>':'')+'<div class="actions">'+actions.join('')+'</div>';
    }
    document.title=title+' · Table Study';
    const block=(label,units)=>'<section class="paper bridge-section"><h2>'+escape(label)+'</h2><ol start="'+(track.indexOf(units[0])+1)+'">'+units.map(l=>{
      const r=results.get(l);
      const state=done(l,r)?'Complete':r.version?'In progress':l.id==='save-winner' && pilotFinished()?'Ending played':'';
      return '<li><a href="'+route(l.id)+'">'+escape(l.title)+'</a>'+(state?' <small>'+state+'</small>':'')+'</li>';
    }).join('')+'</ol></section>';
    root.innerHTML='<section class="intro"><a href="#library">Course library</a><h1>'+title+'</h1><p>'+
      (advanced?'Use what you see at the table to choose between competing lines. Work through card location, entries, signalling and competitive auctions.':
        'Sit South. Start by playing one card, then learn to plan, bid and defend. Your partner and opponents take their own turns.')+'</p></section>'+
      '<section class="felt bridge-continue"><small>'+completed+' of '+track.length+' '+(advanced?'units':'lessons')+' complete</small><h2>'+
      (next?escape(next.title):'Course complete')+'</h2>'+(next?'<p>'+escape(next.intro)+'</p>'+link(next.id,continueLabel,true):
        finishActions)+'</section>'+
      (evidence?'<section class="paper"><h2>Your Foundations skills</h2>'+
        (Object.values(evidence).filter(v=>v==='Independent').length===5?'<p>Demonstrated independently in all five skills.</p>':'')+resultList(evidence)+'</section>':'')+
      '<div class="bridge-sections">'+(advanced?block('Intermediate units',track):sections.map(g=>block(g.title,g.lessons)).join(''))+'</div>'+
      '<p class="gameLinks"><a href="'+mapHref(!advanced)+'">'+mapName(!advanced)+'</a>'+(advanced?'':' · <a href="#bridge/play">Original three-trick ending</a>')+'</p>';
  }

  // WBF Law 77. Each row shows the cumulative penalty, not the increment.
  const doubledScores='<table class="doubled-scores"><caption>Doubled contract · defenders’ total</caption>'+
    '<thead><tr><th scope="col">Tricks down</th><th scope="col">Non-vulnerable</th><th scope="col">Vulnerable</th></tr></thead>'+
    '<tbody><tr><th scope="row">1</th><td>+100</td><td>+200</td></tr>'+
    '<tr><th scope="row">2</th><td>+300</td><td>+500</td></tr>'+
    '<tr><th scope="row">3</th><td>+500</td><td>+800</td></tr></tbody></table>'+
    '<p>Use declarer’s vulnerability to pick a column. Defenders add the total. For declarer’s side, subtract it. Each trick down after the third adds 300 to the penalty.</p>';
  function references(lesson) {
    const bidding=lesson.steps.some(s=>s.skill==='bid');
    const scoring=lesson.steps.some(s=>s.skill==='score');
    return '<details class="bridge-reference"><summary>Table reference</summary><p>Clockwise order is North → East → South → West. Follow the suit led if you can. The highest trump wins, or the highest card of the suit led if nobody trumps. The winning seat leads next.</p>'+
      '<p>Declarer’s side needs six tricks plus the bid level. The player on declarer’s left makes the opening lead. Dummy becomes visible after that lead.</p>'+
      (lesson.id==='auction'?'<h3>Reading the auction</h3><p>Four opening passes give both sides zero. Once someone bids, three consecutive passes end the auction. Find the last bid, then the first member of that partnership to name its strain. That player declares.</p>':bidding?'<h3>Partnership card</h3><p>Aces count 4 high-card points, kings 3, queens 2 and jacks 1. On these hands, 12 or more points give you opening strength. A natural 1NT opening shows a balanced 15–17. A one-major opening shows five or more cards, a one-minor opening at least three.</p><p>With a balanced hand and no four-card or longer major opposite 1NT, pass with 0–7, invite with 8–9, and bid 3NT with 10–15 on the course hands. A simple major raise here shows three or more trumps and 6–9 points. A new suit at the one level shows at least four cards and 6+ points. Opener bids again.</p><p>With minimum opening values, raise partner’s new major with four-card support. With a balanced 12–14, no fit and no other major to show at the one level, rebid 1NT.</p>':'')+
      (scoring?'<h3>Undoubled duplicate scores</h3><p>Each contracted minor-suit trick above six earns 20. In a major it earns 30. No-trump earns 40 for the first and 30 for each additional one. A made partscore adds 50. At 100 contracted trick points, game adds 300 non-vulnerable or 500 vulnerable. Overtricks add 20 in a minor, 30 in a major or no-trump. Down tricks cost 50 each non-vulnerable or 100 vulnerable. Reverse the sign to score the defenders.</p>':'')+
      (lesson.id==='competition'?doubledScores:'')+'</details>';
  }
  function written(lesson,words) {
    // A bid such as 2♥ names a contract, and must not be announced as a playing card.
    const bidContext=lesson.steps.some(s=>s.skill==='bid') || ['contract','score','game'].includes(lesson.id);
    return (bidContext?escape(words):CardNotes.text(words)).replace(/\n/g,'<br>');
  }
  function trickDiagram(step,firstCard) {
    if(!step.trick?.length)return '';
    const played=new Map(step.trick);
    return '<div class="bridge-compass" aria-label="Cards played at the four seats">'+['North','East','South','West'].map(seat=>{
      const card=played.get(seat);
      const who=seat==='North'?'North · Partner':seat==='South'?'South · You':seat;
      return '<div class="bridge-seat seat-'+seat.toLowerCase()+'"><small>'+who+'</small>'+
        (card?CardNotes.card(card):firstCard && seat==='South'?'<button type="button" class="btn" data-study="answer" data-choice="0" aria-label="Play '+CardNotes.name(firstCard)+'">'+CardNotes.card(firstCard)+'</button>':'')+'</div>';
    }).join('')+'</div>';
  }
  function playChoices(lesson,step,mark,cardOnTable) {
    const picks=mark?.picks || [];
    return '<div class="bridge-choices">'+step.choices.map((c,i)=>{
      if(cardOnTable && i===0)return '';
      const pureCard=/^(10|[2-9TJQKA])[♥♦♣♠]$/.test(c) && !['bid','score'].includes(step.skill);
      return '<button type="button" class="btn" data-study="answer" data-choice="'+i+'"'+(picks.includes(i)?' disabled':'')+'>'+
        (pureCard?CardNotes.card(c):written(lesson,c))+'</button>';
    }).join('')+'</div>';
  }
  function leadTable(step,accepted,picks){
    const auction='<details class="lead-auction"><summary>Completed auction · East dealt</summary><ol>'+
      step.auction.map(([seat,bid])=>'<li>'+seat+' · '+bid+'</li>').join('')+'</ol></details>';
    if(!step.hand)return auction;
    const lead=step.openingCard;
    const cards=step.hand.filter(c=>!accepted || c!==lead).map(c=>{
      const i=step.choices.indexOf(c);
      if(!step.lead || accepted)return CardNotes.card(c);
      return '<button class="btn" data-study="answer" data-choice="'+i+'" aria-label="Lead '+CardNotes.name(c)+'"'+
        (picks.includes(i)?' disabled':'')+'>'+CardNotes.card(c)+'</button>';
    });
    return auction+'<h3>South · You</h3><div class="cards lead-cards">'+cards.join(' ')+'</div>'+
      (accepted?'<p>South led '+CardNotes.card(lead)+' · West plays next.</p><h3>West · Dummy</h3><div class="cards">'+
        step.dummy.map(c=>CardNotes.card(c)).join(' ')+'</div>':'');
  }
  function review(lesson,r) {
    if(!Object.keys(r.marks).length)return '';
    return '<details class="bridge-reference"><summary>Review your decisions</summary>'+lesson.steps.map((s,i)=>{
      const m=r.marks[i];
      if(!m?.picks?.length)return '';
      return '<section><h3>'+written(lesson,s.prompt)+'</h3><p>'+written(lesson,s.scene)+'</p><p>Your first choice · '+written(lesson,s.choices[m.picks[0]])+
        (m.hint?' · Hint used':'')+'</p><p>'+written(lesson,s.why)+'</p></section>';
    }).join('')+'</details>';
  }
  function mount(root,lesson,practiceNumber=0) {
    const advanced=isIntermediate(lesson),track=advanced?intermediate:foundation;
    const index=track.indexOf(lesson),next=track[index+1];
    const workshop=[BridgeWorkshop,BridgeBidding].find(w=>Object.hasOwn(w.titles,lesson.id));
    const firstCheck=workshop?lesson.steps.findIndex(s=>s.phase==='Check'):-1;
    // A replay lives in this view only. The saved first decisions stay intact.
    let replay=null;
    let optionalBoard=extraKey[lesson.id] && Number.isSafeInteger(practiceNumber) && practiceNumber>=2?practiceNumber-1:null;
    document.title=lesson.title+' · Table Study';
    const intro='<section class="intro"><a href="'+mapHref(advanced)+'">'+mapName(advanced)+'</a><h1>'+escape(lesson.title)+'</h1><p>'+escape(lesson.intro)+'</p></section>';
    const key=prefix+lesson.id;
    function show(focus=false,focusCard) {
      if(root.isConnected===false)return;
      const record=load(lesson);
      const version=record.version;
      const active=()=>root.isConnected!==false;
      function update(fn,card) {
        return CourseProgress.withLock(key,()=>{
          if(!active())return;
          const latest=load(lesson);
          if(latest.version===version) {fn(latest);save(lesson.id,latest);}
          show(true,card);
        });
      }
      const at=record.at,step=lesson.steps[at];
      // Only schedule practice when crossing into the checks in this release.
      // A saved learner already looking at a check keeps that exact question.
      const practice=workshop && at===firstCheck && record.practice!==undefined && !record.practiceDone;
      if(practice || replay){
        let actions=replay || record.practice || [];
        let state=workshop.resume(lesson.id,actions);
        if(!state){actions=[];state=workshop.resume(lesson.id,actions);}
        root.innerHTML=intro+'<div data-workshop></div>'+references(lesson);
        const host=root.querySelector('[data-workshop]');
        workshop.mount(host,state,(action,card)=>{
          const log=workshop.append?workshop.append(actions,action):[...actions,action];
          if(replay){replay=log;show(true,card);}
          else update(r=>{r.practice=log;},card);
        },()=>{
          if(replay){replay=null;show(true);}
          else update(r=>{r.practiceDone=true;});
        },Boolean(replay),focusCard);
        if(replay){
          const leave=document.createElement('button');
          leave.className='plain';leave.textContent='Return to lesson review';
          leave.onclick=()=>{replay=null;show(true);};
          host.append(leave);
        }
      } else if(step) {
        const mark=record.marks[at],picks=mark?.picks || [],choice=picks.at(-1);
        const accepted=right(step,choice);
        const openingCard=lesson.id==='seat' && at===0 && step.trick?.length?step.hand?.[0]:null;
        const firstCard=accepted?null:openingCard;
        const table=openingCard && accepted?{...step,trick:[...step.trick,['South',openingCard]]}:step;
        const diagram=trickDiagram(table,firstCard)+(workshop?.illustration?.(lesson.id,at,accepted)||'');
        const hand=lesson.id==='open'?BridgeBidding.openingHand(step.hand,accepted):
          step.auction?leadTable(step,accepted,picks):!openingCard && step.hand?.length?'<p><small>South’s cards</small></p><div class="cards">'+step.hand.map(c=>CardNotes.card(c)).join(' ')+'</div>':'';
        root.innerHTML=intro+'<div class="grid intermediate-grid"><section class="felt bridge-situation"><span class="over">'+step.phase+' · '+mapName(advanced)+'</span><h2>At the table</h2>'+
          '<p>'+written(lesson,step.scene)+'</p>'+diagram+hand+(step.seat && !accepted?'<p>To play · '+escape(step.seat)+'</p>':'')+
          (lesson.id==='competition'&&step.phase==='Compare'&&step.skill==='score'?doubledScores:'')+
          '</section><section class="panel"><h2 tabindex="-1" data-focus>'+written(lesson,step.prompt)+'</h2>'+
          (accepted?'<div class="feedback" tabindex="-1" data-feedback><strong>'+ (picks.length===1?'Your choice':'After practice')+' · '+written(lesson,step.choices[choice])+
            '</strong><p>'+written(lesson,step.why)+'</p></div>'+btn('Continue','next',true):
            (step.lead?'':playChoices(lesson,step,mark,firstCard))+(picks.length?'<p class="feedback" tabindex="-1" data-feedback>You chose '+written(lesson,step.choices[choice])+'. '+written(lesson,step.lead?'That card is legal. Which diamond would North expect under your agreement?':step.why)+' Try the decision again.</p>':'')+
            (mark?.hint?'<p class="note">Hint · '+written(lesson,step.hint)+'</p>':btn('Hint','hint')))+
          '</section></div>'+(accepted && (step.experiment || step.ending)?'<section data-experiment></section>':'')+references(lesson);
        if(accepted && step.ending)BridgeLabs.compareTrumps(root.querySelector('[data-experiment]'));
        if(accepted && step.experiment)Probability.mount(root.querySelector('[data-experiment]'),step.experiment);
        root.querySelectorAll('[data-study]').forEach(b=>b.onclick=()=>update(r=>{
          const m=r.marks[at] ||= {picks:[],hint:false};
          if(b.dataset.study==='hint')m.hint=true;
          if(b.dataset.study==='answer')m.picks.push(Number(b.dataset.choice));
          if(b.dataset.study==='next' && accepted){
            r.at=nextStep(lesson,r);
            if(r.at===firstCheck)r.practice=[];
          }
        }));
      } else if(Object.hasOwn(BridgeLabs,lesson.id) && !record.labDone) {
        root.innerHTML=intro+'<div data-lab-host></div>';
        BridgeLabs[lesson.id](root.querySelector('[data-lab-host]'),record.lab||[],action=>update(r=>(r.lab||=[]).push(action)),()=>update(r=>{r.labDone=true;}));
      } else if(lesson.id==='save-winner' && !record.pilotDone && !pilotFinished()) {
        root.innerHTML=intro+'<section class="paper"><h2 tabindex="-1" data-focus>Play the last three tricks</h2><p>Play the guided ending and the fresh checkpoint. Your saved hand resumes when you return.</p>'+link('play','Sit down at the table',true)+'</section>';
      } else {
        const count=boardCounts[lesson.id] || 0;
        if(optionalBoard!==null && (optionalBoard>record.boards.length || !record.boards[optionalBoard-1]?.result))optionalBoard=null;
        const variant=optionalBoard ?? Array.from({length:count},(_,i)=>i).find(i=>!record.boards[i]?.result);
        if(variant!==undefined && !record.boards[variant]?.result) {
          const practiceText=lesson.id==='defend-board' && variant>=2?
            'The contract is already set. Defend as South, then score the board for your side.':
            'Bid and play as South. This deal adds to your review and keeps your earlier choices.';
          const practiceIntro='<section class="intro"><a href="#bridge">Bridge Foundations</a><h1>'+escape(lesson.title)+
            '</h1><p>Optional practice · Board '+(variant+1)+'. '+practiceText+'</p></section>';
          root.innerHTML=(variant && extraKey[lesson.id]?practiceIntro:intro)+'<div data-board></div>';
          const host=root.querySelector('[data-board]');
          // Compare the complete action prefix as another tab may play the same board.
          let previous=record.boards[variant]?.actions || [];
          function writeBoard(actions,result) {
            const expected=previous;
            previous=actions.slice();
            return CourseProgress.withLock(key,()=>{
              if(!active() || host.isConnected===false)return;
              const latest=load(lesson),b=latest.boards[variant] || {actions:[]};
              if(latest.at!==lesson.steps.length || b.result || JSON.stringify(b.actions)!==JSON.stringify(expected)) {show(true);return;}
              b.actions=actions.slice();
              if(result)b.result=result;
              latest.boards[variant]=b;
              save(lesson.id,latest);
              if(result){optionalBoard=null;show(true);}
            });
          }
          BridgeBoard.mount(host,lesson.id,variant,result=>writeBoard(result.actions,result),previous.slice(),actions=>writeBoard(actions));
          if(lesson.id==='full-nt' && !variant && !previous.length && !record.version){
            const warmup=document.createElement('button');
            warmup.type='button';
            warmup.className='btn';
            warmup.textContent='Practise with shorter examples first';
            warmup.onclick=()=>update(r=>{r.at=0;});
            host.append(warmup);
          }
          if(focus)host.querySelector('[data-board-focus]')?.focus();
          return;
        }
        const evidence=skillEvidence(lesson,record);
        if(lesson.id==='full-nt'){
          const plans=record.boards[1].result.decisions.filter(d=>d.skill==='plan');
          if(!plans.length)evidence.plan='Yet to observe';
          else if(plans.some(d=>!d.correct))evidence.plan='Review the second board';
          else evidence.plan=plans.some(d=>d.hint)?'With help':'Independent';
        }
        const original=workshop && record.practiceDone && workshop.resume(lesson.id,record.practice);
        const practiceLabel={'draw-trumps':'Play another 4♥ deal','defend':'Defend 2NT · You lead'}[lesson.id];
        const practiceReview=practiceLabel?record.boards.map((b,i)=>{
          if(!b.result)return '';
          const d=b.result.decisions;
          const observation=d.find(a=>a.continuation);
          const defence=lesson.id==='defend';
          const skill=defence?'defence':'plan';
          const checks=d.filter(a=>a.skill===skill);
          const mark=!checks.length?'No decisions recorded':checks.some(a=>!a.correct)?'Review your choices':checks.some(a=>a.hint)?'With help':'First choices correct';
          const detail=defence?(observation?'Your return · '+CardNotes.card(observation.choice):'No return recorded'):b.result.countedTrumps?'Plan and trump count':'Plan and trick count';
          return '<p>Board '+(i+1)+' · '+detail+' · '+mark+'</p>';
        }).join(''):'';
        const boardReviews=record.boards.map((b,i)=>{
          if(!b?.result)return '';
          const outcome=lesson.id.endsWith('-board')?'South scored '+Number(b.result.southScore):
            escape(b.result.contract)+' · '+(b.result.made?'made':'defeated');
          return '<details class="bridge-reference" data-board-review="'+i+'"><summary>Review board '+(i+1)+' · '+outcome+'</summary><div></div></details>';
        }).join('');
        const fromResults=practiceNumber>=2 && extraKey[lesson.id] && done(byId.get('defend-board'),load(byId.get('defend-board')));
        const last=record.boards.findLast(b=>b.result)?.result;
        const boardEvidence=extraKey[lesson.id] && last?Object.fromEntries(Object.entries(last.skills)
          .filter(([k])=>k!=='plan' || lesson.id==='declare-board')
          .map(([k,ok])=>[k,k==='defence' && last.continuationCorrect==null?'No continuation observed':ok?'Independent':'Review your choices'])):null;
        root.innerHTML=intro+'<section class="paper"><h2 tabindex="-1" data-focus>Lesson complete</h2>'+(practiceLabel || workshop===BridgeBidding || boardEvidence?'<h3>Short checks</h3>':'')+resultList(evidence)+
          (Object.values(evidence).includes('With help')&&lesson.id!=='full-nt'?
            '<p class="note">With help means a check still needs a correct first answer without a hint. A retry counts only when it tests the same decision.</p>':'')+
          (boardEvidence?'<h3>Latest full board</h3>'+resultList(boardEvidence):'')+
          (practiceReview?'<h3>At the table</h3>'+practiceReview:'')+
          '<div class="actions">'+(next && !fromResults?link(next.id,'Continue · '+next.title,true):'<a class="btn main" href="'+mapHref(advanced)+'">See course results</a>')+
          (count===1&&!record.boards[1]?.result?btn(record.boards[1]?.actions?.length?'Resume the other board':practiceLabel || 'Play the other board','alternate'):'')+
          (workshop?btn(workshop.titles[lesson.id],'workshop'):'')+
          '</div>'+review(lesson,record)+(original?workshop.review(original):'')+boardReviews+'</section>'+(lesson.id==='trump'?'<section data-experiment></section>':'');
        if(lesson.id==='trump')BridgeLabs.compareTrumps(root.querySelector('[data-experiment]'));
        root.querySelectorAll('[data-board-review]').forEach(details=>details.ontoggle=()=>{
          const box=details.querySelector('div');
          if(details.open && !box.hasChildNodes()){
            const i=Number(details.dataset.boardReview);
            box.innerHTML=BridgeBoard.reviewBoard(lesson.id,i,record.boards[i].actions);
          }
        });
        if(workshop)root.querySelector('[data-study=workshop]').onclick=()=>{replay=[];show(true);};
        const alternate=root.querySelector('[data-study=alternate]');
        if(alternate)alternate.onclick=()=>{optionalBoard=1;show(true);};
      }
      if(focus)(root.querySelector('[data-feedback]') || root.querySelector('[data-focus]'))?.focus();
    }
    show();
  }
  function finishPilot() {
    const lesson=byId.get('save-winner');
    return CourseProgress.withLock(prefix+lesson.id,()=>{
      const r=load(lesson);
      if(!r.pilotDone){r.pilotDone=true;save(lesson.id,r);}
    });
  }
  return {finishPilot,map,mount,byId,isIntermediate,foundation,intermediate,done,load,skillEvidence,certification};
})();
