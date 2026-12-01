import * as T from 'three';
import {buildCitongWater} from './citong-water.js';
import {applyRiverMist,citongSun} from './citong-atmosphere.js';
import {batchCitong,model} from './citong-geometry.js';
import {citongMaterials,applyTimberFinish} from './citong-materials.js';
import {buildBank,buildRiver} from './citong-river.js';
import {buildHull} from './citong-hulls.js';
import {buildDrydock,shed} from './citong-workshops.js';
import {citongSheds} from './citong-workshop-layout.js';
import {retainedWaterSurface} from './citong-drydock.js';

// Leave the editor and sea trial origin unchanged. Place the same north bank behind the work area.
const offsetZ=-42;

export function makeCitongBuildSite(world){
 const {scene,water,ambientOcclusion}=world;
 const parent=new T.Group();
 parent.name='刺桐港前 · 自由造船水域';
 scene.add(parent);
 const shore=new T.Group();
 shore.position.z=offsetZ;
 parent.add(shore);
 const mist={nightScene:water.shared.nightScene,time:water.shared.time,lightDirection:water.shared.lightDirection,
  mistColor:{value:new T.Color('#a7b0ae')},mistRiverOffset:{value:offsetZ}};
 const backdrop=buildCitongWater(parent,ambientOcclusion,mist,{offsetZ,reflect:false});
 const materials=citongMaterials(),s=model(shore);
 const poolMaterial=new T.MeshStandardMaterial({color:'#526259',roughness:.52});
 const addPool=(bed,level)=>{
  const surface=retainedWaterSurface(bed,level);
  if(!surface.getAttribute('position').count){surface.dispose();return;}
  surface.computeVertexNormals();
  s.mesh(surface,poolMaterial).castShadow=false;
 };
 buildBank(shore,materials,addPool,{detailed:false});
 buildDrydock(s,materials,addPool);
 buildHull(shore,materials,{detailed:false});
 for(const parts of Object.values(citongSheds))shed(s,materials,parts,false);
 const update=buildRiver(shore,materials,{detailed:false});
 batchCitong(shore,24);
 const used=new Set();
 shore.traverse(node=>{
  if(node.isMesh&&node.material?.isMeshStandardMaterial)used.add(node.material);
 });
 for(const material of used){
  applyRiverMist(material,mist);
  if(material.userData.timberFinish)applyTimberFinish(material);
 }
 return {root:parent,sky:backdrop.sky,river:backdrop.river,lightHeading:citongSun,mistColor:mist.mistColor.value,update};
}
