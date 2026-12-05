import assert from 'node:assert/strict';
import {fork,spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {measureTrial} from './qa-trial-benchmark.mjs';

const root=path.resolve(process.argv[2]??process.cwd());
const artifacts=path.resolve(process.env.HAISI_QA_OUTPUT??'output/r78');
const software=process.env.HAISI_QA_SOFTWARE==='1';
const temporalHigh=process.env.HAISI_QA_TEMPORAL_HIGH==='1';
const graphicsRevision=process.env.HAISI_QA_R81==='1';
const seaLighting=process.env.HAISI_QA_R83==='1';
const recovery=process.env.HAISI_QA_RENDERER_RECOVERY;
assert(!recovery||['slow-webgl','gpu-failure','gpu-core','gpu-emergency'].includes(recovery),'Unknown renderer recovery scenario');
const glOnly=process.env.HAISI_QA_WEBGL==='1';
const desktopTrial=process.env.HAISI_QA_PC_TRIAL==='1';
const benchmark=process.env.HAISI_QA_BENCHMARK==='1';
const temporalEngine=process.env.HAISI_QA_TEMPORAL_ENGINE??'pmndrs';
const expectedEngine=process.env.HAISI_QA_EXPECT_TEMPORAL_ENGINE??temporalEngine;
assert([temporalEngine,expectedEngine].every(engine=>['pmndrs','fsr2','fsr3'].includes(engine)),'Unknown temporal algorithm');
const attachedPort=process.env.HAISI_QA_CDP_PORT;
const testPort=Number(process.env.HAISI_QA_HTTP_PORT??0);
assert(!attachedPort||(benchmark&&!software&&/^\d{1,5}$/.test(attachedPort)&&Number(attachedPort)>0&&Number(attachedPort)<65536),
 'HAISI_QA_CDP_PORT requires benchmark mode and a local CDP port');
assert(Number.isInteger(testPort)&&testPort>=0&&testPort<65536,'Invalid HAISI_QA_HTTP_PORT');
assert(!attachedPort||testPort>0,'Set HAISI_QA_HTTP_PORT to the port forwarded to the test device');
await mkdir(artifacts,{recursive:true});
const linux=process.platform==='linux';
const chromePath=process.env.CHROME_PATH??(linux?'chromium':'C:/Program Files/Google/Chrome/Application/chrome.exe');
const browserFlags=linux?['--no-sandbox','--disable-dev-shm-usage']:[];
if(!desktopTrial||software)browserFlags.push('--enable-unsafe-webgpu','--enable-dawn-features=allow_unsafe_apis');
if(process.env.HAISI_QA_ANGLE)browserFlags.push('--use-angle='+process.env.HAISI_QA_ANGLE);
if(software)browserFlags.push('--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-watchdog');
if(software&&!glOnly)browserFlags.push('--use-webgpu-adapter=swiftshader');
if(software&&process.env.HAISI_QA_EXTENDED_LIMITS==='1')browserFlags.push('--disable-dawn-features=tiered_adapter_limits');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const profile=attachedPort?null:await mkdtemp(path.join(tmpdir(),'haisi-fsr-'));
const server=fork(path.join(root,'server.mjs'),[],{cwd:root,execArgv:[],windowsHide:true,
 env:{...process.env,HOST:'127.0.0.1',PORT:String(testPort),HAISI_PORTABLE:'1'},stdio:['ignore','ignore','inherit','ipc']});
let chrome,ws,attachedTab;
async function run(){
 const {port}=await new Promise((resolve,reject)=>{
  server.once('message',resolve);server.once('error',reject);
  server.once('exit',code=>reject(Error(`QA server stopped before startup (${code})`)));
 });
 let debugPort=Number(attachedPort);
 if(!attachedPort){
  chrome=spawn(chromePath,['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,
   '--no-first-run',...browserFlags,'about:blank'],
   {windowsHide:true,stdio:'ignore'});
  for(let i=0;i<100&&!debugPort;i++){
   try{debugPort=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);}catch{await pause(100);}
  }
 }
 assert(debugPort,'Chrome startup');
 const endpoint=`http://127.0.0.1:${debugPort}`;
 let tab;
 if(attachedPort){
  const response=await fetch(`${endpoint}/json/new?about:blank`,{method:'PUT'});
  assert(response.ok,`Could not open a dedicated benchmark tab (${response.status})`);
  tab=await response.json();
  attachedTab={endpoint,id:tab.id};
 }else{
  const tabs=await(await fetch(`${endpoint}/json/list`)).json();
  tab=tabs.find(t=>t.type==='page');
 }
 ws=new WebSocket(tab.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let sequence=0;
 const pending=new Map(),errors=[],rendererWarnings=[];
 const recordError=value=>{if(!errors.includes(value)&&errors.length<40)errors.push(value);};
 ws.onmessage=event=>{
  const msg=JSON.parse(event.data);
  if(msg.id){const job=pending.get(msg.id);if(!job)return;pending.delete(msg.id);clearTimeout(job.timer);msg.error?job.reject(msg.error):job.resolve(msg.result);}
  else if(msg.method==='Log.entryAdded'&&/feedback loop|GL_INVALID|WebGLProgram/.test(msg.params.entry.text))recordError(msg.params.entry.text);
  else if(msg.method==='Runtime.exceptionThrown')recordError(msg.params.exceptionDetails.exception?.description??msg.params.exceptionDetails.text);
  else if(msg.method==='Runtime.consoleAPICalled'&&msg.params.type==='error')recordError(msg.params.args.map(a=>a.value??a.description).join(' '));
  else if(msg.method==='Runtime.consoleAPICalled'&&msg.params.type==='warning'){
   const warning=msg.params.args.map(a=>a.value??a.description).join(' ');
   if(/^(WebGPU temporal sea trial|试航画质检测失败)/.test(warning)&&rendererWarnings.length<10)rendererWarnings.push(warning);
  }
 };
 const call=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'));},55000);
  pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
 });
 const evaluate=async expression=>{
  const info=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true}).catch(error=>{
   throw Error(`${error.message}\n${expression}`);
  });
  if(info.exceptionDetails)throw Error(info.exceptionDetails.exception?.description??info.exceptionDetails.text);
  return info.result.value;
 };
 const waitFor=async expression=>{
  const deadline=Date.now()+(software&&seaLighting?180000:90000);
  do{if(await evaluate(expression))return;await pause(100);}while(Date.now()<deadline);
  throw Error(`${expression} failed: ${JSON.stringify([...errors,...rendererWarnings])}`);
 };
 const goto=async pathname=>{
  const result=await call('Page.navigate',{url:`http://127.0.0.1:${port}${pathname}`});
  assert(!result.errorText,result.errorText);
 };
 const shot=async name=>writeFile(path.join(artifacts,`${name}.jpg`),
  Buffer.from((await call('Page.captureScreenshot',{format:'jpeg',quality:85})).data,'base64'));
 const grab=()=>evaluate(`(async()=>{const {ShipWorld}=await import('./game/world.js');const animate=ShipWorld.prototype.animate;
  await new Promise(resolve=>{ShipWorld.prototype.animate=function(t){ShipWorld.prototype.animate=animate;window.qaWorld=this;resolve();return animate.call(this,t)}});return true})()`);
 const changeSetting=(name,value)=>evaluate(`(()=>{
  document.querySelector('#game-menu-open').click();
  document.querySelector('[data-menu-tab=settings]').click();
  const input=document.querySelector('[name='+${JSON.stringify(name)}+']');
  if(input.type==='checkbox')input.checked=${JSON.stringify(value)};
  else input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('change',{bubbles:true}));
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
    renderer.setOutputRenderTarget(target);
    try{present.call(this);}finally{renderer.setOutputRenderTarget(null);}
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
 const probeLighting=async temporal=>{
  const lighting=[];
  for(const [name,sun,view] of [['noon','noon','perspective'],['golden','golden','perspective'],['backlit','golden','sun']]){
   await changeSetting('sun',sun);
   const mark=temporal?'qaWorld.temporalTrial.last':'qaWorld.renderAt';
   const last=await evaluate(`(()=>{qaWorld.cameraView(${JSON.stringify(view)});return ${mark};})()`);
   await waitFor(`${mark}>${last}${temporal?` && qaWorld.temporalTrial.view===${JSON.stringify(view)}`:''}`);
   const light=await evaluate('({elevation:qaWorld.sunElevation,gl:qaWorld.renderer.toneMappingExposure,gpu:qaWorld.temporalTrial?.renderer.toneMappingExposure,fill:qaWorld.waterFill.visible})');
   if(temporal)assert.equal(light.gl,light.gpu);
   assert(light.fill);
   lighting.push({name,...light});
   await (temporal?captureTrial:shot)('r80-'+name);
  }
  assert(lighting[0].elevation>lighting[1].elevation && lighting[0].gl<lighting[1].gl);
  await evaluate("qaWorld.cameraView('perspective')");
  return lighting;
 };
 const installLantern=()=>evaluate(`(()=>{
  const mast=qaWorld.design.parts.find(part=>part.type==='mast');
  qaWorld.events.place('lantern',[mast.position[0],2.55,mast.position[2]],false,mast.id);
  const toggle=document.querySelector('#part-lamp');
  toggle.click();
  if(qaWorld.design.parts.at(-1).lightOn!==false)return false;
  toggle.click();
  const lamp=qaWorld.design.parts.at(-1);
  return lamp.lightOn===true&&qaWorld.design.bonds.some(bond=>bond.b===lamp.id);
 })()`);
 const probeNight=async temporal=>{
  await evaluate("document.querySelector('#trial-night').click()");
  await waitFor(temporal?'qaWorld.night && qaWorld.temporalTrial.night && qaWorld.temporalTrial.lamps.length===1':
                          'qaWorld.night && qaWorld.activeBoatLights.length===1');
  await evaluate("qaWorld.cameraView('sun')");
  await waitFor(temporal?'qaWorld.temporalTrial.view==="sun"':'qaWorld.view==="sun"');
  await (temporal?captureTrial:shot)('r81-night-lantern');
  const light=await evaluate('qaWorld.activeBoatLights[0].intensity');
  assert(light>0);
  await evaluate("document.querySelector('#trial-lights').click()");
  await waitFor(temporal?'qaWorld.activeBoatLights.length===0 && qaWorld.temporalTrial.lamps.length===0':'qaWorld.activeBoatLights.length===0');
  assert.equal(await evaluate('qaWorld.water.shared.waterLamp.value.w'),0);
  await evaluate("document.querySelector('#trial-lights').click();document.querySelector('#trial-night').click()");
  await waitFor('!qaWorld.night');
 };
 const probeTransmission=()=>evaluate(`(async()=>{
  const T=await import('/vendor/webgpu/three.webgpu.js');
  const {uniform}=await import('/vendor/webgpu/three.tsl.js');
  const {TemporalReflections}=await import('/game/temporal-reflections.js');
  const t=qaWorld.temporalTrial;
  const scene=new T.Scene();
  const ocean=new T.Mesh(new T.PlaneGeometry(30,30,12,12).rotateX(-Math.PI/2),new T.MeshBasicNodeMaterial());
  const sample=new T.Mesh(new T.BoxGeometry(10,.7,10),new T.MeshBasicNodeMaterial({color:0xffdc92}));
  sample.position.y=-1.3;
  scene.add(sample);
  const camera=new T.PerspectiveCamera(42,1,.15,200);
  camera.position.set(8,7,11);
  camera.lookAt(sample.position);
  const trial={renderer:t.renderer,world:t.world,pass:t.pass,ocean,scene,camera,
   sky:new T.Object3D(),spray:{spray:new T.Object3D()},caps:new Map(),
   boundaries:{...t.boundaries,reflection:{enabled:uniform(false),transform:uniform(new T.Matrix4())},
    refraction:{enabled:uniform(true)}}};
  const optics=new TemporalReflections(trial);
  const draft=qaWorld.draftViewOpen;
  qaWorld.draftViewOpen=true;
  try{
   await t.framePending;
   optics.render(trial);
   const target=optics.transmitted;
   const data=await t.renderer.readRenderTargetPixelsAsync(target,0,0,target.width,target.height);
   let count=0;
   for(let i=3;i<data.length;i+=4)if(data[i]>0)count++;
   return count;
  }finally{
   qaWorld.draftViewOpen=draft;
   optics.dispose();ocean.geometry.dispose();ocean.material.dispose();sample.geometry.dispose();sample.material.dispose();
  }
 })()`);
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
 const launchFFT=()=>evaluate(`document.querySelector('#launch').click();document.querySelector('#launch-wind').value='23';document.querySelector('#launch-model').value='spectrum';document.querySelector('#confirm-launch').click();`);
 await call('Runtime.enable');await call('Page.enable');await call('Log.enable');
 if(process.env.HAISI_QA_LIGHTHOUSE_NODES==='1'){
  await goto('/home.html');await waitFor('location.pathname==="/home.html" && document.readyState==="complete"');
  const radiance=await evaluate(`(async()=>{
   const T=await import('/vendor/webgpu/three.webgpu.js');
   const {waterMaterial}=await import('/game/temporal-water.js');
   const renderer=new T.WebGPURenderer({forceWebGL:true});await renderer.init();
   const spot=new T.SpotLight('#ffe2bb',1100,50,.32,.3,2);
   spot.position.set(0,5,0);spot.target.position.set(0,0,12);
   spot.castShadow=true;spot.shadow.mapSize.setScalar(256);spot.shadow.camera.near=.2;
   const {water,field,reflection}=waterMaterial([spot]);
   const plane=new T.PlaneGeometry(15,18,4,4).rotateX(-Math.PI/2);
   plane.setAttribute('previousHeight',new T.Float32BufferAttribute(new Float32Array(25),1));
   const sea=new T.Mesh(plane,water);sea.position.z=12;sea.receiveShadow=true;
   const camera=new T.PerspectiveCamera(42,1,.12,100);
   camera.position.set(0,4,24);camera.lookAt(0,0,12);
   const blocker=new T.Mesh(new T.BoxGeometry(1.5,3,1.5),new T.MeshStandardMaterial({color:'#6f7678'}));
   blocker.position.set(0,1.5,9);
   const scene=new T.Scene();scene.add(sea,spot,spot.target,blocker);
   const target=new T.RenderTarget(64,64);renderer.shadowMap.enabled=true;
   const read=async()=>{
    renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(null);
    const data=await renderer.readRenderTargetPixelsAsync(target,0,0,64,64);
    return data.reduce((sum,value,index)=>sum+(index%4===3?0:value),0);
   };
   try{
    const lit=await read();blocker.castShadow=true;
    const shaded=await read();spot.intensity=0;
    return {lit,shaded,dark:await read()};
   }finally{
    spot.dispose();target.dispose();water.dispose();plane.dispose();field.atlas.value.dispose();
    blocker.geometry.dispose();blocker.material.dispose();
    reflection.emptyReflection.dispose();renderer.dispose();
   }
  })()`);
  console.log(JSON.stringify({radiance,errors}));
  assert(radiance.lit>radiance.dark+500&&radiance.lit>radiance.shaded+500);
  assert.deepEqual(errors,[]);
  return;
 }
 if(process.env.HAISI_QA_LIGHTHOUSE==='1'){
  await call('Emulation.setDeviceMetricsOverride',{width:software?640:1280,height:software?480:800,deviceScaleFactor:1,mobile:false});
  await goto('/home.html');await waitFor('location.pathname==="/home.html" && document.readyState==="complete"');
  await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({graphics:'low',timeOfDay:'night-sea',colorGrade:'aces',oceanModel:'classic',temporalTrial:${!glOnly},upscale:${JSON.stringify(glOnly?'off':'balanced')}}))`);
  await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();
  await evaluate("document.querySelector('#launch').click();document.querySelector('#confirm-launch').click()");
  await waitFor('!!document.querySelector("#throttle") || document.querySelector("#notice").textContent.startsWith("无法启动试航")');
  assert(await evaluate('!!document.querySelector("#throttle")'),JSON.stringify({notice:await evaluate('document.querySelector("#notice").textContent'),errors,rendererWarnings}));
  if(!glOnly)await waitFor('qaWorld.temporalTrial?.last && !qaWorld.temporalTrial.canvas.hidden');
  await evaluate(`(()=>{
   const w=qaWorld,[tower]=w.lighthouses;
   w.trial.paused=true;
   w.camera.position.set(115,18,34);
   w.controls.target.set(105,12,-8);w.controls.update();
   for(const item of w.lighthouses)item.speed=0;
   tower.rotor.rotation.y=.25;
  })()`);
  await pause(1500);
  await shot(glOnly?'lighthouse-webgl':'lighthouse-webgpu');
  const geometry=await evaluate(`(async()=>{
   const w=qaWorld,[tower]=w.lighthouses;
   let glass=0,casters=0;
   tower.root.traverse(o=>{if(o.isMesh&&o.material.isMeshPhysicalMaterial&&!o.castShadow)glass++;if(o.isMesh&&o.castShadow)casters++;});
   const before=tower.rotor.rotation.y;tower.speed=.19;tower.update(.5);
   const delta=tower.rotor.rotation.y-before;tower.speed=0;
   const {Lighthouse}=await import('/game/lighthouse.js');
   const temporary=new Lighthouse();w.scene.add(temporary.root);
   let releases=0;
   temporary.detail.addEventListener('dispose',()=>releases++);
   temporary.root.children.find(o=>o.isMesh).geometry.addEventListener('dispose',()=>releases++);
   temporary.dispose();temporary.dispose();
   return {glass,casters,delta,root:tower.root.position.toArray(),shadow:tower.spot.shadow.mapSize.x,
    gpu:!!w.temporalTrial?.last,cleaned:releases===2&&temporary.root.parent===null};
  })()`);
  assert(geometry.cleaned&&geometry.glass>=4&&geometry.casters>50&&Math.abs(geometry.delta-.095)<1e-8);
  assert.deepEqual(geometry.root,[105,4,-8]);
  assert.equal(geometry.shadow,2048);
  if(glOnly){
   const pixels=await evaluate(`(async()=>{
    const T=await import('three'),w=qaWorld,[tower]=w.lighthouses;
    const {renderer,camera,scene,water}=w;
    w.draftViewOpen=true;
    for(const t of w.lighthouses.slice(1))t.setNight(false);
    tower.rotor.rotation.y=0;
    camera.position.set(106,7,130);camera.lookAt(105,0,69);camera.aspect=1.6;camera.updateProjectionMatrix();
    const block=new T.Mesh(new T.BoxGeometry(2,5,3),new T.MeshStandardMaterial({color:'#aeb7bb',roughness:.24,metalness:.27}));
    block.position.set(105,2.5,69);block.castShadow=block.receiveShadow=true;
    scene.add(block);
    const target=new T.WebGLRenderTarget(640,400),size=new T.Vector2(target.width,target.height);
    const read=()=>{
     water.render(target,size);
     const pixels=new Uint8Array(640*400*4);
     renderer.readRenderTargetPixels(target,0,0,640,400,pixels);
     return pixels;
    };
    try{
     tower.spot.intensity=0;tower.spot.castShadow=false;
     const dark=read();tower.spot.intensity=tower.intensity;
     const lit=read();tower.spot.castShadow=true;
     const shadow=read();tower.rotor.rotation.y=Math.PI;tower.spot.castShadow=false;
     const turned=read();tower.rotor.rotation.y=0;
     const brightness=(data,i)=>data[i]+data[i+1]+data[i+2];
     const sample=(x,y,z)=>new T.Vector3(x,y,z).project(camera);
     const region=(point,radius,match)=>{
      const cx=Math.round((point.x*.5+.5)*640),cy=Math.round((point.y*.5+.5)*400);
      let hits=0,largest=0;
      for(let y=Math.max(0,cy-radius);y<Math.min(400,cy+radius);y++)for(let x=Math.max(0,cx-radius);x<Math.min(640,cx+radius);x++){
       const change=match((y*640+x)*4);largest=Math.max(largest,change);if(change>8)hits++;
      }
      return {hits,largest};
     };
     const surface=region(sample(107,0,83),24,i=>brightness(lit,i)-brightness(dark,i));
     const occlusion=region(sample(105,0,81),30,i=>brightness(lit,i)-brightness(shadow,i));
     const swept=region(sample(107,0,83),24,i=>brightness(lit,i)-brightness(turned,i));
     camera.position.set(119,9,47);camera.lookAt(105,2.5,69);
     tower.spot.castShadow=false;
     const facing=read();tower.spot.intensity=0;
     const unlit=read();
     const pbr=region(sample(105,2.5,67.5),8,i=>brightness(facing,i)-brightness(unlit,i));
     return {surface,pbr,shadow:occlusion,sweep:swept,shadowMap:!!tower.spot.shadow.map,lost:w.isWebGLLost()};
    }finally{
     renderer.setRenderTarget(null);target.dispose();block.removeFromParent();block.geometry.dispose();block.material.dispose();
    }
   })()`);
   console.log(JSON.stringify({geometry,pixels,errors,rendererWarnings}));
   assert(!pixels.lost&&pixels.shadowMap&&pixels.surface.hits>30&&pixels.pbr.hits>30&&pixels.shadow.hits>12&&pixels.sweep.hits>30);
   await goto('/navigation.html');
   await waitFor('location.pathname==="/navigation.html" && !document.querySelector("#nav-loading")');await grab();
   await evaluate("if(!qaWorld.night)document.querySelector('#nav-night').click()");
   await waitFor('qaWorld.night && qaWorld.lighthouses.length===3 && qaWorld.lighthouses[0].spot.visible');
   assert.deepEqual(await evaluate('qaWorld.lighthouses.map(tower=>tower.root.position.toArray())'),[[0,4.7,0],[21,0,-5],[5,0,24]]);
  }else console.log(JSON.stringify({geometry,errors,rendererWarnings}));
  assert.deepEqual(errors,[]);
  assert.deepEqual(rendererWarnings,[]);
  return;
 }
 if(process.env.HAISI_QA_STORAGE_TERRAIN==='1'){
  await call('Emulation.setDeviceMetricsOverride',{width:450,height:400,deviceScaleFactor:1,mobile:false});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
   const WorkerBeforeFailure=window.Worker;
   window.Worker=class extends WorkerBeforeFailure {
    constructor(url,options){
     if(String(url).endsWith('/terrain-worker.js'))throw new Error('QA terrain worker unavailable');
     super(url,options);
    }
   };
   indexedDB.open=()=>{
    const request={};
    queueMicrotask(()=>request.onblocked());
    return request;
   };
  `});
  await goto('/?play=1&qa=1');
  await waitFor('!document.querySelector("#loading")');
  await grab();
  assert.equal(await evaluate('qaWorld.terrain.stats.error'),'QA terrain worker unavailable');
  assert.equal(await evaluate('qaWorld.terrain.stats.pending'),0);
  assert.match(await evaluate('document.querySelector("#save-state").textContent'),/存档暂不可写/);
  await evaluate(`(()=>{
   const input=document.querySelector('#design-name');
   input.value='QA blocked storage';
   input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await waitFor('document.querySelector("#save-state").textContent.includes("保存失败")');
  assert.equal(await evaluate('localStorage.getItem("haisi-sandbox-v2-qa")'),null);
  await launchFFT();
  await waitFor('!!document.querySelector("#throttle") && qaWorld.trial?.time>.035');
  assert.deepEqual(errors,[]);
  console.log('Boat editing and sea trial work when IndexedDB is blocked and the terrain worker cannot start.');
  return;
 }
 if(desktopTrial){
  const preset=process.env.HAISI_QA_PC_PRESET??'auto';
  const gpuFirst=process.env.HAISI_QA_PC_GPU==='1';
  const unresponsiveFence=process.env.HAISI_QA_PC_FENCE==='1';
  const webglOnly=process.env.HAISI_QA_PC_DISABLE_WEBGPU==='1';
  await call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await goto('/home.html');
  await waitFor('location.pathname==="/home.html" && document.readyState==="complete"');
  if(preset!=='auto')await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({graphics:${JSON.stringify(preset)}}))`);
  await goto('/?play=1&qa=1');
  await waitFor('location.search.includes("play=1") && !!document.querySelector("#game-menu-open") && !document.querySelector("#loading")');
  await grab();
  if(gpuFirst){
   await evaluate("document.querySelector('#game-menu-open').click();document.querySelector('[data-menu-tab=settings]').click()");
   await waitFor('document.querySelector("[name=temporalTrial]").disabled===false');
   await waitFor(`!document.querySelector('[name=temporalEngine] option[value=${temporalEngine}]').disabled`);
   await evaluate(`(()=>{
    const form=document.querySelector('.game-settings');
    const select=(key,value)=>{const input=form.elements[key];if(input.type==='checkbox')input.checked=value;else input.value=value;
      input.dispatchEvent(new Event('change',{bubbles:true}));};
    select('temporalTrial',true);select('temporalEngine',${JSON.stringify(temporalEngine)});select('upscale','nativeAA');
    if(form.elements.upscale.value!=='nativeAA'||form.elements.temporalEngine.value!==${JSON.stringify(temporalEngine)})throw Error('requested native WebGPU settings were rejected');
    document.querySelector('[data-menu-action=resume]').click();
   })()`);
  }
  if(webglOnly)await evaluate(`Object.defineProperty(navigator,'gpu',{value:undefined})`);
  await evaluate(`(()=>{
   const check=qaWorld.checkWebGLFrame,render=qaWorld.renderWebGL;
   window.pcTrialFrames=0;
   qaWorld.checkWebGLFrame=function(){
    window.pcTrialFirstProfile??={level:this.graphics.level,scale:this.renderer.getPixelRatio()};
    return check.call(this);
   };
   qaWorld.renderWebGL=function(){
    render.call(this);
    if(this.trial&&!this.isWebGLLost()&&this.renderer.info.render.calls>0)pcTrialFrames++;
   };
  })()`);
  if(unresponsiveFence)await evaluate(`(()=>{
   const gl=qaWorld.renderer.getContext(),wait=gl.clientWaitSync.bind(gl);
   gl.clientWaitSync=(...args)=>{
    if(qaWorld.checkingTrialGraphics)return gl.TIMEOUT_EXPIRED;
    return wait(...args);
   };
  })()`);
  const begin=Date.now();
  await evaluate("document.querySelector('#mode-sail').click()");
  await waitFor('document.querySelector("#confirm-launch")?.closest("dialog")?.open');
  await evaluate("document.querySelector('#confirm-launch').click()");
  await waitFor('Boolean(document.body.classList.contains("sea-mode") && document.querySelector("#throttle")) || document.querySelector("#notice").textContent.startsWith("无法启动试航")');
  const outcome=await evaluate(`({
   launched:Boolean(document.querySelector('#throttle')),
   notice:document.querySelector('#notice').textContent,
   lost:qaWorld.renderer.getContext().isContextLost(),
   backend:qaWorld.temporalTrial?.canvas.hidden===false?'webgpu':'webgl',
   level:qaWorld.graphics.level, scale:qaWorld.graphics.scale,
   viewport:[innerWidth,innerHeight],firstProfile:window.pcTrialFirstProfile,
   renderer:(()=>{const gl=qaWorld.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);})()
  })`);
  console.log(JSON.stringify({preset,unresponsiveFence,webglOnly,elapsed:Date.now()-begin,outcome,errors,rendererWarnings}));
  assert(outcome.launched,outcome.notice);
  if(gpuFirst){
   assert.equal(outcome.backend,'webgpu');
   assert.equal(outcome.firstProfile,undefined,'WebGL must not draw a trial frame before the chosen WebGPU backend');
   await waitFor('qaWorld.temporalTrial?.completedFrameCount>=3');
   const gpu=await evaluate(`({engine:qaWorld.temporalTrial.engine,ratio:qaWorld.temporalTrial.ratio,
    frames:qaWorld.temporalTrial.completedFrameCount,backend:qaWorld.temporalTrial.renderer.backend.isWebGPUBackend})`);
   assert.equal(gpu.engine,temporalEngine);
   assert.equal(gpu.ratio,1);
   assert(gpu.backend);
   console.log(JSON.stringify({gpu}));
   if(process.env.HAISI_QA_PC_RELAUNCH==='1'){
    await evaluate('window.firstTrial=qaWorld.trial; window.firstGPU=qaWorld.temporalTrial; document.querySelector("#restart-sea").click()');
    await waitFor('Boolean(document.querySelector("#confirm-launch")?.closest("dialog")?.open)');
    const restart=Date.now();
    await evaluate(`document.querySelector('#launch-model').value='spectrum';document.querySelector('#launch-wind').value='23';document.querySelector('#confirm-launch').click()`);
    await waitFor('Boolean(qaWorld.trial!==firstTrial && document.querySelector("#throttle") && qaWorld.temporalTrial?.canvas.hidden===false && qaWorld.trial?.time>.1) || document.querySelector("#notice").textContent.startsWith("无法启动试航")');
    const reentered=await evaluate(`(()=>{
      const t=qaWorld.temporalTrial,positions=t?.ocean.geometry.attributes.position;
      let midSwell=0;
      if(positions)for(let i=0;i<positions.count;i++){
       const distance=Math.hypot(positions.getX(i),positions.getZ(i));
       if(distance>=80&&distance<=125)midSwell=Math.max(midSwell,Math.abs(positions.getY(i)));
      }
      return {gpu:t?.canvas.hidden===false,reused:t===firstGPU,midSwell,fft:qaWorld.trial?.environment.oceanModel,
       count:document.querySelectorAll('.temporal-trial-canvas').length,notice:document.querySelector('#notice').textContent};
    })()`);
    console.log(JSON.stringify({reentered,ms:Date.now()-restart,errors,rendererWarnings}));
    assert(reentered.gpu&&reentered.reused&&reentered.count===1&&reentered.fft==='spectrum'&&reentered.midSwell>.03,
      JSON.stringify(reentered));
    const farSlopes=await evaluate(`(async()=>{
      const T=await import('/vendor/webgpu/three.webgpu.js');
      const {waterMaterial}=await import('/game/temporal-water.js');
      const {spectralFrame}=await import('/game/spectral-ocean.js');
      const world=qaWorld,pass=world.temporalTrial,renderer=pass.renderer;
      world.draftViewOpen=true;
      await pass.framePending;
      const boundary=waterMaterial(),geometry=new T.PlaneGeometry(64,64).rotateX(-Math.PI/2);
      geometry.setAttribute('previousHeight',new T.Float32BufferAttribute(new Float32Array(4),1));
      const mesh=new T.Mesh(geometry,boundary.water);mesh.position.set(220,0,180);
      const scene=new T.Scene();scene.add(mesh);
      const camera=new T.PerspectiveCamera(35,1,.1,1000);
      camera.position.set(186,19,239);camera.lookAt(220,0,180);
      const target=new T.RenderTarget(96,96);
      const read=async frame=>{
       boundary.updateSpectrum(frame);renderer.setRenderTarget(target);
       try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
       return renderer.readRenderTargetPixelsAsync(target,0,0,96,96);
      };
      try{
       const env=world.trial.environment,flat=await read(null),first=await read(spectralFrame(env,0)),later=await read(spectralFrame(env,.9));
       const different=(a,b)=>Array.from({length:a.length/4},(_,i)=>i*4).filter(i=>
        Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>4).length;
       return {fftPixels:different(flat,first),animatedPixels:different(first,later)};
      }finally{
       boundary.water.dispose();boundary.field.atlas.value.dispose();boundary.reflection.emptyReflection.dispose();
       target.dispose();geometry.dispose();world.draftViewOpen=false;
      }
    })()`);
    assert(farSlopes.fftPixels>20&&farSlopes.animatedPixels>20,JSON.stringify(farSlopes));
    console.log(JSON.stringify({farSlopes,metersFromOrigin:[220,180]}));
    if(process.env.HAISI_QA_PC_RELOAD==='1'){
     const origin=await evaluate('performance.timeOrigin');
     await call('Page.reload');
     await waitFor(`performance.timeOrigin>${origin} && !!document.querySelector('#game-menu-open') && !document.querySelector('#loading')`);
     await grab();
     const startReload=Date.now();
     await evaluate("document.querySelector('#launch').click();document.querySelector('#confirm-launch').click()");
     await waitFor('Boolean(qaWorld.temporalTrial?.canvas.hidden===false && qaWorld.trial?.time>.1 && document.querySelector("#throttle")) || document.querySelector("#notice").textContent.startsWith("无法启动试航")');
     const reload=await evaluate(`({engine:qaWorld.temporalTrial?.engine,fft:qaWorld.trial?.environment.oceanModel,
      live:qaWorld.temporalTrial?.canvas.hidden===false,notice:document.querySelector('#notice').textContent})`);
     assert(reload.live&&reload.engine===temporalEngine&&reload.fft==='spectrum',JSON.stringify(reload));
     console.log(JSON.stringify({reload,ms:Date.now()-startReload}));
    }
   }
   if(process.env.HAISI_QA_PC_GPU_NIGHT==='1'){
    await evaluate("document.querySelector('#trial-night').click()");
    await waitFor(`qaWorld.temporalTrial?.night && !qaWorld.temporalTrial.canvas.hidden && Boolean(qaWorld.temporalTrial.lighthouseLights[0].spot.shadow.map) && qaWorld.temporalTrial.completedFrameCount>${gpu.frames}`);
    assert(await evaluate('qaWorld.temporalTrial.lighthouseLights.every(({spot})=>spot.visible)'));
    await shot('pc-webgpu-night');
   }
  }else if(preset==='auto'&&outcome.firstProfile)assert.deepEqual(outcome.firstProfile,{level:'low',scale:.5},'the initial quality must reach the renderer through the workshop controls');
  await waitFor('qaWorld.trial?.time>.1');
  if(webglOnly){
   assert.equal(outcome.backend,'webgl');
   await waitFor('pcTrialFrames>2 && !qaWorld.isWebGLLost()');
  }
  if(process.env.HAISI_QA_PC_SCREENSHOT==='1')await shot('pc-trial');
  console.log('The launch button entered sea mode and simulation time advanced.');
  assert.deepEqual(errors,[]);
  return;
 }
 if(process.env.HAISI_QA_CONTEXT_LOSS==='1'){
  await call('Emulation.setDeviceMetricsOverride',{width:420,height:380,deviceScaleFactor:1,mobile:false});
  await goto('/home.html');await waitFor('location.pathname==="/home.html" && document.readyState==="complete"');
  const preset=process.env.HAISI_QA_CONTEXT_PRESET??'low';
  const activeLoss=process.env.HAISI_QA_CONTEXT_ACTIVE==='1';
  await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({graphics:${JSON.stringify(preset)},fps:30}));`);
  await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();
  if(activeLoss){
   await launchFFT();
   await waitFor('!!document.querySelector("#throttle") && qaWorld.trial?.time>.05');
  }
  await evaluate(`(()=>{
   const draw=qaWorld.checkWebGLFrame;
   const extension=qaWorld.renderer.getContext().getExtension('WEBGL_lose_context');
   if(!extension)throw new Error('WEBGL_lose_context unavailable');
   const lose=()=>{
    qaWorld.renderer.domElement.addEventListener('webglcontextlost',()=>{
     window.qaLossObserved=true;
     setTimeout(()=>extension.restoreContext(),400);
    },{once:true});
    extension.loseContext();
   };
   if(${activeLoss}){
    window.qaTrialBeforeLoss=qaWorld.trial;
    lose();
   }else qaWorld.checkWebGLFrame=function(){
    this.checkWebGLFrame=draw;
    lose();
    return draw.call(this);
   };
  })()`);
  if(!activeLoss)await launchFFT();
  await waitFor('window.qaLossObserved && !!document.querySelector("#throttle") && qaWorld.trial?.time>.05');
  await waitFor('qaWorld.recoveryStatus.hidden && qaWorld.graphics.scale===.5');
  assert(await evaluate('!qaWorld.renderer.getContext().isContextLost() && qaWorld.renderer.info.render.calls>0'));
  if(activeLoss)assert(await evaluate('qaWorld.trial===window.qaTrialBeforeLoss'));
  await shot('trial-context-restored');
  console.log(JSON.stringify({preset,activeLoss,restored:true}));
  return;
 }
 if(recovery){
  await call('Emulation.setDeviceMetricsOverride',{width:400,height:370,deviceScaleFactor:1,mobile:false});
  await goto('/home.html');await waitFor('location.pathname==="/home.html" && document.readyState==="complete"');
  await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({
    graphics:'low',scale:.5,waterEffects:'low',fps:30,effects:false,upscale:${JSON.stringify(recovery==='slow-webgl'?'off':'balanced')},
    temporalTrial:${recovery!=='slow-webgl'&&recovery!=='gpu-emergency'},temporalEngine:'pmndrs'
  }))`);
  await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();await offscreen();
  if(recovery==='gpu-core'||recovery==='gpu-emergency'){
   assert(await evaluate('(async()=>Boolean(await navigator.gpu.requestAdapter()))()'));
  }
  if(recovery==='gpu-emergency'){
   await evaluate(`(()=>{
    const render=qaWorld.renderWebGL;
    qaWorld.renderWebGL=function(){
     if(this.checkingTrialGraphics)throw new Error('QA simulated WebGL scene failure');
     return render.call(this);
    };
   })()`);
  }else if(recovery==='gpu-core'){
   // A browser can expose a functional core adapter while rejecting the
   // compatibility profile the vendored Three.js would request by default.
   await evaluate(`(()=>{
    const gpu=navigator.gpu,request=gpu.requestAdapter.bind(gpu);
    gpu.requestAdapter=options=>options?.featureLevel==='compatibility'?Promise.resolve(null):request(options);
   })()`);
  }else await evaluate(`(()=>{
   const render=qaWorld.renderWebGL;
   qaWorld.renderWebGL=function(){
    if(this.checkingTrialGraphics){
     const finish=performance.now()+66;
     while(performance.now()<finish){}
     window.qaSlowWebGL=(window.qaSlowWebGL??0)+1;
    }
    return render.call(this);
   };
   if(${recovery==='gpu-failure'}){
    qaWorld.createTemporalTrial=async engine=>{
     window.qaRejectedEngine=engine;
     throw new Error('QA simulated WebGPU device initialization failure');
    };
   }
  })()`);
  await launchFFT();
  const failure='document.querySelector("#notice").textContent.includes("无法启动试航")';
  await waitFor(`!!document.querySelector("#throttle") || ${failure}`);
  const status=await evaluate(`({
    launched:Boolean(document.querySelector("#throttle")),
    notice:document.querySelector("#notice").textContent,
    level:qaWorld.graphics.level,scale:qaWorld.graphics.scale,
    initialized:qaWorld.temporalTrial?.engine??null,webgpuVisible:qaWorld.temporalTrial?.canvas.hidden===false,
    slowDraws:window.qaSlowWebGL??0,rejectedEngine:window.qaRejectedEngine??null
  })`);
  assert(status.launched,JSON.stringify({scenario:recovery,...status,errors,rendererWarnings}));
  if(recovery==='gpu-core'||recovery==='gpu-emergency'){
   await waitFor('qaWorld.temporalTrial?.engine==="pmndrs" && !qaWorld.temporalTrial.canvas.hidden');
   await captureTrial('renderer-recovery-gpu');
  }else{
   assert.equal(status.level,'low');
   assert.equal(status.scale,.5);
   assert(!status.webgpuVisible);
   assert(status.slowDraws>0,'must exercise slow WebGL preflight');
   if(recovery==='gpu-failure'){
    await waitFor('window.qaRejectedEngine==="pmndrs" && qaWorld.unavailableTemporalEngines?.has("pmndrs")');
    await evaluate("document.querySelector('#game-menu-open').click();document.querySelector('[data-menu-tab=settings]').click()");
    assert.match(await evaluate("document.querySelector('[data-temporal-help]').textContent"),/本次使用 WebGL/);
    await evaluate("document.querySelector('[data-menu-action=resume]').click()");
   }
  }
  await waitFor('qaWorld.trial?.time>.035');
  const finalState=await evaluate(`({
   engine:qaWorld.temporalTrial?.engine??null,
   webgpuVisible:qaWorld.temporalTrial?.canvas.hidden===false,
   trialTime:qaWorld.trial.time
  })`);
  console.log(JSON.stringify({scenario:recovery,...status,...finalState,errors,rendererWarnings}));
  assert.deepEqual(errors,[]);
  return;
 }
 if(benchmark){
  if(!attachedPort){
   await call('Emulation.setDeviceMetricsOverride',{width:430,height:740,deviceScaleFactor:2,mobile:true});
   await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  }
  const runs=[];
  for(const [name,upscale,temporalTrial] of [['native','off',false],['fsr1','balanced',false],['temporal','balanced',true]]){
   if(temporalTrial&&glOnly)continue;
   await goto('/home.html');
   await waitFor(`location.pathname==='/home.html' && document.readyState==='complete'`);
   await evaluate(`localStorage.setItem('haisi-settings-v1',${JSON.stringify(JSON.stringify({graphics:'low',waterEffects:'high',fps:60,upscale,temporalTrial,temporalEngine,temporalHigh}))});`);
   await goto('/?play=1&qa=1');
   await waitFor('!!document.querySelector("#launch") && !document.querySelector("#loading")');
   await grab();await offscreen();
   await launchFFT();
   await waitFor('qaWorld.trial?.environment.oceanModel==="spectrum"');
   if(temporalTrial)await waitFor('!navigator.gpu || qaWorld.unavailableTemporalEngines?.has("pmndrs") || (qaWorld.temporalTrial && !qaWorld.temporalTrial.canvas.hidden)');
   // Warm up after the requested renderer has initialized. Use the real phone
   // screen and regular animation loop without changing its refresh rate.
   await pause(3000);
   const active=await evaluate(`qaWorld.temporalTrial && !qaWorld.temporalTrial.canvas.hidden?'webgpu':qaWorld.upscaler.input&&qaWorld.upscaler.spatial?'fsr1':'native'`);
   const measurement=await evaluate(`(${measureTrial.toString()})(10000)`);
   const actualEngine=active==='webgpu'?await evaluate('qaWorld.temporalTrial?.engine'):null;
   runs.push({requested:name,active,engine:actualEngine,...measurement});
  }
  const browser=await evaluate(`({userAgent:navigator.userAgent,screen:[screen.width,screen.height],
   devicePixelRatio,secureContext:isSecureContext,webgpuExposed:!!navigator.gpu})`);
  const report={source:attachedPort?'attached-browser':software?'software-emulation':'desktop-mobile-emulation',
   browser,configuration:{wind:23,ocean:'spectrum',quality:'low',waterEffects:'high',fpsLimit:60,warmupMs:3000,temporalEngine},runs,errors};
  await writeFile(path.join(artifacts,'trial-benchmark.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
  assert(runs.every(run=>run.visible&&run.stableSize&&run.animationFrameMs.count>0),
   'Keep the benchmark tab in the foreground and keep the device orientation fixed');
  for(const run of runs){
   const backend=run.active==='webgpu'?'webgpu':'webgl';
   const otherBackend=backend==='webgpu'?'webgl':'webgpu';
   assert(run.frames[backend].count>0&&!run.frames[otherBackend].count,
    `The ${run.requested} run did not stay on ${run.active}`);
  }
  assert.deepEqual(errors,[]);
  return;
 }
 await call('Emulation.setDeviceMetricsOverride',{width:software?(seaLighting?450:540):1090,height:software?(seaLighting?400:500):720,deviceScaleFactor:1,mobile:false});
 if((graphicsRevision||seaLighting)&&glOnly)
  await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(navigator,'gpu',{value:undefined});"});
 await goto('/home.html');await waitFor('document.readyState==="complete"');
 await evaluate(`localStorage.setItem('haisi-settings-v1',JSON.stringify({graphics:'low',waterEffects:'high',fps:30,upscale:${JSON.stringify(seaLighting&&!glOnly?'nativeAA':'balanced')},temporalTrial:${!glOnly},temporalEngine:${JSON.stringify(temporalEngine)},temporalHigh:${temporalHigh},diffuseBounce:${glOnly&&!seaLighting},refraction:${JSON.stringify(seaLighting?'on':'auto')},materialDetail:${JSON.stringify(seaLighting?'hd':'auto')},shafts:${JSON.stringify(seaLighting?'on':'auto')},seaMist:${JSON.stringify(seaLighting?'on':'auto')}}));`);
 await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();await offscreen();
 if(graphicsRevision)assert(await installLantern(),'lantern is placeable and its switch updates the blueprint');
 const launch=async()=>{
  await launchFFT();
  await waitFor('!!document.querySelector("#throttle") || document.querySelector("#notice").textContent.startsWith("无法启动试航")');
  assert(await evaluate('!!document.querySelector("#throttle")'),await evaluate('document.querySelector("#notice").textContent'));
  await waitFor(glOnly?'qaWorld.trial && qaWorld.upscaler.input && qaWorld.water.fields?.sea.length':
   'qaWorld.temporalTrial?.last && !qaWorld.temporalTrial.canvas.hidden');
 };
 if(seaLighting){
  await launch();
  const collect=()=>evaluate(`({
   grade:qaWorld.renderer.toneMapping,gpuGrade:qaWorld.temporalTrial?.renderer.toneMapping,
   clarity:qaWorld.water.shared.waterTransmission.value,
   gpuClarity:qaWorld.temporalTrial?.boundaries.transmission.value,
   environment:Boolean(qaWorld.scene.environment),
   gpuEnvironment:Boolean(qaWorld.temporalTrial?.scene.environment),
   mist:qaWorld.graphics.localSeaMist,shafts:qaWorld.graphics.shafts,
   lighthouses:qaWorld.lighthouses.filter(tower=>tower.spot.visible).length,
   gpuLighthouses:qaWorld.temporalTrial?.lighthouseLights.filter(({spot})=>spot.visible).length,
   ratio:qaWorld.temporalTrial?.ratio,engine:qaWorld.temporalTrial?.engine
  })`);
  const day=await collect();
  assert(day.environment&&day.mist&&day.shafts);
  assert.equal(day.lighthouses,0);
  if(!glOnly){
   assert.equal(day.engine,temporalEngine);
   assert.equal(day.ratio,1);
   assert.equal(day.gpuGrade,day.grade);
   assert(day.gpuEnvironment);
  }
  await evaluate("qaWorld.cameraView('sun')");
  if(!glOnly)await waitFor('qaWorld.temporalTrial.view==="sun"');
  await (glOnly?shot:captureTrial)('r83-day');
  await changeSetting('waterClarity','clear');
  await changeSetting('colorGrade','neutral');
  await evaluate("document.querySelector('#trial-night').click()");
  await waitFor(glOnly?'qaWorld.night && qaWorld.lighthouses.every(tower=>tower.spot.visible)':'qaWorld.temporalTrial.night && !qaWorld.temporalTrial.canvas.hidden && qaWorld.temporalTrial.lighthouseLights.every(({spot})=>spot.visible)');
  const night=await collect();
  assert.notEqual(night.grade,day.grade);
  assert(night.clarity>day.clarity);
  assert.equal(night.lighthouses,3);
  if(!glOnly){
   assert.equal(night.gpuGrade,night.grade);
   assert.equal(night.gpuClarity,night.clarity);
   assert.equal(night.gpuLighthouses,3);
  }
  await (glOnly?shot:captureTrial)('r83-night');
  await evaluate("document.querySelector('#game-menu-open').click();document.querySelector('[data-menu-tab=settings]').click();");
  await waitFor(glOnly?'document.querySelector("[name=temporalTrial]").disabled':`['fsr2','fsr3'].every(engine=>!document.querySelector('option[value='+engine+']').disabled)`);
  const availability=await evaluate(`({
   fsr2:document.querySelector('option[value=fsr2]').disabled,
   fsr3:document.querySelector('option[value=fsr3]').disabled,
   native:document.querySelector('option[value=nativeAA]').disabled
  })`);
  assert.deepEqual(availability,{fsr2:glOnly,fsr3:glOnly,native:glOnly});
  await evaluate("document.querySelector('[data-menu-action=resume]').click();");
  if(!glOnly){
   await changeSetting('upscale','performance');
   await waitFor('qaWorld.temporalTrial?.ratio===2 && !qaWorld.temporalTrial.canvas.hidden');
   await changeSetting('upscale','nativeAA');
   await waitFor('qaWorld.temporalTrial?.ratio===1 && !qaWorld.temporalTrial.canvas.hidden');
   const refracted=await probeTransmission();
   assert(refracted>0,'a submerged surface contributes refraction pixels');
  }else{
   await goto('/navigation.html');
   await waitFor('location.pathname==="/navigation.html" && !document.querySelector("#nav-loading")');
   await grab();
   await evaluate("if(!document.body.classList.contains('night-navigation')) document.querySelector('#nav-night').click()");
   await waitFor('document.body.classList.contains("night-navigation") && qaWorld.night && qaWorld.graphics.localSeaMist && qaWorld.graphics.shafts');
   assert.equal(await evaluate('qaWorld.lighthouses.filter(tower=>tower.root.parent.parent===qaWorld.scene).length'),3);
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(rendererWarnings,[]);
  console.log(JSON.stringify({day,night,availability},null,2));
  return;
 }
 if(process.env.HAISI_QA_RESIZE_HANDOFF==='1'){
  await launch();
  const unchanged=await evaluate(`(()=>{
   const renderer=qaWorld.renderer, resize=renderer.setDrawingBufferSize, setSize=renderer.setSize;
   let calls=0;
   renderer.setDrawingBufferSize=(...args)=>{calls++;return resize.call(renderer,...args);};
   renderer.setSize=(...args)=>{calls++;return setSize.call(renderer,...args);};
   try{qaWorld.resize();return calls;}
   finally{renderer.setDrawingBufferSize=resize;renderer.setSize=setSize;}
  })()`);
  assert.equal(unchanged,0,'same-size trial resize should preserve the WebGL canvas');
  await evaluate(`(()=>{
   const trial=qaWorld.temporalTrial,draw=trial.pass.renderScene;
   trial.pass.renderScene=function(...args){
    if(trial.ratio===2){
     trial.pass.renderScene=draw;
     window.qaResizeHidden=trial.canvas.hidden;
    }
    return draw.apply(this,args);
   };
   return true;
  })()`);
  await changeSetting('upscale','performance');
  await waitFor('qaWorld.temporalTrial?.ratio===2 && !qaWorld.temporalTrial.canvas.hidden');
  assert.equal(await evaluate('window.qaResizeHidden'),true,'replacement WebGPU frame is drawn before revealing the canvas');
  const fallback=await evaluate(`(()=>{
   const world=qaWorld,trial=world.temporalTrial;
   trial.framePending=new Promise(()=>{});
   trial.frameStarted=performance.now()-9000;
   window.qaFallbackFrame=world.renderer.info.render.frame;
   return world.tryTemporalTrial(performance.now());
  })()`);
  assert.equal(fallback,false);
  await waitFor('!qaWorld.temporalTrial && qaWorld.renderer.info.render.frame>qaFallbackFrame');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({resized:true,stalledWebGPUFallback:true,errors}));
  return;
 }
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
  const lighting=await probeLighting(false);
  if(graphicsRevision){
   await changeSetting('refraction','on');
   await waitFor('qaWorld.water.shared.refraction.value===1');
   await probeNight(false);
   assert(await evaluate(`(()=>{
    document.querySelector('#game-menu-open').click();
    document.querySelector('[data-menu-tab=settings]').click();
    const fields=document.querySelector('.game-settings').elements;
    const blocked=fields.temporalTrial.disabled&&[...fields.temporalEngine.options].every(o=>o.disabled);
    document.querySelector('[data-menu-action=resume]').click();
    return blocked;
   })()`));
  }
  await evaluate(`document.querySelector('#trial-cutaway').click()`);
  await waitFor('qaWorld.cutaway');
  await evaluate(`document.querySelector('#return-dock').click()`);
  await waitFor('!qaWorld.trial');
  console.log(JSON.stringify({path:'WebGL',colored,lighting,errors}));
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
   return {engine:t.engine,ratio:t.ratio,input:t.pass.upscaler.renderWidth,output:t.width,meshes:t.pairs.size,
    fields:t.boundaries.field.count.value,ready:t.pass.upscaler.isReady,
    reflection:t.reflections?[t.reflections.result.width,t.reflections.result.height]:null,
    fog:!!t.scene.fogNode,renderHeight:t.pass.renderTarget.height};
  })()`);
  const desktop=await state();
  assert.equal(desktop.engine,expectedEngine);
  assert.equal(desktop.ratio,1.7);
  assert.equal(desktop.fog,temporalHigh);
  if(temporalHigh){
   assert(desktop.reflection[0]<=Math.ceil(desktop.input/2));
   assert(desktop.reflection[1]<=Math.ceil(desktop.renderHeight/2));
  }else assert.equal(desktop.reflection,null);
  assert(desktop.meshes>15&&desktop.fields>0&&desktop.input<desktop.output&&desktop.ready);
  await captureTrial('r80-temporal-desktop');
  const lighting=await probeLighting(true);
  let reflectionPixels;
  if(temporalHigh){
   await waitFor('qaWorld.temporalTrial.view==="perspective"');
   reflectionPixels=await evaluate(`(async()=>{
    const t=qaWorld.temporalTrial,target=t.reflections.result;
    const data=await t.renderer.readRenderTargetPixelsAsync(target,0,0,target.width,target.height);
    let hits=0;
    for(let i=3;i<data.length;i+=4)if(data[i]>0)hits++;
    return hits;
   })()`);
   assert(reflectionPixels>0,'the ship contributes real reflection pixels');
   const empty=await evaluate(`(async()=>{
    const t=qaWorld.temporalTrial,target=t.reflections.result;
    const meshes=[...t.pairs.values()].filter(mesh=>mesh.visible);
    for(const mesh of meshes)mesh.visible=false;
    try{t.reflections.render(t);}finally{for(const mesh of meshes)mesh.visible=true;}
    const data=await t.renderer.readRenderTargetPixelsAsync(target,0,0,target.width,target.height);
    return !data.some((value,index)=>index%4===3&&value>0);
   })()`);
   assert(empty,'an empty reflection capture falls back to sky');
   if(graphicsRevision){
    const refracted=await probeTransmission();
    assert(refracted>0,'the underwater test surface contributes refraction pixels');
    await probeNight(true);
    console.log(JSON.stringify({refracted}));
   }
   await changeSetting('temporalHigh',false);
   await waitFor('!qaWorld.temporalTrial.reflections && !qaWorld.temporalTrial.scene.fogNode');
   await changeSetting('temporalHigh',true);
   await waitFor('Boolean(qaWorld.temporalTrial.reflections && qaWorld.temporalTrial.scene.fogNode)');
  }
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
  await changeSetting('upscale','performance');
  await waitFor('qaWorld.temporalTrial?.ratio===2');
  assert((await state()).input<desktop.input,'switching tiers reallocates the input');
  await evaluate(`document.querySelector('#trial-cutaway').click()`);
  await waitFor('qaWorld.cutaway && qaWorld.temporalTrial.canvas.hidden');
  await evaluate(`document.querySelector('#trial-cutaway').click()`);
  await waitFor('!qaWorld.cutaway && !qaWorld.temporalTrial.canvas.hidden');
  await changeSetting('upscale','balanced');
  await evaluate(`document.querySelector('#return-dock').click()`);
  await waitFor('!qaWorld.trial && qaWorld.temporalTrial.canvas.hidden');
  await call('Emulation.setDeviceMetricsOverride',{width:430,height:740,deviceScaleFactor:2,mobile:true});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await goto('/?play=1&qa=1');await waitFor('!document.querySelector("#loading")');await grab();await offscreen();
  await launch();await captureTrial('r80-temporal-mobile');
  const mobile=await state();
  assert.equal(mobile.engine,expectedEngine);
  assert.equal(mobile.ratio,1.7);
  assert.equal(mobile.fog,temporalHigh);
  if(temporalHigh)assert(mobile.reflection[0]<=320&&mobile.reflection[1]<=240);
  else assert.equal(mobile.reflection,null);
  assert(mobile.input<mobile.output);
  if(graphicsRevision){
   await evaluate("document.querySelector('#return-dock').click()");
   await evaluate("if(document.querySelector('#dialog').open)document.querySelector('#dialog').close()");
   if(software)await evaluate('qaWorld.draftViewOpen=true');
   await changeSetting('scale',.75);
   await changeSetting('graphics','ultra');
   assert.deepEqual(await evaluate(`({
    mobile:qaWorld.mobileGraphics,level:qaWorld.graphics.level,scale:qaWorld.renderer.getPixelRatio(),
    gi:qaWorld.ambientOcclusion.gi.samples,water:qaWorld.water.ocean.geometry.parameters.widthSegments,
   })`),{mobile:true,level:'ultra',scale:1.65,gi:64,water:320});
   await changeSetting('scale',.75);
   const restored=await evaluate(`(()=>{
    document.querySelector('#game-menu-open').click();
    document.querySelector('[data-menu-tab=settings]').click();
    document.querySelector('[data-reapply-preset]').click();
    document.querySelector('[data-menu-action=resume]').click();
    return qaWorld.renderer.getPixelRatio();
   })()`);
   assert.equal(restored,1.65);
   if(process.env.HAISI_QA_ULTRA==='1'){
    await changeSetting('scale',.75);
    await changeSetting('shadow','low');
    await changeSetting('upscale','performance');
    await changeSetting('temporalTrial',true);
    await changeSetting('temporalEngine',temporalEngine);
    if(software)await evaluate('qaWorld.draftViewOpen=false');
    await launch();
    await waitFor('qaWorld.temporalTrial.oceanSegments===152 && qaWorld.temporalTrial.sun.castShadow && qaWorld.temporalTrial.reflections.steps.value===48');
    await captureTrial('r81-temporal-ultra');
   }else if(software)await evaluate('qaWorld.draftViewOpen=false');
  }
  console.log(JSON.stringify({path:software?'WebGPU offscreen':'WebGPU',desktop,mobile,water,effects,lighting,reflectionPixels,errors}));
 }
 assert.deepEqual(errors,[]);
}
try{await run();}finally{
 ws?.close();
 if(attachedTab)await fetch(`${attachedTab.endpoint}/json/close/${encodeURIComponent(attachedTab.id)}`).catch(()=>{});
 server.kill();
 if(chrome?.pid&&chrome.exitCode===null&&chrome.signalCode===null){
  const exited=new Promise(resolve=>chrome.once('exit',resolve));
  chrome.kill();await exited;
 }
 if(profile)await rm(profile,{recursive:true,force:true,maxRetries:8}).catch(error=>{
  console.warn('Could not remove the temporary browser profile:',error.message);
 });
}
