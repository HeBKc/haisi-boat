import * as T from 'three';
import { HULL } from './structure.js';
import { partDimensions } from './design.js';
import { timberSurface } from './timber-flood.js';
import { buildWaterAtlas, oceanAxis, waterAtlasChannels } from './water-geometry.js';
import { waveTerms } from './water-waves.js';
import { WaterSpray } from './water-spray.js';
import {skyPanoramaUniforms} from './sky-panorama.js';
import {waterProfiles} from './scene-color.js';
import { spectralFrame, spectralSize, spectralLengths, significantWaveHeight } from './spectral-ocean.js';
import { hullStations, oceanFields, oceanVertex, oceanFragment, liquidVertex, liquidFragment } from './water-shaders.js';

const uniform = value => ({value});
const slots = (n, make) => Array.from({length:n},make);

function oceanGeometry(segments) {
  const geometry=new T.PlaneGeometry(1800,1800,segments,segments).rotateX(-Math.PI/2);
  const positions=geometry.getAttribute('position'),axis=oceanAxis(segments,45000);
  const spacing=new Float32Array(positions.count);
  for(let z=0;z<=segments;z++)for(let x=0;x<=segments;x++){
    const vertex=z*(segments+1)+x;
    positions.setXYZ(vertex,axis[x],0,axis[z]);
    spacing[vertex]=Math.max(axis[Math.min(segments,x+1)]-axis[Math.max(0,x-1)],
      axis[Math.min(segments,z+1)]-axis[Math.max(0,z-1)])*.5;
  }
  geometry.setAttribute('waveSpacing',new T.BufferAttribute(spacing,1));
  return geometry;
}

function matrixFor(trial,owner,matrix) {
  const group=trial.partGroup.get(owner);
  const origin=trial.bodyOrigin(group);
  return matrix.compose(new T.Vector3(origin.x,origin.y,origin.z),
    new T.Quaternion(...group.body.quaternion.toArray()),new T.Vector3(1,1,1)).invert();
}

function putField(field,origin,dims,spacing,tile) {
  origin.value.set(...field.origin);
  dims.value.set(...field.n);
  spacing.value=field.resolution;
  tile.value.set(field.offset,field.columns);
}

export class WaterView {
  constructor(world) {
    this.world=world;
    const texture=new T.DataTexture(new Uint8Array(waterAtlasChannels),1,1,T.RGFormat);
    texture.needsUpdate=true;
    const shared={
      waterAtlas:uniform(texture),atlasSize:uniform(new T.Vector2(1,1)),
      hullCount:uniform(0),hullLength:uniform(1),hullBeam:uniform(1),hullInverse:uniform(new T.Matrix4()),
      hullSection:uniform(slots(hullStations,()=>new T.Vector4())),hullFlare:uniform(new Float32Array(hullStations)),
      time:uniform(0),detail:uniform(0),trialGrade:uniform(0),atmosphere:uniform(0),lightDirection:uniform(world.lightOffset.clone().normalize()),
      ...skyPanoramaUniforms(),
      optical:uniform(0),refraction:uniform(0),opticalQuality:uniform(0),nightScene:uniform(0),waterLamp:uniform(new T.Vector4()),sceneColor:uniform(null),sceneDepth:uniform(null),
      waterCaustics:uniform(false),softReflections:uniform(false),
      waterTint:uniform(new T.Vector3(...waterProfiles.coastal.tint)),
      waterAbsorption:uniform(new T.Vector3(...waterProfiles.coastal.absorption)),waterTransmission:uniform(waterProfiles.coastal.transmission),
      sceneProjection:uniform(new T.Matrix4()),
    };
    this.shared=shared;
    this.uniforms={
      ...T.UniformsUtils.clone(T.UniformsLib.lights),...shared,
      amplitude:uniform(.09),waveCount:uniform(0),waveTerms:uniform(slots(7,()=>new T.Vector4())),
      waterEffect:uniform(0),detail:uniform(0),rippleWind:uniform(new T.Vector2(1,0)),shoreMotion:uniform(0),
      waveEnergy:uniform(0),
      wakeInverse:uniform(new T.Matrix4()),wakeLength:uniform(0),
      floatCount:uniform(0),floatInverse:uniform(slots(6,()=>new T.Matrix4())),
      floatBox:uniform(slots(6,()=>new T.Vector3())),
      useSpectrum:uniform(false),swellMap:uniform(null),windWaveMap:uniform(null),
      swellSlopeMap:uniform(null),windSlopeMap:uniform(null),
      oceanFogMode:uniform(0),oceanFogColor:uniform(new T.Color()),oceanFogRange:uniform(new T.Vector3()),
      spectrumLength:uniform(new T.Vector2(...spectralLengths)),spectrumBlend:uniform(0),waveOffset:uniform(new T.Vector2()),
      fieldCount:uniform(0),fieldOrigin:uniform(slots(oceanFields,()=>new T.Vector3())),
      fieldDims:uniform(slots(oceanFields,()=>new T.Vector3())),fieldSpacing:uniform(new Float32Array(oceanFields)),
      fieldTile:uniform(slots(oceanFields,()=>new T.Vector2())),fieldInverse:uniform(slots(oceanFields,()=>new T.Matrix4())),
    };
    this.ocean=new T.Mesh(oceanGeometry(96),new T.ShaderMaterial({
      uniforms:this.uniforms,vertexShader:oceanVertex,fragmentShader:oceanFragment,lights:true,
    }));
    this.ocean.frustumCulled=false;
    this.ocean.receiveShadow=true;
    this.surfaces=new T.Group();
    this.plane=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
    this.caps=new Map();
    this.floats=[];
    this.dockEnvironment={oceanModel:'classic',wave:.09,wind:2,windAngle:120};
    world.scene.add(this.ocean,this.surfaces);
    this.spray=new WaterSpray(world);
  }

  setQuality(graphics) {
    const segments=graphics.water.segments;
    if(this.ocean.geometry.parameters.widthSegments!==segments){
      this.ocean.geometry.dispose();
      this.ocean.geometry=oceanGeometry(segments);
    }
    this.uniforms.waterEffect.value=graphics.effects?graphics.water.detail:0;
    this.shared.detail.value=Number(graphics.detail&&graphics.effects);
    this.uniforms.detail.value=Number(graphics.water.detail>=2&&graphics.effects);
    this.shared.optical.value=Number(graphics.optics);
    this.shared.refraction.value=Number(graphics.refraction);
    this.shared.opticalQuality.value=Number(graphics.level==='ultra');
    this.shared.waterCaustics.value=graphics.waterCaustics;
    this.shared.softReflections.value=graphics.softReflections;
    const profile=waterProfiles[this.world.qualitySettings.waterClarity]??waterProfiles.coastal;
    this.shared.waterTint.value.set(...profile.tint);
    this.shared.waterAbsorption.value.set(...profile.absorption);
    this.shared.waterTransmission.value=profile.transmission;
    if(!graphics.optics&&!graphics.refraction&&!graphics.shafts&&graphics.ambientOcclusion==='off'&&graphics.globalIllumination==='off'&&this.target){
      this.target.dispose();
      this.target=null;
      this.shared.sceneDepth.value=this.shared.sceneColor.value=null;
    }
  }

  reset(trial) {
    this.spray.clear();
    this.floats=(trial?.design.parts||[]).filter(part=>part.type==='float').slice(0,6);
    this.uniforms.floatCount.value=this.floats.length;
    this.floats.forEach((part,i)=>this.uniforms.floatBox.value[i].fromArray(partDimensions(part,trial.design.hull)));
    this.cachedTimber=null;
    this.fields=null;
    this.clearCaps();
    this.uniforms.fieldCount.value=0;
    const hull=trial?.design.hull;
    this.shared.hullCount.value=hull&&hull.enabled!==false ? Math.min(hullStations,hull.stations.length) : 0;
    if(!this.shared.hullCount.value)return;
    this.shared.hullLength.value=hull.length;
    this.shared.hullBeam.value=Math.max(...hull.stations.map(station=>station.width*.5));
    hull.stations.slice(0,hullStations).forEach(({u,width,keel,sheer,flare},i)=>{
      this.shared.hullSection.value[i].set(u,width,keel,sheer);
      this.shared.hullFlare.value[i]=flare;
    });
  }

  clearCaps() {
    for(const node of this.caps.values()){
      node.removeFromParent();
      node.material.dispose();
    }
    this.caps.clear();
  }

  updateAtlas(trial) {
    if(this.cachedTimber===trial.timber)return;
    this.cachedTimber=trial.timber;
    this.clearCaps();
    const u=this.uniforms;
    const {width,height,data,sea,chambers}=buildWaterAtlas(trial.timber.grids||[],this.world.renderer.capabilities.maxTextureSize);
    this.fields={sea,chambers};
    const texture=new T.DataTexture(data,width,height,T.RGFormat);
    texture.minFilter=texture.magFilter=T.LinearFilter;
    texture.needsUpdate=true;
    u.waterAtlas.value.dispose();
    u.waterAtlas.value=texture;
    u.atlasSize.value.set(width,height);
    u.fieldCount.value=sea.length;
    sea.forEach((field,i)=>{
      u.fieldOrigin.value[i].set(...field.origin);
      u.fieldDims.value[i].set(...field.n);
      u.fieldSpacing.value[i]=field.resolution;
      u.fieldTile.value[i].set(field.offset,field.columns);
    });
  }

  cap(id) {
    if(this.caps.has(id))return this.caps.get(id);
    const node=new T.Mesh(this.plane,new T.ShaderMaterial({
      uniforms:{
        ...this.shared,parametric:uniform(0),slope:uniform(new T.Vector2()),bayRange:uniform(new T.Vector2()),
        regionOrigin:uniform(new T.Vector3()),regionDims:uniform(new T.Vector3()),regionSpacing:uniform(1),
        regionTile:uniform(new T.Vector2(0,1)),regionInverse:uniform(new T.Matrix4()),
      },
      vertexShader:liquidVertex,fragmentShader:liquidFragment,side:T.DoubleSide,
      transparent:true,depthWrite:false,forceSinglePass:true,
    }));
    node.frustumCulled=false;
    node.renderOrder=20;
    this.caps.set(id,node);
    this.surfaces.add(node);
    return node;
  }

  updateTimberCaps(trial) {
    for(const chamber of trial.timber.chambers){
      const field=this.fields.chambers.get(chamber.id),liquid=trial.timberLiquids.get(chamber.id);
      if(!field||!Number.isFinite(liquid?.level)||(trial.timberWater.get(chamber.id)||0)<.001){
        const node=this.caps.get(chamber.id);
        if(node)node.visible=false;
        continue;
      }
      const node=this.cap(chamber.id),u=node.material.uniforms;
      node.visible=true;
      putField(field,u.regionOrigin,u.regionDims,u.regionSpacing,u.regionTile);
      matrixFor(trial,chamber.owner,u.regionInverse.value);
      const bounds=field.n.map(n=>n*field.resolution);
      const center=field.origin.map((v,i)=>v+bounds[i]*.5);
      const [x,,z]=trial.world(center,chamber.owner);
      node.position.set(x,timberSurface(liquid,x,z),z);
      const radius=Math.hypot(...bounds)*.5;
      node.scale.set(radius,1,radius);
      u.slope.value.set(...(liquid.slope||[0,0]));
    }
  }

  updateHullCaps(trial) {
    const hull=trial.design.hull;
    const [roll,,pitch]=trial.angles;
    const rollSlope=Math.tan(roll),pitchSlope=Math.tan(pitch);
    const tilt=new T.Vector3(pitchSlope,1,rollSlope).applyQuaternion(new T.Quaternion(...trial.quaternion));
    const slope=Math.abs(tilt.y)>.10?[-tilt.x/tilt.y,-tilt.z/tilt.y]:[0,0];
    trial.comp.bays.forEach(({min,max},i)=>{
      const id='bay-'+i;
      if(trial.water[i]<.001){
        const node=this.caps.get(id);
        if(node)node.visible=false;
        return;
      }
      const node=this.cap(id),u=node.material.uniforms;
      const mid=(min+max)*.5;
      node.position.set(...trial.world([mid,trial.levels[i]-pitchSlope*mid,0],HULL));
      const radius=Math.hypot(max-min,this.shared.hullBeam.value*2,Math.max(...hull.stations.map(s=>s.sheer-s.keel)))*.5;
      node.scale.set(radius,1,radius);
      node.visible=true;
      u.parametric.value=1;
      u.bayRange.value.set(min,max);
      u.slope.value.set(...slope);
    });
  }

  updateSpectrum(environment,time){
    const u=this.uniforms,enabled=environment.oceanModel==='spectrum';
    u.useSpectrum.value=enabled;
    if(!enabled)return;
    const field=spectralFrame(environment,time);
    u.spectrumBlend.value=field.blend;
    if(!this.spectralMaps){
      this.spectralMaps=field.bands.map(()=>{
        const texture=new T.DataTexture(new Float32Array(2*spectralSize**2),spectralSize,spectralSize,T.RGFormat,T.FloatType);
        texture.needsUpdate=true;
        return texture;
      });
      [u.swellMap.value,u.windWaveMap.value]=this.spectralMaps;
      this.spectralSlopeMaps=field.bands.map(()=>{
        const texture=new T.DataTexture(new Float32Array(4*spectralSize**2),spectralSize,spectralSize,T.RGBAFormat,T.FloatType);
        texture.needsUpdate=true;return texture;
      });
      [u.swellSlopeMap.value,u.windSlopeMap.value]=this.spectralSlopeMaps;
    }
    if(field===this.spectralField&&field.index===this.spectralIndex)return;
    this.spectralField=field;this.spectralIndex=field.index;
    field.bands.forEach(({first,second,length},i)=>{
      const texture=this.spectralMaps[i],data=texture.image.data;
      for(let j=0;j<first.length;j++){data[j*2]=first[j];data[j*2+1]=second[j];}
      texture.needsUpdate=true;
      const slopes=this.spectralSlopeMaps[i],pixels=slopes.image.data,density=spectralSize/(2*length);
      // Periodic central differences at texel centres, interpolated in space
      // and time by the shader. Cell-edge normals therefore agree on both
      // sides; differentiating bilinear heights would introduce sharp seams.
      for(let z=0;z<spectralSize;z++)for(let x=0;x<spectralSize;x++){
        const j=z*spectralSize+x,left=z*spectralSize+(x-1+spectralSize)%spectralSize;
        const right=z*spectralSize+(x+1)%spectralSize;
        const up=((z-1+spectralSize)%spectralSize)*spectralSize+x,down=((z+1)%spectralSize)*spectralSize+x;
        pixels[j*4]=(first[right]-first[left])*density;
        pixels[j*4+1]=(first[down]-first[up])*density;
        pixels[j*4+2]=(second[right]-second[left])*density;
        pixels[j*4+3]=(second[down]-second[up])*density;
      }
      slopes.needsUpdate=true;
    });
  }

  update(trial,elapsed) {
    const u=this.uniforms,environment=trial?.environment||this.dockEnvironment,terms=waveTerms(environment);
    u.time.value=trial?.time??elapsed;
    u.amplitude.value=environment.oceanModel==='spectrum'?1:environment.wave;
    u.waveEnergy.value=environment.oceanModel==='spectrum'?significantWaveHeight(environment)*.54:environment.wave;
    const heading=(environment.windAngle??26)*Math.PI/180;
    u.rippleWind.value.set(Math.cos(heading),Math.sin(heading));
    u.shoreMotion.value=trial?Math.hypot(trial.velocity[0],trial.velocity[2]):this.navigationSpeed||0;
    this.updateSpectrum(environment,u.time.value);
    if(terms!==this.terms){
      this.terms=terms;
      u.waveCount.value=terms.length;
      terms.forEach((values,i)=>u.waveTerms.value[i].set(...values));
    }
    if(!trial){this.ocean.position.set(0,0,0);return;}
    this.ocean.position.set(trial.position[0],0,trial.position[2]);
    this.updateInterior(trial);
  }

  updateInterior(trial) {
    const u=this.uniforms;
    this.updateAtlas(trial);
    if(this.shared.hullCount.value>1){
      matrixFor(trial,HULL,u.hullInverse.value);
      this.updateHullCaps(trial);
    }
    this.fields.sea.forEach((field,i)=>matrixFor(trial,field.owner,u.fieldInverse.value[i]));
    this.updateTimberCaps(trial);
  }

  updateFloatBounds() {
    for(const [i,part] of this.floats.entries()){
      const node=this.world.partNodes.get(part.id);
      if(!node)continue;
      node.updateWorldMatrix(true,false);
      // Dimensions are already scaled. Invert the rigid transform only.
      this.uniforms.floatInverse.value[i].extractRotation(node.matrixWorld)
        .setPosition(node.getWorldPosition(this.floatPosition??=new T.Vector3())).invert();
    }
  }

  updateSpray(trial,elapsed) {
    const {design,boat}=this.world;
    const grid=trial?.timber.grids.find(g=>trial.partGroup.get(g.owner)===trial.root);
    const u=this.uniforms;
    u.wakeLength.value=design&&design.hull.enabled!==false?design.hull.length:grid?grid.n[0]*grid.resolution:0;
    if(u.wakeLength.value>0&&u.shoreMotion.value>.24)u.wakeInverse.value.copy(boat.matrixWorld).invert();
    this.updateFloatBounds();
    this.spray.update(trial,elapsed,trial?.environment||this.dockEnvironment,
      this.uniforms.waveOffset.value,this.shared.lightDirection.value);
  }

  capture(renderer,scene,camera,depthOnly,size) {
    const ao=this.world.ambientOcclusion;
    const optical=this.shared.optical.value||this.shared.refraction.value;
    const baseScale=optical?(this.shared.opticalQuality.value?Math.min(.92,2048/size.x,1440/size.y):Math.min(.66,1728/size.x,1080/size.y)):
      Math.min(.42,640/size.x,480/size.y);
    const depthScale=ao.enabled?Math.min(.58,1152/size.x,810/size.y):0;
    const scale=Math.max(baseScale,depthScale,ao.giScale(size));
    const w=Math.max(1,Math.round(size.x*scale)),h=Math.max(1,Math.round(size.y*scale));
    if(!this.target){
      const type=renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
      this.target=new T.WebGLRenderTarget(w,h,{
        type,depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType),
      });
      this.shared.sceneColor.value=this.target.texture;
      this.shared.sceneDepth.value=this.target.depthTexture;
    }else if(w!==this.target.width||h!==this.target.height)this.target.setSize(w,h);
    this.shared.sceneProjection.value.copy(camera.projectionMatrix);
    const world=this.world;
    const hidden=[this.ocean,this.surfaces,this.spray.points,world.gizmo.getHelper(),
      world.outline,world.handleGroup,world.cgMarker,world.grid,world.ghost,world.connectionGroup,world.buildSite?.river];
    if(depthOnly)hidden.push(world.sky,world.buildSite?.sky);
    const visible=hidden.filter(node=>node?.visible);
    const override=scene.overrideMaterial;
    if(depthOnly){
      this.depthMaterial??=new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false});
      scene.overrideMaterial=this.depthMaterial;
    }
    for(const node of visible)node.visible=false;
    try{
      renderer.setRenderTarget(this.target);
      renderer.render(scene,camera);
    }finally{
      renderer.setRenderTarget(null);
      scene.overrideMaterial=override;
      for(const node of visible)node.visible=true;
    }
  }

  render(output=null,renderSize=this.world.renderSize) {
    const {renderer,scene,camera,ambientOcclusion}=this.world;
    // Terrain can switch the scene from exponential to bounded linear mist
    // immediately before this render. Read it here, not earlier in update().
    const fog=scene.fog,u=this.uniforms;
    u.oceanFogMode.value=fog?.isFog?1:fog?.isFogExp2?2:0;
    if(fog){
      fog.color.getRGB(u.oceanFogColor.value,renderer.outputColorSpace);
      u.oceanFogRange.value.set(fog.near||0,fog.far||1,fog.density||0);
    }
    const beams=!output&&this.world.shafts?.locate(camera);
    const needsColor=this.shared.optical.value||this.shared.refraction.value||beams||ambientOcclusion.bounce;
    if(!needsColor&&!ambientOcclusion.enabled){
      renderer.setRenderTarget(output);
      renderer.render(scene,camera);
      return;
    }
    const shadows=renderer.shadowMap.autoUpdate;
    ambientOcclusion.pause();
    try{
      if(!needsColor)renderer.shadowMap.autoUpdate=false;
      this.capture(renderer,scene,camera,!needsColor,renderSize);
      if(ambientOcclusion.enabled)ambientOcclusion.render(renderer,camera,this.target,renderSize);
      renderer.shadowMap.autoUpdate=needsColor?false:shadows;
      renderer.setRenderTarget(output);
      renderer.render(scene,camera);
    }
    finally{renderer.shadowMap.autoUpdate=shadows;}
    if(beams)this.world.shafts.draw(renderer,camera,this.target.depthTexture,renderSize);
  }
}
