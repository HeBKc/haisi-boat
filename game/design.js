import {validateMilling} from './milling-geometry.js';
import {loftDimensions,validateLoftStock} from './loft-stock.js';
import {validateLines} from './loft-lines.js';
import {defaultSail,sailGeometry,validateSail} from './sail-geometry.js';
import {patchGeometry,validatePatch} from './patch-geometry.js';
import {convexSamples} from './convex.js';
// Pure, serializable design model. Dimensions are metres, masses kilograms.
import {timberVolume} from './timber-volume.js';
import {hasTimberShape,timberGeometry,scaledWood} from './timber-geometry.js';
import {rotateVector} from './math.js';
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const copy=x=>structuredClone(x);
export const uid=()=>globalThis.crypto?.randomUUID?.()||`p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const CATALOG=[
 {type:'patch',name:'接缝补片',hidden:true,category:'structure',icon:'panel',size:[1,1,1],density:1000,description:'由填缝工具按实际接缝生成的实体补片，可移动、拆除和复用。'},
 {type:'mast',name:'船桅',category:'rig',icon:'mast',size:[.38,10,.38],density:600,description:'圆木桅杆。可自由改变高度、粗细与安装角度。'},
 {type:'sail',name:'硬帆',category:'rig',icon:'sail',size:[5.8,7,.18],density:2.8,description:'竹篾帆骨与布帆。面积影响推力，也增加倾覆力矩。'},
 {type:'rudder',name:'船舵',category:'rig',icon:'rudder',size:[.3,2.6,1.5],density:650,description:'海试中 A / D 操舵。舵面积和安装位置影响转向。'},
 {type:'bulkhead',name:'水密舱壁',category:'structure',icon:'wall',size:[.14,3,5],density:600,description:'自动适配所在截面。移动、缩小或旋转后会改变水密覆盖率。'},
 {type:'beam',name:'方木梁',category:'structure',icon:'beam',size:[4,.24,.24],density:620,description:'任意长度、方向的木构件，供搭建框架、挑台与结构。'},
 {type:'panel',name:'木板',category:'structure',icon:'panel',size:[3,.12,1.5],density:600,description:'自由加工与铺接的木板。围合船底、舷侧和艏艉后，实际产生排水空间；缺板会打开水密结构。'},
 {type:'float',name:'密封浮箱',category:'structure',icon:'float',size:[6,1.5,1.6],density:110,description:'独立密闭排水模块。自由缩放与连接可搭建双体船、木筏和侧浮体，破损或脱离后仍单独计算浮力。'},
 {type:'cabin',name:'艉楼',category:'structure',icon:'cabin',size:[3.6,2.4,4],density:65,description:'带窗、格栅和瓦顶的船舱。上层建筑会抬高重心。'},
 {type:'cargo',name:'贸易货箱',category:'payload',icon:'crate',size:[1.3,1.1,1.2],density:440,description:'运输货物。体积、密度、位置决定载荷与重心。'},
 {type:'barrel',name:'储水桶',category:'payload',icon:'barrel',size:[.85,1.15,.85],density:780,description:'圆木桶与金属箍。可作为货物或压载。'},
 {type:'ballast',name:'压载石',category:'payload',icon:'ballast',size:[1.8,.45,1],density:2600,description:'高密度压载，低放可以改善稳性，但会增加吃水。'},
 {type:'lantern',name:'船灯',category:'utility',icon:'lantern',size:[.42,.54,.42],density:36,description:'可放置于甲板或支架。可单独开关，开启后照亮附近的船板、帆和海面。'},
 {type:'pump',name:'舱底泵',category:'utility',icon:'pump',size:[.6,.9,.6],density:420,description:'实验性泵，按所在舱区排水；缩放改变排量。'},
 {type:'engine',name:'试验推进器',category:'utility',icon:'engine',size:[1.3,.8,.8],density:600,description:'供自由试验的动力部件，非宋船历史构件。油门控制其推力。'},
];
export const categoryNames={structure:'船体结构',rig:'桅帆与操纵',payload:'货物与压载',utility:'试验设备'};
export function makePart(type,position=[0,3,0]){const t=CATALOG.find(p=>p.type===type);if(!t)throw Error('Unknown part');return {id:uid(),type,name:t.name,position:[...position],rotation:[0,0,0],scale:[1,1,1],density:t.density,attachTo:'auto',jointStrength:250,color:type==='sail'?'#d5b779':type==='cargo'?'#a86838':type==='ballast'?'#69736e':'#885d39'};}
export function makeDesign(template='junk'){
 const d={format:'haisi-sandbox',version:2,id:uid(),name:template==='empty'?'未命名设计':'刺桐 · 远航号',hull:{enabled:true,length:24,thickness:.14,density:620,color:'#71492e',deck:true,stations:[
  {id:uid(),u:0,width:.25,keel:1.3,sheer:4.1,flare:.65},
  {id:uid(),u:.12,width:4.1,keel:.25,sheer:3.4,flare:.63},
  {id:uid(),u:.30,width:6.5,keel:0,sheer:3.05,flare:.58},
  {id:uid(),u:.5,width:7,keel:0,sheer:3,flare:.58},
  {id:uid(),u:.72,width:5.9,keel:.12,sheer:3.15,flare:.65},
  {id:uid(),u:.90,width:2.8,keel:.7,sheer:3.7,flare:.75},
  {id:uid(),u:1,width:.18,keel:2.0,sheer:4.8,flare:.8}]},parts:[]};
 if(template==='empty')return d;
 for(const [x,h,w] of [[-4.9,10.7,6.3],[3.5,8.6,5.2]]){
  const deck=section(d.hull,x).sheer+.012;
  const mast=makePart('mast',[x,deck,0]);mast.scale[1]=h/10;d.parts.push(mast);
  const sail=makePart('sail',[x,deck+1.57,0]);
  sail.scale=[w/5.8,(h-2.1)/8.04,.85];
  sail.rig={...defaultSail(),clearance:.34};sail.attachTo=mast.id;
  d.parts.push(sail);
 }
 let p=makePart('cabin',[-8.6,3.6,0]);p.scale=[.8,.86,.50];d.parts.push(p);
 p=makePart('rudder',[-12.74,-.68,0]);p.rotation[1]=Math.PI/2;p.scale=[.8,1.55,.88];p.attachTo='hull';d.parts.push(p);
 for(const [y,z] of [[1.75,-.43],[2.48,.43]]){
  const support=makePart('beam',[-12.26,y,z]);support.name='艉舵承';
  support.scale=[.165,.48,.64];d.parts.push(support);
 }
 for(const x of [-7,-3,1,5,8])d.parts.push(makePart('bulkhead',[x,0,0]));
 for(const x of [-4,0,4])for(const z of [-1.4,1.4]){
  d.parts.push(makePart('ballast',[x,.65,z]));
  const y=Math.max(section(d.hull,x-.65).sheer,section(d.hull,x+.65).sheer)+.013;
  d.parts.push(makePart('cargo',[x,y,z]));
 }
 const barrelDeck=section(d.hull,-7).sheer+.013;
 d.parts.push(makePart('barrel',[-6.6,barrelDeck,-1.7]),makePart('barrel',[-6.6,barrelDeck,1.7]));
 return d;
}

export function makeCutter(){
 const d=makeDesign();
 d.name='逐浪 · 轻帆号';
 d.hull.length=16;
 for(const station of d.hull.stations)station.width*=.7;
 const [mast]=d.parts.filter(p=>p.type==='mast');
 const sail=d.parts.find(p=>p.type==='sail'&&p.attachTo===mast.id);
 const rudder=d.parts.find(p=>p.type==='rudder');
 const supports=d.parts.filter(p=>p.name==='艉舵承');
 const ballast=d.parts.filter(p=>p.type==='ballast'&&p.position[0]===0);
 for(const stone of ballast)stone.position[2]*=.65;
 mast.position[0]*=2/3; mast.scale[1]*=.79;
 sail.position[0]=mast.position[0]; sail.scale[0]*=.76; sail.scale[1]*=.72;
 rudder.position[0]=-8.64;rudder.scale=[.65,1.3,.76];
 for(const support of supports)support.position[0]=-8.22;
 d.parts=[mast,sail,rudder,...supports,...ballast];
 return d;
}
export function section(hull,x){const u=clamp(x/hull.length+.5,0,1),s=hull.stations;let i=0;while(i<s.length-2&&s[i+1].u<u)i++;const a=s[i],b=s[i+1],t=clamp((u-a.u)/(b.u-a.u),0,1),v=t*t*(3-2*t),mix=k=>a[k]*(1-v)+b[k]*v;return {width:mix('width'),keel:mix('keel'),sheer:mix('sheer'),flare:mix('flare')};}
export function hullPoint(hull,x,t,side=1){const s=section(hull,x);return [x,s.keel+(s.sheer-s.keel)*t,side*s.width/2*(.035+.965*Math.pow(t,s.flare))];}
export function bottomAt(hull,x,z){const s=section(hull,x),r=clamp((Math.abs(z)/(s.width/2)-.035)/.965,0,1);return s.keel+(s.sheer-s.keel)*Math.pow(r,1/s.flare);}
export const wallSection=(p,hull)=>p.section||section(hull,p.position[0]);
export function partDimensions(p,hull){if(p.rig){const g=sailGeometry(p.rig,p.scale);return g.max.map((v,i)=>v-g.min[i]);}if(p.type==='patch'){const g=patchGeometry(p);return g.max.map((x,i)=>x-g.min[i]);}const t=CATALOG.find(v=>v.type===p.type);let size=p.wood?.loft?loftDimensions(p.wood.loft):[...t.size];if(p.type==='bulkhead'){const s=wallSection(p,hull);size=[.14,s.sheer-s.keel,s.width*.98];}return size.map((v,i)=>v*p.scale[i]);}
export function partCenter(p,hull){if(p.rig)return rotateVector(sailGeometry(p.rig,p.scale).center,p.rotation).map((v,i)=>v+p.position[i]);const size=partDimensions(p,hull);let x=p.type==='sail'?size[0]*.43:0,y=size[1]/2+(p.type==='bulkhead'?wallSection(p,hull).keel*p.scale[1]:0),z=0;if(p.type==='patch')[x,y,z]=patchGeometry(p).center;else if(hasTimberShape(p))[x,y,z]=timberGeometry(size,scaledWood(p)).center;let c=Math.cos(p.rotation[0]),s=Math.sin(p.rotation[0]);[y,z]=[y*c-z*s,y*s+z*c];c=Math.cos(p.rotation[2]);s=Math.sin(p.rotation[2]);[x,y]=[x*c-y*s,x*s+y*c];c=Math.cos(p.rotation[1]);s=Math.sin(p.rotation[1]);[x,z]=[x*c+z*s,-x*s+z*c];return [p.position[0]+x,p.position[1]+y,p.position[2]+z];}
export function partMass(p,hull){if(p.rig)return Math.max(.1,sailGeometry(p.rig,p.scale).area*.18*p.scale[2]*p.density);if(p.type==='patch')return Math.max(.1,patchGeometry(p).volume*p.density);const s=partDimensions(p,hull);if(hasTimberShape(p))return Math.max(.1,timberGeometry(s,scaledWood(p)).volume*p.density);return Math.max(.1,s[0]*s[1]*s[2]*p.density*(p.type==='mast'?Math.PI/4:p.type==='barrel'?.7:1));}
export function sampleHull(hull,nx=48,nz=16){const columns=[],dx=hull.length/nx;let area=0,deckArea=0;
 for(let i=0;i<nx;i++){const x=-hull.length/2+(i+.5)*dx,s=section(hull,x),dz=s.width/nz;area+=2*Math.hypot(s.sheer-s.keel,s.width/2)*dx;deckArea+=s.width*dx;for(let j=0;j<nz;j++){const z=-s.width/2+(j+.5)*dz,bottom=bottomAt(hull,x,z);columns.push({x,z,bottom,top:s.sheer,area:dx*dz,volume:(s.sheer-bottom)*dx*dz});}}
 return {columns,area:area+(hull.deck?deckArea:0),deckArea,volume:columns.reduce((n,c)=>n+c.volume,0)};
}
export function buoyancySamples(d,nx=40,nz=14,includeInternal=false,{includeSolids=true}={}){
 const points=[];if(d.hull.enabled!==false)for(const c of sampleHull(d.hull,nx,nz).columns)for(let j=0;j<3;j++){const h=(c.top-c.bottom)/3;points.push({position:[c.x,c.bottom+h*(j+.5),c.z],volume:c.volume/3,height:h,owner:'hull'});}
 for(const p of d.parts.filter(p=>p.type==='float')){const size=partDimensions(p,d.hull);for(let i=0;i<8;i++)for(let j=0;j<4;j++)for(let k=0;k<4;k++){const v=[(i/8+.5/8-.5)*size[0],(j+.5)/4*size[1],(k/4+.5/4-.5)*size[2]],a=p.rotation;let [x,y,z]=v,c=Math.cos(a[0]),s=Math.sin(a[0]);[y,z]=[y*c-z*s,y*s+z*c];c=Math.cos(a[2]);s=Math.sin(a[2]);[x,y]=[x*c-y*s,x*s+y*c];c=Math.cos(a[1]);s=Math.sin(a[1]);[x,z]=[x*c+z*s,-x*s+z*c];points.push({position:[x+p.position[0],y+p.position[1],z+p.position[2]],volume:size[0]*size[1]*size[2]/128,height:Math.max(.08,size[1]/4),owner:p.id});}}
 if(d.hull.enabled===false){const chambers=timberVolume(d).chambers;if(includeSolids)points.push(...solidSamples(d));const outside=includeInternal?points:points.filter(p=>!chambers.some(c=>c.contains(p.position)));return [...outside,...chambers.flatMap(c=>c.samples)];}return points;
}
export function designStats(d){const geometry=sampleHull(d.hull),timberMass=d.hull.enabled===false?0:geometry.area*d.hull.thickness*d.hull.density+geometry.deckArea*18;let mass=timberMass,m=[0,timberMass*1.65,0],sailArea=0;
 for(const p of d.parts){const pm=partMass(p,d.hull),c=partCenter(p,d.hull);mass+=pm;m=m.map((v,i)=>v+c[i]*pm);if(p.type==='sail'){const size=partDimensions(p,d.hull);sailArea+=p.rig?sailGeometry(p.rig,p.scale).planArea:size[0]*size[1]*.79;}}
 const enclosure=timberVolume(d),points=buoyancySamples(d,48,16),volume=points.reduce((v,p)=>v+p.volume,0),cg=m.map(v=>v/Math.max(.1,mass)),beam=Math.max(.2,...(d.hull.enabled!==false?d.hull.stations.map(s=>s.width):[]),...d.parts.map(p=>Math.abs(p.position[2])*2+partDimensions(p,d.hull)[2]));let lo=-15,hi=35;
 for(let k=0;k<26;k++){const level=(lo+hi)/2,v=points.reduce((n,p)=>n+clamp((level-p.position[1])/p.height+.5,0,1)*p.volume,0);if(v*1025<mass)lo=level;else hi=level;}
 const draft=(lo+hi)/2;let waterplane=0,inertia=0,kbMass=0,vol=0;for(const p of points){const fraction=clamp((draft-p.position[1])/p.height+.5,0,1),v=p.volume*fraction;vol+=v;kbMass+=v*(p.position[1]-(1-fraction)*p.height/2);if(fraction>0&&fraction<1){const area=p.volume/p.height;waterplane+=area;inertia+=area*p.position[2]**2;}}
 const gm=vol?kbMass/vol+inertia/vol-cg[1]:0;return {mass,timberMass,cg,sailArea,beam,volume,enclosedVolume:enclosure.volume,chambers:enclosure.chambers.length,maxDisplacement:volume*1025,draft,freeboard:(d.hull.enabled===false?Math.max(0,...enclosure.chambers.map(c=>c.top),...d.parts.filter(p=>p.type==='float').map(p=>p.position[1]+partDimensions(p,d.hull)[1])):Math.min(...d.hull.stations.map(s=>s.sheer)))-draft,gm,waterplane,parts:d.parts.length};
}
export function compartments(d,columns=sampleHull(d.hull).columns){const half=d.hull.length/2,walls=d.parts.filter(p=>p.type==='bulkhead'&&Math.abs(p.position[0])<half-.05).sort((a,b)=>a.position[0]-b.position[0]);const unique=walls.filter((p,i)=>!i||p.position[0]-walls[i-1].position[0]>.15);const edges=[-half,...unique.map(p=>p.position[0]),half];const bays=edges.slice(1).map((x,i)=>{const cells=columns.filter(c=>c.x>=edges[i]&&c.x<x);return {min:edges[i],max:x,cells,capacity:cells.reduce((v,c)=>v+c.volume,0)};});
 const connections=unique.map(p=>{const s=section(d.hull,p.position[0]),coverage=clamp(p.scale[1],0,1)*clamp(p.scale[2]-Math.abs(p.position[2])*2/s.width,0,1)*clamp(1-Math.abs(p.position[1])/(s.sheer-s.keel),0,1)*Math.abs(Math.cos(p.rotation[1]))*Math.abs(Math.cos(p.rotation[2]));return {part:p.id,area:coverage>.995?0:(1-coverage)*s.width*(s.sheer-s.keel)*.55};});return {bays,connections};
}
export class History{constructor(d){this.past=[];this.future=[];this.present=JSON.stringify(d);}commit(d){const next=JSON.stringify(d);if(next===this.present)return;this.past.push(this.present);this.past=this.past.slice(-60);this.present=next;this.future=[];}undo(){if(!this.past.length)return null;this.future.push(this.present);this.present=this.past.pop();return JSON.parse(this.present);}redo(){if(!this.future.length)return null;this.past.push(this.present);this.present=this.future.pop();return JSON.parse(this.present);}}
function validateData(d){if(!d||d.format!=='haisi-sandbox'||d.version!==2||!d.hull||!Array.isArray(d.parts)||d.parts.length>300)throw Error('不是有效的 v2 船舶蓝图');const num=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;const h=d.hull;if(!num(h.length,6,60)||!num(h.thickness,.03,.6)||!num(h.density,100,2000)||!Array.isArray(h.stations)||h.stations.length<3||h.stations.length>24)throw Error('船体参数超出范围');let last=-1;for(const s of h.stations){if(typeof s.id!=='string'||!num(s.u,0,1)||s.u-last<.009||!num(s.width,.1,24)||!num(s.keel,-2,8)||!num(s.sheer,.3,12)||s.sheer-s.keel<.3||!num(s.flare,.2,2))throw Error('截面参数无效');last=s.u;}if(h.stations[0].u!==0||h.stations.at(-1).u!==1)throw Error('缺少艏艉端截面');for(const p of d.parts){if(typeof p.id!=='string'||!CATALOG.some(t=>t.type===p.type)||!num(p.density,0,12000))throw Error('部件参数无效');for(const [key,a,b] of [['position',-80,80],['rotation',-100,100],['scale',.05,12]])if(!Array.isArray(p[key])||p[key].length!==3||!p[key].every(v=>num(v,a,b)))throw Error('部件变换无效');}if(new Set(d.parts.map(p=>p.id)).size!==d.parts.length)throw Error('部件编号重复');return copy(d);}

export function validateDesign(d){
 const value=validateData(d),identifier=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,90}$/.test(v);
 if(value.lines!==undefined)validateLines(value.lines);
 for(const p of value.parts)if(p.construction!==undefined&&
  (!['deck','bulkhead','frame'].includes(p.construction)||
   !(p.type==='patch'&&p.construction==='deck'&&p.seal?.method==='fitted')&&(!['panel','beam'].includes(p.type)||!p.wood?.loft)))throw Error('内构材料记录无效');
 for(const p of value.parts)if(p.lightOn!==undefined&&(p.type!=='lantern'||typeof p.lightOn!=='boolean'))throw Error('船灯状态无效');
 for(const p of value.parts)if(p.rig!==undefined){
  if(p.type!=='sail')throw Error('帆型只能用于船帆');
  validateSail(p.rig);
 }
 for(const p of value.parts)if(p.wood?.loft!==undefined){
  if(!['panel','beam'].includes(p.type)||p.wood.milling?.some?.(c=>c?.kind==='tenon'))throw Error('仅木料支持型线放样，端榫请使用直梁');
  validateLoftStock(p.wood.loft);
 }
 if(!identifier(value.id)||typeof value.name!=='string'||value.name.length>80||typeof value.hull.deck!=='boolean')throw Error('蓝图元数据无效');
 if(!value.hull.stations.every(s=>identifier(s.id))||new Set(value.hull.stations.map(s=>s.id)).size!==value.hull.stations.length)throw Error('截面编号无效');
 if(!value.parts.every(p=>identifier(p.id)&&typeof p.name==='string'&&p.name.length<=80&&/^#[a-fA-F0-9]{6}$/.test(p.color)))throw Error('部件元数据无效');
 for(const p of value.parts){if(p.type==='patch'||p.seal!==undefined)validatePatch(p);if(p.section!==undefined){const s=p.section,finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;if(p.type!=='bulkhead'||!s||!finite(s.width,.1,24)||!finite(s.keel,-2,8)||!finite(s.sheer,.3,12)||s.sheer-s.keel<.3||!finite(s.flare,.2,2))throw Error('固定舱壁截面无效');}if(p.wood!==undefined){const w=p.wood;if(!['beam','panel'].includes(p.type)||!w||!Array.isArray(w.bend)||w.bend.length!==2||!w.bend.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=1000&&Math.abs(v*p.scale[i+1])<=20)||!Array.isArray(w.taper)||w.taper.length!==2||!w.taper.every(v=>Number.isFinite(v)&&v>=.03&&v<=3))throw Error('木料曲线或收窄参数无效');if(w.rake!==undefined&&(!Array.isArray(w.rake)||w.rake.length!==2||!w.rake.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=1000&&Math.abs(v*p.scale[i+1])<=20)))throw Error('木料端部偏移无效');if(w.cut!==undefined&&(!Array.isArray(w.cut)||w.cut.length!==4||!w.cut.every(v=>Number.isFinite(v)&&Math.abs(v)<=1000)))throw Error('木料切角无效');if(w.milling!==undefined)validateMilling(w.milling);timberGeometry(partDimensions(p,value.hull),scaledWood(p));}if(p.attachTo!==undefined&&p.attachTo!=='auto'&&p.attachTo!=='none'&&p.attachTo!=='hull'&&!value.parts.some(q=>q.id===p.attachTo&&q.id!==p.id))throw Error('部件连接目标无效');if(p.jointStrength!==undefined&&(!Number.isFinite(p.jointStrength)||p.jointStrength<1||p.jointStrength>10000))throw Error('连接强度无效');}if(value.bondMode!==undefined&&typeof value.bondMode!=='boolean')throw Error('接合模式无效');if(value.bonds!==undefined){if(!Array.isArray(value.bonds)||value.bonds.length>2000||new Set(value.bonds.map(b=>b.id)).size!==value.bonds.length)throw Error('接合记录无效');const pairs=new Set();for(const b of value.bonds){const pair=[b.a,b.b].sort().join(':');if(!identifier(b.id)||b.a===b.b||![b.a,b.b].every(id=>id==='hull'||value.parts.some(p=>p.id===id))||pairs.has(pair)||!['glue','mortise','peg','rope','legacy'].includes(b.type)||![b.anchorA,b.anchorB].every(a=>Array.isArray(a)&&a.length===3&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<=10000))||!Number.isFinite(b.area)||b.area<.00001||b.area>10000||!Number.isFinite(b.strength)||b.strength<1||b.strength>1000000)throw Error('接合参数无效');pairs.add(pair);}}if(value.groups!==undefined){if(!Array.isArray(value.groups)||value.groups.length>150||new Set(value.groups.map(g=>g.id)).size!==value.groups.length)throw Error('装配分组无效');const used=new Set();for(const g of value.groups){if(!identifier(g.id)||typeof g.name!=='string'||!g.name.trim()||g.name.length>80||!Array.isArray(g.members)||g.members.length<2||g.members.length>300)throw Error('装配分组无效');for(const id of g.members){if(used.has(id)||!value.parts.some(p=>p.id===id))throw Error('装配成员重复或缺失');used.add(id);}}}if(value.hull.enabled!==undefined&&typeof value.hull.enabled!=='boolean')throw Error('主船壳状态无效');return value;
}

export function makeCatamaran(){
 const d=makeDesign('empty');d.name='双羽 · 自建双体船';d.hull.enabled=false;
 for(const z of [-3.6,3.6]){
  const float=makePart('float',[0,0,z]);float.scale=[2,1,1.5];d.parts.push(float);
 }
 for(const x of [-4,0,4]){
  const beam=makePart('beam',[x,1.5,0]);beam.rotation[1]=Math.PI/2;beam.scale=[2.3,2,2];d.parts.push(beam);
 }
 const deck=makePart('panel',[0,1.98,0]);deck.scale=[3.4,1.5,5.2];d.parts.push(deck);
 const mast=makePart('mast',[0,2.16,0]);mast.scale=[1,.75,1];d.parts.push(mast);
 const sail=makePart('sail',[0,3.46,0]);sail.scale=[.7,.73,.8];
 sail.rig={...defaultSail(),clearance:.42};sail.attachTo=mast.id;d.parts.push(sail);
 const rudder=makePart('rudder',[-6.95,-.32,3.6]);rudder.rotation[1]=Math.PI/2;d.parts.push(rudder);
 const mount=makePart('beam',[-6.10,.94,3.6]);mount.scale=[.05,.55,.55];d.parts.push(mount);
 for(const x of [-2,2])for(const z of [-1.5,1.5])d.parts.push(makePart('cargo',[x,2.16,z]));
 for(const p of d.parts)p.jointStrength=1800;
 return d;
}

export function solidSamples(d){const samples=[];for(const p of d.parts.filter(p=>p.type!=='float'&&!p.rig)){if(hasTimberShape(p)||p.type==='patch'){const size=partDimensions(p,d.hull),g=p.type==='patch'?patchGeometry(p):timberGeometry(size,scaledWood(p));for(const seg of g.segments){if(seg.clipped){const axes=[[seg.max[0]-seg.min[0],0,0],[0,seg.max[1]-seg.min[1],0],[0,0,seg.max[2]-seg.min[2]]],height=Math.max(.06,axes.reduce((v,a)=>v+Math.abs(rotateVector(a,p.rotation)[1]),0));for(const sample of convexSamples(seg)){const v=rotateVector(sample.position,p.rotation);samples.push({position:v.map((x,i)=>x+p.position[i]),volume:sample.volume,height,owner:p.id,solid:true});}continue;}const a=seg.vertices[0],b=seg.vertices[4],wa=seg.vertices[3][2]-a[2],wb=seg.vertices[7][2]-b[2],dx=b[0]-a[0];for(const t of [.25,.75])for(const across of [-.25,.25]){const width=wa+(wb-wa)*t,local=[a[0]+dx*t,a[1]+(b[1]-a[1])*t+size[1]/2,(a[2]+wa/2)*(1-t)+(b[2]+wb/2)*t+across*width],rotated=rotateVector(local,p.rotation),height=Math.abs(rotateVector([dx/2,0,0],p.rotation)[1])+Math.abs(rotateVector([0,size[1],0],p.rotation)[1])+Math.abs(rotateVector([0,0,width/2],p.rotation)[1]);samples.push({position:rotated.map((v,i)=>v+p.position[i]),volume:dx*size[1]*width/4,height:Math.max(.06,height),owner:p.id,solid:true});}}continue;}const size=partDimensions(p,d.hull),center=partCenter(p,d.hull),factor=p.type==='cabin'?.12:p.type==='sail'?.06:p.type==='pump'?.3:p.type==='engine'?.45:1;for(let i=0;i<3;i++)for(let j=0;j<2;j++)for(let k=0;k<2;k++){let [x,y,z]=[(i/3+1/6-.5)*size[0],(j/2+.25-.5)*size[1],(k/2+.25-.5)*size[2]],a=p.rotation,c=Math.cos(a[0]),s=Math.sin(a[0]);[y,z]=[y*c-z*s,y*s+z*c];c=Math.cos(a[2]);s=Math.sin(a[2]);[x,y]=[x*c-y*s,x*s+y*c];c=Math.cos(a[1]);s=Math.sin(a[1]);[x,z]=[x*c+z*s,-x*s+z*c];samples.push({position:[center[0]+x,center[1]+y,center[2]+z],volume:size[0]*size[1]*size[2]*factor/12,height:Math.max(.08,size[1]/2),owner:p.id,solid:true});}}return samples;}
