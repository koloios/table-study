'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {tmpdir}=require('node:os');
const {siteFiles,stageSite}=require('../scripts/stage-site.cjs');

function scratch(t){
  const dir=fs.mkdtempSync(path.join(tmpdir(),'table-study-release-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('The staged site has both entry points, all runtime files and no development files',t=>{
  const root=path.resolve(__dirname,'..');
  const site=path.join(scratch(t),'site');
  const assets=fs.readdirSync(path.join(root,'assets')).filter(name=>/\.(js|css)$/.test(name));
  const expected=['.nojekyll','LICENSE','index.html','turn-study/index.html',...assets.map(name=>'assets/'+name)].sort();
  assert.deepEqual(stageSite(site),expected);
  assert.deepEqual(fs.readdirSync(site,{recursive:true}).filter(name=>fs.statSync(path.join(site,name)).isFile())
    .map(name=>name.split(path.sep).join('/')).sort(),expected);
  const guided=fs.readFileSync(path.join(site,'turn-study/index.html'),'utf8');
  for(const [,ref] of guided.matchAll(/<script[^>]+src="([^"]+)"/g)){
    assert(expected.includes(path.posix.join('turn-study',ref.split('?')[0])),ref);
  }
  assert.throws(()=>stageSite(site),{code:'EEXIST'});
});

test('Release staging rejects missing, duplicate and out-of-tree dependencies before copying',t=>{
  const dir=scratch(t);
  const root=path.join(dir,'source');
  stageSite(root);
  const index=path.join(root,'index.html');
  const html=fs.readFileSync(index,'utf8');
  const site=path.join(dir,'site');
  for(const [ref,error] of [['assets/missing.js',/Missing/],['assets/course.js',/Duplicate/],
    ['../test.js',/Unexpected/],['assets/../test.js',/Unexpected/]]){
    fs.writeFileSync(index,html.replace('assets/poker.js',ref));
    assert.throws(()=>stageSite(site,root),error);
    assert(!fs.existsSync(site));
  }
  fs.writeFileSync(index,html);
  fs.unlinkSync(path.join(root,'.nojekyll'));
  assert.throws(()=>siteFiles(root),/\.nojekyll/);
});
