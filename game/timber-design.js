import {makeDesign,makePart} from './design.js';
import {defaultSail} from './sail-geometry.js';

function installTimberRig(d,curved){
 const mast=makePart('mast',[.8,.12,0]);
 mast.scale=[.6,curved?.79:.72,.6];
 d.parts.push(mast);
 const sail=makePart('sail',[.8,1.95,0]);
 sail.scale=curved?[.65,.63,.55]:[.55,.54,.55];
 sail.rig={...defaultSail(),clearance:.38};
 sail.attachTo=mast.id;
 d.parts.push(sail);
 const stern=curved?5.36:4.20;
 const rudder=makePart('rudder',[-stern-.46,-.51,0]);
 rudder.scale=[.60,.72,.55];
 rudder.rotation[1]=Math.PI/2;
 d.parts.push(rudder);
}

// Each item is an ordinary editable timber, including every bottom/side board.
export function makeTimberBoat(frameOnly=false){
 const d=makeDesign('empty');d.name=frameOnly?'木作 · 龙骨与肋骨':'木作 · 逐板平底舟';d.hull.enabled=false;d.hull.length=10;
 const add=(type,name,pos,size,rot=[0,0,0])=>{const p=makePart(type,pos),base=type==='beam'?[4,.24,.24]:[3,.12,1.5];p.name=name;p.scale=size.map((v,i)=>v/base[i]);p.rotation=rot;p.jointStrength=1600;d.parts.push(p);return p;};
 add('beam','龙骨',[0,-.25,0],[8.4,.25,.24]);
 for(const x of [-3.6,-1.8,0,1.8,3.6]){
  add('beam','横肋底梁',[x,.12,0],[2.88,.075,.20],[0,Math.PI/2,0]);
  for(const z of [-1.35,1.35])add('beam','舷侧肋骨',[x,.195,z],[.20,1.425,.18]);
 }
 for(const z of [-1.44,1.44])add('beam','舷缘纵梁',[0,1.62,z],[8,.18,.18]);
 if(!frameOnly){
  for(let i=0;i<6;i++)add('panel','船底板 '+(i+1),[0,0,(i-2.5)*.5],[8,.12,.5]);
  for(const side of [-1,1])for(let i=0;i<3;i++)add('panel',(side<0?'左':'右')+'舷板 '+(i+1),[0,.12+(i+.5)*.5,side*1.5],[8,.12,.5],[side*Math.PI/2,0,0]);
  for(const side of [-1,1])for(let i=0;i<3;i++)add('panel',(side<0?'艉':'艏')+'封板 '+(i+1),[side*4-(side<0?.12:0),.12+(i+.5)*.5,0],[3.24,.12,.5],[Math.PI/2,Math.PI/2,0]);
 }
 return d;
}

export function makeTimberSailer(){
 const d=makeTimberBoat();d.name='木作 · 试航帆舟';
 const add=(type,pos,scale)=>{const p=makePart(type,pos);p.scale=scale;p.jointStrength=1800;d.parts.push(p);};
 installTimberRig(d,false);
 add('cargo',[-1,.12,.6],[.8,.7,.65]);add('cargo',[1,.12,-.6],[.8,.7,.65]);
 d.parts.filter(p=>p.type==='panel').forEach((p,i)=>p.color=['#8a5e38','#977047','#805331','#a17549'][i%4]);
 return d;
}

export function makeCurvedBoat(frameOnly=false){
 const d=makeDesign('empty');d.name=frameOnly?'曲木 · 龙骨与曲肋':'曲木 · 海丝帆舟';d.hull.enabled=false;d.hull.length=12;
 const L=10,B=3.6,e=.1,height=1.5;
 const add=(type,name,pos,size,rotation=[0,0,0],bend=[0,0],taper=[1,1])=>{const p=makePart(type,pos),base=type==='beam'?[4,.24,.24]:[3,.12,1.5];p.name=name;p.scale=size.map((v,i)=>v/base[i]);p.rotation=rotation;p.jointStrength=1800;if(bend.some(v=>v)||taper.some(v=>v!==1))p.wood={bend:bend.map((v,i)=>v/p.scale[i+1]),taper};d.parts.push(p);return p;};
 const widthAt=x=>B*(e+(1-e)*(1-(2*x/L)**2));
 add('beam','龙骨',[0,-.22,0],[L,.22,.24]);
 for(const side of [-1,1])add('beam',side<0?'艉柱':'艏柱',[side*(L/2+.24),-.06,0],[.24,1.84,.24]);
 for(const x of [-4,-2,0,2,4])add('beam','弯曲横肋',[x,1.42,0],[widthAt(x)-.24,.16,.18],[0,Math.PI/2,0],[-1.30,0]);
 for(const side of [-1,1])add('beam',side<0?'左舷曲梁':'右舷曲梁',[0,height+.20,side*B*e/2],[L,.16,.16],[side*Math.PI/2,0,0],[B*(1-e)/2,0]);
 if(frameOnly)return d;
 for(let i=0;i<6;i++){const z=(i-2.5)*B/6;add('panel','收窄船底板 '+(i+1),[0,0,z*e],[L,.12,B/6],[0,0,0],[0,z*(1-e)],[e,e]);}
 for(const side of [-1,1])for(let row=0;row<3;row++)add('panel',(side<0?'左':'右')+'舷弯板 '+(row+1),[0,.12+(row+.5)*height/3,side*B*e/2],[L,.12,height/3],[side*Math.PI/2,0,0],[B*(1-e)/2,0]);
 for(const side of [-1,1])for(let row=0;row<3;row++)add('panel',(side<0?'艉':'艏')+'封板 '+(row+1),[side*L/2-(side<0?.12:0),.12+(row+.5)*height/3,0],[B*e+.24,.12,height/3],[Math.PI/2,Math.PI/2,0]);
 installTimberRig(d,true);
 for(const [x,z] of [[-1,.6],[1,-.6]]){const p=makePart('cargo',[x,.12,z]);p.scale=[.8,.7,.65];d.parts.push(p);}
 for(const p of d.parts)p.jointStrength=1800;
 d.parts.filter(p=>p.type==='panel').forEach((p,i)=>p.color=['#8a5e38','#977047','#805331','#a17549'][i%4]);return d;
}
