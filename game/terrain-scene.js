import * as T from 'three';
import {terrainBody} from './terrain-collision.js';

// Keep the entire unload boundary behind opaque mist. Patch count is independent
// of the geographic extent of the offline DEM pack.
export const terrainProfile=graphics=>graphics.sea>=240?
 {size:1024,radius:4,nearSegments:128,midSegments:32,farSegments:16,fogNear:1100,fogFar:3400}:
 {size:1024,radius:3,nearSegments:128,midSegments:32,farSegments:16,fogNear:800,fogFar:2400};

export class TerrainScene {
 constructor(world){
  this.world=world;this.root=new T.Group();world.scene.add(this.root);
  this.patches=new Map();this.pending=new Map();this.wanted=new Map();this.ready=false;this.jobs=[];this.serial=0;
  this.colliders=new Map();this.near=new Set();this.seaDepth=0;
  this.stats={active:0,pending:0,cache:0,missing:0,error:''};
  this.material=new T.MeshStandardMaterial({vertexColors:true,roughness:1});
  try{
   this.worker=new Worker(new URL('./terrain-worker.js',import.meta.url),{type:'module'});
  }catch(error){this.stopWorker(error.message);return;}
  this.worker.onmessage=({data})=>{
   if(data.type==='ready'){this.ready=true;return;}
   const job=this.pending.get(data.id);this.pending.delete(data.id);
   if(data.type==='error'){
    if(data.id==null){this.stopWorker(data.message);return;}
    this.stats.error=data.message;this.pump();return;
   }
   if(job&&this.wanted.get(job.key)===job.segments&&job.seaDepth===this.seaDepth){
    const previous=this.patches.get(job.key);
    if(previous)this.removePatch(job.key,previous);
    const node=this.mesh(job,data.positions);
    Object.assign(node.userData,{missing:data.missing,sourceZoom:data.sourceZoom});
    this.root.add(node);this.patches.set(job.key,node);
    this.addCollider(job.key,node);
    this.stats.cache=data.cache;
   }
   this.stats.active=this.patches.size;this.stats.missing=[...this.patches.values()].reduce((sum,node)=>sum+(node.userData.missing||0),0);
   this.stats.pending=this.pending.size;this.pump();
  };
  this.worker.onerror=()=>this.stopWorker('DEM worker unavailable');
  this.worker.onmessageerror=()=>this.stopWorker('DEM worker reply unreadable');
  try{this.worker.postMessage({type:'init'});}
  catch(error){this.stopWorker(error.message);}
 }
 stopWorker(message){
  this.worker?.terminate();
  this.worker=null;this.ready=false;
  this.jobs.length=0;this.pending.clear();
  this.stats.pending=0;this.stats.error=message;
 }
 setTrial(trial){
  if(this.trial===trial)return;
  for(const key of this.colliders.keys())this.removeCollider(key);
  this.trial=trial;this.center=null;
  const seaDepth=trial?.seaDepth??0;
  if(this.seaDepth!==seaDepth){
   this.seaDepth=seaDepth;
   this.wanted.clear();this.jobs=[];
   for(const [key,node] of this.patches)this.removePatch(key,node);
  }
 }
 addCollider(key,node){
  if(!this.trial||!this.near.has(key)||this.colliders.has(key))return;
  const {segments,size,surfaceHeights,seaDepth}=node.userData;
  const body=terrainBody(key,node.position.x,node.position.z,size,segments,surfaceHeights,seaDepth);
  if(!body)return; // The flat, open-water floor already has a collision plane.
  this.trial.physics.addBody(body);this.colliders.set(key,body);
 }
 removeCollider(key){
  const body=this.colliders.get(key);
  if(body){this.trial.physics.removeBody(body);this.colliders.delete(key);}
 }
 removePatch(key,node){
  this.removeCollider(key);
  node.geometry.dispose();node.removeFromParent();this.patches.delete(key);
 }
 update(position,graphics,trial=this.trial){
  this.setTrial(trial);
  if(!this.ready||!this.root.visible)return;
  const profile=terrainProfile(graphics),{size,radius}=profile;
  const cx=Math.floor(position.x/size),cz=Math.floor(position.z/size);
  if(!this.fog||this.fog.far!==profile.fogFar){
   this.fog=new T.Fog(this.world.scene.fog?.color||'#8ba09e',profile.fogNear,profile.fogFar);
   this.world.scene.fog=this.fog;
  }
  const signature=[cx,cz,radius].join('/');
  if(this.center===signature)return;
  this.center=signature;this.wanted=new Map();this.near=new Set();this.jobs=[];
  for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
   const x=(cx+dx)*size,z=(cz+dz)*size,key=[cx+dx,cz+dz].join('/');
   const ring=Math.max(Math.abs(dx),Math.abs(dz));
   const segments=ring<=1?(trial?profile.nearSegments:profile.nearSegments/2):ring<=2?profile.midSegments:profile.farSegments;
   if(ring<=1)this.near.add(key);
   this.wanted.set(key,segments);
   const previous=this.patches.get(key);
   // Retain the previous LOD while its replacement is being generated.
   if((!previous||previous.userData.segments!==segments)&&![...this.pending.values()].some(j=>j.key===key&&j.segments===segments&&j.seaDepth===this.seaDepth))
    this.jobs.push({key,x,z,size,segments,seaDepth:this.seaDepth,distance:dx*dx+dz*dz});
  }
  this.jobs.sort((a,b)=>a.distance-b.distance);
  for(const [key,node] of this.patches){
   if(!this.wanted.has(key))this.removePatch(key,node);
   else if(this.near.has(key))this.addCollider(key,node);
   else this.removeCollider(key);
  }
  this.stats.active=this.patches.size;this.pump();
 }
 pump(){
  while(this.pending.size<2&&this.jobs.length){
   const job=this.jobs.shift();if(this.wanted.get(job.key)!==job.segments)continue;
   const id=++this.serial;this.pending.set(id,job);
   try{this.worker.postMessage({id,...job});}
   catch(error){this.stopWorker(error.message);return;}
  }
  this.stats.pending=this.pending.size;
 }
 mesh(job,heights){
  const {size,segments,x,z}=job,n=segments+1,positions=[],colors=[],indices=[];
  const color=new T.Color();
  const vertex=(px,h,pz)=>{
   positions.push(px,h,pz);
   if(h<2)color.set('#9b947b');else if(h<22)color.set('#677d57');else color.setHSL(.29,.17,Math.min(.33,.18+h*.00025));
   colors.push(color.r,color.g,color.b);
  };
  for(let j=0;j<n;j++)for(let i=0;i<n;i++)vertex(i/segments*size,heights[j*n+i],j/segments*size);
  for(let j=0;j<segments;j++)for(let i=0;i<segments;i++){
   const a=j*n+i;indices.push(a,a+n,a+n+1,a,a+n+1,a+1);
  }
  const edge=[...Array.from({length:n},(_,i)=>i),...Array.from({length:n-1},(_,i)=>(i+1)*n+n-1),
   ...Array.from({length:n-1},(_,i)=>n*n-2-i),...Array.from({length:n-2},(_,i)=>(n-2-i)*n)];
  for(let k=0;k<edge.length;k++){
   const a=edge[k],b=edge[(k+1)%edge.length],base=positions.length/3;
   vertex(positions[a*3],heights[a]-100,positions[a*3+2]);
   vertex(positions[b*3],heights[b]-100,positions[b*3+2]);
   indices.push(a,base,b,b,base,base+1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const node=new T.Mesh(geometry,this.material);
  Object.assign(node.userData,{segments,size,seaDepth:job.seaDepth,surfaceHeights:heights});
  node.position.set(x,0,z);node.castShadow=true;node.receiveShadow=true;return node;
 }
}
