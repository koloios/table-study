'use strict';

const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFile,mkdtemp,readdir,rm,writeFile}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {stageSite,siteFiles}=require('../../scripts/stage-site.cjs');
const path=require('node:path');
const {chromium}=require('playwright-core');

const prefix='/table-study/';
let scratch,root;
let browser,server,origin;
before(async()=>{
  if(process.env.TABLE_STUDY_SITE){
    root=path.resolve(process.env.TABLE_STUDY_SITE);
    const expected=siteFiles();
    const entries=await readdir(root,{recursive:true,withFileTypes:true});
    const actual=entries.filter(e=>!e.isDirectory()).map(e=>
      path.relative(root,path.join(e.parentPath,e.name)).split(path.sep).join('/'));
    assert.deepEqual(actual.sort(),expected);
    for(const file of expected){
      const packaged=await readFile(path.join(root,file));
      const source=await readFile(path.resolve(__dirname,'../..',file));
      assert(packaged.equals(source),'Packaged file differs from the tested source: '+file);
    }
  }else{
    scratch=await mkdtemp(path.join(tmpdir(),'table-study-browser-'));
    root=path.join(scratch,'site');
    stageSite(root);
  }
  server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(!url.pathname.startsWith(prefix)){res.writeHead(404).end();return;}
    const file=path.resolve(root,url.pathname.slice(prefix.length)+(url.pathname.endsWith('/')?'index.html':''));
    if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
    try {
      const data=await readFile(file);
      const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css'}[path.extname(file)];
      res.writeHead(200,{'Content-Type':(mime || 'application/octet-stream')+'; charset=utf-8'}).end(data);
    } catch {res.writeHead(404).end();}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port+prefix;
  browser=await chromium.launch({channel:'chrome',headless:true});
});
after(async()=>{
  await browser?.close();
  if(server?.listening)await new Promise(resolve=>server.close(resolve));
  if(scratch)await rm(scratch,{recursive:true,force:true});
});
async function open(t,route){
  const context=await browser.newContext({baseURL:origin});
  t.after(()=>context.close());
  const page=await context.newPage();
  await page.goto(route);
  return {context,page};
}
const button=(page,name)=>page.getByRole('button',{name,exact:true});
test('Slumbot loads only when the learner requests the hosted table',async t=>{
  const {page}=await open(t,'about:blank');
  const hosted='https://slumbot.com/';
  const requests=[];
  await page.route('https://slumbot.com/**',route=>{
    requests.push(route.request().url());
    return route.fulfill({contentType:'text/html',body:'<title>Hosted table fixture</title>'});
  });
  await page.goto('./#table');
  await page.getByRole('link',{name:'Play Slumbot',exact:true}).click();
  await page.getByRole('heading',{name:'Play Slumbot',exact:true}).waitFor();
  assert.equal(await page.locator('iframe').count(),0);
  assert.deepEqual(requests,[]);
  await Promise.all([
    page.waitForResponse(hosted),
    button(page,'Load Slumbot’s table').click()
  ]);
  assert.equal(await page.locator('iframe').getAttribute('src'),hosted);
  assert.deepEqual(requests,[hosted]);
});
test('The big blind hears the new street and who acts first',async t=>{
  const {page}=await open(t,'./#table');
  await page.evaluate(()=>{HeadsUp.chooseAction=v=>({type:v.legal.canCheck?'check':'call'});});
  const panel=page.getByRole('region',{name:'Decision controls'});
  await button(panel,'Fold').click();
  await button(panel,'Deal next hand').click();
  await panel.getByText(/Mira called 1/).waitFor();
  await button(panel,'Raise').click();
  await panel.getByText(/The flop is dealt. You act first/).waitFor();
  assert.doesNotMatch(await panel.innerText(),/Mira called/);
  await button(panel,'Bet').click();
  await panel.getByText(/The turn is dealt. You act first/).waitFor();
  assert.doesNotMatch(await panel.innerText(),/Mira called/);
});
test('Opening, reloading, and acting in an older guided-hand tab preserve the latest step',async t=>{
  const {context,page}=await open(t,'./turn-study/');
  await page.locator('[data-cmd=correct]').click();
  await page.getByRole('button',{name:'Watch Ivo fold'}).waitFor();
  const other=await context.newPage();
  await other.goto('./turn-study/');
  await page.locator('[data-cmd=jump2]').click();
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('table-study.guided-hand.v2')));
  await page.locator('[data-cmd=call]').waitFor();
  const current=await saved();
  assert.equal(current.current.step,8);
  await other.getByRole('button',{name:'Watch Ivo fold'}).click();
  await other.getByText(/Another tab updated this hand/).waitFor();
  assert.deepEqual(await saved(),current);
  await other.locator('[data-cmd=price8]').click();
  await other.waitForFunction(()=>JSON.parse(localStorage.getItem('table-study.guided-hand.v2')).current.price===8);
  const later=await saved();
  await page.reload();
  assert.equal(await page.locator('[data-cmd=call]').innerText(),'Call 8');
  assert.deepEqual(await saved(),later);
});
test('Submitted ranges, plans, revealed turns and caller predictions survive reload',async t=>{
  const {page}=await open(t,'./#intermediate/ranges');
  await page.getByLabel('Which hand is impossible?').selectOption('K♥ K♦');
  await page.getByLabel('Which visible card rules it out?').selectOption('K♥');
  await button(page,'Check the blocker').click();
  await page.getByText('Which hands and histories matter?').waitFor();
  assert.equal(await page.locator('[data-holdings]').count(),0);
  await page.reload();
  await page.locator('[name=betShare]').fill('18.8');
  await page.locator('[name=checkShare]').fill('15.3');
  await page.locator('[name=betAction]').selectOption('call');
  await page.locator('[name=checkAction]').selectOption('fold');
  await button(page,'Check my decisions').click();
  await page.getByText('Decision review',{exact:true}).waitFor();
  await page.reload();
  await button(page,'Try an independent hand').waitFor();
  await button(page,'History unknown').click();
  assert.match(await page.locator('[data-result]').innerText(),/17%.*Call/s);
  await button(page,'Checked').click();
  assert.match(await page.locator('[data-result]').innerText(),/15.3%.*Fold/s);
  await page.goto('./#intermediate/streets');
  for(const [field,value] of Object.entries({size:'10',reason:'value',blank:'value',danger:'caution'})){
    await page.locator('[name='+field+']').selectOption(value);
  }
  await page.locator('[name=stack]').fill('90');
  await button(page,'Commit my plan and see the turn').click();
  const firstTurn=await page.locator('[data-feedback]').innerText();
  await button(page,'Compare the other turn').click();
  await page.waitForFunction(text=>document.querySelector('[data-feedback]').innerText!==text,firstTurn);
  const feedback=await page.locator('[data-feedback]').innerText();
  await page.reload();
  assert.equal(await page.locator('[data-feedback]').innerText(),feedback);
  await page.locator('[name=smallCount]').selectOption('4');
  for(const hand of ['K♥ Q♥','9♣ 8♣','Q♣ J♣'])await page.locator('[value="'+hand+'"]').check();
  await button(page,'Check my prediction').click();
  await page.getByText('How the price changes her range',{exact:true}).waitFor();
  await page.reload();
  await button(page,'Try an independent hand').click();
  await page.getByText(/Independent hand · Flop/).waitFor();
});
test('An unfamiliar river saves first judgments, reverses the play on replay and leads to practice',async t=>{
  const {context,page}=await open(t,'./#intermediate/river-read');
  const other=await context.newPage();
  await other.goto('./#intermediate/river-read');
  async function submit(p,read,play,change) {
    for(const [name,v] of Object.entries({read,play,change}))await p.locator('input[name='+name+'][value='+v+']').check();
    await button(p,'Commit my read').press('Enter');
    await p.getByRole('heading',{name:'Review your read'}).waitFor();
  }
  assert.equal(await page.getByText('Price your call').count(),0);
  await submit(page,'value','fold','draws');
  const review=page.locator('.decision-panel');
  const first=await review.innerText();
  assert.match(first,/14.3%/);
  assert.match(first,/−5.14 chips/);
  assert.match(first,/\+7.20 chips/);
  assert.equal((first.match(/Matched ·/g)||[]).length,3);
  await submit(other,'draw','call','made');
  assert.equal(await other.locator('.decision-panel').innerText(),first);
  await page.reload();
  assert.equal(await review.innerText(),first);
  await button(page,'Try the other hand').click();
  await page.getByRole('heading',{name:'Your river decision'}).waitFor();
  await submit(page,'draw','call','made');
  assert.match(await review.innerText(),/55.6%/);
  assert.match(await review.innerText(),/\+19.56 chips/);
  assert.match(await review.innerText(),/−4.97 chips/);
  assert.equal(((await review.innerText()).match(/Matched ·/g)||[]).length,3);
  await page.getByRole('link',{name:'Play at the Practice Table',exact:true}).click();
  await page.getByRole('region',{name:'Decision controls'}).waitFor();
});
test('A missed checked-to range gets one focused exercise before the next lesson',async t=>{
  const {page}=await open(t,'./#intermediate/mixed-river');
  await page.setViewportSize({width:390,height:844});
  const answers=[['bet','call',4],['bet','large',30],['bet','fold',-4],['check','small',24]];
  for(const [i,[read,action,chips]] of answers.entries()) {
    await page.locator('input[name=read][value='+read+']').check();
    await page.locator('input[name=action][value='+action+']').check();
    await page.locator('[name=chips]').fill(String(chips));
    await button(page,'Check my decision').press('Enter');
    await button(page,i===3?'See session review':'Next decision').click();
  }
  await page.getByRole('heading',{name:'Separate checks from calls'}).waitFor();
  assert.equal(await page.locator('form').count(),1);
  await page.getByLabel('1 in 2',{exact:true}).check();
  await button(page,'Check my answer').press('Enter');
  await page.locator('[data-drill-feedback]').waitFor();
  assert.match(await page.locator('[data-drill-feedback]').innerText(),/^Correct/);
  await page.reload();
  await page.locator('[data-drill-feedback]').waitFor();
  await page.getByRole('link',{name:'Read an unfamiliar river',exact:true}).click();
  await page.getByRole('heading',{name:'Your river decision'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
});

test('Bridge saves the first card, adapts a fresh check, and continues to the next lesson',async t=>{
  const {page,context}=await open(t,'./#bridge');
  await page.getByRole('link',{name:/Start · Your seat and your turn/}).click();
  await page.getByRole('button',{name:'Play ace of clubs'}).waitFor();
  const old=await context.newPage();await old.goto('./#bridge/seat');
  await page.getByRole('button',{name:'Play ace of clubs'}).press('Enter');
  await button(page,'Continue').waitFor();
  await old.getByRole('button',{name:'Wait for West to play again'}).click();
  await button(old,'Continue').waitFor();
  await page.reload();await button(page,'Continue').click();
  await button(page,'South').click();await button(page,'Continue').click();
  await button(page,'Hint').click();
  await page.getByText(/Hint · First identify/).waitFor();
  await page.locator('[data-choice="2"]').click();await button(page,'Continue').click();
  await page.getByRole('heading',{name:'Which partnership wins?'}).waitFor();
  await button(page,'East–West').click();await button(page,'Continue').click();
  await page.getByRole('heading',{name:'Lesson complete'}).waitFor();
  await page.getByRole('link',{name:/Continue · Follow suit/}).click();
  await page.getByRole('heading',{name:'Follow suit and follow the winner'}).waitFor();
});
test('All Bridge maps and lessons open; the card-placement exercise works with a keyboard',async t=>{
  const {page}=await open(t,'./#bridge/intermediate');
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:390,height:844});
  const ids=await page.evaluate(()=>[...BridgeCourse.byId.keys()]);
  assert.equal(ids.length,28);
  for(const id of ids){
    await page.goto('./#bridge/'+id);
    await page.locator(id==='full-nt'?'[data-board-choice]':'[data-study=answer]').first().waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,id);
  }
  await page.goto('./#bridge/distribution');
  // Progress through the authored decisions using their actual rendered controls.
  for(;;){
    const i=await page.evaluate(()=>{
      const l=BridgeCourse.byId.get('distribution'),r=BridgeCourse.load(l);
      return l.steps[r.at]?.correct[0]??null;
    });
    if(i===null)break;
    await page.locator('[data-choice="'+i+'"]').click();await button(page,'Continue').click();
    await page.locator('[data-study=next]').waitFor({state:'detached'});
  }
  for(const [i,seat] of ['West','West','East'].entries()){
    await page.locator('[data-lab="'+seat+'"]').press('Enter');
    await page.waitForFunction(count=>document.querySelectorAll('[data-lab-host] .felt .note-card').length===count,i+1);
  }
  await button(page,'2–1').press('Enter');await page.getByRole('heading',{name:'How often does that split occur?'}).waitFor();
  assert.deepEqual(await page.locator('.split-counts strong').allTextContents(),['11%','39%','39%','11%']);
  assert.match(await page.locator('.split-counts li').nth(1).innerText(),/2–1 · Yours/);
  await button(page,'West discards').press('Enter');
  await button(page,'Two rounds').press('Enter');
  assert.match(await page.locator('[data-explanation]').innerText(),/East started with all three/);
  await button(page,'Both follow').click();
  assert.equal(await page.locator('[data-explanation]').innerText(),'');
  await button(page,'One round').click();
  assert.match(await page.locator('[data-explanation]').innerText(),/Correct/);
  await page.reload();await button(page,'Finish the exercise').click();
  await page.getByRole('heading',{name:'Lesson complete'}).waitFor();
  assert.deepEqual(errors,[]);
});
test('Predictions reveal the draw horizon, losing flush cards and evidence from a low play',async t=>{
  const {page}=await open(t,'./#flop-odds');
  page.setDefaultTimeout(15000);
  const result=page.locator('[data-explanation]');
  for(const answer of ['9/47','Only the turn. Another bet could come before the river.','9/46']){
    await button(page,answer).click();
    await button(page,'Continue').click();
  }
  assert.equal(await page.locator('.experiment').count(),0);
  await button(page,'1 − (38/47 × 37/46)').click();
  await button(page,'Both cards').click();
  await button(page,'756 in 2,162').click();
  assert.match(await result.innerText(),/35.0%/);
  await button(page,'After a miss').click();
  await button(page,'9 in 46').click();
  assert.match(await result.innerText(),/19.6%/);
  await page.goto('./#price');
  await button(page,'Work through a call').click();
  await button(page,'2 / 16').click();
  await button(page,'Continue').click();
  await button(page,'Fold').click();
  assert.match(await result.innerText(),/15.9%.*2♥.*J♥.*full house/s);
  await result.locator('summary').click();
  assert.match(await result.innerText(),/-0.82/);
  await button(page,'Mira has aces').click();
  await button(page,'Call 4').click();
  assert.match(await result.innerText(),/20.5%.*Correct/s);
  await page.goto('./#bridge/finesse');
  for(const choice of [1,2,0,1,2]){
    await page.locator('[data-choice="'+choice+'"]').click();
    await button(page,'Continue').waitFor();
    if(await page.locator('.experiment').count())break;
    await button(page,'Continue').click();
  }
  await button(page,'Half the time').click();
  await button(page,'One third').click();
  assert.match(await result.innerText(),/33.3%/);
  await button(page,'Always').click();
  await button(page,'Half').click();
  assert.match(await result.innerText(),/50.0%/);
});
test('A stale opening lead cannot skip a lesson 8 warmup chosen in another tab',async t=>{
  const {page,context}=await open(t,'./#bridge/full-nt');
  const other=await context.newPage();
  await other.goto('./#bridge/full-nt');
  await button(page,'Practise with shorter examples first').click();
  await page.locator('[data-study=answer]').first().waitFor();
  await button(other,'West').click();
  await other.locator('[data-study=answer]').first().waitFor();
  await other.reload();
  const record=await other.evaluate(()=>BridgeCourse.load(BridgeCourse.byId.get('full-nt')));
  assert.equal(record.at,0);
  assert.deepEqual(record.boards,[]);
});
test('A complete no-trump board resumes mid-trick and hands off to the independent board',async t=>{
  const {page}=await open(t,'./#bridge/full-nt');
  await page.getByRole('heading',{name:'Who makes the opening lead?'}).waitFor();
  assert.equal(await page.getByText('North · Dummy').count(),0);
  // Hold the same lock that another tab might be using during a write.
  await page.evaluate(()=>new Promise(ready=>{
    navigator.locks.request('table-study.bridge-course.v1.full-nt',()=>new Promise(release=>{
      window.releaseBoardLock=release;ready();
    }));
  }));
  await button(page,'West').click();
  assert.equal(await page.getByRole('heading',{name:'Who makes the opening lead?'}).count(),1);
  await page.evaluate(()=>window.releaseBoardLock());
  await page.getByRole('heading',{name:'Plan your source of tricks'}).waitFor();
  await page.reload();await page.getByRole('heading',{name:'Plan your source of tricks'}).waitFor();
  await button(page,'Hint').click();
  await page.getByText(/Count each ace and king/).waitFor();
  await button(page,'Four sure tricks, then develop diamonds').click();
  const play=async card=>page.locator('[data-board-card="'+card+'"]').click();
  await play('3♠');await play('A♠');await button(page,'Collect the trick').click();
  await play('5♦');await play('K♦');await button(page,'Collect the trick').click();
  await page.getByRole('heading',{name:'How can you reach dummy?'}).waitFor();
  await page.reload();
  await page.getByText(/1 won · Target 8 · 11 tricks left · 7 more needed/).waitFor();
  await page.locator('.nt-turn').getByText(/East leads next/).waitFor();
  await page.getByRole('button',{name:'6 of diamonds'}).click();
  await page.getByRole('heading',{name:'Play from South · Trick 3'}).waitFor();
  await page.reload();
  assert.match(await page.locator('.nt-turn').innerText(),/East led A♣ · South to play/);
  await page.getByText(/Correct. South can lead/).waitFor();
  await play('2♣');
  await page.getByRole('heading',{name:'Play from dummy · Trick 3'}).waitFor();
  await page.evaluate(async()=>{
    const l=BridgeCourse.byId.get('full-nt'),tick=()=>new Promise(r=>setTimeout(r,4));
    for(let i=0;i<75;i++){
      const r=BridgeCourse.load(l),actions=r.boards[0]?.actions||[],state=BridgeBoard.resume(l.id,0,actions);
      if(state.phase==='done'){document.querySelector('[data-board-finish]').click();return;}
      let b;
      if(state.phase==='play'){
        const card=BridgeBoard.legal(state.hands[state.turn],state.trick)[0];
        b=document.querySelector('[data-board-card="'+card+'"]');
      }else{
        const p=BridgeBoard.panel(state);
        const answer=p.answer || (state.phase==='score'?String(BridgeBoard.result(state).southScore):p.options[0]);
        b=document.querySelector('[data-board-choice="'+Math.max(0,p.options.indexOf(answer))+'"]');
      }
      b.click();
      while((BridgeCourse.load(l).boards[0]?.actions.length||0)===actions.length)await tick();
    }
    throw Error('Board did not finish');
  });
  await page.getByRole('heading',{name:'Who makes the opening lead?'}).waitFor();
  const scoring=await page.evaluate(()=>BridgeCourse.load(BridgeCourse.byId.get('full-nt')).boards[0].result);
  assert.equal(scoring.nsTricks,scoring.declarerTricks);
  assert.equal(scoring.decisions.find(d=>d.skill==='plan').hint,true);
  assert.equal(scoring.skills.plan,false);
  await page.reload();await page.getByRole('heading',{name:'Who makes the opening lead?'}).waitFor();
});

async function checkDefenceHandoff(page){
  const board=require('../../assets/bridge-board.js');
  const key='table-study.bridge-course.v1.defend-board';
  const original=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const primary=page.locator('.bridge-continue a.main');
  const fresh='Play a fresh defence board';
  const onward='Enter Intermediate Bridge';
  assert.equal(await primary.textContent(),onward);
  // Each saved path is a legal 13-trick board. One misses the continuation;
  // another never presents it. The score fixtures are from North–South's side.
  function replay(variant,plays,score){
    const cards=plays.split(' '),actions=[];
    let s=board.resume('defend-board',variant);
    while(s.phase!=='done'){
      let a;
      if(s.phase==='play')a=cards.shift();
      else if(s.phase==='leader')a=s.turn;
      else if(s.phase==='auction')a='Pass';
      else if(s.phase==='score')a=String(score);
      else {const p=board.panel(s);a=p.answer || p.options[0];}
      actions.push(a);
      s=board.resume('defend-board',variant,actions);
      assert(s,'Legal fixture action '+a);
    }
    assert.equal(cards.length,0);
    return {actions,result:board.result(s)};
  }
  const missed=replay(0,'K♠ 7♣ T♥ J♦ 4♣ 5♥ Q♠ 4♦ J♠ T♠ 9♠ 3♥ 6♦',50);
  const unseen=replay(0,'T♥ 7♣ 4♦ 9♠ 4♣ J♠ 6♦ 5♥ J♦ 3♥ K♠ T♠ Q♠',100);
  const missedAgain=replay(1,'4♥ 9♣ 8♠ 2♦ A♣ 9♠ 5♥ T♠ J♠ 9♦ 2♠ 5♦ T♦',-600);
  assert.equal(missed.result.continuationCorrect,false);
  assert.equal(unseen.result.continuationCorrect,null);
  assert.equal(missedAgain.result.continuationCorrect,false);
  async function restore(boards){
    await page.evaluate(({key,record})=>localStorage.setItem(key,JSON.stringify(record)),{key,record:{...original,boards}});
    await page.goto('./#bridge');await page.reload();
    await page.getByRole('heading',{name:'Course complete'}).waitFor();
  }
  await restore([missed,missedAgain]);
  await primary.click();
  assert.equal(new URL(page.url()).hash,'#bridge/defend-board/3');
  await page.getByRole('heading',{name:'Who makes the opening lead?'}).waitFor();
  await button(page,'South').click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).extraDefenceBoards?.[0].actions.length===1,key);
  await page.reload();
  await page.getByRole('heading',{name:'Play from South · Trick 1'}).waitFor();
  const previousBoards=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).boards,key);
  assert.deepEqual(previousBoards,[missed,missedAgain]);
  await restore([missed]);
  assert.equal(await primary.textContent(),fresh);
  await page.getByText('Revisit on a fresh board',{exact:true}).first().waitFor();
  await primary.click();
  await page.getByRole('heading',{name:'Your call as South'}).waitFor();

  await restore([unseen]);
  assert.equal(await primary.textContent(),fresh);
  await page.getByText('Yet to demonstrate a defensive continuation',{exact:true}).waitFor();
  await primary.click();
  const retry=replay(1,'4♥ A♣ 8♠ 2♦ 9♣ 9♠ 5♥ T♠ J♠ 9♦ 5♦ T♦ 2♠',-600);
  for(const [i,a] of retry.actions.entries()){
    const s=board.resume('defend-board',1,retry.actions.slice(0,i));
    const selector=s.phase==='play'?'[data-board-card="'+a+'"]':'[data-board-choice="'+board.panel(s).options.indexOf(a)+'"]';
    await page.locator(selector).click();
    await page.waitForFunction(({key,n})=>JSON.parse(localStorage.getItem(key)).boards[1]?.actions.length===n,{key,n:i+1});
    if(i===5){
      await page.reload();await page.goto('./#bridge');
      await page.getByRole('link',{name:'Resume your defence board'}).click();
    }
  }
  await button(page,'Finish board').click();
  await page.getByRole('link',{name:'See course results'}).click();
  assert.equal(await primary.textContent(),onward);
  const defenceRow=page.locator('.bridge-evidence li').filter({hasText:/^Defence /});
  assert.equal(await defenceRow.locator('strong').textContent(),'Independent');
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.deepEqual(saved.boards[0],unseen);
  assert.deepEqual(saved.boards[1].result,retry.result);
}
// Run the actual lesson controls, including the earlier pilot and both capstones,
// in syllabus order. The answer key is used only by this automated walkthrough.
test('A solo learner can finish both Bridge tracks, review the capstones and keep the first choices',async t=>{
  const {page}=await open(t,'./#bridge');
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.getByRole('link',{name:/Start · Your seat/}).click();
  const tracks=await page.evaluate(()=>[BridgeCourse.foundation,BridgeCourse.intermediate].map(units=>units.map(l=>l.id)));
  for(const ids of tracks){
    for(const [index,id] of ids.entries()){
      if(index===0 && id==='finesse'){
        await page.getByRole('link',{name:'Enter Intermediate Bridge',exact:true}).click();
        await page.getByRole('link',{name:/Start · Find another trick/}).click();
      }
      assert.equal(new URL(page.url()).hash,'#bridge/'+id);
      await page.waitForFunction(id=>document.title===BridgeCourse.byId.get(id).title+' · Table Study' && document.querySelector(id==='full-nt'?'[data-board-choice]':'[data-study=answer]'),id);
      await page.evaluate(async id=>{
        const lesson=BridgeCourse.byId.get(id),key='table-study.bridge-course.v1.'+id;
        const press=async (el,k=key)=>{
          if(!el)throw Error('Missing control in '+id);
          el.click();await navigator.locks.request(k,()=>{});
        };
        for(let turn=0;turn<300;turn++){
          const r=BridgeCourse.load(lesson);
          if(document.querySelector('[data-workshop]')){
            const path={
              score:[2,'next',0,'next',1,'next',1,'finish'],
              game:[2,'finish'],
              auction:[3,0,0,0,1,'next',0,'next',2,'next',1,'next',1,'next',0,1,'finish'],
              open:['count','next',1,'next',1,'next',1,'next',2,'next',0,'finish'],
              respond:[2,'next',1,'next',2,'next',0,'next',1,'finish'],
              fit:[1,'next',1,'next',0,'next',1,'next',1,'next',1,'next',1,'next',
                2,'next',0,'next',1,'next',0,'next',1,'next',1,'next',2,'next',1,'finish']
            }[id];
            await press(document.querySelector('[data-work="'+path[r.practice?.length || 0]+'"]'));
            continue;
          }
          if(r.at<lesson.steps.length){
            const step=lesson.steps[r.at];
            await press(document.querySelector('[data-choice="'+step.correct[0]+'"]'));
            await press(document.querySelector('[data-study=next]'));
            continue;
          }
          if(document.querySelector('[data-lab-host]')){
            const control=document.querySelector('[data-lab=finish],[data-lab=other],[data-lab=collect],[data-lab="2–1"],[data-lab="3–0"]');
            if(id==='distribution'){
              const n=(r.lab||[]).length;
              await press(document.querySelector('[data-lab="'+(['West','East','West','2–1','finish'][n])+'"]'));
            }else if(control)await press(control);
            else{
              const before=r.version;
              for(const card of document.querySelectorAll('[data-lab]')){
                await press(card);
                if(BridgeCourse.load(lesson).version!==before)break;
              }
              if(BridgeCourse.load(lesson).version===before)throw Error('No legal play in ending');
            }
            continue;
          }
          if(document.querySelector('[data-board]')){
            const variant=r.boards[0]?.result?1:0;
            const s=BridgeBoard.resume(id,variant,r.boards[variant]?.actions||[]);
            if(s.phase==='done'){await press(document.querySelector('[data-board-finish]'));continue;}
            if(s.phase==='play'){
              const legal=BridgeBoard.legal(s.hands[s.turn],s.trick);
              const c=(!s.trick.length && !s.tricks.length && legal.includes(s.b.lead))?s.b.lead:legal[0];
              await press(document.querySelector('[data-board-card="'+c+'"]'));continue;
            }
            const p=BridgeBoard.panel(s);
            let a=p.answer || p.options[0];
            if(s.phase==='auction' && id==='declare-board')a=p.options.find(v=>v!=='Pass')||'Pass';
            if(s.phase==='leader')a=s.turn;
            if(s.phase==='score' && id.endsWith('-board'))a=String(BridgeBoard.result(s).southScore);
            await press(document.querySelector('[data-board-choice="'+p.options.indexOf(a)+'"]'));continue;
          }
          if(id==='save-winner' && !BridgeCourse.done(lesson,r))return;
          if(!BridgeCourse.done(lesson,r))throw Error('No onward path in '+id);
          return;
        }
        throw Error('Route limit reached for '+id);
      },id);
      if(id==='save-winner'){
        await page.getByRole('link',{name:'Sit down at the table'}).click();
        await button(page,'West').click();
        await page.locator('[data-card]').first().waitFor();
        await page.evaluate(async()=>{
          const key='table-study.bridge-pilot.v1';
          const click=async b=>{if(!b)throw Error('Missing pilot control');b.click();await navigator.locks.request(key,()=>{});};
          for(let i=0;i<50;i++){
            const r=JSON.parse(localStorage.getItem(key));
            if(r.checkpointComplete)return;
            const s=Bridge.resume(r.seed,r.actions);
            function good(s){
              if(s.finished.length===3)return s.ns>=7?[]:null;
              const choices=s.trick.length===4?['collect']:Bridge.legalCards(s.hands[s.turn],s.trick);
              for(const a of choices){const copy=structuredClone(s);Bridge.advance(copy,a);const rest=good(copy);if(rest)return [a,...rest];}
              return null;
            }
            if(document.querySelector('[data-bridge=fresh]'))await click(document.querySelector('[data-bridge=fresh]'));
            else if(document.querySelector('[data-bridge=led]'))await click(document.querySelector('[data-bridge=led]'));
            else if(s.trick.length===4)await click(document.querySelector('[data-bridge=collect]') || document.querySelector('[data-bridge="'+Bridge.winner(s.trick)+'"]'));
            else await click(document.querySelector('[data-card="'+good(s)[0]+'"]'));
          }
          throw Error('Pilot did not finish');
        });
        await page.getByRole('link',{name:'Return to lesson 4'}).click();
      }
      await page.getByRole('heading',{name:'Lesson complete'}).waitFor();
      if(id==='declare-board'){
        await page.locator('[data-board-review] summary').first().click();
        await page.getByText('Reveal the four starting hands',{exact:true}).waitFor();
      }
      if(index<ids.length-1)await page.getByRole('link',{name:/^Continue ·/}).click();
      else await page.getByRole('link',{name:'See course results'}).click();
    }
    await page.getByRole('heading',{name:'Course complete'}).waitFor();
    if(ids[0]==='seat')await checkDefenceHandoff(page);
  }
  await page.reload();
  await page.getByText('8 of 8 units complete').waitFor();
  assert.deepEqual(errors,[]);
});

async function passShortChecks(page,answers){
  for(const i of answers){
    await page.locator('[data-choice="'+i+'"]').click();
    await button(page,'Continue').click();
    await page.locator('[data-study=next]').waitFor({state:'detached'});
  }
}
test('Trump comparisons change the winning seat and count opposing hearts only after commitment',async t=>{
  const {page}=await open(t,'./#bridge/trump');
  page.setDefaultTimeout(15000);
  await page.setViewportSize({width:390,height:844});
  await passShortChecks(page,[0]);
  await button(page,'South').click();
  const experiment=page.locator('[data-experiment]');
  await experiment.locator('[data-try-card="4♥"]').press('Enter');
  assert.match(await experiment.innerText(),/2 of 2/);
  await button(page,'No-trump').click();
  assert.equal(await experiment.locator('[role=status]').innerText(),'');
  await experiment.locator('[data-try-card="4♥"]').click();
  assert.match(await experiment.innerText(),/0 of 2/);
  await button(page,'New hand · North has the ace').click();
  await experiment.locator('[data-try-card="5♣"]').press('Enter');
  assert.match(await experiment.innerText(),/North wins.*South wins.*2 of 2/s);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto('./#bridge/draw-trumps');
  await passShortChecks(page,[0,1,0]);
  await button(page,'West').click();
  await button(page,'Lose up to three tricks and draw trumps').click();
  const card=c=>page.locator('[data-board-card="'+c+'"]');
  await card('3♥').click();
  await page.getByText(/You hold diamonds/).waitFor();
  for(const [a,b] of [['5♦','K♦'],['A♥','3♥'],['K♥','7♥']]){
    await card(a).click();await card(b).click();await button(page,'Collect the trick').click();
  }
  await page.getByRole('heading',{name:'Count the opposing trumps'}).waitFor();
  await page.reload();
  assert.equal(await page.locator('.trump-tally').count(),0);
  assert.equal(await page.locator('.bridge-plays li').count(),3);
  await button(page,'Hint').click();
  await page.getByText(/Start with thirteen hearts/).waitFor();
  await button(page,'1').press('Enter');
  await page.locator('.trump-tally').getByText('1 left').waitFor();
  await card('Q♥').click();await page.locator('.trump-tally').getByText('0 left').waitFor();
  await page.reload();
  await page.getByRole('heading',{name:'Play from dummy · Trick 4'}).waitFor();
  assert.equal(await page.locator('.trump-tally .note-card').count(),5);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

test('South leads before dummy appears and returns North’s suit after an interrupted defence',async t=>{
  const {page}=await open(t,'./#bridge/opening-lead');
  page.setDefaultTimeout(15000);
  await passShortChecks(page,[0]);
  assert.equal(await page.locator('.lead-cards button').count(),13);
  await button(page,'Lead queen of diamonds').press('Enter');
  await page.getByText(/That card is legal/).waitFor();
  assert.equal(await page.getByText('West · Dummy').count(),0);
  await button(page,'Lead king of diamonds').press('Enter');
  await page.getByText('West · Dummy').waitFor();
  await page.reload();
  assert.equal(await page.locator('.lead-cards .note-card').count(),12);
  await button(page,'Continue').click();
  await page.locator('[data-study=next]').waitFor({state:'detached'});
  await passShortChecks(page,[1,1]);
  await page.getByRole('link',{name:/Continue · Defend with a hidden partner/}).click();
  await passShortChecks(page,[0,1,0,1]);
  await button(page,'North').click();
  await page.getByText('East · Dummy').waitFor();
  assert.doesNotMatch(await page.locator('.felt').innerText(),/Target 5|North · Dummy/);
  await button(page,'5 tricks').click();
  const card=c=>page.locator('[data-board-card="'+c+'"]');
  for(const c of ['4♥','A♦']){
    await card(c).press('Enter');
    await button(page,'Collect the trick').click();
  }
  await page.getByRole('heading',{name:'Read the opening suit'}).waitFor();
  await button(page,'5').click();
  await page.getByText(/Try to develop partner/).waitFor();
  await page.reload();
  await page.getByText(/Defence · 1 won · Target 5/).waitFor();
  assert.equal(await page.locator('[data-board-card]').count(),11);
  await card('7♥').press('Enter');
  // The seven draws West's ace. Returning partner’s suit still meets the goal.
  await page.getByRole('heading',{name:'West wins trick 3'}).waitFor();
  assert.equal(await page.getByText(/Compare returns on trick/).count(),0);
  const saved=await page.evaluate(()=>BridgeCourse.load(BridgeCourse.byId.get('defend')).boards[0]);
  assert.equal(saved.actions.at(-1),'7♥');
  assert.match(await page.locator('.feedback').innerText(),/Correct.*5♥.*7♥/s);
});

test('Score slips preserve a first prediction and switch sides when South defends',async t=>{
  const {page,context}=await open(t,'./#bridge/score');
  page.setDefaultTimeout(12000);
  await passShortChecks(page,[1,0,0]);
  const old=await context.newPage();
  await old.goto('./#bridge/score');
  await button(old,'Down 1').waitFor();
  assert.equal(await page.locator('.score-slip').count(),0);
  await button(page,'Hint').click();
  await page.getByText(/Hint · Count the difference/).waitFor();
  await button(page,'Made with 1 overtrick').press('Enter');
  await button(page,'Continue').waitFor();
  await button(old,'Down 1').click();
  await button(old,'Continue').waitFor();
  assert.match(await old.locator('.feedback').innerText(),/Correct · Made with 1 overtrick/);
  await button(page,'Continue').click();
  await button(page,'+140').click();
  await button(page,'Score as a defender').waitFor();
  await page.reload();
  assert.deepEqual(await page.locator('.score-pair b').allTextContents(),['+140','−140']);
  await button(page,'Score as a defender').click();
  await button(page,'Down 2').click();
  await button(page,'Continue').click();
  await button(page,'−200').click();
  await page.locator('.score-compare').waitFor();
  assert.match(await page.locator('.feedback').innerText(),/You chose −200.*answer is \+200/);
  assert.deepEqual(await page.locator('.score-compare .score-pair b').allTextContents(),['+100','−100','+200','−200']);
  await button(page,'Continue to the checks').click();
  await passShortChecks(page,[2,0]);
  await page.getByText('Lesson complete',{exact:true}).waitFor();
  const key='table-study.bridge-course.v1.score';
  const saved=await page.evaluate(key=>localStorage.getItem(key),key);
  assert.deepEqual(JSON.parse(saved).practice,['hint','Made with 1 overtrick','next','+140','next','Down 2','next','−200']);
  await page.getByText('Review your practice',{exact:true}).click();
  await page.getByText(/Made with 1 overtrick · Hint used/).waitFor();
  await button(page,'Fill in a score slip').click();
  await button(page,'Down 1').click();
  await button(page,'Return to lesson review').click();
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),saved);
});

test('Game compares identical tricks in three strains without changing saved progress',async t=>{
  const {page}=await open(t,'./#bridge/game');
  await page.setViewportSize({width:390,height:844});
  await passShortChecks(page,[1,2]);
  assert.equal(await page.locator('[data-comparison]').count(),0);
  await button(page,'220 points').press('Enter');
  const comparison=page.locator('[data-comparison]');
  await comparison.waitFor();
  const totals=()=>comparison.locator('.score-pair b').allTextContents();
  assert.deepEqual(await totals(),['+120','−120','−100','+100']);
  await button(page,'9 tricks').press('Enter');
  assert.deepEqual(await totals(),['+150','−150','+600','−600']);
  await button(page,'Non-vulnerable').click();
  assert.deepEqual(await totals(),['+150','−150','+400','−400']);
  await button(page,'Hearts · Major').click();
  await button(page,'10 tricks').press('Enter');
  assert.deepEqual(await totals(),['+170','−170','+420','−420']);
  await button(page,'Clubs · Minor').click();
  await button(page,'11 tricks').press('Enter');
  assert.deepEqual(await totals(),['+150','−150','+400','−400']);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await button(page,'Continue to the checks').click();
  await passShortChecks(page,[0,1]);
  await button(page,'Compare two contracts').waitFor();
  // A previous release could already have awarded this lesson.
  await page.evaluate(()=>{
    const k='table-study.bridge-course.v1.game';
    const record=JSON.parse(localStorage.getItem(k));
    delete record.practice;delete record.practiceDone;
    localStorage.setItem(k,JSON.stringify(record));
  });
  await page.reload();
  await button(page,'Compare two contracts').click();
  await button(page,'120 points').click();
  await button(page,'Finish practice').click();
  await page.getByText('Lesson complete',{exact:true}).waitFor();
  const saved=await page.evaluate(()=>BridgeCourse.load(BridgeCourse.byId.get('game')));
  assert.equal(saved.practice,undefined);
  assert.deepEqual(saved.marks[2].picks,[0]);
});

test('South can change the final strain, resume after a raise and pass out the next deal',async t=>{
  const {page}=await open(t,'./#bridge/auction');
  page.setDefaultTimeout(12000);
  await page.setViewportSize({width:360,height:780});
  await passShortChecks(page,[1,2]);
  await button(page,'1♥').press('Enter');
  await page.getByText(/North already bid/).waitFor();
  assert.equal(await page.locator('.to-call').textContent(),'To call');
  await button(page,'1♠').press('Enter');
  await button(page,'Show West’s call').click();
  await button(page,'Show North’s call').click();
  await button(page,'Show East’s call').waitFor();
  await page.reload();
  await page.getByText(/Last bid · 2♠ by North/).waitFor();
  await button(page,'Show East’s call').click();
  await button(page,'Pass').click();
  await button(page,'Show West’s call').click();
  await button(page,'2♠').waitFor();
  assert.doesNotMatch(await page.locator('.felt').innerText(),/Last bid ·|Declarer ·|Contract ·/);
  for(const answer of ['2♠','South','North','West','8']){
    await button(page,answer).click();
    await page.locator('[data-work="next"]').waitFor();
    assert.match(await page.locator('.feedback').innerText(),/Correct/);
    await page.locator('[data-work="next"]').click();
  }
  await page.getByText(/No bid yet · 3 consecutive passes/).waitFor();
  await button(page,'Pass').click();
  await button(page,'Deal passed out · 0 points').click();
  await button(page,'Continue to the checks').waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await button(page,'Continue to the checks').click();
  await passShortChecks(page,[0,1]);
  await page.getByText('Review your practice',{exact:true}).click();
  assert.equal(await page.locator('details[open] .auction-grid').count(),2);
  await page.getByRole('link',{name:/Continue · Describe your opening hand/}).click();
  await page.getByRole('heading',{name:'Describe your opening hand'}).waitFor();
});

test('An interrupted high-card count keeps selected cards, keyboard focus and the original attempt',async t=>{
  const {page,context}=await open(t,'./#bridge/open');
  page.setDefaultTimeout(12000);
  await page.setViewportSize({width:360,height:780});
  await passShortChecks(page,[1,2]);
  const old=await context.newPage();
  await old.goto('./#bridge/open');
  await button(old,'Check my count').waitFor();
  await button(page,'king of spades').press('Enter');
  await page.locator('[data-mark="K♠"][aria-pressed=true]').waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.mark),'K♠');
  await button(old,'ace of diamonds').click();
  await old.locator('[data-mark="K♠"][aria-pressed=true]').waitFor();
  assert.equal(await old.locator('[data-mark][aria-pressed=true]').count(),1);
  await button(page,'ace of diamonds').press('Enter');
  await page.getByText(/Selected · 2 cards · 7 points/).waitFor();
  await page.reload();
  await button(page,'Hint').click();
  await page.getByText(/Hint · Look for aces/).waitFor();
  assert.equal(await page.locator('[data-mark][aria-pressed=true]').count(),2);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const c of ['K♣','Q♣','J♣','8♣']){
    await page.locator('[data-mark="'+c+'"]').click();
    await page.locator('[data-mark="'+c+'"][aria-pressed=true]').waitFor();
  }
  await button(page,'Check my count').click();
  await page.getByText(/Worth zero/).waitFor();
  await button(page,'Continue').click();
  await button(page,'1♣').click();
  await button(page,'Continue').click();
  await button(page,'At least three clubs').click();
  await button(page,'Next hand').click();
  await button(page,'5–3–3–2').click();
  await button(page,'Continue').click();
  await button(page,'1NT').click();
  await button(page,'Next hand').click();
  await button(page,'Pass').click();
  await button(page,'Continue to the checks').click();
  await passShortChecks(page,[0,1,2,1]);
  await button(page,'Count a hand and open').waitFor();
  const key='table-study.bridge-course.v1.open';
  const original=await page.evaluate(k=>localStorage.getItem(k),key);
  assert.deepEqual(JSON.parse(original).practice.slice(0,3),['hint','mark:K♠ A♦ K♣ Q♣ J♣ 8♣','count']);
  await button(page,'Count a hand and open').click();
  await button(page,'Check my count').click();
  await button(page,'Return to lesson review').click();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),original);
});

test('No-trump ranges stay hidden until commitment and invitations stop at the minimum',async t=>{
  const {page}=await open(t,'./#bridge/respond');
  page.setDefaultTimeout(12000);
  await passShortChecks(page,[0,2]);
  await button(page,'24–26').waitFor();
  assert.equal(await page.locator('.bid-range').count(),0);
  await button(page,'24–26').click();
  await page.getByText('Combined · 24–26 HCP',{exact:true}).waitFor();
  await button(page,'Continue').click();
  await button(page,'2NT').press('Enter');
  await page.getByText(/2NT by North · 8 tricks/).waitFor();
  await page.getByText('Compare North’s replies to 2NT',{exact:true}).click();
  await page.getByText('15 + 9 = 24',{exact:true}).waitFor();
  await page.getByText('17 + 9 = 26',{exact:true}).waitFor();
  await page.locator('.bid-compare').getByText(/3NT needs 9 tricks/).waitFor();
  await button(page,'Next hand').click();
  await button(page,'3NT').click();
  await page.getByText('Combined · 26–28 HCP',{exact:true}).waitFor();
  await button(page,'Next hand').click();
  await button(page,'Pass').click();
  await page.getByText(/2NT by South · 8 tricks/).waitFor();
  await button(page,'Next hand').click();
  await button(page,'3NT').waitFor();
  await page.reload();
  assert.equal(await page.locator('.bid-hand .note-card').count(),13);
  await button(page,'3NT').click();
  await page.getByText('Combined · 25–26 HCP',{exact:true}).waitFor();
  await page.getByText(/3NT by South · 9 tricks/).waitFor();
  await button(page,'Continue to the checks').click();
  await passShortChecks(page,[1,0]);
  await page.getByText('Review your partnership practice',{exact:true}).click();
  await page.getByText('See North’s actual hand',{exact:true}).first().click();
  await page.locator('details[open] details[open]').getByText(/15 HCP/).waitFor();
});

test('A simple raise describes support while the declarer depends on who named the suit',async t=>{
  const {page}=await open(t,'./#bridge/fit');
  page.setDefaultTimeout(12000);
  await passShortChecks(page,[1,2,0]);
  await button(page,'1♥').click();
  await button(page,'Continue').click();
  await button(page,'At least three hearts and 6–9 points').waitFor();
  await page.reload();
  await button(page,'At least three hearts and 6–9 points').click();
  await button(page,'Continue').click();
  await button(page,'Pass').click();
  await page.getByText('Combined · 19–22 HCP',{exact:true}).waitFor();
  await button(page,'Continue').click();
  await button(page,'South').click();
  await page.getByText(/2♥ by South/).waitFor();
  await button(page,'Next hand').click();
  await button(page,'1♥').click();
  await button(page,'Continue').click();
  await button(page,'4♥').click();
  await page.getByText('Combined · 25–28 HCP',{exact:true}).waitFor();
  await button(page,'Continue').click();
  await button(page,'South').click();
  await button(page,'Next hand').click();
  await button(page,'2♠').click();
  await button(page,'Continue').click();
  await button(page,'North').waitFor();
  assert.equal(await page.locator('.bid-hand .note-card').count(),13);
  assert.doesNotMatch(await page.locator('.felt').innerText(),/by North|is dummy/);
  await button(page,'North').click();
  await page.getByText(/2♠ by North/).waitFor();
});

test('The final pair keeps prior decisions and offers a resumable declarer board after a missed rebid',async t=>{
  const {page,context}=await open(t,'./#bridge');
  const key='table-study.bridge-course.v1.declare-board';
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  const first=await page.evaluate(()=>{
    // Restore real, completed deals with a missed game decision on each South auction.
    function completed(id,v){
      let s=BridgeBoard.resume(id,v);
      while(s.phase!=='done'){
        const p=BridgeBoard.panel(s);
        let a=p.answer || p.options[0];
        if(s.phase==='auction' && id==='declare-board')a=s.auction.length?'Pass':p.options[1];
        if(s.phase==='leader')a=s.turn;
        if(s.phase==='score')a=String(BridgeBoard.result(s).southScore);
        if(s.phase==='play')a=!s.trick.length && !s.tricks.length?s.b.lead:BridgeBoard.legal(s.hands[s.turn],s.trick)[0];
        s=BridgeBoard.resume(id,v,[...s.actions,a]);
      }
      return {actions:s.actions,result:BridgeBoard.result(s)};
    }
    const boards=[completed('declare-board',0),completed('declare-board',1)];
    for(const l of BridgeCourse.foundation){
      const deals=l.id==='declare-board'?boards:l.id==='defend-board'?[completed(l.id,0)]:[];
      // The map needs completed records for the earlier teaching boards.
      if(['full-nt','defend','draw-trumps'].includes(l.id)){
        for(let i=0;i<(l.id==='full-nt'?2:1);i++)deals.push({actions:[],result:{decisions:[],skills:{},southScore:0}});
      }
      localStorage.setItem('table-study.bridge-course.v1.'+l.id,JSON.stringify({at:l.steps.length,marks:{},boards:deals,pilotDone:true,labDone:true,version:1}));
    }
    return boards;
  });
  await page.reload();
  const primary=page.locator('.bridge-continue a.main');
  await primary.waitFor();
  assert.equal(await primary.textContent(),'Play a fresh declarer board');
  await primary.click();
  assert.equal(new URL(page.url()).hash,'#bridge/declare-board/3');
  await page.getByText(/Optional practice · Board 3/).waitFor();
  await page.setViewportSize({width:360,height:800});
  const old=await context.newPage();
  await old.goto(page.url());
  await button(old,'1♥').waitFor();
  await button(page,'1♥').press('Enter');
  await page.locator('.auction-grid').getByText('2♥',{exact:true}).waitFor();
  await button(old,'Pass').click();
  await old.locator('.auction-grid').getByText('2♥',{exact:true}).waitFor();
  await old.close();
  await button(page,'Pass').click();
  await page.getByRole('heading',{name:'Read the final contract'}).waitFor();
  assert.equal(await page.locator('.felt .note-card').count(),13);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto('./#bridge');
  await page.getByRole('link',{name:'Resume your declarer board'}).click();
  await button(page,'South declares · North dummy · 8 tricks').click();
  await button(page,'West').click();
  await page.getByText('North · Dummy',{exact:true}).waitFor();
  await page.reload();
  await button(page,'Draw opposing trumps').waitFor();
  await page.evaluate(async key=>{
    for(let n=0;n<70;n++){
      const actions=JSON.parse(localStorage.getItem(key)).extraDeclarerBoards[0].actions;
      const s=BridgeBoard.resume('declare-board',2,actions);
      if(s.phase==='done')return;
      const p=BridgeBoard.panel(s);
      const a=s.phase==='score'?String(BridgeBoard.result(s).southScore):p.answer || p.options[0];
      const selector=s.phase==='play'?'[data-board-card="'+BridgeBoard.legal(s.hands[s.turn],s.trick)[0]+'"]':'[data-board-choice="'+p.options.indexOf(a)+'"]';
      document.querySelector(selector).click();
      await navigator.locks.request(key,()=>{});
    }
    throw Error('Third board did not end');
  },key);
  await page.getByText('What if you chose the other level?',{exact:true}).click();
  await page.locator('details[open] .score-pair span').filter({hasText:/^4♥/}).waitFor();
  await button(page,'Finish board').click();
  await page.getByRole('heading',{name:'Latest full board'}).waitFor();
  const record=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.deepEqual(record.boards,first);
  assert.equal(record.extraDeclarerBoards[0].result.skills.bid,true);
  await page.getByRole('link',{name:'See course results'}).click();
  await primary.waitFor();
  assert.equal(await primary.textContent(),'Enter Intermediate Bridge');
  assert.deepEqual(errors,[]);
});

test('A local opponent plays the hand, reviews the river bet and changes only between matches',async t=>{
  const {page}=await open(t,'about:blank');
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  // Seed only the source of randomness. Keep the actual deck, engine and policy.
  await page.addInitScript(()=>{
    let seed=1;
    Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  });
  await page.goto('./#table');
  const panel=page.getByRole('region',{name:'Decision controls'});
  const profile=panel.getByRole('combobox',{name:'Opponent'});
  assert.equal(await profile.inputValue(),'mira');
  const pocket=page.locator('.table-player').last().locator('.pocket');
  const original=await pocket.innerText();
  await profile.selectOption('sol');
  assert.equal(await pocket.innerText(),original);
  assert.match(await panel.innerText(),/Calls with weaker hands/);
  await panel.locator('input[name=amount]').fill('6');
  await button(panel,'Raise').click();
  assert.equal(await profile.count(),0);
  await button(panel,'Check').waitFor();
  assert.equal(await panel.locator('input[name=amount]').inputValue(),'2');
  for(const street of ['Flop','Turn','River']){
    await button(panel,'Check').waitFor();
    assert.match(await page.locator('.live-felt .over').textContent(),new RegExp(street));
    assert.equal(await page.locator('.fold-review').count(),0);
    if(street!=='River')await button(panel,'Check').click();
  }
  await panel.locator('input[name=amount]').fill('6');
  await button(panel,'Bet').click();
  await button(panel,'Review your river bet and fold estimate').click();
  const review=page.getByRole('region',{name:'River fold estimate'});
  assert.match(await review.innerText(),/How often would Sol fold/);
  assert.match(await review.locator('.board-read').innerText(),/two pair with a 2–8 kicker/);
  assert.equal(await review.locator('.board-read .note-card').count(),1);
  assert.match(await review.innerText(),/6 ÷ \(12 \+ 6\) ≈ 33.3%/);
  assert.equal(await page.getByRole('img',{name:'Two face-down cards'}).count(),1);
  const saved=await review.innerText();
  await page.reload();
  assert.equal(await review.innerText(),saved);
  await review.getByText('Compare bet sizes').click();
  assert.equal(await review.getByRole('table',{name:/Same simulated hands/}).locator('tbody tr').count(),3);
  await review.getByText('Compare opponents').click();
  assert.equal(await review.getByRole('table',{name:/after similar actions/}).locator('tbody tr').count(),4);
  await review.getByText('Where does the estimate come from?').click();
  await review.getByText(/approximate 95% interval/).waitFor();
  for(const width of [1024,781,360,320]){
    await page.setViewportSize({width,height:800});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
  }
  await button(panel,'Back to result').click();
  await panel.getByText('Change opponent').click();
  await panel.getByRole('button',{name:/Nia · Aggressive/}).click();
  assert.equal(await profile.inputValue(),'nia');
  assert.match(await page.locator('.live-felt').innerText(),/Nia/);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('table-study.completed-table.v1')),null);
  assert.deepEqual(errors,[]);
});

test('Playing styles keeps first choices, handles stale tabs and carries the learner to practice',async t=>{
  const {page,context}=await open(t,'./#intermediate');
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.getByRole('link',{name:'Study playing styles'}).click();
  const other=await context.newPage();
  await other.goto(page.url());
  const panel=page.locator('.style-study .decision-panel');
  const feedback=panel.locator('.feedback');
  await button(panel,'Check').press('Enter');
  await feedback.waitFor();
  await button(other,'Bet 6').click();
  await other.locator('.feedback').waitFor();
  assert.equal(await other.locator('.feedback').innerText(),await feedback.innerText());
  await other.close();
  await page.reload();
  assert.match(await feedback.innerText(),/You chose Check/);
  await button(panel,'Next hand').click();
  const actions=['check','bet','check','fold','call','you','tie','check','fold','bet'];
  for(const [index,action] of actions.entries()){
    const width=[320,360,781,1120][index%4];
    await page.setViewportSize({width,height:820});
    await panel.locator('[data-choice="'+action+'"]').waitFor();
    assert.equal(await feedback.count(),0);
    assert.equal(await panel.locator('.calc').count(),0);
    await panel.locator('[data-choice="'+action+'"]').press('Enter');
    await feedback.waitFor();
    assert.match(await feedback.innerText(),/Correct/);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
    if(index===1){
      await page.goto('./#intermediate');
      await page.getByRole('link',{name:'Resume playing styles'}).click();
      assert.match(await panel.innerText(),/\+2.40 chips/);
    }
    await panel.locator('button[data-at="'+(index+2)+'"]').click();
  }
  await page.getByRole('heading',{name:'Your first decisions'}).waitFor();
  assert.match(await page.locator('.style-results').innerText(),/7 of 8 guided and 3 of 3 independent/);
  await button(page,'Review first miss').click();
  assert.match(await feedback.innerText(),/You chose Check/);
  await button(page,'See results').click();
  await page.getByRole('link',{name:'Play at the Practice Table'}).click();
  await page.getByRole('region',{name:'Decision controls'}).waitFor();
  await page.getByRole('link',{name:'Playing styles',exact:true}).click();
  await page.getByRole('heading',{name:'Your first decisions'}).waitFor();
  await page.getByRole('link',{name:'Adaptive practice',exact:true}).click();
  await page.getByText('You missed this skill in Playing styles.').waitFor();
  await button(page,'Bet 4').click();
  await page.locator('.feedback').waitFor();
  await page.reload();
  await page.getByText('You missed this skill in Playing styles.').waitFor();
  assert.match(await page.locator('.feedback').innerText(),/Correct on your own/);
  assert.deepEqual(errors,[]);
});

test('Adaptive practice preserves a miss, retests it before a hint and carries the latest result forward',async t=>{
  const {page,context}=await open(t,'./#intermediate');
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.getByRole('link',{name:'Start adaptive practice'}).click();
  const second=await context.newPage();
  await second.goto(page.url());
  const panel=page.locator('.decision-panel');
  const play=async pick=>{
    await panel.locator('[data-pick="'+pick+'"]').press('Enter');
    await panel.locator('.feedback').waitFor();
  };
  const next=()=>button(panel,'Next hand').click();
  await play('check');
  await button(second,'Bet 4').click();
  await second.locator('.feedback').waitFor();
  assert.equal(await second.locator('.feedback').innerText(),await panel.locator('.feedback').innerText());
  await second.close();
  await next();
  await button(panel,'Show a hint').click();
  await panel.locator('.session-hint').waitFor();
  await page.reload();
  await panel.locator('.session-hint').waitFor();
  await play('bet');
  assert.match(await panel.innerText(),/Correct with a hint/);
  await next();
  await panel.locator('[data-pick=fold]').waitFor();
  await page.goto('./#intermediate');
  await page.getByRole('link',{name:'Resume adaptive practice'}).click();
  await play('fold');await next();
  await play('you');await next();
  await page.setViewportSize({width:320,height:820});
  await panel.getByText(/Hand 1 was a miss/).waitFor();
  assert.equal(await panel.locator('.feedback').count(),0);
  await play('check');
  const comparison=panel.getByRole('table',{name:'Compare the two hands'});
  assert.match(await comparison.innerText(),/38.5%/);
  assert.match(await comparison.innerText(),/13.2%/);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await next();
  await panel.getByText(/Hand 2 used a hint/).waitFor();
  await play('bet');
  await button(panel,'See session results').click();
  const report=page.locator('.session-report');
  await report.getByText('Up next · Value betting').waitFor();
  assert.equal(await report.locator('details').count(),6);
  for(const summary of await report.locator('summary').all())await summary.click();
  assert.equal(await report.getByRole('table',{name:'Compare the two hands'}).count(),2);
  assert.match(await report.innerText(),/missed hand 1 and solved hand 5 on your own/);
  assert.match(await report.locator('details').first().innerText(),/You chose Check/);
  for(const width of [320,390,781,1024]){
    await page.setViewportSize({width,height:820});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
  }
  await page.reload();
  await button(report,'Start next session').click();
  await panel.getByText('Check or bet for value?').waitFor();
  assert.match(await panel.innerText(),/last session ended with a miss/);
  assert.deepEqual(errors,[]);
});

test('Flop and turn practice keeps its own history, reveals exact runouts and reprices after commitment',async t=>{
  const {page,context}=await open(t,'./#table');
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.getByRole('link',{name:'Flop and turn practice',exact:true}).click();
  const panel=page.locator('.decision-panel');
  const play=async label=>{
    await button(panel,label).waitFor();
    assert.equal(await panel.locator('.runout,.calc:not(.session-hint),.session-compare').count(),0);
    await button(panel,label).press('Enter');
    await panel.locator('.feedback').waitFor();
  };
  const next=()=>button(panel,'Next hand').click();
  const narrow=async()=>{
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  const second=await context.newPage();
  await second.goto(page.url());
  await play('35.0%');
  await button(second,'19.1%').click();
  await second.locator('.feedback').waitFor();
  assert.match(await second.locator('.feedback').innerText(),/You chose 35.0%/);
  await second.close();
  assert.match(await panel.innerText(),/38 ÷ 47.*37 ÷ 46/);
  await next();
  await panel.locator('[data-pick]').first().waitFor();
  await page.getByRole('link',{name:'River practice',exact:true}).click();
  await button(panel,'Bet 4').click();
  await panel.locator('.feedback').waitFor();
  await page.goto('./#intermediate');
  await page.getByRole('link',{name:'Resume flop and turn practice'}).click();
  await button(panel,'Show a hint').click();
  await panel.locator('.session-hint').waitFor();
  await page.reload();
  await panel.locator('.session-hint').waitFor();
  await play('7 cards');
  await page.setViewportSize({width:320,height:800});
  await panel.getByText('Try a different river').click();
  const result=panel.locator('.draw-result');
  await result.getByText('Ivo wins').waitFor();
  assert.match(await result.innerText(),/full house/);
  const river=panel.getByLabel('River',{exact:true});
  assert.equal(await river.locator('option').count(),44);
  await river.selectOption('3♥');
  assert.match(await result.innerText(),/You win/);
  await narrow();
  await next();
  await play('Call 10');
  assert.match(await panel.innerText(),/454 ÷ 990.*45.9%/);
  await panel.getByText('Try a different turn and river').click();
  const turn=panel.getByLabel('Turn',{exact:true});
  await turn.selectOption('2♣');
  assert.equal(await turn.locator('option').count(),45);
  assert.equal(await river.locator('option[value="2♣"]').count(),0);
  assert.match(await panel.locator('.draw-odds').innerText(),/40 win.*90.9%.*45.9%/);
  await river.selectOption('K♦');
  assert.match(await result.innerText(),/Sol wins/);
  await turn.selectOption('K♦');
  assert.notEqual(await river.inputValue(),'K♦');
  await narrow();
  await next();
  await play('Fold');
  await panel.getByText('Try another call price').click();
  const slider=panel.getByRole('slider');
  await slider.press('Home');
  await panel.getByText(/Calling earns \+1.86/).waitFor();
  assert.match(await panel.locator('[data-price]').innerText(),/Call · Calling/);
  await slider.press('End');
  assert.match(await panel.locator('[data-price]').innerText(),/Fold · Calling/);
  await narrow();
  await next();
  await play('35.0%');
  assert.match(await panel.locator('.session-compare').innerText(),/19.1%[\s\S]*35.0%/);
  await next();
  await play('7 cards');
  await button(panel,'See session results').click();
  const report=page.locator('.session-report');
  await report.getByText('Up next · Winning rivers').waitFor();
  for(const item of await report.locator(':scope > details > summary').all())await item.click();
  await report.locator('.runout summary').first().click();
  await report.locator('.draw-result').first().waitFor();
  for(const width of [320,390,781,1060]){
    await page.setViewportSize({width,height:820});
    await narrow();
  }
  await page.reload();
  await button(report,'Start next session').click();
  await panel.getByText(/last session ended with a miss/).waitFor();
  await button(panel,'8 cards').waitFor();
  await page.getByRole('link',{name:'River practice',exact:true}).click();
  await panel.locator('.feedback').waitFor();
  assert.match(await panel.innerText(),/You chose Bet 4/);
  assert.deepEqual(errors,[]);
});

test('Multi-street hands preserve the plan, separate replays from live choices and review all three deals',async t=>{
  const {page,context}=await open(t,'./#intermediate');
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.getByRole('link',{name:'Play three hands',exact:true}).click();
  const panel=page.locator('.decision-panel');
  const board=page.locator('.line-felt .cards').first().locator('.card');
  const commit=async name=>{
    await button(page,name).press('Enter');
    await panel.locator('.feedback').waitFor();
  };
  const pick=async(k,v)=>panel.locator('input[name='+k+'][value="'+v+'"]').check();
  const next=()=>page.locator('[data-next]').click();
  const width=async w=>{
    await page.setViewportSize({width:w,height:800});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+w);
  };
  const older=await context.newPage();
  await older.goto(page.url());
  for(let i=0;i<3;i++){
    await panel.locator('[data-flop=call]').waitFor();
    assert.equal(await board.count(),3);
    await commit(['Call 4','Call 4','Fold'][i]);
    if(!i){
      await button(older,'Fold').click();
      await older.locator('.feedback').waitFor();
      assert.match(await older.locator('.feedback').innerText(),/You chose Call 4/);
      await older.close();
    }
    await next();
    await panel.getByText('Set your call price').waitFor();
    if(i===2)assert.match(await panel.innerText(),/Your fold stands/);
    await pick('price','final');
    await pick('play',i===2?'fold':'call');
    await commit('Commit my plan');
    await width([320,390,781][i]);
    assert.equal(await board.count(),3);
    if(!i){
      await page.reload();
      await button(page,'Reveal the turn').waitFor();
      assert.match(await panel.innerText(),/25.0% and Call 12/);
      assert.doesNotMatch(await page.locator('main').innerText(),/2♣/);
      await page.goto('./#intermediate');
      await page.getByRole('link',{name:'Resume three hands',exact:true}).click();
    }
    await button(page,'Reveal the turn').click();
    await panel.getByText('Update your read').waitFor();
    assert.equal(await board.count(),4);
    assert.equal(await page.locator('.line-explore').count(),0);
    assert.doesNotMatch(await page.locator('.line-felt').innerText(),/Blocked|wins/);
    await pick('read',['equal','0','1'][i]);
    await commit('Commit my read');
    if(!i){
      await page.reload();
      await panel.getByText('Does the plan still fit?').waitFor();
      assert.match(await panel.innerText(),/Equally likely/);
      assert.equal(await panel.locator('input[name=read]').count(),0);
    }
    if(i===1)assert.match(await page.locator('.line-felt').innerText(),/Blocked/);
    await pick('play',i?'call':'fold');
    await commit('Commit my decision');
    await panel.getByText('Review the turn').waitFor();
    assert.match(await panel.innerText(),[/21.4%/,/77.3%/,/26.7%/][i]);
    assert.equal(await board.count(),4);
    await next();
    const review=page.locator('.line-review');
    await review.waitFor();
    assert.equal(await board.count(),5);
    assert.match(await review.innerText(),i?/5 of 5 matched/:/4 of 5 matched/);
    if(!i)assert.match(await page.locator('.line-felt').innerText(),/You would have won/);
    if(i===1)assert.match(await page.locator('.line-felt').innerText(),/Ivo wins/);
    await page.getByText('Compare other turns').click();
    const before=await review.innerText();
    const selector=page.locator('.line-explore select');
    assert.equal(await selector.locator('option').count(),47);
    if(!i){
      await selector.selectOption('A♠');
      assert.match(await page.locator('[data-math]').innerText(),/impossible/);
      await selector.selectOption('K♥');
      await page.getByText('Inspect the river counts').click();
      assert.match(await page.locator('[data-math]').innerText(),/6 splits/);
    }
    for(const w of [320,390,781,1080])await width(w);
    assert.equal(await review.innerText(),before);
    await next();
  }
  await page.getByText('Revisit range update in hand 1').waitFor();
  await page.reload();
  await button(page,'Hand 1 · Mira').click();
  assert.match(await page.locator('.line-review').innerText(),/Equally likely/);
  await button(page,'Back to results').click();
  await page.getByText('Revisit range update in hand 1').waitFor();
  assert.deepEqual(errors,[]);
});

test('Multi-street play stays usable when the browser cannot save',async t=>{
  const {page}=await open(t,'about:blank');
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('denied');}}));
  await page.goto('./#intermediate/multi-street');
  await button(page,'Fold').click();
  await button(page,'Study the call').click();
  await page.getByText(/Your fold stands/).waitFor();
  await page.getByText('Progress lasts in this tab until you reload.').waitFor();
});

test('Spaced review imports a miss once, protects it across tabs, then spaces independent answers by local day',async t=>{
  const {page,context}=await open(t,'about:blank');
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  const date=day=>page.clock.setFixedTime(new Date(2026,11,day,12));
  await date(13);
  await page.goto('./#intermediate/draws');
  await button(page,'35.0%').click();
  await page.locator('.feedback').waitFor();
  const source=()=>page.evaluate(()=>localStorage.getItem('table-study.adaptive-draws.v1'));
  const saved=await source();
  await page.goto('./#intermediate');
  await page.getByText('1 skill due').waitFor();
  await page.getByRole('link',{name:'Your review',exact:true}).click();
  await button(page,'Review 1 decision').click();
  const other=await context.newPage();
  await other.clock.setFixedTime(new Date(2026,11,13,12));
  await other.goto(page.url());
  const pick=page.locator('[data-pick=two]');
  await pick.click();
  await page.locator('.feedback').waitFor();
  assert.match(await page.locator('.feedback').innerText(),/Correct on your own/);
  await other.locator('[data-pick=one]').click();
  await other.locator('.feedback').waitFor();
  assert.equal(await page.locator('.feedback').innerText(),await other.locator('.feedback').innerText());
  await other.close();
  await page.reload();
  await button(page,'See review results').click();
  const history=page.locator('.review-skills');
  await page.getByText('All caught up').waitFor();
  assert.match(await history.innerText(),/1 of 2 correct on your own/);
  assert.match(await history.innerText(),/Tomorrow/);
  await date(14);
  await page.reload();
  await button(page,'Review 1 decision').click();
  await page.locator('[data-pick=one]').click();
  await button(page,'See review results').click();
  await page.getByText('All caught up').waitFor();
  assert.match(await history.innerText(),/2 of 3 correct on your own/);
  assert.match(await history.innerText(),/17 Dec/);
  await date(17);
  await page.reload();
  await button(page,'Review 1 decision').click();
  await button(page,'Show a hint').press('Enter');
  await page.locator('.session-hint').waitFor();
  await page.goto('./#intermediate');
  await page.getByRole('link',{name:'Resume review',exact:true}).click();
  await page.locator('.session-hint').waitFor();
  await page.locator('[data-pick=two]').click();
  await button(page,'See review results').click();
  await page.getByText('All caught up').waitFor();
  assert.match(await history.innerText(),/2 of 4 correct on your own/);
  assert.match(await history.innerText(),/Tomorrow/);
  assert.equal(await source(),saved);
  assert.deepEqual(errors,[]);
});

test('A first review works offline in memory and retains interactive hand explanations',async t=>{
  const {page}=await open(t,'about:blank');
  page.setDefaultTimeout(6500);
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('denied');}}));
  await page.goto('./#table');
  await page.getByRole('link',{name:'Your review',exact:true}).click();
  await button(page,'Try three decisions').click();
  await page.setViewportSize({width:320,height:850});
  for(const [i,p] of ['one','12','tie'].entries()){
    await page.locator('[data-pick="'+p+'"]').press('Enter');
    await button(page,i===2?'See review results':'Next decision').click();
  }
  await page.getByText('Storage unavailable. This history lasts until you reload.').waitFor();
  await page.locator('.session-report > details > summary').nth(1).click();
  await page.getByText('Try a different river').click();
  await page.locator('.draw-result').waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto('./#intermediate');
  await page.getByRole('link',{name:'Your review',exact:true}).click();
  await page.locator('.review-home').getByText('All caught up').waitFor();
  assert.equal(await page.locator('.review-skills li').count(),3);
});

test('Hand check restores the decision, preserves first answers and opens a fresh targeted review',async t=>{
  const {page}=await open(t,'about:blank');
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    let seed=1;
    Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  });
  await page.goto('./#table');
  const book=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('table-study.skill-review.v1')));
  await page.locator('[data-profile]').selectOption('sol');
  await page.locator('[name=amount]').fill('6');
  await button(page,'Raise').click();
  for(let i=0;i<2;i++)await button(page,'Check').click();
  await page.locator('[name=amount]').fill('6');
  await button(page,'Bet').click();
  await button(page,'Check this hand').waitFor();
  assert.equal(Object.keys((await book())?.stats??{}).length,0);
  await button(page,'Review your river bet and fold estimate').click();
  await button(page,'Back to result').click();
  await button(page,'Check this hand').click();
  const panel=page.locator('.decision-panel');
  const board=page.locator('.board-cards .card');
  assert.equal(await board.count(),0);
  assert.equal(await page.locator('.covered-pair').count(),1);
  assert.doesNotMatch(await panel.innerText(),/Sol showed|wins ÷|÷ 4 ≈/);
  await button(page,'33.3%').press('Enter');
  await page.getByText(/You divided by the pot before/).waitFor();
  assert.deepEqual((await book()).stats.price.recent,['miss']);
  await page.reload();
  await button(page,'Next question').click();
  assert.equal(await board.count(),4);
  assert.equal(await page.locator('.covered-pair').count(),1);
  await button(page,'Show a hint').click();
  await page.reload();
  await page.locator('.session-hint').waitFor();
  await page.getByRole('button',{name:'king of hearts'}).click();
  await page.getByText('See all winning rivers').click();
  await page.setViewportSize({width:320,height:880});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await button(page,'Next question').click();
  assert.match(await panel.innerText(),/correct answer counts as guided/);
  await button(page,'33.3%').click();
  await button(page,'See hand check results').click();
  const saved=await book();
  assert.deepEqual(saved.stats.price.recent,['miss']);
  assert.deepEqual(saved.stats.outs.recent,['hint']);
  assert.deepEqual(saved.stats.bluff.recent,['guided']);
  assert.doesNotMatch(JSON.stringify(saved),/deckSeed|coachSeed|moves|sol|[♥♦♠♣]/);
  await page.reload();
  await button(page,'Practise call price').click();
  await page.locator('[data-review-action=answer]').first().waitFor();
  assert.deepEqual((await book()).run.items.map(i=>i.kind),['price','outs']);
  await page.getByRole('link',{name:'Back to Practice Table'}).click();
  await panel.getByRole('link',{name:'Resume review'}).waitFor();
  await button(page,'Back to result').click();
  await button(page,'Deal next hand').click();
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('table-study.completed-table.v1')),null);
  assert.deepEqual((await book()).stats,saved.stats);
  assert.deepEqual(errors,[]);
});

test('A duplicated hand records one attempt, retains the original answer and distinguishes live math from independent play',async t=>{
  const {page,context}=await open(t,'./#table');
  context.setDefaultTimeout(6000);
  await button(page,'Get a hint').click();
  await button(page,'Show the math').click();
  await button(page,'Fold').click();
  await button(page,'Check this hand').click();
  const other=await context.newPage();
  const record=await page.evaluate(()=>sessionStorage.getItem('table-study.completed-table.v1'));
  await other.addInitScript(value=>sessionStorage.setItem('table-study.completed-table.v1',value),record);
  await other.goto('./#table');
  await button(other,'20.0%').waitFor();
  await button(page,'25.0%').click();
  await page.getByText(/Correct after seeing the calculation/).waitFor();
  await button(other,'20.0%').click();
  await other.getByText(/You chose 25.0%/).waitFor();
  const stat=await page.evaluate(()=>JSON.parse(localStorage.getItem('table-study.skill-review.v1')).stats.price);
  assert.deepEqual(stat.recent,['guided']);
  assert.equal(stat.count,1);
  await button(page,'See hand check results').click();
  await page.getByRole('link',{name:'See review schedule'}).click();
  assert.match(await page.locator('.review-skills').innerText(),/1 from the Practice Table/);
});

test('Two missed table prices lead to a guided training plan, a protected retry and a saved replay',async t=>{
  const {page,context}=await open(t,'./#table');
  context.setDefaultTimeout(7000);
  const book=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('table-study.skill-review.v1')));
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  for(let hand=0;hand<2;hand++){
    if(hand){
      // A fresh match resets the stacks and the learner posts the small blind.
      await button(page,'Back to result').click();
      await page.getByText('Change opponent',{exact:true}).click();
      await page.locator('[data-match=sol]').click();
    }
    await button(page,'Fold').click();
    await button(page,'Check this hand').click();
    await button(page,'33.3%').click();
    await button(page,'See hand check results').click();
  }
  await page.getByRole('link',{name:'See training plan'}).click();
  await page.getByText(/2 of the last 2 Practice Table/).waitFor();
  await button(page,'Start training').press('Enter');
  const other=await context.newPage();
  await other.goto('./#intermediate/training');
  await other.locator('[data-pick=final]').waitFor();
  await page.locator('[data-pick=faced]').click();
  await page.locator('.feedback').waitFor();
  await other.locator('[data-pick=final]').click();
  assert.match(await other.locator('.feedback').innerText(),/The answer is/);
  assert.equal((await book()).stats.price.count,3);
  await button(page,'Next decision').click();
  await page.getByText('Work it through').waitFor();
  await page.reload();
  await page.getByText('Work it through').waitFor();
  assert.equal(await button(page,'Show a hint').count(),0);
  await page.locator('[data-pick=final]').click();
  await page.getByText(/Correct with guidance/).waitFor();
  await page.goto('./#intermediate');
  await page.getByRole('link',{name:'Resume training'}).click();
  await button(page,'Next decision').click();
  await page.locator('[data-pick=final]').click();
  await button(page,'See training results').click();
  const report=page.locator('.session-report');
  await report.waitFor();
  const completed=await book();
  assert.deepEqual(completed.stats.price.recent,['miss','miss','miss','guided','clear']);
  assert.equal(completed.stats.price.level,1);
  assert.equal(completed.stats.price.tableCount,2);
  await page.reload();
  await report.waitFor();
  assert.equal(await report.locator('details').count(),3);
  await report.locator('summary').last().click();
  await report.getByText(/Correct on your own/).waitFor();
  await page.setViewportSize({width:320,height:820});
  await page.locator('.plan-next summary').click();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await button(page,'Start training').click();
  await page.locator('.decision-panel').waitFor();
  assert.equal((await book()).plan.focus.kind,'horizon');
  assert.deepEqual((await book()).stats,completed.stats);
  assert.deepEqual(errors,[]);
});

test('Training works in memory, adapts after an independent answer and preserves a separate review',async t=>{
  const {page}=await open(t,'about:blank');
  page.setDefaultTimeout(6000);
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('denied');}}));
  await page.goto('./#intermediate/review');
  await button(page,'Try three decisions').click();
  await button(page,'Show a hint').click();
  await page.locator('.session-hint').waitFor();
  await page.goto('./#table');
  await page.getByRole('link',{name:'Training plan',exact:true}).click();
  await page.setViewportSize({width:320,height:850});
  await button(page,'Start training').click();
  await page.locator('[data-pick=final]').click();
  await button(page,'Next decision').click();
  await page.getByText(/Related skill/).waitFor();
  assert.match(await page.locator('.felt .over').innerText(),/turn call/i);
  await button(page,'Show a hint').press('Enter');
  await page.locator('.session-hint').waitFor();
  await page.getByRole('link',{name:'Your review',exact:true}).click();
  await page.locator('.session-hint').waitFor();
  await page.goto('./#intermediate/training');
  await page.locator('.session-hint').waitFor();
  await page.locator('[data-pick=call]').click();
  await button(page,'Next decision').click();
  await page.locator('[data-pick=final]').click();
  await button(page,'See training results').click();
  await page.locator('.session-report > details > summary').nth(1).click();
  await page.getByText('Try a different river').click();
  await page.locator('.draw-result').waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('link',{name:'Resume review'}).click();
  await page.locator('.session-hint').waitFor();
  assert.match(await page.locator('.decision-panel .over').innerText(),/1 of 3/i);
});

test('Dashboard starts a first lesson, resumes its actual step and counts Foundations separately',async t=>{
  const {page}=await open(t,'./#library');
  page.setDefaultTimeout(6500);
  const progress=page.getByRole('link',{name:'Your progress',exact:true});
  await progress.click();
  const next=page.locator('.dash-focus a');
  assert.equal(await next.getAttribute('href'),'#seats');
  assert.equal(await page.locator('.dash .btn.main').count(),1);
  assert.equal(await page.locator('.dash-bars').count(),0);
  assert.match(await page.locator('.dash-course').innerText(),/0 \/ 7/);
  await next.click();
  await button(page,'Follow the opening round').click();
  await page.locator('#section-nav').click();
  await progress.click();
  await page.reload();
  assert.equal(await next.innerText(),'Continue');
  await next.click();
  await page.getByText('Who opens the betting?').waitFor();
  await page.goto('./#dashboard');
  await page.locator('.dash-focus a').waitFor();
  assert.equal(await page.locator('.dash-patterns').count(),0);
  assert.equal(await page.locator('.dash .btn.main').count(),1);
});

test('Dashboard follows real table answers across tabs and keeps its chart filter during a review',async t=>{
  const {page,context}=await open(t,'./#dashboard');
  context.setDefaultTimeout(7000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const table=await context.newPage();
  table.on('pageerror',e=>errors.push(e.message));
  await table.goto('./#table');
  const history=()=>page.evaluate(()=>localStorage.getItem('table-study.skill-review.v1'));
  const next=page.locator('.dash-focus a');
  for(let h=0;h<2;h++){
    if(h===1){
      await table.getByText('Change opponent',{exact:true}).click();
      await table.locator('[data-match=sol]').click();
    }
    await button(table,'Fold').click();
    await button(table,'Check this hand').click();
    await button(table,'33.3%').click();
    await button(table,'Back to result').click();
    await page.locator('.dash-total').getByText('0 of '+(h+1)).waitFor();
    if(h===0){
      assert.equal(await next.getAttribute('href'),'#intermediate/review');
      await button(page,'28 days').press('Enter');
      await button(page,'Chart Call price').press('Enter');
    }
  }
  assert.equal(await next.getAttribute('href'),'#intermediate/training');
  assert.match(await page.locator('.dash-focus').innerText(),/2 of the last 2 Practice Table/);
  assert.equal(await page.locator('[data-dash-kind]').inputValue(),'price');
  assert.equal(await page.locator('.dash-bars li').count(),4);
  const before=await history();
  await page.getByText('Counts by week').click();
  assert.match(await page.locator('.dash-counts li').last().innerText(),/Missed 2/);
  await button(page,'7 days').click();
  assert.equal(await page.locator('.dash-bars li').count(),7);
  assert.equal(await history(),before);
  await next.click();
  await button(page,'Start training').click();
  await page.locator('[data-pick=final]').click();
  await page.locator('.feedback').waitFor();
  await page.getByRole('link',{name:'Your progress'}).click();
  await page.locator('.dash-focus').getByText('Resume training').waitFor();
  assert.match(await page.locator('.dash-total').innerText(),/1 of 3/);
  for(const width of [320,390,801,1100]){
    await page.setViewportSize({width,height:800});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'width '+width);
  }
  await next.click();
  await page.locator('.feedback').waitFor();
  assert.deepEqual(errors,[]);
});

test('Dashboard tracks practice across weeks in memory and separates skill histories',async t=>{
  const {page}=await open(t,'about:blank');
  page.setDefaultTimeout(7000);
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('denied');}}));
  await page.clock.setFixedTime(new Date(2026,11,13,12));
  await page.goto('./#intermediate/draws');
  await button(page,'35.0%').click();
  await page.locator('.feedback').waitFor();
  await page.goto('./#dashboard');
  await page.getByText('Storage unavailable. This history lasts until you reload.').waitFor();
  assert.match(await page.locator('.dash-total').innerText(),/0 of 1/);
  await page.clock.setFixedTime(new Date(2026,11,20,12));
  await page.goto('./#intermediate/training');
  await button(page,'Start training').click();
  await page.locator('[data-pick=two]').click();
  await page.getByText(/Correct on your own/).waitFor();
  await button(page,'Next decision').click();
  await page.locator('[data-pick]').first().click();
  await page.locator('.feedback').waitFor();
  await page.getByRole('link',{name:'Your progress'}).click();
  await page.locator('.dash-total').getByText('Previous 7 days · 0 of 1 on your own').waitFor();
  assert.equal(await page.locator('[data-dash-kind] option').count(),3);
  await page.locator('[data-dash-kind]').selectOption('horizon');
  assert.match(await page.locator('.dash-total').innerText(),/1 of 1/);
  await button(page,'28 days').click();
  assert.match(await page.locator('.dash-total').innerText(),/1 of 2/);
  await page.locator('[data-dash-kind]').selectOption('outs');
  assert.match(await page.locator('.dash-total').innerText(),/of 1/);
  await page.reload();
  await page.getByText('Start first lesson').waitFor();
});

test('Decision integrity · a draft survives coaching, validation and a dashboard visit until submitted',async t=>{
  const {page}=await open(t,'./#table');
  page.setDefaultTimeout(6000);
  const amount=page.locator('.wager input[name=amount]');
  await amount.fill('52');
  await button(page,'Get a hint').click();
  assert.equal(await amount.inputValue(),'52');
  await amount.fill('68');
  await button(page,'Show the math').click();
  assert.equal(await amount.inputValue(),'68');
  for(const invalid of ['101','','4.5']){
    await amount.fill(invalid);
    await button(page,'Hide hint').click();
    assert.equal(await amount.inputValue(),invalid);
    await button(page,'Raise').click();
    assert(await amount.evaluate(input=>!input.validity.valid));
    assert.doesNotMatch(await page.locator('.table-history').textContent(),/You raised/);
    await button(page,'Get a hint').click();
  }
  await amount.fill('68');
  await page.locator('[data-profile]').selectOption('sol');
  await page.getByRole('link',{name:'Your progress'}).click();
  await page.locator('.dash').waitFor();
  await page.goBack();
  assert.equal(await amount.inputValue(),'68');
  await button(page,'Raise').click();
  assert.match(await page.locator('.table-history').textContent(),/You raised to 68/);
});

test('Decision integrity · seeing the price before leaving the table still counts as guided after returning',async t=>{
  const {page}=await open(t,'./#table');
  page.setDefaultTimeout(6000);
  await button(page,'Get a hint').click();
  await button(page,'Show the math').click();
  assert.match(await page.locator('.decision-panel .calc').first().innerText(),/25.0%/);
  await button(page,'Hide hint').click();
  await page.getByRole('link',{name:'Your progress'}).click();
  await page.locator('.dash').waitFor();
  await page.goBack();
  await button(page,'Fold').click();
  await button(page,'Check this hand').click();
  await button(page,'25.0%').click();
  const feedback=page.locator('.feedback');
  assert.match(await feedback.innerText(),/Correct after seeing the calculation/);
  await page.reload();
  assert.match(await feedback.innerText(),/Correct after seeing the calculation/);
  const stat=await page.evaluate(()=>JSON.parse(localStorage.getItem('table-study.skill-review.v1')).stats.price);
  assert.deepEqual([stat.clear,stat.level,stat.recent],[0,0,['guided']]);
});

test('Decision integrity · a guided table attempt cannot strand a correct due review',async t=>{
  const {page,context}=await open(t,'about:blank');
  context.setDefaultTimeout(6500);
  const click=name=>button(page,name).click();
  const price=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('table-study.skill-review.v1')).stats.price);
  await page.clock.setFixedTime(new Date(2026,11,13,23,59));
  await page.goto('./#table');
  for(const guided of [false,true]){
    if(guided){
      await click('Back to result');
      await page.clock.setFixedTime(new Date(2026,11,14,0,1));
      await page.getByText('Change opponent',{exact:true}).click();
      await page.locator('[data-match=sol]').click();
      await click('Get a hint');
      await click('Show the math');
    }
    await click('Fold');
    await click('Check this hand');
    await click('25.0%');
    await page.locator('.feedback').waitFor();
  }
  const before=await price();
  assert.deepEqual(before.recent,['clear','guided']);
  assert.equal(before.due,before.last);
  await page.goto('./#intermediate/review');
  await click('Review 1 decision');
  const other=await context.newPage();
  await other.clock.setFixedTime(new Date(2026,11,14,0,1));
  await other.goto('./#intermediate/review');
  await Promise.all([page,other].map(p=>p.locator('[data-pick=final]').click()));
  await click('See review results');
  const heading=page.locator('.review-home .felt h2').first();
  assert.equal(await heading.innerText(),'All caught up');
  await page.reload();
  assert.equal(await heading.innerText(),'All caught up');
  const after=await price();
  assert.deepEqual([after.due,after.level,after.count],[before.last+3,2,3]);
});

test('Decision integrity · old completed hands keep their exact answers and grades through reloads',async t=>{
  const {page}=await open(t,'about:blank');
  page.setDefaultTimeout(5000);
  await page.addInitScript(()=>{Math.random=()=>1015568748/4294967296;});
  await page.goto('./#table');
  await button(page,'Fold').click();
  await button(page,'Check this hand').click();
  for(const [pick,mark,label] of [[2,'clear',/You chose 25.0%. Correct on your own/],[0,'miss',/You chose 33.3%. The answer is 25.0%/]]){
    await page.evaluate(({pick,mark})=>{
      const key='table-study.completed-table.v1',saved=JSON.parse(sessionStorage.getItem(key));
      delete saved.study.version;
      saved.study.answers=[{kind:'price',pick,mark}];
      sessionStorage.setItem(key,JSON.stringify(saved));
    },{pick,mark});
    for(let i=0;i<2;i++){
      await page.reload();
      assert.match(await page.locator('.feedback').innerText(),label);
    }
  }
});

test('Decision integrity · two checks of the same flop use separate, stable answer positions',async t=>{
  const {page}=await open(t,'about:blank');
  page.setDefaultTimeout(5000);
  // Replay a small blind call, a check, a two-chip flop bet and a fold.
  await page.addInitScript(()=>{
    const key='table-study.completed-table.v1';
    if(!sessionStorage.getItem(key))sessionStorage.setItem(key,JSON.stringify({
      replay:{number:1,button:0,stacks:[100,100],deckSeed:1015568748,coachSeed:1,
        moves:[{type:'call'},{type:'check'},{type:'raise',to:2},{type:'fold'}]},
      study:{id:'b',version:2,open:true}
    }));
  });
  await page.goto('./#table');
  const slots=[];
  for(const answer of ['25.0%','6.4%']){
    const options=page.locator('[data-check]');
    await button(page,answer).waitFor();
    const labels=await options.allTextContents();
    slots.push(labels.indexOf(answer));
    await page.reload();
    await button(page,answer).waitFor();
    assert.deepEqual(await options.allTextContents(),labels);
    await button(page,answer).click();
    assert.match(await page.locator('.feedback').innerText(),/Correct on your own/);
    if(slots.length===1)await button(page,'Next question').click();
  }
  assert.notEqual(slots[0],slots[1]);
});

test('Progress integrity · optional draw and river rounds keep earned credit and resume through reloads',async t=>{
  const {page}=await open(t,'./#intermediate/draws');
  page.setDefaultTimeout(6000);
  for(const [track,total] of [['draws',1],['adaptive',2]]){
    await page.goto('./#intermediate/'+track);
    for(let round=0;round<2;round++){
      for(let i=round;i<6;i++){
        await page.locator('[data-pick]').first().click();
        await page.locator('[data-session=next]').click();
      }
      await page.locator('[data-session=new]').click();
      await page.locator('[data-pick]').first().click();
      await page.locator('[data-session=next]').waitFor();
      await page.goto('./#dashboard');
      await page.reload();
      assert.equal(await page.locator('.dash-course li').last().locator('strong').textContent(),total+' / 11');
      await page.goto('./#holdem');
      const row=page.locator('.strategy-map li').filter({has:page.locator('a[href="#intermediate/'+track+'"]')});
      assert.match(await row.innerText(),/Resume/);
      await row.locator('a').click();
      await page.locator('[data-session=next]').waitFor();
      if(round===0)await page.locator('[data-session=next]').click();
    }
  }
});

for(const mode of ['blocked','write failure']){
  test('Progress integrity · '+mode+' preserves a capstone on navigation and warns about reload',async t=>{
    const {page}=await open(t,'about:blank');
    page.setDefaultTimeout(5000);
    await page.addInitScript(mode=>{
      if(mode==='blocked')Object.defineProperty(window,'localStorage',{get(){throw Error('disabled');}});
      else Storage.prototype.setItem=function(){throw Error('full');};
    },mode);
    await page.goto('./#capstone');
    const title=page.locator('.panel h2').first();
    const first=await title.innerText();
    await page.locator('[data-cap]').first().click();
    const second=await title.innerText();
    assert.notEqual(second,first);
    await page.goto('./#holdem');
    const map=page.locator('.paper').first();
    assert.doesNotMatch(await map.innerText(),/saved in this browser/i);
    assert.match(await map.innerText(),/reload/);
    await page.getByRole('link',{name:'Resume the button hand'}).last().click();
    assert.equal(await title.innerText(),second);
    await page.goto('./#dashboard');
    assert.match(await page.locator('.dash-storage').innerText(),/reload/);
    await page.goto('./#capstone');
    await page.reload();
    assert.equal(await title.innerText(),first);
  });
}

test('Progress integrity · older replay counters preserve completed activities on the dashboard',async t=>{
  const {page}=await open(t,'./#holdem');
  await page.evaluate(()=>{
    const records={
      'assessment.v1':{seed:1,run:1,at:0,answers:[],drilling:false,drill:null},
      'holdem-capstone.v1':{seed:0,actions:[],completedBefore:true},
      'intermediate.ranges.v2':{stage:0,attempt:1,clean:true},
      'intermediate.streets.v2':{stage:0,attempt:1,clean:true},
      'intermediate.value.v1':{stage:0,attempt:1,revision:7,pick:null,count:null,clean:true},
      'intermediate.mixed-river.v1':{at:0,run:1,answers:[]},
      'intermediate.river-read.v1':{run:1}
    };
    for(const [key,value] of Object.entries(records))localStorage.setItem('table-study.'+key,JSON.stringify(value));
  });
  await page.goto('./#dashboard');
  await page.locator('.dash-course').waitFor();
  assert.deepEqual(await page.locator('.dash-course strong').allTextContents(),['0 / 7','2 / 3','5 / 11']);
});

test('Progress integrity · recovery is visible and preserves a usable history after another answer',async t=>{
  const {page}=await open(t,'./#holdem');
  page.setDefaultTimeout(6000);
  const key='table-study.skill-review.v1';
  const raw=await page.evaluate(key=>{
    const b=SkillReview.fresh();
    for(const kind of ['outs','turn'])SkillReview.record(b,{kind,mark:'clear'},SkillReview.today());
    b.stats.turn.recent=['bad'];
    localStorage.setItem(key,JSON.stringify(b));
    return JSON.stringify(b);
  },key);
  await page.goto('./#dashboard');
  await page.getByText(/Usable records were recovered/).waitFor();
  await page.goto('./#table');
  for(const name of ['Fold','Check this hand','25.0%','See hand check results'])await button(page,name).click();
  await page.getByText(/Usable records were recovered/).waitFor();
  await page.goto('./#intermediate/review');
  await page.getByText(/Usable records were recovered/).waitFor();
  await page.reload();
  await page.locator('.review-skills').first().waitFor();
  assert.equal(await page.getByText(/Usable records were recovered/).count(),0);
  const [backup,b]=await page.evaluate(key=>[localStorage.getItem(key+'.recovery'),JSON.parse(localStorage.getItem(key))],key);
  assert.equal(backup,raw);
  assert.deepEqual(b.stats.outs,JSON.parse(raw).stats.outs);
  assert.equal(b.stats.price.count,1);
});

test('Learner path · the dashboard opens the recommended plan while preserving the last replay',async t=>{
  const {page}=await open(t,'./#intermediate/training');
  page.setDefaultTimeout(5500);
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('table-study.skill-review.v1')).plan);
  await button(page,'Start training').click();
  for(let i=0;i<3;i++){
    await page.locator('[data-pick=faced]').click();
    await button(page,i===2?'See training results':'Next decision').click();
  }
  await page.locator('.session-report').waitFor();
  const last=await saved();
  assert.equal(last.at,3);
  await page.getByRole('link',{name:'Your progress'}).press('Enter');
  const focus=page.locator('.dash-focus');
  const skill=await focus.locator('h2').textContent();
  assert.equal(skill,'Call price');
  assert.equal(await focus.locator('a').getAttribute('href'),'#intermediate/training/next');
  await focus.locator('a').press('Enter');
  for(const width of [1100,320]){
    await page.setViewportSize({width,height:840});
    await button(page,'Start training').waitFor();
    assert.equal(await page.locator('.plan-preview h2').first().textContent(),skill);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(await saved(),last);
    await page.reload();
  }
  await page.getByRole('link',{name:'Review previous training'}).click();
  await page.locator('.session-report').waitFor();
  assert.equal(await page.locator('.session-report details').count(),3);
  await page.goBack();
  await button(page,'Start training').press('Enter');
  await page.locator('[data-pick=final]').waitFor();
  const started=await saved();
  assert.equal(started.id,last.id+1);
  assert.equal(started.items[0].kind,'price');
  assert.equal(new URL(page.url()).hash,'#intermediate/training');
});

test('Learner path · keyboard navigation waits for review, training and dashboard headings',async t=>{
  const {page}=await open(t,'./#table');
  page.setDefaultTimeout(4500);
  for(const title of ['Your progress','Your review','See training plan','Your progress']){
    await page.getByRole('link',{name:title,exact:true}).first().press('Enter');
    const name=title==='See training plan'?'Training plan':title;
    await page.getByRole('heading',{level:1,name,exact:true}).waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector('main h1'));
  }
  // Block the async render and leave before it completes.
  await page.evaluate(()=>new Promise(acquired=>{
    navigator.locks.request('table-study.skill-review.v1',()=>new Promise(release=>{
      window.releaseReviewLock=release;
      acquired();
    }));
  }));
  await page.getByRole('link',{name:'Your review',exact:true}).press('Enter');
  await page.locator('main .course-module:empty').waitFor({state:'attached'});
  await page.getByRole('link',{name:'Intermediate Hold’em',exact:true}).press('Enter');
  await page.getByRole('heading',{name:'Think beyond your hand'}).waitFor();
  await page.evaluate(async()=>{
    window.releaseReviewLock();
    await navigator.locks.request('table-study.skill-review.v1',()=>{});
  });
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Think beyond your hand');
});

test('Learner path · another tab can update chart counts without closing or moving focus',async t=>{
  const {page,context}=await open(t,'./#dashboard');
  context.setDefaultTimeout(5000);
  const other=await context.newPage();
  await other.goto('./#table');
  const submit=id=>other.evaluate(id=>SkillReview.tableAnswer({id,kind:'price',mark:'miss',pick:0}),id);
  await submit('one');
  const summary=page.locator('.dash-trends summary');
  await summary.press('Enter');
  await submit('two');
  await page.locator('.dash-total strong').getByText('0 of 2').waitFor();
  assert(await page.locator('.dash-counts').isVisible());
  assert(await summary.evaluate(e=>document.activeElement===e));
  await button(page,'28 days').press('Enter');
  assert(await page.locator('.dash-counts').isVisible());
  await page.getByRole('link',{name:'Course map'}).last().focus();
  await submit('three');
  await page.locator('.dash-total strong').getByText('0 of 3').waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Course map');
  assert(await page.locator('.dash-counts').isVisible());
});

test('Sample lab · keep the personal batch and teach ten misses on a separate step',async t=>{
  const {page}=await open(t,'./#sample');
  page.setDefaultTimeout(5000);
  const click=n=>button(page,n).click();
  const key='table-study.foundations.v2.lesson.sample';
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  await click('About 9');
  await click('Continue');
  for(const [n,hit] of [[10,false],[100,true]]){
    await page.evaluate(hit=>{
      const rivers=Course.outcomes(Course.base);
      const index=rivers.findIndex(r=>(r.result===1)===hit);
      Math.random=()=>(index+0.5)/rivers.length;
    },hit);
    await click(n===10?'Deal 10':'Add 100');
    if(n===10)await page.reload();
    await click('Explain the result');
    await page.reload();
    assert.match(await page.locator('.panel').innerText(),new RegExp((hit?n:0)+' wins in a batch of '+n));
    await click('Resetting restores the same 44 possible rivers');
    await click('Continue');
    await page.reload();
    await click('10 × (35/44)');
    assert(await page.evaluate(()=>!!localStorage.getItem('table-study.foundations.v2.skill.streak')));
    await click('(35/44)¹⁰');
    assert.match(await page.locator('.feedback').innerText(),/10.1%/);
    if(n===10){
      await click('Back a step');
      await click('Back a step');
      await click('Reset sample');
      assert(await button(page,'Explain the result').isDisabled());
    }
  }
  await click('Continue');
  const count=await page.locator('.panel').innerText();
  const expected=Number(count.match(/(\d+) river deals/)[1])*9/44;
  assert(expected>9);
  await click(String(expected));
  await click('Continue');
  await click('9 / 44');
  await click('Finish lesson');
  assert.deepEqual((await read()).attempts,{4:'first',5:'first'});
  assert((await read()).done);
});

test('Sample lab · migrate old cursors and first answers once, then use fresh prompts on replay',async t=>{
  const {page}=await open(t,'./#holdem');
  page.setDefaultTimeout(5000);
  const key='table-study.foundations.v2.lesson.sample';
  for(const [at,title] of [[2,'Interpret your own batch'],[3,'Predict another sample'],[4,'The next river'],[5,'Lesson complete']]){
    const attempts=at===5?{3:'assisted',4:'first'}:at===4?{3:'assisted'}:{};
    await page.evaluate(({key,at,attempts})=>localStorage.setItem(key,JSON.stringify({
      seed:0,at,done:at===5,lastBatch:{n:10,hits:2},attempts
    })),{key,at,attempts});
    await page.goto('./#sample');
    for(let i=0;i<2;i++){
      await page.getByText(title,{exact:true}).first().waitFor();
      if(at===3)await button(page,'9').waitFor();
      const r=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      assert.equal(r.at,at>=3?at+1:at);
      assert.deepEqual(r.attempts,at===5?{4:'assisted',5:'first'}:at===4?{4:'assisted'}:{});
      await page.reload();
    }
    if(at===5){
      await button(page,'Practise this lesson again').click();
      const r=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      assert(r.done&&!r.attempts&&!r.lastBatch);
    }
    await page.goto('./#holdem');
  }
});

test('Learner path · the first orbit shows the live seats and both folds before a call',async t=>{
  const {page}=await open(t,'about:blank');
  page.setDefaultTimeout(5500);
  await page.setViewportSize({width:320,height:780});
  await page.addInitScript(()=>{Math.random=()=>0;});
  await page.goto('./#seats');
  const next=()=>page.locator('[data-action=next]').press('Enter');
  const answer=value=>page.locator('[data-action=answer][data-value="'+value+'"]').press('Enter');
  await next();
  await answer('Ivo');
  await next();
  assert.deepEqual(await page.locator('.seat.fold').allTextContents(),['IvoFolded']);
  await next();
  for(const action of ['Sol','Small blind · 1','Sol','You','Ivo','You']){
    await answer(action);
    await next();
  }
  await page.reload();
  assert.match(await page.locator('.panel').innerText(),/Ivo folds first.*Mira raises to 6.*Sol folds/);
  assert.deepEqual(await page.locator('.seat.fold').allTextContents(),['SolFolded','IvoFolded']);
  assert.equal(await page.locator('.badge').innerText(),'Pot · 9');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await answer('4');
  await next();
  await page.getByText('Lesson complete',{exact:true}).waitFor();
});

test('Learner path · doubled scoring survives interruption and the reference fits a narrow screen',async t=>{
  const {page}=await open(t,'./#bridge/competition');
  page.setDefaultTimeout(5500);
  for(const label of ['1♠','Double','2♥']){
    await button(page,label).press('Enter');
    await button(page,'Continue').press('Enter');
  }
  const table=page.locator('.bridge-situation .doubled-scores');
  await table.waitFor();
  await button(page,'Hint').press('Enter');
  await page.getByText(/Hint · Find one trick down/).waitFor();
  await page.reload();
  await page.getByText(/Hint · Find one trick down/).waitFor();
  assert.deepEqual(await table.locator('tbody tr').first().locator('td').allTextContents(),['+100','+200']);
  await page.getByText('Table reference',{exact:true}).press('Enter');
  await page.locator('details .doubled-scores').waitFor();
  for(const width of [320,390,1024]){
    await page.setViewportSize({width,height:780});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'width '+width);
  }
  await button(page,'+200').press('Enter');
  assert.match(await page.locator('[data-feedback]').innerText(),/defenders earn \+200.*declarer’s side scores −200/);
  await button(page,'Continue').press('Enter');
  await button(page,'Pass').press('Enter');
  await button(page,'Continue').press('Enter');
  await button(page,'+300').waitFor();
  await page.getByText('Table reference',{exact:true}).press('Enter');
  await page.locator('details .doubled-scores').waitFor();
  await button(page,'+300').press('Enter');
  assert.match(await page.locator('[data-feedback]').innerText(),/300/);
});

test('Learner path · a saved draw keeps its original outs and a new draw names both losing flush cards',async t=>{
  const {page}=await open(t,'./#holdem');
  page.setDefaultTimeout(5500);
  const key='table-study.foundations.v2.lesson.rivers';
  for(const legacy of [true,false]){
    await page.evaluate(({key,legacy})=>localStorage.setItem(key,JSON.stringify({
      seed:0,at:4,done:false,...(legacy?{}:{checkpointVersion:2})
    })),{key,legacy});
    await page.goto('./#rivers');
    await page.reload();
    await button(page,legacy?'9':'7').press('Enter');
    const feedback=page.locator('.feedback');
    if(legacy)assert.match(await feedback.innerText(),/9 of 44/);
    else{
      assert.match(await feedback.innerText(),/9 − 2 = 7/);
      for(const label of ['jack of spades','2 of spades']){
        assert(await feedback.getByRole('img',{name:label}).isVisible());
      }
    }
    await button(page,'Continue').press('Enter');
    await page.reload();
    await button(page,legacy?'9 / 44':'7 / 44').waitFor();
    await page.goto('./#holdem');
  }
});

test('The Pages package loads every runtime asset and opens Your progress from the library',async t=>{
  const {page}=await open(t,'about:blank');
  const errors=[],loaded=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',req=>errors.push(req.url()));
  page.on('response',response=>{
    if(!response.ok())errors.push(response.status()+' '+response.url());
    const url=new URL(response.url());
    if(url.pathname.startsWith(prefix+'assets/'))loaded.push(url.pathname.slice(prefix.length));
  });
  await page.goto('./');
  await page.getByRole('link',{name:'Your progress',exact:true}).click();
  await page.locator('.dash-focus a').waitFor();
  assert.equal(page.url(),origin+'#dashboard');
  assert.deepEqual(errors,[]);
  assert.deepEqual(loaded.sort(),siteFiles().filter(name=>name.startsWith('assets/')));
  for(const file of ['README.md','benchmarks/holdem/results.json','tests/browser/reliability.cjs']){
    assert.equal((await page.request.get('./'+file)).status(),404);
  }
});

test('All standalone previews open offline at 320px and leave learner storage untouched',async t=>{
  const {execFileSync}=require('node:child_process');
  const {pathToFileURL}=require('node:url');
  const {build}=await import('../../benchmarks/holdem/opponent/build.mjs');
  const previews=await mkdtemp(path.join(tmpdir(),'table-study-previews-'));
  t.after(()=>rm(previews,{recursive:true,force:true}));
  execFileSync(process.execPath,[path.resolve(__dirname,'../../benchmarks/holdem/opponent/review-demo.mjs'),previews]);
  await writeFile(path.join(previews,'mira-folds.html'),build());
  const files=(await readdir(previews)).sort();
  assert.deepEqual(files,['Adaptive-practice','Dashboard','Flop-and-turn','From-flop-to-river','Hand-check',
    'Learning-path','Playing-styles','River-review','Training-plan','Your-review','mira-folds'].map(name=>name+'.html'));
  const context=await browser.newContext({offline:true,viewport:{width:320,height:820}});
  t.after(()=>context.close());
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  for(const name of files){
    await page.goto(pathToFileURL(path.join(previews,name)).href);
    await page.locator('main h1').first().waitFor();
    if(name==='mira-folds.html'){
      const need=page.locator('#needPct');
      assert.match(await need.textContent(),/33/);
      await page.locator('label').filter({hasText:/^Pot$/}).click();
      assert.match(await need.textContent(),/50/);
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
    assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0],name);
    assert.deepEqual(errors,[],name);
  }
});

test('A submitted practice answer survives navigation while another tab holds the save lock',async t=>{
  const {page}=await open(t,'./#intermediate/adaptive');
  page.setDefaultTimeout(6000);
  const key='table-study.adaptive-river.v1';
  await page.evaluate(key=>new Promise(ready=>{
    navigator.locks.request(key,()=>new Promise(release=>{
      window.releasePracticeLock=release;
      ready();
    }));
  }),key);
  await button(page,'Bet 4').click();
  assert.equal(await page.locator('.feedback').count(),0);
  await page.goto('./#library');
  await page.getByRole('heading',{name:'Choose your game'}).waitFor();
  await page.evaluate(async key=>{
    window.releasePracticeLock();
    await navigator.locks.request(key,()=>{});
  },key);
  assert.equal(await page.locator('.feedback').count(),0);
  assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))?.answers.length,key),1);
  await page.goto('./#intermediate/adaptive');
  await page.reload();
  assert.match(await page.locator('.feedback').innerText(),/Correct on your own/);
});
