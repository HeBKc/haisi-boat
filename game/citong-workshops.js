import * as T from 'three';
import {bankHeight,between,dockGate,dockGateZ,dockPit,model,patch,randomSeed} from './citong-geometry.js';
import {dockWaterLevel} from './citong-drydock.js';
import {buildTimberYard} from './citong-timber-yard.js';
import {buildPitSaw,sawPit} from './citong-pitsaw.js';
import {placeCitongAsset} from './citong-imported-assets.js';
import {hempLine} from './citong-hemp.js';
import {buildForge} from './citong-forge.js';
import {citongSheds} from './citong-workshop-layout.js';

export const pits={
 saw:sawPit,
 dock:dockPit
};

function mud(x,z,y,width,depth,severity=.5){
 return patch(20,20,(u,v)=>{
  const px=x+u*width,pz=z+v*depth;
  return [px,y+.035*Math.sin(px*1.8)*Math.sin(pz*1.3),pz];
 },(u,v,[x,,z])=>[x*.43,z*.43],(u,v,[x,,z])=>.68+severity*.2+.1*Math.sin(x*.56+z*.28));
}
function roof(s,m,x,z,w,d,base,detailed){
 const y=base+4.35,depth=d*.5+.65;
 const tiles=Math.ceil((w+1.12)/.285),courses=Math.ceil(depth/.37),pitch=(w+1.12)/tiles;
 for(const side of [-1,1]){
  const point=(at,t)=>[at,y+1.03*(1-t)**1.2+.24*Math.abs((at-x)/(w*.5))**5,z+side*depth*t];
  for(let i=0;i<=8;i++){
   const X=x+(i/8-.5)*(w+.95);
   const a=point(X,0),b=point(X,1);
   s.beam(a,b,.15,.105,m.dark);
  }
  const roofSkin=patch(detailed?courses*2:10,detailed?tiles*4:42,(u,v)=>{
   const t=side<0?1-v:v;
   const p=point(x+(u-.5)*(w+1.12),t);
   const channel=(.5+.5*Math.cos(u*tiles*Math.PI*2))**2;
   p[1]+=(detailed?.09*channel:0)-.025+.007*Math.sin(v*80+u*44);
   return p;
  },(u,v)=>[u*w*.41,v*3.1],(u,v)=>{
   const variation=.67+.16*Math.sin(u*tiles*1.71)**2+.12*Math.cos(v*courses*1.93+u*20)**2;
   return [variation,variation*.97,variation*.93];
  });
  s.mesh(roofSkin,m.tile);
  if(!detailed)continue;
  for(let course=1;course<courses;course++)for(let column=0;column<tiles;column++){
   const X=x-(w+1.12)*.5+column*pitch,t=(course+.13*Math.sin(column*17+course))/(courses+.16);
   const edge=patch(1,4,(u,v)=>{
    const p=point(X+u*pitch,t+v*.012);
    const crest=(.5+.5*Math.cos(u*Math.PI*2))**2;
    p[1]+=.09*crest+.003-v*.026;
    return p;
   },(u,v)=>[u*.13,v*.048],()=>.79+.12*Math.sin(column*13+course)**2);
   s.mesh(edge,m.tile);
  }
 }
 s.beam([x-w*.5-.65,y+1.05,z],[x+w*.5+.65,y+1.05,z],.15,.19,m.tile);
}
export function shed(s,m,{x,z,width:w,depth:d},detailed=true){
 const y=bankHeight(x,z)+.09;
 for(const nx of [-w*.5,0,w*.5])for(const nz of [-d*.5,d*.5]){
  const px=x+nx,pz=z+nz;
  s.box([.55,.28,.55],[px,bankHeight(px,pz)+.09,pz],m.stone);
  s.rod([px,bankHeight(px,pz)+.2,pz],[px,y+4.39,pz],.15,.14,m.dark);
  const direction=nx<0?1:-1;
  s.beam([px,y+3.16,pz],[px+direction*.89,y+4.22,pz],.13,.18,m.aged);
 }
 for(const nz of [-d/2,d/2])s.beam([x-w*.5-.26,y+4.23,z+nz],[x+w*.5+.26,y+4.23,z+nz],.23,.21,m.aged);
 for(const nx of [-w*.5,0,w*.5])s.beam([x+nx,y+4.21,z-d*.5],[x+nx,y+4.21,z+d*.5],.24,.18,m.dark);
 for(let i=0;i<Math.ceil(w/.32);i++){
  const X=x-w*.5+i*.32,Y=bankHeight(X,z-d*.5);
  s.box([.305,y+2.95-Y,.074],[X,(y+2.95+Y)*.5,z-d*.5],i%4===0?m.aged:m.dark);
 }
 roof(s,m,x,z,w,d,y,detailed);
 return y;
}
function jar(s,m,[x,y,z],scale){
 s.lathe([x,y,z],[[0,.01],[.21,.01],[.35,.16],[.37,.42],[.28,.61],[.17,.69],[.18,.72],[.13,.73],[.12,.64],[.23,.6],[.31,.42],[.30,.18],[0,.06]].map(p=>p.map(a=>a*scale)),m.ceramic);
}
function bowl(s,m,[x,y,z],scale){
 s.lathe([x,y,z],[[.12,0],[.14,.016],[.27,.15],[.28,.18],[.25,.18],[.20,.10],[.11,.036]].map(p=>p.map(a=>a*scale)),m.ceramic,20);
}
function basket(s,m,[x,y,z],r=.31){
 s.lathe([x,y,z],[[0,0],[r*.76,0],[r,.24],[r*.95,.25],[r*.72,.05],[0,.04]],m.hemp,16);
 for(let i=0;i<12;i++){
  const a=Math.PI*2*i/12;
  s.rod([x+Math.cos(a)*r*.76,y+.03,z+Math.sin(a)*r*.76],[x+Math.cos(a)*r,y+.24,z+Math.sin(a)*r],.013,.013,m.aged,5);
 }
}

function caulkingBench(s,m,height){
 const x=-9.42,z=-31.7;
 const random=randomSeed(987210);
 const trayX=x-.07;
 s.box([.70,.045,.43],[trayX,height+.022,z],m.dark);
 for(const edge of [-1,1])s.box([.70,.052,.034],[trayX,height+.047,z+edge*.217],m.aged);
 for(let i=0;i<64;i++){
  const dx=(random()-.5)*.41,dz=(random()-.5)*.24;
  const y=height+.060+random()*.045;
  s.rope([[trayX+dx-.117,y,z+dz-.032],[trayX+dx-.034,y+.037,z+dz+.038],
   [trayX+dx+.054,y+.013,z+dz+.016],[trayX+dx+.108,y-.003,z+dz-.016]],
   .002+random()*.003,i%4===0?m.hemp:m.oakum,5);
 }
 const oilX=x+.68,oilZ=z+.015,oilScale=.43;
 jar(s,m,[oilX,height,oilZ],oilScale);
 const oil=patch(4,34,(u,v)=>{
  const angle=u*Math.PI*2,radius=v*.125*oilScale;
  return [oilX+Math.sin(angle)*radius,height+(.654+.006*v**7)*oilScale,oilZ+Math.cos(angle)*radius];
 });
 s.mesh(oil,m.oil).castShadow=false;
 const cap=s.lathe([oilX+.27,height+.013,oilZ+.08],[[0,0],[.089,0],[.083,.026],[.063,.035],[0,.035]],m.aged,18);
 cap.rotation.z=.07;
 const bowlX=x+1.13,bowlZ=z+.03;
 bowl(s,m,[bowlX,height,bowlZ],.6);
 pile(s,m,[bowlX,height+.043,bowlZ],.133,.053,m.lime);
}

function coil(s,m,x,z,rad){
 const radius=.025;
 const points=Array.from({length:105},(_,i)=>{
  const a=i*.29,r=rad+(.045*i)/105;
  const X=x+r*Math.cos(a),Z=z+r*Math.sin(a);
  return [X,bankHeight(X,Z)+radius+i*.00222,Z];
 });
 const end=points.at(-1);
 for(const [X,Z,lift] of [[end[0]+.18,z-.15,.112],[x+.96,z-.10,.029],[x+1.21,z-.42,.025]]){
  points.push([X,bankHeight(X,Z)+lift,Z]);
 }
 hempLine(s,m,points,radius,true);
}
function pile(s,m,[x,y,z],radius,height,material){
 const geometry=patch(9,26,(u,v)=>{
  const a=u*Math.PI*2,r=v*radius*(.91+.055*Math.sin(13*a));
  return [x+r*Math.sin(a),y+height*(1-v)**1.15+.03*Math.sin(u*145)*v,z+r*Math.cos(a)];
 },(u,v,[x,,z])=>[x*.45,z*.45],(u,v)=>.83+.13*Math.sin(u*39+v*4));
 geometry.computeVertexNormals();
 return s.mesh(geometry,material);
}
function floorSection(s,m,p,withFloor=true){
 const {left,right,back,front,bottom}=p;
 if(withFloor)s.mesh(mud(left,back,bottom,right-left,front-back),m.mud).castShadow=false;
 for(const x of [left,right]){
  const n=Math.ceil((front-back)/.31);
  for(let i=0;i<n;i++){
   const z=back+(i+.5)*(front-back)/n,y=bankHeight(x,z);
   s.box([.25,Math.max(.14,y-bottom+.06),(front-back)/n+.014],[x,(y+bottom)*.5,z],i%7===0?m.aged:m.dark);
  }
 }
 for(const z of withFloor?[back,front]:[back])for(let i=0;i<Math.ceil((right-left)/.33);i++){
  const x=left+.16+i*.33,y=bankHeight(x,z);
  s.box([.34,Math.max(.14,y-bottom+.06),.24],[x,(y+bottom)*.5,z],i%5===0?m.aged:m.dark);
 }
}

export function buildDrydock(s,m,addPool){
 const p=pits.dock;
 floorSection(s,m,p,false);
 const bedPoint=(u,v)=>{
  const x=between(p.left-.045,p.right+.045,u),z=between(p.back-.045,dockGateZ(x)+.035,v);
  const edge=Math.abs(u-.49)*2;
  const bank=.74*edge**2.2+.81*(1-v)**4+.23*v**9;
  const channel=.12*Math.exp(-(((u-(.43+.06*Math.sin(v*8)))*8)**2));
  const bar=.22*Math.exp(-(((v-.71)*8)**2))*Math.exp(-(((u-.66)*4)**2));
  const ripples=(.027*Math.sin(x*2.3+z)*Math.sin(z*1.58)+.02*Math.sin(z*3.7+x*2.6));
  return [x,p.bottom+.31+bank-channel+bar+ripples,z];
 };
 const uv=(u,v,[x,,z])=>[x*.38,z*.38];
 const bed=patch(59,38,bedPoint,uv,(u,v,[,,z])=>.70+.21*Math.abs(u-.5)*2+.055*Math.sin(z*1.8));
 const floor=s.mesh(bed,m.mud);
 floor.name='木闸干坞 · 淤泥坞底';
 floor.castShadow=false;
 addPool(bed,dockWaterLevel,'木闸干坞 · 坞内积水');
 // End the retained pool at the gates and join the riverbed on the seaward side.
 const shoal=patch(12,38,(u,v)=>{
  const [x,inner,z0]=bedPoint(u,1),z=between(z0,p.front+.18,v);
  return [x,between(inner,bankHeight(x,z)-.012,v),z];
 },uv,(u,v)=>.68+.16*v+.06*Math.sin(u*24));
 const apron=s.mesh(shoal,m.mud);
 apron.name='木闸干坞 · 河床过渡';
 apron.castShadow=false;

 for(const x of [p.left-.18,p.right+.18])for(let i=0;i<10;i++){
  const z=p.back+1.7+i*2.27,y=bankHeight(x,z);
  s.rod([x,p.bottom,z],[x,Math.max(.46,y+.33),z],.152,.13,m.tideWood);
 }
 const sill=p.bottom+.06;
 const {center,hingeOffset,hingeZ,apexZ}=dockGate;
 for(const side of [-1,1]){
  const hinge=center+side*hingeOffset;
  const postTop=Math.max(1.23,bankHeight(hinge,hingeZ)+.74);
  s.rod([hinge,p.bottom-.08,hingeZ],[hinge,postTop,hingeZ],.24,.19,m.tideWood,12);
  // Retaining timbers and the masonry toe tie each hinge into the bank.
  for(let i=0;i<7;i++){
   const x=hinge+side*(.13+i*.28),z=hingeZ-.025-i*.045;
   const grade=bankHeight(x,z),top=grade+.16-.017*i;
   const footing=-.46-.014*i;
   s.box([.30,top-footing,.20],[x,(top+footing)*.5,z],i%4===0?m.dark:m.tideWood,[0,side*.12,0],.008);
   const cap=footing+.15+.021*Math.cos(i*1.9);
   s.box([.31,.28,.49],[x,cap,z+.12],m.stone,[0,side*.12+.06*Math.sin(i),.04*Math.cos(i)],.016);
  }
  const tieX=hinge+side*2.05,tieZ=hingeZ-.32;
  s.beam([hinge,.42,hingeZ+.10],[tieX,bankHeight(tieX,tieZ)+.11,tieZ+.10],.15,.19,m.tideWood);
  for(const y of [sill+.42,sill+1.33]){
   const ironBand=new T.TorusGeometry(.228,.024,7,14).rotateX(Math.PI/2);
   s.mesh(ironBand,m.ironTidal,[hinge,y,hingeZ]);
   for(const x of [hinge-.086,hinge+.086]){
    s.rod([x,y,hingeZ-.204],[x,y,hingeZ-.235],.019,.023,m.ironTidal,6);
   }
  }
  const run=apexZ-hingeZ;
  const at=t=>[between(hinge,center,t),between(hingeZ,apexZ,t)];
  const width=Math.hypot(hingeOffset,run),yaw=Math.atan2(-run,center-hinge);
  for(let i=0;i<5;i++){
   const t=(i+.36)/5,[x,z]=at(t);
   s.box([.52,.31,.60],[x,sill-.225,z],m.stone,[0,yaw,0],.017);
  }
  s.beam([hinge,sill-.045,hingeZ],[center,sill-.045,apexZ],.29,.39,m.dark);
  const count=17,plankWidth=width/count;
  for(let i=0;i<count;i++){
   const t=(i+.5)/count,[x,z]=at(t),top=.83+.024*Math.sin(i*3.6+side);
   s.box([plankWidth+.003,top-sill,.17],[x,(sill+top)*.5,z],m.tideWood,[0,yaw,0],.008);
   for(const y of [sill+.45,.58])s.rod([x,y,z-.077],[x,y,z-.101],.024,.022,m.ironTidal,6);
  }
  for(const y of [.65,sill+.21])s.beam([hinge,y,hingeZ-.11],[center,y,apexZ-.11],.16,.20,m.dark);
  s.beam([hinge,sill+.25,hingeZ-.125],[center,.63,apexZ-.125],.16,.17,m.aged);
 }
}

export function buildWorkshops(root,m,addPool,assets){
 const s=model(root,randomSeed(293081));
 shed(s,m,citongSheds.saw);
 floorSection(s,m,pits.saw);
 buildPitSaw(s,m);

 const fy=shed(s,m,citongSheds.forge);
 const fire=buildForge(root,m,fy);
 const basketGround=bankHeight(-24.8,-32.6);
 basket(s,m,[-24.8,basketGround,-32.6],.4);
 for(let i=0;i<18;i++){
  const angle=s.random()*Math.PI*2,radius=s.random()*.24;
  const x=-24.8+Math.cos(angle)*radius,z=-32.6+Math.sin(angle)*radius;
  const level=basketGround+.065+s.random()*.035;
  const tip=[x+Math.cos(angle+.9)*.10,level+s.random()*.02,z+Math.sin(angle+.9)*.10];
  s.rod([x,level,z],tip,.011,.002,m.iron,5);
  s.box([.027,.01,.026],[x,level,z],m.iron,[0,angle,0]);
 }

 shed(s,m,citongSheds.caulking);
 const cy=bankHeight(-8,-31.7);
 s.box([3.1,.14,.83],[-8.45,cy+.86,-31.7],m.aged,[0,.08,0]);
 for(const x of [-9.68,-7.24])for(const z of [-32.01,-31.37])s.rod([x,bankHeight(x,z),z],[x,cy+.86,z],.08,.075,m.dark);
 for(const [x,z,scale] of [[-7.1,-32.7,1.15],[-6.11,-31.97,.94],[-6.5,-33.35,.81],[-5.41,-32.08,1.3]]){
  const y=bankHeight(x,z);
  jar(s,m,[x,y,z],scale);bowl(s,m,[x+.42,y,z+.03],.76);
 }
 caulkingBench(s,m,cy+.934);
 const [lx,lz]=[-10.74,-30.64],ly=bankHeight(lx,lz);
 pile(s,m,[lx,ly-.03,lz],.76,.44,m.lime);
 basket(s,m,[-9.77,bankHeight(-9.77,-30.22),-30.22]);
 const sample=s.box([.35,.043,.38],[-7.55,cy+.958,-31.65],m.fresh,null,.007);
 s.mesh(sample.geometry.clone(),m.oiled,[-7.16,cy+.958,-31.65]);

 buildTimberYard(root,m);
 coil(s,m,9.01,-20.45,.36);
 coil(s,m,10.29,-21.2,.24);
 pile(s,m,[13.1,bankHeight(13.1,-25),-25],1.12,.62,m.lime);

 buildDrydock(s,m,addPool);

 const ty=bankHeight(-1.8,-30.5);
 s.box([2.15,.15,.78],[-1.8,ty+.39,-30.5],m.dark);
 for(const x of [-2.79,-.82])s.box([.14,.44,.85],[x,ty+.57,-30.5],m.aged);
 for(const z of [-30.91,-30.09])s.box([2.14,.44,.13],[-1.8,ty+.57,z],m.aged);
 s.box([1.89,.045,.63],[-1.8,ty+.68,-30.5],m.pooled);
 const jx=-1.78,jz=-32.8,jy=bankHeight(jx,jz);
 basket(s,m,[jx-.50,jy,jz],.37);
 const setCeramic=(name,asset,x,z,size,axis,angles)=>{
  if(!asset)return false;
  placeCitongAsset(root,asset,{name,at:[x,bankHeight(x,z)-.004,z],size,axis,angles});
  return true;
 };
 if(!setCeramic('青花碗',assets.bowl,jx+.16,jz+.19,.29,'x'))bowl(s,m,[jx+.16,jy,jz+.19],.83);
 if(!setCeramic('陶瓷执壶',assets.ewer,jx+.22,jz-.37,.37,'y',[0,.60,0]))jar(s,m,[jx+.22,jy,jz-.37],.67);
 setCeramic('青花盘',assets.plate,jx+.65,jz+.20,.35,'x',[-Math.PI/2,0,0]);

 const nx=19,nz=-23.7,ny=bankHeight(nx,nz);
 s.box([2.28,.19,1.57],[nx,ny+.15,nz],m.stone);
 if(assets.shrine){
  placeCitongAsset(root,assets.shrine,{name:'鲁班与妈祖香龛',at:[nx,ny+.244,nz-.06],size:2.24});
 }else{
 s.box([1.71,1.85,.16],[nx,ny+1.19,nz-.63],m.dark);
 for(const x of [nx-.81,nx+.81])s.box([.13,1.83,1.22],[x,ny+1.2,nz],m.aged);
 s.box([1.79,.13,1.31],[nx,ny+1.12,nz],m.dark);
 for(const side of [-1,1])s.box([1.19,.13,1.78],[nx+side*.49,ny+2.18,nz-.05],m.tile,[0,0,-side*.29]);
 for(const [dx,luBan] of [[-.4,true],[.4,false]]){
  const x=nx+dx,y=ny+1.19,z=nz-.19;
  s.lathe([x,y,z],[[0,0],[.18,0],[.17,.08],[.107,.14],[.119,.38],[.093,.43],[.051,.47]],m.lacquer);
  s.ellipsoid([x,y+.525,z+.013],[.055,.077,.053],m.oiled);
  s.ellipsoid([x,y+.49,z+.049],[.037,.035,.029],m.lacquer);
  if(luBan){
   s.lathe([x,y+.572,z],[[0,0],[.074,0],[.061,.027],[.047,.061],[0,.067]],m.dark,14);
   s.beam([x-.09,y+.21,z+.107],[x+.035,y+.21,z+.107],.016,.024,m.fresh);
   s.beam([x-.09,y+.21,z+.107],[x-.09,y+.337,z+.107],.018,.027,m.fresh);
  }else{
   s.box([.158,.021,.112],[x,y+.597,z-.003],m.lacquer);
   for(let i=0;i<7;i++)s.rod([x-.063+i*.021,y+.591,z+.052],[x-.063+i*.021,y+.549-i%2*.005,z+.056],.003,.005,m.oiled,5);
  }
 }
 s.lathe([nx,ny+1.19,nz+.32],[[0,0],[.11,0],[.09,.05],[.15,.1],[.15,.15],[.13,.16],[.12,.12],[0,.1]],m.ceramic);
 for(let i=0;i<5;i++)s.rod([nx-.05+i*.027,ny+1.26,nz+.32],[nx-.04+i*.025,ny+1.58+i*.03,nz+.31],.005,.005,m.aged,5);
 }
 const shrineSmoke=assets.shrine?[nx,ny+.95,nz+.39]:[nx,ny+1.65,nz+.32];
 return {fire,smoke:[[fire.position.x,fy+1.13,fire.position.z],shrineSmoke]};
}

