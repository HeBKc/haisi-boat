import * as T from 'three';
import {bankHeight,between,randomSeed} from './citong-geometry.js';

export const sawPit={left:-35,right:-32,back:-27,front:-19,bottom:.36};

const x=-33.5,stockWidth=.74,stockDepth=.41;
const stockTop=bankHeight(x,-22.7)+.935;
const topHandle=[stockTop+1.053,-22.76];
const bottomHandle=[sawPit.bottom+1.880,-22.42];
function bladeCenter(y){
 const [lowerY,lowerZ]=bottomHandle,[upperY,upperZ]=topHandle;
 return between(lowerZ,upperZ,(y-lowerY)/(upperY-lowerY));
}

function sawyer(at,facing,[y,z]){
 const [height,reach]=[y-at[1],(z-at[2])*Math.cos(facing)];
 return {at,facing,grip:[x,y,z],hands:[[-.33,height,reach],[.33,height,reach]]};
}

export const upperSawyer=sawyer([x,stockTop+.013,-23.37],0,topHandle);
export const lowerSawyer=sawyer([x,sawPit.bottom,-21.80],Math.PI,bottomHandle);

function buildBlade(s,m){
 const [lowerY]=bottomHandle,[upperY]=topHandle;
 const depth=.012;
 // The outline lies in the plane of the kerf. Teeth face the uncut stock.
 const outline=new T.Shape();
 outline.moveTo(bladeCenter(lowerY)-.025,lowerY);
 outline.lineTo(bladeCenter(upperY)-.025,upperY);
 outline.lineTo(bladeCenter(upperY)+.018,upperY);
 for(let y=upperY-.12;y>lowerY+.13;y-=.039){
  outline.lineTo(bladeCenter(y)+.018,y);
  outline.lineTo(bladeCenter(y-.025)+.033,y-.025);
  outline.lineTo(bladeCenter(y-.031)+.018,y-.031);
 }
 outline.lineTo(bladeCenter(lowerY)+.018,lowerY);
 outline.closePath();
 const geometry=new T.ExtrudeGeometry(outline,{depth,bevelEnabled:false});
 geometry.rotateY(-Math.PI/2);
 s.mesh(geometry,m.iron,[x+depth/2,0,0]);
}

export function buildPitSaw(s,m){
 const back=-28.02,front=-17.84,kerf=.020;
 const bottom=stockTop-stockDepth,woodY=stockTop-stockDepth/2;
 const kerfTop=bladeCenter(stockTop)+.035;
 const cutEnd=bladeCenter(bottom)+.035;
 const halfWidth=(stockWidth-kerf)/2;
 for(const side of [-1,1]){
  const halfX=x+side*(kerf+halfWidth)/2;
  s.beam([halfX,woodY,back],[halfX,woodY,cutEnd],stockDepth,halfWidth,m.fresh);
 }
 s.beam([x,woodY,cutEnd],[x,woodY,front],stockDepth,stockWidth,m.fresh);
 const uncut=new T.Shape();
 uncut.moveTo(cutEnd,bottom);
 uncut.lineTo(cutEnd,stockTop);
 uncut.lineTo(kerfTop,stockTop);
 uncut.closePath();
 const wedge=new T.ExtrudeGeometry(uncut,{depth:kerf,bevelEnabled:false});
 wedge.rotateY(-Math.PI/2);
 s.mesh(wedge,m.fresh,[x+kerf/2,0,0]);
 s.beam([x,stockTop+.002,kerfTop],[x,stockTop+.002,front-.05],.003,.006,m.coal);

 for(const z of [-27.67,-18.37]){
  s.box([2.44,.18,.32],[x,bottom-.09,z],m.aged);
  for(const side of [-1,1]){
   const foot=x+side*1.04;
   const footY=bankHeight(foot,z);
   s.beam([x+side*.79,bottom-.16,z],[foot,footY+.025,z],.16,.16,m.dark);
   s.beam([x+side*.42,bottom-.18,z],[foot,footY+.12,z],.096,.10,m.aged);
   s.box([.075,.16,.16],[x+side*(stockWidth/2+.027),bottom+.014,z],m.dark);
  }
 }

 const [lowerY,lowerZ]=bottomHandle,[upperY,upperZ]=topHandle;
 for(const side of [-1,1]){
  const railX=x+side*.458;
  s.beam([railX,lowerY-.095,lowerZ+.02],[railX,upperY+.095,upperZ-.02],.076,.078,m.aged);
 }
 for(const [y,z] of [bottomHandle,topHandle]){
  s.rod([x-.54,y,z],[x+.54,y,z],.035,.035,m.aged,12);
  s.box([.085,.10,.087],[x,y,z],m.aged);
  s.rod([x-.059,y+.027,z],[x+.059,y+.027,z],.014,.014,m.iron,7);
 }
 buildBlade(s,m);

 const ladderX=-34.45,topZ=sawPit.back-.12,heelZ=-25.38;
 const topY=bankHeight(ladderX,topZ)+.09;
 for(const side of [-1,1]){
  const railX=ladderX+side*.32;
  s.beam([railX,sawPit.bottom+.045,heelZ],[railX,topY+.12,topZ],.105,.13,m.dark);
 }
 for(let i=1;i<=8;i++){
  const progress=i/8;
  const y=between(sawPit.bottom+.03,topY,progress);
  const z=between(heelZ,topZ,progress);
  s.box([.61,.073,.17],[ladderX,y,z],m.aged);
 }
 const random=randomSeed(8712);
 for(let i=0;i<36;i++){
  const chipX=x+(random()-.5)*.47,chipZ=-22.6+(random()-.5)*.96;
  s.box([.012+random()*.013,.004,.009+random()*.015],
   [chipX,stockTop+.003,chipZ],m.sapwood,[0,random()*Math.PI,0]).castShadow=false;
 }
}
