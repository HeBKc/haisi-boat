import * as T from '../vendor/webgpu/three.webgpu.js';
import {velocity} from '../vendor/webgpu/three.tsl.js';
import init,{Fidelity} from '../vendor/webgpu/fidelity/haisi_fidelity.js';

const copyDepth=`
@group(0) @binding(0) var source: texture_depth_2d;
@group(0) @binding(1) var destination: texture_storage_2d<r32float,write>;
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id: vec3u){
 if(any(id.xy>=textureDimensions(source))){return;}
 let point=vec2i(id.xy);
 textureStore(destination,point,vec4f(textureLoad(source,point,0)));
}`;

export async function requestFidelity(engine){
 const fsr3=engine==='fsr3';
 const adapter=await navigator.gpu.requestAdapter({powerPreference:'low-power'});
 if(!adapter?.features.has('float32-filterable')||adapter.limits.maxStorageTexturesPerShaderStage<(fsr3?6:5)){
  throw Error('The adapter lacks the requested FidelityFX resource limits');
 }
 await init();
 return Fidelity.request(fsr3);
}

// Adapts the two FidelityFX implementations to the renderer's existing
// UpscalePass, including its scene MRT, spray mask and display transform.
export class FidelityUpscaler{
 constructor(renderer,fidelity,engine){
  this.renderer=renderer;
  this.fidelity=fidelity;
  this.fsr3=engine==='fsr3';
  this.device=renderer.backend.device;
  this.unjitteredProjectionMatrix=new T.Matrix4();
  this.activeDebugView=0;
  velocity.setProjectionMatrix(this.unjitteredProjectionMatrix);
 }

 async init(){
  this.depthPipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{
   module:this.device.createShaderModule({code:copyDepth,label:'FidelityFX depth conversion'}),entryPoint:'main'
  }});
 }

 get isReady(){return Boolean(this.depthPipeline&&this.scaler);}

 configure({displayWidth,displayHeight,customUpscaleRatio}){
  this.releaseTargets();
  this.renderWidth=Math.max(1,Math.round(displayWidth/customUpscaleRatio));
  this.renderHeight=Math.max(1,Math.round(displayHeight/customUpscaleRatio));
  this.scaler=this.fidelity.scaler(this.fsr3,displayWidth,displayHeight,this.renderWidth,this.renderHeight);
  this.outputTexture=new T.StorageTexture(displayWidth,displayHeight);
  this.outputTexture.type=T.HalfFloatType;
  this.outputTexture.format=T.RGBAFormat;
  this.outputTexture.generateMipmaps=false;
  this.renderer.initTexture(this.outputTexture);
  this.depth=this.device.createTexture({size:[this.renderWidth,this.renderHeight],format:'r32float',
   usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING});
  this.resetHistory();
 }

 resetHistory(){this.frame=0;this.reset=true;}

 beginFrame(camera){
  camera.updateProjectionMatrix();
  this.unjitteredProjectionMatrix.copy(camera.projectionMatrix);
  const [x,y]=this.scaler.jitter(this.frame);
  // Projection-space offsets from the SDK's top-left pixel-space jitter.
  camera.projectionMatrix.elements[8]-=2*x/this.renderWidth;
  camera.projectionMatrix.elements[9]+=2*y/this.renderHeight;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
 }

 endFrame(camera){
  camera.updateProjectionMatrix();
 }

 dispatch({color,depth,velocity:motion,reactive,deltaTime},camera){
  const gpu=texture=>this.renderer.backend.get(texture).texture;
  const source=gpu(depth);
  if(source!==this.sourceDepth){
   this.sourceDepth=source;
   this.depthBindings=this.device.createBindGroup({layout:this.depthPipeline.getBindGroupLayout(0),entries:[
    {binding:0,resource:source.createView()},
    {binding:1,resource:this.depth.createView()},
   ]});
  }
  const encoder=this.device.createCommandEncoder({label:'FidelityFX input conversion'});
  const pass=encoder.beginComputePass();
  pass.setPipeline(this.depthPipeline);
  pass.setBindGroup(0,this.depthBindings);
  pass.dispatchWorkgroups(Math.ceil(this.renderWidth/8),Math.ceil(this.renderHeight/8));
  pass.end();
  this.device.queue.submit([encoder.finish()]);
  this.scaler.dispatch(gpu(color),this.depth,gpu(motion),gpu(this.outputTexture),reactive?gpu(reactive):undefined,
   this.frame,camera.near,camera.far,T.MathUtils.degToRad(camera.fov),deltaTime*1000,this.reset);
  this.frame++;
  this.reset=false;
 }

 releaseTargets(){
  this.scaler?.free();
  this.scaler=null;
  this.outputTexture?.dispose();
  this.outputTexture=null;
  this.depth?.destroy();
  this.depth=null;
  this.sourceDepth=null;
  this.depthBindings=null;
 }

 dispose(){
  this.releaseTargets();
  this.fidelity.free();
 }
}
