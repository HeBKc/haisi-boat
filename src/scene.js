import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { halfWidth, bottomAt, bayCenter, cargoPosition, PARAMS } from './physics.js';
const woodColors=[0x9b6948,0xae7d55,0x986343,0xb1845b,0x9e7150,0xbc8e62,0xa97650,0xb88960];
export class BoatScene {
 constructor(container,onSelect){
  this.container=container;this.onSelect=onSelect;this.view='whole';this.groups={};this.pickables=[];this.cargoMeshes=[];this.waterMeshes=[];this.mode='exhibit';this.targetDraft=1.0;this.targetRoll=0;this.targetTrim=0;
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#e7eeeb');this.scene.fog=new THREE.Fog('#e7eeeb',65,130);
  this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.35;container.appendChild(this.renderer.domElement);
  this.camera=new THREE.PerspectiveCamera(37,1,0.1,200);this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.enableDamping=true;this.controls.minDistance=18;this.controls.maxDistance=65;this.controls.maxPolarAngle=Math.PI*0.48;this.controls.target.set(0,3,0);this.controls.enablePan=false;this.resetCamera();
  this.scene.add(new THREE.HemisphereLight(0xfbf6e9,0x687c75,3));const sun=new THREE.DirectionalLight(0xffefd9,3.3);sun.position.set(-18,35,22);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28});sun.shadow.bias=-0.001;this.scene.add(sun);
  const seaMat=new THREE.MeshStandardMaterial({color:0x719b97,roughness:0.5,metalness:0.08,transparent:true,opacity:0.64,depthWrite:false});this.sea=new THREE.Mesh(new THREE.CircleGeometry(25,100),seaMat);this.sea.rotation.x=-Math.PI/2;this.sea.position.y=-0.02;this.sea.receiveShadow=true;this.scene.add(this.sea);
  const grid=new THREE.GridHelper(80,40,0xa6b8b2,0xcbd5cf);grid.position.y=-3.45;grid.material.transparent=true;grid.material.opacity=0.30;this.scene.add(grid);
  this.ripples=[];for(let i=0;i<4;i++){const ring=new THREE.Mesh(new THREE.RingGeometry(15+i*2.8,15.025+i*2.8,100),new THREE.MeshBasicMaterial({color:0xb8d1cb,transparent:true,opacity:0.5,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=0.015;ring.scale.set(1,0.62,1);this.scene.add(ring);this.ripples.push(ring);}
  this.boat=new THREE.Group();this.scene.add(this.boat);for(const id of ['keel','ribs','hull','bulkheads','rigging']){const g=new THREE.Group();this.groups[id]=g;this.boat.add(g);}
  this.makeHull();this.makeSkeleton();this.makeBulkheads();this.makeRigging();this.cargoGroup=new THREE.Group();this.boat.add(this.cargoGroup);this.floodGroup=new THREE.Group();this.boat.add(this.floodGroup);
  this.cg=new THREE.Mesh(new THREE.SphereGeometry(0.22,16,12),new THREE.MeshBasicMaterial({color:0xda704a}));this.cg.visible=false;this.boat.add(this.cg);
  this.damageMarker=new THREE.Mesh(new THREE.TorusGeometry(0.5,0.10,10,24),new THREE.MeshBasicMaterial({color:0xe76b45}));this.damageMarker.visible=false;this.boat.add(this.damageMarker);
  this.raycaster=new THREE.Raycaster();this.pointer=new THREE.Vector2();let down;
  this.renderer.domElement.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};});
  this.renderer.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)return;const b=container.getBoundingClientRect();this.pointer.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);this.raycaster.setFromCamera(this.pointer,this.camera);const hits=this.raycaster.intersectObjects([...this.pickables,...this.cargoMeshes],false).filter(h=>{let o=h.object;while(o){if(!o.visible)return false;o=o.parent;}return true;});if(hits[0])this.onSelect(hits[0].object.userData);});
  this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(container);this.resize();this.clock=new THREE.Clock();this.frame=0;this.animate();
 }
 material(color,extra={}){return new THREE.MeshStandardMaterial({color,roughness:0.83,...extra});}
 add(mesh,id){mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData={part:id};this.groups[id].add(mesh);this.pickables.push(mesh);return mesh;}
 tube(points,radius,mat,id){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));return this.add(new THREE.Mesh(new THREE.TubeGeometry(curve,Math.max(16,points.length*3),radius,6,false),mat),id);}
 makeHull(){
  this.plankSides=[];
  for(const side of [-1,1])for(let j=0;j<10;j++){
   const verts=[],idx=[];
   for(let i=0;i<=56;i++){const x=-12+24*i/56;for(const k of [0,1]){const y=PARAMS.depth*(j+k*0.96)/10,z=side*halfWidth(x)*(.04+.96*Math.pow(y/PARAMS.depth,.62));verts.push(x,y,z);}}
   for(let i=0;i<56;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
   const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setIndex(idx);geo.computeVertexNormals();const m=this.add(new THREE.Mesh(geo,this.material(woodColors[j%woodColors.length],{side:THREE.DoubleSide})),'hull');m.userData.side=side;this.plankSides.push(m);
  }
  for(const side of [-1,1]){
   const pts=Array.from({length:30},(_,i)=>{const x=-12+24*i/29;return [x,3.47,side*halfWidth(x)];});const rail=this.tube(pts,.12,this.material(0x574b36),'hull');rail.userData.side=side;this.plankSides.push(rail);
   this.tube(Array.from({length:30},(_,i)=>{const x=-12+24*i/29;return [x,2.9,side*halfWidth(x)*.91];}),.055,this.material(0x5e4f38),'hull');
  }
  const rudder=this.add(new THREE.Mesh(new THREE.BoxGeometry(.32,3.0,1.8),this.material(0x5a4937)),'hull');rudder.position.set(-12.4,1.2,0);
  // Small fore and aft platforms leave the teaching compartments open to view.
  for(const x of [-10.3,10.3])for(let i=0;i<8;i++){const xx=x+(i-3.5)*.25;const m=this.add(new THREE.Mesh(new THREE.BoxGeometry(.23,.12,halfWidth(xx)*1.85),this.material(woodColors[i])),'hull');m.position.set(xx,3.35,0);}
 }
 makeSkeleton(){
  this.tube([[-12,0.4,0],[-10,0.1,0],[0,0,0],[10,.1,0],[12,.4,0]],.20,this.material(0x5f4835),'keel');
  for(let x=-10.5;x<=10.5;x+=1.5){const w=halfWidth(x);const pts=[];for(let i=0;i<=20;i++){const z=-w+2*w*i/20,y=PARAMS.depth*Math.pow(Math.max(0,(Math.abs(z)/w-.04)/.96),1/.62);pts.push([x,y+.12,z*.975]);}this.tube(pts,.105,this.material(0xd3ac7b),'ribs');}
  for(const z of [-.45,.45])this.tube([[-10,.38,z],[0,.24,z],[10,.38,z]],.09,this.material(0x8e694b),'keel');
 }
 makeBulkheads(){this.wallMeshes=[];for(let b=0;b<5;b++){const x=-8+b*4,w=halfWidth(x)*.97,shape=new THREE.Shape();shape.moveTo(-w,3.3);for(let k=0;k<=24;k++){const z=-w+2*w*k/24,y=PARAMS.depth*Math.pow(Math.max(0,(Math.abs(z)/halfWidth(x)-.04)/.96),1/.62);shape.lineTo(z,y+.08);}shape.lineTo(w,3.3);shape.closePath();const g=new THREE.ExtrudeGeometry(shape,{depth:.13,bevelEnabled:false});const m=new THREE.Mesh(g,this.material(0x547d6b,{side:THREE.DoubleSide}));m.rotation.y=Math.PI/2;m.position.x=x;this.add(m,'bulkheads');this.wallMeshes.push(m);}}
 makeRigging(){
  const mastMat=this.material(0x604c36),ropeMat=this.material(0x6b6754);
  for(const [mx,height,width] of [[-4.7,10,7.3],[5.2,7.7,5.7]]){
   const mast=this.add(new THREE.Mesh(new THREE.CylinderGeometry(.1,.17,height,10),mastMat),'rigging');mast.position.set(mx,3.3+height/2,0);
   const verts=[],uv=[],idx=[],rows=9,cols=15;
   for(let j=0;j<=rows;j++){const v=j/rows,w=width*(1-.42*v);for(let i=0;i<=cols;i++){const u=i/cols;verts.push(mx+u*w-.25,4.1+v*(height-1.2),Math.sin(u*Math.PI)*(.5+v*.25));uv.push(u,v);}}
   for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const a=j*(cols+1)+i;idx.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1);}
   const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();this.add(new THREE.Mesh(geo,this.material(0xe6d4a7,{side:THREE.DoubleSide})),'rigging');
   for(let j=0;j<=7;j++){const v=j/7,w=width*(1-.42*v);this.tube(Array.from({length:8},(_,i)=>{const u=i/7;return [mx+u*w-.25,4.1+v*(height-1.2),Math.sin(u*Math.PI)*(.5+v*.25)+.025];}),.035,mastMat,'rigging');}
   for(const z of [-2.1,2.1])this.tube([[mx,3.3+height,0],[mx-3,3.5,z]],.024,ropeMat,'rigging');
  }
  // A pennant is a schematic indication of the bow, not a historical detail.
  this.tube([[11.5,3.3,0],[11.5,5,0]],.035,mastMat,'rigging');const flag=new THREE.Mesh(new THREE.PlaneGeometry(.85,.35),this.material(0xaa4f34,{side:THREE.DoubleSide}));flag.position.set(11.92,4.8,0);this.add(flag,'rigging');
 }
 updateConfig(config){
  this.config=config;for(let i=0;i<5;i++){const installed=this.built?.includes('bulkheads')??true;this.wallMeshes[i].material.color.set(config.walls[i]?0x547d6b:0xb8b6a2);this.wallMeshes[i].material.transparent=!installed||!config.walls[i];this.wallMeshes[i].material.opacity=installed?(config.walls[i]?1:.16):.1;}
  while(this.cargoGroup.children.length){const c=this.cargoGroup.children[0];c.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});this.cargoGroup.remove(c);}this.cargoMeshes=[];
  for(const c of config.cargo){const p=cargoPosition(c,config.cargo);const m=new THREE.Mesh(new THREE.BoxGeometry(1.15,1,1.05),this.material(c.type==='spice'?0x7c8b64:0xc88d59));m.position.set(p.x,p.y,p.z);m.castShadow=true;m.userData={cargo:c.id};this.cargoGroup.add(m);this.cargoMeshes.push(m);
   const edge=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry),new THREE.LineBasicMaterial({color:0x5b4936,transparent:true,opacity:.45}));m.add(edge);
   const band=new THREE.Mesh(new THREE.BoxGeometry(1.17,.06,1.07),this.material(0xeee0bd));band.position.y=.22;m.add(band);
  }
  this.damageMarker.position.set(bayCenter(config.damageBay),1,-halfWidth(bayCenter(config.damageBay))*.75);
 }
 updateState(state,{test=false,damage=false}={}){
  this.targetDraft=test?state.draft:0.9;this.targetRoll=test?state.roll:0;this.targetTrim=test?state.trim:0;this.cg.visible=test;this.cg.position.set(state.cg.x,state.cg.y,state.cg.z);this.damageMarker.visible=damage;
  while(this.floodGroup.children.length){const m=this.floodGroup.children[0];m.geometry.dispose();m.material.dispose();this.floodGroup.remove(m);}
  for(let b=0;b<6;b++)if(state.water[b]>.005){
   const level=state.levels[b],vertices=[],indices=[],nx=14,x0=-12+b*4;
   const surface=(x,z)=>Math.min(3.39,level+Math.tan(state.roll)*z+Math.tan(state.trim)*x);
   const wet=(x,z)=>surface(x,z)>=bottomAt(x,z);
   let previous=null;
   for(let i=0;i<=nx;i++){
    const x=x0+.025+(3.95*i/nx),w=halfWidth(x)*.995;let left=null,right=null;
    for(let j=0;j<=64;j++){const z=-w+2*w*j/64;if(wet(x,z)){if(left===null)left=z;right=z;}}
    if(left===null){previous=null;continue;}
    let lo=Math.max(-w,left-2*w/64),hi=left;for(let k=0;k<12;k++){const mid=(lo+hi)/2;if(wet(x,mid))hi=mid;else lo=mid;}left=hi;
    lo=right;hi=Math.min(w,right+2*w/64);for(let k=0;k<12;k++){const mid=(lo+hi)/2;if(wet(x,mid))lo=mid;else hi=mid;}right=lo;
    const a=vertices.length/3;vertices.push(x,surface(x,left)+.015,left,x,surface(x,right)+.015,right);
    if(previous!==null)indices.push(previous,previous+1,a,previous+1,a+1,a);previous=a;
   }
   const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();const water=new THREE.Mesh(geo,this.material(0x3b9da5,{transparent:true,opacity:.85,side:THREE.DoubleSide,depthWrite:false}));this.floodGroup.add(water);
  }
 }
 setView(view){this.view=view;for(const m of this.plankSides)m.visible=!(view==='cutaway'&&m.userData.side===1);this.groups.rigging.visible=view==='whole';this.controls.target.set(0,view==='whole'?3:1,0);if(view==='exploded'){this.camera.position.set(24,23,29);}else if(view==='cutaway'){this.camera.position.set(20,24,31);}this.controls.update();}
 setBuilt(built){this.built=built;for(const [id,g] of Object.entries(this.groups)){g.traverse(o=>{if(o.isMesh){o.material.transparent=!built.includes(id);o.material.opacity=built.includes(id)?1:.1;}});}this.cargoGroup.visible=built.includes('hull');if(this.config)this.updateConfigWalls();}
 updateConfigWalls(){this.wallMeshes.forEach((m,i)=>{const built=this.built?.includes('bulkheads')??true;m.material.opacity=built?(this.config.walls[i]?1:.16):.1;});}
 highlight(id){for(const m of this.pickables){if(m.material.emissive){m.material.emissive.set(m.userData.part===id?0x826330:0x000000);m.material.emissiveIntensity=m.userData.part===id?.15:0;}}}
 highlightCargo(id){for(const c of this.cargoMeshes){c.material.emissive.set(c.userData.cargo===id?0x7c410f:0);c.material.emissiveIntensity=.35;}}
 resetCamera(){this.camera.position.set(27,20,31);this.controls.target.set(0,3,0);this.controls.update();}
 resize(){const {width,height}=this.container.getBoundingClientRect();if(width<1||height<1)return;this.camera.aspect=width/height;this.camera.updateProjectionMatrix();this.renderer.setSize(width,height);}
 animate(){this.frame=requestAnimationFrame(()=>this.animate());const delta=Math.min(this.clock.getDelta(),.08);this.controls.update();const blend=1-Math.exp(-4*delta);this.boat.position.y+=(-this.targetDraft-this.boat.position.y)*blend;this.boat.rotation.x+=(this.targetRoll-this.boat.rotation.x)*blend;this.boat.rotation.z+=(-this.targetTrim-this.boat.rotation.z)*blend;
  for(const [id,g] of Object.entries(this.groups)){let y=0;if(this.view==='exploded')y={keel:-1.2,ribs:.4,hull:2.9,bulkheads:5.2,rigging:0}[id];g.position.y+=(y-g.position.y)*blend;}
  this.renderer.render(this.scene,this.camera);
 }
}
