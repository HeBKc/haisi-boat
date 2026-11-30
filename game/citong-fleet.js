import * as T from 'three';
import {between,model,patch,randomSeed} from './citong-geometry.js';

const shipName={cargo:'展帆福船',furled:'收帆福船',fishing:'单桅渔船',skiff:'渡口小舟'};

// Local +X points to the bow.
function vesselLines(length,width,freeboard,rig){
 const cargo=rig==='cargo'||rig==='furled';
 if(!cargo)return (u,v,side)=>{
  const span=Math.sin(Math.PI*u)**.73;
  const sheer=.31*(1-u)**4+.51*u**8;
  return [length*(u-.5),-.38+freeboard*(v+sheer),side*width*.5*span*Math.max(0,Math.sin(Math.PI*.5*v))**.79];
 };
 const stern=.36;
 return (u,v,side)=>{
  const run=(stern+(1-stern)*Math.sin(Math.PI*Math.pow(u,.76))**.76)*(1-u**7)
   +.016*u**6;
  const sheer=.64*(1-u)**5+.37*u**7;
  const bottom=Math.max(0,v);
  const flank=Math.sin(Math.PI*.5*bottom)**.81;
  return [length*(u-.5+(.032*u**8-.026*(1-u)**7)*(v-.4)),
   -.43+freeboard*(v+sheer-.45*(1-bottom)),side*width*.5*run*flank];
 };
}

function shipHull(s,m,point,length,cargo,highDetail){
 const bands=cargo&&highDetail?7:1;
 for(const side of [-1,1]){
  for(let i=0;i<bands;i++){
   const start=i/bands,end=(i+1)/bands;
   const strip=(u,v)=>{
    const p=point(u,between(start,end+.008*(1-end),side>0?v:1-v),side);
    p[2]+=side*length*.0018*(v-.5)*Math.sin(u*Math.PI);
    return p;
   };
   s.mesh(patch(bands>1?3:7,highDetail?36:20,strip,
    (u,v)=>[u*length*.37+i*.91,v*.44+i*.29],(u,v)=>.83+.13*Math.sin(i*11.2+u*9.1)**2),
   cargo&&i%3===1?m.aged:m.tideWood);
  }
  for(const t of cargo?[.51,.77,.995]:[.55,.996]){
   const rail=Array.from({length:15},(_,i)=>point(i/14,t,side));
   s.rope(rail,length*(t>.8?.0058:.0048),t>.8?m.oiled:m.aged,highDetail?38:18);
  }
 }
 if(cargo){
  s.mesh(patch(7,10,(u,v)=>{
   const a=point(0,v,-1),b=point(0,v,1);
   return a.map((value,i)=>between(value,b[i],1-u));
  },(u,v)=>[u*1.4,v*.92]),m.tideWood);
 }
}

function deck(s,m,point,length,open){
 const count=open?17:26;
 for(let i=0;i<count;i++){
  const gap=.0038/length;
  const geometry=patch(1,2,(u,v)=>{
   const station=between(i/count+gap,(i+1)/count-gap,u);
   const [x,y,width]=point(station,open?.54:.86,1);
   return [x,y-.012,(v*2-1)*width*.96];
  },(u,v)=>[v*.43+i*.66,u*.51],(u,v)=>.87+.10*Math.sin(i*3.314)**2);
  s.mesh(geometry,i%7===2?m.fresh:m.aged);
 }
}

function sternRudder(s,m,point,length){
 const station=-length*.505;
 const [,rail]=point(0,.95,1);
 const pin=[station,rail+.28,0],heel=[station-length*.027,-.74,0];
 s.rod(pin,heel,length*.009,length*.007,m.dark,10);
 for(const t of [.25,.51]){
  const a=pin.map((value,i)=>between(value,heel[i],t));
  s.rod(a,[a[0]-.019,a[1]-.08,a[2]],.048,.048,m.iron,8);
 }
 for(const side of [-1,1]){
  s.mesh(patch(5,9,(u,v)=>{
   const t=side>0?v:1-v;
   return [between(heel[0],pin[0],t*.71)-length*.048*u*(.60+.40*Math.sin(t*Math.PI)),
    between(-.70,rail*.72,t),side*length*.0046];
  },(u,v)=>[v*.76,u*.47]),m.tideWood);
 }
 s.beam(pin,[pin[0]+length*.118,pin[1]+.06,0],.086,.092,m.oiled);
}

function cargoDeck(s,m,point,length,width,freeboard){
 const y=freeboard-.40;
 for(const side of [-1,1]){
  const rails=Array.from({length:11},(_,i)=>{
   const [x,p,z]=point(.075+i*.085,1,side);
   return [x,p+.28,z*.92];
  });
  s.rope(rails,length*.0037,m.aged,26);
  for(const [x,p,z] of rails)s.rod([x,p-.34,z],[x,p,z],.036,.032,m.dark,7);
 }
 const shelterX=-length*.326,shelterHalf=length*.093,shelterWidth=width*.285;
 const eave=y+length*.116;
 for(const x of [shelterX-shelterHalf,shelterX,shelterX+shelterHalf])for(const side of [-1,1]){
  s.rod([x,y-.10,side*shelterWidth*.85],[x,eave,side*shelterWidth*.85],.069,.050,m.oiled,8);
 }
 const roof=(u,v)=>{
  const curve=Math.sin(v*Math.PI);
  return [shelterX+(u-.5)*(shelterHalf*2+.26),eave+.38*curve,(v-.5)*shelterWidth*2.25];
 };
 s.mesh(patch(16,18,(u,v)=>roof(u,1-v),(u,v)=>[u*1.4,v*1.1],
  (u,v)=>.70+.25*Math.sin(u*40+v)**2),m.bambooRoof);
 for(let i=0;i<8;i++)s.rope(Array.from({length:7},(_,j)=>roof(i/7,j/6)),.024,m.aged,12);
 const hatch=.13*length;
 s.box([length*.14,.12,width*.35],[hatch,y+.025,0],m.dark);
 for(let i=0;i<6;i++)s.box([length*.136,.071,width*.052],[hatch,y+.106,(i-2.5)*width*.057],m.aged);
 sternRudder(s,m,point,length);
}

function fishingDeck(s,m,length,width,y){
 for(const x of [-.28,-.095,.18]){
  s.box([.185,.08,width*(x===-.28?.58:.76)],[length*x,y-.16,0],m.aged);
 }
 const net=[[length*.15,y-.20,-width*.19],[length*.18,y-.13,-width*.11],[length*.26,y-.18,width*.08]];
 for(let i=0;i<7;i++){
  const shift=(i-3)*.032;
  s.rope(net.map(([x,y,z])=>[x+shift,y,z-shift*.3]),.012,m.hemp,9);
 }
 const shaft=s.rope([[length*-.46,y+.012,width*.46],[length*-.26,y+.081,width*.33],
  [length*.035,y+.100,width*.245]],.021,m.oiled,11);
 shaft.name='渔舟橹柄';
 s.beam([length*-.46,y+.012,width*.46],[length*-.574,y-.093,width*.52],.043,.112,m.fresh);
}

function setRig(s,m,point,length,rig,highDetail){
 const cargo=rig==='cargo'||rig==='furled';
 const masts=cargo?[[length*.14,length*.615],[-length*.166,length*.49]]:[[length*.075,length*.66]];
 for(const [x,h] of masts){
  const y=point(.5+x/length,.91,1)[1]-.085;
  const lean=length*.019;
  const mast=(t)=>[x-lean*t,y+h*t,0];
  s.rod(mast(0),mast(1),length*.011,length*.0049,m.dark);
  const shrouds=highDetail?[-.13,.082]:[.10];
  for(const side of [-1,1])for(const shift of shrouds){
   const u=T.MathUtils.clamp(.5+x/length+shift,.10,.91);
   const [px,py,pz]=point(u,.988,side);
   const [mx,my]=mast(shift<0?.68:.83);
   s.rope([[mx,my,0],[between(mx,px,.54),between(my,py,.56)-.045,pz*.51],[px,py,pz*.91]],
    length*.00083,m.hemp,12);
  }
  if(rig==='furled'){
   const split=length*.143;
   const points=Array.from({length:10},(_,j)=>{
    const u=j/9,t=u*2-1;
    return [x-.046+Math.sin(u*3.9)*.067,y+h*(.24-.025*(1-t*t)),t*split];
   });
   s.rod(points[0],[points.at(-1)[0],points.at(-1)[1]+.017,points.at(-1)[2]],length*.0046,length*.004,m.aged,8);
   s.rope(points,length*.0109,m.furledSail,19);
   for(let i=1;i<points.length;i+=2){
    const tie=new T.TorusGeometry(length*.0117,length*.00085,5,10);
    s.mesh(tie,m.hemp,points[i]);
   }
   continue;
  }
  const battens=cargo?8:6;
  const spread=cargo?.44:.39;
  const hoist=(cargo?.48:.53)*h;
  const twist=(s.random()-.5)*.24;
  const sailPoint=(u,v)=>{
   const reach=(u-.48)*length*(spread-.135*v);
   const panel=Math.abs(Math.sin(v*(battens-1)*Math.PI));
   const foot=.11*(1-v)**4*Math.sin(u*Math.PI);
   return [x-.087-lean*v+twist*reach+length*(.038+.019*Math.sin(v*Math.PI))*Math.sin(u*Math.PI)
     +length*.007*panel*Math.sin(u*Math.PI),
    y+h*.26+hoist*v-Math.abs(u-.48)**1.65*h*.18+foot,reach+length*.019*v];
  };
  const sail=patch((battens-1)*4,highDetail?26:16,sailPoint,
   (u,v)=>[u*length*.123,v*h*.20],(u,v)=>{
    const panel=Math.floor(Math.min(.99999,v)*(battens-1));
    return .75+.15*Math.sin(panel*19.7)**2+.08*Math.sin(Math.PI*u)-.04*Math.cos(v*65.6);
   });
  s.mesh(sail,m.lugSail);
  for(let i=0;i<battens;i++){
   const v=i/(battens-1),run=Array.from({length:9},(_,j)=>sailPoint(j/8,v));
   s.rope(run.map(([x,y,z])=>[x-.009,y,z]),length*(i===battens-1?.0042:.0024),i===0?m.dark:m.aged,highDetail?24:12);
   if(highDetail)for(const u of [.055,.44,.945]){
    const [x,y,z]=sailPoint(u,v);
    const tie=new T.TorusGeometry(length*.0034,length*.00066,5,9);
    s.mesh(tie,m.hemp,[x-.008,y,z]);
   }
  }
  for(const edge of [0,1])s.rope(Array.from({length:13},(_,j)=>sailPoint(edge,j/12)),length*.0015,m.hemp,18);
  const top=sailPoint(.45,1);
  s.rope([mast(.972),[top[0]-.047,top[1]+h*.06,top[2]],[top[0]-.031,top[1],top[2]]],length*.00095,m.hemp,9);
  const clew=sailPoint(.975,0),[tx,ty,tz]=point(.22,.94,1);
  s.rope([clew,[between(clew[0],tx,.47),between(clew[1],ty,.51)-.093,between(clew[2],tz,.46)],[tx,ty,tz*.95]],length*.00075,m.hemp,12);
 }
}

export function anchoredBoat(root,m,x,z,length,heading,rig='cargo',moving=true){
 const boat=new T.Group();
 boat.name=shipName[rig];
 boat.userData.vesselRig=rig;
 boat.position.set(x,0,z);
 boat.rotation.y=heading;
 root.add(boat);
 const s=model(boat,randomSeed(Math.round(x*351+z*72)));
 const cargo=rig==='cargo'||rig==='furled';
 const width=length*(cargo?.30:.23),freeboard=length*(cargo?.104:.089);
 const berth={boat,x,z,length,width,heading,moving};
 const point=vesselLines(length,width,freeboard,rig);
 shipHull(s,m,point,length,cargo,moving);
 deck(s,m,point,length,!cargo);
 if(rig==='skiff'){
  for(const x of [-length*.25,0,length*.23])s.box([.21,.09,width*.69],[x,freeboard-.41,0],m.dark);
  s.beam([-length*.21,freeboard-.32,-width*.47],[length*.06,freeboard-.38,width*.51],.052,.042,m.oiled);
  const cleat=[length*.30,freeboard-.05,0];
  s.rod([cleat[0],freeboard-.38,0],cleat,.046,.038,m.oiled,8);
  s.beam([cleat[0]-.085,cleat[1],0],[cleat[0]+.085,cleat[1],0],.036,.049,m.oiled);
  berth.cleat=new T.Vector3(...cleat);
  return berth;
 }
 setRig(s,m,point,length,rig,moving);
 if(cargo){
  if(moving)cargoDeck(s,m,point,length,width,freeboard);
  else s.box([length*.15,length*.064,width*.51],[-length*.245,freeboard-.025,0],m.aged);
 }else if(moving){
  fishingDeck(s,m,length,width,freeboard-.37);
 }
 return berth;
}
