import * as T from 'three';

const vertex=`
varying vec2 screenUV;
void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}
`;

const depthFunctions=`
uniform sampler2D sceneDepth;
uniform mat4 inverseProjection;
varying vec2 screenUV;

vec3 viewPosition(vec2 uv){
  float depth=texture2D(sceneDepth,uv).r;
  vec4 point=inverseProjection*vec4(uv*2.-1.,depth*2.-1.,1.);
  return point.xyz/point.w;
}
`;

const estimateFragment=`
${depthFunctions}
uniform mat4 projection;
uniform vec2 depthPixel;
uniform float radius;
uniform int sampleCount;

void main(){
  vec3 center=viewPosition(screenUV);
  if(center.z < -120.){gl_FragColor=vec4(1.);return;}
  vec3 left=center-viewPosition(screenUV-vec2(depthPixel.x,0.));
  vec3 right=viewPosition(screenUV+vec2(depthPixel.x,0.))-center;
  vec3 down=center-viewPosition(screenUV-vec2(0.,depthPixel.y));
  vec3 up=viewPosition(screenUV+vec2(0.,depthPixel.y))-center;
  vec3 dx=abs(left.z)<abs(right.z)?left:right;
  vec3 dy=abs(down.z)<abs(up.z)?down:up;
  vec3 normal=normalize(cross(dx,dy));
  vec3 reference=abs(normal.z)>.95?vec3(0.,1.,0.):vec3(0.,0.,1.);
  vec3 tangent=normalize(cross(reference,normal));
  vec3 binormal=cross(normal,tangent);
  float rotation=6.283185*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float occluded=0.;
  for(int i=0;i<20;i++){
    if(i>=sampleCount)break;
    float index=float(i),angle=rotation+index*2.399963;
    float elevation=.12+.88*(index+.5)/float(sampleCount);
    vec3 disk=cos(angle)*tangent+sin(angle)*binormal;
    float extent=radius*(.22+.78*fract(index*.618034+.27));
    vec3 point=center+extent*(disk*sqrt(1.-elevation*elevation)+normal*elevation);
    vec4 clip=projection*vec4(point,1.);
    vec2 uv=clip.xy/clip.w*.5+.5;
    if(any(lessThanEqual(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.))))continue;
    vec3 hit=viewPosition(uv);
    float blocked=smoothstep(.025,.075,hit.z-point.z);
    float nearby=1.-smoothstep(radius*.55,radius*1.15,distance(center,hit));
    occluded+=blocked*nearby;
  }
  float shade=max(.38,1.-2.25*occluded/float(sampleCount));
  gl_FragColor=vec4(vec3(shade),1.);
}
`;

const filterFragment=`
${depthFunctions}
uniform sampler2D occlusionSource;
uniform vec2 filterStep;

void main(){
  float centerDepth=viewPosition(screenUV).z;
  if(centerDepth < -120.){gl_FragColor=vec4(1.);return;}
  float total=0.,weights=0.;
  for(int i=-2;i<=2;i++){
    vec2 uv=screenUV+float(i)*filterStep;
    float depth=viewPosition(uv).z;
    float weight=exp(-.27*float(i*i)-abs(depth-centerDepth)*5.);
    total+=texture2D(occlusionSource,uv).r*weight;
    weights+=weight;
  }
  gl_FragColor=vec4(vec3(total/weights),1.);
}
`;

const uniform=value=>({value});
export class AmbientOcclusion {
  constructor(){
    this.quality='off';
    this.uniforms={
      contactAO:uniform(null),contactAOScreen:uniform(new T.Vector2(1,1)),contactAOEnabled:uniform(false)
    };
    this.depth={
      sceneDepth:uniform(null),inverseProjection:uniform(new T.Matrix4()),
    };
    const pass=(fragmentShader,uniforms)=>new T.ShaderMaterial({
      uniforms:{...this.depth,...uniforms},vertexShader:vertex,fragmentShader,
      depthTest:false,depthWrite:false,toneMapped:false,
    });
    this.estimate=pass(estimateFragment,{
      projection:uniform(new T.Matrix4()),depthPixel:uniform(new T.Vector2()),
      radius:uniform(.85),sampleCount:uniform(12),
    });
    this.filter=pass(filterFragment,{occlusionSource:uniform(null),filterStep:uniform(new T.Vector2())});
    this.scene=new T.Scene();
    this.camera=new T.Camera();
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.estimate);
    this.quad.frustumCulled=false;
    this.scene.add(this.quad);
    this.targets=[];
  }

  get enabled(){return this.quality!=='off';}

  configure(quality){
    this.quality=quality;
    this.pause();
    if(this.enabled)return;
    for(const target of this.targets)target.dispose();
    this.targets.length=0;
    this.uniforms.contactAO.value=null;
    this.depth.sceneDepth.value=null;
    this.filter.uniforms.occlusionSource.value=null;
  }

  pause(){this.uniforms.contactAOEnabled.value=false;}

  render(renderer,camera,depthTarget,renderSize){
    const drawingSize=this.uniforms.contactAOScreen.value;
    if(renderSize)drawingSize.copy(renderSize);
    else renderer.getDrawingBufferSize(drawingSize);
    const high=this.quality==='high';
    const scale=Math.min(high?.55:.42,(high?920:680)/drawingSize.x,(high?660:490)/drawingSize.y);
    const width=Math.max(1,Math.round(drawingSize.x*scale));
    const height=Math.max(1,Math.round(drawingSize.y*scale));
    if(!this.targets.length)this.targets=Array.from({length:2},()=>new T.WebGLRenderTarget(width,height,{depthBuffer:false}));
    for(const target of this.targets)target.setSize(width,height);
    const [a,b]=this.targets;
    this.depth.sceneDepth.value=depthTarget.depthTexture;
    this.depth.inverseProjection.value.copy(camera.projectionMatrixInverse);
    const estimate=this.estimate.uniforms;
    estimate.projection.value.copy(camera.projectionMatrix);
    estimate.depthPixel.value.set(1/depthTarget.width,1/depthTarget.height);
    estimate.radius.value=high?1.05:.82;
    estimate.sampleCount.value=high?20:12;
    const filter=this.filter.uniforms;
    try{
      this.quad.material=this.estimate;
      renderer.setRenderTarget(a);renderer.render(this.scene,this.camera);
      this.quad.material=this.filter;
      filter.occlusionSource.value=a.texture;filter.filterStep.value.set(1/width,0);
      renderer.setRenderTarget(b);renderer.render(this.scene,this.camera);
      filter.occlusionSource.value=b.texture;filter.filterStep.value.set(0,1/height);
      renderer.setRenderTarget(a);renderer.render(this.scene,this.camera);
    }finally{
      renderer.setRenderTarget(null);
    }
    this.uniforms.contactAO.value=a.texture;
    this.uniforms.contactAOEnabled.value=true;
  }
}
