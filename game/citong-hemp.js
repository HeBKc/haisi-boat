import * as T from 'three';
import {patch,v3} from './citong-geometry.js';

export function hempLine(s,m,points,radius,fray=false){
 const curve=new T.CatmullRomCurve3(points.map(v3));
 const length=curve.getLength(),lay=radius*11.4;
 const segments=Math.min(840,Math.max(18,Math.ceil(length/lay*15)));
 const frames=curve.computeFrenetFrames(segments,false);
 const spine=curve.getSpacedPoints(segments);
 const phase=(angle,distance)=>3*(angle-distance*2*Math.PI/lay);
 const ring=15;
 const geometry=patch(segments,ring,(u,v)=>{
  const index=Math.round(v*segments),angle=-u*Math.PI*2;
  const twist=phase(angle,v*length);
  const radiusAt=radius*(.944+.115*Math.cos(twist)+.012*Math.sin(v*260+angle*6));
  return spine[index].clone().addScaledVector(frames.normals[index],radiusAt*Math.cos(angle))
   .addScaledVector(frames.binormals[index],radiusAt*Math.sin(angle)).toArray();
 },(u,v)=>[v*length*4,u-v*length/lay],(u,v)=>{
  const shade=.73+.26*(.5+.5*Math.cos(phase(-u*Math.PI*2,v*length)))**.65;
  return [shade,shade*.98,shade*.94];
 });
 const normals=geometry.attributes.normal,a=new T.Vector3(),b=new T.Vector3();
 for(let i=0;i<=segments;i++){
  const first=i*(ring+1),last=first+ring;
  a.fromBufferAttribute(normals,first).add(b.fromBufferAttribute(normals,last)).normalize();
  normals.setXYZ(first,a.x,a.y,a.z);normals.setXYZ(last,a.x,a.y,a.z);
 }
 const rope=s.mesh(geometry,m.twistedHemp);
 if(!fray)return rope;
 const end=spine.at(-1),forward=frames.tangents.at(-1),right=frames.normals.at(-1),up=frames.binormals.at(-1);
 for(let i=0;i<27;i++){
  const angle=(i%3)/3*Math.PI*2+(s.random()-.5)*1.58,reach=radius*(1.55+2*s.random());
  const side=right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));
  const curveStart=end.clone().addScaledVector(side,radius*(.30+s.random()*.56));
  const middle=curveStart.clone().addScaledVector(forward,reach*.69).addScaledVector(side,reach*.21);
  const tip=curveStart.clone().addScaledVector(forward,reach).addScaledVector(side,reach*(.27+s.random()*.34));
  tip.y-=reach*(.20+s.random()*.18);
  const strand=s.rope([curveStart.toArray(),middle.toArray(),tip.toArray()],radius*(.026+s.random()*.027),i%7===0?m.oakum:m.hemp,6);
  strand.castShadow=false;
 }
 return rope;
}
