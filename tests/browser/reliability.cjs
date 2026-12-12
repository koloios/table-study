'use strict';

const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright-core');

const root=path.resolve(__dirname,'../..');
let browser,server,origin;
before(async()=>{
  server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    const file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
    try {
      const data=await readFile(file);
      const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css'}[path.extname(file)];
      res.writeHead(200,{'Content-Type':(mime || 'application/octet-stream')+'; charset=utf-8'}).end(data);
    } catch {res.writeHead(404).end();}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true});
});
after(async()=>{
  await browser?.close();
  if(server?.listening)await new Promise(resolve=>server.close(resolve));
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
  await page.goto('/#table');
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
  const {page}=await open(t,'/#table');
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
  const {context,page}=await open(t,'/turn-study/');
  await page.locator('[data-cmd=correct]').click();
  await page.getByRole('button',{name:'Watch Ivo fold'}).waitFor();
  const other=await context.newPage();
  await other.goto('/turn-study/');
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
  const {page}=await open(t,'/#intermediate/ranges');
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
  await page.goto('/#intermediate/streets');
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
  const {context,page}=await open(t,'/#intermediate/river-read');
  const other=await context.newPage();
  await other.goto('/#intermediate/river-read');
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
  const {page}=await open(t,'/#intermediate/mixed-river');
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
  const {page,context}=await open(t,'/#bridge');
  await page.getByRole('link',{name:/Start · Your seat and your turn/}).click();
  await page.getByRole('button',{name:'Play ace of clubs'}).waitFor();
  const old=await context.newPage();await old.goto('/#bridge/seat');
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
  const {page}=await open(t,'/#bridge/intermediate');
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:390,height:844});
  const ids=await page.evaluate(()=>[...BridgeCourse.byId.keys()]);
  assert.equal(ids.length,28);
  for(const id of ids){
    await page.goto('/#bridge/'+id);
    await page.locator(id==='full-nt'?'[data-board-choice]':'[data-study=answer]').first().waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,id);
  }
  await page.goto('/#bridge/distribution');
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
  const {page}=await open(t,'/#flop-odds');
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
  await page.goto('/#price');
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
  await page.goto('/#bridge/finesse');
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
  const {page,context}=await open(t,'/#bridge/full-nt');
  const other=await context.newPage();
  await other.goto('/#bridge/full-nt');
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
  const {page}=await open(t,'/#bridge/full-nt');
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
    await page.goto('/#bridge');await page.reload();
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
      await page.reload();await page.goto('/#bridge');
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
  const {page}=await open(t,'/#bridge');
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
  const {page}=await open(t,'/#bridge/trump');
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
  await page.goto('/#bridge/draw-trumps');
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
  const {page}=await open(t,'/#bridge/opening-lead');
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
  const {page,context}=await open(t,'/#bridge/score');
  page.setDefaultTimeout(12000);
  await passShortChecks(page,[1,0,0]);
  const old=await context.newPage();
  await old.goto('/#bridge/score');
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
  const {page}=await open(t,'/#bridge/game');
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
  const {page}=await open(t,'/#bridge/auction');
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
  const {page,context}=await open(t,'/#bridge/open');
  page.setDefaultTimeout(12000);
  await page.setViewportSize({width:360,height:780});
  await passShortChecks(page,[1,2]);
  const old=await context.newPage();
  await old.goto('/#bridge/open');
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
  const {page}=await open(t,'/#bridge/respond');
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
  const {page}=await open(t,'/#bridge/fit');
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
  const {page,context}=await open(t,'/#bridge');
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
  await page.goto('/#bridge');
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
