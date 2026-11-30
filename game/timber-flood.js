import {clamp,partDimensions,partCenter} from './design.js';
import {wave,openingFlow,rangedOpeningFlow} from './water-waves.js';
const RHO=1025;
export function timberSurface(liquid,x,z){
 return liquid?.slope ? liquid.level+liquid.slope[0]*(x-liquid.center[0])+liquid.slope[1]*(z-liquid.center[2]) :
  liquid?.level??-Infinity;
}

export function timberLiquid(s,c,volume,slope){
 const center=slope?s.world(c.center,c.owner):null;
 const points=c.samples.map(p=>{
  const world=s.world(p.position,c.owner);
  const elevation=slope?world[1]-slope[0]*(world[0]-center[0])-slope[1]*(world[2]-center[2]):world[1];
  return {p,world,elevation};
 });
 let lo=Infinity,hi=-Infinity;
 for(const {p,elevation} of points){lo=Math.min(lo,elevation-p.height/2);hi=Math.max(hi,elevation+p.height/2);}
 for(let i=0;i<16;i++){
  const mid=(lo+hi)/2;let v=0;
  for(const {p,elevation} of points)v+=clamp((mid-elevation)/p.height+.5,0,1)*p.volume;
  if(v<volume)lo=mid;else hi=mid;
 }
 const level=(lo+hi)/2;let total=0,cg=[0,0,0];
 for(const {p,world,elevation} of points){
  const fraction=clamp((level-elevation)/p.height+.5,0,1),v=fraction*p.volume;
  total+=v;cg=cg.map((x,i)=>x+(world[i]-(i===1?(1-fraction)*p.height/2:0))*v);
 }
 return {level,slope,center,cg:total>1e-7?s.designPoint(cg.map(v=>v/total),c.owner):c.center};
}

function advanceSlosh(s,dt){
 s.sloshVelocity??=new WeakMap();
 const previous=s.slosh??new Map(),next=new Map(),acceleration=new Map();
 for(const c of s.timber.chambers){
  const group=s.partGroup.get(c.owner);
  if(!group)continue;
  if(!acceleration.has(group)){
   const current=[group.body.velocity.x,group.body.velocity.z],prior=s.sloshVelocity.get(group)??current;
   acceleration.set(group,current.map((value,i)=>clamp((value-prior[i])/dt,-6,6)));
   s.sloshVelocity.set(group,current);
  }
  const state=previous.get(c.id)??{slope:[0,0],rate:[0,0]};
  const frequency=Math.sqrt(9.81/Math.max(.65,Math.cbrt(c.volume)));
  for(let i=0;i<2;i++){
   const equilibrium=clamp(-acceleration.get(group)[i]/9.81,-.25,.25);
   state.rate[i]+=dt*(frequency**2*(equilibrium-state.slope[i])-1.3*frequency*state.rate[i]);
   state.slope[i]=clamp(state.slope[i]+dt*state.rate[i],-.25,.25);
  }
  next.set(c.id,state);
 }
 s.slosh=next;
}

export function floodTimber(s,dt){
 const fine=s.environment.waterModel==='fine';
 if(fine)advanceSlosh(s,dt);
 s.timberLiquids=new Map();
 for(const c of s.timber.chambers){
  let water=s.timberWater.get(c.id)||0;
  const liquid=water>0?timberLiquid(s,c,water,fine?s.slosh.get(c.id)?.slope:undefined):{level:-Infinity,cg:c.center};
  s.timberLiquids.set(c.id,liquid);
  if(c.openTop){let head=0;for(const local of c.rim){const p=s.world(local,c.owner),sea=wave(p[0],p[2],s.time,s.environment);head=Math.max(head,sea-Math.max(p[1],timberSurface(liquid,p[0],p[2])));}if(head>0)water+=.7*1.5*head**1.5*dt;}
  for(const hole of [...s.timberHoles,...(s.seamHoles||[])].filter(h=>h.cavity===c.id)){
   const [x,y,z]=s.world(hole.local,c.owner);
   const outside=wave(x,z,s.time,s.environment),inside=timberSurface(liquid,x,z);
   if(hole.aperture){
    const heights=hole.aperture.map(point=>s.world(point,c.owner)[1]);
    water+=rangedOpeningFlow(hole.area,outside,inside,Math.min(...heights),Math.max(...heights))*dt;
   }else water+=openingFlow(hole.area,outside,inside,y,fine)*dt;
  }
  for(const p of s.design.parts.filter(p=>p.type==='pump'&&c.members.includes(p.id))){const dims=partDimensions(p,s.design.hull);if(c.contains(partCenter(p,s.design.hull)))water-=.025*dims.reduce((v,x)=>v*x,1)*dt;}
  s.timberWater.set(c.id,clamp(water,0,c.volume));
 }
}
export function transferSeams(s,dt){
 for(const seam of s.seamTransfers||[]){
  const a=s.timber.chambers.find(c=>c.id===seam.a),b=s.timber.chambers.find(c=>c.id===seam.b);
  if(!a||!b)continue;
  const [x,y,z]=s.world(seam.local,seam.owner);
  const from=timberSurface(s.timberLiquids.get(a.id),x,z),to=timberSurface(s.timberLiquids.get(b.id),x,z);
  let rate;
  if(seam.aperture){
   const heights=seam.aperture.map(point=>s.world(point,seam.owner)[1]);
   rate=rangedOpeningFlow(seam.area,from,to,Math.min(...heights),Math.max(...heights));
  }else rate=openingFlow(seam.area,from,to,y,s.environment.waterModel==='fine');
  let flow=rate*dt;
  const va=s.timberWater.get(a.id)||0,vb=s.timberWater.get(b.id)||0;
  flow=flow>0?Math.min(flow,va,b.volume-vb):-Math.min(-flow,vb,a.volume-va);
  s.timberWater.set(a.id,va-flow);s.timberWater.set(b.id,vb+flow);
 }
}
export function timberWaterMasses(s,group){return s.timber.chambers.filter(c=>group.ids.includes(c.owner)&&(s.timberWater.get(c.id)||0)>0).map(c=>({mass:s.timberWater.get(c.id)*RHO,center:s.timberLiquids.get(c.id)?.cg||c.center}));}
export function timberInternalSurface(s,world,sample){
 const chambers=s.timber.chambers;
 if(!chambers.length)return null;
 let chamber;
 if(sample&&s.groups.length===1){
  // Part and chamber share a rigid body, so their relative positions stay fixed.
  const cache=s.sampleChambers??=new WeakMap();
  if(!cache.has(sample))cache.set(sample,chambers.find(c=>c.contains(sample.position)));
  chamber=cache.get(sample);
 }else{
  chamber=chambers.find(c=>c.contains(s.designPoint(world,c.owner)));
 }
 if(!chamber)return null;
 return (s.timberWater.get(chamber.id)||0)>.001?timberSurface(s.timberLiquids.get(chamber.id),world[0],world[2]):-Infinity;
}
