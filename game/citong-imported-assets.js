import * as T from 'three';
import {GLTFLoader} from '../vendor/GLTFLoader.js';

const filenames={
 upperSawyer:'sawyer-upper',lowerSawyer:'sawyer-lower',
 frontCarrier:'timber-carrier-front',rearCarrier:'timber-carrier-rear',
 caulker:'caulker',layout:'layout-worker',bellows:'bellows-worker',smith:'forge-smith',
 shrine:'yard-shrine',winch:'tool-winch',ewer:'ceramic-ewer',bowl:'ceramic-bowl',plate:'ceramic-plate',
};
const distanceMeshes=new WeakMap();

export async function loadCitongAssets(){
 const loader=new GLTFLoader();
 const supported=Object.entries(filenames);
 const loaded=await Promise.allSettled(supported.map(([,name])=>
  loader.loadAsync(new URL(`./art/citong/${name}.glb`,import.meta.url).href)));
 return Object.fromEntries(loaded.flatMap((result,i)=>{
  if(result.status==='fulfilled'){
   const asset=result.value.scene;
   const proxy=asset.getObjectByName('citong-distance-mesh');
   if(proxy){proxy.removeFromParent();distanceMeshes.set(asset,proxy);}
   return [[supported[i][0],asset]];
  }
  console.warn(`刺桐港模型加载失败，已启用内置替代模型。${supported[i][1]}`,result.reason);
  return [];
 }));
}

export function attachCitongDistanceMesh(asset,model){
 const proxy=distanceMeshes.get(asset);
 if(!proxy)return;
 const detail=new T.Group();
 detail.add(...model.children);
 const lod=new T.LOD();
 lod.autoUpdate=false;
 lod.addLevel(detail,0);
 lod.addLevel(proxy.clone(true),16,.19);
 lod.traverse(node=>{
  if(node.isMesh){node.userData.citongLOD=true;node.castShadow=node.receiveShadow=true;}
 });
 model.add(lod);
}

// `anchor` uses the supplied GLB's coordinates after its authored node transforms.
export function placeCitongAsset(parent,asset,{name,at,size,axis='y',angles=[0,0,0],anchor,floor}){
 const group=new T.Group();
 group.name=name;
 group.userData.importedCitong=true;
 const model=asset.clone(true);
 model.traverse(node=>{if(node.isMesh)node.castShadow=node.receiveShadow=true;});
 group.add(model);
 group.rotation.set(...angles);
 const bounds=new T.Box3().setFromObject(group);
 const scale=size/bounds.getSize(new T.Vector3())[axis];
 const reference=anchor?new T.Vector3(...anchor).applyQuaternion(group.quaternion):bounds.getCenter(new T.Vector3());
 if(!anchor)reference.y=bounds.min.y;
 group.scale.setScalar(scale);
 group.position.set(at[0]-reference.x*scale,floor===undefined?at[1]-reference.y*scale:floor-bounds.min.y*scale,at[2]-reference.z*scale);
 attachCitongDistanceMesh(asset,model);
 parent.add(group);
 group.updateMatrixWorld(true);
 return group;
}
