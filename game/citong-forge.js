import * as T from 'three';
import {bankHeight,model,patch,randomSeed} from './citong-geometry.js';

const benchX=-21.55,benchZ=-29.64;
export const forgeBenchTop=bankHeight(benchX,benchZ)+.84;
export const forgeBenchPosition=[benchX,forgeBenchTop,benchZ];

function buildHearth(s,m,y){
 const x=-22.40,z=-33.32;
 s.box([2.13,.115,1.94],[x,y+.036,z],m.stone,null,.018);
 for(let row=0;row<5;row++){
  const level=y+.147+row*.132;
  for(let i=0;i<7;i++){
   const px=x+(i-3)*.282+(row%2-.5)*.081;
   const pz=z+.82+(s.random()-.5)*.019;
   if(row<2)s.box([.276,.127,.234],[px,level,pz],m.sootStone,null,.013);
   s.box([.276,.127,.242],[px,level,z-.84],m.sootStone,[0,(s.random()-.5)*.045,0],.011);
  }
  for(const side of [-1,1])for(let i=0;i<6;i++){
   if(side===1&&i===2&&row===3)continue;
   const pz=z+(i-2.5)*.27+(row%2-.5)*.079;
   s.box([.23,.128,.262],[x+side*.973,level,pz],m.sootStone,[0,(s.random()-.5)*.07,0],.014);
  }
 }
 s.box([1.68,.25,1.47],[x,y+.191,z],m.coal,null,.03);

 const coalRandom=randomSeed(78120);
 const lumps=[.034,.050,.072].map((radius,index)=>{
  const geometry=new T.IcosahedronGeometry(radius,1);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
   const [a,b,c]=[p.getX(i),p.getY(i),p.getZ(i)];
   const chip=1+.23*Math.sin(a/radius*11+b/radius*17+c/radius*(23+index));
   p.setXYZ(i,a*chip,b*chip*.69,c*chip*1.22);
  }
  geometry.computeVertexNormals();
  return geometry;
 });
 for(let i=0;i<300;i++){
  const px=x+(coalRandom()-.5)*1.64,pz=z+(coalRandom()-.5)*1.42;
  const heat=Math.exp(-(((px-x+.12)*1.48)**2+((pz-z-.04)*1.96)**2));
  const chance=coalRandom(),material=chance<heat*.29?m.ember:chance<heat*.71?m.warmCoal:m.coal;
  const geometry=lumps[Math.floor(coalRandom()*lumps.length)].clone();
  s.mesh(geometry,material,[px,y+.322+.09*heat+coalRandom()*.056,pz],
   [(coalRandom()-.5)*.63,coalRandom()*Math.PI,coalRandom()*.23]);
 }
 for(const geometry of lumps)geometry.dispose();
}

function oakBellows(s,m,y){
 const x=-20.15,z=-33.35,width=.635,depth=1.30;
 const bottom=y+.251,top=y+.40;
 const pitch=.24;
 const topAt=t=>top+pitch*(t-.12);
 for(const side of [-1,1]){
  const leather=patch(24,24,(u,v)=>{
   const t=side>0?u:1-u;
   const pz=z+(t-.5)*depth;
   const height=topAt(t)-bottom;
   const breathing=Math.sin(Math.PI*t)**.7;
   const fold=(.016+.025*(.5+.5*Math.cos(6*Math.PI*v)))*breathing*Math.sin(Math.PI*v);
   return [x+side*(.274+fold),bottom+height*v,pz];
  },(u,v)=>[u*1.9,v*.46],(u,v)=>.75+.23*Math.sin(v*3*Math.PI)**2);
  s.mesh(leather,m.bellowsLeather);
 }
 for(const end of [0,1]){
  const cover=patch(12,22,(u,v)=>{
   return [x+.547*((end?1-u:u)-.5),bottom+(topAt(end)-bottom)*v,
    z+(end-.5)*depth+(end?1:-1)*.044*Math.sin(u*Math.PI)*Math.sin(v*3*Math.PI)**2];
  },(u,v)=>[u*1.18,v*.47],(u,v)=>.80+.20*Math.sin(u*3+v*13)**2);
  s.mesh(cover,m.bellowsLeather);
 }
 s.box([width,.095,depth+.105],[x,bottom-.047,z],m.dark,null,.011);
 for(const side of [-1,0,1]){
  s.box([width/3-.006,.079,(depth+.115)*Math.hypot(1,pitch)],
   [x+side*width/3,topAt(.5)+.036,z],side===0?m.dark:m.aged,[-Math.atan(pitch),0,0],.008);
 }
 for(const dz of [-.46,.41]){
  const y=topAt((dz/depth)+.5)+.085;
  s.box([.59,.039,.078],[x,y,z+dz],m.aged,[-Math.atan(pitch),0,0],.006);
 }
 for(let i=0;i<11;i++){
  const t=(i+.5)/11,pz=z+(t-.5)*depth;
  for(const side of [-1,1]){
   const px=x+side*.293;
   s.box([.011,.009,.016],[px,bottom+.007,pz],m.iron);
   s.box([.011,.009,.016],[px,topAt(t)+.008,pz],m.iron);
  }
 }
 const gripY=bankHeight(-19.86,-31.81)+.985;
 s.beam([x,topAt(.64)+.105,z+.18],[-19.89,gripY,-32.26],.075,.082,m.dark);
 s.rod([-20.07,gripY,-32.26],[-19.71,gripY,-32.26],.025,.025,m.dark,10);
 const pipeStart=[x-.315,y+.303,z-.13],pipeTip=[-21.67,y+.526,-33.50];
 s.rod(pipeStart,pipeTip,.081,.047,m.iron,12);
 for(const along of [.12,.74]){
  const a=pipeStart.map((value,i)=>value+(pipeTip[i]-value)*along);
  const b=a.map((value,i)=>value+(pipeTip[i]-pipeStart[i])*.035);
  const radius=.086-along*.03;
  s.rod(a,b,radius,radius,m.ironFace,12);
 }
}

function adzeHead(s,m,x,y,z,turned=false){
 const rows=[
  {z:-.092,width:.053,lo:.014,hi:.043},
  {z:-.030,width:.062,lo:.009,hi:.043},
  {z:.050,width:.095,lo:.003,hi:.031},
  {z:.114,width:.137,lo:-.009,hi:.009},
  {z:.143,width:.147,lo:-.014,hi:-.010},
 ];
 const point=(u,v,top)=>{
  const t=v*(rows.length-1),index=Math.min(rows.length-2,Math.floor(t)),fraction=t-index;
  const a=rows[index],b=rows[index+1],side=u*2-1;
  const lateral=side*T.MathUtils.lerp(a.width,b.width,fraction)*.5;
  const depth=T.MathUtils.lerp(a.z,b.z,fraction)-.018*side**2*v;
  const crown=.006*Math.sin(u*Math.PI)*Math.sin(v*Math.PI);
  const height=T.MathUtils.lerp(top?a.hi:a.lo,top?b.hi:b.lo,fraction)+crown;
  return turned?[x+depth,y+height,z-lateral]:[x+lateral,y+height,z+depth];
 };
 const finish=patch(12,10,(u,v)=>point(u,v,true));
 s.mesh(finish,m.ironFace);
 s.mesh(patch(12,10,(u,v)=>point(u,1-v,false)),m.iron);
 for(const edge of [0,1]){
  s.mesh(patch(12,1,(u,v)=>point(edge,edge?v:1-v,u===0)),m.iron);
  s.mesh(patch(1,10,(u,v)=>point(edge?u:1-u,edge,v===0)),m.iron);
 }
}

function workbench(s,m){
 const y=forgeBenchTop;
 for(let i=0;i<3;i++)s.box([1.60,.092,.326],[benchX,y-.044,benchZ+(i-1)*.332],
  i===1?m.aged:m.dark,[0,(i-1)*.008,0],.01);
 for(const dx of [-.62,.62])for(const dz of [-.33,.33]){
  const x=benchX+dx,z=benchZ+dz,grade=bankHeight(x,z)-.035;
  s.beam([x+dx*.14,grade,z+dz*.25],[x,y-.09,z],.11,.11,m.dark);
 }
 for(const dz of [-.33,.33]){
  s.beam([benchX-.63,y-.29,benchZ+dz],[benchX+.63,y-.29,benchZ+dz],.11,.093,m.aged);
 }
 const stockX=benchX-.48;
 for(let i=0;i<5;i++){
  const x=stockX+(i%3)*.077,z=benchZ+.15+(i>2?.15:0);
  s.beam([x,y+.017,z-.075],[x-.04,y+.014,z+.073],.014,.019,m.iron);
  s.box([.032,.025,.017],[x,y+.016,z-.073],m.iron,[0,.14,0],.004);
 }
 adzeHead(s,m,benchX-.29,y+.027,benchZ-.155,true);
 const handleX=benchX+.28,headZ=benchZ+.19;
 const handle=[
  [handleX+.28,y+.027,benchZ-.345],
  [handleX+.19,y+.030,benchZ-.20],
  [handleX+.12,y+.046,benchZ-.048],
  [handleX+.038,y+.069,headZ-.066],
  [handleX,y+.074,headZ+.018],
 ];
 const grip=new T.TubeGeometry(new T.CatmullRomCurve3(handle.map(p=>new T.Vector3(...p))),16,.027,9);
 s.mesh(grip,m.aged);
 adzeHead(s,m,handleX,y+.040,headZ);
 for(let i=0;i<5;i++){
  const z=headZ-.067+i*.016,t=i/4,px=handleX+.039*(1-t),py=y+.069+.005*t;
  const binding=new T.TorusGeometry(.029+i*.0005,.0042,6,11);
  s.mesh(binding,m.twistedHemp,[px,py,z],[.035,-.40,0]);
 }
}

export function buildForge(root,m,y){
 const forge=new T.Group();
 forge.name='锻棚 · 炉膛、鼓风囊与刃具案';
 root.add(forge);
 const s=model(forge,randomSeed(51624));
 buildHearth(s,m,y);
 oakBellows(s,m,y);
 workbench(s,m);

 const [x,z]=[-23.48,-31.12],ground=bankHeight(x,z),faceY=3.56;
 const stumpTop=faceY-.18;
 s.rod([x,ground-.08,z],[x,stumpTop,z],.25,.208,m.dark,14);
 s.box([.33,.045,.40],[x,stumpTop+.014,z],m.iron,null,.009);
 s.box([.29,.117,.34],[x,faceY-.083,z],m.iron,null,.012);
 s.box([.34,.049,.42],[x,faceY-.0245,z],m.ironFace,null,.011);
 s.beam([-23.53,faceY+.014,-31.31],[-23.49,faceY+.014,-31.14],.026,.024,m.hotIron);
 s.box([.028,.031,.040],[-23.492,faceY+.016,-31.149],m.hotIron,[0,-.20,.04],.004);

 const fire=new T.PointLight('#ff985b',9.5,6,1.7);
 fire.position.set(-22.40,y+.82,-33.29);
 forge.add(fire);
 return fire;
}
