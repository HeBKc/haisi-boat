import {patchGeometry} from './patch-geometry.js';
import {sailGeometry,sailContactSolids} from './sail-geometry.js';
import {explicitGraph} from './bond-graph.js';
import {clamp,partCenter,partDimensions,partMass,section,bottomAt} from './design.js';
import {rotateVector} from './math.js';
import {hasTimberShape,timberGeometry,scaledWood,TIMBER_FACES} from './timber-geometry.js';
export {rotateVector} from './math.js';
export const HULL='hull';
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const customShape=p=>p.rig||p.type==='patch'||hasTimberShape(p);
function partGeometry(p,hull){
 if(p.rig)return sailGeometry(p.rig,p.scale);
 if(p.type==='patch')return patchGeometry(p);
 return timberGeometry(partDimensions(p,hull),scaledWood(p));
}
export function partBox(p,hull){const axes=[[1,0,0],[0,1,0],[0,0,1]].map(v=>rotateVector(v,p.rotation));if(customShape(p)){const g=partGeometry(p,hull),local=g.min.map((v,i)=>(v+g.max[i])/2);return {center:rotateVector(local,p.rotation).map((v,i)=>v+p.position[i]),half:g.min.map((v,i)=>(g.max[i]-v)/2),axes};}return {center:partCenter(p,hull),half:partDimensions(p,hull).map(v=>v/2),axes};}
const cornerSigns=[[-1,-1,-1],[-1,1,-1],[-1,1,1],[-1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]];
const boxVertices=b=>cornerSigns.map(sign=>b.center.map((v,k)=>v+sign.reduce((s,x,i)=>s+x*b.half[i]*b.axes[i][k],0)));
const bounds=vertices=>({min:[0,1,2].map(i=>Math.min(...vertices.map(v=>v[i]))),max:[0,1,2].map(i=>Math.max(...vertices.map(v=>v[i])))});
const uniqueAxes=axes=>{const result=[];for(const a of axes){const length=Math.hypot(...a);if(length<1e-8)continue;const n=a.map(v=>v/length);if(!result.some(b=>Math.abs(dot(n,b))>1-1e-7))result.push(n);}return result;};
export function partSolids(p,hull){
 const axes=[[1,0,0],[0,1,0],[0,0,1]].map(v=>rotateVector(v,p.rotation));
 if(!customShape(p)){const b=partBox(p,hull),vertices=boxVertices(b),planes=axes.flatMap((axis,i)=>[-1,1].map(sign=>{const normal=axis.map(v=>v*sign);return {normal,offset:dot(normal,b.center)+b.half[i]};}));return [{...b,...bounds(vertices),vertices,planes,faces:TIMBER_FACES,kinds:['start','end','bottom','top','left','right'],normals:axes,edgeDirs:axes,id:p.id}];}
 const geometry=partGeometry(p,hull),segments=p.rig?sailContactSolids(geometry):geometry.segments;
 return segments.map(seg=>{const center=rotateVector(seg.min.map((v,i)=>(v+seg.max[i])/2),p.rotation).map((v,i)=>v+p.position[i]),vertices=seg.vertices.map(v=>rotateVector(v,p.rotation).map((x,i)=>x+p.position[i])),planes=seg.planes.map(plane=>{const normal=rotateVector(plane.normal,p.rotation);return {normal,offset:plane.offset+dot(normal,p.position)};}),edges=seg.faces.flatMap(face=>face.map((id,i)=>sub(vertices[face[(i+1)%face.length]],vertices[id])));return {center,half:seg.min.map((v,i)=>(seg.max[i]-v)/2),axes,vertices,planes,faces:seg.faces,kinds:seg.kinds,normals:uniqueAxes(planes.map(p=>p.normal)),edgeDirs:uniqueAxes(edges),...bounds(vertices),id:p.id};});
}
export function solidGap(a,b){const axes=[...a.normals,...b.normals,...a.edgeDirs.flatMap(x=>b.edgeDirs.map(y=>cross(x,y)))];let separation=-Infinity;for(const axis of axes){const norm=Math.hypot(...axis);if(norm<1e-8)continue;const n=axis.map(v=>v/norm),av=a.vertices.map(v=>dot(v,n)),bv=b.vertices.map(v=>dot(v,n));separation=Math.max(separation,Math.min(...bv)-Math.max(...av),Math.min(...av)-Math.max(...bv));}return separation;}
export function solidsGap(a,b,tolerance=.28){let gap=Infinity;for(const x of a)for(const y of b){if([0,1,2].some(i=>x.min[i]-y.max[i]>tolerance||y.min[i]-x.max[i]>tolerance))continue;const next=solidGap(x,y);gap=Math.min(gap,next);if(gap<=1e-6)return gap;}return gap;}
// Separating axes for oriented boxes. Negative means penetration, positive is a gap.
export function boxGap(a,b){const delta=sub(b.center,a.center),axes=[...a.axes,...b.axes,...a.axes.flatMap(x=>b.axes.map(y=>cross(x,y)))];let separation=-Infinity;
 for(const axis of axes){const length=Math.hypot(...axis);if(length<1e-7)continue;const n=axis.map(v=>v/length),ra=a.axes.reduce((v,x,i)=>v+Math.abs(dot(n,x))*a.half[i],0),rb=b.axes.reduce((v,x,i)=>v+Math.abs(dot(n,x))*b.half[i],0);separation=Math.max(separation,Math.abs(dot(delta,n))-ra-rb);}return separation;
}
export function hullGap(p,hull){if(hull.enabled===false)return Infinity;const b=partBox(p,hull);let gap=Infinity;const points=customShape(p)?partSolids(p,hull).flatMap(s=>s.vertices):[b.center];if(!customShape(p))for(const x of [-1,1])for(const y of [-1,0,1])for(const z of [-1,1])points.push(b.center.map((v,i)=>v+b.axes[0][i]*b.half[0]*x+b.axes[1][i]*b.half[1]*y+b.axes[2][i]*b.half[2]*z));
 for(const q of points){const x=clamp(q[0],-hull.length/2,hull.length/2),s=section(hull,x),dx=Math.max(0,Math.abs(q[0])-hull.length/2),dy=q[1]-s.keel,t=clamp(dy/(s.sheer-s.keel),0,1),width=s.width/2*(.035+.965*t**s.flare),side=Math.abs(Math.abs(q[2])-width),base=Math.abs(q[1]-bottomAt(hull,x,q[2])),deck=hull.deck?Math.abs(q[1]-s.sheer):Infinity;
  if(Math.abs(q[2])<=s.width/2+.2&&q[1]>=s.keel-.4&&q[1]<=s.sheer+.6)gap=Math.min(gap,Math.hypot(dx,Math.min(side,base,deck)));}
 return gap;
}
export function attachmentGraph(d){const enabled=d.hull.enabled!==false,nodes=[...(enabled?[HULL]:[]),...d.parts.map(p=>p.id)],byId=new Map(d.parts.map(p=>[p.id,p])),boxes=new Map(d.parts.map(p=>[p.id,partBox(p,d.hull)])),solids=new Map(d.parts.map(p=>[p.id,partSolids(p,d.hull)])),candidates=new Map(nodes.map(id=>[id,[]]));
 const contact=(a,b,gap)=>{candidates.get(a)?.push({id:b,gap});candidates.get(b)?.push({id:a,gap});};
 for(const p of d.parts){if(p.attachTo==='none')continue;const gap=hullGap(p,d.hull);if(enabled&&gap<.38)contact(p.id,HULL,gap);}
 for(let i=0;i<d.parts.length;i++)for(let j=i+1;j<d.parts.length;j++){const a=d.parts[i],b=d.parts[j];if(a.attachTo==='none'||b.attachTo==='none')continue;const ac=boxes.get(a.id),bc=boxes.get(b.id);if(Math.hypot(...sub(ac.center,bc.center))>Math.hypot(...ac.half)+Math.hypot(...bc.half)+.35)continue;const gap=customShape(a)||customShape(b)?solidsGap(solids.get(a.id),solids.get(b.id)):boxGap(ac,bc);if(gap<.28)contact(a.id,b.id,gap);}
 for(const p of d.parts){if(p.attachTo&&p.attachTo!=='auto'&&p.attachTo!=='none'&&(p.attachTo===HULL&&enabled||byId.has(p.attachTo))){const target=p.attachTo,gap=target===HULL?hullGap(p,d.hull):solidsGap(solids.get(p.id),solids.get(target),.8);if(gap<.8&&!candidates.get(p.id).some(c=>c.id===target))contact(p.id,target,gap);}}
 if(d.bondMode)return explicitGraph(d,{nodes,byId,boxes,candidates});
 const edges=[],visited=new Set(),groups=[],parents=new Map();
 const starts=[...(enabled?[HULL]:[]),...d.parts.filter(p=>p.type==='float').map(p=>p.id),...d.parts.map(p=>p.id)];
 for(const start of starts){if(visited.has(start))continue;const group=[],queue=[start];visited.add(start);while(queue.length){const parent=queue.shift();group.push(parent);const next=[...(candidates.get(parent)||[])].sort((a,b)=>a.gap-b.gap);
   for(const c of next){if(visited.has(c.id))continue;const p=byId.get(c.id);if(!p)continue;if(p.attachTo==='none')continue;if(p.attachTo&&p.attachTo!=='auto'&&p.attachTo!==parent)continue;
    visited.add(c.id);parents.set(c.id,parent);queue.push(c.id);const dims=partDimensions(p,d.hull),capacity=(p.jointStrength??250)*1000;
    edges.push({id:p.id,a:parent,b:p.id,capacity,radius:Math.max(.25,Math.min(...dims)/2),point:parent===HULL?p.position.map((v,i)=>i===1&&p.type==='bulkhead'?v+section(d.hull,p.position[0]).keel:v):partCenter(p,d.hull).map((v,i)=>(v+partCenter(byId.get(parent),d.hull)[i])/2)});
   }
  }groups.push(group);}
 const score=group=>group.reduce((v,id)=>{const p=byId.get(id);if(!p)return v;const size=partDimensions(p,d.hull);return v+size[0]*size[1]*size[2]*Math.max(1,1025-p.density);},0);
 const root=groups.find(g=>g.includes(HULL))||groups.slice().sort((a,b)=>score(b)-score(a))[0]||[];
 const collisions=[];for(let i=0;i<d.parts.length;i++)for(let j=i+1;j<d.parts.length;j++){const a=d.parts[i],b=d.parts[j];if(['bulkhead','sail','beam','panel'].includes(a.type)||['bulkhead','sail','beam','panel'].includes(b.type))continue;const gap=boxGap(boxes.get(a.id),boxes.get(b.id));if(gap<-.22)collisions.push([a.id,b.id]);}
 return {nodes,edges,groups,parents,candidates,root,loose:d.parts.filter(p=>!root.includes(p.id)).map(p=>p.id),collisions};
}
export function connectedGroups(nodes,edges,broken=new Set()){const links=new Map(nodes.map(id=>[id,[]]));for(const e of edges)if(!broken.has(e.id)){links.get(e.a)?.push(e.b);links.get(e.b)?.push(e.a);}const groups=[],seen=new Set();for(const id of nodes){if(seen.has(id))continue;const group=[],queue=[id];seen.add(id);while(queue.length){const n=queue.pop();group.push(n);for(const p of links.get(n)||[])if(!seen.has(p)){seen.add(p);queue.push(p);}}groups.push(group);}return groups;}
export function descendants(edges,id){const result=[id];for(let i=0;i<result.length;i++)for(const e of edges)if(e.a===result[i]&&!result.includes(e.b))result.push(e.b);return result;}
export const REEFS=[{id:'reef-1',x:105,z:-8,radius:7,height:5},{id:'reef-2',x:112,z:5,radius:5,height:3.5},{id:'reef-3',x:275,z:60,radius:9,height:6}];
