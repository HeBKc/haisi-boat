import * as T from 'three';
import {bloomFragment,cloudFragment} from './atmosphere-shaders.js';

const uniform=value=>({value});
let noise;
function cloudNoise(){
  if(noise)return noise;
  const size=64,data=new Uint8Array(size**3);
  const hash=(x,y,z)=>{
    let h=Math.imul(x+73,73856093)^Math.imul(y+151,19349663)^Math.imul(z+297,83492791);
    h=Math.imul(h^(h>>>16),0x45d9f3b);
    return ((h^(h>>>16))>>>0)/4294967295;
  };
  for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let value=0;
    for(const [period,weight] of [[4,.56],[8,.28],[16,.16]]){
      const p=[x,y,z].map(v=>v*period/size),base=p.map(Math.floor),f=p.map((v,i)=>v-base[i]);
      const [a,b,c]=f.map(v=>v*v*(3-2*v));
      let level=0;
      for(let i=0;i<8;i++){
        const dx=i&1,dy=(i>>1)&1,dz=(i>>2)&1;
        level+=hash((base[0]+dx)%period,(base[1]+dy)%period,(base[2]+dz)%period)
          *(dx?a:1-a)*(dy?b:1-b)*(dz?c:1-c);
      }
      value+=level*weight;
    }
    data[x+size*(y+size*z)]=Math.round(value*255);
  }
  noise=new T.Data3DTexture(data,size,size,size);
  noise.format=T.RedFormat;
  noise.minFilter=noise.magFilter=T.LinearFilter;
  noise.wrapS=noise.wrapT=noise.wrapR=T.RepeatWrapping;
  noise.unpackAlignment=1;
  noise.needsUpdate=true;
  return noise;
}

export class AtmospherePost{
  constructor(makePass,makeTarget,display){
    this.target=makeTarget;
    this.display=display;
    this.cloudPass=makePass(cloudFragment,{
      resolution:uniform(new T.Vector2()),cloudNoise:uniform(null),sceneDepth:uniform(null),
      inverseProjection:uniform(new T.Matrix4()),cameraWorld:uniform(new T.Matrix4()),sunDirection:uniform(new T.Vector3()),
      clockTime:uniform(0),cloudSteps:uniform(12),
    });
    this.bloomPass=makePass(bloomFragment,{source:uniform(null),resolution:uniform(new T.Vector2()),threshold:uniform(false)});
  }

  prepare(target,settings,camera,light,time,atPort,render){
    const u=this.display.uniforms;
    const {clouds,fog,bloom}=settings;
    u.useClouds.value=Boolean(clouds);
    u.useFog.value=fog;
    u.useBloom.value=bloom;
    u.atPort.value=atPort;
    u.sceneDepth.value=target.depthTexture;
    u.renderSize.value.set(target.width,target.height);
    u.inverseProjection.value.copy(camera.projectionMatrixInverse);
    camera.updateMatrixWorld();
    u.cameraWorld.value.copy(camera.matrixWorld);
    u.sunDirection.value.copy(light);
    if(!clouds){
      this.cloudTarget?.dispose();this.cloudTarget=null;
      this.cloudPass.uniforms.cloudNoise.value=null;
      u.clouds.value=null;
      return;
    }
    const budget=clouds===2?800:520,scale=Math.min(.48,budget/Math.max(target.width,target.height));
    const w=Math.max(1,Math.round(target.width*scale)),h=Math.max(1,Math.round(target.height*scale));
    this.cloudTarget??=this.target(T.HalfFloatType,false,T.LinearFilter);
    this.cloudTarget.setSize(w,h);
    const cloud=this.cloudPass.uniforms;
    cloud.resolution.value.set(w,h);
    cloud.cloudNoise.value=cloudNoise();
    cloud.sceneDepth.value=target.depthTexture;
    cloud.inverseProjection.value.copy(u.inverseProjection.value);
    cloud.cameraWorld.value.copy(u.cameraWorld.value);
    cloud.sunDirection.value.copy(light);
    cloud.clockTime.value=time;
    cloud.cloudSteps.value=clouds===2?20:12;
    render(this.cloudPass,this.cloudTarget);
    u.clouds.value=this.cloudTarget.texture;
  }

  buildBloom(target,settings,render){
    const u=this.display.uniforms,passes=this.bloomPass.uniforms;
    if(!settings.bloom){
      for(const level of this.levels??[])level.dispose();
      this.levels=null;
      u.bloomNear.value=u.bloomMedium.value=u.bloomFar.value=null;
      return;
    }
    this.levels??=Array.from({length:3},()=>this.target(T.HalfFloatType,false,T.LinearFilter));
    const scale=Math.min(.5,680/Math.max(target.width,target.height));
    for(let i=0;i<this.levels.length;i++){
      const level=this.levels[i],width=Math.max(1,Math.round(target.width*scale/2**i)),height=Math.max(1,Math.round(target.height*scale/2**i));
      level.setSize(width,height);
      passes.resolution.value.set(width,height);
      passes.source.value=(i===0?target:this.levels[i-1]).texture;
      passes.threshold.value=i===0;
      render(this.bloomPass,level);
    }
    [u.bloomNear.value,u.bloomMedium.value,u.bloomFar.value]=this.levels.map(level=>level.texture);
  }

  dispose(){
    this.cloudTarget?.dispose();
    for(const level of this.levels??[])level.dispose();
    this.bloomPass.dispose();
    this.cloudPass.dispose();
  }
}
