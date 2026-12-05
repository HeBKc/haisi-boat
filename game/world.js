import {TerrainScene} from './terrain-scene.js';
import {buildDock} from './dock-scene.js';
import * as T from 'three';
import {initialTrialGraphics,recoveryGraphics,requestsTemporalTrial,selectTrialGraphics,trialGraphicsStep,withGraphicsDeadline} from './trial-graphics.js';
import {createWebGLRenderer} from './webgl-startup.js';
import {Lighthouse} from './lighthouse.js';
import {updateBoatLights} from './boat-lights.js';
import {OrbitControls} from '../vendor/OrbitControls.js';
import {TransformControls} from '../vendor/TransformControls.js';
import {materials,buildHull,buildPart,box,cylinder,tube,mesh,disposeGroup} from './assets.js';
import {section,clamp} from './design.js';
import {wave} from './simulation.js';
import {REEFS,HULL} from './structure.js';
import {WaterView} from './water-view.js';
import {applyWorldQuality} from './world-quality.js';
import {AmbientOcclusion} from './ambient-occlusion.js';
import {MaterialQuality} from './material-quality.js';
import {defaultPreferences,effectiveGraphics,nextRenderTime} from './preferences.js';
import {skyDetail} from './ocean-style.js';
import {SunShafts,fitSunShadow} from './sunlight.js';
import {SpatialUpscaler} from './spatial-upscaler.js';
export class ShipWorld{
 constructor(host,events,{buildSite,navigation=false}={}){this.host=host;this.events=events;this.touchMode=matchMedia('(pointer: coarse)').matches;this.m=materials();this.shared=Object.values(this.m);this.scene=new T.Scene();this.scene.background=new T.Color('#819698');this.scene.fog=new T.FogExp2('#8ba09e',.00010);this.openWaterFog=this.scene.fog;this.renderer=createWebGLRenderer();this.renderer.setPixelRatio(Math.min(devicePixelRatio,this.touchMode?1.25:1.7));this.renderer.setSize(host.clientWidth,host.clientHeight);this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMappingExposure=1.0;host.appendChild(this.renderer.domElement);
  this.camera=new T.PerspectiveCamera(42,host.clientWidth/host.clientHeight,.15,70000);this.camera.position.set(31,19,35);this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.enableDamping=true;this.controls.touches={ONE:T.TOUCH.ROTATE,TWO:T.TOUCH.DOLLY_PAN};this.controls.minDistance=3;this.controls.maxDistance=200;this.controls.maxPolarAngle=Math.PI*.495;this.controls.target.set(0,6,0);this.controls.mouseButtons={LEFT:T.MOUSE.ROTATE,MIDDLE:T.MOUSE.PAN,RIGHT:T.MOUSE.PAN};this.controls.update();
  this.ambient=new T.HemisphereLight('#dcdfd3','#233c3c',2);this.scene.add(this.ambient);this.sun=new T.DirectionalLight('#ffe3ad',3.8);this.lightOffset=new T.Vector3(-95,41,-120);this.sun.position.copy(this.lightOffset);this.sun.castShadow=true;this.sun.shadow.mapSize.set(this.touchMode?1024:2048,this.touchMode?1024:2048);Object.assign(this.sun.shadow.camera,{left:-45,right:45,top:45,bottom:-45,near:1,far:240});this.sun.shadow.normalBias=.04;this.scene.add(this.sun);this.scene.add(this.sun.target);
  this.waterFill=new T.DirectionalLight('#b4dbdf',.8);this.waterFill.position.set(28,11,37);this.scene.add(this.waterFill);
  this.upscaler=new SpatialUpscaler(this.renderer);this.renderSize=this.upscaler.renderSize;
  this.ambientOcclusion=new AmbientOcclusion();this.materialQuality=new MaterialQuality(this);
  this.water=new WaterView(this);this.shafts=new SunShafts(this.water.shared);this.makeSky();this.makeLandscape();this.makeDock();this.makeReefs();
  this.lighthouses=navigation?[]:[[105,4,-8,11],[275,4.5,60,14],[173,.6,86,16]].map(([x,y,z,height],i)=>{
   const tower=new Lighthouse({position:[x,y,z],height,phase:i*2.1,shadows:i===0});
   this.reefs.add(tower.root);
   return tower;
  });
  if(buildSite){this.buildSite=buildSite(this);this.syncBuildSite();}
  this.boat=new T.Group();this.boat.rotation.order='YZX';this.boat.position.y=2.2;this.scene.add(this.boat);this.partNodes=new Map();this.activeBoatLights=[];this.lampWorldPosition=new T.Vector3();this.handleGroup=new T.Group();this.boat.add(this.handleGroup);this.proxy=new T.Object3D();this.boat.add(this.proxy);this.outline=new T.BoxHelper(new T.Object3D(),0xe1b86a);this.outline.visible=false;this.scene.add(this.outline);
  this.gizmo=new TransformControls(this.camera,this.renderer.domElement);this.gizmo.setSize(.82);this.scene.add(this.gizmo.getHelper());this.gizmo.setTranslationSnap(.25);this.snap=true;this.gizmo.addEventListener('dragging-changed',e=>{this.controls.enabled=!e.value;this.wasDragging=e.value;});this.gizmo.addEventListener('mouseDown',()=>this.events.transformStart?.());this.gizmo.addEventListener('objectChange',()=>{if(this.updating||!this.selection)return;this.events.transform?.(this.selection,this.gizmo.object);this.outline.visible=false;});this.gizmo.addEventListener('mouseUp',()=>{
   this.ignoreClick=performance.now()+180;
   // TransformControls clears its dragging flag after emitting mouseUp.
   queueMicrotask(()=>this.events.transformEnd?.());
  });
  this.ray=new T.Raycaster();this.pointer=new T.Vector2();let down,gesture=false;const pointers=new Map();
  this.renderer.domElement.addEventListener('pointerdown',e=>{pointers.set(e.pointerId,[e.clientX,e.clientY]);down={id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch'};if(pointers.size>1)gesture=true;});
  this.renderer.domElement.addEventListener('pointermove',e=>{
   if(down?.id===e.pointerId&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>(down.touch?10:5))gesture=true;
   this.pointerAt(e);
   if(this.placeType&&e.pointerType!=='touch'&&!this.touchPlacement)this.moveGhost();
   if(this.trial&&this.damageTool)this.previewDamage();
  });
  this.renderer.domElement.addEventListener('pointerup',e=>{
   const start=down,wasGesture=gesture;
   pointers.delete(e.pointerId);
   if(!pointers.size){gesture=false;down=null;}
   if(wasGesture||e.button!==0||!start||start.id!==e.pointerId||Math.hypot(e.clientX-start.x,e.clientY-start.y)>(start.touch?10:5)||this.gizmo.dragging||performance.now()<(this.ignoreClick||0))return;
   this.pointerAt(e);
   if(this.placeType){
    this.touchPlacement=start.touch;
    this.moveGhost();
    if(start.touch)this.events.placePreview?.(this.ghost.visible);
    else this.commitPlacement(e.shiftKey);
    return;
   }
   if(this.gizmo.axis&&!this.trial)return;
   this.pick();
  });
  this.renderer.domElement.addEventListener('pointercancel',e=>{
   pointers.delete(e.pointerId);down=null;if(!pointers.size)gesture=false;
   if(this.gizmo.dragging)this.gizmo.pointerUp(null);
   this.ignoreClick=performance.now()+180;
  });
  this.renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());new ResizeObserver(()=>this.resize()).observe(host);this.clock=new T.Clock();this.env={wave:.25,wind:9,windAngle:120};this.showCG=false;this.follow=true;this.cgMarker=new T.Group();mesh(new T.SphereGeometry(.16,12,8),new T.MeshBasicMaterial({color:'#f4d57f',depthTest:false}),this.cgMarker);for(let i=0;i<3;i++){const a=[0,0,0],b=[0,0,0];a[i]=-.45;b[i]=.45;tube(this.cgMarker,[a,b],.016,new T.MeshBasicMaterial({color:'#f4d57f',depthTest:false}));}this.boat.add(this.cgMarker);this.cgMarker.visible=false;
  const canvas=this.renderer.domElement;
  canvas.addEventListener('webglcontextlost',event=>this.loseWebGL(event));
  canvas.addEventListener('webglcontextrestored',()=>this.restoreWebGL());
  this.damageGroup=new T.Group();this.boat.add(this.damageGroup);this.setQuality(defaultPreferences);requestAnimationFrame(timestamp=>this.animate(timestamp));
 }
 previewDamage(){this.boat.updateMatrixWorld(true);const hits=this.ray.intersectObjects([this.hullNode,...this.partNodes.values()],true).filter(h=>{let n=h.object;while(n){if(!n.visible)return false;n=n.parent;}return true;});if(!hits[0]){this.events.damagePreview?.(null);return;}const p=hits[0].point,owner=hits[0].object.userData.partId||HULL,depth=wave(p.x,p.z,this.trial.time,this.trial.environment)-p.y;this.events.damagePreview?.({depth,owner,local:this.trial.designPoint(p.toArray(),owner)});}
 makeReefs(){this.reefs=new T.Group();this.scene.add(this.reefs);for(const r of REEFS){const rock=mesh(new T.IcosahedronGeometry(r.radius,1),this.m.stone,this.reefs,[r.x,r.height-r.radius,r.z]);rock.rotation.set(.1,.3,.05);const pole=new T.Group();cylinder(pole,.08,.08,5,[0,2.5,0],this.m.brass);mesh(new T.PlaneGeometry(1.4,.7),this.m.red,pole,[.7,4.5,0]);pole.position.set(r.x+r.radius+2,0,r.z);this.reefs.add(pole);}
 }
 syncBuildSite(){
  if(!this.buildSite)return;
  const atPort=!this.trial;
  this.buildSite.root.visible=atPort;
  this.water.ocean.visible=this.sky.visible=this.land.visible=this.reefs.visible=!atPort;
  this.scene.fog=atPort?null:this.terrain.fog??this.openWaterFog;
 }
 drawConnections(graph,enabled){if(this.connectionGroup){disposeGroup(this.connectionGroup);this.connectionGroup=null;}if(!enabled||this.trial)return;this.connectionGroup=new T.Group();this.boat.add(this.connectionGroup);const positions=[],colors=[];for(const e of graph.edges){const child=this.design.parts.find(p=>p.id===e.b),parent=this.design.parts.find(p=>p.id===e.a);const a=e.a===HULL?e.point:parent.position,b=child.position;positions.push(...a,...b);const color=new T.Color(graph.root.includes(child.id)?'#92d6a6':'#e9a174');colors.push(color.r,color.g,color.b,color.r,color.g,color.b);}const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));const lines=new T.LineSegments(geo,new T.LineBasicMaterial({vertexColors:true,depthTest:false,transparent:true,opacity:.8}));lines.renderOrder=50;this.connectionGroup.add(lines);for(const id of graph.loose){const p=this.design.parts.find(p=>p.id===id);mesh(new T.SphereGeometry(.13,8,6),new T.MeshBasicMaterial({color:'#ec9d72',depthTest:false}),this.connectionGroup,p.position);}}
 makeSky(){
  this.sky=new T.Mesh(new T.SphereGeometry(1400,40,24),new T.ShaderMaterial({
   side:T.BackSide,depthWrite:false,uniforms:{detail:this.water.shared.detail,atmosphere:this.water.shared.atmosphere,trialGrade:this.water.shared.trialGrade,nightScene:this.water.shared.nightScene,time:this.water.shared.time,lightDirection:this.water.shared.lightDirection,skyPanorama:this.water.shared.skyPanorama,skyPanoramaBlend:this.water.shared.skyPanoramaBlend},
   vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:`varying vec3 p;uniform float detail;uniform float time;uniform vec3 lightDirection;
${skyDetail}
void main(){vec3 ray=normalize(p);vec3 c;
#ifdef LIGHTWEIGHT_SKY
c=trialSky(ray,lightDirection);
if(nightScene<.5)c+=trialSun(ray,lightDirection);
#else
if(detail>.5||atmosphere>.5)c=detailedSky(ray,lightDirection,time);
else c=clearSky(ray,lightDirection)+sunDisk(ray,lightDirection);
if(trialGrade>.5){
  vec3 base=trialReflectionSky(ray,lightDirection);
  float clouds=skyPanoramaBlend>.5||(detail<.5&&atmosphere<.5)?0.:cloudCover(ray,time);
  c=mix(base,min(c,vec3(1.25)),clouds*.44)+trialSun(ray,lightDirection);
}
if(nightScene>.5)c=nightSkyVisible(ray,lightDirection);
#endif
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`
  }));this.scene.add(this.sky);
 }
 makeLandscape(){this.terrain=new TerrainScene(this);this.land=this.terrain.root;}
 makeDock(){
  const {root,grid}=buildDock(this.scene,this.m);
  this.dock=root;this.grid=grid;
 }
 setDesign(d){this.design=d;this.cancelPlace();this.gizmo.detach();if(this.hullNode)disposeGroup(this.hullNode,this.shared);for(const n of this.partNodes.values())disposeGroup(n,this.shared);this.partNodes.clear();this.hullNode=buildHull(d.hull,this.m);this.boat.add(this.hullNode);for(const p of d.parts){const n=buildPart(p,d.hull,this.m);this.boat.add(n);this.partNodes.set(p.id,n);}this.hullNode.visible=d.hull.enabled!==false;this.rebuildHandles();this.applySection();if(this.selection)this.select(this.selection);fitSunShadow(this);this.materialQuality.refresh();}
 updateHull(){if(this.hullNode)disposeGroup(this.hullNode,this.shared);this.hullNode=buildHull(this.design.hull,this.m);this.boat.add(this.hullNode);this.hullNode.visible=this.design.hull.enabled!==false;this.rebuildHandles();this.applySection();fitSunShadow(this);this.materialQuality.refresh();}
 rebuildHandles(){while(this.handleGroup.children.length){const o=this.handleGroup.children[0];o.geometry?.dispose();this.handleGroup.remove(o);}const mat=new T.MeshBasicMaterial({color:'#e7bb6a',depthTest:false,transparent:true,opacity:.95});for(const s of this.design.hull.stations){const x=(s.u-.5)*this.design.hull.length;for(const [handle,pos] of [['side',[x,s.sheer,s.width/2]],['bottom',[x,s.keel,0]]]){const m=mesh(new T.OctahedronGeometry(handle==='side'?.18:.13,0),mat,this.handleGroup,pos);m.userData={stationId:s.id,handle};m.renderOrder=30;}}this.handleGroup.visible=!!this.shapeMode&&!this.trial&&this.design.hull.enabled!==false;}
 select(ref){this.selection=ref;this.gizmo.detach();this.outline.visible=false;if(!ref||this.trial)return;
  if(ref.kind==='part'){const n=this.partNodes.get(ref.id);if(n){this.gizmo.attach(n);this.gizmo.setMode(this.tool||'translate');this.outline.setFromObject(n);this.outline.visible=true;}}
  else if(ref.kind==='station'){const s=this.design.hull.stations.find(s=>s.id===ref.id);if(!s)return;this.proxy.position.set((s.u-.5)*this.design.hull.length,ref.handle==='bottom'?s.keel:s.sheer,ref.handle==='bottom'?0:s.width/2);this.proxy.rotation.set(0,0,0);this.proxy.scale.set(1,1,1);this.gizmo.setMode('translate');this.gizmo.attach(this.proxy);}
 }
 setTool(tool){this.tool=tool;this.gizmo.setMode(this.selection?.kind==='station'?'translate':tool);}
 setSnap(on){this.snap=on;this.gizmo.setTranslationSnap(on?.25:null);this.gizmo.setRotationSnap(on?Math.PI/12:null);this.gizmo.setScaleSnap(on?.1:null);}
 setShape(on){this.shapeMode=on;this.handleGroup.visible=on&&!this.trial&&this.design.hull.enabled!==false;if(!on&&this.selection?.kind==='station')this.gizmo.detach();}
 applySection(){
  if(!this.hullNode)return;
  const cut=this.cutaway||this.xray;
  this.hullNode.userData.deck.visible=this.design.hull.deck&&!cut;
  this.hullNode.userData.shell.traverse(object=>{if(object.userData.side===1)object.visible=!cut;});
  const starboard=new Set(Object.entries(this.design.lines?.placed||{})
   .filter(([key])=>key.startsWith('starboard-')).map(([,id])=>id));
  for(const part of this.design.parts){
   const node=this.partNodes.get(part.id);
   if(node)node.visible=!(cut&&(starboard.has(part.id)||part.construction==='deck'||['sail','cabin'].includes(part.type)));
  }
 }
 pointerAt(e){this.pickModifiers={add:e.ctrlKey||e.metaKey,solo:e.altKey};const b=this.renderer.domElement.getBoundingClientRect();this.pointer.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);this.ray.setFromCamera(this.pointer,this.camera);}
 pick(){this.boat.updateMatrixWorld(true);const objs=this.shapeMode?[this.handleGroup,this.hullNode,...this.partNodes.values()]:[...this.partNodes.values(),this.hullNode];let hits=this.ray.intersectObjects(objs,true).filter(h=>{let n=h.object;while(n){if(!n.visible)return false;n=n.parent;}return true;});if(!hits.length){if(!this.trial)this.events.select?.(null);return;}const h=hits[0];if(this.trial){if(this.damageTool){const owner=h.object.userData.partId||HULL;const p=this.trial.designPoint(h.point.toArray(),owner);this.events.damage?.(p,owner,h.point.toArray());}return;}
  const u=h.object.userData;if(u.stationId)this.events.select?.({kind:'station',id:u.stationId,handle:u.handle});else if(u.partId)this.events.select?.({kind:'part',id:u.partId});else this.events.select?.({kind:'hull'});
 }
 startPlace(type){
  this.cancelPlace();this.gizmo.detach();this.outline.visible=false;
  this.placeType=type;
  this.ghost=buildPart({type,id:'ghost',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],color:'#d4bb79'},this.design.hull,this.m);
  this.ghost.traverse(o=>{
   if(!o.isMesh)return;
   const preview=material=>{
    const copy=material.clone();
    copy.transparent=true;copy.opacity=.48;copy.depthWrite=false;copy.emissive?.set('#5d4a1a');
    return copy;
   };
   o.material=Array.isArray(o.material)?o.material.map(preview):preview(o.material);
   o.castShadow=false;
  });
  const marker=mesh(new T.SphereGeometry(.12,10,8),new T.MeshBasicMaterial({
   color:'#ffe1a3',depthTest:false,depthWrite:false,toneMapped:false
  }),this.ghost);
  marker.renderOrder=70;marker.castShadow=false;marker.receiveShadow=false;
  this.ghost.visible=false;
  this.boat.add(this.ghost);this.renderer.domElement.style.cursor='crosshair';
 }
 moveGhost(){
  this.boat.updateMatrixWorld(true);
  const floor=this.boat.position.y+(this.design.hull.enabled===false?0:3.2);
  const plane=new T.Plane(new T.Vector3(0,1,0),-floor);
  const hit=this.ray.intersectObjects([this.hullNode,...this.partNodes.values()],true).find(({object})=>{
   for(let node=object;node;node=node.parent)if(!node.visible)return false;
   return true;
  });
  const point=hit?.point.clone()||this.ray.ray.intersectPlane(plane,new T.Vector3());
  this.placementSupport=this.placeType==='lantern'&&hit?(hit.object.userData.partId||HULL):null;
  this.ghost.visible=!!point;
  if(!point)return;
  this.boat.worldToLocal(point);
  if(this.placeType==='bulkhead'){
   point.y=0;point.z=0;
   point.x=clamp(point.x,-this.design.hull.length/2+.4,this.design.hull.length/2-.4);
  }
  this.ghost.position.copy(point);
  for(let i=0;i<3;i++){
   const value=point.getComponent(i);
   this.ghost.position.setComponent(i,clamp(this.snap&&!this.placementSupport?Math.round(value*4)/4:value,-80,80));
  }
 }
 commitPlacement(repeat=false){
  if(this.placeType&&this.ghost.visible)this.events.place?.(this.placeType,this.ghost.position.toArray(),repeat,this.placementSupport);
 }
 cancelPlace(){
  if(this.ghost)disposeGroup(this.ghost,this.shared);
  const placing=!!this.placeType;
  this.ghost=null;this.placeType=null;this.placementSupport=null;this.touchPlacement=false;this.renderer.domElement.style.cursor='';
  if(placing)this.events.placeCancel?.();
 }
 cameraView(view){
  const sunView=view==='sun';
  this.view=view;
  this.boat.updateMatrixWorld(true);
  this.camera.up.set(0,1,0);
  const modular=this.design.hull.enabled===false,box=new T.Box3();
  if(modular)for(const node of this.partNodes.values())box.expandByObject(node);
  const center=box.isEmpty()?new T.Vector3(0,4,0):box.getCenter(new T.Vector3());
  const size=box.isEmpty()?new T.Vector3(8,4,4):box.getSize(new T.Vector3());
  const target=modular?center:(this.trial?new T.Vector3(...this.trial.position).add(new T.Vector3(0,4,0)):new T.Vector3(0,6,0));
  const distance=(modular?Math.max(8,Math.max(size.x,size.y,size.z)*1.4):this.design.hull.length*1.3)*Math.max(1,.95/this.camera.aspect);
  this.controls.maxPolarAngle=Math.PI*(sunView?.72:.495);
  this.camera.fov=sunView?Math.max(45,32+T.MathUtils.radToDeg(this.sunElevation)*.75):42;
  if(sunView){
   const span=distance*1.12,heading=this.lightOffset.clone().setY(0).normalize();
   this.camera.position.copy(target).addScaledVector(heading,-span);
   this.camera.position.y+=span*.085;
   target.y+=span*(.085+Math.tan(this.sunElevation*.44));
  }else{
   const perspective=this.buildSite?.root.visible?[distance*.52,distance*.27,distance*.89]:[distance*.8,distance*.5,distance*.9];
   const offset={perspective,top:[0,distance,.01],side:[0,4,distance],front:[distance,4,0]}[view];
   this.camera.position.copy(target).add(new T.Vector3(...offset));
  }
  this.camera.updateProjectionMatrix();
  this.controls.target.copy(target);
  this.controls.update();
 }
 focus(ids=this.selection?.kind==='part'?[this.selection.id]:[]){
  const bounds=new T.Box3();
  for(const id of ids){
   const node=this.partNodes.get(id);
   if(node)bounds.expandByObject(node);
  }
  if(bounds.isEmpty()){this.cameraView('perspective');return;}
  const center=bounds.getCenter(new T.Vector3());
  const radius=bounds.getBoundingSphere(new T.Sphere()).radius;
  const fov=T.MathUtils.degToRad(this.camera.fov/2);
  const halfAngle=Math.min(fov,Math.atan(Math.tan(fov)*this.camera.aspect));
  const distance=clamp(radius*1.24/Math.sin(halfAngle),this.controls.minDistance+1,this.controls.maxDistance);
  const direction=this.camera.position.clone().sub(this.controls.target).normalize();
  this.controls.target.copy(center);
  this.camera.position.copy(center).addScaledVector(direction,distance);
  this.controls.update();
 }
 stepSelection(axis,amount,rotation){
  const node=this.gizmo.object;
  if(!node||this.trial||this.placeType||this.timberPart||this.gizmo.dragging||this.selection?.kind!=='part')return;
  this.events.transformStart?.();
  if(rotation){
   const direction=new T.Vector3().setComponent(axis,1);
   node.rotateOnWorldAxis(direction,T.MathUtils.degToRad(amount));
  }else{
   node.position.setComponent(axis,node.position.getComponent(axis)+amount);
  }
  this.events.transform?.(this.selection,node);
  this.events.transformEnd?.();
 }
 setTrial(trial,settings=this.qualitySettings){
  this.trial=trial;
  if(!trial)this.temporalTrial?.showWebGL();
  this.terrain.setTrial(trial);this.syncBuildSite();this.setQuality(settings);this.water.reset(trial);if(this.timberPreview)this.timberPreview.visible=!trial;this.gizmo.detach();if(this.connectionGroup)this.connectionGroup.visible=!trial;this.handleGroup.visible=false;this.outline.visible=false;this.dock.visible=!trial;this.cancelPlace();if(trial){this.boat.position.set(...trial.position);this.boat.quaternion.set(...trial.quaternion);}this.lastTrialPos=trial?[...trial.position]:[0,2.2,0];this.floodTick=0;if(!trial){this.boat.position.set(0,2.2,0);this.boat.rotation.set(0,0,0,'YZX');this.sun.position.copy(this.lightOffset);this.sun.target.position.set(0,0,0);this.setDesign(this.design);this.setShape(this.shapeMode);while(this.damageGroup.children.length)disposeGroup(this.damageGroup.children[0],this.shared);}this.cameraView('perspective');
 }
 updateTrialVisual(){const s=this.trial;if(!s)return;const prev=new T.Vector3(...this.lastTrialPos),pos=new T.Vector3(...s.position),delta=pos.clone().sub(prev);this.boat.position.copy(pos);this.boat.quaternion.set(...s.quaternion);if(this.follow){this.controls.target.add(delta);this.camera.position.add(delta);}this.lastTrialPos=[...s.position];this.sun.position.copy(pos).add(this.lightOffset);this.sun.target.position.copy(pos);this.cgMarker.position.set(...(s.cg||s.stats.cg));
  if(++this.floodTick%12===1){
   while(this.damageGroup.children.length)disposeGroup(this.damageGroup.children[0],this.shared);for(const h of s.holes){const ring=mesh(new T.SphereGeometry(.17,10,8),new T.MeshBasicMaterial({color:'#ff7353'}),this.damageGroup,h.local);ring.scale.set(1,1,.4);}
   this.boat.updateMatrixWorld(true);
   for(const hole of s.timberHoles){
    const point=this.boat.worldToLocal(new T.Vector3(...s.world(hole.local,hole.owner)));
    const marker=mesh(new T.SphereGeometry(.12,10,8),new T.MeshBasicMaterial({color:'#ff8559',depthTest:!this.cutaway}),this.damageGroup,point.toArray());
    marker.renderOrder=65;
   }
  }
  this.boat.updateMatrixWorld(true);const inverse=this.boat.quaternion.clone().invert();for(const [id,n] of this.partNodes){const pose=s.partPose(id),p=this.design.parts.find(p=>p.id===id);if(!pose)continue;n.position.copy(this.boat.worldToLocal(new T.Vector3(...pose.position)));n.quaternion.copy(inverse.clone().multiply(new T.Quaternion(...pose.quaternion)));if(p.type==='rudder')n.rotateY(s.rudder*.55);const health=s.health.get(id)??1;n.traverse(o=>{if(o.isMesh&&o.material.emissive){if(health<.7&&!o.userData.damageMaterial){o.material=o.material.clone();o.userData.damageMaterial=true;}if(!o.userData.damageMaterial)return;o.material.emissive.set(health<.7?'#652a13':'#000000');o.material.emissiveIntensity=health<.7?.25:0;}});}

 }
 drawTimberVolume(result,enabled){if(this.timberPreview){disposeGroup(this.timberPreview);this.timberPreview=null;}if(!enabled||this.trial)return;const group=new T.Group();this.timberPreview=group;this.boat.add(group);for(const c of result.chambers){const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(c.surface,3));const shell=mesh(geometry,new T.MeshBasicMaterial({color:'#70c4bd',side:T.DoubleSide,transparent:true,opacity:.22,depthTest:false,depthWrite:false}),group);shell.renderOrder=45;for(const p of c.rim){const mark=mesh(new T.SphereGeometry(.055,7,5),new T.MeshBasicMaterial({color:'#e4bc68',depthTest:false}),group,p);mark.renderOrder=46;}}}
 setQuality(settings,mobile){
  applyWorldQuality(this,settings,mobile);
  const material=this.sky.material;
  if(this.direct3DCompatibility!==Object.hasOwn(material.defines,'LIGHTWEIGHT_SKY')){
   if(this.direct3DCompatibility)material.defines.LIGHTWEIGHT_SKY=1;
   else delete material.defines.LIGHTWEIGHT_SKY;
   material.needsUpdate=true;
  }
 }
 loseWebGL(event){
  event.preventDefault();
  this.webglLost=true;
  this.awaitingRecoveryFrame=false;
  this.recoveryFrameSubmitted=false;
  this.webglFence=null;
  this.trialGraphicsUpgrade=this.trialGraphicsProbe=null;
  if(!this.recoveryStatus){
   this.recoveryStatus=document.createElement('p');
   this.recoveryStatus.className='world-recovery-status';
   this.recoveryStatus.setAttribute('role','status');
   this.host.append(this.recoveryStatus);
  }
  this.recoveryStatus.textContent='图形设备已中断，正在恢复画面。';
  this.recoveryStatus.hidden=this.temporalTrial?.canvas.hidden===false;
 }
 restoreWebGL(){
  this.webglLost=false;
  this.webglSyncUnavailable=false;
  this.viewportLimit=null;
  this.renderer.setRenderTarget(null);
  this.renderAt=undefined;
  if(this.temporalTrial?.canvas.hidden===false){
   this.resize();
   if(this.recoveryStatus)this.recoveryStatus.hidden=true;
   return;
  }
  if(this.checkingTrialGraphics)this.resize();
  else this.setQuality(recoveryGraphics(this.qualitySettings));
  this.awaitingRecoveryFrame=true;
 }
 isWebGLLost(){
  return this.webglLost||this.renderer.getContext().isContextLost();
 }
 pollWebGLFrame(){
  if(!this.webglFence)return true;
  const gl=this.renderer.getContext();
  if(this.isWebGLLost())return false;
  const status=gl.clientWaitSync(this.webglFence,0,0);
  if(status===gl.TIMEOUT_EXPIRED&&performance.now()-this.webglFrameSubmitted<2500)return false;
  gl.deleteSync(this.webglFence);
  this.webglFence=null;
  if(status===gl.CONDITION_SATISFIED||status===gl.ALREADY_SIGNALED){
   this.completedWebGLFrame=performance.now()-this.webglFrameSubmitted;
  }else{
   // Fences pace work, but their absence does not invalidate WebGL draws.
   this.completedWebGLFrame=undefined;
   this.webglSyncUnavailable=true;
  }
  return true;
 }
 queueWebGLFrame(){
  const gl=this.renderer.getContext();
  if(this.isWebGLLost())return;
  if(!this.webglSyncUnavailable&&!this.webglFence){
   this.webglFrameSubmitted=performance.now();
   this.webglFence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
   if(!this.webglFence)this.webglSyncUnavailable=true;
  }
  gl.flush();
 }
 async waitForTrialContext(signal){
  const deadline=performance.now()+2500;
  while(this.isWebGLLost()){
   signal.throwIfAborted();
   if(performance.now()>deadline)throw Error('上下文暂未恢复');
   await new Promise(resolve=>setTimeout(resolve,16));
  }
 }
 async waitForTrialFrame(signal){
  // A successful WebGL submission can be shown even on drivers that refuse
  // fences. Give the browser a paint opportunity before activating the trial.
  do{
   await new Promise(resolve=>setTimeout(resolve,16));
   signal.throwIfAborted();
   if(this.isWebGLLost())throw Error('上下文已丢失');
  }while(!this.pollWebGLFrame());
 }
 recordTemporalFailure(engine,error){
  this.unavailableTemporalEngines??=new Set();
  this.unavailableTemporalEngines.add(engine);
  this.host.dispatchEvent(new Event('haisi-render-capabilities',{bubbles:true}));
  console.warn(`WebGPU temporal sea trial (${engine}) unavailable`,error);
 }
 canUseTemporalTrial(){
  return !this.direct3DCompatibility&&this.temporalTrialEnabled&&this.trial&&!this.temporalComparison&&!this.cutaway&&!this.xray;
 }
 async createTemporalTrial(engine){
  if(!navigator.gpu||this.unavailableTemporalEngines?.has(engine))
   throw Error('当前设备无法运行所选 WebGPU 时域算法');
  const {TemporalTrial}=await import('./temporal-trial.js');
  const next=await TemporalTrial.create(this,engine);
  try{
   next.resize(this.graphics.upscaleRatio);
   await next.start();
   return next;
  }catch(error){next.dispose();throw error;}
 }
 useTemporalTrial(next){
  this.temporalTrial=next;
  next.renderer.backend.device.lost.then(info=>{
   if(this.temporalTrial!==next)return;
   this.temporalTrial=null;
   next.dispose();
   this.recordTemporalFailure(next.engine,info.message);
  });
 }
 releaseTemporalTrial(){
  const previous=this.temporalTrial;
  this.temporalTrial=null;
  previous?.dispose();
 }
 async prepareWebGPUFrame(settings,signal,deadline){
  const engine=settings.temporalEngine;
  const wait=work=>withGraphicsDeadline(work,Math.max(0,deadline-performance.now()),signal);
  let pending;
  try{
   const previous=this.temporalTrial;
   if(previous?.framePending){
    try{await withGraphicsDeadline(previous.framePending,2200,signal);}
    catch(error){signal.throwIfAborted();this.releaseTemporalTrial();}
   }
   let next=this.temporalTrial;
   if(next?.engine!==engine||next.failed||next.disposed){
    this.releaseTemporalTrial();
    pending=this.createTemporalTrial(engine);
    next=await wait(pending);
    signal.throwIfAborted();
    this.useTemporalTrial(next);
   }else next.hide();
   signal.throwIfAborted();
   this.updateRenderScene();
   const completed=next.completedFrameCount;
   next.render(this.graphics.upscaleRatio,performance.now(),false);
   await wait(next.framePending);
   signal.throwIfAborted();
   if(next.failed||next.disposed||next.completedFrameCount===completed)throw next.failed||Error('WebGPU 未能完成首帧');
   next.show();
   this.awaitingRecoveryFrame=false;
   this.recoveryFrameSubmitted=false;
   if(this.recoveryStatus)this.recoveryStatus.hidden=true;
  }catch(error){
   if(pending)void pending.then(next=>{if(this.temporalTrial!==next&&!next.disposed)next.dispose();},()=>{});
   this.releaseTemporalTrial();
   signal.throwIfAborted();
   this.recordTemporalFailure(engine,error);
   throw error;
  }
 }
 queueTrialGraphicsUpgrade(current,requested){
  const level=effectiveGraphics(requested,this.mobileGraphics).level;
  const steps=[];
  if(level==='high'||level==='ultra')steps.push(trialGraphicsStep(requested,'standard'));
  if(level==='ultra')steps.push(trialGraphicsStep(requested,'high'));
  steps.push(requested);
  this.trialGraphicsUpgrade={current,steps,frames:0};
 }
 async prepareTrialGraphics(trial,settings,onFallback,signal){
  this.checkingTrialGraphics=true;
  this.trialGraphicsUpgrade=this.trialGraphicsProbe=null;
  this.unavailableTemporalEngines?.clear();
  const startup=initialTrialGraphics(settings,this.mobileGraphics);
  try{
   this.temporalTrial?.showWebGL();
   const gl=this.renderer.getContext();
   if(this.webglFence&&!this.isWebGLLost()){
    gl.deleteSync(this.webglFence);
    this.webglFence=null;
   }
   const canStartGPU=!this.direct3DCompatibility&&navigator.gpu&&!this.temporalComparison&&!this.cutaway&&!this.xray;
   let gpuFailure;
   const gpuDeadline=performance.now()+28000;
   if(canStartGPU&&requestsTemporalTrial(settings)){
    for(const engine of new Set([settings.temporalEngine,'pmndrs'])){
     if(performance.now()>=gpuDeadline)break;
     if(this.unavailableTemporalEngines?.has(engine))continue;
     const candidate=engine===startup.temporalEngine?startup:{...startup,temporalEngine:engine};
     if(this.trial!==trial)this.setTrial(trial,candidate);
     else this.setQuality(candidate);
     await onFallback(gpuFailure,this.graphics,'webgpu');
     signal.throwIfAborted();
     try{
      await this.prepareWebGPUFrame(candidate,signal,gpuDeadline);
      if(startup!==settings)this.queueTrialGraphicsUpgrade(candidate,engine===settings.temporalEngine?settings:{...settings,temporalEngine:engine});
      return {settings:candidate,requestedSettings:settings,webgpu:true};
     }catch(error){
      signal.throwIfAborted();
      gpuFailure=error?.message||'无法绘制试航';
     }
    }
   }
   const previous=this.temporalTrial;
   if(previous?.framePending){
    try{await withGraphicsDeadline(previous.framePending,2200,signal);}
    catch{signal.throwIfAborted();}
   }
   this.releaseTemporalTrial();
   if(gpuFailure)await onFallback(gpuFailure,effectiveGraphics(startup,this.mobileGraphics),'webgl');
   const result=await selectTrialGraphics(startup,this.mobileGraphics,async(candidate,graphics)=>{
    try{
     await this.waitForTrialContext(signal);
     const draw=()=>{
      signal.throwIfAborted();
      if(this.awaitingRecoveryFrame)candidate=recoveryGraphics(candidate);
      if(this.trial!==trial)this.setTrial(trial,candidate);
      else this.setQuality(candidate);
      this.checkWebGLFrame();
     };
     try{
      draw();
      await this.waitForTrialFrame(signal);
     }catch(error){
      if(!this.isWebGLLost())throw error;
      await this.waitForTrialContext(signal);
      draw();
      await this.waitForTrialFrame(signal);
     }
     return null;
    }catch(error){
     signal.throwIfAborted();
     console.warn('试航画质检测失败',graphics.level,error);
     return error?.message||'无法提交首帧';
    }
   },onFallback);
   if(result.settings){
    if(this.awaitingRecoveryFrame)return {...result,settings:this.qualitySettings,recovered:true};
    if(startup!==settings&&result.settings===startup)this.queueTrialGraphicsUpgrade(startup,settings);
    return {...result,requestedSettings:settings,gpuFailure};
   }

   // At this point WebGL has failed across the available graphics presets.
   // Use the light WebGPU path even when WebGPU was not selected beforehand.
   const fallback={...result,reason:'WebGL '+result.reason};
   if(gpuFailure)return {...fallback,reason:fallback.reason+'；WebGPU '+gpuFailure};
   if(!canStartGPU)return fallback;
   const selected=this.unavailableTemporalEngines?.has('pmndrs')&&requestsTemporalTrial(settings)&&
    !this.unavailableTemporalEngines.has(settings.temporalEngine);
   const emergency={...recoveryGraphics(settings),temporalTrial:true,
    temporalEngine:selected?settings.temporalEngine:'pmndrs',
    upscale:selected?settings.upscale:'balanced'};
   if(this.trial!==trial)this.setTrial(trial,emergency);
   else this.setQuality(emergency);
   await onFallback(result.reason,this.graphics,'webgpu');
   signal.throwIfAborted();
   try{
    await this.prepareWebGPUFrame(emergency,signal,performance.now()+22000);
    return {settings:emergency,requestedSettings:emergency,webgpu:true};
   }catch(error){
    signal.throwIfAborted();
    return {...fallback,reason:fallback.reason+'；WebGPU '+(error?.message||'无法绘制试航')};
   }
  }finally{
   this.checkingTrialGraphics=false;
  }
 }
 checkWebGLFrame(){
  const gl=this.renderer.getContext(),debug=this.renderer.debug;
  if(gl.isContextLost())throw Error('上下文已丢失');
  const previous=debug.onShaderError;
  let shaderError;
  debug.onShaderError=(context,program,vertex,fragment)=>{
   shaderError=Error(context.getShaderInfoLog(vertex)||context.getShaderInfoLog(fragment)||
    context.getProgramInfoLog(program)||'着色器编译失败');
   previous?.(context,program,vertex,fragment);
  };
  try{
   // Discard errors from the earlier dock or a rejected graphics preset.
   // WebGL queues at most one occurrence of any error flag.
   for(let i=0;i<12&&gl.getError()!==gl.NO_ERROR;i++){}
   this.updateRenderScene();
   this.renderWebGL();
   this.queueWebGLFrame();
   const error=gl.getError();
   if(shaderError)throw shaderError;
   if(gl.isContextLost())throw Error('上下文已丢失');
   if(error!==gl.NO_ERROR)throw Error('绘制错误 '+error);
  }finally{
   debug.onShaderError=previous;
   this.renderer.setRenderTarget(null);
  }
 }
 tryTemporalTrial(timestamp){
  if(!this.canUseTemporalTrial()){
   const previous=this.temporalTrial;
   if(previous?.framePending){
    if(timestamp-previous.frameStarted<2200)return true;
    this.releaseTemporalTrial();
   }else previous?.hide();
   return false;
  }
  const requested=this.qualitySettings.temporalEngine;
  const engine=this.unavailableTemporalEngines?.has(requested)?'pmndrs':requested;
  if(this.temporalTrial&&this.temporalTrial.engine!==engine){
   this.releaseTemporalTrial();
   this.host.dispatchEvent(new Event('haisi-render-capabilities',{bubbles:true}));
  }
  if(this.temporalTrial){
   const active=this.temporalTrial;
   try{
    active.render(this.graphics.upscaleRatio,timestamp);
    return true;
   }catch(error){
    this.temporalTrial=null;
    active.dispose();
    this.recordTemporalFailure(engine,error);
   }
  }else if(!this.unavailableTemporalEngines?.has(engine)){
   const trial=this.trial,pending=this.temporalTrialPending;
   if(pending?.trial===trial&&pending.engine===engine)return true;
   const request={trial,engine};
   this.temporalTrialPending=request;
   const current=()=>this.temporalTrialPending===request&&this.canUseTemporalTrial()&&
    !this.checkingTrialGraphics&&this.trial===trial&&this.qualitySettings.temporalEngine===requested;
   const work=this.createTemporalTrial(engine);
   withGraphicsDeadline(work,45000).then(next=>{
    if(!current()){next.dispose();return;}
    this.useTemporalTrial(next);
   }).catch(error=>{
    void work.then(next=>{if(this.temporalTrial!==next&&!next.disposed)next.dispose();},()=>{});
    if(current())this.recordTemporalFailure(engine,error);
   }).finally(()=>{
    if(this.temporalTrialPending!==request)return;
    this.temporalTrialPending=null;
    this.host.dispatchEvent(new Event('haisi-render-capabilities',{bubbles:true}));
   });
   this.host.dispatchEvent(new Event('haisi-render-capabilities',{bubbles:true}));
   return true;
  }
  return false;
 }
 resize(){
  const w=this.host.clientWidth,h=this.host.clientHeight;
  if(!w||!h)return;
  this.camera.aspect=w/h;
  this.camera.updateProjectionMatrix();
  const gl=this.renderer.getContext();
  if(gl.isContextLost()){
   this.upscaler.outputSize.set(Math.max(2,Math.round(w*this.graphics.scale)),Math.max(2,Math.round(h*this.graphics.scale)));
   return;
  }
  this.viewportLimit??=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  const max=this.renderer.capabilities.maxTextureSize;
  const pixelBudget=this.direct3DCompatibility?1500000:this.graphics?.level==='ultra'?4000000:3000000;
  const scale=Math.min(this.graphics?.scale||1,Math.sqrt(pixelBudget/(w*h)),
   Math.min(max,this.viewportLimit[0])/w,Math.min(max,this.viewportLimit[1])/h);
  // Assigning canvas dimensions clears its contents, even at the same size.
  if(w!==this.viewportWidth||h!==this.viewportHeight||scale!==this.renderer.getPixelRatio()){
   this.viewportWidth=w;this.viewportHeight=h;
   this.renderer.setDrawingBufferSize(w,h,scale);
   this.renderer.domElement.style.width=w+'px';
   this.renderer.domElement.style.height=h+'px';
  }
  this.upscaler.resize(this.graphics?.upscaleRatio??1,this.graphics);
 }
 animate(timestamp=performance.now()){
  requestAnimationFrame(next=>this.animate(next));
  const frameDelta=this.clock.getDelta(),dt=Math.min(frameDelta,.1);
  if(this.draftViewOpen||this.checkingTrialGraphics)return;
  for(const tower of this.lighthouses)tower.update(frameDelta);
  const lost=this.isWebGLLost();
  const visibleTemporal=this.temporalTrial?.canvas.hidden===false;
  if(lost&&!this.canUseTemporalTrial())return;
  if(this.awaitingRecoveryFrame&&!lost&&!visibleTemporal){
   if(!this.pollWebGLFrame())return;
   this.updateRenderScene();
   this.renderWebGL();
   if(this.isWebGLLost())return;
   this.queueWebGLFrame();
   this.awaitingRecoveryFrame=false;
   this.recoveryFrameSubmitted=true;
   return;
  }
  if(this.recoveryFrameSubmitted&&!visibleTemporal){
   if(!this.pollWebGLFrame())return;
   this.recoveryFrameSubmitted=false;
   this.recoveryStatus.hidden=true;
   this.events.graphicsRecovered?.(this.qualitySettings);
  }
  if(!lost||visibleTemporal){
   this.elapsed=(this.elapsed||0)+dt;
   this.events.frame?.(dt);
  }
  const next=nextRenderTime(timestamp,this.renderAt,this.graphics.fps);
  if(next===null)return;
  this.renderAt=next;
  this.updateRenderScene();
  if(this.tryTemporalTrial(timestamp)){
   if(this.temporalTrial?.canvas.hidden===false){
    if(lost&&this.recoveryStatus)this.recoveryStatus.hidden=true;
    if(!lost)this.maybeUpgradeTrialGraphics(this.temporalTrial);
   }
   return;
  }
  if(lost){
   if(this.recoveryStatus)this.recoveryStatus.hidden=false;
   return;
  }
  if(!this.pollWebGLFrame())return;
  if(this.maybeUpgradeTrialGraphics())return;
  this.renderWebGL();
  if(this.trial)this.queueWebGLFrame();
 }
 maybeUpgradeTrialGraphics(temporal){
  if(this.trialGraphicsProbe){
   const probe=this.trialGraphicsProbe;
   if(!this.trial||this.qualitySettings!==probe.candidate)this.trialGraphicsProbe=null;
   else{
    if(temporal){
     if(probe.lastTemporalFrame===temporal.completedFrameCount)return false;
     probe.lastTemporalFrame=temporal.completedFrameCount;
    }
    const duration=temporal?temporal.completedFrameDuration:this.completedWebGLFrame;
    if(duration>200||(!temporal&&this.webglSyncUnavailable))probe.slow++;
    if(probe.slow>=2||(!temporal&&this.webglSyncUnavailable)){
     this.trialGraphicsUpgrade=this.trialGraphicsProbe=null;
     this.setQuality(probe.previous);
     return false;
    }
    if(++probe.frames<4)return false;
    this.trialGraphicsProbe=null;
   }
  }
  const upgrade=this.trialGraphicsUpgrade;
  if(!upgrade)return false;
  if(!this.trial||this.qualitySettings!==upgrade.current||(!temporal&&this.webglSyncUnavailable)){
   this.trialGraphicsUpgrade=null;
   return false;
  }
  if(temporal){
   if(upgrade.lastTemporalFrame===temporal.completedFrameCount)return false;
   upgrade.lastTemporalFrame=temporal.completedFrameCount;
  }
  const frameTime=temporal?temporal.completedFrameDuration:this.completedWebGLFrame;
  // Advance one preset after enough promptly presented frames. The trial
  // already runs if the scene needs to stay at the lighter setting.
  if(frameTime===undefined||frameTime>45){
   upgrade.frames=0;
   return false;
  }
  if(++upgrade.frames<6)return false;
  const candidate=upgrade.steps.shift();
  try{
   this.setQuality(candidate);
   if(!temporal)this.checkWebGLFrame();
  }catch(error){
   this.trialGraphicsUpgrade=null;
   if(!this.isWebGLLost()){
    console.warn('未能提高本次试航画质',error);
    this.setQuality(upgrade.current);
   }
   return false;
  }
  this.trialGraphicsProbe={candidate,previous:upgrade.current,frames:0,slow:0,
   lastTemporalFrame:temporal?.completedFrameCount};
  this.completedWebGLFrame=undefined;
  if(upgrade.steps.length){
   upgrade.current=candidate;
   upgrade.frames=0;
  }else this.trialGraphicsUpgrade=null;
  return true;
 }
 updateRenderScene(){
  if(this.buildSite?.root.visible)this.buildSite.update(this.elapsed);
  this.updateTrialVisual();
  this.cgMarker.visible=this.showCG;
  this.cgMarker.position.set(...(this.trial?.cg||this.stats?.cg||[0,1,0]));
  this.controls.update();
  updateBoatLights(this);
  const lighthouseShadows=this.night&&this.qualitySettings.shadow!=='off';
  this.renderer.shadowMap.enabled=this.sun.castShadow||lighthouseShadows;
  for(const tower of this.lighthouses){
   tower.setNight(this.night);
   tower.spot.castShadow=tower.shadows&&lighthouseShadows;
  }
  this.sky.position.copy(this.camera.position);
  if(this.outline.visible&&this.selection?.kind==='part')this.outline.setFromObject(this.partNodes.get(this.selection.id));
  this.terrain.update(this.trial?new T.Vector3(...this.trial.position):new T.Vector3(),this.graphics);
 }
 renderWebGL(){
  this.water.update(this.trial,this.elapsed);
  this.water.updateSpray(this.trial,this.elapsed);
  this.water.render(this.upscaler.input??null,this.renderSize);
  this.upscaler.present(this.camera,this.water.shared.lightDirection.value,this.trial?.time??this.elapsed,
    Boolean(this.buildSite?.root.visible),this.water.shared,this.shafts);
 }
}
