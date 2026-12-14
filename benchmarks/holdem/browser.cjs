'use strict';
// A loopback-only harness. No course files or learner data are served.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

async function loadInPage({model,device}){
  const started=performance.now();
  const ort=await import(device==='wasm'?'/ort/dist/ort.wasm.min.mjs':'/ort/dist/ort.webgpu.min.mjs');
  const {Tokenizer}=await import('/tok/dist/tokenizers.min.mjs');
  const {buildSequence}=await import('/laya-web/dist/sequence.js');
  const laya=model==='laya';
  const dir=laya?'/l/tokenizer/':'/d/';
  const read=async url=>(await fetch(url)).json();
  const tokenizer=new Tokenizer(await read(dir+'tokenizer.json'),await read(dir+'tokenizer_config.json'));
  const encode=text=>tokenizer.encode(text,{add_special_tokens:false}).ids;
  const token=name=>{
    const id=tokenizer.token_to_id(name);
    if(!Number.isInteger(id))throw Error('Unknown token '+name);
    return id;
  };
  const gpu=await navigator.gpu?.requestAdapter();
  if(device==='webgpu' && !gpu)throw Error('No WebGPU adapter');
  ort.env.wasm.numThreads=1; // No cross-origin isolation required.
  const options={executionProviders:[device],graphOptimizationLevel:device==='webgpu'?'basic':'all'};
  if(!laya)options.externalData=[{path:'model_quantized.onnx_data',data:'/d/onnx/model_quantized.onnx_data'}];
  const session=await ort.InferenceSession.create(laya?'/l/laya_fp16.onnx':'/d/onnx/model_quantized.onnx',options);
  const i64=(values,dims=[1,values.length])=>new ort.Tensor('int64',BigInt64Array.from(values,BigInt),dims);
  // D1 text-only choice layout from LiquidAI's prompt.py. The benchmark uses
  // short, internally generated labels, no user-supplied special tokens.
  function d1Choice(state,instructions,choices){
    const ids=[token('<|startoftext|>'),token('<|reserved_7|>'),...encode(state),token('<|reserved_8|>'),...encode(instructions)];
    const markers=[];
    for(const choice of choices){
      ids.push(token('<|reserved_9|>'));
      markers.push(ids.length);
      ids.push(token('<|mask|>'),...encode(' '+choice),token('<|reserved_10|>'));
    }
    ids.push(token('<|reserved_11|>'));
    return {ids,markers};
  }
  window.predict=async({state,instructions,choices})=>{
    const t=performance.now();
    const {ids,markers}=laya?buildSequence(encode,{
      cls:token('[CLS]'),sep:token('[SEP]'),mask:token('[MASK]'),maskTok:'[MASK]'
    },state,{t:'choice',ins:instructions,crit:Object.fromEntries(choices.map(c=>[c,null]))}):d1Choice(state,instructions,choices);
    if(markers.length!==choices.length || ids.length>=512)throw Error('Truncated choice input');
    const feeds={input_ids:i64(ids),attention_mask:i64(ids.map(()=>1)),marker_pos:i64(markers),
      marker_mask:laya?new ort.Tensor('bool',new Uint8Array(markers.length).fill(1),[1,markers.length]):i64(markers.map(()=>1)),
      qtype:i64([0],[1])};
    if(!laya)feeds.prefix_len=i64([0],[1]);
    const result=await session.run(feeds);
    const logits=Array.from(result.logits.data);
    if(logits.length!==choices.length || !logits.every(Number.isFinite) || result.logits.data instanceof Uint16Array)throw Error('Invalid logits');
    const index=logits.indexOf(Math.max(...logits));
    for(const v of Object.values(result))v.dispose();
    return {choice:choices[index],tokens:ids.length,ms:performance.now()-t};
  };
  return {model,device,loadMs:performance.now()-started,webgpu:!!gpu,shaderF16:gpu?.features.has('shader-f16'),inputs:session.inputNames};
}

async function withBrowser(model,device,work){
  const {chromium}=require('playwright-core');
  const dir=process.env.TABLE_STUDY_MODELS;
  if(!dir)throw Error('Set TABLE_STUDY_MODELS to the directory created by prepare.py');
  const allowed=new Set(['l/laya_fp16.onnx','l/tokenizer/tokenizer.json','l/tokenizer/tokenizer_config.json',
    'd/onnx/model_quantized.onnx','d/onnx/model_quantized.onnx_data','d/tokenizer.json','d/tokenizer_config.json',
    'laya-web/dist/sequence.js','tok/dist/tokenizers.min.mjs','ort/dist/ort.webgpu.min.mjs','ort/dist/ort.wasm.min.mjs']);
  const server=http.createServer((req,res)=>{
    if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Local poker benchmark</title>');}
    const name=req.url.slice(1);
    if(!allowed.has(name) && !/^ort\/dist\/ort-wasm-[\w.-]+\.(wasm|mjs)$/.test(name)){
      res.writeHead(404);return res.end();
    }
    const file=path.join(dir,name);
    if(!fs.existsSync(file)){res.writeHead(404);return res.end();}
    res.setHeader('Content-Type',name.endsWith('.wasm')?'application/wasm':name.endsWith('js')?'text/javascript':'application/octet-stream');
    res.setHeader('Content-Length',fs.statSync(file).size);
    fs.createReadStream(file).on('error',e=>res.destroy(e)).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({channel:'chrome',headless:true});
    const page=await browser.newPage();
    page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,500));});
    const origin='http://127.0.0.1:'+server.address().port;
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.goto(origin);
    const cdp=await browser.newBrowserCDPSession();
    async function rss(){
      try{
        const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
        return execFileSync('ps',['-o','rss=','-p',processInfo.map(p=>p.id).join(',')],{encoding:'utf8'}).trim().split(/\s+/).reduce((n,k)=>n+Number(k),0)/1024;
      }catch{return null;}
    }
    const before=await rss();
    const info=await page.evaluate(loadInPage,{model,device});
    info.chrome=browser.version();
    info.idleRSSMiB=before;
    info.maxSampleRSSMiB=await rss();
    let calls=0;
    const predict=async input=>{
      const result=await page.evaluate(x=>window.predict(x),input);
      if(calls++%16===0)info.maxSampleRSSMiB=Math.max(info.maxSampleRSSMiB,await rss()) || null;
      return result;
    };
    await work(predict,info);
  }finally{
    await browser?.close();
    server.close();
  }
}
module.exports={withBrowser};
if(require.main===module)withBrowser(process.argv[2],process.argv[3]||'webgpu',async(predict,info)=>{
  console.log(info);
  for(const value of ['green','red','red','green'])console.log(await predict({state:'The traffic light is '+value+'.',instructions:'What should the driver do at the light?',choices:['Stop','Go']}));
});
