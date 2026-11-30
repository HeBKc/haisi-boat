import * as T from 'three';
import {bankHeight} from './citong-geometry.js';
import {citongSheds} from './citong-workshop-layout.js';

const shelterUniforms=Object.values(citongSheds).map(({x,z,width,depth})=>
 new T.Vector4(x,z,width*.5,depth*.5));
const eaveUniforms=Object.values(citongSheds).map(({x,z})=>bankHeight(x,z)+4.33);

export function applyShedLight(material){
 const compile=material.onBeforeCompile;
 const key=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>key+':citong-shed-light';
 material.onBeforeCompile=shader=>{
  compile.call(material,shader);
  shader.uniforms.shelterPlan={value:shelterUniforms};
  shader.uniforms.shelterEave={value:eaveUniforms};
  shader.fragmentShader=`
   uniform vec4 shelterPlan[3];
   uniform float shelterEave[3];
   float shedOcclusion(vec3 at){
    float shade=0.;
    for(int i=0;i<3;i++){
     vec4 shed=shelterPlan[i];
     vec2 p=at.xz-shed.xy;
     float underRoof=1.-smoothstep(shelterEave[i]-.16,shelterEave[i]+.58,at.y);
     float across=1.-smoothstep(shed.z-.72,shed.z+1.05,abs(p.x));
     float along=1.-smoothstep(shed.w-.82,shed.w+.94,abs(p.y));
     float backWall=1.-smoothstep(-.72,shed.w*.68,p.y);
     shade=max(shade,underRoof*across*along*mix(.38,1.,backWall));
    }
    return shade;
   }
  `+shader.fragmentShader.replace('#include <aomap_fragment>',
   `#include <aomap_fragment>
    float shedCover=shedOcclusion(mistPoint);
    reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.69,.69,.63),shedCover);
    reflectedLight.indirectSpecular*=1.-shedCover*.42;`);
 };
}

export function shadowFraming(renderer,sun,direction,device){
 const wide=new T.Vector3(-6,0,-7);
 const aim=new T.Vector3(),snapped=new T.Vector3();
 const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),direction).normalize();
 const up=new T.Vector3().crossVectors(direction,right).normalize();
 const previous=new T.Vector3(Infinity,Infinity,Infinity);
 let previousRange=0;
 const isMobile=device==='touch';
 return (camera,target)=>{
  const radius=camera.position.distanceTo(target);
  const inYard=target.x>-55&&target.x<38&&target.z>-48&&target.z<12;
  const close=inYard&&radius<24;
  const range=close?(radius<8?10:18):52;
  aim.copy(close?target:wide);
  const texel=2*range/sun.shadow.mapSize.x;
  // Quantize movement perpendicular to the light to keep the shadow edges steady.
  snapped.copy(aim)
   .addScaledVector(right,Math.round(aim.dot(right)/texel)*texel-aim.dot(right))
   .addScaledVector(up,Math.round(aim.dot(up)/texel)*texel-aim.dot(up));
  if(previousRange===range&&previous.distanceToSquared(snapped)<(close?(isMobile?2.1:1.25)**2:.001))return;
  previousRange=range;
  previous.copy(snapped);
  sun.target.position.copy(snapped);
  sun.position.copy(direction).multiplyScalar(110).add(snapped);
  const shadowCamera=sun.shadow.camera;
  Object.assign(shadowCamera,{left:-range,right:range,top:range,bottom:-range,near:1,far:210});
  shadowCamera.updateProjectionMatrix();
  sun.shadow.normalBias=close?.016:.043;
  sun.shadow.bias=close?-.00018:-.00028;
  renderer.shadowMap.needsUpdate=true;
 };
}
