import {inspectSeams} from './seams.js';
import {patchGeometry} from './patch-geometry.js';
import {openingFlow} from './water-waves.js';
import {spectralSampler} from './spectral-ocean.js';
import {jointNetwork} from './joint-network.js';
import * as C from '../vendor/cannon-es.js';
import {SeaTrial as FloodModel} from './simulation-v2.js';
import {clamp,buoyancySamples,solidSamples,partCenter,partDimensions,partMass,hullPoint,section} from './design.js';
import {attachmentGraph,connectedGroups,descendants,REEFS,rotateVector,HULL} from './structure.js';
import {timberVolume} from './timber-volume.js';
import {floodTimber,transferSeams,timberWaterMasses,timberInternalSurface} from './timber-flood.js';
import {hasTimberShape,timberGeometry,scaledWood} from './timber-geometry.js';
import {aeroForce,sailGeometry} from './sail-geometry.js';
export {wave} from './simulation-v2.js';
import {wave} from './simulation-v2.js';
export const rotate=rotateVector;
const RHO=1025,G=9.81,vec=a=>new C.Vec3(...a),arr=v=>[v.x,v.y,v.z];
const quat=a=>new C.Quaternion().setFromEuler(...a,'YZX');
const plus=(a,b)=>a.map((v,i)=>v+b[i]);
const radians=Math.PI/180;

export class SeaTrial extends FloodModel{
 constructor(design,env={wind:9,windAngle:120,wave:.25},preparedStats){
  super(design,env,preparedStats);this.graph=attachmentGraph(this.design);this.broken=new Set();this.groups=[];this.partGroup=new Map();this.partsById=new Map(this.design.parts.map(p=>[p.id,p]));this.samples=buoyancySamples(this.design,40,14,true,{includeSolids:false});this.events=[];this.detached=0;this.structuralLoads=new Map();this.overload=new Map();this.health=new Map(this.design.parts.map(p=>[p.id,1]));this.floatWater=new Map();this.floatHoles=[];this._rebuild=false;this._pendingCollisions=[];this._collisionTimes=new Map();this.tick=0;
  if(!this.graph.nodes.length)throw Error('蓝图中没有可下水的结构');this.physics=new C.World({gravity:new C.Vec3(0,-G,0),allowSleep:false});this.physics.broadphase=new C.SAPBroadphase(this.physics);this.physics.broadphase.useBoundingBoxes=true;this.physics.solver.iterations=12;this.physics.defaultContactMaterial.friction=.35;this.physics.defaultContactMaterial.restitution=.12;
  this.seaDepth=clamp(Number(env.seaDepth)||100,1,10000);this.environment.seaDepth=this.seaDepth;
  const floor=new C.Body({mass:0,shape:new C.Plane()});floor.quaternion.setFromEuler(-Math.PI/2,0,0);floor.position.y=-this.seaDepth;floor.obstacle='seabed';this.physics.addBody(floor);
  for(const r of REEFS){const reef=new C.Body({mass:0,shape:new C.Sphere(r.radius),position:new C.Vec3(r.x,r.height-r.radius,r.z)});reef.obstacle=r.id;this.physics.addBody(reef);}
  if(design.hull.enabled===false){this.columns=[];this.comp={bays:[],connections:[]};this.water=[];this.levels=[];}
  this.solidSamples=solidSamples(this.design);this.baseSamples=this.samples.filter(p=>!p.cavity);this.timberWater=new Map();this.timberHoles=[];this.seamHoles=[];this.seamTransfers=[];this.timber={chambers:[]};this.timberLiquids=new Map();
  const initialSheet=Math.sin((env.windAngle??120)*radians)<0?-28:28;
  this.rigs=new Map(this.design.parts.filter(p=>p.rig).map(p=>[p.id,{geometry:sailGeometry(p.rig,p.scale),sheet:initialSheet}]));
  this.dryPartData=new Map(this.design.parts.map(p=>[p.id,{
   mass:partMass(p,this.design.hull),center:partCenter(p,this.design.hull),size:partDimensions(p,this.design.hull)
  }]));
  this.jointPaths=new Map();
  this.jointPathVersion=0;
  this.buildBodies();this.syncPose();this.metrics={...this.metrics,loose:this.graph.loose.length,broken:0,stress:0,water:0};
 }
 bodyOrigin(group){return group.body.position.vsub(group.body.quaternion.vmult(vec(group.cg)));}
 bodyPoint(group,point){return group.body.quaternion.vmult(vec(point).vsub(vec(group.cg))).vadd(group.body.position);}
 world(local,owner=HULL){const group=this.partGroup.get(owner)||this.root;if(!group)return [...local];return arr(this.bodyPoint(group,local));}
 designPoint(world,owner=HULL){const group=this.partGroup.get(owner)||this.root;if(!group)return [...world];const inverse=group.body.quaternion.inverse();return arr(inverse.vmult(vec(world).vsub(group.body.position)).vadd(vec(group.cg)));}
 partPose(id){const group=this.partGroup.get(id),p=this.partsById.get(id);if(!group||!p)return null;return {position:this.world(p.position,id),quaternion:group.body.quaternion.mult(this.partOrientation(p)).toArray()};}
 partOrientation(p){
  const orientation=quat(p.rotation),rig=this.rigs.get(p.id);
  return rig?orientation.mult(quat([0,rig.sheet*radians,0])):orientation;
 }
 setSheet(id,angle){
  if(!Number.isFinite(angle))return;
  for(const [part,rig] of this.rigs)if(id==='all'||part===id)rig.sheet=clamp(angle,-85,85);
 }
 applySail(part,group,wind){
  const rig=this.rigs.get(part.id),body=group.body,orientation=this.partOrientation(part);
  const forward=body.quaternion.vmult(new C.Vec3(1,0,0)),right=body.quaternion.vmult(new C.Vec3(0,0,1));
  const center=this.bodyPoint(group,this.dryPartData.get(part.id).center);
  const total=new C.Vec3(),flow=new C.Vec3(),moment=new C.Vec3();
  for(const panel of rig.geometry.panels){
   const local=arr(orientation.vmult(vec(panel.center))).map((x,i)=>x+part.position[i]);
   const position=this.bodyPoint(group,local),offset=position.vsub(body.position);
   const air=wind.vsub(body.velocity.vadd(body.angularVelocity.cross(offset)));
   const normal=body.quaternion.vmult(orientation.vmult(vec(panel.normal)));
   const load=aeroForce(panel,arr(normal),arr(air),rig.geometry.aspect,this.throttle);
   this.apply(load,local,part.id);
   flow.vadd(air.scale(panel.area),flow);
   total.vadd(vec(load),total);
   moment.vadd(position.vsub(center).cross(vec(load)),moment);
  }
  flow.scale(1/rig.geometry.planArea,flow);
  rig.moment=moment;
  rig.load={sheet:rig.sheet,drive:forward.dot(total),side:right.dot(total),wind:flow.length(),
   flow:[flow.dot(forward),flow.dot(right)]};
 }
 buildBodies(){
  const old=this.groups,oldMap=new Map(this.partGroup),groups=connectedGroups(this.graph.nodes,this.graph.edges,this.broken);this.groups=[];this.partGroup=new Map();
  for(const ids of groups){
   const reference=oldMap.get(ids[0])||this.root;const orientation=reference?reference.body.quaternion.clone():new C.Quaternion(),origin=reference?this.bodyOrigin(reference):new C.Vec3(0,-clamp(this.stats.draft,-2,this.design.hull.enabled===false?1.5:4),0);
   const group={ids,cg:[0,0,0],dryCG:[0,0,0],dryMass:0,mass:0,body:null};
   for(const id of ids){const p=this.partsById.get(id),mass=id===HULL?this.stats.timberMass:partMass(p,this.design.hull),center=id===HULL?[0,1.65,0]:partCenter(p,this.design.hull);group.dryMass+=mass;group.dryCG=group.dryCG.map((v,i)=>v+center[i]*mass);}
   group.dryMass=Math.max(.1,group.dryMass);group.dryCG=group.dryCG.map(v=>v/group.dryMass);group.cg=[...group.dryCG];group.mass=group.dryMass;
   const body=new C.Body({mass:group.mass,position:origin.vadd(orientation.vmult(vec(group.cg))),quaternion:orientation,linearDamping:.015,angularDamping:.72});group.body=body;body.group=group;body.collisionFilterGroup=2;body.collisionFilterMask=-1;
   for(const id of ids){this.partGroup.set(id,group);if(id===HULL)this.addHullShapes(group);else this.addPartShape(group,this.partsById.get(id));}
   if(reference){body.angularVelocity.copy(reference.body.angularVelocity);const offset=body.position.vsub(reference.body.position);body.velocity.copy(reference.body.velocity.vadd(reference.body.angularVelocity.cross(offset)));}
   this.setInertia(group);body.addEventListener('collide',e=>this.onCollision(group,e));this.physics.addBody(body);this.groups.push(group);
  }
  for(const group of old)this.physics.removeBody(group.body);
  this.root=this.partGroup.get(HULL)||this.partGroup.get(this.graph.root[0])||this.groups[0];this.detached=this.design.parts.filter(p=>this.partGroup.get(p.id)!==this.root).length;
  this.sampleChambers=new WeakMap();const previous=this.timber;this.timber=timberVolume(this.design,groups);const nextWater=new Map();for(const c of this.timber.chambers){const old=previous.chambers.find(p=>p.id===c.id)||previous.chambers.filter(p=>p.members.includes(c.owner)).sort((a,b)=>Math.hypot(...a.center.map((v,i)=>v-c.center[i]))-Math.hypot(...b.center.map((v,i)=>v-c.center[i])))[0];nextWater.set(c.id,Math.min(c.volume,(this.timberWater.get(old?.id)||0)*(old?.id===c.id?1:Math.min(1,c.volume/(old?.volume||1)))));}this.timberWater=nextWater;this.samples=[...this.baseSamples,...this.timber.chambers.flatMap(c=>c.samples)];
  for(const group of this.groups)this.updateMass(group);this.refreshSeamHoles();
 }
 refreshSeamHoles(){this.seamHoles=[];this.seamTransfers=[];if(this.design.hull.enabled!==false||!this.timber.chambers.length)return;for(const seam of inspectSeams(this.design).leaks){if(this.partGroup.get(seam.a)!==this.partGroup.get(seam.b))continue;let mapped=false;for(const seg of seam.segments){if(mapped)break;for(const t of [.2,.5,.8]){const left=seg.quad[0].map((x,i)=>x+(seg.quad[3][i]-x)*t),right=seg.quad[1].map((x,i)=>x+(seg.quad[2][i]-x)*t),point=left.map((x,i)=>(x+right[i])/2),a=this.timber.chambers.find(c=>c.contains(point.map((x,i)=>x+seg.normal[i]*.3))),b=this.timber.chambers.find(c=>c.contains(point.map((x,i)=>x-seg.normal[i]*.3)));if(a&&b&&a!==b){this.seamTransfers.push({a:a.id,b:b.id,local:point,owner:a.owner,area:seam.area,aperture:seam.opening?seam.segments.flatMap(segment=>segment.quad):null});mapped=true;break;}const c=a||b;if(c&&seam.kind==='hull'){this.seamHoles.push({owner:c.owner,cavity:c.id,local:point,area:seam.area,seam:seam.id,aperture:seam.opening?seam.segments.flatMap(segment=>segment.quad):null});mapped=true;break;}}}}
 }
 addBox(group,size,center,rotation=[0,0,0],owner=HULL){const shape=new C.Box(vec(size.map(v=>Math.max(.025,v/2))));shape.owner=owner;group.body.addShape(shape,vec(center).vsub(vec(group.cg)),quat(rotation));}
 addPartShape(group,p){if(p.rig)return;const size=partDimensions(p,this.design.hull);if(hasTimberShape(p)||p.type==='patch'){for(const seg of (p.type==='patch'?patchGeometry(p):timberGeometry(size,scaledWood(p))).segments){const shape=new C.ConvexPolyhedron({vertices:seg.vertices.map(v=>vec(v.map((x,i)=>x-seg.center[i]))),faces:seg.faces.map(f=>[...f])});shape.owner=p.id;const offset=rotate(seg.center,p.rotation).map((v,i)=>v+p.position[i]-group.cg[i]);group.body.addShape(shape,vec(offset),quat(p.rotation));}}else this.addBox(group,size,partCenter(p,this.design.hull),p.rotation,p.id);}
 addHullShapes(group){const h=this.design.hull,n=12,rows=3,dx=h.length/n;for(let i=0;i<n;i++){const x=(i/n+.5/n-.5)*h.length,s=section(h,x);
   for(const side of [-1,1])for(let j=0;j<rows;j++){const a=hullPoint(h,x,j/rows,side),b=hullPoint(h,x,(j+1)/rows,side),center=a.map((v,k)=>(v+b[k])/2),angle=Math.atan2(b[2]-a[2],b[1]-a[1]);this.addBox(group,[dx*.99,Math.hypot(b[1]-a[1],b[2]-a[2]),Math.max(.10,h.thickness)],center,[angle,0,0]);}
   if(h.deck)this.addBox(group,[dx*.99,.14,Math.max(.1,s.width*.99)],[x,s.sheer,0]);
  }}
 setInertia(group){const cg=group.cg,I=[0,0,0],include=(mass,center,size,rotation=[0,0,0],wood=null)=>{const r=center.map((v,i)=>v-cg[i]),R=[[1,0,0],[0,1,0],[0,0,1]].map(v=>rotate(v,rotation)),cov=wood?wood.second.map((v,i)=>v/wood.volume-wood.center[Math.floor(i/3)]*wood.center[i%3]):[size[0]**2/12,0,0,0,size[1]**2/12,0,0,0,size[2]**2/12],diagonal=[0,1,2].map(k=>{let n=0;for(let i=0;i<3;i++)for(let j=0;j<3;j++)n+=R[i][k]*cov[i*3+j]*R[j][k];return n;});I[0]+=mass*(r[1]**2+r[2]**2+diagonal[1]+diagonal[2]);I[1]+=mass*(r[0]**2+r[2]**2+diagonal[0]+diagonal[2]);I[2]+=mass*(r[0]**2+r[1]**2+diagonal[0]+diagonal[1]);};
  for(const id of group.ids)if(id===HULL)include(this.stats.timberMass,[0,1.65,0],[this.design.hull.length,3.3,this.stats.beam]);else{const p=this.partsById.get(id),size=partDimensions(p,this.design.hull);include(partMass(p,this.design.hull),partCenter(p,this.design.hull),size,p.rotation,p.type==='patch'?patchGeometry(p):hasTimberShape(p)?timberGeometry(size,scaledWood(p)):null);}
  for(const item of this.waterMasses(group))include(item.mass,item.center,[2,1,2]);
  group.body.inertia.set(...I.map(v=>Math.max(.05,v)));group.body.invInertia.set(...I.map(v=>1/Math.max(.05,v)));group.body.updateInertiaWorld(true);
 }
 waterMasses(group){const rows=timberWaterMasses(this,group);if(group.ids.includes(HULL))this.water.forEach((v,i)=>{if(v>0)rows.push({mass:v*RHO,center:this.liquidCenters?.[i]||[(this.comp.bays[i].min+this.comp.bays[i].max)/2,Math.max(.2,this.levels[i]/2),0]});});for(const id of group.ids){const volume=this.floatWater.get(id)||0;if(volume>0)rows.push({mass:volume*RHO,center:this.floatLiquids?.get(id)?.cg||partCenter(this.partsById.get(id),this.design.hull)});}return rows;}
 updateMass(group){const rows=this.waterMasses(group),mass=group.dryMass+rows.reduce((v,r)=>v+r.mass,0);const sameMass=Math.abs(mass-group.mass)<.001;if(sameMass&&(!rows.length||this.environment.waterModel!=='fine'))return;let cg=group.dryCG.map(v=>v*group.dryMass);for(const r of rows)cg=cg.map((v,i)=>v+r.center[i]*r.mass);cg=cg.map(v=>v/mass);if(sameMass&&Math.hypot(...cg.map((v,i)=>v-group.cg[i]))<.002)return;const localShift=vec(cg).vsub(vec(group.cg)),worldShift=group.body.quaternion.vmult(localShift);group.body.position.vadd(worldShift,group.body.position);group.body.velocity.vadd(group.body.angularVelocity.cross(worldShift),group.body.velocity);for(const offset of group.body.shapeOffsets)offset.vsub(localShift,offset);group.cg=cg;group.mass=mass;group.body.mass=mass;group.body.updateMassProperties();this.setInertia(group);group.body.updateBoundingRadius();group.body.aabbNeedsUpdate=true;}
 hole(local,area=.08,owner=HULL){if(owner!==HULL){const chamber=this.timber.chambers.filter(c=>c.members.includes(owner)).sort((a,b)=>Math.hypot(...a.center.map((v,i)=>v-local[i]))-Math.hypot(...b.center.map((v,i)=>v-local[i])))[0];if(chamber&&['panel','beam','bulkhead'].includes(this.partsById.get(owner)?.type)){this.timberHoles.push({owner,cavity:chamber.id,local:[...local],area});this.events.push({time:this.time,type:'timber-hole',part:owner});return true;}const p=this.partsById.get(owner);if(p?.type==='float'){this.floatHoles.push({id:Date.now()+Math.random(),local:[...local],area,owner});this.events.push({time:this.time,type:'float-hole',part:owner});}return;}if(this.design.hull.enabled===false)return;super.hole(local,area);}
 repair(){super.repair();this.floatHoles=[];this.timberHoles=[];}
 cut(id){const edge=this.graph.edges.find(e=>(e.id===id||e.b===id||e.a===id)&&!this.broken.has(e.id));if(!edge)return false;this.broken.add(edge.id);this.events.push({time:this.time,type:'joint-broken',part:id,name:this.partsById.get(id)?.name,reason:'cut'});this._rebuild=true;return true;}
 impact(owner,local,impulse=20000,direction=[0,0,-1]){const group=this.partGroup.get(owner)||this.root;if(!group)return;const length=Math.max(.001,Math.hypot(...direction)),j=vec(direction.map(v=>v/length*impulse)),point=this.bodyPoint(group,local);group.body.applyImpulse(j,point.vsub(group.body.position));this.damage(owner,local,impulse);}
 damage(owner,local,impulse){if(owner===HULL){this.hole(local,clamp(impulse/200000,.015,1),HULL);this.events.push({time:this.time,type:'hull-impact',impulse,local:[...local]});return;}const p=this.partsById.get(owner);if(!p)return;const health=clamp((this.health.get(owner)??1)-impulse/Math.max(3000,partMass(p,this.design.hull)*5),0,1);this.health.set(owner,health);this.events.push({time:this.time,type:'part-impact',part:owner,impulse,health});if(p.type==='float'||['panel','beam','bulkhead'].includes(p.type))this.hole(local,clamp(impulse/200000,.02,1),owner);if(health<=0)this.cut(owner);}
 onCollision(group,e){const impact=Math.abs(e.contact.getImpactVelocityAlongNormal());if(impact<.8)return;const key=[group.body.id,e.body.id].sort().join('-');if(this.time-(this._collisionTimes.get(key)??-100)<.7)return;this._collisionTimes.set(key,this.time);const own=e.contact.bi===group.body,eShape=own?e.contact.si:e.contact.sj,offset=own?e.contact.ri:e.contact.rj;const owner=eShape?.owner||group.ids[0],point=group.body.position.vadd(offset);this._pendingCollisions.push({owner,local:this.designPoint(arr(point),owner),impulse:impact*Math.min(group.mass,e.body.mass||group.mass)*.6,obstacle:e.body.obstacle||'part'});}
 floatLiquid(id,volume){const samples=this.samples.filter(p=>p.owner===id),world=samples.map(p=>({p,position:this.world(p.position,id)}));if(!world.length)return {level:-100,cg:partCenter(this.partsById.get(id),this.design.hull)};let lo=Math.min(...world.map(s=>s.position[1]-s.p.height/2))-.01,hi=Math.max(...world.map(s=>s.position[1]+s.p.height/2))+.01;for(let k=0;k<19;k++){const mid=(lo+hi)/2,v=world.reduce((v,s)=>v+clamp((mid-s.position[1])/s.p.height+.5,0,1)*s.p.volume,0);if(v<volume)lo=mid;else hi=mid;}const level=(lo+hi)/2;let v=0,cg=[0,0,0];for(const s of world){const fraction=clamp((level-s.position[1])/s.p.height+.5,0,1),dv=fraction*s.p.volume;v+=dv;cg=cg.map((value,i)=>value+(s.position[i]-(i===1?(1-fraction)*s.p.height/2:0))*dv);}return {level,cg:v>1e-8?this.designPoint(cg.map(c=>c/v),id):partCenter(this.partsById.get(id),this.design.hull)};}
 flood(dt){
  floodTimber(this,dt);transferSeams(this,dt);
  if(this.design.hull.enabled!==false){const all=this.design.parts;this.design.parts=all.filter(p=>this.partGroup.get(p.id)===this.partGroup.get(HULL));for(const c of this.comp.connections){const p=this.partsById.get(c.part);if(!this.design.parts.includes(p))c.area=Math.max(c.area,5);}
   let liquid;try{liquid=super.updateFlood(dt);}finally{this.design.parts=all;}this.liquidCenters=liquid.map(l=>l.cg);
  }
  this.floatLiquids=new Map();for(const p of this.design.parts.filter(p=>p.type==='float'))if(this.floatWater.has(p.id)||this.floatHoles.some(h=>h.owner===p.id))this.floatLiquids.set(p.id,this.floatLiquid(p.id,this.floatWater.get(p.id)||0));
  for(const h of this.floatHoles){const p=this.partsById.get(h.owner),size=partDimensions(p,this.design.hull),capacity=size[0]*size[1]*size[2],water=this.floatWater.get(p.id)||0,point=this.world(h.local,p.id),outside=wave(point[0],point[2],this.time,this.environment),inside=this.floatLiquids.get(p.id).level,flow=openingFlow(h.area,outside,inside,point[1],this.environment.waterModel==='fine')*dt;this.floatWater.set(p.id,clamp(water+flow,0,capacity));}
 }
 apply(force,point,owner,loadOwner=owner){const group=this.partGroup.get(owner);if(!group)return;const f=vec(force),offset=this.bodyPoint(group,point).vsub(group.body.position);group.body.applyForce(f,offset);const prev=this.netForces.get(loadOwner)||[0,0,0];this.netForces.set(loadOwner,plus(prev,force));if(this.networkMoments){const value=this.networkMoments.get(loadOwner)||new C.Vec3();offset.cross(f).vadd(value,value);this.networkMoments.set(loadOwner,value);}}
 recordJointLoad(edge,load,dt){
  const health=this.health.get(edge.b)??1,ratio=load/Math.max(1000,edge.capacity*(.15+.85*health));
  const current=this.structuralLoads.get(edge.b);
  if(!current||current.ratio<ratio)this.structuralLoads.set(edge.b,{load,ratio,capacity:edge.capacity});
  const over=ratio>1?(this.overload.get(edge.id)||0)+dt:Math.max(0,(this.overload.get(edge.id)||0)-dt);
  this.overload.set(edge.id,over);
  if(over>.22){
   this.broken.add(edge.id);
   this.events.push({time:this.time,type:'joint-broken',joint:edge.id,part:edge.b,name:this.partsById.get(edge.b)?.name,load,reason:'overload'});
   this._rebuild=true;
  }
  return ratio;
 }
 evaluateNetwork(dt){
  let peak=0;
  for(const group of this.groups){
   if(group.ids.length<2)continue;
   if(!group.solveJoints){
    const edges=this.graph.edges.filter(edge=>!this.broken.has(edge.id)&&this.partGroup.get(edge.a)===group&&this.partGroup.get(edge.b)===group);
    const masses=group.ids.map(id=>this.dryPartData.get(id)?.mass??this.stats.timberMass);
    group.solveJoints=jointNetwork(group.ids,edges,masses);
    group.solveJointCouples=jointNetwork(group.ids,edges,masses,edge=>Math.sqrt(edge.capacity/1000)*Math.max(.35,edge.radius)**2);
    group.jointNodeIndex=new Map(group.ids.map((id,index)=>[id,index]));
   }
   const forces=group.ids.map(id=>vec(this.netForces.get(id)||[0,0,0]));
   const totalForce=new C.Vec3();
   for(const force of forces)totalForce.vadd(force,totalForce);
   const wrench=group.ids.map((id,index)=>{
    const data=this.dryPartData.get(id);
    const moment=this.networkMoments.get(id)||new C.Vec3();
    const sail=this.rigs.get(id)?.moment;
    const center=data?.center??[0,1.65,0];
    const arm=this.bodyPoint(group,center).vsub(group.body.position);
    const inertialForce=totalForce.scale((data?.mass??this.stats.timberMass)/group.dryMass);
    return [...arr(forces[index]),...arr((sail?moment.vadd(sail):moment).vsub(arm.cross(inertialForce)))];
   });
   const distributed=group.solveJoints(wrench);
   // An edge force already carries a moment about the body origin.
   // Route only the remaining moment as a joint couple.
   const couples=wrench.map(load=>vec(load.slice(3)));
   for(const {edge,load} of distributed){
    const force=vec(load.slice(0,3));
    const offset=this.bodyPoint(group,edge.point).vsub(group.body.position);
    const carried=offset.cross(force);
    const a=couples[group.jointNodeIndex.get(edge.a)],b=couples[group.jointNodeIndex.get(edge.b)];
    a.vsub(carried,a);
    b.vadd(carried,b);
   }
   const moments=group.solveJointCouples(couples.map(moment=>[0,0,0,...arr(moment)]));
   for(const [index,{edge,load}] of distributed.entries()){
    const force=vec(load.slice(0,3)),moment=vec(moments[index].load.slice(3));
    peak=Math.max(peak,this.recordJointLoad(edge,force.length()+moment.length()/Math.max(.35,edge.radius),dt));
   }
  }
  return peak;
 }
 jointLoadMembers(group,edge){
  if(this.jointPathVersion!==this.broken.size){
   this.jointPaths.clear();
   this.jointPathVersion=this.broken.size;
  }
  if(!this.jointPaths.has(edge.id)){
   const otherEdges=this.graph.edges.filter(candidate=>candidate.id!==edge.id&&!this.broken.has(candidate.id));
   const side=connectedGroups(group.ids,otherEdges).find(ids=>ids.includes(edge.b));
   this.jointPaths.set(edge.id,side&&!side.includes(edge.a)?side:[edge.b]);
  }
  return this.jointPaths.get(edge.id);
 }
 evaluateJoints(dt){
  this.structuralLoads.clear();
  if(this.networkMoments)return this.evaluateNetwork(dt);
  let peak=0;
  const worldCenters=new Map();
  for(const edge of this.graph.edges){
   if(this.broken.has(edge.id))continue;
   const group=this.partGroup.get(edge.b);
   if(!group||this.partGroup.get(edge.a)!==group)continue;
   const joint=this.bodyPoint(group,edge.point),force=new C.Vec3(),moment=new C.Vec3();
   for(const id of this.jointLoadMembers(group,edge)){
    if(this.partGroup.get(id)!==group)continue;
    const f=vec(this.netForces.get(id)||[0,0,0]);
    if(!worldCenters.has(id))worldCenters.set(id,this.bodyPoint(group,this.dryPartData.get(id)?.center||[0,1.65,0]));
    force.vadd(f,force);
    moment.vadd(worldCenters.get(id).vsub(joint).cross(f),moment);
    const sailMoment=this.rigs.get(id)?.moment;
    if(sailMoment)moment.vadd(sailMoment,moment);
   }
   const load=force.length()+moment.length()/Math.max(.35,edge.radius);
   peak=Math.max(peak,this.recordJointLoad(edge,load,dt));}
  return peak;
 }
 syncPose(){if(!this.root)return;this.position=arr(this.bodyOrigin(this.root));this.quaternion=this.root.body.quaternion.toArray();const euler=new C.Vec3();this.root.body.quaternion.toEuler(euler,'YZX');this.angles=arr(euler);this.velocity=arr(this.root.body.velocity);this.omega=arr(this.root.body.angularVelocity);this.cg=[...this.root.cg];}
 step(dt){if(this.paused)return;this.time+=dt;this.tick++;if(this._rebuild){this.buildBodies();this._rebuild=false;}
  this.syncPose();this.flood(dt);if(this.tick%6===0)for(const group of this.groups)this.updateMass(group);
  this.netForces=new Map([...this.dryPartData].map(([id,properties])=>[id,[0,-properties.mass*G,0]]));let buoyancy=0;for(const c of this.timber.chambers){const old=this.netForces.get(c.owner)||[0,0,0];old[1]-=(this.timberWater.get(c.id)||0)*RHO*G;this.netForces.set(c.owner,old);}
  if(this.design.loadDistribution==='shell-support'){
   this.networkMoments=new Map();
   for(const [id,force] of this.netForces){
    const group=this.partGroup.get(id);
    const center=this.dryPartData.get(id)?.center;
    if(group&&center)this.networkMoments.set(id,this.bodyPoint(group,center).vsub(group.body.position).cross(vec(force)));
   }
  }
  const seaHeight=this.environment.oceanModel==='spectrum'
    ?spectralSampler(this.environment,this.time):(x,z)=>wave(x,z,this.time,this.environment);
  for(const sample of this.samples){const group=this.partGroup.get(sample.owner);if(!group)continue;const point=this.world(sample.position,sample.owner),internal=sample.cavity?null:timberInternalSurface(this,point,sample),depth=(internal??seaHeight(point[0],point[2]))-point[1],fraction=clamp(depth/sample.height+.5,0,1);if(!fraction)continue;const magnitude=sample.volume*fraction*RHO*G;this.apply([0,magnitude,0],sample.position,sample.owner,this.design.loadDistribution==='shell-support'?sample.support:undefined);if(group===this.root)buoyancy+=magnitude;}
  for(const sample of this.solidSamples){const group=this.partGroup.get(sample.owner),point=this.world(sample.position,sample.owner);let surface=timberInternalSurface(this,point,sample)??seaHeight(point[0],point[2]);if(this.partGroup.has(HULL)){const local=this.designPoint(point,HULL),s=section(this.design.hull,local[0]),t=clamp((local[1]-s.keel)/(s.sheer-s.keel),0,1),half=s.width/2*(.035+.965*t**s.flare),inside=Math.abs(local[0])<this.design.hull.length/2&&Math.abs(local[2])<half&&local[1]>=s.keel&&local[1]<=s.sheer;if(inside){if(group===this.partGroup.get(HULL))continue;const i=this.comp.bays.findIndex(b=>local[0]>=b.min&&local[0]<=b.max);if(i<0||this.water[i]<.001)continue;const level=this.levels[i]-Math.tan(this.angles[0])*local[2]-Math.tan(this.angles[2])*local[0];surface=this.world([local[0],level,local[2]],HULL)[1];}}const fraction=clamp((surface-point[1])/sample.height+.5,0,1);if(fraction){const magnitude=sample.volume*fraction*RHO*G;this.apply([0,magnitude,0],sample.position,sample.owner);if(group===this.root)buoyancy+=magnitude;}}
  const wr=(this.environment.windAngle??120)*radians,wind=[Math.cos(wr)*(this.environment.wind??9),0,Math.sin(wr)*(this.environment.wind??9)],air=vec(wind);
  for(const [id] of this.rigs)this.applySail(this.partsById.get(id),this.partGroup.get(id),air);
  for(const p of this.design.parts){const group=this.partGroup.get(p.id),body=group.body,{size,center}=this.dryPartData.get(p.id),fw=body.quaternion.vmult(new C.Vec3(1,0,0)),rel=[wind[0]-body.velocity.x,0,wind[2]-body.velocity.z],windSpeed=Math.hypot(rel[0],rel[2]);let force=null;
   if(p.type==='sail'&&!p.rig){const incidence=Math.acos(clamp(-(rel[0]*fw.x+rel[2]*fw.z)/Math.max(.01,windSpeed),-1,1)),eff=clamp((incidence-.45)/.8,0,1),pressure=.5*1.225*windSpeed**2*size[0]*size[1]*.79*this.throttle*Math.abs(Math.cos(p.rotation[1]));force=[fw.x*pressure*eff*.85+rel[0]/Math.max(.01,windSpeed)*pressure*.18,0,fw.z*pressure*eff*.85+rel[2]/Math.max(.01,windSpeed)*pressure*.18];}
   else if(p.type==='engine'){const thrust=rotate([6500*p.scale[0]*p.scale[1]*p.scale[2]*this.throttle,0,0],p.rotation);force=arr(body.quaternion.vmult(vec(thrust)));}
   else if(p.type==='rudder'){
    const pivot=this.bodyPoint(group,center),offset=pivot.vsub(body.position);
    const flow=body.velocity.vadd(body.angularVelocity.cross(offset));
    const advance=flow.dot(fw);
    const outside=seaHeight(pivot.x,pivot.z);
    const immersed=clamp((outside-pivot.y)/size[1]+.5,0,1);
    const bladeAngle=this.rudder*.55;
    const lift=-.5*RHO*size[1]*size[2]*immersed*advance*Math.abs(advance)*Math.sin(2*bladeAngle)*1.3;
    force=arr(body.quaternion.vmult(new C.Vec3(0,0,lift)));
   }
   if(force)this.apply(force,center,p.id);
  }
  for(const group of this.groups){
   const {body,mass}=group,root=group===this.root;
   const forward=body.quaternion.vmult(new C.Vec3(1,0,0)),side=body.quaternion.vmult(new C.Vec3(0,0,1));
   const longitudinal=body.velocity.dot(forward),lateral=body.velocity.dot(side);
   const length=root?this.design.hull.length:3,beam=root?this.stats.beam:1.5;
   const draft=root?Math.max(.25,-this.position[1]):.5;
   // A detached lightweight part can shed momentum quickly. Keep explicit
   // drag from reversing its velocity in one step.
   const dampingLimit=.92*mass/dt;
   const forwardDamping=Math.min(.5*RHO*(root?.11:.4)*beam*draft*Math.abs(longitudinal),dampingLimit);
   const sideDamping=Math.min(.5*RHO*.85*length*draft*Math.abs(lateral),dampingLimit);
   const drag=forward.scale(-longitudinal*forwardDamping).vadd(side.scale(-lateral*sideDamping));
   body.force.vadd(drag,body.force);
   if(body.position.y<4)body.force.y-=body.velocity.y*mass*1.8;
  }
  const stress=this.evaluateJoints(dt);this.physics.step(dt);for(const impact of this._pendingCollisions.splice(0)){this.damage(impact.owner,impact.local,impact.impulse);this.events.push({time:this.time,type:'collision',...impact});}
  this.syncPose();const heel=this.angles[0]*180/Math.PI,trim=this.angles[2]*180/Math.PI;let freeboard=Infinity;for(const c of this.columns.filter((_,i)=>i%14===0||i%14===13)){const p=this.world([c.x,c.top,c.z]);freeboard=Math.min(freeboard,p[1]-seaHeight(p[0],p[2]));}if(!this.columns.length)for(const p of this.design.parts.filter(p=>p.type==='float'&&this.partGroup.get(p.id)===this.root)){const point=this.world(plus(p.position,[0,partDimensions(p,this.design.hull)[1],0]),p.id);freeboard=Math.min(freeboard,point[1]-seaHeight(point[0],point[2]));}
  for(const c of this.timber.chambers.filter(c=>this.partGroup.get(c.owner)===this.root))for(const local of c.rim){const point=this.world(local,c.owner);freeboard=Math.min(freeboard,point[1]-seaHeight(point[0],point[2]));}
  this.peakHeel=Math.max(this.peakHeel,Math.abs(heel));this.sunk=this.position[1]<-30;const water=this.water.reduce((a,b)=>a+b,0)+[...this.floatWater.values()].reduce((a,b)=>a+b,0)+[...this.timberWater.values()].reduce((a,b)=>a+b,0);this.metrics={speed:Math.hypot(this.velocity[0],this.velocity[2])*1.94384,heel,trim,water,freeboard:Number.isFinite(freeboard)?freeboard:0,distance:Math.hypot(this.position[0],this.position[2]),buoyancy,mass:this.groups.reduce((m,g)=>m+g.mass,0),heading:((this.angles[1]*180/Math.PI)%360+360)%360,loose:this.detached,broken:this.broken.size,stress};if(this.rigs.size)this.metrics.sailLoads=Object.fromEntries([...this.rigs].map(([id,rig])=>[id,rig.load]));if(this.tick%30===0)this.track.push({time:this.time,...this.metrics,position:[...this.position]});
 }
}
