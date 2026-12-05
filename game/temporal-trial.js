import * as T from '../vendor/webgpu/three.webgpu.js';
import {Discard,Fn,If,positionGeometry,positionWorld,uniform,vec3,vec4} from '../vendor/webgpu/three.tsl.js';
import {UpscalePass} from '../vendor/webgpu/pmndrs-upscaler.js';
import {significantWaveHeight,spectralFrame,spectralSampler} from './spectral-ocean.js';
import {wave} from './water-waves.js';
import {oceanAxis,liquidBoundary} from './water-geometry.js';
import {waterMaterial,liquidUniforms,TemporalSpray} from './temporal-water.js';
import {createTrialSky,trialSeaFog} from './temporal-look.js';
import {TemporalReflections} from './temporal-reflections.js';
import {requestTemporalDevice} from './graphics-capabilities.js';

const oceanSegments={low:96,standard:104,high:120,ultra:152};
const frameTimeout=8000;

export class TemporalTrial{
  static async create(world,engine='pmndrs'){
    const options={antialias:false,powerPreference:world.mobileGraphics?'low-power':'high-performance'};
    let fidelity,FidelityUpscaler,renderer,pass;
    try{
      if(engine==='pmndrs'){
        options.device=await requestTemporalDevice(navigator.gpu,options.powerPreference);
      }else{
        const bridge=await import('./fidelity-upscaler.js');
        FidelityUpscaler=bridge.FidelityUpscaler;
        fidelity=await bridge.requestFidelity(engine);
        options.device=fidelity.gpu_device();
      }
      renderer=new T.WebGPURenderer(options);
      await renderer.init();
      if(!renderer.backend.isWebGPUBackend)throw Error('WebGPU unavailable');
      pass=new UpscalePass(renderer,{shareVelocityMatrix:!fidelity});
      if(fidelity){
        pass.upscaler.dispose();
        pass.upscaler=new FidelityUpscaler(renderer,fidelity,engine);
      }
      if(!fidelity)pass.applySettings({autoExposure:false});
      return new TemporalTrial(world,renderer,pass,engine,options.device);
    }catch(error){
      pass?.dispose();
      if(!pass)fidelity?.free();
      renderer?.dispose();
      options.device?.destroy();
      throw error;
    }
  }

  constructor(world,renderer,pass,engine,ownedDevice){
    this.world=world;
    this.renderer=renderer;
    this.engine=engine;
    this.completedFrameCount=0;
    this.ownedDevice=ownedDevice;
    this.onGPUError=({error})=>{this.failed=error;};
    renderer.backend.device.addEventListener('uncapturederror',this.onGPUError);
    this.renderer.toneMapping=T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=world.renderer.toneMappingExposure;
    this.pass=pass;
    this.canvas=renderer.domElement;
    this.canvas.className='temporal-trial-canvas';
    this.canvas.hidden=true;
    this.canvas.setAttribute('aria-hidden','true');
    Object.assign(this.canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none'});
    world.host.appendChild(this.canvas);

    this.scene=new T.Scene();
    this.scene.fog=new T.Fog('#9aafb1',700,2800);
    this.camera=new T.PerspectiveCamera();
    this.pairs=new Map();
    this.caps=new Map();
    this.capGeometry=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
    this.materials=new Map();
    this.ambient=new T.HemisphereLight();
    this.sun=new T.DirectionalLight();
    this.fill=new T.DirectionalLight();
    this.scene.add(this.ambient,this.sun,this.sun.target,this.fill);
    this.lamps=[];
    this.lighthouseLights=world.lighthouses.map(()=>{
      const spot=new T.SpotLight(),fill=new T.PointLight();
      this.scene.add(spot,spot.target,fill);
      return {spot,fill};
    });

    this.boundaries=waterMaterial(this.lighthouseLights.map(({spot})=>spot));
    this.ocean=new T.Mesh(this.oceanPatch(),this.boundaries.water);
    this.ocean.frustumCulled=false;
    this.ocean.receiveShadow=true;
    this.mist=uniform(0);
    this.shafts=uniform(0);
    this.localFog=trialSeaFog(this.boundaries.lightDirection,this.boundaries.night,this.mist,this.shafts);
    this.sky=createTrialSky(this.boundaries.lightDirection,this.boundaries.night,this.shafts);
    this.scene.add(this.ocean,this.sky);
    this.spray=new TemporalSpray(renderer,this.scene,world.water.spray);
  }

  oceanPatch(){
    const segments=this.oceanSegments=oceanSegments[this.world.graphics.level];
    const axis=this.axis=oceanAxis(segments,3700,{nearFraction:.5,middleRange:340});
    const spacing=axis.map((_,i)=>(axis[Math.min(segments,i+1)]-axis[Math.max(0,i-1)])*.5);
    this.swellWeights=new Float32Array((segments+1)**2);
    this.windWeights=new Float32Array(this.swellWeights.length);
    const patch=new T.PlaneGeometry(2,2,segments,segments).rotateX(-Math.PI/2);
    const position=patch.attributes.position;
    for(let z=0;z<=segments;z++)for(let x=0;x<=segments;x++){
      const vertex=x+z*(segments+1),step=Math.max(spacing[x],spacing[z]);
      position.setXYZ(vertex,axis[x],0,axis[z]);
      // Match the WebGL ocean's spectral bands to the local vertex spacing.
      this.swellWeights[vertex]=1-T.MathUtils.smoothstep(step,4,18);
      this.windWeights[vertex]=1-T.MathUtils.smoothstep(step,1.1,6);
    }
    position.setUsage(T.DynamicDrawUsage);
    patch.attributes.normal.setUsage(T.DynamicDrawUsage);
    const history=new T.BufferAttribute(new Float32Array(position.count),1).setUsage(T.DynamicDrawUsage);
    patch.setAttribute('previousHeight',history);
    return patch;
  }

  async start(){await this.pass.init();}

  reset(){
    this.trial=null;
    this.time=null;
    this.pass.upscaler.resetHistory();
  }

  hide(){
    if(this.canvas.hidden&&!this.trial)return;
    this.showWebGL();
    this.updateReflections(false);
    this.reset();
  }

  showWebGL(){
    if(this.canvas.hidden)return;
    this.canvas.hidden=true;
    this.notifyRendererChange();
  }

  show(){
    if(!this.canvas.hidden)return;
    this.canvas.hidden=false;
    this.notifyRendererChange();
  }

  notifyRendererChange(){
    this.world.host.dispatchEvent(new Event('haisi-render-capabilities',{bubbles:true}));
  }

  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    this.renderer.backend.device.removeEventListener('uncapturederror',this.onGPUError);
    this.canvas.remove();
    this.spray.dispose();
    this.reflections?.dispose();
    this.boundaries.reflection.emptyReflection.dispose();
    this.sky.material.dispose();
    this.sky.geometry.dispose();
    this.pass.dispose();
    this.ocean.geometry.dispose();
    this.ocean.material.dispose();
    this.capGeometry.dispose();
    for(const mesh of this.caps.values())mesh.material.dispose();
    this.boundaries.field.atlas.value.dispose();
    for(const copy of this.materials.values())copy.dispose();
    for(const {spot,fill} of this.lighthouseLights){spot.dispose();fill.dispose();}
    this.renderer.dispose();
    this.ownedDevice?.destroy();
  }

  resize(ratio){
    const {x,y}=this.world.upscaler.outputSize;
    const pixelBudget=this.world.graphics.level==='ultra'?6000000:this.world.mobileGraphics?1800000:4000000;
    const limit=this.renderer.backend.device.limits.maxTextureDimension2D;
    const scale=Math.min(1,limit/Math.max(x,y,1),Math.sqrt(pixelBudget/Math.max(1,x*y)));
    const width=Math.max(2,Math.floor(x*scale)),height=Math.max(2,Math.floor(y*scale));
    if(width===this.width&&height===this.height&&ratio===this.ratio)return;
    // Validate the resized GPU frame without submitting a concurrent WebGL
    // scene that could reset the browser's shared graphics process.
    this.validateFrame=true;
    this.width=width;this.height=height;this.ratio=ratio;
    this.renderer.setSize(width,height,false);
    this.pass.configure({displayWidth:width,displayHeight:height,ratio});
  }

  material(source){
    if(this.materials.has(source)){
      const copy=this.materials.get(source);
      if(copy.userData.sourceVersion!==source.version){
        copy.copy(source);
        copy.userData.sourceVersion=source.version;
        copy.needsUpdate=true;
      }
      return copy;
    }
    const copy=source.clone();
    // The WebGL renderer adds shader chunks to its materials. The cloned base
    // material retains authored colors and maps without those WebGL callbacks.
    this.materials.set(source,copy);
    copy.userData.sourceVersion=source.version;
    return copy;
  }

  syncMeshes(shadows){
    const world=this.world,seen=new Set(),used=new Set();
    for(const root of [world.boat,world.terrain.root,world.reefs]){
      root.updateMatrixWorld(true);
      root.traverseVisible(node=>{
        if(!node.isMesh)return;
        const materials=Array.isArray(node.material)?node.material:[node.material];
        if(materials.some(material=>material.isShaderMaterial))return;
        seen.add(node);
        for(const material of materials)used.add(material);
        const mapped=Array.isArray(node.material)?materials.map(material=>this.material(material)):this.material(node.material);
        let mesh=this.pairs.get(node);
        if(!mesh){
          mesh=node.isInstancedMesh?new T.InstancedMesh(node.geometry,mapped,node.instanceMatrix.count):new T.Mesh(node.geometry,mapped);
          if(node.isInstancedMesh){
            mesh.instanceMatrix=node.instanceMatrix;
            mesh.instanceColor=node.instanceColor;
          }
          mesh.matrixAutoUpdate=false;
          this.pairs.set(node,mesh);
          this.scene.add(mesh);
        }else mesh.material=mapped;
        if(!Array.isArray(mapped)&&mapped.emissive){
          mapped.emissive.copy(node.material.emissive);mapped.emissiveIntensity=node.material.emissiveIntensity;
        }
        mesh.matrix.copy(node.matrixWorld);
        mesh.matrixWorldNeedsUpdate=true;
        if(node.isInstancedMesh)mesh.count=node.count;
        mesh.castShadow=shadows&&node.castShadow;
        mesh.receiveShadow=shadows&&node.receiveShadow;
        mesh.renderOrder=node.renderOrder;
      });
    }
    for(const [node,mesh] of this.pairs)if(!seen.has(node)){mesh.removeFromParent();this.pairs.delete(node);}
    for(const [source,copy] of this.materials)if(!used.has(source)){copy.dispose();this.materials.delete(source);}
  }

  syncLighthouses(){
    for(const [index,tower] of this.world.lighthouses.entries()){
      const {spot,fill}=this.lighthouseLights[index];
      for(const [light,source] of [[spot,tower.spot],[fill,tower.fill]]){
        source.getWorldPosition(light.position);
        light.visible=source.visible;
        light.color.copy(source.color);
        light.intensity=source.intensity;
        light.distance=source.distance;
        light.decay=source.decay;
      }
      tower.spot.target.getWorldPosition(spot.target.position);
      spot.angle=tower.spot.angle;
      spot.penumbra=tower.spot.penumbra;
      spot.castShadow=tower.spot.castShadow;
      if(spot.castShadow){
        const {shadow}=tower.spot;
        spot.shadow.mapSize.copy(shadow.mapSize);
        spot.shadow.camera.near=shadow.camera.near;
        spot.shadow.bias=shadow.bias;
        spot.shadow.normalBias=shadow.normalBias;
      }
    }
  }

  syncLamps(){
    const sources=this.world.activeBoatLights;
    while(this.lamps.length>sources.length)this.lamps.pop().removeFromParent();
    while(this.lamps.length<sources.length){
      const lamp=new T.PointLight();
      this.lamps.push(lamp);
      this.scene.add(lamp);
    }
    for(const [index,source] of sources.entries()){
      const lamp=this.lamps[index];
      source.getWorldPosition(lamp.position);
      lamp.color.copy(source.color);
      lamp.intensity=source.intensity;
      lamp.distance=source.distance;
      lamp.decay=source.decay;
    }
  }

  syncWater(trial){
    const view=this.world.water;
    view.updateInterior(trial);
    view.updateFloatBounds();
    const {hull,field,floats,waveEnergy,waterFx,speed,lightDirection}=this.boundaries;
    const {uniforms:u,shared}=view;
    lightDirection.value.copy(shared.lightDirection.value);
    this.boundaries.night.value=shared.nightScene.value;
    this.boundaries.waterTint.value.copy(shared.waterTint.value);
    this.boundaries.absorption.value.copy(shared.waterAbsorption.value);
    this.boundaries.transmission.value=shared.waterTransmission.value;
    this.boundaries.lamp.value.copy(shared.waterLamp.value);
    hull.count.value=shared.hullCount.value;
    hull.length.value=shared.hullLength.value;
    hull.beam.value=shared.hullBeam.value;
    hull.inverse.value.copy(shared.hullInverse.value);
    hull.sections.array=shared.hullSection.value;
    hull.flare.array=shared.hullFlare.value;
    floats.count.value=u.floatCount.value;
    floats.inverse.array=u.floatInverse.value;
    floats.size.array=u.floatBox.value;
    field.count.value=u.fieldCount.value;
    field.origin.array=u.fieldOrigin.value;
    field.dims.array=u.fieldDims.value;
    field.spacing.array=u.fieldSpacing.value;
    field.tile.array=u.fieldTile.value;
    field.inverse.array=u.fieldInverse.value;
    const atlas=u.waterAtlas.value;
    if(this.sourceAtlas!==atlas){
      const previous=field.atlas.value;
      // Use the same byte layout, origin and texel coordinates as WebGL.
      const {data,width,height}=atlas.image;
      const next=new T.DataTexture(data,width,height,T.RGFormat);
      next.minFilter=next.magFilter=T.LinearFilter;
      next.needsUpdate=true;
      field.atlas.value=next;
      field.size.value.set(width,height);
      this.sourceAtlas=atlas;
      previous.dispose();
    }
    const environment=trial.environment;
    this.boundaries.updateSpectrum(environment.oceanModel==='spectrum'?spectralFrame(environment,trial.time):null);
    speed.value=Math.hypot(trial.velocity[0],trial.velocity[2]);
    waveEnergy.value=environment.oceanModel==='spectrum'?significantWaveHeight(environment)*.54:environment.wave;
    waterFx.value=this.world.graphics.effects?this.world.graphics.water.detail:0;
    this.syncCaps(view.caps);
  }

  syncCaps(caps){
    const {hull,fieldValue,hullDistance}=this.boundaries;
    for(const [id,cap] of caps){
      let mesh=this.caps.get(id);
      if(!cap.visible){
        if(mesh)mesh.visible=false;
        continue;
      }
      const u=cap.material.uniforms;
      if(!mesh){
        const material=new T.MeshPhysicalNodeMaterial({color:0x1d5965,roughness:.31,side:T.DoubleSide});
        const values=liquidUniforms();
        material.positionNode=vec3(positionGeometry.x,positionGeometry.y.add(positionGeometry.xz.dot(values.slope)),positionGeometry.z);
        material.colorNode=Fn(()=>{
          const world=vec4(positionWorld,1).toVar();
          If(values.parametric,()=>{
            const p=hull.inverse.mul(world).xyz.toVar();
            If(p.x.lessThan(values.bayRange.x).or(p.x.greaterThan(values.bayRange.y)).or(hullDistance(p).greaterThan(.005)),()=>{Discard();});
          }).Else(()=>{
            const cell=values.inverse.mul(world).xyz.sub(values.origin).div(values.spacing);
            If(fieldValue(cell,values.dims,values.tile).lessThan(liquidBoundary),()=>{Discard();});
          });
          return vec3(.017,.115,.145);
        })();
        mesh=new T.Mesh(this.capGeometry,material);
        mesh.userData.water=values;
        mesh.frustumCulled=false;
        this.caps.set(id,mesh);
        this.scene.add(mesh);
      }
      mesh.visible=true;
      mesh.position.copy(cap.position);
      mesh.scale.copy(cap.scale);
      const v=mesh.userData.water;
      v.slope.value.copy(u.slope.value).multiplyScalar(cap.scale.x);
      v.parametric.value=Boolean(u.parametric.value);
      v.bayRange.value.copy(u.bayRange.value);
      v.inverse.value.copy(u.regionInverse.value);
      v.origin.value.copy(u.regionOrigin.value);
      v.dims.value.copy(u.regionDims.value);
      v.spacing.value=u.regionSpacing.value;
      v.tile.value.copy(u.regionTile.value);
    }
    for(const [id,mesh] of this.caps){
      if(caps.has(id))continue;
      mesh.removeFromParent();
      mesh.material.dispose();
      this.caps.delete(id);
    }
  }

  updateReflections(active=true){
    const graphics=this.world.graphics;
    const reflected=active&&(graphics.optics||graphics.temporalHigh&&this.world.qualitySettings.lighting==='auto');
    const refracted=active&&(graphics.refraction||graphics.temporalHigh&&this.world.qualitySettings.refraction==='auto');
    const fog=active&&(graphics.temporalHigh||graphics.level==='ultra'||graphics.localSeaMist);
    const {reflection,refraction}=this.boundaries;
    if(reflected===reflection.enabled.value&&refracted===refraction.enabled.value&&fog===Boolean(this.scene.fogNode))return;
    if(reflected||refracted){
      this.reflections??=new TemporalReflections(this);
      reflection.map.value=reflected?this.reflections.result.texture:reflection.emptyReflection;
      refraction.map.value=refracted?this.reflections.transmitted.texture:reflection.emptyReflection;
    }else{
      reflection.map.value=reflection.emptyReflection;
      refraction.map.value=reflection.emptyReflection;
      this.reflections?.dispose();
      this.reflections=null;
    }
    this.scene.fogNode=fog?this.localFog:null;
    reflection.enabled.value=reflected;
    refraction.enabled.value=refracted;
    this.pass.upscaler.resetHistory();
  }

  updateOceanNormals(){
    const {position,normal}=this.ocean.geometry.attributes;
    const axis=this.axis,stride=axis.length,last=stride-1;
    // The grid has unequal spacing. Finite differences in world metres
    // avoid the bias toward the largest triangles at each LOD transition.
    for(let z=0;z<stride;z++)for(let x=0;x<stride;x++){
      const left=Math.max(0,x-1),right=Math.min(last,x+1);
      const back=Math.max(0,z-1),front=Math.min(last,z+1);
      const dx=(position.getY(right+z*stride)-position.getY(left+z*stride))/(axis[right]-axis[left]);
      const dz=(position.getY(x+front*stride)-position.getY(x+back*stride))/(axis[front]-axis[back]);
      const length=Math.hypot(dx,1,dz);
      normal.setXYZ(x+z*stride,-dx/length,1/length,-dz/length);
    }
    normal.needsUpdate=true;
  }

  render(ratio,now,present=true){
    if(this.failed)throw this.failed;
    if(this.framePending){
      if(now-this.frameStarted>this.frameDeadline)throw Error('WebGPU 出帧超时');
      return !this.canvas.hidden;
    }
    this.resize(ratio);
    const {world,camera,ambient,sun,fill,ocean}=this;
    const trial=world.trial,settings=world.qualitySettings;
    if(this.settings!==settings){
      this.settings=settings;
      this.validateFrame=true;
    }
    if(this.oceanSegments!==oceanSegments[world.graphics.level]){
      this.validateFrame=true;
      this.updateReflections(false);
      ocean.geometry.dispose();
      ocean.geometry=this.oceanPatch();
      this.reset();
    }
    const cameraCut=this.view!==world.view||this.trial!==trial||this.sunElevation!==world.sunElevation||this.night!==world.night||now-this.last>400;
    if(cameraCut)this.reset();
    this.view=world.view;
    this.sunElevation=world.sunElevation;
    this.night=world.night;
    this.trial=trial;
    this.renderer.toneMappingExposure=world.renderer.toneMappingExposure;
    this.renderer.toneMapping=world.renderer.toneMapping;
    this.scene.environment=world.scene.environment;
    this.scene.environmentIntensity=world.scene.environmentIntensity;
    this.scene.fog.color.copy((world.scene.fog??world.openWaterFog).color);
    camera.position.copy(world.camera.position);
    camera.quaternion.copy(world.camera.quaternion);
    camera.near=world.camera.near;camera.far=Math.min(12000,world.camera.far);
    camera.fov=world.camera.fov;camera.aspect=world.camera.aspect;
    camera.updateProjectionMatrix();
    this.sky.position.copy(camera.position);
    for(const [light,source] of [[ambient,world.ambient],[sun,world.sun],[fill,world.waterFill]]){
      light.position.copy(source.position);light.color.copy(source.color);light.intensity=source.intensity;
      light.visible=source.visible;
    }
    ambient.groundColor.copy(world.ambient.groundColor);
    sun.target.position.copy(world.sun.target.position);
    const shadows=world.graphics.shadows>0&&(world.graphics.level==='ultra'||settings.shadow!=='auto');
    const lighthouseShadows=world.lighthouses.some(({spot})=>spot.visible&&spot.castShadow);
    sun.castShadow=shadows;
    this.renderer.shadowMap.enabled=shadows||lighthouseShadows;
    if(shadows){
      const size=Math.min(world.graphics.shadows,2048);
      if(size!==sun.shadow.mapSize.x){
        sun.shadow.map?.dispose();
        sun.shadow.map=null;
        sun.shadow.mapSize.set(size,size);
      }
      const {left,right,bottom,top,near,far}=world.sun.shadow.camera;
      Object.assign(sun.shadow.camera,{left,right,bottom,top,near,far});
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.bias=world.sun.shadow.bias;
      sun.shadow.normalBias=world.sun.shadow.normalBias;
    }
    this.syncLamps();
    this.syncLighthouses();
    this.mist.value=Number(world.graphics.localSeaMist);
    this.shafts.value=Number(world.graphics.shafts);
    this.syncMeshes(shadows||lighthouseShadows);
    this.syncWater(trial);
    world.water.spray.update(trial,world.elapsed,trial.environment,world.water.uniforms.waveOffset.value,
      world.water.shared.lightDirection.value);
    const {time,environment}=trial;
    const x=Math.floor(world.boat.position.x/16)*16,z=Math.floor(world.boat.position.z/16)*16;
    if(!present||this.time!==time||this.environment!==environment||ocean.position.x!==x||ocean.position.z!==z||this.paused!==trial.paused){
      const sample=environment.oceanModel==='spectrum'?spectralSampler(environment,time):(x,z)=>wave(x,z,time,environment);
      const vertices=ocean.geometry.attributes.position;
      const previous=ocean.geometry.attributes.previousHeight;
      const moved=this.time===null||ocean.position.x!==x||ocean.position.z!==z;
      if(moved&&this.time!==null)this.pass.upscaler.resetHistory();
      ocean.position.set(x,0,z);
      for(let i=0;i<vertices.count;i++){
        const height=sample(x+vertices.getX(i),z+vertices.getZ(i),this.swellWeights[i],this.windWeights[i]);
        previous.setX(i,moved?height:vertices.getY(i));
        vertices.setY(i,height);
      }
      vertices.needsUpdate=true;previous.needsUpdate=true;
      this.updateOceanNormals();
      this.time=time;this.environment=environment;this.paused=trial.paused;
      this.waveHistoryMoved=!moved;
    }else if(this.waveHistoryMoved){
      const {position,previousHeight}=ocean.geometry.attributes;
      for(let i=0;i<position.count;i++)previousHeight.setX(i,position.getY(i));
      previousHeight.needsUpdate=true;
      this.waveHistoryMoved=false;
    }
    const device=this.renderer.backend.device;
    const warming=this.canvas.hidden||this.validateFrame;
    this.validateFrame=false;
    if(warming){
      device.pushErrorScope('out-of-memory');
      device.pushErrorScope('validation');
    }
    let submitted=false;
    try{
      this.updateReflections();
      if(this.boundaries.reflection.enabled.value||this.boundaries.refraction.enabled.value)this.reflections.render(this);
      this.spray.update(this.pass,camera);
      this.pass.renderScene(this.scene,camera,this.last?Math.min(.1,(now-this.last)/1000):1/60);
      this.last=now;
      submitted=true;
    }finally{
      const checks=warming?[device.popErrorScope(),device.popErrorScope()]:[];
      this.frameStarted=now;
      this.frameDeadline=warming?30000:frameTimeout;
      this.framePending=Promise.all([...checks,device.queue.onSubmittedWorkDone()]).then(results=>{
        const error=results.find(Boolean);
        if(error)throw error;
        if(submitted&&!this.disposed&&!this.failed&&this.trial===trial&&this.world.trial===trial){
          this.completedFrameDuration=performance.now()-this.frameStarted;
          this.completedFrameCount++;
          if(present&&(warming||this.canvas.hidden))this.show();
        }
      }).catch(error=>{this.failed=error;}).finally(()=>{this.framePending=null;});
    }
    return !this.canvas.hidden;
  }
}
