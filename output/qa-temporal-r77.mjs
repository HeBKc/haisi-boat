import assert from 'node:assert/strict';
import {fork,spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const root=path.resolve(process.argv[2]??process.cwd());
const artifacts=path.resolve(process.env.HAISI_QA_OUTPUT??'output/r78');
const software=process.env.HAISI_QA_SOFTWARE==='1';
const glOnly=process.env.HAISI_QA_WEBGL==='1';
await mkdir(artifacts,{recursive:true});
const linux=process.platform==='linux';
const chromePath=process.env.CHROME_PATH??(linux?'chromium':'C:/Program Files/Google/Chrome/Application/chrome.exe');
const browserFlags=linux?['--no-sandbox','--disable-dev-shm-usage']:[];
if(software)browserFlags.push('--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-watchdog');
if(software&&!glOnly)browserFlags.push('--use-webgpu-adapter=swiftshader');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const profile=await mkdtemp(path.join(tmpdir(),'haisi-fsr-'));
const server=fork(path.join(root,'server.mjs'),[],{cwd:root,execArgv:[],windowsHide:true,
 env:{...process.env,HOST:'127.0.0.1',PORT:'0',HAISI_PORTABLE:'1'},stdio:['ignore','ignore','inherit','ipc']});
let chrome,ws;
try{
 const {port}=await new Promise((resolve,reject)=>{server.once('message',resolve);server.once('error',reject);});
 chrome=spawn(chromePath,['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,
  '--enable-unsafe-webgpu','--enable-dawn-features=allow_unsafe_apis','--no-first-run',...browserFlags,'about:blank'],
  {windowsHide:true,stdio:'ignore'});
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
  const deadline=Date.now()+90000;
  do{if(await evaluate(expression))return;await pause(100);}while(Date.now()<deadline);
  throw Error(`${expression} failed: ${JSON.stringify(errors)}`);
 };
 const goto=pathname=>call('Page.navigate',{url:`http://127.0.0.1:${port}${pathname}`});
 const shot=async name=>writeFile(path.join(artifacts,`${name}.jpg`),
  Buffer.from((await call('Page.captureScreenshot',{format:'jpeg',quality:85})).data,'base64'));
 const grab=()=>evaluate(`(async()=>{const {ShipWorld}=await import('./game/world.js');const animate=ShipWorld.prototype.animate;
  await new Promise(resolve=>{ShipWorld.prototype.animate=function(t){ShipWorld.prototype.animate=animate;window.qaWorld=this;resolve();return animate.call(this,t)}});return true})()`);
 const selectUpscale=mode=>evaluate(`(()=>{
  document.querySelector('#game-menu-open').click();
  document.querySelector('[data-menu-tab=settings]').click();
  const input=document.querySelector('select[name=upscale]');
  input.value=${JSON.stringify(mode)};input.dispatchEvent(new Event('change',{bubbles:true}));
  document.querySelector('[data-menu-action=resume]').click();
 })()`);
 // Headless Linux SwiftShader cannot always share the GPU canvas with the
 // compositor. Keep the real shader, draw and upscale passes, and read from
 // a test-only render target when software rendering is explicitly selected.
 const offscreen=()=>software&&!glOnly&&evaluate(`(async()=>{
  const T=await import('/vendor/webgpu/three.webgpu.js');
  const {UpscalePass}=await import('/vendor/webgpu/pmndrs-upscaler.js');
  const present=UpscalePass.prototype.present;
  UpscalePass.prototype.present=function(){
    const renderer=this._renderer;
    const target=window.qaTarget??=new T.RenderTarget(2,2,{depthBuffer:false});
    target.setSize(renderer.domElement.width,renderer.domElement.height);
    renderer.setRenderTarget(target);
    try{present.call(this);}finally{renderer.setRenderTarget(null);}
  };return true;})()`);
 const captureTrial=async name=>{
  if(!software)return shot(name);
  const png=await evaluate(`(async()=>{
    const {renderer}=qaWorld.temporalTrial,target=window.qaTarget;
    const {width,height}=target;
    const data=await renderer.readRenderTargetPixelsAsync(target,0,0,width,height);
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d'),image=ctx.createImageData(width,height);
    const rowBytes=width*4,stride=Math.ceil(rowBytes/256)*256;
    for(let row=0;row<height;row++)image.data.set(data.subarray(row*stride,row*stride+rowBytes),row*rowBytes);
    ctx.putImageData(image,0,0);return canvas.toDataURL().split(',')[1];
  })()`);
  await writeFile(path.join(artifacts,`${name}.png`),Buffer.from(png,'base64'));
 };
 const probeWater=()=>evaluate(`(async()=>{
  const T=await import('/vendor/webgpu/three.webgpu.js');
  const {waterMaterial}=await import('/game/temporal-water.js');
  const t=qaWorld.temporalTrial;
  const {renderer}=t;
  const {water,field,hull}=waterMaterial();
  const geometry=new T.PlaneGeometry(4,4).rotateX(-Math.PI/2);
  geometry.setAttribute('previousHeight',new T.Float32BufferAttribute(new Float32Array(4),1));
  const mesh=new T.Mesh(geometry,water);
  const scene=new T.Scene();
  scene.background=new T.Color(0xff00ff);
  scene.add(mesh,new T.HemisphereLight(0xffffff,0xffffff,2));
  const camera=new T.OrthographicCamera(-2,2,2,-2,.01,10);
  camera.position.set(2,7,2);
  camera.up.set(0,0,-1);
  camera.lookAt(2,0,2);
  const target=new T.RenderTarget(32,32);
  const pixels=new Uint8Array(16*4*2);
  const mark=(x,y,z,channel)=>{pixels[(z*16+y*4+x)*2+channel]=255;};
  mark(1,1,1,1);
  mark(0,1,1,0);
  const atlas=new T.DataTexture(pixels,16,4,T.RGFormat);
  atlas.minFilter=atlas.magFilter=T.LinearFilter;
  atlas.needsUpdate=true;
  field.atlas.value.dispose();
  field.atlas.value=atlas;
  field.count.value=1;
  field.dims.array[0].set(4,4,4);
  field.tile.array[0].set(0,4);
  field.size.value.set(16,4);
  const render=async y=>{
    mesh.position.set(2,y,2);
    renderer.setRenderTarget(target);
    try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
    const data=await renderer.readRenderTargetPixelsAsync(target,0,0,32,32);
    const rgb=(x,z)=>Array.from(data.slice(z*256+x*4,z*256+x*4+3));
    return {dry:rgb(12,12),edge:rgb(4,12),sea:rgb(27,12)};
  };
  try{
    const below=await render(1.5);
    const above=await render(2.5);
    field.count.value=0;
    hull.count.value=2;
    hull.length.value=3;
    hull.beam.value=1;
    hull.inverse.value.makeTranslation(-2,0,-2);
    hull.sections.array[0].set(0,2,0,3);
    hull.sections.array[1].set(1,2,0,3);
    hull.flare.array[0]=hull.flare.array[1]=.2;
    return {below,above,hull:await render(1.5)};
  }finally{target.dispose();atlas.dispose();geometry.dispose();water.dispose();}
})()`);
 await call('Runtime.enable');await call('Page.enable');await call('Log.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:software?540:1090,height:software?500:720,deviceScaleFactor:1,mobile:false});
 await goto('/home.html');await waitFor('document.readyState==="complete"');
 await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({graphics:'low',waterEffects:'high',fps:30,upscale:'balanced',temporalTrial:${!glOnly},diffuseBounce:${glOnly}}));`);
 await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();await offscreen();
 const launch=async()=>{
  await evaluate(`document.querySelector('#launch').click();document.querySelector('#launch-wind').value='23';document.querySelector('#launch-model').value='spectrum';document.querySelector('#confirm-launch').click();`);
  await waitFor(glOnly?'qaWorld.trial && qaWorld.upscaler.input && qaWorld.water.fields?.sea.length':
   'qaWorld.temporalTrial?.last && !qaWorld.temporalTrial.canvas.hidden');
 };
 if(glOnly){
  await waitFor('qaWorld.ambientOcclusion.uniforms.contactAOEnabled.value');
  const colored=await evaluate(`(()=>{
   const {ambientOcclusion:ao,renderer}=qaWorld,target=ao.targets[0];
   const pixels=new Uint8Array(target.width*target.height*4);
   renderer.readRenderTargetPixels(target,0,0,target.width,target.height,pixels);
   let colored=0;
   for(let i=0;i<pixels.length;i+=4)if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>3)colored++;
   return colored;
  })()`);
  assert(colored>0,'GLSL diffuse bounce contributes colored light');
  await shot('r78-webgl-bounce');
  await launch();
  assert(await evaluate('!qaWorld.temporalTrial && qaWorld.upscaler.spatial'));
  await evaluate(`document.querySelector('#trial-cutaway').click()`);
  await waitFor('qaWorld.cutaway');
  await evaluate(`document.querySelector('#return-dock').click()`);
  await waitFor('!qaWorld.trial');
  console.log(JSON.stringify({path:'WebGL',colored,errors}));
 }else{
  await launch();
  const water=await probeWater();
  const sky=[255,0,255];
  assert.deepEqual(water.below.dry,sky,'protected voxels keep the dry hold clear');
  assert.deepEqual(water.below.edge,sky,'the filtered shell closes the waterline');
  assert.notDeepEqual(water.below.sea,sky,'exterior water stays visible');
  assert.notDeepEqual(water.above.dry,sky,'crests above the protected layer remain visible');
  assert.deepEqual(water.hull.dry,sky,'analytic hull clipping works without a voxel field');
  const state=()=>evaluate(`(()=>{
   const t=qaWorld.temporalTrial;
   return {ratio:t.ratio,input:t.pass.upscaler.renderWidth,output:t.width,meshes:t.pairs.size,
    fields:t.boundaries.field.count.value,ready:t.pass.upscaler.isReady};
  })()`);
  const desktop=await state();
  assert.equal(desktop.ratio,1.7);
  assert(desktop.meshes>15&&desktop.fields>0&&desktop.input<desktop.output&&desktop.ready);
  await captureTrial('r78-temporal-desktop');
  const chamber=await evaluate(`(async()=>{
   const {timberLiquid}=await import('/game/timber-flood.js');
   const {trial,water}=qaWorld,chamber=trial.timber.chambers[0];
   const amount=chamber.volume*.15;
   trial.timberWater.set(chamber.id,amount);
   trial.timberLiquids.set(chamber.id,timberLiquid(trial,chamber,amount,[.08,.03]));
   const [x,,z]=trial.position;
   water.spray.drops.push({x,y:5,z,vx:0,vy:0,vz:0,age:.1,life:5,gravity:0,drag:0,r:.17,alpha:.8,mist:0});
   return chamber.id;
  })()`);
  await waitFor(`qaWorld.temporalTrial?.caps.get(${JSON.stringify(chamber)})?.visible && qaWorld.temporalTrial?.spray.mask.visible`);
  const effects=await evaluate(`(async()=>{
   const t=qaWorld.temporalTrial,cap=t.caps.get(${JSON.stringify(chamber)});
   const {target}=t.spray;
   const data=await t.renderer.readRenderTargetPixelsAsync(target,0,0,target.width,target.height);
   const shared=qaWorld.water.caps.get(${JSON.stringify(chamber)});
   return {cap:cap.position.distanceTo(shared.position)<.001,reactive:data.some((value,i)=>i%4===0&&value>1)};
  })()`);
  assert(effects.cap&&effects.reactive,JSON.stringify(effects));
  await selectUpscale('performance');
  await waitFor('qaWorld.temporalTrial?.ratio===2');
  assert((await state()).input<desktop.input,'switching tiers reallocates the input');
  await evaluate(`document.querySelector('#trial-cutaway').click()`);
  await waitFor('qaWorld.cutaway && qaWorld.temporalTrial.canvas.hidden');
  await evaluate(`document.querySelector('#trial-cutaway').click()`);
  await waitFor('!qaWorld.cutaway && !qaWorld.temporalTrial.canvas.hidden');
  await selectUpscale('balanced');
  await evaluate(`document.querySelector('#return-dock').click()`);
  await waitFor('!qaWorld.trial && qaWorld.temporalTrial.canvas.hidden');
  await call('Emulation.setDeviceMetricsOverride',{width:430,height:740,deviceScaleFactor:2,mobile:true});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();await offscreen();
  await launch();await captureTrial('r78-temporal-mobile');
  const mobile=await state();
  assert.equal(mobile.ratio,1.7);
  assert(mobile.input<mobile.output);
  console.log(JSON.stringify({path:software?'WebGPU offscreen':'WebGPU',desktop,mobile,water,effects,errors}));
 }
 assert.deepEqual(errors,[]);
}finally{ws?.close();chrome?.kill();server.kill();}
