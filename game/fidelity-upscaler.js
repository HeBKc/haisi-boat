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

// Exercise the same WASM scaler and resource formats used by the live trial.
// A submitted command alone does not prove that the shader wrote a frame.
export async function verifyFidelity(engine){
 const fidelity=await requestFidelity(engine);
 const device=fidelity.gpu_device(),size=32,bytesPerRow=size*8;
 const resources=[];
 let scaler,validation,memory;
 const create=(format,usage)=>{
  const texture=device.createTexture({size:[size,size],format,usage});
  resources.push(texture);
  return texture;
 };
 try{
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  const source=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT;
  const color=create('rgba16float',source),depth=create('r32float',source),motion=create('rgba16float',source);
  const output=create('rgba16float',GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC);
  const buffer=device.createBuffer({size:size*bytesPerRow,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  resources.push(buffer);
  const encoder=device.createCommandEncoder();
  for(const [texture,rgba] of [[color,[.24,.43,.61,1]],[depth,[.8,0,0,0]],[motion,[0,0,0,0]]]){
   encoder.beginRenderPass({colorAttachments:[{view:texture.createView(),loadOp:'clear',storeOp:'store',clearValue:rgba}]}).end();
  }
  device.queue.submit([encoder.finish()]);
  scaler=fidelity.scaler(engine==='fsr3',size,size,size,size);
  scaler.dispatch(color,depth,motion,output,undefined,0,.15,1500,.74,16.7,true);
  const read=device.createCommandEncoder();
  read.copyTextureToBuffer({texture:output},{buffer,bytesPerRow},[size,size]);
  device.queue.submit([read.finish()]);
  validation=device.popErrorScope();
  memory=device.popErrorScope();
  await buffer.mapAsync(GPUMapMode.READ);
  const pixels=new Uint16Array(buffer.getMappedRange());
  const midpoint=(size/2)*(bytesPerRow/2+4);
  const colorWritten=[...pixels.slice(midpoint,midpoint+3)].every(value=>value>0&&value<0x7c00);
  buffer.unmap();
  const error=(await Promise.all([validation,memory])).find(Boolean);
  if(error)throw Error(error.message);
  if(!colorWritten)throw Error('FidelityFX did not produce a valid GPU frame');
 }finally{
  if(!validation){void device.popErrorScope().catch(()=>{});void device.popErrorScope().catch(()=>{});}
  scaler?.free();
  resources.forEach(resource=>resource.destroy());
  fidelity.free();
  device.destroy();
 }
 return true;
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
