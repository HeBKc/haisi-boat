import assert from 'node:assert/strict';
import {fork,spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const artifacts=process.cwd(),root=path.resolve(process.argv[2]??artifacts);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const profile=await mkdtemp(path.join(tmpdir(),'haisi-fsr-'));
const server=fork(path.join(root,'server.mjs'),[],{cwd:root,execArgv:[],windowsHide:true,
 env:{...process.env,HOST:'127.0.0.1',PORT:'0',HAISI_PORTABLE:'1'},stdio:['ignore','ignore','inherit','ipc']});
let chrome,ws;
try{
 const {port}=await new Promise((resolve,reject)=>{server.once('message',resolve);server.once('error',reject);});
 chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0',
  `--user-data-dir=${profile}`,'--use-angle=d3d11','--enable-unsafe-webgpu','--enable-dawn-features=allow_unsafe_apis','--enable-unsafe-swiftshader','--no-first-run','about:blank'],{windowsHide:true,stdio:'ignore'});
 let debugPort;
 for(let i=0;i<100&&!debugPort;i++){
  try{debugPort=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);}catch{await pause(100);}
 }
 assert(debugPort,'Chrome startup');
 const tabs=await(await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let sequence=0;
 const pending=new Map(),errors=[];
 ws.onmessage=event=>{
  const msg=JSON.parse(event.data);
  if(msg.id){const job=pending.get(msg.id);if(!job)return;pending.delete(msg.id);clearTimeout(job.timer);msg.error?job.reject(msg.error):job.resolve(msg.result);}
  else if(msg.method==='Log.entryAdded'&&/feedback loop|GL_INVALID|WebGLProgram/.test(msg.params.entry.text))errors.push(msg.params.entry.text);
  else if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description??msg.params.exceptionDetails.text);
  else if(msg.method==='Runtime.consoleAPICalled'&&msg.params.type==='error')errors.push(msg.params.args.map(a=>a.value??a.description).join(' '));
 };
 const call=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'));},55000);
  pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
 });
 const evaluate=async expression=>{
  const info=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(info.exceptionDetails)throw Error(info.exceptionDetails.exception?.description??info.exceptionDetails.text);
  return info.result.value;
 };
 const waitFor=async expression=>{
  for(let n=0;n<90;n++){if(await evaluate(expression))return;await pause(100);}
  throw Error(`${expression} failed: ${JSON.stringify(errors)}`);
 };
 const goto=pathname=>call('Page.navigate',{url:`http://127.0.0.1:${port}${pathname}`});
 const shot=async name=>writeFile(path.join(artifacts,`output/ui-preview/${name}.jpg`),
  Buffer.from((await call('Page.captureScreenshot',{format:'jpeg',quality:85})).data,'base64'));
 const grab=()=>evaluate(`(async()=>{const {ShipWorld}=await import('./game/world.js');const animate=ShipWorld.prototype.animate;
  await new Promise(resolve=>{ShipWorld.prototype.animate=function(t){ShipWorld.prototype.animate=animate;window.qaWorld=this;resolve();return animate.call(this,t)}});return true})()`);
 const size=()=>evaluate(`({input:qaWorld.upscaler.input&&qaWorld.renderSize.toArray(),output:qaWorld.upscaler.outputSize.toArray(),supported:qaWorld.upscaler.supported})`);
 const selectUpscale=mode=>evaluate(`(()=>{const input=document.querySelector('select[name=upscale]');input.value=${JSON.stringify(mode)};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await call('Runtime.enable');await call('Page.enable');await call('Log.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:1090,height:720,deviceScaleFactor:1,mobile:false});
 await goto('/home.html');await waitFor('document.readyState==="complete"');
 await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({graphics:'low',waterEffects:'high',fps:30,upscale:'balanced',temporalTrial:true}));`);
 await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();
 const launch=async()=>{
  await evaluate(`document.querySelector('#launch').click();document.querySelector('#launch-wind').value='23';document.querySelector('#launch-model').value='spectrum';document.querySelector('#confirm-launch').click();`);
  await waitFor('qaWorld.temporalTrial?.last && !qaWorld.temporalTrial.canvas.hidden');
 };
 await launch();
 const desktop=await evaluate(`(()=>{const t=qaWorld.temporalTrial;return {ratio:t.ratio,input:t.pass.upscaler.renderWidth,output:t.width,meshes:t.pairs.size,changed:t.ocean.geometry.attributes.previousHeight.array.some((y,i)=>Math.abs(y-t.ocean.geometry.attributes.position.getY(i))>.002)};})()`);
 assert.equal(desktop.ratio,1.7);assert(desktop.meshes>15&&desktop.changed&&desktop.input<desktop.output);
 await shot('r77-temporal-desktop');
 await evaluate(`document.querySelector('#trial-cutaway').click()`);
 await waitFor('qaWorld.cutaway && qaWorld.temporalTrial.canvas.hidden');
 await evaluate(`document.querySelector('#trial-cutaway').click()`);
 await waitFor('!qaWorld.cutaway && !qaWorld.temporalTrial.canvas.hidden');
 await evaluate(`document.querySelector('#return-dock').click()`);
 await waitFor('!qaWorld.trial && qaWorld.temporalTrial.canvas.hidden');
 await call('Emulation.setDeviceMetricsOverride',{width:430,height:740,deviceScaleFactor:2,mobile:true});
 await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();
 await launch();await shot('r77-temporal-mobile');
 console.log(JSON.stringify({desktop, mobile:await evaluate('({enabled:!qaWorld.temporalTrial.canvas.hidden,width:qaWorld.temporalTrial.width,input:qaWorld.temporalTrial.pass.upscaler.renderWidth})'),errors}));
 assert.deepEqual(errors,[]);
}finally{ws?.close();chrome?.kill();server.kill();}