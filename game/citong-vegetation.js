import * as T from 'three';
import {bankHeight,between,model,randomSeed,slipways} from './citong-geometry.js';

const crownColors=['#607450','#798861','#627958','#7d8756','#59735a'];
const reedColors=['#7c794f','#737548','#777149','#8e7a52'];
const circle=2*Math.PI;

function leafBatch(s,material,castsShadow){
 const positions=[],colors=[],index=[];
 const at=new T.Vector3(),side=new T.Vector3();
 const append=(p,tint,amount)=>{
  positions.push(p.x,p.y,p.z);colors.push(tint.r*amount,tint.g*amount,tint.b*amount);
 };
 return {
  leaf(base,tip,halfWidth,bend,tint){
   side.subVectors(tip,base).setY(0).normalize();
   side.set(side.z,0,-side.x).multiplyScalar(halfWidth);
   const start=positions.length/3;
   for(const [section,width,profile] of [[0,.17,0],[.36,1,1],[.71,.75,.68],[1,.04,0]]){
    at.lerpVectors(base,tip,section);
    for(const direction of [-1,1]){
     at.addScaledVector(side,direction*width);
     at.y+=bend*profile;
     append(at,tint,.72+section*.36+direction*.044);
     at.y-=bend*profile;
     at.addScaledVector(side,-direction*width);
    }
   }
   for(let j=0;j<6;j+=2){
    const a=start+j;index.push(a,a+1,a+2,a+2,a+1,a+3);
   }
  },
  mount(name){
   const geometry=new T.BufferGeometry();
   geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
   geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
   geometry.setIndex(index);
   geometry.computeVertexNormals();
   geometry.computeBoundingSphere();
   const mesh=s.mesh(geometry,material);
   mesh.name=name;
   mesh.castShadow=castsShadow;
   return mesh;
  },
 };
}

function tree(s,m,leaves,random,x,z,height,color){
 const y=bankHeight(x,z),lean=(random()-.5)*height*.22;
 const trunk=[[x,y-.08,z],[x+lean*.36,y+height*.38,z-.14],
  [x+lean*.83,y+height*.69,z+.09],[x+lean,y+height*.87,z+.15]];
 const girth=height*(.025+.011*random());
 const radii=[1.24,.81,.47,.09];
 for(let i=0;i<3;i++)s.rod(trunk[i],trunk[i+1],girth*radii[i],girth*radii[i+1],m.bark,9);
 const rootCount=3+Math.floor(random()*3);
 for(let i=0;i<rootCount;i++){
  const angle=(i+random()*.3)*circle/rootCount,spread=girth*(2.3+2*random());
  const rx=x+Math.cos(angle)*spread,rz=z+Math.sin(angle)*spread;
  const foot=bankHeight(rx,rz);
  s.rod([x,y+girth*.54,z],[rx,foot-.012,rz],girth*.41,.014,m.bark,6);
 }
 const phase=random()*circle;
 const crown=height*(.40+.15*random());
 for(let i=0;i<7;i++){
  const angle=phase+i*2.39996,dirX=Math.cos(angle),dirZ=Math.sin(angle);
  const broad=crown*(i===6?.34:.55+.35*random());
  const start=i<3?trunk[1]:trunk[2];
  const elbow=[x+lean*.72+dirX*broad*.55,y+height*(.56+i*.045),z+dirZ*broad*.55];
  const tip=new T.Vector3(x+lean+dirX*broad,y+height*(.64+i*.049),z+dirZ*broad);
  s.rod(start,elbow,girth*.43,girth*.205,m.bark,7);
  s.rod(elbow,tip.toArray(),girth*.205,girth*.045,m.bark,7);
  const branch=new T.Vector3(...elbow);
  for(let twig=0;twig<8;twig++){
   const fraction=(twig+.25)/7.5;
   const base=branch.clone().lerp(tip,fraction);
   const heading=angle+(twig%2===0?-1:1)*(.63+random()*1.18);
   const span=height*(.095+.11*random())*(1.17-.42*fraction);
   const rise=[-.34,.18,.53,.92][twig%4]+random()*.27;
   const end=new T.Vector3(base.x+Math.cos(heading)*span,base.y+span*rise,base.z+Math.sin(heading)*span);
   if(twig<6)s.rod(base.toArray(),end.toArray(),girth*.067,girth*.021,m.bark,5);
   for(let j=0;j<12;j++){
    const ratio=(j+.52)/12;
    const root=base.clone().lerp(end,ratio);
    const bearing=heading+(j%2===0?-1:1)*(.42+random()*1.0);
    const length=Math.min(.37,height*.067)*(.72+.78*random())*(1-.23*ratio);
    const tail=new T.Vector3(root.x+Math.cos(bearing)*length,root.y+length*(random()-.40),root.z+Math.sin(bearing)*length);
    leaves.leaf(root,tail,length*(.19+random()*.13),length*.12,color);
   }
  }
 }
 // The leader keeps a separate, smaller crown above the side branches.
 const crownRoot=new T.Vector3(...trunk[3]);
 for(let i=0;i<10;i++){
  const angle=phase+i*2.39996,radius=height*(.067+.066*random());
  const tip=new T.Vector3(crownRoot.x+radius*Math.cos(angle),crownRoot.y+height*(.11+random()*.11),crownRoot.z+radius*Math.sin(angle));
  s.rod(trunk[3],tip.toArray(),girth*.053,girth*.015,m.bark,5);
  for(let j=0;j<10;j++){
   const base=crownRoot.clone().lerp(tip,(j+.8)/10);
   const bearing=angle+(j%2===0?-1:1)*(.57+random()*.6);
   const length=Math.min(.35,height*.059)*(.60+.67*random());
   const end=new T.Vector3(base.x+length*Math.cos(bearing),base.y-length*.14,base.z+length*Math.sin(bearing));
   leaves.leaf(base,end,length*.27,length*.1,color);
  }
 }
}

export function buildBankPlants(root,m,dock,detailed=true){
 const random=randomSeed(59837),s=model(root,random);
 if(!detailed){
  for(const [cx,cz,count] of [[-62,-43,11],[-49,-56,7],[42,-44,12],[68,-53,11],[28,-53,5]]){
   for(let i=0;i<count;i++){
    const x=cx+(random()-.5)*19,z=cz+(random()-.5)*8;
    const y=bankHeight(x,z),h=3.8+random()*3.6;
    s.rod([x,y-.05,z],[x+.29,y+h*.77,z],h*.034,h*.017,m.bark,7);
    for(let j=0;j<5;j++){
     const a=j*2.4,spread=h*(.16+random()*.23);
     const crown=[x+Math.cos(a)*spread,y+h*(.63+j*.078),z+Math.sin(a)*spread];
     s.rod([x+.15,y+h*.48,z],crown,h*.012,.024,m.bark,5);
     s.ellipsoid(crown,[spread*.76,h*.18,spread*.82],m.foliage,8,5).castShadow=false;
    }
   }
  }
  return;
 }
 const crowns=leafBatch(s,m.leaf,true),grasses=leafBatch(s,m.leaf,false);
 for(const [cx,cz,count,width,depth] of [[-62,-43,8,20,11],[-53,-57,7,17,9],[42,-44,9,18,10],[63,-53,9,23,11],[81,-62,6,17,6],[28,-53,4,10,8]]){
  for(let i=0;i<count;i++){
   const x=cx+(random()-.5)*width,z=cz+(random()-.5)*depth;
   const height=3.8+random()*3.6;
   tree(s,m,crowns,random,x,z,height,new T.Color(crownColors[i%crownColors.length]));
  }
 }
 const reeds=reedColors.map(color=>new T.Color(color));
 function tuft(x,z,scale,count){
  const surface=bankHeight(x,z);
  if(surface<.032)return;
  for(let i=0;i<count;i++){
   const angle=random()*circle,radius=random()*.21*scale;
   const a=x+Math.cos(angle)*radius,b=z+Math.sin(angle)*radius;
   const y=bankHeight(a,b),height=(.11+random()*.33)*scale;
   const spread=height*(.29+random()*.81);
   const base=new T.Vector3(a,y-.009,b);
   const tip=new T.Vector3(a+Math.cos(angle)*spread,y+height*.78,b+Math.sin(angle)*spread);
   grasses.leaf(base,tip,(.009+random()*.011)*scale,height*.25,reeds[(i+Math.floor(random()*3))%reeds.length]);
  }
 }
 for(let i=0;i<162;i++){
  const x=-84+random()*166,z=-39-random()*29;
  const fringe=(.5+.5*Math.sin(x*.29+z*.44))*(.53+.47*Math.cos(z*.64));
  if(fringe>.19)tuft(x,z,.45+random()*1.14,9+Math.floor(random()*12));
 }
 for(const [min,max] of [[-47,-33],[-30,-19],[-9,-5],[7.8,12.6],[28.5,33],[37,53]]){
  const count=Math.ceil((max-min)*2.7);
  for(let i=0;i<count;i++){
   const x=between(min,max,(i+random())/count);
   const z=3.2+Math.sin(x*.28)*.47+(random()-.5)*1.6;
   if(x>dock.left-1&&x<dock.right+1||slipways.some(slip=>Math.abs(slip.x-x)<slip.width+.75))continue;
   tuft(x,z,.5+random()*.82,6+Math.floor(random()*10));
  }
 }
 crowns.mount('船场后方阔叶林');
 grasses.mount('潮滩草丛和林下植被');
}
