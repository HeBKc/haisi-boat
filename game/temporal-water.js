import * as T from '../vendor/webgpu/three.webgpu.js';
import {Break,Discard,Fn,If,Loop,attribute,cameraPosition,float,ivec2,lights,normalWorldGeometry,positionGeometry,positionPrevious,positionWorld,
  dFdx,dFdy,instancedBufferAttribute,mix,reflect,smoothstep,texture,transformNormalToView,uniform,uniformArray,uv,vec2,vec3,vec4} from '../vendor/webgpu/three.tsl.js';
import {oceanBoundary} from './water-geometry.js';
import {hullStations,oceanFields} from './water-shaders.js';
import {seaLook} from './trial-look.js';
import {seaSky,temporalWaterNormal} from './temporal-look.js';
import {spectralLengths,spectralSize,spectralWarp,writeSpectralSlopes} from './spectral-ocean.js';

const slots=(count,create)=>Array.from({length:count},create);

export function waterMaterial(spotlights=[]){
  const water=new T.MeshPhysicalNodeMaterial({roughness:.24,metalness:0,ior:1.333});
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
  const lightDirection=uniform(new T.Vector3(0,1,0)),night=uniform(0);
  const lamp=uniform(new T.Vector4());
  const waterTint=uniform(new T.Vector3(...seaLook.deep));
  const spectralMaps=spectralLengths.map(()=>{
    const map=new T.DataTexture(new Float32Array(spectralSize**2*4),spectralSize,spectralSize,T.RGBAFormat,T.FloatType);
    map.needsUpdate=true;
    return map;
  });
  water.addEventListener('dispose',()=>spectralMaps.forEach(map=>map.dispose()));
  const spectralEnabled=uniform(false),spectralBlend=uniform(0);
  let previousSpectrum,previousTick;
  function updateSpectrum(spectrum){
    spectralEnabled.value=Boolean(spectrum);
    if(!spectrum)return;
    spectralBlend.value=spectrum.blend;
    if(spectrum===previousSpectrum&&spectrum.index===previousTick)return;
    previousSpectrum=spectrum;previousTick=spectrum.index;
    for(const [i,map] of spectralMaps.entries()){
      writeSpectralSlopes(spectrum.bands[i],map.image.data);
      map.needsUpdate=true;
    }
  }
  function slopeSampler(map,length){
    const tex=texture(map).setUpdateMatrix(false);
    return warped=>{
      const grid=warped.div(length).fract().mul(spectralSize).toVar();
      const cell=ivec2(grid.floor()).toVar(),f=grid.fract().toVar();
      const load=(x,z)=>tex.load(cell.add(ivec2(x,z)).bitAnd(ivec2(spectralSize-1)),0);
      const packed=mix(mix(load(0,0),load(1,0),f.x),mix(load(0,1),load(1,1),f.x),f.y).toVar();
      return mix(packed.xy,packed.zw,spectralBlend);
    };
  }
  const [swellSlope,windSlope]=spectralMaps.map((map,i)=>slopeSampler(map,spectralLengths[i]));
  const [warpA,warpB]=spectralWarp.map(([x,z])=>vec2(x,z));
  const warpScale=vec2(spectralWarp[0][2],spectralWarp[1][2]);
  const eyeDirection=cameraPosition.sub(positionWorld).normalize();
  const waveNormal=Fn(()=>{
    const point=positionWorld.xz.toVar();
    const footprint=dFdx(point).length().max(dFdy(point).length()).toVar();
    const normal=normalWorldGeometry.toVar();
    If(spectralEnabled,()=>{
      const phase=vec2(point.dot(warpA),point.dot(warpB)).toVar();
      const warped=point.add(warpScale.mul(phase.sin())).toVar();
      const slope=swellSlope(warped).mul(smoothstep(1.5,7,footprint).oneMinus())
        .add(windSlope(warped).mul(smoothstep(.4,2.5,footprint).oneMinus())).toVar();
      const warpGradient=slope.mul(warpScale).mul(phase.cos());
      const gradient=slope.add(warpA.mul(warpGradient.x)).add(warpB.mul(warpGradient.y));
      normal.assign(vec3(gradient.x.negate(),1,gradient.y.negate()).normalize());
    });
    return temporalWaterNormal(normal,eyeDirection);
  })();
  water.lightsNode=lights(spotlights);
  water.normalNode=transformNormalToView(waveNormal);
  water.colorNode=waterTint.mul(.18);
  const absorption=uniform(new T.Vector3(.76,.31,.22)),transmission=uniform(.9);
  const emptyReflection=new T.DataTexture(new Uint8Array(4),1,1);
  emptyReflection.needsUpdate=true;
  const reflection={enabled:uniform(false),map:texture(emptyReflection),transform:uniform(new T.Matrix4()),emptyReflection};
  const refraction={enabled:uniform(false),map:texture(emptyReflection)};

  water.positionNode=Fn(()=>{
    positionPrevious.assign(vec3(positionGeometry.x,attribute('previousHeight','float'),positionGeometry.z));
    return positionGeometry;
  })();
  const hullDistance=Fn(([p])=>{
    const end=p.x.abs().sub(hull.length.mul(.5));
    const distance=float(1).toVar();
    If(end.lessThanEqual(.5).and(p.z.abs().lessThanEqual(hull.beam.add(.5))),()=>{
      const x=p.x.div(hull.length).add(.5).clamp(0,1).toVar();
      const left=hull.sections.element(0).toVar(),right=hull.sections.element(1).toVar();
      const flareLeft=hull.flare.element(0).toVar(),flareRight=hull.flare.element(1).toVar();
      Loop({start:1,end:hull.count,type:'int'},({i})=>{
        right.assign(hull.sections.element(i));flareRight.assign(hull.flare.element(i));
        If(x.lessThanEqual(right.x).or(i.equal(hull.count.sub(1))),()=>{Break();});
        left.assign(right);flareLeft.assign(flareRight);
      });
      const t=smoothstep(left.x,right.x,x);
      const form=mix(left.yzw,right.yzw,t);
      const y=p.y.sub(form.y).div(form.z.sub(form.y).max(.001)).clamp(0,1);
      const width=form.x.mul(.5).mul(y.pow(mix(flareLeft,flareRight,t)).mul(.965).add(.035));
      distance.assign(end.max(p.z.abs().sub(width)).max(form.y.sub(p.y)).max(p.y.sub(form.z)));
    });
    return distance;
  });
  const pixel=(xz,y,dims,tile)=>vec2(y.mod(tile.y).mul(dims.x),tile.x.add(y.div(tile.y).floor().mul(dims.z))).add(xz);
  const fieldValue=Fn(([cell,dims,tile])=>{
    const p=cell.sub(.5).toVar();
    const value=float(0).toVar();
    If(p.greaterThanEqual(vec3(0)).all().and(p.lessThanEqual(dims.sub(1)).all()),()=>{
      const y=p.y.floor();
      const a=field.atlas.sample(pixel(p.xz,y,dims,tile).add(.5).div(field.size)).level(0).r;
      const b=field.atlas.sample(pixel(p.xz,y.add(1).min(dims.y.sub(1)),dims,tile).add(.5).div(field.size)).level(0).r;
      value.assign(mix(a,b,p.y.fract()));
    });
    return value;
  });
  // Preserve the authored sky/optics pass while Three evaluates the real spots
  // on the displaced normal, including each light's independent shadow map.
  water.emissiveNode=Fn(()=>{
    // Materialize this value before any loop. TSL may otherwise cache it
    // in the first loop that uses it, leaving it unset on boats without floats.
    const world=vec4(positionWorld,1).toVar(),contact=float(0).toVar();
    If(hull.count.greaterThan(1),()=>{
      const edge=hullDistance(hull.inverse.mul(world).xyz).toVar();
      If(edge.lessThanEqual(0),()=>{Discard();});
      contact.assign(smoothstep(.035,.48,edge).oneMinus());
    });
    Loop({start:0,end:floats.count,type:'int'},({i})=>{
      const p=floats.inverse.element(i).mul(world).xyz,s=floats.size.element(i);
      const edge=p.x.abs().sub(s.x.mul(.5)).max(p.z.abs().sub(s.z.mul(.5))).max(p.y.negate()).max(p.y.sub(s.y));
      If(edge.lessThan(0),()=>{Discard();});
      contact.assign(contact.max(smoothstep(.028,.35,edge).oneMinus()));
    });
    Loop({start:0,end:field.count,type:'int'},({i})=>{
      const dims=field.dims.element(i),tile=field.tile.element(i);
      const cell=field.inverse.element(i).mul(world).xyz.sub(field.origin.element(i)).div(field.spacing.element(i)).toVar();
      If(cell.greaterThanEqual(vec3(0)).all().and(cell.lessThan(dims).all()),()=>{
        const inner=cell.floor();
        const inside=field.atlas.load(ivec2(pixel(inner.xz,inner.y,dims,tile))).setUpdateMatrix(false).g;
        If(inside.greaterThan(.5),()=>{Discard();});
        const edge=fieldValue(cell,dims,tile).toVar();
        If(edge.greaterThan(oceanBoundary),()=>{Discard();});
        contact.assign(contact.max(smoothstep(.08,oceanBoundary,edge)));
      });
    });
    const slope=normalWorldGeometry.xz.length();
    const waves=smoothstep(.15,.33,slope).mul(smoothstep(.23,.72,positionWorld.y.div(waveEnergy.max(.12))))
      .mul(smoothstep(.2,1,waveEnergy)).mul(smoothstep(1,2,waterFx));
    const pockets=positionWorld.x.mul(2).add(positionWorld.z.mul(.57)).sin().mul(positionWorld.z.mul(3.8).sin()).mul(.5).add(.5);
    const foam=waves.max(contact.mul(smoothstep(.2,2.6,speed).mul(.45).add(.08)))
      .mul(smoothstep(.37,.83,pockets)).mul(smoothstep(0,1,waterFx)).min(.64);
    const eye=eyeDirection.toVar();
    const normal=waveNormal.toVar();
    const fresnel=eye.dot(normal).clamp(0,1).oneMinus().pow(4).mul(.88).add(.022);
    const skyRay=reflect(eye.negate(),normal).toVar();
    const sky=seaSky(skyRay,lightDirection,night).toVar();
    const deep=waterTint.mul(mix(1,.25,night)).toVar();
    const clip=reflection.transform.mul(world);
    const screen=clip.xy.div(clip.w).mul(vec2(.5,-.5)).add(.5).toVar();
    If(reflection.enabled,()=>{
      const hit=reflection.map.sample(screen).level(0).toVar();
      sky.assign(sky.mul(hit.a.oneMinus()).add(hit.rgb));
    });
    If(refraction.enabled,()=>{
      const hit=refraction.map.sample(screen).level(0).toVar();
      deep.assign(mix(deep,deep.mul(hit.a.oneMinus()).add(hit.rgb),transmission));
    });
    const sun=skyRay.dot(lightDirection).clamp(0,1);
    const dx=dFdx(normal).toVar(),dy=dFdy(normal).toVar();
    const variance=dx.dot(dx).add(dy.dot(dy)).mul(.15).min(.015);
    const width=variance.mul(112).add(1);
    const glint=sun.pow(26).mul(seaLook.broadGlint)
      .add(sun.pow(float(112).div(width)).div(width).mul(seaLook.sharpGlint));
    const moonGlint=sun.pow(24).mul(.04).add(sun.pow(95).mul(.22));
    const lampRay=lamp.xyz.sub(positionWorld).toVar();
    const lampDistance=lampRay.length().max(.12).toVar();
    const lampGlint=skyRay.dot(lampRay.div(lampDistance)).max(0).pow(40)
      .mul(lamp.w).mul(smoothstep(2,13,lampDistance).oneMinus()).div(lampDistance.add(1));
    const radiance=mix(deep,sky,fresnel)
      .add(mix(vec3(...seaLook.glint).mul(glint),vec3(...seaLook.moon).mul(moonGlint),night))
      .add(vec3(1,.46,.16).mul(lampGlint));
    return mix(radiance,mix(vec3(.52,.65,.61),vec3(.06,.09,.13),night),foam);
  })();
  return {water,hull,field,floats,waveEnergy,waterFx,speed,lightDirection,night,lamp,waterTint,absorption,transmission,reflection,refraction,hullDistance,fieldValue,updateSpectrum};
}

export function liquidUniforms(){
  return {slope:uniform(new T.Vector2()),parametric:uniform(false),bayRange:uniform(new T.Vector2()),
    inverse:uniform(new T.Matrix4()),origin:uniform(new T.Vector3()),dims:uniform(new T.Vector3()),
    spacing:uniform(1),tile:uniform(new T.Vector2(0,1))};
}

export class TemporalSpray{
  constructor(renderer,scene,source){
    this.renderer=renderer;
    this.source=source;
    const attribute=(data,size)=>new T.InstancedBufferAttribute(data,size).setUsage(T.DynamicDrawUsage);
    this.attributes=[attribute(source.position,3),attribute(source.radius,1),attribute(source.opacity,1),attribute(source.shape,1)];
    const [position,radius,opacity,mist]=this.attributes.map(value=>instancedBufferAttribute(value));
    const spriteUV=uv().mul(2).sub(1);
    const softness=spriteUV.mul(vec2(mix(1.35,1,mist),.96)).length().oneMinus().clamp(0,1);
    const alpha=opacity.mul(mix(softness,softness.mul(softness),mist));
    const create=(mask)=>{
      const material=new T.SpriteNodeMaterial({depthTest:!mask,depthWrite:false,transparent:!mask});
      material.positionNode=position;
      material.scaleNode=vec2(radius.mul(mask?2.8:2));
      material.colorNode=Fn(()=>{
        If(alpha.lessThan(.012),()=>{Discard();});
        return mask?vec4(alpha.mul(1.7).min(1),0,0,1):vec4(.72,.86,.82,alpha);
      })();
      const sprite=new T.Sprite(material);
      sprite.count=0;
      sprite.frustumCulled=false;
      sprite.renderOrder=4;
      return sprite;
    };
    this.spray=create(false);
    this.mask=create(true);
    this.maskScene=new T.Scene();
    this.maskScene.background=new T.Color(0);
    this.maskScene.add(this.mask);
    scene.add(this.spray);
  }

  update(pass,camera){
    const count=this.source.drops.length;
    this.spray.visible=this.mask.visible=count>0;
    pass.setReactiveMask(null);
    if(!count)return;
    this.spray.count=this.mask.count=count;
    for(const attribute of this.attributes)attribute.needsUpdate=true;
    const {width,height}=pass.renderTarget;
    this.target??=new T.RenderTarget(width,height,{depthBuffer:false});
    this.target.setSize(width,height);
    // Slightly widen the unjittered mask to cover subpixel jitter. A drop
    // behind opaque geometry can conservatively mark the same screen region.
    try{
      this.renderer.setRenderTarget(this.target);
      this.renderer.render(this.maskScene,camera);
    }finally{
      this.renderer.setRenderTarget(null);
    }
    pass.setReactiveMask(this.target.texture);
  }

  dispose(){
    this.target?.dispose();
    this.spray.material.dispose();
    this.mask.material.dispose();
  }
}
