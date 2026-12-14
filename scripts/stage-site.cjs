'use strict';

const fs=require('node:fs');
const path=require('node:path');
const project=path.resolve(__dirname,'..');

// Only the two entry points and their runtime dependencies belong on Pages.
// Keep the simple static HTML contract explicit. Never copy whole directories.
function siteFiles(root=project){
  const files=['.nojekyll','LICENSE','index.html','turn-study/index.html'];
  const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
  for(const [tag] of index.matchAll(/<(?:script|link)\b[^>]*>/gi)){
    const script=/^<script\b/i.test(tag);
    const url=tag.match(script?/\ssrc="([^"]+)"/i:/\shref="([^"]+)"/i)?.[1];
    const name=url?.split('?')[0];
    if(!/^assets\/[a-z0-9-]+\.(js|css)$/.test(name) || !name.endsWith(script?'.js':'.css'))
      throw Error('Unexpected runtime dependency: '+tag);
    if(files.includes(name))throw Error('Duplicate dependency: '+name);
    files.push(name);
  }
  for(const name of files){
    const dir=path.join(root,path.dirname(name));
    if(!fs.lstatSync(dir).isDirectory() || !fs.readdirSync(dir).includes(path.basename(name)) ||
       !fs.lstatSync(path.join(root,name)).isFile())throw Error('Missing or invalid site file: '+name);
  }
  return files.sort();
}

function stageSite(destination,root=project){
  const files=siteFiles(root);
  fs.mkdirSync(destination); // Require a new directory so old files cannot leak into the release.
  for(const dir of ['assets','turn-study'])fs.mkdirSync(path.join(destination,dir));
  for(const name of files)fs.copyFileSync(path.join(root,name),path.join(destination,name),fs.constants.COPYFILE_EXCL);
  return files;
}

if(require.main===module){
  if(process.argv.length!==3)throw Error('Usage: node scripts/stage-site.cjs NEW_DIRECTORY');
  const files=stageSite(process.argv[2]);
  console.log(files.join('\n'));
}
module.exports={siteFiles,stageSite};
