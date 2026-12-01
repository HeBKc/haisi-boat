import * as T from '../vendor/webgpu/three.webgpu.js';
import {cameraPosition,float,normalWorld,positionWorld,texture,uniform,wgslFn} from '../vendor/webgpu/three.tsl.js';
import {temporalWaterNormal,trialSeaFog} from './temporal-look.js';

// Traverse in screen space with perspective-correct view depths, as in the
// WebGL water ray tracer. Both rays share the opaque color and depth capture.
const trace=wgslFn(`
fn seaOptics(point:vec3f, normal:vec3f, eye:vec3f, camera:vec3f, side:f32, steps:i32, night:f32, view:mat4x4f, projection:mat4x4f,
 depthMap:texture_depth_2d, colorMap:texture_2d<f32>) -> vec4f {
  let start = (view * vec4f(point + normal * .07 * side, 1.)).xyz;
  let ray=select(refract(-eye,normal,.7519),reflect(-eye,normal),side>0.);
  let direction = (view * vec4f(ray, 0.)).xyz;
  let near = projection[3][2] / projection[2][2];
  if (-start.z <= near || -start.z > 120.) { return vec4f(0.); }

  let range=select(16.,28.,side>0.);
  var reach = range;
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
  let stride = clamp(lengthPx/f32(steps),1.,select(3.,5.,steps>18));
  var along = .8 + jitter*stride;
  for(var i=0;i<48;i++){
    if(i>=steps||along>lengthPx){break;}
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
        let ndc=(uv-.5)*vec2f(2.,-2.);
        let hitView=vec3f(ndc.x*sceneZ/projection[0][0],ndc.y*sceneZ/projection[1][1],-sceneZ);
        let hitY=camera.y+dot(hitView,view[1].xyz);
        if(side<0.&&hitY>point.y+.13){along+=stride;continue;}
        let edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        let intervalT=along/lengthPx;
        let distance=reach*intervalT*reciprocal.y/mix(reciprocal.x,reciprocal.y,intervalT);
        let validity=confidence*smoothstep(.008,.085,edge)*(1.-smoothstep(range*.62,range,distance))*
          (1.-smoothstep(80.,120.,-start.z));
        var color=textureLoad(colorMap,vec2i(pixel),0).rgb;
        if(side<0.){
          let tint=mix(vec3f(.023,.125,.157),vec3f(.004,.018,.029),night);
          color=tint+(color-tint)*exp(-vec3f(.91,.29,.17)*distance);
        }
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
    this.transmitted=new T.RenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
    this.view=uniform(new T.Matrix4());
    this.projection=uniform(new T.Matrix4());
    this.steps=uniform(18,'int');
    const eye=cameraPosition.sub(positionWorld).normalize();
    this.paths=[[boundaries.reflection.enabled,this.result,1],[boundaries.refraction.enabled,this.transmitted,-1]]
      .map(([enabled,target,side])=>{
        const material=new T.MeshBasicNodeMaterial({depthTest:false,depthWrite:false,toneMapped:false,fog:false});
        material.fragmentNode=trace({
          point:positionWorld,eye,camera:cameraPosition,side:float(side),steps:this.steps,night:boundaries.night,
          normal:temporalWaterNormal(normalWorld,eye),
          view:this.view,projection:this.projection,depthMap:texture(this.capture.depthTexture),colorMap:texture(this.capture.texture),
        });
        const surface=new T.Mesh(ocean.geometry,material);
        const scene=new T.Scene();
        surface.frustumCulled=false;
        scene.add(surface);
        return {enabled,target,surface,scene};
      });
    this.fog=trialSeaFog(boundaries.lightDirection,boundaries.night);
  }

  render(trial){
    const {renderer,capture}=this;
    const {ocean,camera,world,boundaries,scene,sky,spray,caps}=trial;
    const {width,height}=trial.pass.renderTarget;
    const highest=world.graphics.level==='ultra';
    const max=highest?[1280,900]:world.mobileGraphics?[320,240]:[480,300];
    const scale=Math.min(highest?.85:.5,max[0]/width,max[1]/height);
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    capture.setSize(w,h);
    this.steps.value=highest?48:18;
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
    const alpha=renderer.getClearAlpha();
    try{
      renderer.setClearAlpha(0);
      for(const {enabled,target,surface,scene} of this.paths){
        if(!enabled.value)continue;
        target.setSize(w,h);
        surface.position.copy(ocean.position);
        renderer.setRenderTarget(target);
        renderer.render(scene,camera);
      }
    }finally{
      renderer.setClearAlpha(alpha);
      renderer.setRenderTarget(null);
    }
  }

  dispose(){
    this.capture.dispose();
    this.result.dispose();
    this.transmitted.dispose();
    for(const {surface} of this.paths)surface.material.dispose();
  }
}
