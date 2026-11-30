import * as T from 'three';
import {bankHeight,between,model,patch,randomSeed,slipwayGrade,slipways} from './citong-geometry.js';

const stations=[[0,.08],[.08,.49],[.19,.83],[.33,.98],[.5,1],[.67,.97],[.82,.78],[.94,.42],[1,.055]];
const courseRise=.079;
const shellLayers=[
 {id:'outer',name:'外层船板',offset:0,gauge:.077,stagger:0,reach:0},
 {id:'middle',name:'中层船板',offset:.077,gauge:.064,stagger:.017,reach:.032},
 {id:'inner',name:'内层船板',offset:.141,gauge:.074,stagger:.030,reach:.065},
];

function beamAt(u){
 const i=stations.findIndex((station,index)=>index>0&&u<=station[0]);
 const [x,a]=stations[Math.max(1,i)-1],[y,b]=stations[Math.max(1,i)];
 const t=(u-x)/(y-x);
 return between(a,b,t);
}
function hullPoint(u,t,side){
 const z=between(-25.5,-1.1,u);
 const keel=2.54-1.55*u+.93*Math.pow(Math.abs(2*u-1),5);
 const rise=3.72+1.1*Math.pow(Math.abs(2*u-1),3)+.52*Math.pow(1-u,6);
 const x=side*4.57*beamAt(u)*(.027+.973*Math.sin(Math.PI*.5*t)**.74);
 return [x,keel+rise*t,z];
}

function plankSurface(u,t,side,band,depth=0){
 const point=hullPoint(u,t,side);
 // Taper the shell stack at the keel and stem so it closes into the timber.
 const fullThickness=T.MathUtils.smoothstep(t,0,.18)*T.MathUtils.smoothstep(u,0,.05)
  *(1-T.MathUtils.smoothstep(u,.94,1));
 point[0]+=side*(.004*band-depth*fullThickness);
 return point;
}

export function caulkingPoint(z){
 const u=(z+25.5)/24.4;
 const [x,y]=plankSurface(u,8*courseRise,1,8);
 return [slipways[0].x+x+.002,y,z];
}

function seamFibres(s,m){
 const random=randomSeed(842367);
 const local=(z)=>{
  const [x,y]=caulkingPoint(z);
  return [x-slipways[0].x,y,z];
 };
 // Localized demonstration: coarse fibres on one side, compacted filler on the other.
 s.rope(Array.from({length:23},(_,i)=>local(-12.95+i*.062)),.009,m.caulkPaste,38);
 for(let i=0;i<34;i++){
  const z=-11.61+i*.034,p=local(z),q=local(z+.034),r=.002+random()*.0015;
  s.rope([[p[0]-.006,p[1],p[2]],[p[0]+.013+random()*.009,p[1]+(random()-.5)*.043,p[2]+.018],
   [q[0]-.004,q[1],q[2]]],r,i%3===0?m.hemp:m.oakum,5);
 }
}

function keelTimber(s,points,width,height,material){
 const curve=new T.CatmullRomCurve3(points.map(point=>new T.Vector3(...point)));
 const halfWidth=width*.5,halfHeight=height*.5,chamfer=.046;
 const perimeter=[[-halfWidth,-halfHeight+chamfer],[-halfWidth+chamfer,-halfHeight],
  [halfWidth-chamfer,-halfHeight],[halfWidth,-halfHeight+chamfer],
  [halfWidth,halfHeight-chamfer],[halfWidth-chamfer,halfHeight],
  [-halfWidth+chamfer,halfHeight],[-halfWidth,halfHeight-chamfer]];
 function profile(u,side){
  const p=curve.getPoint(u),axis=curve.getTangent(u);
  const [x,h]=perimeter[side];
  return [p.x+x,p.y+h*axis.z,p.z-h*axis.y];
 }
 const sections=Math.max(12,points.length*2);
 for(let i=0;i<8;i++){
  const next=(i+1)%8;
  const uvLength=curve.getLength()*.4;
  s.mesh(patch(1,sections,(u,v)=>{
   const a=profile(u,i),b=profile(u,next);
   return a.map((value,j)=>between(value,b[j],v));
  },(u,v)=>[u*uvLength,v*.19+i*.23],()=>i%2?.87:.98),material);
 }
 for(const u of [0,1]){
  const cap=curve.getPoint(u).toArray();
  s.mesh(patch(1,8,(side,radius)=>profile(u,Math.round(side*8)%8).map((value,j)=>between(cap[j],value,radius)),
   (a,b)=>[a*.49,b*.165],()=>.84),material);
 }
}

function plank(s,m,u0,u1,t0,t1,side,band,plankIndex,layer){
 const {id,offset,gauge}=layer;
 const outer=id==='outer',inner=id==='inner';
 const bias=s.random()*.10+.88,grain=plankIndex*.48+band*.43+offset*16.1;
 const columns=Math.max(4,Math.ceil((u1-u0)*(outer?108:68)));
 const sample=(u,v,depth=0)=>plankSurface(between(u0,u1,u),between(t0,t1,v),side,band,offset+gauge*depth);
 const faceUV=(u,v)=>[u*(u1-u0)*8.1+grain,v*.53+grain*.73];
 const faceColor=(u,v)=>bias*(.87+.13*Math.sin(v*Math.PI));
 const wood=outer?(band%4===2?m.aged:m.fresh):inner?m.aged:m.sapwood;
 s.mesh(patch(2,columns,(u,v)=>sample(u,v),faceUV,faceColor),wood);
 // Show the cross-grain ends and retain the inner skin where it faces the hold.
 if(inner||(id==='middle'&&band<5)){
  s.mesh(patch(2,columns,(u,v)=>sample(1-u,v,1),faceUV,faceColor),wood);
 }
 for(const t of [0,1])s.mesh(patch(1,columns,(u,depth)=>sample(u,t,depth),
  (u,v)=>[u*(u1-u0)*7.2+grain,v*.09+band*.50],()=>bias*.81),wood);
 for(const u of [0,1])s.mesh(patch(2,1,(depth,v)=>sample(u,v,depth),
  (u,v)=>[u*.26+grain,v*.58+band*.62],()=>bias*.91),outer?m.sapwood:wood);
 if(outer){
  for(const u of [.054,.944]){
   const p=sample(u,.66);
   const length=side>0&&band>=6&&u1>.61&&plankIndex%3===0?.072:.011;
   const end=[p[0]+length*side,p[1]+length*.12,p[2]-.002];
   s.rod([p[0]-.025*side,p[1]-.003,p[2]],end,.012,.017,m.iron,5);
   s.box([.012,.036,.035],end,m.ironFace,[.18+grain*.22,0,0],.004);
  }
 }
}

function buildPlanking(parent,m){
 for(const layer of shellLayers){
  const group=new T.Group();
  group.name=layer.name;
  group.userData.citongShellLayer=layer.id;
  parent.add(group);
  const s=model(group,randomSeed(92824+Math.round(layer.offset*1000)));
  for(const side of [-1,1])for(let band=0;band<12;band++){
   if(layer.id==='inner'&&band<5)continue;
   const baseEnd=side<0||band<5?1:Math.max(.62,1-(band-3)*.072);
   // Leave stepped ends on the unfinished starboard side so every skin is visible.
   const max=Math.min(1,baseEnd+layer.reach);
   const min=side>0&&band>7?Math.max(0,(band-7)*.097-layer.reach):0;
   const t0=band*courseRise+(band===0?0:layer.stagger);
   const t1=Math.min(.995,t0+.087+(band===4&&layer.id==='middle'?layer.stagger*.80:0));
   const uCuts=[min];
   for(let i=1;i<7;i++){
    const cut=(i+(band%3-1)*.28)/7+layer.stagger*1.4;
    if(cut>min+.06&&cut<max-.06)uCuts.push(cut);
   }
   uCuts.push(max);
   for(let i=1;i<uCuts.length;i++)plank(s,m,uCuts[i-1]+.00035,uCuts[i]-.00035,t0,t1,side,band,i,layer);
  }
 }
}

function bulwark(s,m){
 for(const side of [-1,1]){
  for(let i=0;i<10;i++){
   const x=side*between(.7,2.98,i/9),z=between(-25.2,-20.3,i/9);
   const base=6.8-(z+25.2)*.15;
   s.rod([x,base,z],[x,base+1.54,z],.1,.08,m.dark,7);
  }
  const railPoints=Array.from({length:9},(_,i)=>{
   const z=between(-25.2,-20.3,i/8);
   return [side*between(.7,2.98,i/8),8.34-(z+25.2)*.15,z];
  });
  s.rope(railPoints,.14,m.oiled,24);
  s.mesh(patch(3,20,(u,v)=>{
   const z=between(-25.2,-20.3,u);
   return [side*between(.7,2.98,u),6.8-(z+25.2)*.15+v*.95,z];
  },(u,v)=>[u*1.8,v*.78]),m.aged);
 }
 for(let i=0;i<17;i++){
  const z=between(-25.16,-20.28,i/16);
  s.box([between(1.42,5.65,i/16),.15,.3],[0,6.88-(z+25.2)*.15,z],m.aged);
 }
 for(let i=0;i<8;i++)s.box([1.32,.13,.31],[0,4.42+i*.23,-18.24-i*.31],m.aged);
}

function buildBulkhead(parent,m,station){
 const group=new T.Group();
 group.name=`舱壁 ${13-station}`;
 group.userData.citongBulkhead=true;
 parent.add(group);
 const s=model(group,randomSeed(1907+station*77));
 const u=station/13,top=station<3?.89:.94;
 const thickness=.112,z=hullPoint(u,0,1)[2];
 const courses=8;
 for(let i=0;i<courses;i++){
  const a=i/courses*top,b=(i+1)/courses*top;
  const offset=s.random()*7,shade=.86+s.random()*.21;
  const material=(i+station)%5===1?m.fresh:m.aged;
  const section=(span,t,side)=>{
   const [width,y]=hullPoint(u,t,1);
   return [(2*span-1)*Math.max(.05,width-.028),y,z+side*thickness*.5];
  };
  for(const side of [-1,1]){
   s.mesh(patch(2,14,(span,height)=>{
    const t=between(a,b,height),p=section(span,t,side);
    p[2]-=side*.009*(1-Math.sin(Math.PI*height)**.64);
    return p;
   },(span,height,[x,y])=>[offset+x*.32,y*1.29+.73*offset],(span,height)=>shade*(.92+.08*Math.sin(height*Math.PI))),material);
  }
  for(const t of [a,b])s.mesh(patch(1,14,(span,depth)=>section(span,t,2*depth-1),
   (span,depth,[x])=>[x*.32+offset,depth*.08+offset],()=>shade*.89),material);
  for(const span of [0,1])s.mesh(patch(2,1,(depth,height)=>section(span,between(a,b,height),2*depth-1),
   (depth,height)=>[depth*.1,height*.32+offset],()=>shade*.92),m.sapwood);
 }
 const p=hullPoint(u,top,1);
 s.beam([-p[0],p[1]+.036,z],[p[0],p[1]+.036,z],.15,.24,m.fresh);
}

function buildMastStep(parent,m,u,size,cabin){
 const group=new T.Group();
 group.name=`第${cabin}舱桅座`;
 group.userData.citongMastStep=cabin;
 parent.add(group);
 const s=model(group);
 const [,keel,z]=hullPoint(u,0,1);
 const bottom=keel+.222;
 const width=1.17*size,length=1.11*size;
 const shoulder=.13*size;
 s.box([width*(1.03),shoulder,length*1.12],[0,bottom+shoulder*.5,z],m.dark,null,.025*size);
 for(const offset of [-.46,.46]){
  const bearing=hullPoint((z+25.5+offset*size)/24.4,.13,1);
  s.beam([-bearing[0],bottom-.03,z+offset*size],[bearing[0],bottom-.03,z+offset*size],.19*size,.22*size,m.aged);
 }

 // A separate bottom closes the pocket while the upper piece reveals its walls.
 const face=new T.Shape();
 face.moveTo(-width/2,-length/2);face.lineTo(width/2,-length/2);
 face.lineTo(width/2,length/2);face.lineTo(-width/2,length/2);face.closePath();
 const halfPocket=.225*size;
 const pocket=new T.Path();
 pocket.moveTo(-halfPocket,-halfPocket);pocket.lineTo(-halfPocket,halfPocket);
 pocket.lineTo(halfPocket,halfPocket);pocket.lineTo(halfPocket,-halfPocket);pocket.closePath();
 face.holes.push(pocket);
 const block=new T.ExtrudeGeometry(face,{depth:.35*size,bevelEnabled:true,bevelSize:.017*size,
  bevelThickness:.016*size,bevelSegments:1,steps:1});
 s.mesh(block,m.oiled,[0,bottom+shoulder,z],[-Math.PI/2,0,0]);
 for(const x of [-width*.37,width*.37])for(const dz of [-length*.38,length*.38]){
  s.rod([x,bottom+shoulder+.351*size,z+dz],[x,bottom+shoulder+.364*size,z+dz],.026*size,.023*size,m.dark,6);
 }
}

function buildMastPartner(s,m,u){
 const [,y,z]=hullPoint(u,.89,1);
 for(const offset of [-.36,.36]){
  const [width]=hullPoint(u+offset/24.4,.89,1);
  s.beam([-width,y,z+offset],[width,y,z+offset],.27,.26,m.aged);
 }
 for(const x of [-.34,.34])s.beam([x,y+.018,z-.44],[x,y+.018,z+.44],.26,.225,m.oiled);
}

function buildSterncastle(parent,m){
 const group=new T.Group();
 group.name='艉楼木构';
 group.userData.citongSterncastle=true;
 parent.add(group);
 const s=model(group,randomSeed(51127));
 const deck=z=>6.95-(z+25.2)*.15;
 const aft=-22.75,fore=-20.48,width=1.43;
 const roof=z=>deck(z)+1.98;
 for(const x of [-width,width]){
  for(const z of [aft,(aft+fore)/2,fore]){
   s.beam([x,deck(z)-.022,z],[x,roof(z)-.03,z],.121,.13,m.dark);
  }
  s.beam([x,roof(aft)-.11,aft-.18],[x,roof(fore)-.11,fore+.22],.18,.14,m.aged);
  s.beam([x,deck(aft)+.94,aft],[x,deck(fore)+.94,fore],.11,.115,m.dark);
 }
 for(const z of [aft,fore])s.beam([-width,roof(z)-.14,z],[width,roof(z)-.14,z],.17,.15,m.aged);
 for(let i=0;i<8;i++){
  const z=between(aft-.11,fore+.12,i/7);
  for(const side of [-1,1])s.beam([0,roof(z)+.34,z],[side*(width+.22),roof(z)-.065,z],.10,.10,m.aged);
 }
 s.beam([0,roof(aft)+.34,aft-.24],[0,roof(fore)+.34,fore+.24],.15,.14,m.dark);
 for(const side of [-1,1])for(let i=0;i<(side>0?8:12);i++){
  const a=between(aft-.24,fore+.23,i/12),b=between(aft-.24,fore+.23,(i+1)/12)+.015;
  const surface=patch(1,6,(u,v)=>{
   const z=between(a,b,v);
   return [side*(width+.23)*u,roof(z)+.39-.43*u+.042*Math.sin(Math.PI*u),z];
  },(u,v)=>[u*.54+side*.67,(i+v)*.22],()=>.91+s.random()*.085);
  s.mesh(surface,i%4===0?m.dark:m.oiled);
 }
}

function slip(s,m,layout){
 const {x,start,end}=layout;
 const grade=z=>slipwayGrade(layout,z);
 for(let i=0;i<13;i++){
  const z=between(start+.65,end-.55,i/12),height=grade(z);
  s.beam([x-2.06,height+.085,z],[x+2.06,height+.085,z],.27,.44,i%3===0?m.aged:m.dark);
 }
 for(const dx of [-1.33,1.33])for(let i=0;i<5;i++){
  const a=between(start,end,i/5),b=between(start,end,(i+1)/5);
  s.beam([x+dx,grade(a)+.337,a+.014],[x+dx,grade(b)+.337,b-.014],.25,.35,i%2===0?m.oiled:m.aged);
 }
 return grade;
}

function wedge(s,material,x,y,z,width,length,tip,heel,turn){
 const geometry=new T.ExtrudeGeometry(new T.Shape([
  new T.Vector2(0,0),new T.Vector2(length,0),new T.Vector2(length,tip),new T.Vector2(0,heel),
 ]),{depth:width,bevelEnabled:false});
 geometry.translate(-length*.5,0,-width*.5);
 return s.mesh(geometry,material,[x,y,z],[0,turn,0]);
}

function keelCradle(s,m,x,grade,z,bottom){
 const railTop=grade(z)+.46;
 const stockTop=Math.min(bottom-.075,Math.max(railTop+.13,bottom-.19));
 const stock=stockTop-railTop;
 s.box([3.37,stock+.013,.52],[x,railTop+stock*.5-.004,z],m.dark,null,.014);
 const blockHeight=bottom-stockTop;
 s.box([.46,blockHeight+.016,.45],[x,stockTop+blockHeight*.5-.005,z],m.aged,null,.008);
 for(const side of [-1,1]){
  const centre=x+side*.48;
  wedge(s,m.fresh,centre,stockTop-.004,z,.40,.62,.045,blockHeight+.075,side===1?0:Math.PI);
 }
}

const earlyLine=[[-20,2.01],[-15,1.71],[-8,1.24],[-2,.90],[3.15,.79]];
const earlySplice=-13.48;
function earlyHeight(z){
 const i=Math.max(1,earlyLine.findIndex(([station])=>station>=z));
 const [a,y0]=earlyLine[i-1],[b,y1]=earlyLine[i];
 return between(y0,y1,(z-a)/(b-a));
}

function earlyKeel(parent,m){
 const group=new T.Group();
 group.name='早期船体 · 主龙骨与尾龙骨的接榫';
 parent.add(group);
 const s=model(group,randomSeed(63124));
 const jointProfile=[[-.44,.25],[-.22,.029],[.12,.029],[.12,-.088],[.34,-.25]];
 const crossSection=shift=>jointProfile.map(([dz,offset])=>{
  const z=earlySplice+dz+shift;
  return [z,earlyHeight(z)+offset];
 });
 const plankedEdges=(start,end,offset)=>[
  [start,earlyHeight(start)+offset],
  ...earlyLine.filter(([z])=>z>start&&z<end).map(([z,y])=>[z,y+offset]),
  [end,earlyHeight(end)+offset],
 ];
 function stock(name,outline,wood){
  const section=new T.Shape(outline.map(p=>new T.Vector2(...p)));
  const geometry=new T.ExtrudeGeometry(section,{depth:.39,steps:1,bevelEnabled:false});
  const {position,normal,uv}=geometry.attributes;
  for(let i=0;i<position.count;i++){
   const z=position.getX(i),y=position.getY(i),x=position.getZ(i);
   const end=Math.abs(normal.getX(i))>.65;
   uv.setXY(i,end?x*1.77:z*.32,y*1.58+(end?2.6:0));
  }
  geometry.rotateY(-Math.PI/2);
  geometry.translate(.195,0,0);
  const beam=s.mesh(geometry,wood);
  beam.name=name;
 }
 const tail=crossSection(-.002),main=crossSection(.002);
 stock('尾龙骨',[
  ...plankedEdges(earlyLine[0][0],tail[0][0],.25),
  ...tail.slice(1),
  ...plankedEdges(earlyLine[0][0],tail.at(-1)[0],-.25).reverse().slice(1),
 ],m.aged);
 stock('主龙骨',[
  ...plankedEdges(main[0][0],earlyLine.at(-1)[0],.25),
  ...plankedEdges(main.at(-1)[0],earlyLine.at(-1)[0],-.25).reverse(),
  ...main.slice(1,-1).reverse(),
 ],m.fresh);
}

export const keelSpliceView=[slipways[1].x,earlyHeight(earlySplice),earlySplice];

function plankWear(s,m){
 const random=randomSeed(235329);
 // These are localized splits and worm holes rather than repeated defects on every board.
 for(let i=0;i<31;i++){
  const u=.19+random()*.43,t=.28+random()*.31;
  const extent=.004+random()*.015;
  const split=patch(1,7,(s,edge)=>{
   const p=hullPoint(u+extent*s,t+Math.sin(s*9+i)*.003,1);
   p[0]+=.04*Math.floor(t/.079)/10+.004;
   p[1]+=(edge-.5)*.011*Math.sin(s*Math.PI)**.6;
   return p;
  });
  s.mesh(split,m.woodChecks).castShadow=false;
  if(i%3!==0)continue;
  const holes=patch(3,10,(s,radius)=>{
   const a=s*2*Math.PI;
   const p=hullPoint(u+.012+Math.cos(a)*.0006*radius,t+.016+Math.sin(a)*.00115*radius,1);
   p[0]+=.04*Math.floor((t+.016)/.079)/10+.005;
   return p;
  });
  s.mesh(holes,m.woodChecks).castShadow=false;
 }
}

export function buildHull(parent,m,{detailed=true}={}){
 const hull=new T.Group(),{x}=slipways[0];
 hull.position.x=x;hull.name='泉州式远洋船 · 舱隔与叠板施工';parent.add(hull);
 const s=model(hull,randomSeed(92824)),yard=model(parent);
 const grade=slip(yard,m,slipways[0]);
 const keel=Array.from({length:15},(_,i)=>hullPoint(i/14,0,0));
 keelTimber(s,keel,.36,.46,m.dark);
 for(let i=1;i<13;i++){
  if(detailed)buildBulkhead(hull,m,i);
  else{
   const u=i/13;
   s.mesh(patch(3,9,(span,t)=>{
    const [width,y,z]=hullPoint(u,t*.92,1);
    return [(span*2-1)*width,y,z];
   }),i%3?m.aged:m.fresh);
  }
 }
 for(let i=0;i<25;i+=detailed?1:2){
  const u=(i+.55)/26;
  for(const side of [-1,1]){
   const ribs=Array.from({length:9},(_,j)=>{
    const p=hullPoint(u,j/8,side);
    return [p[0]*.965,p[1]+.075,p[2]];
   });
   s.rope(ribs,.105,m.fresh,12);
  }
 }
 if(detailed){
  buildPlanking(hull,m);
  plankWear(s,m);
  seamFibres(s,m);
 }else{
  for(const side of [-1,1])for(let band=0;band<12;band++){
   const extent=side<0||band<5?1:Math.max(.62,1-(band-3)*.072);
   const start=side>0&&band>7?(band-7)*.097:0;
   s.mesh(patch(2,34,(u,v)=>plankSurface(between(start,extent,u),band*courseRise+v*.081,side,band),
    (u,v)=>[u*7,v*.5+band*.43]),band%4===2?m.aged:m.fresh);
  }
 }
 for(const side of [-1,1]){
  const gunwale=Array.from({length:31},(_,i)=>hullPoint(i/30,.98,side));
  s.rope(gunwale,.135,m.oiled,44);
 }
 for(const t of [0,1]){
  const a=hullPoint(t,0,0),b=hullPoint(t,1,0);
  s.beam(a,b,.22,.4,m.oiled);
 }
 bulwark(s,m);
 buildSterncastle(hull,m);
 buildMastStep(hull,m,12.45/13,.70,1);
 buildMastStep(hull,m,7.50/13,1,6);
 buildMastPartner(s,m,7.50/13);
 for(const u of [.14,.28,.44,.63,.79,.91]){
  const [w,y,z]=hullPoint(u,.45,1);
  for(const side of [-1,1]){
   const bx=x+side*(w+1.75),by=bankHeight(bx,z)+.12;
   yard.beam([bx,by,z],[x+side*(w-.16),y-.12,z],.22,.29,m.dark);
   yard.box([.8,.22,.63],[bx,by-.03,z],m.aged);
  }
  keelCradle(yard,m,x,grade,z,hullPoint(u,0,0)[1]-.23);
 }
 for(let i=0;i<11;i++){
  const z=-19.55+i*.85,y=bankHeight(-7.7,z);
  yard.rod([-8.26,y,z],[-8.26,3.25,z],.11,.085,m.dark,8);
  yard.rod([-6.85,y,z],[-6.85,3.25,z],.11,.085,m.dark,8);
  yard.box([1.57,.15,.85],[-7.57,3.22,z],m.aged);
 }
 for(let i=0;i<4;i++){
  const z=-13.1+i*.86;
  yard.box([.96,.15,.86],[-8.84,3.22,z],m.fresh);
 }
 for(const z of [-13.05,-10.52]){
  yard.beam([-9.27,3.08,z],[-7.11,3.08,z],.18,.20,m.dark);
  yard.rod([-9.14,bankHeight(-9.14,z)-.03,z],[-9.14,3.04,z],.102,.088,m.dark,8);
 }
 for(let i=0;i<11;i++){
  const p=between(0,1,i/10),z=-9.95+3.25*p;
  yard.box([1.1,.13,.31],[-7.35,between(3.15,bankHeight(-7.35,-6.7)+.11,p),z],m.aged);
 }
 for(const x of [-7.76,-6.94])yard.beam([x,3.02,-10.01],[x,bankHeight(x,-6.63)-.035,-6.63],.18,.13,m.dark);

 const {x:bx}=slipways[1];
 const early=new T.Group();early.position.x=bx;early.name='第二船台 · 龙骨与首尾柱';parent.add(early);
 const b=model(early);
 const earlyGrade=slip(yard,m,slipways[1]);
 earlyKeel(early,m);
 keelTimber(b,[[0,5.12,-21.42],[0,3.21,-21.1],[0,2.28,-20.63],[0,2.02,-20]],.40,.44,m.aged);
 keelTimber(b,[[0,.79,3.15],[0,.96,4.23],[0,2.1,5.12],[0,4.24,5.96]],.36,.43,m.fresh);
 for(const z of [-20,-16,-13.47,-10.6,-6,-1,3]){
  keelCradle(yard,m,bx,earlyGrade,z,earlyHeight(z)-.25);
 }
 b.beam([0,3.5,-21.2],[1.6,bankHeight(bx+1.6,-18.5)+.03,-18.5],.15,.17,m.aged);
 b.beam([0,3.1,5.54],[-1.8,bankHeight(bx-1.8,3)+.1,3],.14,.16,m.aged);
 return hull;
}
