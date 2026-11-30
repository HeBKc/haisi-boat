import * as T from '../vendor/webgpu/three.webgpu.js';
import {Break,Discard,Fn,If,Loop,attribute,float,normalWorld,positionGeometry,positionPrevious,positionWorld,
  positionWorldDirection,smoothstep,texture,uniform,uniformArray,vec2,vec3,vec4} from '../vendor/webgpu/three.tsl.js';
import {UpscalePass} from '../vendor/webgpu/pmndrs-upscaler.js';
import {significantWaveHeight,spectralSampler} from './spectral-ocean.js';
import {wave} from './water-waves.js';
import {buildWaterAtlas,oceanAxis,oceanBoundary} from './water-geometry.js';
import {hullStations,oceanFields} from './water-shaders.js';
import {HULL} from './structure.js';
import {partDimensions} from './design.js';

const slots=(count,create)=>Array.from({length:count},create);

function waterMaterial(){
  const water=new T.MeshPhysicalNodeMaterial({roughness:.62,metalness:0,clearcoat:.22,clearcoatRoughness:.48,specularIntensity:.32});
  const hull={count:uniform(0,'int'),length:uniform(0),beam:uniform(0),inverse:uniform(new T.Matrix4()),
    sections:uniformArray(slots(hullStations,()=>new T.Vector4()),'vec4'),flare:uniformArray(slots(hullStations,()=>0),'float')};
  const field={count:uniform(0,'int'),inverse:uniformArray(slots(oceanFields,()=>new T.Matrix4()),'mat4'),
    origin:uniformArray(slots(oceanFields,()=>new T.Vector3()),'vec3'),dims:uniformArray(slots(oceanFields,()=>new T.Vector3()),'vec3'),
    spacing:uniformArray(slots(oceanFields,()=>1),'float'),tile:uniformArray(slots(oceanFields,()=>new T.Vector2()),'vec2'),
    size:uniform(new T.Vector2(1,1)),atlas:texture(new T.DataTexture(new Uint8Array(2),1,1,T.RGFormat))};
  field.atlas.value.needsUpdate=true;
  const floats={count:uniform(0,'int'),inverse:uniformArray(slots(6,()=>new T.Matrix4()),'mat4'),
    size:uniformArray(slots(6,()=>new T.Vector3()),'vec3')};
  const waveEnergy=uniform(0),waterFx=uniform(0),speed=uniform(0);

  water.positionNode=Fn(()=>{
    positionPrevious.assign(vec3(positionGeometry.x,attribute('previousHeight','float'),positionGeometry.z));
    return positionGeometry;
  })();
  water.colorNode=Fn(()=>{
    const world=vec4(positionWorld,1),contact=float(0).toVar();
    If(hull.count.greaterThan(1),()=>{
      const p=hull.inverse.mul(world).xyz;
      const end=p.x.abs().sub(hull.length.mul(.5));
      If(end.lessThanEqual(.5).and(p.z.abs().lessThanEqual(hull.beam.add(.5))),()=>{
        const x=p.x.div(hull.length).add(.5).clamp(0,1);
        const left=hull.sections.element(0).toVar(),right=hull.sections.element(1).toVar();
        const flareLeft=hull.flare.element(0).toVar(),flareRight=hull.flare.element(1).toVar();
        Loop({start:1,end:hull.count,type:'int'},({i})=>{
          right.assign(hull.sections.element(i));flareRight.assign(hull.flare.element(i));
          If(x.lessThanEqual(right.x).or(i.equal(hull.count.sub(1))),()=>{Break();});
          left.assign(right);flareLeft.assign(flareRight);
        });
        const t=smoothstep(left.x,right.x,x);
        const form=left.yzw.mix(right.yzw,t);
        const y=p.y.sub(form.y).div(form.z.sub(form.y).max(.001)).clamp(0,1);
        const width=form.x.mul(.5).mul(y.pow(flareLeft.mix(flareRight,t)).mul(.965).add(.035));
        const distance=end.max(p.z.abs().sub(width)).max(form.y.sub(p.y)).max(p.y.sub(form.z));
        If(distance.lessThanEqual(0),()=>{Discard();});
        contact.assign(smoothstep(.035,.48,distance).oneMinus());
      });
    });
    Loop({start:0,end:floats.count,type:'int'},({i})=>{
      const p=floats.inverse.element(i).mul(world).xyz,s=floats.size.element(i);
      const edge=p.x.abs().sub(s.x.mul(.5)).max(p.z.abs().sub(s.z.mul(.5))).max(p.y.negate()).max(p.y.sub(s.y));
      If(edge.lessThan(0),()=>{Discard();});
      contact.assign(contact.max(smoothstep(.028,.35,edge).oneMinus()));
    });
    Loop({start:0,end:field.count,type:'int'},({i})=>{
      const dims=field.dims.element(i),tile=field.tile.element(i);
      const cell=field.inverse.element(i).mul(world).xyz.sub(field.origin.element(i)).div(field.spacing.element(i));
      const inner=cell.floor(),position=cell.sub(.5),y=position.y.floor();
      const pixel=(xz,slice)=>vec2(slice.mod(tile.y).mul(dims.x),tile.x.add(slice.div(tile.y).floor().mul(dims.z))).add(xz);
      If(cell.greaterThanEqual(vec3(0)).all().and(cell.lessThan(dims).all()),()=>{
        If(field.atlas.load(pixel(inner.xz,inner.y)).g.greaterThan(.5),()=>{Discard();});
        If(position.greaterThanEqual(vec3(0)).all().and(position.lessThanEqual(dims.sub(1)).all()),()=>{
          const a=field.atlas.sample(pixel(position.xz,y).add(.5).div(field.size)).r;
          const b=field.atlas.sample(pixel(position.xz,y.add(1).min(dims.y.sub(1))).add(.5).div(field.size)).r;
          const data=a.mix(b,position.y.fract());
          If(data.greaterThan(oceanBoundary),()=>{Discard();});
          contact.assign(contact.max(smoothstep(.08,oceanBoundary,data)));
        });
      });
    });
    const slope=normalWorld.xz.length();
    const waves=smoothstep(.15,.33,slope).mul(smoothstep(.23,.72,positionWorld.y.div(waveEnergy.max(.12))))
      .mul(smoothstep(.2,1,waveEnergy)).mul(smoothstep(1,2,waterFx));
    const pockets=positionWorld.x.mul(2).add(positionWorld.z.mul(.57)).sin().mul(positionWorld.z.mul(3.8).sin()).mul(.5).add(.5);
    const foam=waves.max(contact.mul(smoothstep(.2,2.6,speed).mul(.45).add(.08)))
      .mul(smoothstep(.37,.83,pockets)).mul(smoothstep(0,1,waterFx)).min(.64);
    const fresnel=positionWorldDirection.negate().dot(normalWorld).clamp(0,1).oneMinus().pow(5);
    const waterTint=vec3(.021,.11,.15).mix(vec3(.23,.34,.39),fresnel.mul(.82));
    return waterTint.mix(vec3(.52,.65,.61),foam);
  })();
  return {water,hull,field,floats,waveEnergy,waterFx,speed};
}

export class TemporalTrial{
  static async create(world){
    const renderer=new T.WebGPURenderer({antialias:false});
    try{
      await renderer.init();
      if(!renderer.backend.isWebGPUBackend)throw Error('WebGPU unavailable');
      return new TemporalTrial(world,renderer);
    }catch(error){renderer.dispose();throw error;}
  }

  constructor(world,renderer){
    this.world=world;
    this.renderer=renderer;
    this.renderer.toneMapping=T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=world.renderer.toneMappingExposure;
    this.pass=new UpscalePass(renderer);
    this.canvas=renderer.domElement;
    this.canvas.className='temporal-trial-canvas';
    this.canvas.hidden=true;
    this.canvas.setAttribute('aria-hidden','true');
    Object.assign(this.canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none'});
    world.host.appendChild(this.canvas);

    this.scene=new T.Scene();
    this.scene.background=new T.Color('#91aebb');
    this.scene.fog=new T.Fog('#9aafb1',700,2800);
    this.camera=new T.PerspectiveCamera();
    this.pairs=new Map();
    this.materials=new Map();
    this.ambient=new T.HemisphereLight();
    this.sun=new T.DirectionalLight();
    this.fill=new T.DirectionalLight();
    this.scene.add(this.ambient,this.sun,this.sun.target,this.fill);

    const segments=96;
    const axis=oceanAxis(segments,3700);
    const patch=new T.PlaneGeometry(2,2,segments,segments).rotateX(-Math.PI/2);
    const position=patch.attributes.position;
    for(let z=0;z<=segments;z++)for(let x=0;x<=segments;x++)position.setXYZ(x+z*(segments+1),axis[x],0,axis[z]);
    position.setUsage(T.DynamicDrawUsage);
    patch.attributes.normal.setUsage(T.DynamicDrawUsage);
    const history=new T.BufferAttribute(new Float32Array(position.count),1).setUsage(T.DynamicDrawUsage);
    patch.setAttribute('previousHeight',history);
    this.boundaries=waterMaterial();
    this.ocean=new T.Mesh(patch,this.boundaries.water);
    this.ocean.frustumCulled=false;
    this.scene.add(this.ocean);
  }

  async start(){await this.pass.init();}

  reset(){
    this.trial=null;
    this.time=null;
    this.pass.upscaler.resetHistory();
  }

  hide(){
    if(this.canvas.hidden)return;
    this.canvas.hidden=true;
    this.reset();
  }

  dispose(){
    this.canvas.remove();
    this.pass.dispose();
    this.ocean.geometry.dispose();
    this.ocean.material.dispose();
    this.boundaries.field.atlas.value.dispose();
    for(const copy of this.materials.values())copy.dispose();
    this.renderer.dispose();
  }

  resize(ratio){
    const {x:width,y:height}=this.world.upscaler.outputSize;
    if(width===this.width&&height===this.height&&ratio===this.ratio)return;
    this.width=width;this.height=height;this.ratio=ratio;
    this.renderer.setSize(width,height,false);
    this.pass.configure({displayWidth:width,displayHeight:height,ratio});
  }

  material(source){
    if(this.materials.has(source))return this.materials.get(source);
    const copy=source.clone();
    // The WebGL renderer adds shader chunks to its materials. The cloned base
    // material retains authored colors and maps without those WebGL callbacks.
    this.materials.set(source,copy);
    return copy;
  }

  syncMeshes(){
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
          mesh=new T.Mesh(node.geometry,mapped);
          mesh.matrixAutoUpdate=false;
          this.pairs.set(node,mesh);
          this.scene.add(mesh);
        }else mesh.material=mapped;
        if(!Array.isArray(mapped)&&mapped.emissive){
          mapped.emissive.copy(node.material.emissive);mapped.emissiveIntensity=node.material.emissiveIntensity;
        }
        mesh.matrix.copy(node.matrixWorld);
        mesh.matrixWorldNeedsUpdate=true;
        mesh.renderOrder=node.renderOrder;
      });
    }
    for(const [node,mesh] of this.pairs)if(!seen.has(node)){mesh.removeFromParent();this.pairs.delete(node);}
    for(const [source,copy] of this.materials)if(!used.has(source)){copy.dispose();this.materials.delete(source);}
  }

  updateWaterBounds(trial){
    const {hull,field,floats,waveEnergy,waterFx,speed}=this.boundaries;
    const design=trial.design.hull;
    if(this.geometryTrial!==trial){
      this.geometryTrial=trial;
      const stations=design.stations.slice(0,hullStations);
      hull.count.value=design.enabled!==false?stations.length:0;
      hull.length.value=design.length;
      hull.beam.value=Math.max(...stations.map(station=>station.width*.5));
      stations.forEach(({u,width,keel,sheer,flare},i)=>{
        hull.sections.array[i].set(u,width,keel,sheer);
        hull.flare.array[i]=flare;
      });
      this.floatParts=trial.design.parts.filter(part=>part.type==='float').slice(0,6);
      floats.count.value=this.floatParts.length;
      this.floatParts.forEach((part,i)=>floats.size.array[i].fromArray(partDimensions(part,design)));
    }
    if(this.timber!==trial.timber){
      this.timber=trial.timber;
      const {width,height,data,sea}=buildWaterAtlas(trial.timber.grids||[],this.renderer.backend.device.limits.maxTextureDimension2D);
      const previous=field.atlas.value,next=new T.DataTexture(data,width,height,T.RGFormat);
      next.minFilter=next.magFilter=T.LinearFilter;
      next.needsUpdate=true;
      field.atlas.value=next;
      previous.dispose();
      this.waterFields=sea;
      field.count.value=sea.length;
      field.size.value.set(width,height);
      sea.forEach(({origin,n,resolution,offset,columns},i)=>{
        field.origin.array[i].fromArray(origin);field.dims.array[i].fromArray(n);
        field.spacing.array[i]=resolution;field.tile.array[i].set(offset,columns);
      });
    }
    const origin=new T.Vector3(),rotation=new T.Quaternion(),scale=new T.Vector3(1,1,1);
    const fromGroup=(owner,matrix)=>{
      const group=trial.partGroup.get(owner);
      if(group)matrix.compose(origin.copy(trial.bodyOrigin(group)),rotation.copy(group.body.quaternion),scale).invert();
    };
    if(hull.count.value>1)fromGroup(HULL,hull.inverse.value);
    this.waterFields.forEach(({owner},i)=>fromGroup(owner,field.inverse.array[i]));
    this.floatParts.forEach(({id},i)=>{
      const node=this.world.partNodes.get(id),matrix=floats.inverse.array[i];
      if(node)matrix.extractRotation(node.matrixWorld).setPosition(node.getWorldPosition(origin)).invert();
    });
    const environment=trial.environment;
    speed.value=Math.hypot(trial.velocity[0],trial.velocity[2]);
    waveEnergy.value=environment.oceanModel==='spectrum'?significantWaveHeight(environment)*.54:environment.wave;
    waterFx.value=this.world.graphics.effects?this.world.graphics.water.detail:0;
  }

  render(ratio,now){
    this.resize(ratio);
    const {world,camera,ambient,sun,fill,ocean}=this;
    const trial=world.trial;
    const cameraCut=this.view!==world.view||this.trial!==trial||now-this.last>400;
    if(cameraCut)this.reset();
    this.view=world.view;
    this.trial=trial;
    camera.position.copy(world.camera.position);
    camera.quaternion.copy(world.camera.quaternion);
    camera.near=world.camera.near;camera.far=Math.min(12000,world.camera.far);
    camera.fov=world.camera.fov;camera.aspect=world.camera.aspect;
    camera.updateProjectionMatrix();
    for(const [light,source] of [[ambient,world.ambient],[sun,world.sun],[fill,world.waterFill]]){
      light.position.copy(source.position);light.color.copy(source.color);light.intensity=source.intensity;
      light.visible=source.visible;
    }
    ambient.groundColor.copy(world.ambient.groundColor);
    sun.target.position.copy(world.sun.target.position);
    this.syncMeshes();
    this.updateWaterBounds(trial);
    const {time,environment}=trial;
    const x=Math.floor(world.boat.position.x/16)*16,z=Math.floor(world.boat.position.z/16)*16;
    if(this.time!==time||this.environment!==environment||ocean.position.x!==x||ocean.position.z!==z||this.paused!==trial.paused){
      const sample=environment.oceanModel==='spectrum'?spectralSampler(environment,time):(x,z)=>wave(x,z,time,environment);
      const vertices=ocean.geometry.attributes.position;
      const previous=ocean.geometry.attributes.previousHeight;
      const moved=this.time===null||ocean.position.x!==x||ocean.position.z!==z;
      if(moved&&this.time!==null)this.pass.upscaler.resetHistory();
      ocean.position.set(x,0,z);
      for(let i=0;i<vertices.count;i++){
        const height=sample(x+vertices.getX(i),z+vertices.getZ(i));
        previous.setX(i,moved?height:vertices.getY(i));
        vertices.setY(i,height);
      }
      vertices.needsUpdate=true;previous.needsUpdate=true;
      ocean.geometry.computeVertexNormals();
      this.time=time;this.environment=environment;this.paused=trial.paused;
    }
    this.pass.renderScene(this.scene,camera,this.last?Math.min(.1,(now-this.last)/1000):1/60);
    this.last=now;
    this.canvas.hidden=false;
  }
}
