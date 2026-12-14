// Open an isolated replay of the Chrome test hand with the actual table UI.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {random,engine} from '../spots.cjs';

const rng=random(1);
const replay={profile:'sol',button:0,number:1,stacks:[100,100],
  deckSeed:Math.floor(rng()*4294967296),coachSeed:Math.floor(rng()*4294967296),moves:[]};
const game=engine.create({...replay,rng:random(replay.deckSeed)});
while(!game.view(0).result){
  const v=game.view(0);
  const action=v.actor===1?engine.chooseAction(game.view(1),rng,replay.profile):
    ['preflop','river'].includes(v.street)?{type:'raise',to:6}:{type:'check'};
  game.act(action);
  replay.moves.push(action);
}
const asset=name=>readFileSync(new URL('../../../assets/'+name,import.meta.url),'utf8');
const scripts=['poker','card-notes','flop-lesson','lessons','practice','heads-up','river-samples','board-samples',
  'river-forecast','progress','opponent-lessons','adaptive-practice','draw-practice','multi-street','training-plan','dashboard','skill-review','river-lab','hosted-opponent','hand-check','practice-table'].map(name=>asset(name+'.js')).join('\n');
// Inject a simulated local calendar only into the standalone review demo.
const calendar=`<section class="preview-clock" aria-label="Preview calendar">
  <strong id="preview-day"></strong>
  <button class="btn" data-days="1">+1 day</button>
  <button class="btn" data-days="7">+7 days</button>
</section>`;
const previewClock=`const previewDate=new Date();
  const SkillReview=createSkillReview(()=>previewDate);
  const displayDay=()=>document.querySelector('#preview-day').textContent='Preview · '+previewDate.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  displayDay();
  for(const b of document.querySelectorAll('[data-days]'))b.onclick=()=>{
    previewDate.setDate(previewDate.getDate()+Number(b.dataset.days));
    displayDay();
    if(location.hash&&location.hash!=='#intermediate/review')location.hash='#intermediate/review';
    else mount();
  };`;
const html=`<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>River review · Table Study</title>
<style>${asset('course.css')}\n${asset('table.css')}
.preview-clock {display:flex; flex-wrap:wrap; align-items:center; gap:8px; color:var(--sub); margin-top:14px; font-size:14px}
.preview-clock .btn {padding:5px 10px; font-size:14px}
@media(max-width:420px){header .brand{font-size:16px;gap:6px}#reset{font-size:13px;padding:8px}}
</style>
<body><div class="wrap">
<header><b class="brand"><span class="mark">♠</span>Table Study</b>
<button class="btn" id="reset">Replay example</button></header>
<main id="app"></main>
<footer>Practice preview · Reload to return to Sol’s river decision. This example saves no progress.</footer>
</div>
<script>
'use strict';
(()=>{
  const localStorage = {getItem:key=>localStorage[key]??null,setItem:(key,value)=>localStorage[key]=value};
  let record=JSON.stringify(${JSON.stringify({replay,reviewIndex:3})});
  const sessionStorage={getItem:()=>record,setItem:(_,value)=>record=value,removeItem:()=>record=null};
  ${scripts}
  function card(code){
    const suit=code[1],rank=code[0]==='T'?'10':code[0];
    return '<span role="img" class="card '+('♥♦'.includes(suit)?'red':'')+'" aria-label="'+
      CardNotes.name(code)+'">'+rank+'<span>'+suit+'</span></span>';
  }
  const mount=()=>{
    const id=location.hash.slice(1)||START_ROUTE;
    const app=document.querySelector('#app');
    const sessions={'intermediate/styles':OpponentLessons,'intermediate':OpponentLessons,
      'intermediate/adaptive':AdaptivePractice,'intermediate/draws':DrawPractice,
      'intermediate/multi-street':MultiStreet,'intermediate/review':SkillReview,'intermediate/training':SkillReview.training,
      'intermediate/training/next':SkillReview.nextTraining};
    if(id==='dashboard'){
      app.innerHTML='<div></div>';
      SkillReview.dashboard.mount(app.firstElementChild);
    }else if(Object.hasOwn(sessions,id)){
      app.innerHTML='<div></div>';
      const group=(label,hand)=>'<div><small>'+label+'</small><div class="cards">'+hand.map(card).join('')+'</div></div>';
      const session=sessions[id];
      session.mount(app.firstElementChild,group);
    }else PracticeTable.mount(app,
      ['table/river','table/slumbot'].includes(id)?id:'table',card);
  };
  document.querySelector('#reset').onclick=()=>{
    history.replaceState(null,'','#'+START_ROUTE);
    location.reload();
  };
  window.addEventListener('hashchange',mount);
  mount();
})();
</script></body></html>`;
const dir=process.argv[2]?pathToFileURL(process.argv[2]+'/'):new URL('artifacts/',import.meta.url);
mkdirSync(dir,{recursive:true});
for(const [name,route,reset,description] of [
  ['Training-plan','intermediate/training','Restart plan','restart the sample plan'],
  ['Hand-check','table','Replay hand','restart the hand check'],
  ['River-review','table','Replay example','return to Sol’s river decision'],
  ['Playing-styles','intermediate/styles','Restart lessons','restart the lessons'],
  ['Flop-and-turn','intermediate/draws','Restart practice','restart practice'],
  ['From-flop-to-river','intermediate/multi-street','Restart hands','restart the three hands'],
  ['Your-review','intermediate/review','Restart review','restart your review'],
  ['Adaptive-practice','intermediate/adaptive','Restart practice','restart practice']
]){
  let page=html.replaceAll('START_ROUTE',JSON.stringify(route))
    .replace('<a href="#intermediate">Intermediate Hold’em</a> · ','')
    .replace('Replay example',reset).replace('return to Sol’s river decision',description);
  if(name==='Training-plan'){
    // Illustrative history lives only in this file's memory.
    page=page.replace('  mount();\n})();', `  (async()=>{
    for(const [id,kind,mark] of [['sample-1','price','miss'],['sample-2','outs','clear'],['sample-3','price','miss']])
      await SkillReview.tableAnswer({id,kind,mark,pick:0});
    mount();
  })();\n})();`).replace('Practice preview ·','Sample history · Three simulated hand checks ·');
  }
  if(name==='Hand-check')page=page.replace('"reviewIndex":3','"reviewIndex":null');
  if(name==='Your-review'){
    const init='const SkillReview=createSkillReview();';
    if(!page.includes(init))throw Error('Missing review clock');
    page=page.replace(init,previewClock).replace('<main id="app">',calendar+'<main id="app">');
  }
  writeFileSync(new URL(name+'.html',dir),page);
}

// Bundle the real course router, including the Foundations map, so every
// dashboard recommendation can be tried without using a learner's storage.
const index=readFileSync(new URL('../../../index.html',import.meta.url),'utf8');
const files=Array.from(index.matchAll(/<script defer src="assets\/([\w-]+\.js)/g),m=>m[1]);
if(files.pop()!=='course.js')throw Error('Unexpected course launcher');
const shortcuts=`<nav class="demo-links" aria-label="Lesson previews">
  <a href="#dashboard">Dashboard</a><a href="#seats">Action order</a><a href="#rivers">Flush outs</a>
  <a href="#sample">Sample lab</a><a href="#bridge/competition">Doubled scores</a><a href="#bridge/suit-plan">Club ruff</a>
</nav>`;
const walkthrough=`
  // Finish one training plan so the dashboard has both a replay and a new recommendation.
  const train=action=>SkillReview.training.act(historyBook,day,action,'faced');
  train('start');
  for(let i=0;i<3;i++){train('answer');train('next');}
  for(const [id,at] of [['seats',9],['rivers',4],['sample',1]]){
    localStorage.setItem('table-study.foundations.v2.lesson.'+id,JSON.stringify({
      seed:0,at,done:false,checkpointVersion:Course.checkpointVersion
    }));
  }
  for(const [id,at] of [['competition',3],['suit-plan',4]]){
    const marks=BridgeCourse.byId.get(id).steps.slice(0,at).map((step,i)=>[i,{
      picks:[step.correct[0]],hint:id==='suit-plan'&&i===2
    }]);
    localStorage.setItem('table-study.bridge-course.v1.'+id,JSON.stringify({
      at,version:1,marks:Object.fromEntries(marks),boards:[]
    }));
  }`;
const demo=preview=>`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Your progress · Table Study</title>
<style>${asset('course.css')}\n${asset('table.css')}
.sample-label { display:flex; justify-content:space-between; gap:10px; align-items:center; margin:12px 0 0; font-size:14px; color:var(--sub) }
.sample-label button { padding:6px 10px; white-space:nowrap; }
.demo-links { display:flex; flex-wrap:wrap; gap:6px 16px; margin-top:10px; padding:12px 0; font-size:14px; border-block:1px solid #ced6c9; }
</style><body><div class="wrap">
<header><a class="brand" href="#library"><span class="mark" aria-hidden="true">♠</span>Table Study</a>
<a id="section-nav" href="#library">Courses</a></header>
<div class="sample-label">Simulated progress · Changes last until reload<button id="restart" class="btn">Reset demo</button></div>
${preview?shortcuts:''}
<main id="app"></main></div>
<script>
'use strict';
(()=>{
  const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};};
  const localStorage=storage(),sessionStorage=storage();
  ${files.map(asset).join('\n')}
  const historyBook=SkillReview.fresh(),day=SkillReview.today();
  for(const [age,kind,marks] of [
    [25,'outs','cm'],[23,'bluff','hc'],[18,'horizon','mgc'],[15,'price','mc'],
    [12,'bluff','mh'],[10,'turn','mc'],[9,'price','hcc'],[8,'horizon','cm'],
    [6,'outs','mgcc'],[5,'bluff','hmc'],[3,'horizon','cc'],[3,'price','mc'],
    [2,'outs','cc'],[2,'horizon','c'],[2,'turn','hcc'],[1,'bluff','cc'],[1,'catch','mgc'],
    [0,'turn','c'],[0,'price','mm']
  ]){
    for(const code of marks)SkillReview.record(historyBook,{kind,mark:({c:'clear',m:'miss',h:'hint',g:'guided'})[code]},day-age);
  }
  for(const u of Course.units){
    localStorage.setItem('table-study.foundations.v2.lesson.'+u.id,JSON.stringify({seed:12,at:u.build(12).length,done:true,checkpointVersion:Course.checkpointVersion}));
  }
  ${preview?walkthrough:''}
  localStorage.setItem('table-study.skill-review.v1',JSON.stringify(historyBook));
  if(!location.hash)history.replaceState(null,'','#dashboard');
  document.querySelector('#restart').onclick=()=>{history.replaceState(null,'','#dashboard');location.reload();};
  ${asset('course.js')}
})();
</script></body></html>`;
for(const name of ['Dashboard','Learning-path']){
  const html=demo(name==='Learning-path').replace('Saved in this browser. Clearing site data removes your history.', 'Demo only. Reload to restore the simulated history.');
  writeFileSync(new URL(name+'.html',dir),html);
}
