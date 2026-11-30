import * as T from 'three';
import {bankHeight,batchCitong,between,dockGate,model,patch,randomSeed,shorePools,slipways} from './citong-geometry.js';
import {pits} from './citong-workshops.js';
import {buildBankPlants} from './citong-vegetation.js';
import {hempLine} from './citong-hemp.js';
import {citongRelief} from './citong-relief-data.js';
import {buildYardShavings} from './citong-yard-ground.js';
import {anchoredBoat} from './citong-fleet.js';

function inside(p,x,z){
 return x>p.left&&x<p.right&&z>p.back&&z<p.front;
}

function addShoreDetail(s,m){
 const random=randomSeed(90823);
 for(let cluster=0;cluster<34;cluster++){
  const shoreX=-51+random()*103,shoreZ=1.4+random()*2.7;
  for(let chip=0;chip<4+cluster%5;chip++){
   const x=shoreX+(random()-.5)*1.3,z=shoreZ+(random()-.5)*1.2;
   if(inside(pits.dock,x,z)||Math.abs(x-34.7)<1.5||Math.abs(x+13.5)<2||Math.abs(x-1.3)<2)continue;
   const y=bankHeight(x,z),length=.025+random()*.075,heading=random()*Math.PI*2;
   const shape=patch(3,7,(u,v)=>{
    const theta=(u-.5)*2.54,r=v*length;
    const p=r*Math.sin(theta)*.65,q=r*Math.cos(theta);
    const px=x+Math.cos(heading)*p-Math.sin(heading)*q,pz=z+Math.sin(heading)*p+Math.cos(heading)*q;
    return [px,bankHeight(px,pz)+.014+.016*Math.sin(v*Math.PI)*Math.cos(theta)**2,pz];
   },undefined,(u,v)=>.54+.38*Math.cos(v*19)**2);
   s.mesh(shape,m.shell).castShadow=false;
   if(chip===0&&y>.04){
    s.rope([[x-.09,y-.006,z+.06],[x-.046,y+.008,z+.025],[x,y+.023,z],
     [x+.11,y+.009,z-.06],[x+.18,y-.013,z-.1]],.005,m.root,9);
   }
  }
 }
}

export function buildBank(root,m,addPool,{detailed=true}={}){
 const s=model(root,randomSeed(42190));
 const [left,right,back,front]=[-160,153,-160,16];
 const xs=[left,right,pits.saw.left,pits.saw.right,pits.dock.left,pits.dock.right];
 const zs=[back,front,pits.saw.back,pits.saw.front,pits.dock.back,pits.dock.front];
 for(const side of [-1,1])for(const offset of [.74,1.52,3.14])xs.push(dockGate.center+side*(dockGate.hingeOffset+offset));
 zs.push(3.85,5.03,dockGate.hingeZ,6.65,7.78,8.51);
 for(const {x,start,end,width} of slipways){
  for(const edge of [-1,1])xs.push(x+edge*(width+.85),x+edge*(width-.35));
  zs.push(start-1.45,start+.7,end-.7,end+1.9);
 }
 for(const {x,z,rx,rz} of shorePools){
  xs.push(x-rx,x+rx);
  zs.push(z-rz,z+rz);
 }
 xs.sort((a,b)=>a-b);zs.sort((a,b)=>a-b);
 const aroundHinge=x=>Math.abs(Math.abs(x-dockGate.center)-dockGate.hingeOffset)<3.25;
 for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
  const [a,b]=xs.slice(i-1,i+1),[c,d]=zs.slice(j-1,j+1);
  if(inside(pits.dock,(a+b)/2,(c+d)/2)||(detailed&&inside(pits.saw,(a+b)/2,(c+d)/2)))continue;
  // Each column and row shares subdivisions with its neighbours to avoid open edges.
  const alongSlip=slipways.some(slip=>c<slip.end+2&&d>slip.start-2);
  const acrossSlip=slipways.some(slip=>a>=slip.x-slip.width-.86&&b<=slip.x+slip.width+.86);
  const inPoolColumn=shorePools.find(({x,rx})=>a>=x-rx&&b<=x+rx);
  const inPoolRow=shorePools.some(({z,rz})=>c>=z-rz&&d<=z+rz);
  const atDockMouth=c>=3.85&&d<=8.51;
  const atBankShoulder=aroundHinge(a)&&aroundHinge(b)&&(b-a)<3.4;
  const rows=Math.ceil((d-c)*(inPoolRow?(detailed?11:5):atDockMouth?5:alongSlip?1.6:detailed?.9:.50));
  const columns=Math.ceil((b-a)*(inPoolColumn?(detailed?11:5):atBankShoulder?4.2:acrossSlip?3.1:detailed?1.15:.64));
  const terrain=patch(rows,columns,(u,v)=>{
   const x=between(a,b,u),z=between(c,d,v);
   return [x,bankHeight(x,z),z];
  },(u,v,[x,,z])=>[x*.36,z*.36],(u,v,[x,y,z])=>{
   const track=slipways.reduce((sum,slip)=>{
    const distance=Math.abs(Math.abs(x-slip.x)-1.33);
    return sum+(z>slip.start&&z<slip.end?.13*Math.exp(-distance*distance*16):0);
   },0);
   const moisture=Math.min(1,Math.max(.46,.7+y*.055+.09*Math.sin(.29*x+.19*z)+.04*Math.cos(.93*x-.67*z)-track));
   return [moisture,moisture*.98,moisture*.96];
  });
  s.mesh(terrain,m.mud).castShadow=false;
  if(inPoolColumn&&c>=inPoolColumn.z-inPoolColumn.rz&&d<=inPoolColumn.z+inPoolColumn.rz){
   addPool(terrain,inPoolColumn.level,'潮滩浅水');
  }
 }
 for(let i=0;i<16;i++){
  const x=-77+s.random()*151,z=-40-s.random()*20,y=bankHeight(x,z),r=.24+s.random()*.72;
  s.ellipsoid([x,y-.07,z],[r,.16+r*.11,r*.63],m.stone,7,5);
 }
 const hinterland=patch(28,75,(u,v)=>{
  const x=between(-246,196,u),z=between(-270,-64,v);
  const ridge=Math.sin(Math.PI*v)**2*(6+13*Math.sin(x*.039+1)**2+5*Math.cos(x*.079)**4);
  const gullies=(.8*Math.sin(x*.137+z*.12)+.55*Math.sin(x*.229-z*.079))*(1-v);
  return [x,bankHeight(x,z)+ridge+gullies*Math.sin(Math.PI*v)-.28,z];
 },(u,v,[x,,z])=>[x*.31,z*.31],(u,v)=>.66+.10*Math.sin(u*17+v*9)**2);
 s.mesh(hinterland,m.mud).castShadow=false;
 buildBankPlants(root,m,pits.dock,detailed);
 for(let i=0;i<91;i++){
  const x=-55+s.random()*112,z=s.random()<.55?-37-s.random()*14:2.5+s.random()*2.3;
  if(inside(pits.dock,x,z))continue;
  const y=bankHeight(x,z),r=.04+s.random()*.13;
  s.ellipsoid([x,y-.01,z],[r,.04+s.random()*.054,r*.61],i%4===0?m.lime:m.stone,6,4);
 }
 if(detailed){
  addShoreDetail(s,m);
  buildYardShavings(s,m);
 }
 for(let i=0;i<39;i++){
  const z=-2+i*.46;
  s.box([2.46,.12,.44],[34.7,.53,z],i%5===0?m.dark:m.aged,null,.009);
 }
 for(const x of [33.7,35.7]){
  s.beam([x,.315,-2],[x,.315,15.7],.23,.2,m.dark);
  for(let i=0;i<8;i++){
   const z=.5+i*2.22;
   const postTop=i%3===0?1.11:.51;
   s.rod([x,-1.76,z],[x,postTop,z],.145,.13,m.tideWood,11);
   if(i%3===0)hempLine(s,m,[[x-.15,.83,z],[x,.81,z+.16],[x+.15,.79,z],[x,.78,z-.16],[x-.15,.8,z]],.029);
  }
 }
 const landingY=bankHeight(34.7,-3);
 for(let i=0;i<6;i++)s.box([2.39,.12,.47],[34.7,between(landingY+.23,.53,i/5),-5+i*.46],m.aged,null,.009);
}

function berthWave(x,z,time){
 return .028*Math.sin(.49*x+.48*z-.82*time)+.021*Math.sin(-.37*x+.91*z-1.12*time)
  +.016*Math.sin(.12*x-.16*z-.58*time);
}

function rockBoat(berth,time){
 const {boat,x,z,heading,length,width}=berth;
 const phase=x*.057+z*.031;
 const yaw=heading+Math.sin(time*.28+phase)*.023;
 const c=Math.cos(yaw),s=Math.sin(yaw);
 const rightX=s*width*.38,rightZ=c*width*.38;
 const bowX=c*length*.37,bowZ=-s*length*.37;
 const bow=berthWave(x+bowX,z+bowZ,time),stern=berthWave(x-bowX,z-bowZ,time);
 const starboard=berthWave(x+rightX,z+rightZ,time),port=berthWave(x-rightX,z-rightZ,time);
 const heave=(bow+stern+starboard+port)*.25;
 const roll=Math.atan2(port-starboard,width*.76);
 const pitch=Math.atan2(bow-stern,length*.74);
 const surge=Math.sin(time*.36+phase)*.095;
 const sway=Math.sin(time*.33-phase*.7)*.069;
 boat.position.set(x+c*surge+s*sway,heave,z-s*surge+c*sway);
 boat.rotation.set(roll,yaw,pitch,'YXZ');
}

function mooringLine(s,m,berth){
 const bollard=[35.72,.81,13.81];
 const atRest=berth.boat.localToWorld(berth.cleat.clone());
 const [x,,z]=atRest.toArray();
 const rope=hempLine(s,m,[bollard,[between(bollard[0],x,.33),.17,between(bollard[2],z,.33)],
  [between(bollard[0],x,.70),.10,between(bollard[2],z,.70)],atRest.toArray()],.024);
 rope.name='栈桥系缆';
 rope.userData.dynamic=true;
 rope.userData.citongFloating=true;
 rope.castShadow=false;
 const {position,uv}=rope.geometry.attributes;
 position.setUsage(T.DynamicDrawUsage);
 rope.geometry.computeBoundingSphere();
 rope.geometry.boundingSphere.radius+=.33;
 const original=position.array.slice(),weights=new Float32Array(position.count);
 const terminal=uv.getX(uv.count-1);
 for(let i=0;i<position.count;i++){
  const t=uv.getX(i)/terminal;
  weights[i]=t*t*(3-2*t);
 }
 const offset=new T.Vector3();
 return ()=>{
  berth.boat.localToWorld(offset.copy(berth.cleat)).sub(atRest);
  const coords=position.array;
  for(let i=0;i<position.count;i++){
   const j=i*3,w=weights[i];
   coords[j]=original[j]+offset.x*w;
   coords[j+1]=original[j+1]+offset.y*w;
   coords[j+2]=original[j+2]+offset.z*w;
  }
  position.needsUpdate=true;
 };
}

function buildDistantAnchorage(s,m){
 const random=s.random;
 // Keep the distant anchored fleet low contrast, with most sails stowed.
 const lanes=[[-163,-46,134,12],[7,105,150,10],[-80,145,168,14]];
 for(const [left,right,depth,count] of lanes)for(let i=0;i<count;i++){
  const x=between(left,right,(i+.24+random()*.5)/count),z=depth+random()*17;
  const width=5.3+random()*7.3,heading=.07+(random()-.5)*1.8;
  const local=(u,y,v)=>[x+u*Math.cos(heading)+v*Math.sin(heading),y,z-u*Math.sin(heading)+v*Math.cos(heading)];
  const hull=patch(2,12,(u,v)=>{
   const end=Math.abs(u-.5)*2;
   return local((u-.5)*width,-.22+v*(.70+.32*end**3),Math.sin(u*Math.PI)*width*.13);
  });
  s.mesh(hull,m.distantHull).castShadow=false;
  const secondSide=patch(2,12,(u,v)=>{
   const end=Math.abs(u-.5)*2;
   return local((u-.5)*width,-.22+(1-v)*(.70+.32*end**3),-Math.sin(u*Math.PI)*width*.13);
  });
  s.mesh(secondSide,m.distantHull).castShadow=false;
  for(const [offset,scale] of [[-.14,.58],[.22,.42]]){
   const mast=width*offset,h=width*(scale*.85+random()*.12);
   s.rod(local(mast,.3,0),local(mast-.22,h,0),.067,.037,m.distantMast,5).castShadow=false;
   if((i+Math.floor(depth))%5===0){
    const cloth=patch(3,8,(u,v)=>local(mast+.18*Math.sin(u*Math.PI)-.15*v,h*(.45+v*.38),
      (u-.5)*width*(.24-v*.07)));
    s.mesh(cloth,m.distantCloth).castShadow=false;
   }
  }
 }
}

function buildFarBank(s,m){
 const {columns,rows,heights}=citongRelief;
 function relief(u,v){
  const x=u*(columns-1),z=v*(rows-1);
  const a=Math.min(columns-2,Math.floor(x)),b=Math.min(rows-2,Math.floor(z));
  const upper=b*columns+a,lower=upper+columns;
  return between(between(heights[upper],heights[upper+1],x-a),between(heights[lower],heights[lower+1],x-a),z-b);
 }
 const smooth=(a,b,t)=>{
  const p=T.MathUtils.clamp((t-a)/(b-a),0,1);return p*p*(3-2*p);
 };
 // Only the inland relief comes from the modern DEM. Stage the old river edge separately.
 const hillside=patch(88,180,(u,v)=>{
  const x=between(-745,696,u);
  const shore=177+.105*x+17*Math.sin(x*.018)+7*Math.sin(x*.047+1.4);
  const rising=smooth(.035,.24,v),fade=1-smooth(.83,1,v);
  const ends=smooth(.0,.11,u)*(1-smooth(.90,1.,u));
  const hill=Math.min(64,Math.max(0,relief(u,v)-6)*.31);
  const foot=4.7*Math.sin(Math.PI*v)**2;
  const z=shore+v*664;
  const y=-1.16+(1.65+foot+hill)*rising*fade*ends;
  return [x,y,z];
 },(u,v,[x,,z])=>[x*.044,z*.047],(u,v,[x,y,z])=>{
  const broad=.09*Math.sin(x*.031+z*.051)+.04*Math.sin(x*.109-z*.063)+.055*Math.cos(z*.035+x*.044);
  const sand=1-smooth(.0,6.2,y);
  const value=.69+broad+.04*smooth(13,37,y);
  return [value*.84+sand*.12,value+sand*.03,value*.85-sand*.05];
 });
 const bank=s.mesh(hillside,m.foliage);
 bank.name='晋江对岸 · 高程山地';
 bank.userData.reliefBounds=citongRelief.bounds;
 bank.castShadow=false;
}

export function buildRiver(root,m,{detailed=true}={}){
 const s=model(root,randomSeed(31981));
 const tied=anchoredBoat(root,m,38.35,18.15,5.7,.88,'skiff');
 tied.boat.name='栈桥系泊小舟';
 const fleet=[tied,anchoredBoat(root,m,-22,54,17,.41,'cargo',detailed),anchoredBoat(root,m,34,63,18,-.11,'furled',detailed),
  anchoredBoat(root,m,5,39,6.5,-.29,'skiff',detailed),anchoredBoat(root,m,-49,31,8,.19,'fishing',detailed),
  anchoredBoat(root,m,-81,82,14,1.1,'furled',false),anchoredBoat(root,m,-37,100,12,-.41,'furled',false),
  anchoredBoat(root,m,3,87,9,.88,'fishing',false),anchoredBoat(root,m,56,110,14,-.20,'cargo',false)];
 const animate=fleet.filter(berth=>berth.moving);
 for(const {boat} of animate){
  boat.userData.citongFloating=true;
  boat.traverse(node=>{if(node.isMesh)node.castShadow=false;});
  batchCitong(boat);
  boat.traverse(node=>{if(node.isMesh)node.userData.dynamic=true;});
 }
 const updateMooring=mooringLine(s,m,tied);
 buildDistantAnchorage(s,m);
 buildFarBank(s,m);
 return seconds=>{
  for(const berth of animate)rockBoat(berth,seconds);
  updateMooring();
 };
}

export function addCitongSmoke(root,sources){
 const particles=[];
 const geometry=new T.PlaneGeometry(1,1);
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{opacity:{value:.10}},
  vertexShader:'varying vec2 st; void main(){st=uv;vec4 at=modelViewMatrix*vec4(0.,0.,0.,1.);at.xy+=position.xy*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*at;}',
  fragmentShader:'varying vec2 st; uniform float opacity; void main(){vec2 d=2.*st-1.;float a=exp(-dot(d,d)*4.)*(1.-smoothstep(.58,1.,length(d)))*opacity;gl_FragColor=vec4(.66,.60,.54,a); #include <colorspace_fragment>\n}'.replace(' #include','\n#include')
 });
 for(const [i,origin] of sources.entries())for(let j=0;j<8;j++){
  const mesh=new T.Mesh(geometry,material.clone());
  mesh.userData.dynamic=true;mesh.renderOrder=2;root.add(mesh);
  particles.push({mesh,origin,offset:j/8,scale:i===0?1:.37});
 }
 return seconds=>{
  for(const {mesh,origin:[x,y,z],offset,scale} of particles){
   const t=(seconds*.12+offset)%1;
   mesh.position.set(x+(1.3*t*t+.17*Math.sin(t*9))*scale,y+t*3.2*scale,z+Math.sin(t*4)*.6*scale);
   mesh.scale.setScalar((.38+t*1.8)*scale);
   mesh.material.uniforms.opacity.value=Math.sin(Math.PI*t)*.13;
  }
 };
}
