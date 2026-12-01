import * as T from '../vendor/webgpu/three.webgpu.js';
import {Fn,cameraPosition,fog,mix,positionWorld,smoothstep,vec3} from '../vendor/webgpu/three.tsl.js';
import {seaLook} from './trial-look.js';

export function seaSky(ray,light){
  const day=smoothstep(.16,.73,light.y);
  const horizon=mix(vec3(...seaLook.horizonWarm),vec3(...seaLook.horizonDay),day);
  const zenith=mix(vec3(...seaLook.zenithWarm),vec3(...seaLook.zenithDay),day);
  const halo=ray.dot(light).max(0).pow(24).mul(mix(1,.46,day));
  return mix(horizon,zenith,ray.y.clamp(0,1).pow(.42)).add(vec3(...seaLook.halo).mul(halo));
}

export function createTrialSky(light){
  const material=new T.MeshBasicNodeMaterial({side:T.BackSide,depthTest:false,depthWrite:false,fog:false});
  material.colorNode=Fn(()=>{
    const ray=positionWorld.sub(cameraPosition).normalize().toVar();
    const disk=smoothstep(.999976,.999991,ray.dot(light));
    return seaSky(ray,light).add(vec3(...seaLook.glint).mul(disk).mul(3.5));
  })();
  const mesh=new T.Mesh(new T.SphereGeometry(2000,24,12),material);
  mesh.frustumCulled=false;
  mesh.renderOrder=-1000;
  return mesh;
}

export function trialSeaFog(light){
  const factor=Fn(()=>{
    const cameraHeight=cameraPosition.y.max(0);
    const surfaceHeight=positionWorld.y.max(0);
    const distance=positionWorld.distance(cameraPosition).toVar();
    // Simpson integration through an exponential sea-level layer. Nearby
    // geometry still receives ordinary distance haze without a fog plane.
    const density=height=>height.mul(-1/38).exp();
    const seaLayer=density(cameraHeight).add(density(surfaceHeight))
      .add(density(cameraHeight.add(surfaceHeight).mul(.5)).mul(4)).div(6);
    const opticalDepth=distance.mul(.00022).add(distance.sub(18).max(0).mul(.0024).mul(seaLayer));
    return opticalDepth.negate().exp().oneMinus();
  })();
  return fog(seaSky(vec3(0),light),factor);
}

export function temporalWaterNormal(normal,eye){
  return mix(vec3(0,1,0),normal,smoothstep(.015,.105,eye.y)).normalize();
}
