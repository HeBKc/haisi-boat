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
  `--user-data-dir=${profile}`,'--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','about:blank'],{windowsHide:true,stdio:'ignore'});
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
 await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({graphics:'high',waterEffects:'high',fps:30}));`);
 await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")&&!!document.querySelector("#game-menu-open")');
 await grab();
 await evaluate(`document.querySelector('#game-menu-open').click();document.querySelector('[data-menu-tab=settings]').click();`);
 const modes={};
 for(const [mode,ratio] of Object.entries({ultraQuality:1.3,quality:1.5,balanced:1.7,performance:2,off:1})){
  await selectUpscale(mode);const dimensions=modes[mode]=await size();
  assert(dimensions.supported);
  if(mode==='off')assert.deepEqual(dimensions.input,dimensions.output);
  else assert.deepEqual(dimensions.input,dimensions.output.map(value=>Math.round(value/ratio)));
 }
 await selectUpscale('balanced');
 await evaluate(`document.querySelector('[data-menu-action=resume]').click();`);
 await waitFor('qaWorld.upscaler.easu && qaWorld.renderer.getRenderTarget()===null');
 await waitFor('qaWorld.water.shared.skyPanoramaBlend.value===1 && !!qaWorld.upscaler.post.cloudTarget && qaWorld.upscaler.post.levels.length===3');
 await shot('r76-build-fsr');
 await evaluate(`document.querySelector('#launch').click();document.querySelector('#launch-wind').value='35';
  document.querySelector('#launch-model').value='spectrum';document.querySelector('#launch-fetch').value='120000';
  document.querySelector('#confirm-launch').click();`);
 await waitFor('qaWorld.trial?.environment.oceanModel==="spectrum" && qaWorld.water.uniforms.useSpectrum.value');
 await shot('r76-trial-fsr');
 await evaluate(`(()=>{qaWorld.cameraView('sun');const w=qaWorld;w.controls.target.copy(w.camera.position).addScaledVector(w.water.shared.lightDirection.value,35);w.controls.update();})()`);
 await waitFor('!!qaWorld.shafts.beams&&qaWorld.shafts.mask.uniforms.useVolumeClouds.value');
 await shot('r76-cloud-shafts');
 await evaluate(`document.querySelector('#return-dock').click()`);await waitFor('!qaWorld.trial');
 await goto('/harbor.html?qa=1');
 await waitFor('!!window.harborPreview&&document.querySelector("#harbor-loading").hidden');
 const harbor=await evaluate(`(()=>{const h=harborPreview;const river=h.scene.getObjectByName('晋江水面');
  return {input:h.upscaler.renderSize.toArray(),reflection:river.material.uniforms.reflectionReady.value};})()`);
 assert.equal(harbor.reflection,1);
 const freezeHarbor=await evaluate(`(()=>{const h=harborPreview;h.renderer.setAnimationLoop(null);return !!h.upscaler.input})()`);
 assert(freezeHarbor);
 await shot('r76-harbor-fsr');
 await call('Emulation.setDeviceMetricsOverride',{width:430,height:740,deviceScaleFactor:2,mobile:true});
 await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await goto('/navigation.html');await waitFor('!!document.querySelector("#nav-upscale")&&!document.querySelector("#nav-upscale").disabled&&!document.querySelector("#nav-loading")');
 await evaluate(`document.querySelector('#nav-prepare').click();const input=document.querySelector('#nav-upscale');input.value='performance';input.dispatchEvent(new Event('change'));`);
 await grab();const mobile=await size();
 assert.deepEqual(mobile.input,mobile.output.map(value=>Math.round(value/2)));
 await shot('r76-nav-mobile-fsr');
 console.log(JSON.stringify({modes,harbor,mobile,errors},null,2));
 assert.deepEqual(errors,[]);
}finally{ws?.close();chrome?.kill();server.kill();}
