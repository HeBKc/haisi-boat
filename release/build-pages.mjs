import {cp,mkdir,mkdtemp,readFile,readdir,rename,rm,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const requested=process.argv[2];
const workers=requested==='--workers';
const destination=workers?path.join(root,'.haisi-workers-assets'):requested?path.resolve(requested):path.join(root,'deploy');
const existing=await stat(destination).catch(error=>{
 if(error.code!=='ENOENT')throw error;
});
if(existing&&!workers)throw Error(`The output directory already exists: ${destination}`);
await mkdir(path.dirname(destination),{recursive:true});
const staging=await mkdtemp(path.join(path.dirname(destination),'.haisi-pages-'));
const sourceFiles=['index.html','home.html','harbor.html','navigation.html','cargo.html','legacy.html','favicon.svg',
 'game','vendor','examples','src','research/index.html','research/lesson.js','research/lesson.css',
 'research/flood-comparison.js','research/comparison-results-v1.json','research/sources.md','research/flooding-comparison.png'];
try{
 for(const file of sourceFiles){
  const output=path.join(staging,file);
  await mkdir(path.dirname(output),{recursive:true});
  await cp(path.join(root,file),output,{recursive:true,filter:source=>!path.basename(source).startsWith('.')});
 }
 const indexFile=path.join(staging,'index.html');
 const index=await readFile(indexFile,'utf8');
 const appEntry='<script type="module" src="./game/app.js"></script>';
 if(!index.includes(appEntry))throw Error('Could not find the shipyard entry module');
 await writeFile(indexFile,index.replace(appEntry,`<script type="module">
const query = new URLSearchParams(location.search);
const legacyEntry = ['navigation', 'cargo', 'harbor'].find(page => query.get(page) === '1');
if (legacyEntry) location.replace('./' + legacyEntry + '.html');
else if (!location.search) location.replace('./home.html' + location.hash);
else import('./game/app.js');
</script>`));
 await writeFile(path.join(staging,'_headers'),'/vendor/webgpu/fidelity/haisi_fidelity_bg.wasm\n  Content-Type: application/wasm\n');
 await writeFile(path.join(staging,'404.html'),`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>找不到页面 · 海丝造船坊</title></head>
<body><main><h1>找不到这个页面</h1><p><a href="/">返回海丝造船坊学习中心</a></p></main></body></html>
`);
 const assets=await readdir(staging,{recursive:true,withFileTypes:true});
 const files=assets.filter(entry=>entry.isFile());
 if(files.length>1000)throw Error(`Cloudflare Pages drag-and-drop supports up to 1000 files (${files.length} generated)`);
 let total=0,largest=0;
 for(const file of files){
  const {size}=await stat(path.join(file.parentPath,file.name));
  if(size>25*1024*1024)throw Error(`Cloudflare Pages asset exceeds 25 MiB: ${file.name}`);
  total+=size;
  largest=Math.max(largest,size);
 }
 if(workers)await rm(destination,{recursive:true,force:true});
 await rename(staging,destination);
 console.log(`${destination}\n${files.length} files, ${(total/1048576).toFixed(2)} MiB total, largest ${(largest/1048576).toFixed(2)} MiB`);
}finally{
 await rm(staging,{recursive:true,force:true});
}
