import * as T from 'three';
import { skyDetail } from './ocean-style.js';
import { seaLook } from './trial-look.js';
import { isNightScene } from './preferences.js';

export const sunlightVertex=`
varying vec2 screenUV;
void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}
`;

export const sunMaskFragment=`
varying vec2 screenUV;
uniform sampler2D sceneDepth;
uniform mat4 inverseProjection;
uniform mat4 cameraWorld;
uniform vec3 lightDirection;
uniform float time;
uniform float showClouds;
uniform sampler2D volumeClouds;
uniform bool useVolumeClouds;
${skyDetail}
void main(){
  float sky=smoothstep(.99982,.999999,texture2D(sceneDepth,screenUV).r);
  if(sky<.001){gl_FragColor=vec4(0.,0.,0.,1.);return;}
  vec4 view=inverseProjection*vec4(screenUV*2.-1.,1.,1.);
  vec3 ray=normalize(mat3(cameraWorld)*view.xyz);
  float mu=max(0.,dot(ray,lightDirection));
  float cloud=useVolumeClouds?texture2D(volumeClouds,screenUV).a:(showClouds>.5?cloudCover(ray,time):0.);
  vec3 right=normalize(cross(lightDirection,vec3(0.,1.,0.)));
  vec3 up=cross(right,lightDirection);
  float angle=atan(dot(ray,up)+1e-7,dot(ray,right));
  float gaps=.53*sin(angle*9.+.8*cos(angle*4.))+.32*sin(angle*14.+1.7)+.15*cos(angle*3.);
  float bands=(.19+.81*smoothstep(-.28,.65,gaps))*(.20+.80*smoothstep(-.25,.72,-sin(angle)));
  float bright=.70*pow(mu,92.)*mix(bands,1.,smoothstep(.99955,.99998,mu))+.25*pow(mu,2100.);
  gl_FragColor=vec4(vec3(sky*bright*(1.-.98*cloud)*smoothstep(0.,.035,ray.y)),1.);
}
`;

export const sunShaftFragment=`
varying vec2 screenUV;
uniform sampler2D mask;
uniform vec2 sunUV;
void main(){
  vec2 stepUV=(sunUV-screenUV)*.92/26.;
  vec2 sampleUV=screenUV+stepUV*.27;
  float decay=1.,light=0.;
  for(int i=0;i<26;i++){
    if(all(greaterThanEqual(sampleUV,vec2(0.)))&&all(lessThanEqual(sampleUV,vec2(1.)))){
      light+=decay*texture2D(mask,sampleUV).r;
    }
    sampleUV+=stepUV;decay*=.973;
  }
  gl_FragColor=vec4(vec3(light*.050),1.);
}
`;

export const sunBlendFragment=`
varying vec2 screenUV;
uniform sampler2D beams;
uniform vec3 lightColor;
uniform float exposure;
uniform bool linearOutput;
void main(){
  float light=texture2D(beams,screenUV).r;
  vec3 color=lightColor*light*exposure;
  gl_FragColor=vec4(linearOutput?color*color:color,1.);
}
`;

const uniform=value=>({value});
const elevations={golden:11,morning:25,day:48,noon:68};

export function setSunlight(world,settings,graphics){
  const night=isNightScene(settings,Boolean(world.trial&&!world.temporalComparison));
  const elevation=T.MathUtils.degToRad(night?34:elevations[settings.sun]??elevations.golden);
  const reposition=world.design&&world.view==='sun'&&(world.sunElevation!==elevation||world.night!==Boolean(night));
  const [x,,z]=world.buildSite?.root.visible?world.buildSite.lightHeading:[-.695,0,-.719];
  const toward=new T.Vector3(x,0,z).normalize();
  const day=T.MathUtils.smoothstep(Math.sin(elevation),.16,.73);
  world.sunElevation=elevation;
  world.night=Boolean(night);
  world.water.shared.nightScene.value=Number(night);
  world.scene.background.set(night?0x101827:0x819698);
  world.lightOffset.set(toward.x*Math.cos(elevation),Math.sin(elevation),toward.z*Math.cos(elevation)).multiplyScalar(152);
  const direction=world.water.shared.lightDirection.value.copy(world.lightOffset).normalize();
  const color=new T.Color().setRGB(
    Math.exp(-.028/(direction.y+.10)),Math.exp(-.077/(direction.y+.10)),Math.exp(-.152/(direction.y+.10)));
  const seaTrial=Boolean(world.trial&&!world.temporalComparison);
  world.water.shared.trialGrade.value=Number(seaTrial);
  world.renderer.toneMappingExposure=seaTrial?T.MathUtils.lerp(1.10,.98,day):1;
  world.sun.color.copy(color);
  world.sun.intensity=seaTrial?T.MathUtils.lerp(2.55,3.6,day):T.MathUtils.lerp(3.65,4.55,day);
  world.sun.position.copy(world.sun.target.position).add(world.lightOffset);
  world.sun.shadow.normalBias=graphics.shadows>=2048?.019:.035;
  world.sun.shadow.bias=-.00014;
  world.sun.shadow.radius=graphics.shadows>=2048?2:1.25;
  // Warm direct sun, cool skylight and a small reflected-water fill. The
  // hemisphere lights planks in silhouette without a second shadow pass.
  world.ambient.intensity=graphics.atmosphere?T.MathUtils.lerp(1.78,1.54,day):1.68;
  world.ambient.color.setRGB(T.MathUtils.lerp(.66,.81,day),.86,1);
  world.ambient.groundColor.setRGB(.29,.29,.26);
  world.openWaterFog.color.set(0x8ba09e);
  world.waterFill.visible=graphics.atmosphere;
  world.waterFill.intensity=T.MathUtils.lerp(.55,.34,day);
  if(seaTrial){
    world.ambient.intensity=T.MathUtils.lerp(2.12,1.80,day);
    world.ambient.groundColor.setRGB(.45,.49,.47);
    const seaAir=seaLook.horizonWarm.map((channel,i)=>T.MathUtils.lerp(channel,seaLook.horizonDay[i],day));
    world.openWaterFog.color.setRGB(...seaAir);
    world.waterFill.visible=true;
    world.waterFill.intensity=T.MathUtils.lerp(.72,.47,day);
  }
  if(night){
    world.renderer.toneMappingExposure=1.2;
    world.sun.color.setRGB(...seaLook.moon);
    world.sun.intensity=.46;
    world.ambient.color.setRGB(.38,.52,.85);
    world.ambient.groundColor.setRGB(.09,.135,.24);
    world.ambient.intensity=.41;
    world.waterFill.intensity=.15;
    world.waterFill.visible=true;
    world.openWaterFog.color.setRGB(...seaLook.nightHorizon);
  }
  if(world.terrain.fog){
    world.dayTerrainFog??=world.terrain.fog.color.clone();
    world.terrain.fog.color.copy(night?world.openWaterFog.color:world.dayTerrainFog);
  }
  world.water.shared.atmosphere.value=Number(graphics.atmosphere);
  world.buildSite?.mistColor.set(night?0x20314a:0xa7b0ae);
  world.shafts.configure(graphics.shafts,world.sun.color);
  if(reposition)world.cameraView('sun');
}

export function fitSunShadow(world){
  const bounds=new T.Box3();
  world.boat.updateMatrixWorld(true);
  if(world.hullNode.visible)bounds.expandByObject(world.hullNode);
  for(const node of world.partNodes.values())bounds.expandByObject(node);
  const size=bounds.getSize(new T.Vector3());
  const span=T.MathUtils.clamp(Math.max(size.x,size.z)*.71+7,18,58);
  const view=world.sun.shadow.camera;
  Object.assign(view,{left:-span,right:span,top:span,bottom:-span,near:5,far:260});
  view.updateProjectionMatrix();
}

export class SunShafts {
  constructor(sky){
    this.sky=sky;
    this.enabled=false;
    this.scene=new T.Scene();
    this.camera=new T.Camera();
    const pass=(fragmentShader,uniforms,options={})=>new T.ShaderMaterial({
      vertexShader:sunlightVertex,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false,...options,
    });
    this.sunUV=new T.Vector2();
    this.mask=pass(sunMaskFragment,{
      sceneDepth:uniform(null),inverseProjection:uniform(new T.Matrix4()),cameraWorld:uniform(new T.Matrix4()),
      lightDirection:sky.lightDirection,time:sky.time,atmosphere:sky.atmosphere,nightScene:sky.nightScene,showClouds:uniform(0),
      volumeClouds:uniform(null),useVolumeClouds:uniform(false),
    });
    this.blur=pass(sunShaftFragment,{mask:uniform(null),sunUV:uniform(this.sunUV)});
    this.blend=pass(sunBlendFragment,{beams:uniform(null),lightColor:uniform(new T.Vector3()),exposure:uniform(0),linearOutput:uniform(false)},
      {blending:T.AdditiveBlending,transparent:true});
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.mask);
    this.quad.frustumCulled=false;
    this.scene.add(this.quad);
    this.projected=new T.Vector3();
    this.cameraForward=new T.Vector3();
    this.size=new T.Vector2();
  }

  configure(enabled,color){
    this.enabled=enabled;
    this.blend.uniforms.lightColor.value.set(Math.sqrt(color.r),Math.sqrt(color.g),Math.sqrt(color.b));
    if(!enabled&&this.source){
      this.source.dispose();this.beams.dispose();
      this.source=null;this.beams=null;
    }
  }

  locate(camera){
    if(!this.enabled)return false;
    const direction=this.sky.lightDirection.value;
    camera.updateMatrixWorld();
    if(camera.getWorldDirection(this.cameraForward).dot(direction)<.14)return false;
    this.projected.copy(direction).multiplyScalar(500).add(camera.position).project(camera);
    const x=this.projected.x*.5+.5,y=this.projected.y*.5+.5;
    const overscan=Math.max(0,-x,-y,x-1,y-1);
    if(overscan>=.20)return false;
    this.sunUV.set(x,y);
    this.blend.uniforms.exposure.value=(this.sky.nightScene.value?.48:.61)*(1-T.MathUtils.smoothstep(overscan,0,.20));
    return true;
  }

  draw(renderer,camera,depth,renderSize,clouds=null){
    this.size.copy(renderSize);
    const ratio=Math.min(.33,520/this.size.x,400/this.size.y);
    const width=Math.max(1,Math.round(this.size.x*ratio)),height=Math.max(1,Math.round(this.size.y*ratio));
    if(!this.source){
      const target=()=>new T.WebGLRenderTarget(width,height,{depthBuffer:false});
      this.source=target();this.beams=target();
      this.blur.uniforms.mask.value=this.source.texture;
      this.blend.uniforms.beams.value=this.beams.texture;
    }else if(width!==this.source.width||height!==this.source.height){
      this.source.setSize(width,height);this.beams.setSize(width,height);
    }
    const u=this.mask.uniforms;
    u.sceneDepth.value=depth;
    u.inverseProjection.value.copy(camera.projectionMatrixInverse);
    u.cameraWorld.value.copy(camera.matrixWorld);
    u.showClouds.value=this.sky.nightScene.value?0:Number(Boolean(this.sky.atmosphere.value||this.sky.detail.value));
    u.volumeClouds.value=clouds;
    u.useVolumeClouds.value=Boolean(clouds);
    const clear=renderer.autoClear;
    const output=renderer.getRenderTarget();
    try{
      this.quad.material=this.mask;
      renderer.setRenderTarget(this.source);renderer.render(this.scene,this.camera);
      this.quad.material=this.blur;
      renderer.setRenderTarget(this.beams);renderer.render(this.scene,this.camera);
      this.quad.material=this.blend;
      // Convert the display-space beam color for the linear scene target.
      this.blend.uniforms.linearOutput.value=Boolean(output);
      renderer.setRenderTarget(output);renderer.autoClear=false;
      renderer.render(this.scene,this.camera);
    }finally{
      renderer.setRenderTarget(output);renderer.autoClear=clear;
    }
  }
}
