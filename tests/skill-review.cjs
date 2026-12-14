'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {exact}=require('../benchmarks/holdem/equity.cjs');
const scripts=['poker','card-notes','progress','heads-up','river-samples','board-samples','river-forecast','opponent-lessons','adaptive-practice','draw-practice','multi-street','training-plan','dashboard','skill-review'].map(n=>new vm.Script(fs.readFileSync(path.join(__dirname,'../assets',n+'.js'),'utf8'),{filename:n}));
const key='table-study.skill-review.v1';
function setup(records=new Map()){
  const c=vm.createContext({localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)}});
  for(const s of scripts)s.runInContext(c);
  return vm.runInContext('({R:SkillReview,A:AdaptivePractice,D:DrawPractice,M:MultiStreet})',c);
}
const {R,D,A,M}=setup();
const kinds=[D,A,M].flatMap(m=>Object.keys(m.reviewLesson.topics));
const add=(book,day,kind='bluff',mark='clear',review=false)=>R.record(book,{kind,mark},day,review);

test('Local calendar days and independent recall advance at most once per due date',()=>{
  assert.equal(R.today(new Date(2028,2,1,0,1))-R.today(new Date(2028,1,29,23,59)),1);
  const b=R.fresh();
  let day=9000;
  for(const gap of [1,3,7,14,30,30]){
    add(b,day);
    add(b,day);
    assert.equal(b.stats.bluff.due,day+gap);
    if(gap>1)add(b,day+1);
    assert.equal(R.queue(b,day+gap-1).length,0);
    day+=gap;
    assert.deepEqual([...R.queue(b,day)],['bluff']);
    assert(R.valid(b));
  }
  add(b,day,'bluff','hint');
  assert.equal(b.stats.bluff.level,0);
  assert.equal(b.stats.bluff.due,day);
  add(b,day,'bluff','miss',true);
  add(b,day,'bluff','miss');
  assert.equal(b.stats.bluff.due,day+1);
  assert.equal(b.stats.bluff.recent.length,5);
  add(b,day+1);
  assert.equal(b.stats.bluff.due,day+2);
  assert(R.valid(b));
});

test('All 13 skills are reviewed once per day in short batches with stable replays and no duplicate templates',()=>{
  assert.equal(kinds.length,13);
  const b=R.fresh();
  for(const kind of kinds)add(b,1,kind,'hint');
  add(b,1,'range','miss');
  add(b,1,'price','miss');add(b,1,'price','miss');
  assert.deepEqual([...R.queue(b,1)].slice(0,2),['price','range']);
  const order=[];
  while(R.queue(b,1).length){
    R.act(b,1,'start');
    const run=b.run;
    assert(run.items.length<=4);
    assert.equal(new Set(run.items.map(item=>item.n)).size,run.items.length);
    for(const item of run.items){
      order.push(item.kind);
      const {d,r,lesson}=R.exercise(item);
      R.act(b,1,'hint');
      R.act(b,1,'answer','invalid');
      assert(run.hint);
      R.act(b,1,'answer',r.answer);
      assert.equal(b.stats[item.kind].recent.at(-1),'hint');
      const snapshot=JSON.stringify(run);
      R.act(b,1,'answer',lesson.options(d).find(p=>p!==r.answer));
      R.act(b,1,'start');
      assert.equal(JSON.stringify(run),snapshot);
      R.act(b,1,'next');
      assert(R.valid(b));
    }
  }
  assert.deepEqual(new Set(order),new Set(kinds));
  assert.equal(order.length,13);
  assert.equal(R.queue(b,2).length,13);
  R.act(b,2,'start');
  for(const item of b.run.items)assert(!b.stats[item.kind].used.includes(item.n));
});

test('All review choices render, and the additional multi-street deals agree with the independent evaluator',()=>{
  for(const kind of kinds)for(let n=0;n<8;n++){
    const {lesson,d,r}=R.exercise({kind,n});
    assert(lesson.options(d).includes(r.answer));
    assert.equal(new Set(lesson.options(d).map(p=>lesson.label(d,p))).size,lesson.options(d).length);
    const text=lesson.situation(d,r,()=>'',kind)+lesson.question(d).join('')+lesson.explain(d,r,0);
    assert(!/NaN|undefined|Infinity/.test(text),kind+n);
    if(kind!=='weighted')continue;
    let checked=0,paid=0;
    for(const [c,t] of r.m.turns){
      let jam=0;
      for(const row of t.rows){
        const {equity}=exact(d.hero,[...d.board,c],row.opp);
        assert.equal(equity,row.equity);
        checked+=(4-row.rate)*r.m.pot*equity;
        jam+=row.rate*(equity*r.m.finalPot-d.jam);
      }
      paid+=Math.max(0,jam);
      assert.equal(t.play,jam>0?'call':'fold');
    }
    assert(Math.abs((checked+paid)/360-d.bet-r.m.ev)<1e-9);
    assert(Math.abs(r.m.ev)>0.1&&Math.abs(r.t.ev)>0.1);
  }
});

test('Existing progress is imported once, new answers survive replacing the source session and broken records are ignored',()=>{
  const records=new Map(),{A,R}=setup(records);
  const source='table-study.adaptive-river.v1';
  const s=A.start(null,[]);
  for(let i=0;i<6;i++){
    const d=A.plan(s)[i];
    s.answers.push({pick:A.reviewLesson.analyze(d).answer,help:i===1});
    s.at++;
  }
  const saved=JSON.stringify(s);
  records.set(source,saved);
  records.set(key,'{oops');
  R.sync();
  const book=JSON.parse(records.get(key));
  assert.equal(Object.values(book.stats).reduce((n,s)=>n+s.count,0),6);
  assert.equal(book.stats.value.clear,1);
  R.sync();
  assert.deepEqual(JSON.parse(records.get(key)),book);
  assert.equal(records.get(source),saved);
  const next=A.start(s,[]);
  next.answers.push({pick:'check',help:false});
  records.set(source,JSON.stringify(next));
  R.sync();
  assert.equal(JSON.parse(records.get(key)).seen.river,7);
  for(const bad of [null,{...book,seen:{river:-2}},{...book,stats:{junk:{}}},{...book,run:{id:1,items:[],answers:[]}}])assert(!R.valid(bad));
});

test('Hand checks share first answers, start on a due table skill and preserve an existing review',()=>{
  const records=new Map(),first=setup(records).R,second=setup(records).R;
  const read=()=>JSON.parse(records.get(key));
  const answer={id:'demo-1',kind:'price',pick:1,mark:'miss'};
  first.tableAnswer({id:'previous',kind:'outs',pick:0,mark:'miss'});
  first.tableAnswer(answer);
  assert.deepEqual({...second.tableAnswer({...answer,pick:2,mark:'clear'})},answer);
  assert.equal(read().stats.price.count,1);
  assert.equal(read().stats.price.tableCount,1);
  second.tableAnswer({...answer,kind:'horizon',mark:'guided'});
  assert.equal(read().stats.horizon.clear,0);
  assert.equal(read().stats.horizon.due,first.today()+1);
  assert.throws(()=>first.tableAnswer({...answer,kind:'constructor'}));
  first.followTable(['price']);
  const run=read().run;
  assert.deepEqual(run.items.map(i=>i.kind),['price','outs']);
  second.tableAnswer({...answer,kind:'bluff',mark:'hint'});
  second.followTable(['bluff']);
  assert.deepEqual(read().run,run);
  assert(first.valid(read()));
  for(let i=0;i<70;i++)first.tableAnswer({...answer,id:'other-'+i,mark:'clear'});
  assert.equal(read().table.length,64);
  assert.equal(read().stats.price.count,71);
  assert(first.valid(read()));
});

const T=R.training;
const roundTrip=value=>JSON.parse(JSON.stringify(value));
test('A training recommendation explains actual evidence and allows a recovery to rest',()=>{
  const b=R.fresh();
  assert.equal(T.suggest(b,1).kind,'price');
  add(b,1,'horizon','hint');
  assert.equal(T.suggest(b,1).reason,'hint');
  add(b,1,'horizon','hint');
  assert.equal(T.suggest(b,1).reason,'hints');
  add(b,1,'turn','miss');
  assert.equal(T.suggest(b,1).kind,'turn');
  add(b,1,'outs','miss');
  add(b,1,'outs','miss');
  assert.equal(T.suggest(b,1).kind,'outs');
  const hand={kind:'outs',id:'a',pick:1,mark:'miss'};
  b.table=[hand,hand,{...hand,id:'b',mark:'clear'},{...hand,id:'c'}];
  assert.match(T.why(T.suggest(b,1)),/2 of the last 3 Practice Table/);
  add(b,1,'outs');
  assert.equal(T.suggest(b,1).kind,'turn');
  for(let i=0;i<5;i++)add(b,1,'outs');
  assert.equal(T.suggest(b,2).kind,'turn');
  assert.equal(T.suggest({stats:{...b.stats,turn:undefined},table:[]},1).kind,'horizon');
});

test('Every skill has guided and related paths, a distinct retest and first-answer protection',()=>{
  assert.deepEqual(new Set(Object.keys(T.routes)),new Set(kinds));
  for(const kind of kinds){
    for(let n=0;n<8;n++){
      const {d,r}=R.exercise({kind,n});
      assert.doesNotMatch(T.method(d,r),/NaN|undefined|Infinity/);
    }
    for(const first of ['miss','hint','clear']){
      const b=R.fresh();
      add(b,20,kind,'miss');
      const check=()=>{
        assert(R.valid(b));
        assert(T.valid(roundTrip(b.plan),b.stats),kind+' '+first+' '+b.plan.at);
      };
      T.act(b,20,'start');
      const p=b.plan;
      const focus=roundTrip(p.focus);
      assert.equal(focus.kind,kind);
      const prices=[];
      for(let i=0;i<3;i++){
        check();
        const item=p.items[i];
        assert.equal(item.kind,i===1&&first==='clear'?T.routes[kind][1]:kind);
        const {lesson,d,r}=R.exercise(item);
        if(item.kind==='price')prices.push(lesson.label(d,r.answer));
        if(!i&&first==='hint')T.act(b,20,'hint');
        if(i===1&&first!=='clear'){
          T.act(b,20,'hint');
          assert(!p.hint);
        }
        check();
        T.act(b,20,'answer','wrong-key');
        assert.equal(p.answers.length,i);
        const wrong=lesson.options(d).find(k=>k!==r.answer);
        T.act(b,20,'answer',!i&&first==='miss'?wrong:r.answer);
        assert.equal(b.stats[item.kind].recent.at(-1),!i?first:i===1&&first!=='clear'?'guided':'clear');
        const snapshot=JSON.stringify(b);
        T.act(b,20,'answer',wrong);
        T.act(b,20,'hint');
        T.act(b,20,'start');
        assert.equal(JSON.stringify(b),snapshot);
        check();
        T.act(b,20,'next');
      }
      check();
      assert.equal(new Set(p.items.map(it=>it.n)).size,3);
      assert.equal(new Set(prices).size,prices.length);
      if(kind==='horizon')assert.notEqual(p.items[0].n%2,p.items[2].n%2);
      assert.deepEqual(roundTrip(p.focus),focus);
      assert.equal(b.stats[kind].due,21);
      assert.equal(b.stats[kind].level,1);
      assert.notEqual(T.suggest(b,20).kind,kind);
    }
  }
});

test('Reviews and training reserve different hands and recover malformed plans independently',()=>{
  const b=R.fresh();
  add(b,3,'price','miss');
  R.act(b,3,'start');
  const old=JSON.stringify(b.run);
  T.act(b,3,'start');
  assert.notEqual(b.plan.items[0].n,b.run.items[0].n);
  T.act(b,3,'answer','final');
  assert.equal(JSON.stringify(b.run),old);
  const corrupted=roundTrip(b);
  corrupted.plan.items[1].kind='constructor';
  const records=new Map([[key,JSON.stringify(corrupted)]]);
  const {R:restored}=setup(records);
  assert(restored.tableStatus().running);
  assert.equal(restored.tableStatus().training,'See training plan');
  restored.tableAnswer({id:'demo',kind:'outs',mark:'clear',pick:1});
  const saved=JSON.parse(records.get(key));
  assert(!saved.plan);
  assert.equal(JSON.stringify(saved.run),old);
  assert.deepEqual(saved.stats.price,roundTrip(b.stats.price));
  const other=R.fresh();
  add(other,1,'bluff','miss');
  T.act(other,1,'start');
  R.act(other,1,'start');
  assert.notEqual(other.plan.items[0].n,other.run.items[0].n);
});

const dash=R.dashboard;
test('The dashboard chooses one next activity, prioritising unfinished work, older reviews, repeated misses and the course',()=>{
  const course={started:false,next:{id:'seats',title:'Take your seat'}};
  const b=R.fresh(),next=()=>dash.recommend(b,15,course);
  assert.equal(next().id,'seats');
  course.started=true;
  course.next={id:'showdown',title:'Read a showdown',resume:true};
  assert.equal(next().label,'Continue');
  add(b,15,'price','miss');
  assert.equal(next().id,'intermediate/review');
  add(b,15,'price','miss');
  assert.equal(next().id,'intermediate/training');
  assert.match(next().why,/2 misses/);
  add(b,14,'outs','miss');
  assert.equal(next().id,'intermediate/review');
  assert.equal(next().title,'Winning rivers');
  T.act(b,15,'start');
  assert.equal(next().label,'Resume training');
  R.act(b,15,'start');
  assert.equal(next().label,'Resume review');
  R.act(b,15,'answer',R.exercise(b.run.items[0]).r.answer);
  assert.match(next().why,/answer is saved/);
  const done=R.fresh();
  for(const kind of kinds)add(done,15,kind);
  assert.equal(dash.recommend(done,15,{next:{id:'table'}}).id,'table');
});

test('A rolling chart groups local dates into seven days or four weeks without moving undated totals',()=>{
  const b=R.fresh();
  for(let day=1;day<=40;day++)add(b,day,'price',day%2?'clear':'miss');
  add(b,40,'price','guided');
  add(b,40,'price','hint');
  add(b,40,'horizon','clear');
  const old=b.stats.price;
  assert.equal(old.count,42);
  assert.equal(old.days.length,28);
  assert.equal(old.days[0].day,13);
  assert.deepEqual({...dash.series(b,40).at(-1)},{day:40,clear:1,hint:1,guided:1,miss:1});
  assert.deepEqual({...dash.series(b,40,'price').at(-1)},{day:40,clear:0,hint:1,guided:1,miss:1});
  const weeks=dash.series(b,40,'price',28);
  assert.deepEqual(Array.from(weeks,d=>d.day),[13,20,27,34]);
  assert.deepEqual(Array.from(weeks,d=>d.clear),[4,3,4,3]);
  assert.equal(dash.series(b,68,'price',28).reduce((n,d)=>n+d.miss,0),0);
  const original=roundTrip(b);
  delete old.days;
  assert.equal(dash.history(old).length,0);
  add(b,41,'price');
  assert.equal(old.days.length,1);
  assert.equal(old.count,43);
  assert.equal(old.days[0].clear,1);
  for(const days of [[null],[{...old.days[0],miss:-1}],[old.days[0],old.days[0]],[{...old.days[0],clear:200}],{}]){
    old.days=days;
    assert.equal(dash.history(old).length,0);
    assert(R.valid(b));
  }
  add(original,75,'price');
  assert.equal(original.stats.price.days.length,1);
});

test('Previous lesson imports remain undated. A live commit or duplicate hand counts only once',()=>{
  const records=new Map(),{A,R}=setup(records);
  const source='table-study.adaptive-river.v1',saved=A.start(null,[]);
  const choose=()=>{
    const d=A.plan(saved)[saved.at];
    saved.answers.push({pick:A.reviewLesson.analyze(d).answer,help:false});
    saved.at++;
    records.set(source,JSON.stringify(saved));
  };
  const read=()=>JSON.parse(records.get(key));
  choose();
  R.sync();
  assert.equal(read().stats.bluff.days,undefined);
  choose();
  R.sync(true);
  R.sync(true);
  const attempt={id:'one',kind:'bluff',pick:0,mark:'miss'};
  R.tableAnswer(attempt);
  R.tableAnswer(attempt);
  assert.equal(read().stats.bluff.count,2);
  assert.equal(read().stats.bluff.days[0].miss,1);
  assert.equal(read().stats.value.days[0].clear,1);
  const before=records.get(key);
  dash.recommend(read(),R.today());
  dash.series(read(),R.today());
  assert.equal(records.get(key),before);
});

test('A guided attempt on or after the due day leaves one spacing advance available',()=>{
  for(const day of [11,17]){
    let b=R.fresh();
    add(b,10,'price');
    add(b,day,'price','guided');
    b=JSON.parse(JSON.stringify(b));
    assert(R.valid(b));
    assert.deepEqual([...R.queue(b,day)],['price']);
    R.act(b,day,'start');
    R.act(b,day,'answer',R.exercise(b.run.items[0]).r.answer);
    R.act(b,day,'next');
    assert.equal(R.queue(b,day).length,0);
    for(const mark of ['guided','clear','clear'])add(b,day,'price',mark);
    assert.equal(b.stats.price.level,2);
    assert.equal(b.stats.price.due,day+3);
    assert(R.valid(b));
    add(b,day,'price','miss');
    add(b,day,'price','clear');
    assert.equal(b.stats.price.level,1);
    assert.equal(b.stats.price.due,day+1);
  }
});

test('One invalid skill preserves twelve histories, cursors, compatible replays and hand receipts',()=>{
  const b=R.fresh();
  for(const kind of kinds)add(b,5,kind);
  b.seen={line:3,river:12,draws:6,styles:2};
  R.act(b,6,'start');
  const item=b.run.items[0];
  R.act(b,6,'answer',R.exercise(item).r.answer);
  const broken=kinds.find(k=>!b.run.items.some(i=>i.kind===k));
  b.stats[broken].recent=['invalid'];
  const receipt={id:'prior',kind:'price',pick:2,mark:'clear'};
  b.table=[receipt,null];
  const raw=JSON.stringify(b);
  const records=new Map([[key,raw]]),{R:review}=setup(records);
  assert(review.tableStatus().running);
  assert.deepEqual({...review.tableAnswer({...receipt,pick:1,mark:'miss'})},receipt);
  review.tableAnswer({id:'later',kind:'price',pick:2,mark:'clear'});
  const saved=JSON.parse(records.get(key));
  assert(review.valid(saved));
  assert.deepEqual(saved.run,roundTrip(b.run));
  assert.deepEqual(saved.seen,b.seen);
  assert.equal(records.get(key+'.recovery'),raw);
  assert.equal(saved.table.length,2);
  for(const kind of kinds){
    if(kind===broken)continue;
    if(kind==='price')assert.equal(saved.stats.price.count,b.stats.price.count+1);
    else assert.deepEqual(saved.stats[kind],roundTrip(b.stats[kind]));
  }
});

test('A broken replay or JSON gets a recovery copy before writing, or stays untouched if that fails',()=>{
  for(const raw of ['{oops',JSON.stringify({stats:{},seen:{},run:{items:[null]}})]){
    const records=new Map([[key,raw]]),{R:review}=setup(records);
    assert.match(review.tableStatus().notice,/recover|read/i);
    review.tableAnswer({id:'new',kind:'bluff',pick:0,mark:'clear'});
    assert.equal(records.get(key+'.recovery'),raw);
    assert.equal(JSON.parse(records.get(key)).stats.bluff.count,1);
    assert(!setup(records).R.tableStatus().notice);
  }
  const original='{unreadable',records=new Map([[key,original]]);
  records.set=()=>{throw Error('quota');};
  const {R:review}=setup(records);
  const attempt={id:'one',kind:'price',pick:0,mark:'guided'};
  review.tableAnswer(attempt);
  assert.equal(records.get(key),original);
  assert.equal(review.tableStatus().persistent,false);
  assert.deepEqual({...review.tableAnswer({...attempt,pick:1,mark:'miss'})},attempt);
});

test('A recommendation can change skills without replacing the previous plan until start',()=>{
  const b=R.fresh(),day=15;
  T.act(b,day,'start');
  for(let i=0;i<3;i++){
    T.act(b,day,'answer',R.exercise(b.plan.items[i]).r.answer);
    T.act(b,day,'next');
  }
  const previous=JSON.stringify(b.plan);
  assert.equal(b.plan.focus.kind,'price');
  add(b,day,'outs','miss');
  add(b,day,'outs','miss');
  const next=dash.recommend(b,day);
  assert.equal(next.id,'intermediate/training/next');
  assert.equal(next.title,'Winning rivers');
  const preview=T.home(b,day,null,null,true);
  assert(preview.includes('<h2>'+next.title+'</h2>'));
  assert(preview.includes('Review previous training'));
  assert.equal(JSON.stringify(b.plan),previous);
  T.act(b,day,'start');
  assert.equal(b.plan.items[0].kind,'outs');
  assert.equal(dash.recommend(b,day).label,'Resume training');
});
