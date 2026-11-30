import * as T from 'three';
import {easuFragment,rcasFragment} from './fsr1-shaders.js';
import {loadPreferences,storePreferences,upscaleChoices} from './preferences.js';
import {AtmospherePost} from './atmosphere-post.js';
import {atmosphereDisplay} from './atmosphere-shaders.js';
import {skyPanoramaUniforms} from './sky-panorama.js';

const vertexShader=`
in vec3 position;
void main(){gl_Position=vec4(position.xy,0.,1.);}
`;

// FSR 1 operates on perceptual RGB after tone mapping. Keeping this pass at
// input resolution avoids repeating the color transform for each EASU tap.
const displayFragment=`
uniform sampler2D source;
${T.ShaderChunk.tonemapping_pars_fragment}
${T.ShaderChunk.colorspace_pars_fragment}
${atmosphereDisplay}
out vec4 outputColor;
void main(){
  vec3 linear=texelFetch(source,ivec2(gl_FragCoord.xy),0).rgb;
  linear=atmosphereColor(linear,gl_FragCoord.xy/renderSize);
  outputColor=sRGBTransferOETF(vec4(ACESFilmicToneMapping(linear),1.));
}
`;

function pass(fragmentShader,uniforms){
  const precision='precision highp float;\nprecision highp int;\nprecision highp sampler3D;\n';
  return new T.RawShaderMaterial({vertexShader:precision+vertexShader,fragmentShader:precision+fragmentShader,uniforms,
    glslVersion:T.GLSL3,precision:'highp',toneMapped:false,depthTest:false,depthWrite:false,
    blending:T.NoBlending});
}

function target(type,depthBuffer=false,filter=T.NearestFilter){
  return new T.WebGLRenderTarget(1,1,{type,depthBuffer,stencilBuffer:false,
    minFilter:filter,magFilter:filter});
}

export class SpatialUpscaler{
  constructor(renderer){
    this.renderer=renderer;
    this.supported=renderer.extensions.has('EXT_color_buffer_float')||
      renderer.extensions.has('EXT_color_buffer_half_float');
    this.renderSize=new T.Vector2();
    this.outputSize=new T.Vector2();
  }

  resize(scale,settings={}){
    const {renderer,renderSize,outputSize}=this;
    renderer.getDrawingBufferSize(outputSize);
    renderSize.copy(outputSize);
    this.postSettings=settings;
    this.spatial=scale>1;
    if(!this.supported||(!this.spatial&&!settings.clouds&&!settings.fog&&!settings.bloom)||outputSize.x<2||outputSize.y<2){
      this.release();
      return;
    }
    renderSize.set(Math.max(1,Math.round(outputSize.x/scale)),Math.max(1,Math.round(outputSize.y/scale)));
    if(!this.input){
      this.input=target(T.HalfFloatType,true,T.LinearFilter);
      this.input.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
      this.displayPass=pass(displayFragment,{source:{value:this.input.texture},toneMappingExposure:{value:1},
        renderSize:{value:new T.Vector2()},sceneDepth:{value:null},clouds:{value:null},
        bloomNear:{value:null},bloomMedium:{value:null},bloomFar:{value:null},
        useClouds:{value:false},useBloom:{value:false},useFog:{value:false},atPort:{value:false},
        atmosphere:{value:1},...skyPanoramaUniforms(),
        inverseProjection:{value:new T.Matrix4()},cameraWorld:{value:new T.Matrix4()},sunDirection:{value:new T.Vector3()},
      });
      this.post=new AtmospherePost(pass,target,this.displayPass);
      this.scene=new T.Scene();
      this.camera=new T.Camera();
      this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.displayPass);
      this.quad.frustumCulled=false;
      this.scene.add(this.quad);
    }
    this.input.setSize(renderSize.x,renderSize.y);
    if(this.spatial){
      if(!this.display){
        this.display=target(T.UnsignedByteType);
        this.upscaled=target(T.UnsignedByteType);
        this.easu=pass(easuFragment,{source:{value:this.display.texture},sourcePerOutput:{value:new T.Vector2()}});
        this.rcas=pass(rcasFragment,{source:{value:this.upscaled.texture},sharpness:{value:.65}});
      }
      this.display.setSize(renderSize.x,renderSize.y);
      this.upscaled.setSize(outputSize.x,outputSize.y);
      this.easu.uniforms.sourcePerOutput.value.copy(renderSize).divide(outputSize);
    }else this.releaseSpatial();
    const previous=renderer.getRenderTarget();
    const gl=renderer.getContext();
    try{
      renderer.setRenderTarget(this.input);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
        this.supported=false;
        renderSize.copy(outputSize);
      }
    }finally{renderer.setRenderTarget(previous);}
    if(!this.supported)this.release();
  }

  present(sceneCamera,light,time,atPort,sky,shafts){
    if(!this.input)return;
    const {renderer,scene,camera,quad}=this;
    this.displayPass.uniforms.toneMappingExposure.value=renderer.toneMappingExposure;
    if(sky?.skyPanorama){
      this.displayPass.uniforms.skyPanorama.value=sky.skyPanorama.value;
      this.displayPass.uniforms.skyPanoramaBlend.value=sky.skyPanoramaBlend.value;
    }
    const render=(material,output)=>{
      quad.material=material;
      renderer.setRenderTarget(output);
      renderer.render(scene,camera);
    };
    try{
      this.post.prepare(this.input,this.postSettings,sceneCamera,light,time,atPort,render);
      if(shafts?.locate(sceneCamera)){
        renderer.setRenderTarget(this.input);
        // The shaft mask reads depth into a separate target before the blend.
        shafts.draw(renderer,sceneCamera,this.input.depthTexture,this.renderSize,this.post.cloudTarget?.texture);
      }
      this.post.buildBloom(this.input,this.postSettings,render);
      render(this.displayPass,this.display??null);
      if(this.spatial){render(this.easu,this.upscaled);render(this.rcas,null);}
    }finally{renderer.setRenderTarget(null);}
  }

  release(){
    if(!this.input)return;
    this.releaseSpatial();
    this.post.dispose();
    for(const resource of [this.input,this.displayPass,this.quad.geometry])resource.dispose();
    this.input=this.displayPass=this.quad=this.scene=this.camera=this.post=null;
  }

  releaseSpatial(){
    if(!this.display)return;
    for(const resource of [this.display,this.upscaled,this.easu,this.rcas])resource.dispose();
    this.display=this.upscaled=this.easu=this.rcas=null;
  }
}

export function bindUpscaleSelect(select,upscaler,apply){
  select.replaceChildren(...upscaleChoices.map(([value,label])=>new Option(label,value)));
  select.value=loadPreferences().upscale;
  const refresh=()=>{
    apply(select.value);
    select.disabled=!upscaler.supported;
    if(select.disabled){select.value='off';select.title='当前图形设备使用原始画面';}
  };
  select.onchange=()=>{
    storePreferences({...loadPreferences(),upscale:select.value});
    refresh();
  };
  refresh();
  return refresh;
}
