import * as T from '../vendor/webgpu/three.webgpu.js';
import {Fn,If,cameraPosition,fog,mix,positionWorld,smoothstep,vec3,wgslFn} from '../vendor/webgpu/three.tsl.js';
import {seaLook} from './trial-look.js';

const visibleNight=wgslFn(`
fn nightFeatures(ray:vec3f, moon:vec3f) -> vec3f {
  let coord=vec2f(atan2(ray.z,ray.x)*.15915494+.5,asin(clamp(ray.y,-1.,1.))*.31830989+.5)*vec2f(360.,210.);
  let seed=fract(sin(dot(floor(coord),vec2f(127.1,311.7)))*43758.5453);
  let offset=fract(seed*vec2f(34.91,509.7))*.54+.23;
  let width=clamp(length(fwidth(coord)),.08,.38);
  let star=(1.-smoothstep(.025,.025+width,length(fract(coord)-offset)))*smoothstep(.949,.995,seed)*
    smoothstep(.05,.38,ray.y)*(1.-smoothstep(.94,1.,ray.y));
  let disk=smoothstep(.99992,.99996,dot(ray,moon));
  let limb=normalize(cross(moon,vec3f(0.,1.,0.)));
  let terminator=smoothstep(-.005,-.0003,dot(ray,limb));
  return vec3f(.64,.75,1.)*star+vec3f(.63,.77,1.)*disk*(.05+2.3*terminator);
}`);

export function seaSky(ray,light,night){
  const day=smoothstep(.16,.73,light.y);
  const horizon=mix(vec3(...seaLook.horizonWarm),vec3(...seaLook.horizonDay),day);
  const zenith=mix(vec3(...seaLook.zenithWarm),vec3(...seaLook.zenithDay),day);
  const halo=ray.dot(light).max(0).pow(24).mul(mix(1,.46,day));
  const rise=ray.y.clamp(0,1).pow(.42);
  const daySky=mix(horizon,zenith,rise).add(vec3(...seaLook.halo).mul(halo));
  const nightSky=mix(vec3(...seaLook.nightHorizon),vec3(...seaLook.nightZenith),rise)
    .add(vec3(...seaLook.moon).mul(ray.dot(light).max(0).pow(38)).mul(.075));
  return mix(daySky,nightSky,night);
}

export function createTrialSky(light,night){
  const material=new T.MeshBasicNodeMaterial({side:T.BackSide,depthTest:false,depthWrite:false,fog:false});
  material.colorNode=Fn(()=>{
    const ray=positionWorld.sub(cameraPosition).normalize().toVar();
    const disk=smoothstep(.999976,.999991,ray.dot(light));
    const color=seaSky(ray,light,night).toVar();
    If(night.greaterThan(.5),()=>{color.addAssign(visibleNight({ray,moon:light}));})
      .Else(()=>{color.addAssign(vec3(...seaLook.glint).mul(disk).mul(3.5));});
    return color;
  })();
  const mesh=new T.Mesh(new T.SphereGeometry(2000,24,12),material);
  mesh.frustumCulled=false;
  mesh.renderOrder=-1000;
  return mesh;
}

export function trialSeaFog(light,night){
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
  return fog(seaSky(vec3(0),light,night),factor);
}

export function temporalWaterNormal(normal,eye){
  return mix(vec3(0,1,0),normal,smoothstep(.015,.105,eye.y)).normalize();
}
