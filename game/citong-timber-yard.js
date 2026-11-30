import {bankHeight,between,model,patch,randomSeed} from './citong-geometry.js';

export const timberStacks=[
 {id:'fir',name:'杉木料堆',x:3.7,z:-32.3,radius:.34,size:[6.4,7.8],pith:[.63,.42,.25],sap:[.91,.78,.55],bark:[.62,.50,.42],rings:19,texture:1},
 {id:'pine',name:'松木料堆',x:10.0,z:-33.3,radius:.41,size:[5.7,7.1],pith:[.66,.38,.18],sap:[.90,.66,.37],bark:[.52,.39,.32],rings:14,texture:2},
 {id:'camphor',name:'樟木料堆',x:16.6,z:-32.0,radius:.47,size:[4.9,6.1],pith:[.60,.36,.23],sap:[.82,.67,.49],bark:[.38,.42,.33],rings:16,texture:3},
];

function layLog(s,m,wood,{x,z,y,r,length,lean,offset}){
 const phase=offset*7.2;
 const ringCount=wood.rings+Math.floor(3*Math.sin(phase));
 const radius=(theta,t)=>r*(.93+.075*t+.044*Math.sin(3*theta+phase)+.021*Math.sin(7*theta+t*3));
 const point=(theta,t,relative=1)=>{
  const section=relative*radius(theta,t);
  return [x+(t-.5)*lean+section*Math.sin(theta),y+section*Math.cos(theta),z+(t-.5)*length];
 };
 s.mesh(patch(9,36,(u,v)=>point(u*Math.PI*2,v),(u,v)=>[v*length*.49+offset,u*(2.5+wood.texture*.55)],(u,v)=>{
  const groove=Math.sin(u*122+Math.sin(v*9+phase)*1.5)*.11;
  const tone=.87+groove+.05*Math.cos(v*21+u*17);
  return wood.bark.map(channel=>channel*tone);
 }),m.logBark);
 for(const end of [0,1]){
  s.mesh(patch(40,end?36:20,(u,v)=>{
   const a=(end?u:1-u)*Math.PI*2,p=point(a,end,v);
   p[2]+=(end?1:-1)*(.007+.004*Math.sin(v*96+a)*v);
   return p;
  },(u,v)=>[u*.72+offset,v*.66],(u,v)=>{
   const a=u*Math.PI*2;
   const band=v*ringCount+.29*Math.sin(a*2+v*8+phase)+.14*Math.sin(a*5+phase)+.17*Math.sin(v*16+phase);
   const darkRing=Math.pow(.5+.5*Math.cos(band*Math.PI*2),6);
   const sap=Math.min(1,v*v*1.25),toolMark=.045*Math.sin((u+v)*100);
   return wood.pith.map((channel,i)=>between(channel,wood.sap[i],sap)*(.87-.14*darkRing+toolMark));
  }),m.logEnd);
  for(const [index,a] of [phase,phase+2.2,phase+4.4].entries()){
   const crack=patch(1,9,(u,v)=>{
    const spread=(v-.5)*.036*Math.sin(u*Math.PI*.54);
    const p=point(a+spread+.021*Math.sin(u*12+index),end,.38+u*(.54-index*.084));
    p[2]+=(end?1:-1)*.014;
    return p;
   });
   s.mesh(crack,m.woodChecks).castShadow=false;
  }
 }
}

function buildPile(s,m,wood){
 const {x,z,radius:r}=wood;
 const bed=Math.max(...[-1.4,1.4].flatMap(dx=>[-2,2].map(dz=>bankHeight(x+dx,z+dz))));
 for(const dz of [-2,2]){
  const Z=z+dz;
  s.box([r*9.25,.23,.51],[x,bed-.026,Z],m.dark);
  for(const dx of [-1,1]){
   const X=x+dx*r*2.8,y=bankHeight(X,Z)-.08,top=bed-.132;
   if(top>y)s.box([.46,top-y,.48],[X,(top+y)*.5,Z],m.aged);
  }
 }
 const rise=Math.sqrt(3)*r;
 for(let row=0;row<3;row++)for(let i=0;i<4-row;i++){
  const X=x+(i-(3-row)*.5)*2*r,Z=z+(s.random()-.5)*.35;
  const Y=bed+.09+r*.94+row*rise;
  layLog(s,m,wood,{x:X,z:Z,y:Y,r:r*(.98+s.random()*.038),length:between(...wood.size,s.random()),lean:(s.random()-.5)*.19,offset:s.random()*2.7});
 }
 for(const dx of [-1,1])for(const dz of [-2,2]){
  const X=x+dx*r*3.45,Z=z+dz,base=bankHeight(X,Z);
  s.beam([X,base-.04,Z],[X+dx*.19,bed+.68,Z],.16,.20,m.aged);
 }
}

function dryingStack(s,m){
 const x=6.4,z=-23.2,length=6,depth=1.47;
 const supports=[x-length*.39,x,x+length*.39];
 const level=Math.max(...supports.flatMap(X=>[-1,1].map(side=>bankHeight(X,z+side*.64))))+.32;
 for(const X of supports){
  for(const side of [-1,1]){
   const Z=z+side*.69,y=bankHeight(X,Z);
   s.box([.22,level-y+.06,.23],[X,(level+y)*.5,Z],m.dark);
  }
  s.box([.19,.17,1.89],[X,level-.071,z],m.dark);
 }
 for(let layer=0;layer<8;layer++){
  const base=level+.013+layer*.154;
  for(const X of supports)s.box([.105,.064,1.67],[X,base+.031,z],m.aged);
  for(let column=0;column<5;column++){
   if(layer===7&&column>2)continue;
   const Z=z+(column-2)*.292;
   const shift=(s.random()-.5)*.18,length=5.8+s.random()*.39;
   s.box([length,.089,.251],[x+shift,base+.108,Z],layer%3===2?m.aged:m.fresh);
  }
 }
}

export function buildTimberYard(root,m){
 const s=model(root,randomSeed(643817));
 for(const wood of timberStacks)buildPile(s,m,wood);
 dryingStack(s,m);
}
