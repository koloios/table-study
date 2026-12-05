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
  await page.reload();
  await page.locator('[name=betShare]').fill('18.8');
  await page.locator('[name=checkShare]').fill('15.3');
  await page.locator('[name=betAction]').selectOption('call');
  await page.locator('[name=checkAction]').selectOption('fold');
  await button(page,'Check my decisions').click();
  await page.getByText('Decision review',{exact:true}).waitFor();
  await page.reload();
  await button(page,'Try an independent hand').waitFor();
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
