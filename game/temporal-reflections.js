import * as T from '../vendor/webgpu/three.webgpu.js';
import {cameraPosition,normalWorld,positionWorld,texture,uniform,wgslFn} from '../vendor/webgpu/three.tsl.js';
import {temporalWaterNormal,trialSeaFog} from './temporal-look.js';

// Traverse in screen space with perspective-correct view depths, as in the
// WebGL water ray tracer. The 18-step budget is per low-resolution water pixel.
const trace=wgslFn(`
fn seaReflection(point:vec3f, normal:vec3f, eye:vec3f, view:mat4x4f, projection:mat4x4f,
 depthMap:texture_depth_2d, colorMap:texture_2d<f32>) -> vec4f {
  let start = (view * vec4f(point + normal * .07, 1.)).xyz;
  let direction = (view * vec4f(reflect(-eye, normal), 0.)).xyz;
  let near = projection[3][2] / projection[2][2];
  if (-start.z <= near || -start.z > 120.) { return vec4f(0.); }

  var reach = 28.;
  if (direction.z > 0.) { reach = min(reach, (-start.z - near * 1.01) / direction.z); }
  if (reach < .1) { return vec4f(0.); }
  let h0 = projection * vec4f(start, 1.);
  let h1 = projection * vec4f(start + direction * reach, 1.);
  let size = vec2f(textureDimensions(depthMap));
  let p0 = (h0.xy / h0.w * vec2f(.5,-.5) + .5) * size;
  let p1 = (h1.xy / h1.w * vec2f(.5,-.5) + .5) * size;
  let line = p1 - p0;
  let lengthPx = max(abs(line.x),abs(line.y));
  if (lengthPx < 1.) { return vec4f(0.); }
  let stepPx = line / lengthPx;
  let reciprocal = vec2f(1./h0.w,1./h1.w);
  let jitter = fract(dot(floor(p0),vec2f(.06711056,.00583715))*52.9829189);
  let stride = clamp(lengthPx/18.,1.,3.);
  var along = .8 + jitter*stride;
  for(var i=0;i<18;i++){
    if(along>lengthPx){break;}
    let pixel=p0+stepPx*along;
    if(any(pixel<vec2f(.5))||any(pixel>=size-.5)){break;}
    let depth=textureLoad(depthMap,vec2i(pixel),0);
    if(depth<1.){
      let sceneZ=projection[3][2]/(depth+projection[2][2]);
      let interval=clamp(vec2f(along-stride*.5,along+stride*.5)/lengthPx,vec2f(0.),vec2f(1.));
      let travel=1./mix(vec2f(reciprocal.x),vec2f(reciprocal.y),interval);
      let rayNear=min(travel.x,travel.y);
      let rayFar=max(travel.x,travel.y);
      let thickness=.09+.009*sceneZ;
      if(rayFar>=sceneZ && rayNear<sceneZ+thickness){
        let confidence=1.-smoothstep(0.,thickness,max(0.,rayNear-sceneZ));
        let uv=pixel/size;
        let edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        let intervalT=along/lengthPx;
        let distance=reach*intervalT*reciprocal.y/mix(reciprocal.x,reciprocal.y,intervalT);
        let validity=confidence*smoothstep(.008,.085,edge)*(1.-smoothstep(16.,28.,distance))*
          (1.-smoothstep(80.,120.,-start.z));
        let color=textureLoad(colorMap,vec2i(pixel),0).rgb;
        return vec4f(color*validity,validity);
      }
    }
    along+=stride;
  }
  return vec4f(0.);
}`);

export class TemporalReflections{
  constructor(trial){
    const {renderer,ocean,boundaries}=trial;
    this.renderer=renderer;
    this.capture=new T.RenderTarget(1,1,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1,T.FloatType)});
    this.result=new T.RenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
    this.view=uniform(new T.Matrix4());
    this.projection=uniform(new T.Matrix4());
    const material=new T.MeshBasicNodeMaterial({depthTest:false,depthWrite:false,toneMapped:false,fog:false});
    const eye=cameraPosition.sub(positionWorld).normalize();
    material.fragmentNode=trace({
      point:positionWorld,eye,normal:temporalWaterNormal(normalWorld,eye),
      view:this.view,projection:this.projection,depthMap:texture(this.capture.depthTexture),colorMap:texture(this.capture.texture),
    });
    this.scene=new T.Scene();
    this.surface=new T.Mesh(ocean.geometry,material);
    this.surface.frustumCulled=false;
    this.scene.add(this.surface);
    this.fog=trialSeaFog(boundaries.lightDirection);
  }

  render(trial){
    const {renderer,capture,result}=this;
    const {ocean,camera,world,boundaries,scene,sky,spray,caps}=trial;
    const {width,height}=trial.pass.renderTarget;
    const max=world.mobileGraphics?[320,240]:[480,300];
    const scale=Math.min(.5,max[0]/width,max[1]/height);
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    capture.setSize(w,h);
    result.setSize(w,h);
    const hidden=[ocean,sky,spray.spray,...caps.values()].filter(mesh=>mesh.visible);
    for(const mesh of hidden)mesh.visible=false;
    try{
      renderer.setRenderTarget(capture);
      renderer.render(scene,camera);
    }finally{
      renderer.setRenderTarget(null);
      for(const mesh of hidden)mesh.visible=true;
    }
    this.view.value.copy(camera.matrixWorldInverse);
    this.projection.value.copy(camera.projectionMatrix);
    boundaries.reflection.transform.value.multiplyMatrices(this.projection.value,this.view.value);
    this.surface.position.copy(ocean.position);
    const alpha=renderer.getClearAlpha();
    try{
      renderer.setClearAlpha(0);
      renderer.setRenderTarget(result);
      renderer.render(this.scene,camera);
    }finally{
      renderer.setClearAlpha(alpha);
      renderer.setRenderTarget(null);
    }
  }

  dispose(){
    this.capture.dispose();
    this.result.dispose();
    this.surface.material.dispose();
  }
}
