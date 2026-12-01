import * as T from 'three';
import {sailTexture} from './wood-texture.js';

const reliefFragment=`
uniform sampler2D reliefMap;

vec2 reliefCoordinates(vec2 original){
  vec3 position=-vViewPosition;
  vec2 dx=dFdx(original),dy=dFdy(original);
  float range=1.-smoothstep(12.,36.,length(position));
  if(range<.001)return original;
  float determinant=dx.x*dy.y-dx.y*dy.x;
  if(abs(determinant)<1e-10)return original;
  vec3 px=dFdx(position),py=dFdy(position);
  vec3 tangent=normalize(px*dy.y-py*dx.y)*sign(determinant);
  vec3 bitangent=normalize(py*dx.x-px*dy.x)*sign(determinant);
  vec3 normal=normalize(cross(px,py));
  vec3 eye=normalize(-position);
  vec2 slope=vec2(dot(tangent,eye),dot(bitangent,eye))/max(.28,abs(dot(normal,eye)));
  float layers=mix(11.,5.,abs(dot(normal,eye)));
  vec2 stride=slope*.016*range/layers;
  float layerStep=1./layers;
  float layer=0.,gap=1.-textureGrad(reliefMap,original,dx,dy).r;
  vec2 uv=original;
  for(int i=0;i<11;i++){
    vec2 prior=uv;
    float priorGap=gap;
    uv-=stride;
    layer+=layerStep;
    gap=1.-textureGrad(reliefMap,uv,dx,dy).r-layer;
    if(gap<=0.)return mix(uv,prior,clamp(-gap/max(.0001,priorGap-gap),0.,1.));
  }
  return uv;
}
`;

const aoDeclarations=`
uniform sampler2D contactAO;
uniform vec2 contactAOScreen;
uniform bool contactAOEnabled;
uniform float contactGIStrength;
`;
const applyAO=`
  if(contactAOEnabled){
    vec4 localLighting=texture2D(contactAO,gl_FragCoord.xy/contactAOScreen);
    float contact=localLighting.a;
    reflectedLight.indirectDiffuse*=contact;
    reflectedLight.indirectSpecular*=mix(.46,1.,contact);
    reflectedLight.indirectDiffuse+=localLighting.rgb*diffuseColor.rgb*(1.-metalnessFactor)*contactGIStrength;
  }
`;

const patchStates=new WeakMap();
export function configureShader(material, ao, relief){
  const mode=(ao.enabled&&!material.transparent?'a':'')+(relief?'p':'');
  const current=patchStates.get(material);
  if((current?.mode??'')===mode)return false;
  if(!mode){
    patchStates.delete(material);
    delete material.onBeforeCompile;
    delete material.customProgramCacheKey;
    return true;
  }
  patchStates.set(material,{mode});
  material.customProgramCacheKey=()=>`shipyard-surface:${mode}`;
  material.onBeforeCompile=shader=>{
    let source=shader.fragmentShader;
    if(relief){
      shader.uniforms.reliefMap={value:relief};
      source=source.replace('#include <map_fragment>',
        'vec2 reliefUV=reliefCoordinates(vMapUv);\n'+T.ShaderChunk.map_fragment.replaceAll('vMapUv','reliefUV'))
        .replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps.replaceAll('vNormalMapUv','reliefUV'))
        .replace('#include <roughnessmap_fragment>',T.ShaderChunk.roughnessmap_fragment.replaceAll('vRoughnessMapUv','reliefUV'));
      // Insert after the declarations of vMapUv and vViewPosition.
      source=source.replace('void main() {',reliefFragment+'\nvoid main() {');
    }
    if(mode.includes('a')){
      Object.assign(shader.uniforms,ao.uniforms);
      source=aoDeclarations+source.replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+applyAO);
    }
    shader.fragmentShader=source;
  };
  return true;
}

const materialURL=name=>new URL('./art/materials/'+name+'.webp',import.meta.url).href;

export class MaterialQuality {
  constructor(world){
    this.world=world;
    this.base={timber:world.m.wood.map,canvas:world.m.cloth.map};
  }

  refresh(){
    const {world}=this;
    for(const material of Object.values(world.m))this.applyMaterial(material);
    this.apply(world.boat);
    this.apply(world.dock);
    if(world.graphics.materialDetail!=='basic'&&!this.pending){
      // Initial preference changes can happen immediately after constructing the world.
      this.pending=Promise.resolve().then(()=>{
        if(world.graphics.materialDetail==='basic'){this.pending=null;return;}
        return this.load();
      });
    }
  }

  async load(){
    const loader=new T.TextureLoader();
    const load=(name)=>loader.loadAsync(materialURL(name));
    const jobs=[
      load('timber-base'),load('timber-normal'),load('timber-surface'),
      new T.ImageLoader().loadAsync(materialURL('canvas-base')).then(image=>sailTexture(image)),
      load('canvas-normal'),load('canvas-surface'),
    ];
    const results=await Promise.allSettled(jobs);
    if(results.some(result=>result.status==='rejected')){
      for(const result of results)if(result.status==='fulfilled')result.value.dispose();
      console.warn('高清纹理载入失败，继续使用基础材质。');
      return;
    }
    const [timber,woodNormal,woodSurface,canvas,clothNormal,clothSurface]=results.map(result=>result.value);
    timber.colorSpace=canvas.colorSpace=T.SRGBColorSpace;
    for(const texture of [timber,woodNormal,woodSurface,canvas,clothNormal,clothSurface]){
      texture.wrapS=texture.wrapT=T.RepeatWrapping;
      texture.anisotropy=Math.min(this.world.renderer.capabilities.getMaxAnisotropy(),12);
      texture.needsUpdate=true;
    }
    this.maps={timber:[timber,woodNormal,woodSurface],canvas:[canvas,clothNormal,clothSurface]};
    this.refresh();
  }

  apply(root){
    root?.traverse(node=>{
      if(Array.isArray(node.material))node.material.forEach(material=>this.applyMaterial(material));
      else this.applyMaterial(node.material);
    });
  }

  applyMaterial(material){
    if(!material?.isMeshStandardMaterial)return;
    const {world}=this;
    const family=material.userData.surfaceFamily;
    const detail=world.graphics.materialDetail;
    let changed=false,relief=null;
    if(family){
      const [color,normal,surface]=this.maps?.[family]&&detail!=='basic'?this.maps[family]:[this.base[family],null,null];
      changed=material.map!==color||material.normalMap!==normal||material.roughnessMap!==surface||!!material.bumpMap;
      if(changed){
        material.map=color;material.normalMap=normal;material.roughnessMap=surface;material.bumpMap=null;
        const strength=family==='timber'?.55:.47;
        material.normalScale.set(strength,strength);
      }
      if(family==='timber'&&detail==='relief'&&!material.transparent)relief=surface;
    }
    if(configureShader(material,world.ambientOcclusion,relief)||changed)material.needsUpdate=true;
  }
}
