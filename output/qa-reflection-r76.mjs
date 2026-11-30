import {fork,spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const artifactRoot=process.cwd(),root=process.argv[2]?path.resolve(process.argv[2]):artifactRoot;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const profile=await mkdtemp(path.join(artifactRoot,'output','qa-water-profile-'));
const server=fork(path.join(root,'server.mjs'),[],{cwd:root,execArgv:[],windowsHide:true,env:{...process.env,HOST:'127.0.0.1',PORT:'0',HAISI_PORTABLE:'1'},stdio:['ignore','ignore','pipe','ipc']});
let chrome,ws;
try{
 const {port}=await new Promise((resolve,reject)=>{server.once('message',resolve);server.once('error',reject)});
 const base=`http://127.0.0.1:${port}`;
 chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','about:blank'],{windowsHide:true,stdio:'ignore'});
 let debugPort;
 for(let i=0;i<100;i++){try{debugPort=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break}catch{await pause(100)}}
 assert(debugPort,'Chrome startup');
 const tabs=await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
 let seq=0;const pending=new Map(),errors=[],httpErrors=[];
 ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id){const p=pending.get(msg.id);if(!p)return;pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(msg.error):p.resolve(msg.result)}else if(msg.method==='Log.entryAdded'&&/feedback loop|GL_INVALID_OPERATION|WebGLProgram/.test(msg.params.entry.text))errors.push(msg.params.entry.text);else if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);else if(msg.method==='Runtime.consoleAPICalled'&&msg.params.type==='error')errors.push(msg.params.args.map(a=>a.value||a.description).join(' '));else if(msg.method==='Network.responseReceived'&&msg.params.response.status>=400)httpErrors.push([msg.params.response.status,msg.params.response.url])};
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'))},65000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}))});
 const grab=()=>evaluate(`(async()=>{const {ShipWorld}=await import('./game/world.js');const animate=ShipWorld.prototype.animate;await new Promise(resolve=>{ShipWorld.prototype.animate=function(t){ShipWorld.prototype.animate=animate;window.qaWorld=this;resolve();return animate.call(this,t)}});return true})()`);
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const waitFor=async(expression,loops=75)=>{for(let i=0;i<loops;i++){if(await evaluate(expression))return;await pause(125)}throw Error('Not ready: '+expression+' '+JSON.stringify({errors,httpErrors}))};
 const goto=async p=>{await call('Page.navigate',{url:base+p});await waitFor('document.readyState==="complete"')};
 const shot=async name=>writeFile(path.join(artifactRoot,'output/ui-preview/'+name+'.jpg'),Buffer.from((await call('Page.captureScreenshot',{format:'jpeg',quality:85})).data,'base64'));
 await call('Runtime.enable');await call('Page.enable');await call('Network.enable');await call('Log.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:1090,height:720,deviceScaleFactor:1,mobile:false});



 await goto('/home.html');
 await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({graphics:'standard',lighting:'optical',waterEffects:'high',oceanModel:'spectrum',seaFetch:120000}));`);
 await goto('/?play=1&qa=1');
 await waitFor('!document.querySelector("#loading")');
 await grab();
 const state=await evaluate(`(()=>{
  const w=qaWorld,s=w.buildSite;
  return {port:s?.root.visible,water:s?.river.name,ocean:w.water.ocean.visible,land:w.land.visible,
   shots:!!s?.root.getObjectByName('泉州式远洋船 · 舱隔与叠板施工'),wave:w.water.uniforms.amplitude.value,
   spectrum:w.water.uniforms.useSpectrum.value,boatY:w.boat.position.y,
   exhibitAssets:performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.glb')).length};
 })()`);
 assert.deepEqual(state,{port:true,water:'晋江水面',ocean:false,land:false,shots:true,wave:.09,spectrum:false,boatY:2.2,exhibitAssets:0});
 console.log('dock pretrial',errors.length);
 await shot('r76-reflection-dock');
 await evaluate(`document.querySelector('#launch').click();
   document.querySelector('#launch-depth').value='300';
   document.querySelector('#launch-wind').value='35';
   document.querySelector('#launch-model').value='spectrum';
   document.querySelector('#confirm-launch').click();`);
 await waitFor('qaWorld.trial?.seaDepth===300 && qaWorld.water.uniforms.useSpectrum.value');
 await waitFor('!!qaWorld.water.target && qaWorld.water.shared.optical.value===1');
 console.log('in trial',errors.length);
 await shot('r76-reflection-trial');
 const trialState=await evaluate(`({port:qaWorld.buildSite.root.visible,ocean:qaWorld.water.ocean.visible,land:qaWorld.land.visible,depth:qaWorld.trial.seaDepth})`);
 assert.deepEqual(trialState,{port:false,ocean:true,land:true,depth:300});
 await evaluate(`document.querySelector('#return-dock').click()`);
 await waitFor('!qaWorld.trial && qaWorld.buildSite.root.visible && !qaWorld.water.ocean.visible');
 state.trial=trialState;

 console.log('returned dock',errors.length);
 await evaluate(`document.querySelector('#launch').click();document.querySelector('#launch-model').value='classic';document.querySelector('#confirm-launch').click();`);
 await waitFor('qaWorld.trial?.environment.oceanModel==="classic" && qaWorld.water.uniforms.useSpectrum.value===false');
 await shot('r76-reflection-classic');
 console.log('classic optics',errors.length);
 await goto('/harbor.html?qa=1');
 await waitFor('!!window.harborPreview && document.querySelector("#harbor-loading").hidden');
 console.log('harbor entered',errors.length);
 const reflection=await evaluate(`(()=>{
  const {renderer,river:unused,scene,camera,harbor,controls}=harborPreview;
  renderer.setAnimationLoop(null);
  const river=scene.getObjectByName('晋江水面'),pool=scene.getObjectByName('干坞与潮滩积水');
  const u=river.material.uniforms,texture=river.getRenderTarget().texture;
  const select=document.querySelector('#harbor-areas');
  select.value='river';select.dispatchEvent(new Event('change'));
  const changes=[];
  let clip=u.textureMatrix.value.clone();
  for(let i=0;i<6;i++){
   camera.position.x+=.66;
   camera.position.y+=.24;
   controls.update();
   harbor.prepareView(camera);
   u.time.value+=.012;
   const version=texture.version;
   renderer.render(scene,camera);
   changes.push(!clip.equals(u.textureMatrix.value)&&texture.version===version);
   clip=u.textureMatrix.value.clone();
  }
  select.value='tideflat';select.dispatchEvent(new Event('change'));
  harbor.prepareView(camera);renderer.render(scene,camera);
  const image=u.shoreBed.value.image;
  return {changes,mips:texture.generateMipmaps,ready:u.reflectionReady.value,pools:pool.visible,shoreMap:[image.width,image.height],
   settled:[...image.data].some(value=>value>112)&&[...image.data].some(value=>value<112)};
 })()`);
 assert(reflection.mips&&reflection.changes.every(Boolean)&&reflection.ready===1&&reflection.pools&&reflection.settled);
 assert.deepEqual(reflection.shoreMap,[768,128]);
 state.reflection=reflection;
 console.log('harbor tracked',errors.length);
 await shot('r76-reflection-tideflat');
 await evaluate(`(()=>{const {renderer,scene,camera,harbor}=harborPreview;const select=document.querySelector('#harbor-areas');select.value='river';select.dispatchEvent(new Event('change'));harbor.prepareView(camera);renderer.render(scene,camera);})()`);
 await shot('r76-reflection-river');
 console.log(JSON.stringify({state,errors,httpErrors}));
 assert.deepEqual(errors,[]);
 assert.deepEqual(httpErrors,[]);
}finally{ws?.close();chrome?.kill();server.kill()}

