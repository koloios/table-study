import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export function build(){
  const {groups,cells}=JSON.parse(readFileSync(new URL('repeat.json',import.meta.url)));
  if(cells?.length!==12||cells.some(c=>!groups[c.label]))throw Error('Missing forecast groups');
  const template=readFileSync(new URL('preview.html.in',import.meta.url),'utf8');
  return template.replace('DATA_BLOCK',JSON.stringify({groups,cells}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const dir=new URL('artifacts/',import.meta.url);
  mkdirSync(dir,{recursive:true});
  writeFileSync(new URL('mira-folds.html',dir),build());
}
