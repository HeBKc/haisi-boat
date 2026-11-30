import * as T from 'three';
import {bankHeight,model,patch,v3} from './citong-geometry.js';
import {caulkingPoint} from './citong-hulls.js';
import {upperSawyer,lowerSawyer} from './citong-pitsaw.js';
import {attachCitongDistanceMesh,placeCitongAsset} from './citong-imported-assets.js';

const average=(a,b)=>a.map((value,i)=>(value+b[i])*.5);
// Sculpt each visible span around its local axis. Radius profiles give arms
// asymmetric muscle volume and keep cloth from reading as straight tubes.
function sculpt(s,a,b,rings,material,fold=0){
 const start=v3(a),axis=v3(b).sub(start);
 const side=new T.Vector3(1,0,0).cross(axis).normalize(),front=axis.clone().cross(side).normalize();
 const geometry=patch(16,22,(u,v)=>{
  const theta=-u*Math.PI*2,location=start.clone().addScaledVector(axis,v);
  const k=v*(rings.length-1),i=Math.min(rings.length-2,Math.floor(k)),t=k-i;
  const [w,d,offset=0]=rings[i],[nextW,nextD,nextOffset=0]=rings[i+1];
  const wrinkles=1+fold*(.41*Math.sin(v*33+Math.cos(theta*2)*2.3)+.36*Math.sin(theta*5+v*21)+.23*Math.sin(theta*9-v*13));
  location.addScaledVector(side,(offset+(nextOffset-offset)*t)+Math.cos(theta)*(w+(nextW-w)*t)*wrinkles);
  location.addScaledVector(front,Math.sin(theta)*(d+(nextD-d)*t)*wrinkles);
  return location.toArray();
 },(u,v)=>[u*.54,v*.84]);
 return s.mesh(geometry,material);
}
function posePerson(parent,m,person){
 const group=new T.Group();
 group.name=person.job;
 group.position.set(...person.at);
 group.rotation.y=person.facing;
 parent.add(group);
 const s=model(group),skin=m.skins[person.clothes%3],shirt=m.shirts[person.clothes%5];
 const trousers=m.trousers[(person.clothes+1)%3],wrap=m.wraps[(person.clothes+2)%3];
 const [hip,chest,head]=person.torso;
 const tilt=person.headTilt??0;
 const facePoint=(dx,dy,dz)=>[head[0]+dx,head[1]+dy-Math.sin(tilt)*dz,head[2]+dz+Math.sin(tilt)*dy];
 s.ellipsoid(hip,[.151,.107,.121],trousers);
 const hem=[hip[0],hip[1]-.065,hip[2]],collar=[chest[0],chest[1]+.076,chest[2]+.018];
 sculpt(s,hem,collar,[[.105,.157],[.119,.169],[.11,.139],[.122,.151],[.13,.176],[.112,.159],[.074,.09],[.057,.062]],shirt,.075);
 const belt=[hip[0],hip[1]+.08,hip[2]+.037];
 sculpt(s,[belt[0],belt[1]-.035,belt[2]],[belt[0],belt[1]+.026,belt[2]],
  [[.118,.15],[.125,.151],[.122,.15],[.107,.137]],wrap,.04);
 s.rope([[collar[0]-.055,collar[1]-.013,collar[2]+.025],[chest[0]+.035,chest[1]-.12,chest[2]+.117],[hip[0]-.023,hip[1]+.185,hip[2]+.135]],.008,wrap,12);
 s.ellipsoid([belt[0]-.13,belt[1]-.014,belt[2]+.03],[.033,.026,.024],wrap);
 sculpt(s,collar,facePoint(0,-.06,-.035),[[.061,.067],[.054,.06],[.048,.05],[.047,.051]],skin);
 s.ellipsoid(head,[.084,.109,.093],skin,18,12).rotation.x=tilt;
 s.ellipsoid(facePoint(0,-.06,.045),[.066,.048,.051],skin,14,8);
 s.ellipsoid(facePoint(0,-.014,.088),[.014,.036,.019],skin,14,11).rotation.x=.4+tilt;
 s.ellipsoid(facePoint(0,-.031,.103),[.019,.012,.014],skin,14,8);
 s.ellipsoid(facePoint(0,-.054,.091),[.028,.005,.006],m.lacquer,12,6);
 for(const side of [-1,1]){
  s.ellipsoid(facePoint(side*.077,-.007,.001),[.018,.027,.018],skin,12,7);
  s.ellipsoid(facePoint(side*.031,.012,.084),[.014,.007,.009],skin,12,7);
  s.ellipsoid(facePoint(side*.031,.016,.091),[.009,.0028,.0038],m.hair,10,6);
  s.ellipsoid(facePoint(side*.031,.025,.085),[.021,.0035,.006],m.hair,10,6);
 }
 s.ellipsoid([head[0],head[1]+.065,head[2]-.018],[.089,.062,.091],m.hair,16,10);
 if(person.hat){
  s.lathe([head[0],head[1]+.065,head[2]],[[0,.163],[.037,.16],[.183,.06],[.239,0],[.24,-.012],[.174,-.014],[.075,.077]],m.hemp,24);
  for(let i=0;i<16;i++){
   const t=i/16*Math.PI*2,x=Math.sin(t),z=Math.cos(t);
   s.rope([[head[0]+x*.034,head[1]+.222,head[2]+z*.034],[head[0]+x*.125,head[1]+.165,head[2]+z*.125],[head[0]+x*.231,head[1]+.073,head[2]+z*.231]],.0028,m.aged,5);
  }
 }else{
  s.ellipsoid([head[0],head[1]+.058,head[2]-.016],[.094,.064,.093],wrap,18,11);
  s.rope([facePoint(-.08,.048,-.059),facePoint(0,.072,-.108),facePoint(.079,.06,-.05)],.013,m.hemp,14);
  s.ellipsoid(facePoint(.04,.065,-.097),[.034,.026,.032],wrap);
 }
 for(const side of [-1,1]){
  const i=side===1?1:0,shoulder=[chest[0]+side*.153,chest[1]-.015,chest[2]];
  const [elbow,hand]=person.arms[i],offHand=average(shoulder,elbow);
  sculpt(s,shoulder,offHand,[[.068,.081],[.081,.075],[.077,.070],[.069,.062],[.067,.058]],shirt,.085);
  s.ellipsoid(shoulder,[.064,.077,.071],shirt);
  sculpt(s,offHand,elbow,[[.052,.052],[.056,.049],[.051,.047],[.042,.039]],skin);
  s.ellipsoid(elbow,[.042,.037,.040],skin);
  sculpt(s,elbow,hand,[[.035,.037],[.045,.044,.006],[.041,.04,.005],[.029,.033],[.022,.024]],skin);
  const palm=s.ellipsoid(hand,[.042,.026,.054],skin,14,8);
  palm.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),v3(hand).sub(v3(elbow)).normalize());
  s.ellipsoid([hand[0]+.032*side,hand[1]+.003,hand[2]+.016],[.021,.023,.028],skin);
  const [knee,ankle]=person.legs[i],thigh=[hip[0]+side*.088,hip[1]-.04,hip[2]];
  sculpt(s,thigh,knee,[[.101,.092],[.101,.101],[.092,.092],[.079,.084],[.071,.075]],trousers,.087);
  s.ellipsoid(knee,[.069,.067,.068],trousers,14,10);
  const cuff=average(knee,ankle);
  sculpt(s,knee,cuff,[[.066,.068],[.074,.068],[.07,.071],[.06,.058],[.063,.053]],trousers,.095);
  sculpt(s,cuff,ankle,[[.052,.053],[.058,.049,.005],[.05,.043,.009],[.036,.034],[.028,.029]],skin);
  const foot=[ankle[0],ankle[1]-.032,ankle[2]+.065];
  s.ellipsoid(foot,[.045,.035,.103],skin,14,8);
  if(person.hat){
   s.ellipsoid([foot[0],foot[1]-.028,foot[2]+.014],[.055,.018,.118],m.hemp,14,8);
   s.rope([[foot[0]-.042,foot[1]-.008,foot[2]+.016],[foot[0],foot[1]+.035,foot[2]+.05],[foot[0]+.042,foot[1]-.01,foot[2]+.016]],.01,m.hemp,10);
  }
 }
 return {group,s};
}

const standing=(stance=.22,stagger=.16)=>[
 [[-stance,.5,stagger*.2],[-stance,.062,-stagger]],
 [[stance,.49,.05],[stance,.063,stagger]],
];
const bending=[
 [[-.22,.46,.2],[-.24,.064,.045]],
 [[.19,.43,-.12],[.23,.064,-.24]],
];
const kneeling=[
 [[-.184,.13,.13],[-.25,.073,-.30]],
 [[.174,.47,.23],[.17,.073,.44]],
];
const upright=[[0,.85,.02],[0,1.36,.02],[0,1.58,.075]];
const bent=[[0,.78,-.05],[0,1.19,.21],[0,1.39,.34]];
const kneel=[[0,.44,-.06],[0,.89,.135],[0,1.08,.27]];
const ground=(x,z)=>[x,bankHeight(x,z),z];

export function buildCraftsmen(root,m,assets){
 const attach=(id,options)=>assets[id]?placeCitongAsset(root,assets[id],options):null;
 const point=(actor,anchor)=>actor.localToWorld(new T.Vector3(...anchor)).toArray();
 const shared=model(root);
 if(!attach('upperSawyer',{name:'坑锯 · 上锯手',at:upperSawyer.grip,size:1.75,anchor:[.013,.5965,.297],floor:upperSawyer.at[1]}))
  posePerson(root,m,{job:'坑锯 · 上锯手',at:upperSawyer.at,facing:upperSawyer.facing,clothes:0,hat:true,
  torso:[[0,.72,-.11],[0,1.095,.13],[0,1.31,.25]],headTilt:.17,
  arms:[[[-.31,.875,.29],upperSawyer.hands[0]],[[.32,.84,.32],upperSawyer.hands[1]]],
  legs:standing(.125,.26)});
 if(!attach('lowerSawyer',{name:'坑锯 · 下锯手',at:lowerSawyer.grip,size:1.938,anchor:[-.004,1.0653,.0594],angles:[0,Math.PI+.20,0],floor:lowerSawyer.at[1]}))
  posePerson(root,m,{job:'坑锯 · 下锯手',at:lowerSawyer.at,facing:lowerSawyer.facing,clothes:2,
  torso:[[0,.84,-.02],[0,1.35,.02],[0,1.57,.08]],headTilt:-.16,
  arms:[[[-.32,1.55,.24],lowerSawyer.hands[0]],[[.32,1.52,.25],lowerSawyer.hands[1]]],
  legs:standing(.27)});
 if(assets.frontCarrier&&assets.rearCarrier){
  const shoulders=[['frontCarrier',-14.55,1.80,[-.16,.228,.10]],['rearCarrier',-17.83,1.77,[-.135,.736,.048]]];
  const [front,rear]=shoulders.map(([id,z,size,anchor])=>{
   const at=[7.15,0,z],floor=bankHeight(7.31,z-.12)-.012;
   const actor=attach(id,{name:id==='frontCarrier'?'肩抬杉木 · 前领':'肩抬杉木 · 后随',at,size,anchor,floor});
   const p=point(actor,anchor);p[1]+=.098;
   return p;
  });
  const along=(front[1]-rear[1])/(front[2]-rear[2]);
  shared.rod([rear[0],rear[1]-along*.69,rear[2]-.69],[front[0],front[1]+along*.76,front[2]+.76],.10,.102,m.fresh,14);
 }else{
  const loadA=ground(5.45,-15.62),loadB=ground(8.87,-15.62);
  for(const [at,clothes] of [[loadA,1],[loadB,4]]){
   posePerson(root,m,{job:'两人肩抬杉木',at,facing:0,clothes,hat:clothes===1,torso:upright,headTilt:.08,
    arms:[[[-.319,1.2,.17],[-.3,1.48,.14]],[[.31,.92,.22],[.38,.84,.4]]],legs:standing(.135,.23)});
  }
  shared.rod([loadA[0]-.84,loadA[1]+1.44,loadA[2]+.11],[loadB[0]+.74,loadB[1]+1.44,loadB[2]+.11],.121,.128,m.fresh,14);
 }
 const seam=caulkingPoint(-11.56),stagePosition=[seam[0]+.77,3.30,seam[2]+.16];
 const seamY=seam[1]-stagePosition[1];
 const chisel=[.2296,.6853,.1773],mallet=[.1895,.8067,.1437];
 const caulker=attach('caulker',{name:'艌缝 · 将麻纤维塞入接缝',at:[seam[0]+.28,0,seam[2]+.02],size:1.20,
  anchor:chisel,floor:stagePosition[1],angles:[0,-Math.PI/2,0]});
 let actor;
 if(caulker){
  const grip=point(caulker,chisel),swing=point(caulker,mallet);
  shared.beam([grip[0]+.023,grip[1]+.012,grip[2]],seam,.028,.026,m.iron);
  shared.rod([swing[0]+.08,swing[1]+.009,swing[2]-.016],[swing[0]-.12,swing[1]-.027,swing[2]+.02],.018,.016,m.dark);
  shared.beam([swing[0]-.12,swing[1]-.047,swing[2]-.045],[swing[0]-.12,swing[1]-.003,swing[2]+.082],.053,.056,m.aged);
 }else{
  actor=posePerson(root,m,{job:'艌缝 · 将麻纤维塞入接缝',at:stagePosition,facing:-Math.PI/2,
  clothes:3,torso:kneel,headTilt:.10,legs:kneeling,
  arms:[[[-.237,.71,.33],[-.19,seamY+.12,.58]],[[.254,.90,.31],[.01,seamY+.38,.53]]]});
  actor.s.beam([-.22,seamY+.142,.526],[-.16,seamY,.777],.026,.026,m.iron);
  actor.s.rod([.01,seamY+.34,.50],[-.105,seamY+.285,.477],.021,.018,m.dark);
  actor.s.beam([-.14,seamY+.30,.423],[-.143,seamY+.262,.54],.071,.065,m.aged);
 }
 const layoutGrip=[.1021,.6339,.408],floor=bankHeight(-8.16,-30.78);
 const layout=attach('layout',{name:'用墨线与曲尺放样',at:[-8.31,0,-31.56],size:1.61,anchor:layoutGrip,floor,angles:[0,Math.PI,0]});
 if(layout){
  const board=bankHeight(-8,-31.7)+.975;
  shared.beam([-8.48,board,-31.61],[-8.10,board,-31.61],.025,.038,m.dark);
  shared.beam([-8.48,board,-31.61],[-8.48,board,-31.84],.025,.038,m.dark);
  shared.rope([point(layout,[-.1024,.6963,.3315]),[-8.03,board+.02,-31.5],[-8.45,board,-31.65]],.004,m.black,12);
 }else{
  actor=posePerson(root,m,{job:'用墨线与曲尺放样',at:ground(-8.18,-30.85),facing:Math.PI,clothes:0,
  torso:bent,headTilt:.23,legs:bending,
  arms:[[[-.257,1.02,.37],[-.38,1.04,.62]],[[.23,1.04,.36],[.22,1.075,.64]]]});
  actor.s.beam([-.42,1.025,.61],[-.035,1.025,.61],.024,.043,m.dark);
  actor.s.beam([-.42,1.025,.61],[-.42,1.025,.81],.024,.04,m.dark);
  actor.s.rope([[.21,1.073,.64],[.12,1.025,.72],[-.20,1.025,.85]],.004,m.black,12);
 }
 const smith=assets.smith;
 if(smith){
  smith.name='掌锻 · 铁砧前理料';
  const bounds=new T.Box3().setFromObject(smith);
  const centre=bounds.getCenter(new T.Vector3());
  const scale=1.79/(bounds.max.y-bounds.min.y);
  const stance=new T.Group();
  stance.name='锻工 · 船钉锻打';
  stance.rotation.y=Math.PI*.61;
  smith.scale.setScalar(scale);
  smith.position.set(-centre.x*scale,-bounds.min.y*scale,-centre.z*scale);
  smith.traverse(node=>{
   if(!node.isMesh)return;
   node.castShadow=true;node.receiveShadow=true;
  });
  stance.add(smith);
  stance.userData.importedCitong=true;
  const x=-24,z=-31.1;
  // Match the bankside slope under the supplied model's two planted soles.
  const soles=[[-.1475,.0053,-.2027],[.1246,.0109,.2769]].map(([sx,sy,sz])=>{
   const point=new T.Vector3(sx-centre.x,sy-bounds.min.y,sz-centre.z).multiplyScalar(scale);
   return point.applyEuler(stance.rotation);
  });
  const footSpan=soles[1].clone().sub(soles[0]);
  const leftBank=bankHeight(x+soles[0].x,z+soles[0].z),rightBank=bankHeight(x+soles[1].x,z+soles[1].z);
  const slope=(rightBank-leftBank-footSpan.y)/Math.hypot(footSpan.x,footSpan.z);
  const axis=new T.Vector3(-footSpan.z,0,footSpan.x).normalize();
  const tilt=new T.Quaternion().setFromAxisAngle(axis,Math.atan(slope));
  stance.quaternion.premultiply(tilt);
  const foot=soles[0].applyQuaternion(tilt);
  stance.position.set(x,bankHeight(x+foot.x,z+foot.z)-foot.y-.012,z);
  attachCitongDistanceMesh(smith,smith);
  root.add(stance);
 }else{
  const at=ground(-23.59,-30.55);
  const gripHeight=3.60-at[1];
  actor=posePerson(root,m,{job:'掌锻 · 铁砧前理料',at,facing:Math.PI,
   clothes:4,torso:bent,headTilt:.23,legs:bending,
   arms:[[[-.35,gripHeight+.06,.37],[-.174,gripHeight,.56]],[[.29,1.14,.21],[.237,1.42,.40]]]});
  actor.s.beam([-.178,gripHeight,.56],[-.052,gripHeight-.026,.72],.026,.034,m.iron);
  actor.s.beam([.24,1.41,.4],[.12,1.58,.57],.035,.041,m.aged);
  actor.s.beam([.034,1.594,.57],[.193,1.57,.55],.073,.091,m.iron);
 }
 if(!attach('bellows',{name:'鼓风 · 扳动皮囊',at:[-19.89,0,-32.26],size:1.74,anchor:[.013,.600,.294],
  angles:[0,Math.PI,0],floor:bankHeight(-19.86,-31.81)-.013}))
  posePerson(root,m,{job:'鼓风 · 扳动皮囊',at:ground(-19.82,-31.75),facing:Math.PI,clothes:2,
  torso:bent,headTilt:.19,legs:standing(.18,.16),
  arms:[[[-.30,.9,.19],[-.07,1.08,.53]],[[.28,.97,.25],[.07,1.08,.53]]]});
 return 8;
}
