import * as T from 'three';

export const v3=point=>new T.Vector3(...point);
export const between=(a,b,t)=>a+(b-a)*t;
export const randomSeed=seed=>()=>{
 seed=Math.imul(seed,1664525)+1013904223|0;
 return (seed>>>0)/4294967296;
};
const xAxis=new T.Vector3(1,0,0),yAxis=new T.Vector3(0,1,0);
export const slipways=[
 {x:-13.5,start:-27,end:6.3,width:2.22,cut:.78},
 {x:1.3,start:-23,end:9,width:2.18,cut:.69},
];
export const shorePools=[
 {x:-23,z:.4,rx:2.05,rz:.92,level:.105,depth:.073},
 {x:6.6,z:.9,rx:1.4,rz:.65,level:.18,depth:.063},
 {x:-43,z:1.55,rx:1.25,rz:.71,level:.071,depth:.056},
 {x:-3.8,z:2.75,rx:1.26,rz:.76,level:.065,depth:.049},
 {x:32,z:1.7,rx:1.42,rz:.94,level:.105,depth:.082},
];
export const dockPit={left:14,right:26,back:-17,front:7,bottom:-.8};
export const dockGate={center:20,hingeOffset:5.9,hingeZ:6.2,apexZ:6.91};
export const dockGateZ=x=>between(dockGate.apexZ,dockGate.hingeZ,
 Math.min(1,Math.abs(x-dockGate.center)/dockGate.hingeOffset));
export const slipwayGrade=(slip,z)=>(4.7-z)*.075-slip.cut;
const smoothstep=(a,b,value)=>{
 const t=Math.max(0,Math.min(1,(value-a)/(b-a)));
 return t*t*(3-2*t);
};
export const bankHeight=(x,z)=>{
 const slope=Math.min(4.1,(4.7-z)*.075);
 let y=slope+.075*Math.sin(x*.49+z*.81)+.065*Math.sin(x*.28-z*.41);
 for(const slip of slipways){
  const centre=Math.abs(x-slip.x);
  const width=1-smoothstep(slip.width-.35,slip.width+.85,centre);
  const length=smoothstep(slip.start-1.45,slip.start+.7,z)*(1-smoothstep(slip.end-.7,slip.end+1.9,z));
  // Dress the working strip to an even grade and leave low banks along it.
  const rut=.035*Math.pow(Math.cos((centre-1.3)*2.2),8);
  y+=(slipwayGrade(slip,z)-rut-y)*width*length;
 }
 const hingeDistance=Math.abs(Math.abs(x-dockGate.center)-dockGate.hingeOffset);
 const shoulder=1-smoothstep(.51,3.14,hingeDistance);
 const apron=smoothstep(.8,3.9,z)*(1-smoothstep(6.35,8.5,z));
 y+=.68*shoulder*apron;
 for(const {x:centerX,z:centerZ,rx,rz,level,depth} of shorePools){
  const u=(x-centerX)/rx,v=(z-centerZ)/rz;
  if(Math.abs(u)>=1||Math.abs(v)>=1)continue;
  const radius=Math.hypot(u,v),angle=Math.atan2(v,u);
  const rim=radius+radius*(.062*Math.sin(angle*3+centerX)+.055*Math.sin(angle*7));
  const bowl=1-smoothstep(.29,.91,rim);
  const low=level-depth*(.86+.11*Math.cos(u*9+v*4)+.08*Math.sin(v*11));
  y=between(y,low,bowl);
 }
 return y;
};

export function patch(rows,columns,point,uv=(u,v)=>[u,v],color=()=>1){
 const positions=[],uvs=[],indices=[],colors=[];
 for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
  const u=col/columns,v=row/rows,location=point(u,v);
  positions.push(...location);uvs.push(...uv(u,v,location));
  const shade=color(u,v,location);
  colors.push(...(Array.isArray(shade)?shade:[shade,shade,shade]));
  if(row&&col){
   const d=row*(columns+1)+col,c=d-1,b=d-columns-1,a=b-1;
   indices.push(a,c,b,b,c,d);
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geometry.setIndex(indices);
 geometry.computeVertexNormals();
 return geometry;
}

function texturedBox([length,height,width],offset,corner,grain){
 if(grain===null&&!corner){
  const geometry=new T.BoxGeometry(length,height,width);
  const uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++){
   const face=Math.floor(i/4);
   const along=face<2?width*.5:length/3.4,across=face===2||face===3?width:height;
   uv.setXY(i,offset+uv.getX(i)*along,offset*.71+uv.getY(i)*across*.9);
  }
  return geometry;
 }
 const half=[length*.5,height*.5,width*.5];
 const radius=Math.min(corner,...half.map(size=>size*.28));
 const segments=radius?3:1;
 const geometry=new T.BoxGeometry(length,height,width,segments,segments,segments);
 const {position,normal,uv}=geometry.attributes;
 const grainAxis=grain??half.indexOf(Math.max(...half));
 const inner=new T.Vector3(...half.map(size=>size-radius));
 const lower=inner.clone().negate();
 const outer=new T.Vector3(),core=new T.Vector3(),delta=new T.Vector3();
 const faceVertices=(segments+1)**2;
 for(let i=0;i<position.count;i++){
  outer.fromBufferAttribute(position,i);
  if(radius){
   for(let axis=0;axis<3;axis++){
    const value=outer.getComponent(axis);
    if(Math.abs(value)<half[axis]*.5)outer.setComponent(axis,Math.sign(value)*inner.getComponent(axis));
   }
   core.copy(outer).clamp(lower,inner);
   delta.subVectors(outer,core).normalize();
   normal.setXYZ(i,delta.x,delta.y,delta.z);
   core.addScaledVector(delta,radius);
   position.setXYZ(i,core.x,core.y,core.z);
  }
  const faceAxis=Math.floor(i/faceVertices/2);
  if(grain===null){
   const u=outer.getComponent((faceAxis+1)%3),v=outer.getComponent((faceAxis+2)%3);
   uv.setXY(i,offset+u*3.1,offset*.71+v*3.1);
   continue;
  }
  const end=faceAxis===grainAxis;
  const uAxis=end?(faceAxis+1)%3:grainAxis;
  const vAxis=3-faceAxis-uAxis;
  uv.setXY(i,offset+outer.getComponent(uAxis)*(end?1.52:.32),offset*.71+outer.getComponent(vAxis)*1.52);
 }
 return geometry;
}

export function model(parent,random=randomSeed(27183)){
 function mesh(geometry,material,position=[0,0,0],rotation=null){
  const piece=new T.Mesh(geometry,material);
  piece.position.set(...position);
  if(rotation)piece.rotation.set(...rotation);
  piece.castShadow=true;piece.receiveShadow=true;
  parent.add(piece);
  return piece;
 }
 function box(size,point,material,rotation=null,corner=0){
  const grain=material.userData.timberFinish?undefined:null;
  return mesh(texturedBox(size,random()*6,corner,grain),material,point,rotation);
 }
 function rod(a,b,radiusA,radiusB,material,sides=9){
  const A=v3(a),B=v3(b),delta=B.clone().sub(A),length=delta.length();
  const geometry=new T.CylinderGeometry(radiusB,radiusA,length,sides);
  const uv=geometry.attributes.uv;
  if(material.vertexColors&&material.map){
   const sideCount=(sides+1)*2;
   for(let i=0;i<sideCount;i++)uv.setXY(i,uv.getY(i)*length/3,uv.getX(i)*.78);
  }
  const object=mesh(geometry,material,A.add(B).multiplyScalar(.5).toArray());
  object.quaternion.setFromUnitVectors(yAxis,delta.normalize());
  return object;
 }
 function beam(a,b,height,width,material){
  const A=v3(a),B=v3(b),delta=B.clone().sub(A);
  const size=[delta.length(),height,width];
  const geometry=texturedBox(size,random()*6,0,material.userData.timberFinish?0:null);
  const piece=mesh(geometry,material,A.add(B).multiplyScalar(.5).toArray());
  piece.quaternion.setFromUnitVectors(xAxis,delta.normalize());
  return piece;
 }
 function rope(points,radius,material,segments=24){
  const curve=new T.CatmullRomCurve3(points.map(v3));
  const geometry=new T.TubeGeometry(curve,segments,radius,6);
  const uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*curve.getLength()*4);
  return mesh(geometry,material);
 }
 function ellipsoid(point,size,material,sides=12,rows=8){
  const geometry=new T.SphereGeometry(1,sides,rows);
  geometry.scale(...size);
  return mesh(geometry,material,point);
 }
 function lathe(point,profile,material,sides=18){
  return mesh(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),sides),material,point);
 }
 return {mesh,box,rod,beam,rope,ellipsoid,lathe,random};
}

// Bake static models into batches and retain original scene landmarks separately.
export function batchCitong(root,sectorSize=0){
 root.updateMatrixWorld(true);
 const rootInverse=root.matrixWorld.clone().invert(),groups=new Map();
 root.traverse(node=>{
  if(!node.isMesh||node.isInstancedMesh||node.userData.dynamic||node.userData.citongLOD||Array.isArray(node.material))return;
  const key=[node.material.id,node.castShadow,node.receiveShadow].join('/');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(node);
 });
 const triangleCount=node=>(node.geometry.index?.count??node.geometry.attributes.position.count)/3;
 const bounds=new T.Box3(),centre=new T.Vector3(),extent=new T.Vector3();
 const batches=[];
 for(const nodes of groups.values()){
  // Keep small material groups together to avoid increasing draw calls.
  if(!sectorSize||nodes.reduce((total,node)=>total+triangleCount(node),0)<18000){
   batches.push(nodes);
   continue;
  }
  const sectors=new Map();
  for(const node of nodes){
   const geometry=node.geometry;
   if(!geometry.boundingBox)geometry.computeBoundingBox();
   bounds.copy(geometry.boundingBox).applyMatrix4(node.matrixWorld);
   bounds.getCenter(centre);
   bounds.getSize(extent);
   const broad=Math.max(extent.x,extent.z)>sectorSize*1.7;
   if(broad&&triangleCount(node)>6000)continue;
   const key=broad?'broad':`${Math.floor(centre.x/sectorSize)}/${Math.floor(centre.z/sectorSize)}`;
   if(!sectors.has(key))sectors.set(key,[]);
   sectors.get(key).push(node);
  }
  const sparse=[];
  for(const bin of sectors.values()){
   if(bin.reduce((total,node)=>total+triangleCount(node),0)>=2500)batches.push(bin);
   else sparse.push(...bin);
  }
  if(sparse.length)batches.push(sparse);
 }
 const point=new T.Vector3(),normal=new T.Vector3();
 for(const nodes of batches){
  if(nodes.length<2)continue;
  const positions=[],normals=[],uvs=[],colors=[],indices=[];
  for(const node of nodes){
   const source=node.geometry,matrix=rootInverse.clone().multiply(node.matrixWorld);
   const normalMatrix=new T.Matrix3().getNormalMatrix(matrix),base=positions.length/3;
   const {position,normal:normalAttr,uv,color}=source.attributes;
   for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position,i).applyMatrix4(matrix);
    normal.fromBufferAttribute(normalAttr,i).applyMatrix3(normalMatrix).normalize();
    positions.push(point.x,point.y,point.z);normals.push(normal.x,normal.y,normal.z);
    uvs.push(uv?.getX(i)??0,uv?.getY(i)??0);
    colors.push(color?.getX(i)??1,color?.getY(i)??1,color?.getZ(i)??1);
   }
   const count=source.index?.count??position.count;
   for(let i=0;i<count;i++)indices.push(base+(source.index?.getX(i)??i));
   node.removeFromParent();
   source.dispose();
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const original=nodes[0],mesh=new T.Mesh(geometry,original.material);
  mesh.userData.citongBatch=true;
  mesh.castShadow=original.castShadow;mesh.receiveShadow=original.receiveShadow;
  root.add(mesh);
 }
}
