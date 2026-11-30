import {addBond,bondComponents,localAnchor,migrateBonds} from './bonds.js';
import {embeddedFaceContact,findBondContact} from './bond-contact.js';
import {copy,makePart,validateDesign} from './design.js';
import {partSolids,attachmentGraph,solidGap} from './structure.js';
import {partition} from './milling-geometry.js';
import {polyhedron} from './convex.js';

const epsilon=1e-7,overlap=.018;
const fixedStructure=new Set(['panel','beam','bulkhead','patch','mast']);

function shellSolids(d){
 const ids=d.lines?new Set(Object.values(d.lines.placed||{})):null;
 const parts=d.parts.filter(p=>ids?ids.has(p.id):p.type==='panel'&&!p.construction);
 if(d.hull.enabled!==false||parts.length<4)throw Error('请在逐板船壳中放样内部结构');
 return parts.flatMap(p=>partSolids(p,d.hull));
}

function transverseRange(solids,axis,at,along,coordinate,center){
 const intervals=[];
 for(const solid of solids){
  let lo=-Infinity,hi=Infinity,valid=true;
  for(const {normal,offset} of solid.planes){
   const remainder=offset-normal[axis]*at-normal[along]*coordinate,n=normal[2];
   if(Math.abs(n)<1e-10){if(remainder< -epsilon){valid=false;break;}}
   else if(n>0)hi=Math.min(hi,remainder/n);
   else lo=Math.max(lo,remainder/n);
  }
  if(valid&&hi>=lo-epsilon)intervals.push([lo,hi]);
 }
 intervals.sort((a,b)=>a[0]-b[0]);
 const merged=[];
 for(const interval of intervals){
  const last=merged.at(-1);
  if(last&&interval[0]<=last[1]+epsilon)last[1]=Math.max(last[1],interval[1]);
  else merged.push([...interval]);
 }
 let left,right;
 for(const [lo,hi] of merged){
  if(lo<=center+epsilon&&hi>=center-epsilon)return null;
  if(hi<center)left=hi;
  if(lo>center){right=lo;break;}
 }
 return left!==undefined&&right!==undefined&&right-left>epsilon?[left,right]:null;
}

function sliceEvents(solids,axis,at,along){
 const values=[];
 for(const solid of solids){
  if(at<solid.min[axis]-epsilon||at>solid.max[axis]+epsilon)continue;
  for(const face of solid.faces)for(let i=0;i<face.length;i++){
   const a=solid.vertices[face[i]],b=solid.vertices[face[(i+1)%face.length]],da=a[axis]-at,db=b[axis]-at;
   if(Math.abs(da)<epsilon)values.push(a[along]);
   if(da*db<0)values.push(a[along]+(b[along]-a[along])*da/(da-db));
  }
 }
 return values;
}

function traceProfiles(solids,axis,positions,along){
 const center=(Math.min(...solids.map(s=>s.min[2]))+Math.max(...solids.map(s=>s.max[2])))/2;
 const events=positions.flatMap(at=>sliceEvents(solids,axis,at,along)).sort((a,b)=>a-b)
  .filter((value,i,all)=>!i||value-all[i-1]>1e-6);
 const profiles=positions.map(()=>[]);
 for(let i=0;i<events.length-1;i++){
  const start=events[i],end=events[i+1];
  if(end-start<1e-6)continue;
  const middle=(start+end)/2;
  const ranges=positions.map(at=>transverseRange(solids,axis,at,along,middle,center));
  if(!ranges.some(Boolean))continue;
  positions.forEach((at,index)=>{
   const profile=profiles[index],range=ranges[index];
   let a=[center-.009,center+.009],b=[...a];
   if(range){
    const quarter=transverseRange(solids,axis,at,along,start+(end-start)*.25,center);
    const third=transverseRange(solids,axis,at,along,start+(end-start)*.75,center);
    a=range.map((v,j)=>v+(quarter&&third?(quarter[j]-third[j]):0));
    b=range.map((v,j)=>v+(quarter&&third?(third[j]-quarter[j]):0));
   }
   const point=(q,bounds)=>[q,Math.min(center-.009,bounds[0])-overlap,Math.max(center+.009,bounds[1])+overlap];
   if(!profile.length||start-profile.at(-1)[0]>1e-6)profile.push(point(start,a));
   else profile[profile.length-1]=point(start,a);
   profile.push(point(end,b));
  });
 }
 if(profiles.some(p=>p.length<2))throw Error('此位置没有左右船板共同围成的截面');
 // Ignore sub-millimetre changes caused by intersecting triangulated shell faces.
 // The fitting overlap is larger than this tolerance and remains real material.
 const kept=new Set([0,profiles[0].length-1]);
 function simplify(start,end){
  let greatest=.001,index=-1;
  for(let i=start+1;i<end;i++)for(const p of profiles){
   const [a,b,c]=[p[start],p[i],p[end]],t=(b[0]-a[0])/(c[0]-a[0]);
   for(const k of [1,2]){
    const error=Math.abs(b[k]-a[k]-(c[k]-a[k])*t);
    if(error>greatest){greatest=error;index=i;}
   }
  }
  if(index<0)return;
  kept.add(index);simplify(start,index);simplify(index,end);
 }
 simplify(0,profiles[0].length-1);
 return profiles.map(profile=>profile.filter((_,i)=>kept.has(i)));
}

function segmentProfile(profiles,start,end){
 const at=(p,q)=>{
  const i=Math.max(0,p.findIndex(point=>point[0]>=q)-1),a=p[i],b=p[i+1]||a;
  const t=b[0]===a[0]?0:(q-a[0])/(b[0]-a[0]);
  return [q,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
 };
 return profiles.map(p=>[at(p,start),...p.filter(point=>point[0]>start+1e-6&&point[0]<end-1e-6),at(p,end)]);
}

function stockPart(rings,{name,type='panel',color,rotation=[0,0,0],position=[0,0,0],kind}){
 const points=rings.flat(),origin=[0,1,2].map(i=>(Math.min(...points.map(p=>p[i]))+Math.max(...points.map(p=>p[i])))/2);
 const p=makePart(type,position);
 p.name=name;p.color=color;p.construction=kind;p.rotation=rotation;
 // The wall's local X is vertical and its local Y points toward the stern.
 const worldOrigin=rotation[2]?[ -origin[1],origin[0],origin[2] ]:origin;
 p.position=worldOrigin.map((v,i)=>v+position[i]);
 p.wood={bend:[0,0],taper:[1,1],loft:rings.map(ring=>ring.map(point=>point.map((v,i)=>v-origin[i])))};
 return p;
}

function splitRings(rings){
 const batches=[];
 for(let start=0;start<rings.length-1;start+=16)batches.push(rings.slice(start,start+17));
 return batches;
}

export function fittedBounds(d){
 const solids=shellSolids(d);
 const min=[0,1,2].map(i=>Math.min(...solids.map(s=>s.min[i]))),max=[0,1,2].map(i=>Math.max(...solids.map(s=>s.max[i])));
 return {min,max,center:min.map((v,i)=>(v+max[i])/2)};
}

function trimFittedStock(d,parts,shell,kind){
 const finished=[];
 const occupied=[...shell];
 for(const part of parts){
  let pieces=partSolids(part,d.hull);
  for(const cutter of occupied){
   const next=[];
   for(const piece of pieces){
    if(piece.min.some((min,i)=>min>=cutter.max[i]-epsilon||piece.max[i]<=cutter.min[i]+epsilon) ||
      (piece.edgeDirs && solidGap(piece,cutter)>=-epsilon)){
     next.push(piece);
     continue;
    }
    const stock=piece.volume===undefined?polyhedron(piece.vertices,piece.faces,piece.kinds):piece;
    if(!stock)throw Error('切削前的材料体积无效');
    const {kept,removed}=partition(stock,cutter.planes);
    // Frames can meet many thin facets edge-on. Ignore negligible sliver cuts there.
    next.push(...(kind==='frame'&&!(removed?.volume>1e-9)?[piece]:kept));
   }
   pieces=next;
   if(pieces.length>256)throw Error('切削面过于复杂，请调整位置或减小厚度');
  }
  if(!pieces.length)throw Error('放样材料全部落在已有结构内');
  const trimmed={...part,type:'patch',name:part.name.replace('贴合肋骨','切削肋骨')};
  delete trimmed.wood;
  if(kind!=='deck')delete trimmed.construction;
  trimmed.seal={method:'fitted',solids:pieces.map(piece=>({
   vertices:piece.vertices.map(vertex=>localAnchor(part,vertex)),faces:piece.faces,
  }))};
  finished.push(trimmed);
  occupied.push(...partSolids(trimmed,d.hull));
 }
 return finished;
}

export function planFitted(d,{kind='bulkhead',at=0,thickness=.12,boards=6,depth=.16,trim=false}={}){
 if(!['bulkhead','deck','frame'].includes(kind)||!Number.isFinite(at)||!Number.isFinite(thickness)||thickness<.05||thickness>.3||
    !Number.isInteger(boards)||boards<1||boards>16||!Number.isFinite(depth)||depth<.08||depth>.4)throw Error('内部结构参数超出范围');
 const solids=shellSolids(d),wall=kind!=='deck',axis=wall?0:1,along=wall?1:0;
 let profiles=traceProfiles(solids,axis,[at-thickness/2,at+thickness/2],along);
 const parts=[];
 if(kind==='frame'){
  const start=profiles[0][0][0],end=profiles[0].at(-1)[0];
  if(end-start<depth*2)throw Error('此位置的截面高度不足以制作肋骨');
  const bottom=segmentProfile(profiles,start,start+depth);
  const rings=bottom[0].map((p,i)=>[[p[0],-thickness/2,bottom[1][i][1]],[p[0],thickness/2,p[1]],
   [p[0],-thickness/2,bottom[1][i][2]],[p[0],thickness/2,p[2]]]);
  parts.push(stockPart(rings,{type:'beam',kind,name:'贴合肋骨 · 底材',color:'#6e4b32',rotation:[0,0,Math.PI/2],position:[at,0,0]}));
  profiles=segmentProfile(profiles,start+depth,end);
 }
 const count=kind==='frame'?2:boards;
 for(let strip=0;strip<count;strip++){
  const ranges=profiles.map(profile=>profile.map(([q,lo,hi])=>{
   if(kind==='frame')return strip?[q,Math.max(lo,hi-depth),hi]:[q,lo,Math.min(hi,lo+depth)];
   return [q,lo+(hi-lo)*strip/count,lo+(hi-lo)*(strip+1)/count];
  }));
  const rings=ranges[0].map(([q,lo,hi],i)=>wall?
   [[q,-thickness/2,ranges[1][i][1]],[q,thickness/2,lo],[q,-thickness/2,ranges[1][i][2]],[q,thickness/2,hi]]:
   [[q,-thickness/2,lo],[q,thickness/2,ranges[1][i][1]],[q,-thickness/2,hi],[q,thickness/2,ranges[1][i][2]]]);
  const batches=splitRings(rings);
  for(const [index,batch] of batches.entries())parts.push(stockPart(batch,{kind,type:kind==='frame'?'beam':'panel',
   name:(kind==='deck'?'随形甲板':kind==='frame'?'贴合肋骨':'水密舱壁')+' · '+(strip+1)+(batches.length>1?' / 第 '+(index+1)+' 段':''),
   color:kind==='deck'?'#b88e58':kind==='frame'?'#6e4b32':'#4d786b',
   rotation:wall?[0,0,Math.PI/2]:[0,0,0],position:wall?[at,0,0]:[0,at,0]}));
 }
 const cutters=kind==='deck'&&trim?d.parts.filter(p=>['beam','panel','patch','mast'].includes(p.type)).flatMap(p=>partSolids(p,d.hull)):solids;
 const result=trim?trimFittedStock(d,parts,cutters,kind):parts;
 validateDesign({...d,parts:[...d.parts,...result]});
 return result;
}

export function installFitted(d,settings){
 const parts=planFitted(d,settings),next=copy(d);
 if(!next.bondMode)migrateBonds(next,attachmentGraph(next));
 const solids=new Map([...d.parts,...parts].map(p=>[p.id,partSolids(p,d.hull)]));
 const bounds=new Map([...solids].map(([id,shapes])=>[id,[0,1,2].map(i=>[Math.min(...shapes.map(s=>s.min[i])),Math.max(...shapes.map(s=>s.max[i]))])]));
 const near=(a,b)=>bounds.get(a.id).every(([lo,hi],i)=>lo<=bounds.get(b.id)[i][1]+.03&&hi>=bounds.get(b.id)[i][0]-.03);
 const all=[...next.parts,...parts];next.parts=all;
 const visited=new Set();
 for(const p of parts)for(const q of all){
  if(p.id===q.id||!fixedStructure.has(q.type)||!near(p,q))continue;
  const key=[p.id,q.id].sort().join('|');if(visited.has(key))continue;visited.add(key);
  const seam=findBondContact(next,p.id,q.id,'peg',{wholeSeam:true});
  const embedded=embeddedFaceContact(p,q,d.hull,solids.get(q.id));
  const contact=(seam?.area??0)>=(embedded?.area??0)?seam:embedded;
  if(contact?.area>=.002)addBond(next,p.id,q.id,{...contact,type:'peg'});
 }
 const added=new Set(parts.map(p=>p.id));
 if(bondComponents(next).some(group=>group.every(id=>added.has(id)))){
  throw Error('部分材料没有足够的贴合面，请调整位置或厚度');
 }
 validateDesign(next);Object.assign(d,next);
 return parts;
}
