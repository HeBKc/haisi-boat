import * as T from 'three';
import {bankHeight,randomSeed} from './citong-geometry.js';

const bounds=[-47,-42,35,-4];
const width=512,height=256;

const footways=[
 {width:.92,strength:.83,points:[[-32,-18.1],[-28,-17.5],[-25.2,-19.4],[-23.0,-22.3],[-22.7,-26.5],[-21.8,-29.7]]},
 {width:1.16,strength:.91,points:[[-21.9,-28],[-18.9,-27.6],[-16.8,-28.7],[-13.7,-29.0],[-10.7,-28.5],[-8.6,-27.8]]},
 {width:.98,strength:.81,points:[[-8.6,-27.8],[-6.2,-26.6],[-2.4,-26.4],[1.2,-26.8],[3.4,-27.3],[5.4,-26.4],[7.8,-25.6],[12.2,-25.5],[17.8,-26.4],[22.1,-25.2],[26,-21.3],[28.1,-16.7]]},
 {width:.92,strength:.95,points:[[7.8,-25.6],[8.29,-22.48],[7.31,-20.26],[7.15,-16.06],[5.92,-13.32],[4.31,-11.3],[3.64,-10.4]]},
 {width:.68,strength:.62,points:[[-7.58,-28.15],[-6.65,-24.2],[-5.89,-21.65],[-6.11,-18.39],[-6.85,-15.4],[-8.11,-12.93]]},
 {width:.83,strength:.74,points:[[28.08,-16.73],[28.3,-13.2],[29.31,-9.12],[31.3,-7.7],[34.35,-4.88]]},
];

const sawdustBeds=[
 {x:-33.24,z:-22.40,rx:1.96,rz:1.53,angle:.17,strength:.87},
 {x:-33.53,z:-19.38,rx:1.96,rz:.87,angle:-.16,strength:.73},
 {x:-31.22,z:-21.31,rx:1.43,rz:1.28,angle:.30,strength:.65},
 {x:-29.34,z:-18.48,rx:1.65,rz:.63,angle:-.42,strength:.52},
 {x:-8.09,z:-30.86,rx:1.32,rz:.91,angle:.14,strength:.56},
 {x:6.90,z:-23.03,rx:3.34,rz:.79,angle:.10,strength:.58},
 {x:-17.06,z:-12.64,rx:2.70,rz:1.29,angle:-1.15,strength:.42},
];

const rainCourses=[
 {width:.52,strength:.78,points:[[-37.7,-17.55],[-35.86,-16.21],[-36.11,-14.49],[-35.82,-12.64],[-35.17,-9.34],[-35.8,-6.2],[-35.82,-4.0]]},
 {width:.56,strength:.87,points:[[-17.91,-26.18],[-17.58,-22.64],[-18.44,-20.02],[-18.67,-15.69],[-17.87,-12.79],[-18.75,-8.43],[-19.35,-4.75]]},
 {width:.76,strength:.82,points:[[11.23,-20.2],[11.47,-17.7],[12.69,-14.69],[12.19,-11.35],[12.24,-8.8],[11.24,-5.39]]},
 {width:.43,strength:.72,points:[[27.36,-21.28],[26.97,-19.52],[27.34,-17.73],[27.15,-14.26],[26.71,-10.03],[27.11,-6.1]]},
];

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function makeYardGroundMap(){
 const pixels=new Uint8Array(width*height*4);
 const [left,back,right,front]=bounds;
 const dx=(right-left)/width,dz=(front-back)/height;
 for(let i=3;i<pixels.length;i+=4)pixels[i]=255;

 function stamp(channel,minX,maxX,minZ,maxZ,opacity){
  const i0=clamp(Math.floor((minX-left)/dx),0,width-1);
  const i1=clamp(Math.ceil((maxX-left)/dx),0,width-1);
  const j0=clamp(Math.floor((minZ-back)/dz),0,height-1);
  const j1=clamp(Math.ceil((maxZ-back)/dz),0,height-1);
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
   const x=left+(i+.5)*dx,z=back+(j+.5)*dz;
   const index=(j*width+i)*4+channel;
   pixels[index]=Math.max(pixels[index],Math.round(255*opacity(x,z)));
  }
 }

 function drawPath(channel,{points,width,strength}){
  for(let i=1;i<points.length;i++){
   const [ax,az]=points[i-1],[bx,bz]=points[i];
   const vx=bx-ax,vz=bz-az,span=vx*vx+vz*vz;
   const pad=width*1.45;
   stamp(channel,Math.min(ax,bx)-pad,Math.max(ax,bx)+pad,Math.min(az,bz)-pad,Math.max(az,bz)+pad,(x,z)=>{
    const t=clamp(((x-ax)*vx+(z-az)*vz)/span,0,1);
    const distance=Math.hypot(x-ax-vx*t,z-az-vz*t);
    const endFade=(i===1?.48+.52*t:1)*(i===points.length-1?1-.64*t:1);
    const edge=width*(.96+.16*Math.sin(x*2.4+z*2.8)+.10*Math.cos(z*6.9-x*2.5));
    const intensity=clamp(1-(distance/(edge+.01))**2,0,1);
    return strength*intensity*endFade;
   });
  }
 }

 for(const path of footways)drawPath(0,path);
 for(const path of rainCourses)drawPath(2,path);
 for(const {x,z,rx,rz,angle,strength} of sawdustBeds){
  const c=Math.cos(angle),s=Math.sin(angle),pad=Math.max(rx,rz)*1.3;
  stamp(1,x-pad,x+pad,z-pad,z+pad,(px,pz)=>{
   const u=((px-x)*c+(pz-z)*s)/rx;
   const v=(-(px-x)*s+(pz-z)*c)/rz;
   const ragged=.18*Math.cos(px*7.1+pz*4.7)*Math.sin(pz*5.9);
   return strength*clamp(1-(u*u+v*v)+ragged,0,1)**1.4;
  });
 }
 const texture=new T.DataTexture(pixels,width,height,T.RGBAFormat,T.UnsignedByteType);
 texture.minFilter=T.LinearFilter;
 texture.magFilter=T.LinearFilter;
 texture.needsUpdate=true;
 return {texture,bounds:new T.Vector4(left,back,right,front)};
}

// The marks are mostly material variation. Only curled shavings need silhouettes.
export function buildYardShavings(s,m){
 const random=randomSeed(581531),vertices=[],uvs=[],indices=[];
 for(const [x,z,rx,rz,count] of [[-32.2,-18.9,1.88,.89,65],[-31.0,-21.2,.57,.94,53],
  [-33.7,-27.6,1.34,.74,32],[-8.10,-30.74,1.05,.55,28],[6.6,-22.25,2.32,.47,45],[-16.95,-12.35,1.34,.98,30]]){
  for(let i=0;i<count;i++){
   const radial=Math.sqrt(random()),azimuth=random()*Math.PI*2;
   const cx=x+rx*radial*Math.cos(azimuth),cz=z+rz*radial*Math.sin(azimuth);
   if(cx>-35&&cx<-32&&cz>-27&&cz<-19)continue;
   const theta=random()*Math.PI*2,length=.048+random()**2*.108,halfWidth=.007+random()*.014;
   const c=Math.cos(theta),d=Math.sin(theta),curl=.024+random()*.028;
   const first=vertices.length/3,grain=random()*4;
   for(let j=0;j<=5;j++){
    const u=j/5,along=length*(u-.5),lift=curl*u**2.6;
    const width=halfWidth*(.59+.41*Math.sin(u*Math.PI));
    for(const side of [-1,1]){
     const px=cx+c*along-d*side*width,pz=cz+d*along+c*side*width;
     vertices.push(px,bankHeight(px,pz)+.016+lift,pz);
     uvs.push(grain+u*.11,grain+side*.022);
    }
    if(j){
     const a=first+(j-1)*2;
     indices.push(a,a+1,a+2,a+1,a+3,a+2);
    }
   }
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
 geometry.setIndex(indices);
 geometry.computeVertexNormals();
 const shavings=s.mesh(geometry,m.shavings);
 shavings.name='船场刨花和锯屑';
 shavings.castShadow=false;
}
