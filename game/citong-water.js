import * as T from 'three';
import {Reflector} from '../vendor/Reflector.js';
import {skyDetail} from './ocean-style.js';
import {citongDawn,riverMist} from './citong-atmosphere.js';
import {dockGate,dockPit} from './citong-geometry.js';
import {makeShoreMap,riverLevel,shoreShader} from './citong-shore.js';
import {waterFoam} from './water-foam.js';
import {skyPanoramaUniforms} from './sky-panorama.js';
import {planarWaterReflection} from './water-reflections.js';

export function buildCitongWater(scene,ao,mistUniforms,{mobile=false,offsetZ=0,reflect=true}={}){
  const {left,right,back}=dockPit;
  const {center,hingeOffset,hingeZ,apexZ}=dockGate;
  const riverUniforms={nightScene:{value:0},...mistUniforms,...makeShoreMap(),...skyPanoramaUniforms(),atmosphere:{value:1},
    dockBounds:{value:new T.Vector3(left,right,back)},gateLine:{value:new T.Vector4(center,hingeOffset,hingeZ,apexZ)},
    shoreOffset:{value:offsetZ}, reflectionReady:{value:0}};
  const sky=new T.Mesh(new T.SphereGeometry(3000,40,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{...riverUniforms,solarDisk:{value:1}},
    vertexShader:`varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
    fragmentShader:`varying vec3 ray;
uniform float solarDisk;
${skyDetail}
${riverMist}
${citongDawn}
void main(){
  vec3 direction=normalize(ray);
  gl_FragColor=vec4(nightScene>.5?nightSkyVisible(direction,lightDirection):dawnSky(direction,solarDisk),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  }));
  sky.name='晋江晨空';
  sky.frustumCulled=false;
  const geometry=new T.PlaneGeometry(4800,4800);
  const surfaceShader={
    uniforms:{...riverUniforms,...Reflector.ReflectorShader.uniforms},
    vertexShader:`varying vec3 world;varying vec4 reflectionUV;uniform mat4 textureMatrix;
    void main(){world=(modelMatrix*vec4(position,1.)).xyz;reflectionUV=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`varying vec3 world;varying vec4 reflectionUV;uniform sampler2D tDiffuse;
    uniform vec3 dockBounds;uniform vec4 gateLine;uniform float shoreOffset;uniform float reflectionReady;
${skyDetail}
${riverMist}
${citongDawn}
${shoreShader}
${waterFoam}
${planarWaterReflection}
vec2 riverSlope(vec2 p,vec2 k,float phase,float footprint){
  float resolved=1.-smoothstep(.45,2.1,length(k)*footprint);
  return normalize(k)*cos(dot(p,k)+phase)*resolved;
}
void main(){
  vec2 p=vec2(world.x,world.z-shoreOffset);
  // The gated drydock holds its own lower pool, apart from the river.
  float gateZ=mix(gateLine.w,gateLine.z,clamp(abs(p.x-gateLine.x)/gateLine.y,0.,1.));
  if(p.x>dockBounds.x&&p.x<dockBounds.y&&p.y>dockBounds.z&&p.y<gateZ)discard;
  vec3 eye=normalize(cameraPosition-world);
  float distanceToCamera=distance(cameraPosition,world);
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  float meander=6.*weatherNoise(p*.047+vec2(-time*.013,time*.008));
  vec2 current=p+vec2(1.8*sin(p.y*.31),1.3*cos(p.x*.18));
  vec2 slope=.028*riverSlope(current,vec2(.49,.48),meander-time*.82,footprint)
    +.019*riverSlope(current,vec2(-.37,.91),.71*meander-time*1.12,footprint)
    +.012*riverSlope(p,vec2(1.17,-.93),1.4*meander-time*1.35,footprint)
    +.008*riverSlope(p,vec2(-1.95,2.21),meander-time*1.71,footprint);
  float sedimentBands=weatherNoise(p*vec2(.021,.069)+vec2(-time*.008,time*.007));
  vec2 shelf=shoreDepth(p);
  float localShallows=(1.-smoothstep(.10,1.55,shelf.x))*shelf.y;
  float shallows=max(localShallows,.55*(1.-smoothstep(4.,27.,p.y))*shelf.y);
  slope*=mix(1.,.40,shallows)*(1.-smoothstep(95.,710.,distanceToCamera));
  vec3 normal=normalize(vec3(slope.x,1.,slope.y));
  float fresnel=.035+.90*pow(1.-max(dot(eye,normal),0.),4.7);
  vec3 reflected=reflect(-eye,normal);
  vec3 surface=mix(vec3(.035,.068,.064),vec3(.068,.087,.067),.51*sedimentBands+.27*weatherNoise(p*.158));
  vec3 silt=mix(vec3(.08,.067,.043),vec3(.116,.091,.057),sedimentBands);
  surface=mix(surface,silt,shallows*.73);
  // The captured sky meets the fallback at the reflection's horizon and at
  // its image boundary. Ease ripple distortion at the horizon where a fixed
  // screen UV shift otherwise produces a wide reflected stripe.
  float mirrorStrength=smoothstep(.005,.075,eye.y);
  vec2 uv=reflectionUV.xy/max(.0001,reflectionUV.w)+slope*vec2(.34,-.27)*mirrorStrength;
  vec2 edge=min(uv,1.-uv);
  float reflectionFade=reflectionReady*smoothstep(.001,.065,min(edge.x,edge.y))*step(.0001,reflectionUV.w);
  vec3 distantReflection=dawnSkyBase(reflected);
  vec3 planar=filterPlanarReflection(tDiffuse,uv,mix(2.1,1.2,mirrorStrength));
  vec3 reflection=mix(distantReflection,planar,reflectionFade);
  vec3 color=mix(surface,reflection,clamp(fresnel+mix(.13,.055,shallows),0.,.94));
  color+=dawnGlints(eye,normal,1.,footprint);
  float breakers=shoreBreakers(p,shelf.x,shelf.y,footprint);
  if(breakers>.02) color=shadeFoam(color,p+vec2(time*.08,-time*.15),breakers*.68,footprint,normal,eye,lightDirection);
  color=nightScene>.5?mix(vec3(.006,.022,.037),nightSkyBase(reflected,lightDirection),fresnel)+
    vec3(.47,.60,.82)*.24*pow(max(0.,dot(reflected,lightDirection)),63.):throughRiverMist(color,cameraPosition,world);
  gl_FragColor=vec4(color,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  };
  const river=reflect?new Reflector(geometry,{multisample:0,clipBias:.00025,textureWidth:1,textureHeight:1,shader:surfaceShader}):
   new T.Mesh(geometry,new T.ShaderMaterial({vertexShader:surfaceShader.vertexShader,fragmentShader:surfaceShader.fragmentShader,
    uniforms:{...surfaceShader.uniforms,textureMatrix:{value:new T.Matrix4()}}}));
  river.position.set(0,riverLevel,offsetZ);
  river.name='晋江水面';
  river.rotation.x=-Math.PI/2;
  Object.assign(river.material.uniforms,mistUniforms);
  river.material.uniforms.reflectionReady=riverUniforms.reflectionReady;
  const retainedWater=new T.Group();
  retainedWater.name='干坞与潮滩积水';
  scene.add(sky,river,retainedWater);
  if(!reflect)return {sky,river,retainedWater,uniforms:riverUniforms};
  const reflectionTexture=river.getRenderTarget().texture;
  reflectionTexture.generateMipmaps=true;
  reflectionTexture.minFilter=T.LinearMipmapLinearFilter;
  // Most scene geometry is static. Refresh reflections on movement and at a
  // lower idle rate for the slowly varying sky and firelight.
  const drawReflection=river.onBeforeRender.bind(river);
  const previousView=new T.Matrix4(),previousProjection=new T.Matrix4();
  let previousTime=-Infinity;
  const updateReflection=(renderer,scene,camera)=>{
    const output=renderer.getRenderTarget();
    if(output!==null&&output!==river.userData.surfaceTarget)return;
    const idleInterval=mobile?.24:.15;
    const unchanged=previousView.equals(camera.matrixWorld)&&previousProjection.equals(camera.projectionMatrix);
    const elapsed=riverUniforms.time.value-previousTime;
    if(!river.forceUpdate&&unchanged&&elapsed>=0&&elapsed<idleInterval)return;
    if(camera.position.y<=riverLevel+.006){
      riverUniforms.reflectionReady.value=0;
      return;
    }
    const contact=ao.uniforms.contactAOEnabled;
    const enabled=contact.value;
    const poolsVisible=retainedWater.visible;
    const disk=sky.material.uniforms.solarDisk;
    ao.pause();
    retainedWater.visible=false;
    disk.value=0;
    try{
      drawReflection(renderer,scene,camera);
      riverUniforms.reflectionReady.value=1;
    }
    finally{contact.value=enabled;retainedWater.visible=poolsVisible;disk.value=1;}
    previousView.copy(camera.matrixWorld);
    previousProjection.copy(camera.projectionMatrix);
    previousTime=riverUniforms.time.value;
  };
  river.onBeforeRender=updateReflection;
  return {sky,river,retainedWater,uniforms:riverUniforms,resize(width,height,scaleLimit=mobile?480:840){
   const scale=Math.min(.75,scaleLimit/Math.max(width,height));
   const target=river.getRenderTarget();
   const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
   if(target.width===w&&target.height===h)return;
   target.setSize(w,h);
   riverUniforms.reflectionReady.value=0;
   river.forceUpdate=true;
  }};
}

