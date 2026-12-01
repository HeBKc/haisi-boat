import {patchGeometry} from './patch-geometry.js';
import {loftDimensions} from './loft-stock.js';
import {defaultSail,interpolateSailRow,rigSailPoint} from './sail-geometry.js';
import * as T from 'three';
import {buildLantern} from './boat-lights.js';
import {section,wallSection,hullPoint,CATALOG} from './design.js';
import {hasTimberShape,timberGeometry} from './timber-geometry.js';
import {woodTexture,sailTexture} from './wood-texture.js';
export function materials(){
 const woodMap=woodTexture(),clothMap=sailTexture();
 const mat=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.86,...extra});
 const timber=(color,roughness=.86)=>mat(color,{map:woodMap,roughness,userData:{surfaceFamily:'timber'}});
 return {
  wood:timber('#aa8255',.76),dark:timber('#594434'),deck:timber('#ad905f',.82),
  teal:timber('#355f54'),red:timber('#6f3825'),rope:mat('#9e9578'),
  metal:mat('#4f5d59',{metalness:.72,roughness:.42}),
  brass:mat('#bc9b53',{metalness:.7,roughness:.3}),
  cloth:mat('#ead2a2',{map:clothMap,side:T.DoubleSide,roughness:1,userData:{surfaceFamily:'canvas'}}),
  stone:mat('#67716d'),window:mat('#1d3a3b',{metalness:.4,roughness:.28}),black:mat('#1c2525')
 };
}
export function mesh(geo,mat,parent,pos=[0,0,0],rot=null){const m=new T.Mesh(geo,mat);m.position.set(...pos);if(rot)m.rotation.set(...rot);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
export function box(parent,size,pos,mat){return mesh(new T.BoxGeometry(...size),mat,parent,pos);}
export function cylinder(parent,rt,rb,h,pos,mat,sides=12){return mesh(new T.CylinderGeometry(rt,rb,h,sides),mat,parent,pos);}
export function tube(parent,points,r,mat){return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),Math.max(8,points.length*2),r,5,false),mat,parent);}
function surface(vertices,indices,uv=null){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;}

function lashings(parent,lines,material){
 const positions=[],normals=[],uv=[],indices=[];
 for(const {points,radius} of lines){
  const curve=new T.CatmullRomCurve3(points.map(point=>new T.Vector3(...point)));
  const tube=new T.TubeGeometry(curve,Math.max(4,points.length*2),radius,5,false);
  const base=positions.length/3;
  positions.push(...tube.attributes.position.array);
  normals.push(...tube.attributes.normal.array);
  uv.push(...tube.attributes.uv.array);
  for(const index of tube.index.array)indices.push(base+index);
  tube.dispose();
 }
 if(!positions.length)return;
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geometry.setIndex(indices);
 return mesh(geometry,material,parent);
}

function buildSail(root,part,mats){
 const rig=part.rig||defaultSail();
 const {rows}=rig,face=rig.face??1;
 const cloth=mats.cloth.clone();
 cloth.color.set(part.color);
 const positions=[],indices=[],uv=[],colors=[],ribs=[],cords=[];
 const chordSteps=26,panelSteps=7;
 const height=rows.at(-1).y;
 const rowsOnCloth=[];
 const point=(row,u)=>rigSailPoint(rig,row,u);
 for(let i=0;i<rows.length-1;i++){
  for(let j=0;j<panelSteps;j++)rowsOnCloth.push({row:interpolateSailRow(rows[i],rows[i+1],j/panelSteps),bay:i,t:j/panelSteps});
 }
 rowsOnCloth.push({row:rows.at(-1),bay:rows.length-2,t:1});
 rowsOnCloth.forEach(({row,bay,t},j)=>{
  for(let i=0;i<=chordSteps;i++){
   const u=i/chordSteps,p=point(row,u);
   const between=Math.sin(Math.PI*t),edge=Math.sin(Math.PI*u);
   const fold=Math.sin(28*u+1.7*bay+3*t)+.45*Math.sin(47*u-1.4*bay-6*t);
   p[2]+=face*between*edge*(.036*fold+.08*edge)*Math.min(1,(row.leech-row.luff)/2);
   positions.push(...p);uv.push(u,row.y/height);
   const tone=.83+.13*edge+.053*between+.026*Math.sin(17*u+bay*.85);
   colors.push(tone,tone*.97,tone*.91);
   if(j>0&&i>0){const a=j*(chordSteps+1)+i,b=a-chordSteps-1;indices.push(b-1,b,a-1,b,a,a-1);}
  }
 });
 const fabric=surface(positions,indices,uv);
 fabric.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 cloth.vertexColors=true;
 mesh(fabric,cloth,root);
 for(const [i,row] of rows.entries()){
  const points=Array.from({length:15},(_,j)=>point(row,j/14));
  ribs.push({points:points.map(([x,y,z])=>[x,y,z+.026*face]),radius:i===rows.length-1?.048:i===0?.042:.023});
  for(const u of [.035,.32,.62,.965]){
   const [x,y,z]=point(row,u);
   cords.push({points:[[x-.023,y-.039,z-.005*face],[x-.017,y-.019,z+.050*face],
    [x+.018,y+.021,z+.054*face],[x+.023,y+.042,z-.004*face]],radius:.008});
  }
 }
 for(const end of [0,1])cords.push({points:rowsOnCloth.map(({row})=>point(row,end)),radius:.018});
 for(const u of [.18,.79])cords.push({points:rows.map(row=>{
  const p=point(row,u);p[2]+=.105*face;return p;
 }),radius:.010});
 if(rig.clearance){
  // The cloth is offset from the mast axis. Short parrels span the clearance.
  for(const row of rows.filter((_,i)=>i%2===0)){
   const [x,y,z]=point(row,0);
   cords.push({points:[[x,y,z],[x*.49,y+.042,z+.018],[.13,y+.018,z]],radius:.019});
  }
  const [x,y,z]=point(rows.at(-1),.68);
  cords.push({points:[[.09,y+.62,0],[x*.48,y+.34,z*.40],[x,y,z]],radius:.014});
 }
 lashings(root,ribs,mats.dark);
 lashings(root,cords,mats.rope);
}
export function buildHull(hull,mats){const root=new T.Group(),shell=new T.Group(),deck=new T.Group(),skeleton=new T.Group();root.add(shell,deck,skeleton);const n=80,rows=13,hues=['#78502f','#89613c','#957047','#815736','#96724a'];
 for(const side of [-1,1])for(let row=0;row<rows;row++){const v=[],idx=[],uv=[];for(let i=0;i<=n;i++){const x=(i/n-.5)*hull.length;for(const k of [0,1]){const p=hullPoint(hull,x,(row+k)/rows,side);v.push(...p);uv.push(i/n*3,k);}}for(let i=0;i<n;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}const mat=(row===11?mats.teal:row===8?mats.red:mats.wood).clone();if(row!==11&&row!==8)mat.color.set(hues[row%5]);mat.side=T.DoubleSide;const plank=mesh(surface(v,idx,uv),mat,shell);plank.userData.side=side;plank.userData.hull=true;}
 // Close the narrow ends and keel seam of the parameterized shell.
 for(const x of [-hull.length/2,hull.length/2]){
  const vertices=[],uv=[],indices=[];
  for(let row=0;row<=rows;row++){
   vertices.push(...hullPoint(hull,x,row/rows,-1),...hullPoint(hull,x,row/rows,1));
   uv.push(0,row/rows,1,row/rows);
   if(row){const a=row*2-2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  const material=mats.dark.clone();material.side=T.DoubleSide;
  mesh(surface(vertices,indices,uv),material,shell);
 }
 for(const side of [-1,1]){for(const t of [1,.93,.66]){const pts=Array.from({length:60},(_,i)=>hullPoint(hull,(i/59-.5)*hull.length,t,side));const rail=tube(shell,pts,t===1?.10:.035,t===1?mats.dark:mats.brass);rail.userData.side=side;rail.userData.hull=true;}
  for(let i=0;i<24;i++){const x=(i/23-.5)*hull.length,s=section(hull,x);const foot=hullPoint(hull,x,1,side);if(s.width<1)continue;cylinder(shell,.027,.035,.72,[foot[0],foot[1]+.36,foot[2]],mats.dark,6);}
  const rope=Array.from({length:90},(_,i)=>{const p=hullPoint(hull,(i/89-.5)*hull.length,1,side);p[1]+=.7-.06*Math.sin(i/89*24*Math.PI);return p;});const r=tube(shell,rope,.025,mats.rope);r.userData.side=side;
 }
 for(let stripe=0;stripe<22;stripe++){const v=[],idx=[],uv=[];for(let i=0;i<=n;i++){const x=(i/n-.5)*hull.length,s=section(hull,x);for(const k of [0,1]){v.push(x,s.sheer+.012,(stripe+k*.96-11)/11*s.width/2);uv.push(i/n*4,k);}}for(let i=0;i<n;i++){let a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}const mat=mats.deck.clone();mat.color.offsetHSL(0,0,(stripe%3-1)*.025);mesh(surface(v,idx,uv),mat,deck);}
 deck.visible=hull.deck;
 const keelPts=Array.from({length:70},(_,i)=>{const x=(i/69-.5)*hull.length;return [x,section(hull,x).keel,0];});tube(skeleton,keelPts,.19,mats.dark);
 for(let i=1;i<24;i++){const x=(i/24-.5)*hull.length,points=[];for(let j=13;j>=0;j--)points.push(hullPoint(hull,x,j/13,-.98));for(let j=0;j<=13;j++)points.push(hullPoint(hull,x,j/13,.98));tube(skeleton,points,.085,mats.deck);}
 // Repeated brass fastening details use a single draw call.
 const bolts=new T.InstancedMesh(new T.SphereGeometry(.022,5,4),mats.brass,24*10*2),dummy=new T.Object3D();let bi=0;for(const side of [-1,1])for(let i=0;i<24;i++)for(let j=0;j<10;j++){const p=hullPoint(hull,((i+.5)/24-.5)*hull.length,(j+.5)/10,side*1.002);dummy.position.set(...p);dummy.updateMatrix();bolts.setMatrixAt(bi++,dummy.matrix);}shell.add(bolts);
 root.userData={shell,deck,skeleton,hull:true};root.traverse(o=>{o.userData.hull=true;});return root;
}
export function buildPart(part,hull,m){const root=new T.Group(),t=CATALOG.find(t=>t.type===part.type),[w,h,d]=t.size;root.rotation.order='YZX';let wood=m.wood.clone();wood.color.set(part.color||'#885d39');
 if(hasTimberShape(part)||part.type==='patch'){const g=part.type==='patch'?patchGeometry(part,false):timberGeometry(part.wood.loft?loftDimensions(part.wood.loft):t.size,part.wood);mesh(surface(g.positions,g.indices,g.uv),wood,root);}
 else if(part.type==='sail')buildSail(root,part,m);
 else if(part.type==='float'){box(root,[w,h,d],[0,h/2,0],wood);for(let j=1;j<8;j++){const line=box(root,[.025,h+.015,d+.015],[-w/2+w*j/8,h/2,0],m.dark);}for(const x of [-w*.35,0,w*.35]){box(root,[.09,h+.05,d+.05],[x,h/2,0],m.metal);}for(const z of [-d/2,d/2])box(root,[w+.02,.09,.06],[0,h*.75,z],m.teal);}
 else if(part.type==='mast'){
  cylinder(root,w*.30,w*.50,h,[0,h/2,0],wood,16);
  cylinder(root,w*.56,w*.59,.16,[0,.09,0],m.dark);
  cylinder(root,w*.43,w*.44,.19,[0,h-.10,0],m.red);
  const turns=Array.from({length:38},(_,i)=>{
   const angle=i*6*Math.PI/37,r=w*.35;
   return [Math.cos(angle)*r,h-.39+i*.21/37,Math.sin(angle)*r];
  });
  lashings(root,[{points:turns,radius:.018}],m.rope);
 }
 else if(part.type==='bulkhead'){const x=part.position[0],s=wallSection(part,hull),shape=new T.Shape();shape.moveTo(-s.width*.49,s.sheer);for(let i=0;i<=30;i++){const t=-1+i/15,z=t*s.width*.49,y=s.keel+(s.sheer-s.keel)*Math.pow(Math.max(0,(Math.abs(t)-.035)/.965),1/s.flare);shape.lineTo(z,y);}shape.lineTo(s.width*.49,s.sheer);shape.closePath();const panel=mesh(new T.ExtrudeGeometry(shape,{depth:.14,bevelEnabled:false}),m.teal,root);panel.rotation.y=Math.PI/2;for(let j=-1;j<=1;j++)box(root,[.18,s.sheer-s.keel,.08],[.1,(s.sheer+s.keel)/2,j*s.width*.3],wood);}
 else if(part.type==='cabin'){box(root,[w,h*.8,d],[0,h*.4,0],wood);for(const side of [-1,1]){for(const x of [-.95,.95]){box(root,[.68,.8,.025],[x,1.25,side*(d/2+.015)],m.window);for(let j=-1;j<=1;j++){box(root,[.035,.86,.04],[x+j*.19,1.25,side*(d/2+.04)],m.deck);box(root,[.72,.035,.04],[x,1.25+j*.24,side*(d/2+.045)],m.deck);}}for(let x=-1.6;x<=1.6;x+=.4)box(root,[.07,h*.82,.08],[x,h*.41,side*(d/2+.01)],m.dark);}
  for(const side of [-1,1]){const roof=box(root,[w+1,.14,d*.62],[0,h-.12,side*d*.25],m.dark);roof.rotation.x=side*.22;}for(let x=-2;x<=2;x+=.16)tube(root,[[x,h+.08,0],[x,h-.12,d*.6]],.025,m.teal);box(root,[.8,1.45,.05],[w/2+.02,.75,0],m.dark).rotation.y=Math.PI/2;}
 else if(part.type==='cargo'){box(root,[w,h,d],[0,h/2,0],wood);for(const side of [-1,1]){for(const x of [-w*.35,w*.35])box(root,[.09,h+.04,d+.04],[x,h/2,0],m.deck);box(root,[w+.03,.08,.04],[0,.2,side*(d/2+.025)],m.dark);}const brace=box(root,[w*1.2,.08,.045],[0,h/2,d/2+.03],m.deck);brace.rotation.z=.6;}
 else if(part.type==='barrel'){cylinder(root,w*.41,w*.41,h,[0,h/2,0],wood,16);for(const y of [.1,.25,.88,1.05])cylinder(root,w*.435,w*.435,.045,[0,y,0],m.metal,16);cylinder(root,.34,.34,.035,[0,h+.01,0],m.deck,16);}
 else if(part.type==='rudder'){
  const blade=new T.Shape();
  blade.moveTo(-d*.37,.03);blade.lineTo(d*.36,0);blade.lineTo(d*.50,h*.15);
  blade.lineTo(d*.50,h*.59);blade.lineTo(d*.22,h*.69);blade.lineTo(.10,h*.75);
  blade.lineTo(-.10,h*.75);blade.lineTo(-d*.40,h*.55);blade.closePath();
  const bladeGeometry=new T.ExtrudeGeometry(blade,{depth:w*.64,bevelEnabled:false});
  bladeGeometry.translate(0,0,-w*.32);bladeGeometry.rotateY(-Math.PI/2);
  const uv=bladeGeometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/d,uv.getY(i)/h);
  mesh(bladeGeometry,wood,root);
  cylinder(root,w*.34,w*.42,h,[0,h/2,0],m.dark,12);
  for(const y of [h*.51,h*.7,h*.91])cylinder(root,w*.44,w*.44,.085,[0,y,0],m.metal,12);
 }
 else if(part.type==='ballast'){const rock=mesh(new T.DodecahedronGeometry(.8,0),m.stone,root,[0,h/2,0]);rock.scale.set(w/1.4,h/.9,d/1.2);}
 else if(part.type==='lantern'){buildLantern(root,wood);}
 else if(part.type==='pump'){cylinder(root,.18,.23,.8,[0,.4,0],m.metal);tube(root,[[0,.9,0],[.35,.9,0],[.4,.7,0]],.055,m.brass);box(root,[.6,.15,.6],[0,.08,0],wood);}
 else if(part.type==='engine'){cylinder(root,.25,.32,1,[0,.4,0],m.metal).rotation.z=Math.PI/2;for(let i=0;i<4;i++){const blade=box(root,[.08,.9,.15],[-.65,.4,0],m.brass);blade.rotation.x=i*Math.PI/2;}box(root,[.8,.2,.65],[0,.1,0],m.dark);}
 else box(root,t.size,[0,h/2,0],wood);
 root.position.set(...part.position);root.rotation.set(...part.rotation,'YZX');root.scale.set(...part.scale);root.userData.partId=part.id;root.traverse(o=>{o.userData.partId=part.id;});return root;
}
export function disposeGroup(root,sharedMaterials=[]){const shared=new Set(sharedMaterials),geometries=new Set(),materials=new Set();root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m&&!shared.has(m))materials.add(m);});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());root.removeFromParent();}
