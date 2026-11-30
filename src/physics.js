// SI units. Teaching geometry, not a reconstruction of the archaeological hull.
export const PARAMS = Object.freeze({length:24,beam:7.6,depth:3.4,density:1025,gravity:9.81,hullMass:48000,hullCG:1.75,crateMass:8000,discharge:0.62,holeArea:0.18,connectionArea:0.5,duration:120,step:0.2,bays:6,version:'teaching-0.1'});
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const halfWidth = x => PARAMS.beam/2 * (0.09 + 0.91*Math.pow(Math.max(0,Math.sin(Math.PI*(x/PARAMS.length+0.5))),0.65));
export const bottomAt=(x,z)=>PARAMS.depth*Math.pow(clamp((Math.abs(z)/halfWidth(x)-0.04)/0.96,0,1),1/0.62);
export const bayCenter=i=>-10+4*i;
const makeGrid=(nx=36,nz=20)=>{
 const cells=[]; const dx=PARAMS.length/nx;
 for(let i=0;i<nx;i++) {const x=-12+(i+0.5)*dx,w=halfWidth(x),dz=2*w/nz;for(let j=0;j<nz;j++){const z=-w+(j+0.5)*dz;cells.push({x,z,bottom:bottomAt(x,z),area:dx*dz,bay:Math.min(5,Math.floor((x+12)/4))});}}
 return cells;
};
const cells=makeGrid();
const bayCells=Array.from({length:6},(_,i)=>cells.filter(c=>c.bay===i));
function volumeAt(level,roll=0,trim=0,grid=cells) {
 let volume=0,mx=0,my=0,mz=0;const r=Math.tan(roll),t=Math.tan(trim);
 for(const c of grid){const top=clamp(level+r*c.z+t*c.x,c.bottom,PARAMS.depth),v=(top-c.bottom)*c.area;volume+=v;mx+=v*c.x;my+=v*(top+c.bottom)/2;mz+=v*c.z;}
 return {volume,x:volume?mx/volume:0,y:volume?my/volume:0,z:volume?mz/volume:0};
}
export const CAPACITIES=bayCells.map(g=>volumeAt(PARAMS.depth,0,0,g).volume);
export const MAX_VOLUME=CAPACITIES.reduce((a,b)=>a+b,0);
function levelFor(volume,roll,trim,grid){let lo=-9,hi=13;for(let i=0;i<25;i++){const mid=(lo+hi)/2;if(volumeAt(mid,roll,trim,grid).volume<volume)lo=mid;else hi=mid;}return (lo+hi)/2;}
export function defaultConfig(){return {walls:[true,true,true,true,true],cargo:Array.from({length:8},(_,i)=>({id:i+1,type:i%2?'spice':'ceramic',bay:1+Math.floor(i/2),side:i%2?1:-1,high:false})),damageBay:2,holeArea:PARAMS.holeArea};}
export function cargoPosition(c,cargo=[]){const peers=cargo.filter(p=>p.bay===c.bay&&p.side===c.side&&p.high===c.high).sort((a,b)=>a.id-b.id),index=Math.max(0,peers.findIndex(p=>p.id===c.id)),count=Math.min(3,peers.length||1),offset=(index%3-(count-1)/2)*1.18;return {x:bayCenter(c.bay)+offset,z:c.side*halfWidth(bayCenter(c.bay))*0.40,y:(c.high?2.6:1.25)+Math.floor(index/3)*1.02};}
export function solve(config,water=Array(6).fill(0),previous={roll:0,trim:0}) {
 let mass=PARAMS.hullMass,mx=0,my=mass*PARAMS.hullCG,mz=0;
 const levels=[];
 for(const c of config.cargo){const p=cargoPosition(c,config.cargo);mass+=PARAMS.crateMass;mx+=p.x*PARAMS.crateMass;my+=p.y*PARAMS.crateMass;mz+=p.z*PARAMS.crateMass;}
 for(let i=0;i<6;i++){const v=clamp(water[i]||0,0,CAPACITIES[i]),lev=levelFor(v,previous.roll,previous.trim,bayCells[i]),p=volumeAt(lev,previous.roll,previous.trim,bayCells[i]),m=v*PARAMS.density;levels.push(lev);mass+=m;mx+=p.x*m;my+=p.y*m;mz+=p.z*m;}
 const cg={x:mx/mass,y:my/mass,z:mz/mass};
 const target=mass/PARAMS.density;let roll=previous.roll||0,trim=previous.trim||0,draft=0,hydro,gm=0;
 for(let k=0;k<4;k++) {
  draft=levelFor(Math.min(target,MAX_VOLUME),roll,trim,cells);hydro=volumeAt(draft,roll,trim);
  let ix=0,iz=0;const r=Math.tan(roll),t=Math.tan(trim);
  for(const c of cells){const top=draft+r*c.z+t*c.x;if(top>c.bottom&&top<PARAMS.depth){ix+=c.area*c.z*c.z;iz+=c.area*c.x*c.x;}}
  gm=hydro.y+ix/Math.max(hydro.volume,1)-cg.y;
  const gml=hydro.y+iz/Math.max(hydro.volume,1)-cg.y;
  // Linear metacentric approximation. Free-surface correction and large-angle stability are not represented.
  roll=clamp(Math.atan2(cg.z,Math.max(gm,0.12)),-0.44,0.44);
  trim=clamp(Math.atan2(cg.x,Math.max(gml,0.7)),-0.25,0.25);
 }
 draft=levelFor(Math.min(target,MAX_VOLUME),roll,trim,cells);hydro=volumeAt(draft,roll,trim);
 let freeboard=Infinity;
 for(let i=0;i<=24;i++){const x=-12+i,w=halfWidth(x);freeboard=Math.min(freeboard,PARAMS.depth-draft-Math.abs(Math.tan(roll))*w-Math.tan(trim)*x);}
 const flooded=water.filter(v=>v>0.05).length;
 return {mass,cargoMass:config.cargo.length*PARAMS.crateMass,cg,draft,freeboard,roll,trim,heelDeg:roll*180/Math.PI,trimDeg:trim*180/Math.PI,water:[...water],waterVolume:water.reduce((a,b)=>a+b,0),levels,flooded,gm,displacement:hydro.volume,overloaded:target>MAX_VOLUME,unsafe:freeboard<0||target>MAX_VOLUME||gm<=0};
}
export function stepFlood(config,water,dt=PARAMS.step,previous) {
 const s=solve(config,water,previous), next=[...water],r=Math.tan(s.roll),t=Math.tan(s.trim);
 const i=config.damageBay,x=bayCenter(i),z=-halfWidth(x)*0.48,holeY=bottomAt(x,z)+0.22;
 const outer=Math.max(0,s.draft+r*z+t*x-holeY),inner=Math.max(0,s.levels[i]+r*z+t*x-holeY);
 const dh=outer-inner,q=PARAMS.discharge*(config.holeArea??PARAMS.holeArea)*Math.sign(dh)*Math.sqrt(2*PARAMS.gravity*Math.abs(dh));
 next[i]+=clamp(q*dt,-water[i],CAPACITIES[i]-water[i]);
 for(let b=0;b<5;b++) if(!config.walls[b]) {
  const delta=s.levels[b]-s.levels[b+1];
  let flow=PARAMS.discharge*PARAMS.connectionArea*Math.sign(delta)*Math.sqrt(2*PARAMS.gravity*Math.abs(delta))*dt;
  // Limit before updating to conserve water and keep all cells within capacity.
  if(flow>=0)flow=Math.min(flow,next[b],CAPACITIES[b+1]-next[b+1]);else flow=-Math.min(-flow,next[b+1],CAPACITIES[b]-next[b]);
  next[b]-=flow;next[b+1]+=flow;
 }
 // Once a gunwale is submerged, admit water from above into affected bays.
 for(let b=0;b<6;b++){const bx=bayCenter(b),edge=s.draft+Math.abs(r)*halfWidth(bx)+t*bx-PARAMS.depth;if(edge>0)next[b]+=Math.min(CAPACITIES[b]-next[b],0.5*Math.sqrt(2*PARAMS.gravity*edge)*dt);}
 return next.map((v,b)=>clamp(v,0,CAPACITIES[b]));
}
export function simulate(config,duration=PARAMS.duration,dt=PARAMS.step){let water=Array(6).fill(0),s=solve(config,water);for(let time=0;time<duration-1e-8;time+=dt){water=stepFlood(config,water,Math.min(dt,duration-time),s);s=solve(config,water,s);}return s;}
export function judge(task,s,elapsed,moved=true){
 if(task==='damage')return elapsed>=PARAMS.duration&&s.flooded===1&&!s.unsafe&&s.freeboard>=0.35&&Math.abs(s.heelDeg)<=10&&Math.abs(s.trimDeg)<=10;
 if(task==='balance')return moved&&s.cargoMass>0&&!s.unsafe&&s.freeboard>=0.35&&Math.abs(s.heelDeg)<=3&&Math.abs(s.trimDeg)<=3;
 return s.cargoMass>0&&!s.unsafe&&s.freeboard>=0.35&&Math.abs(s.heelDeg)<=5&&Math.abs(s.trimDeg)<=5;
}
