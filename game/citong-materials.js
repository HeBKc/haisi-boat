import * as T from 'three';
import {makeYardGroundMap} from './citong-yard-ground.js';

const textureLoader=new T.TextureLoader();
const texture=(name,color=false)=>{
 const map=textureLoader.load(new URL('./art/materials/'+name+'.webp',import.meta.url).href);
 map.wrapS=map.wrapT=T.RepeatWrapping;
 map.anisotropy=8;
 if(color)map.colorSpace=T.SRGBColorSpace;
 return map;
};
const surface=(color,properties={})=>new T.MeshStandardMaterial({color,roughness:.88,...properties});

export function sootMasonry(material){
 const compile=material.onBeforeCompile;
 const cacheKey=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>`${cacheKey}:forge-soot`;
 material.onBeforeCompile=shader=>{
  compile.call(material,shader);
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec3 delta=mistPoint-vec3(-22.40,mistPoint.y,-33.32);
    float inner=1.-smoothstep(.72,1.10,max(abs(delta.x),abs(delta.z)*1.15));
    float stipple=sin(mistPoint.x*57.+mistPoint.y*29.)*sin(mistPoint.z*72.-mistPoint.y*37.);
    float stain=clamp(inner+.16*stipple*inner,0.,1.0);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.25,.24,.23),stain*.61);
  `);
 };
}

// Tie the wetness to the height above the river instead of to the texture tile.
export function tidalMud(material){
 const yard=makeYardGroundMap();
 const compile=material.onBeforeCompile;
 const cacheKey=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>`${cacheKey}:tidal-mud`;
 material.onBeforeCompile=shader=>{
  compile.call(material,shader);
  shader.uniforms.yardActivity={value:yard.texture};
  shader.uniforms.yardBounds={value:yard.bounds};
  shader.vertexShader='varying vec3 bankPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nbankPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader=`varying vec3 bankPoint;
  uniform sampler2D yardActivity;
  uniform vec4 yardBounds;
  float mudHash(vec2 p){return fract(sin(dot(p,vec2(29.57,117.89)))*38951.53);}
  float mudNoise(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(mudHash(i),mudHash(i+vec2(1,0)),f.x),mix(mudHash(i+vec2(0,1)),mudHash(i+1.),f.x),f.y);
  }
  `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec2 bed=bankPoint.xz;
    float broad=mudNoise(bed*vec2(.074,.15));
    float sediment=mudNoise(bed*vec2(.19,.41))+.31*mudNoise(bed*.93);
    float elevation=bankPoint.y+(sediment-.68)*.28+(broad-.5)*.23;
    float damp=1.-smoothstep(.02,.58,elevation);
    float fineSilt=smoothstep(.31,.73,broad*.64+sediment*.45);
    vec3 dryEarth=mix(vec3(.66,.69,.67),vec3(1.04,.99,.91),fineSilt);
    vec3 wetEarth=mix(vec3(.46,.47,.48),vec3(.66,.59,.49),fineSilt);
    float tideLine=1.-smoothstep(.018,.081,abs(elevation-.32));
    diffuseColor.rgb*=mix(dryEarth,wetEarth,damp)*(1.-tideLine*(.09+.13*fineSilt));
    float inland=smoothstep(38.,82.,-bed.y+10.*(broad-.5));
    float cover=inland*smoothstep(.24,.68,broad*.58+sediment*.51);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.58,.87,.46)+vec3(.009,.018,.009),cover*.79);
    vec2 yardUV=(bed-yardBounds.xy)/(yardBounds.zw-yardBounds.xy);
    vec2 yardFade=smoothstep(vec2(0.),vec2(.015),yardUV)*
      (1.-smoothstep(vec2(.985),vec2(1.),yardUV));
    vec3 activity=texture2D(yardActivity,yardUV).rgb*yardFade.x*yardFade.y;
    float scatter=mudNoise(bed*9.3);
    float compact=activity.r*(.76+.24*scatter);
    float dust=activity.g*smoothstep(.23,.68,scatter*.54+mudNoise(bed*27.)*.46);
    float runoff=activity.b*(.61+.39*fineSilt);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.34,1.27,1.18)+vec3(.018,.012,.006),compact);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.55,.58,.58),runoff*.74);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.54,1.39,1.20)+vec3(.055,.032,.012),dust*.78);
  `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,max(.43,roughnessFactor*.82),damp*(.54+.22*fineSilt));
    roughnessFactor=clamp(roughnessFactor+compact*.064+dust*.16-runoff*.29,.38,1.);
  `);
 };
}

// mistPoint comes from applyRiverMist, which is attached before the timber finish.
export function applyTimberFinish(material){
 const {age,tidal}=material.userData.timberFinish;
 const compile=material.onBeforeCompile;
 const cacheKey=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>`${cacheKey}:citong-timber`;
 material.onBeforeCompile=shader=>{
  compile.call(material,shader);
  shader.uniforms.timberAge={value:age};
  shader.uniforms.timberTidal={value:tidal?1:0};
  shader.fragmentShader=`
   uniform float timberAge;
   uniform float timberTidal;
   float timberHash(vec2 p){
    p=fract(p*vec2(.3183099,.3678794));
    p+=dot(p,p.yx+19.19);
    return fract(p.x*p.y);
   }
   float timberNoise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(timberHash(i),timberHash(i+vec2(1.,0.)),f.x),
               mix(timberHash(i+vec2(0.,1.)),timberHash(i+1.),f.x),f.y);
   }
  `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   vec2 grain=vMapUv;
   float tone=.55*timberNoise(grain*vec2(1.9,3.4))+.45*timberNoise(grain*vec2(3.4,13.3));
   vec3 dryPatina=mix(vec3(.77,.72,.65),vec3(1.14,1.16,1.18),tone);
   diffuseColor.rgb*=mix(vec3(.96+.16*tone),dryPatina,timberAge);

   // Sparse bore holes fade when smaller than a pixel.
   vec2 pores=vec2(51.,30.)*grain;
   vec2 poreCell=floor(pores);
   vec2 poreAspect=vec2(15.,7.5);
   float poreAA=max(.035,length(fwidth(pores)*poreAspect));
   vec2 poreCenter=.25+.5*vec2(timberHash(poreCell+11.),timberHash(poreCell+42.));
   float poreRadius=length((fract(pores)-poreCenter)*poreAspect);
   float hole=(1.-smoothstep(.85-poreAA,1.+poreAA,poreRadius))*(1.-smoothstep(.28,1.3,poreAA));
   hole*=step(.982,timberHash(poreCell+71.))*mix(.16,.80,timberAge);
   diffuseColor.rgb*=1.-hole;

   float woodDamp=0.,woodMoss=0.;
   if(timberTidal>.5){
    float across=mistPoint.x+.78*mistPoint.z;
    float rain=timberNoise(vec2(across*7.3,mistPoint.y*1.8));
    float tide=.10+.19*(timberNoise(vec2(across*1.83,.19))-.5)+.12*(rain-.5);
    woodDamp=1.-smoothstep(tide-.21,tide+.19,mistPoint.y);
    float islands=timberNoise(vec2(across*17.,mistPoint.y*19.));
    float waterMark=1.-smoothstep(.034,.18,abs(mistPoint.y-tide));
    woodMoss=smoothstep(.49,.81,islands*.63+rain*.37)*waterMark;
    diffuseColor.rgb*=mix(vec3(1.),vec3(.45,.51,.47),woodDamp*.84);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.57,.79,.44)+vec3(.012,.015,.003),woodMoss*.73);
   }
  `).replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
   roughnessFactor=clamp(roughnessFactor*(.88+.27*tone)+woodMoss*.17-woodDamp*.11,.24,1.);
  `);
 };
}

export function applyIronFinish(material){
 const finish=material.userData.forgedIron;
 const compile=material.onBeforeCompile;
 const cacheKey=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>`${cacheKey}:citong-iron`;
 material.onBeforeCompile=shader=>{
  compile.call(material,shader);
  shader.uniforms.ironWeather={value:finish.weather};
  shader.uniforms.ironStrikes={value:finish.strikes};
  shader.fragmentShader=`
   uniform float ironWeather;
   uniform float ironStrikes;
   float ironHash(vec2 p){
    p=fract(p*vec2(.347976,.286479));
    p+=dot(p,p.yx+13.67);
    return fract(p.x*p.y);
   }
   float ironNoise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(ironHash(i),ironHash(i+vec2(1.,0.)),f.x),
               mix(ironHash(i+vec2(0.,1.)),ironHash(i+1.),f.x),f.y);
   }
  `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   vec2 ironPosition=vec2(mistPoint.x+.71*mistPoint.z,mistPoint.y+.63*mistPoint.z);
   float oxidePattern=.65*ironNoise(ironPosition*20.)+.35*ironNoise(ironPosition*77.);
   float oxide=smoothstep(.57-.28*ironWeather,.81-.21*ironWeather,oxidePattern)*ironWeather;
   vec3 rust=mix(vec3(.10,.052,.034),vec3(.25,.111,.056),oxidePattern);
   diffuseColor.rgb=mix(diffuseColor.rgb,rust,oxide*.86);
   vec2 struck=ironPosition*vec2(66.,55.);
   vec2 cell=floor(struck);
   vec2 center=.33+.34*vec2(ironHash(cell+vec2(4.,23.)),ironHash(cell+vec2(17.,41.)));
   float strikeSize=mix(.12,.39,ironHash(cell));
   float footprint=length(fwidth(struck));
   float dent=pow(1.-smoothstep(.0,strikeSize,length(fract(struck)-center)),2.);
   dent*=ironStrikes*(1.-smoothstep(.17,.40,footprint));
   diffuseColor.rgb*=1.-dent*.21;
  `).replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
   metalnessFactor=mix(metalnessFactor,.08,oxide);
   roughnessFactor=clamp(mix(roughnessFactor,.92,oxide)+dent*.13,.30,1.);
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 surfaceX=dFdx(-vViewPosition),surfaceY=dFdy(-vViewPosition);
   vec3 tangentX=cross(surfaceY,normal),tangentY=cross(normal,surfaceX);
   float determinant=dot(surfaceX,tangentX);
   vec3 dentGradient=sign(determinant)*(dFdx(dent)*tangentX+dFdy(dent)*tangentY);
   normal=normalize(max(abs(determinant),1e-8)*normal+.00085*dentGradient);
  `);
 };
}

export function citongMaterials(){
 const timber=texture('citong-timber-base',true), timberNormal=texture('citong-timber-normal');
 const timberRelief=texture('citong-timber-surface');
 const mud=texture('citong-silt-base',true),mudNormal=texture('citong-silt-normal');
 const mudWear=texture('citong-silt-surface');
 const hemp=texture('canvas-base',true), hempNormal=texture('canvas-normal');
 const metalWear=texture('citong-iron-base',true),metalNormal=texture('citong-iron-normal');
 const metalRelief=texture('citong-iron-surface');
 const wood=(color,age,roughness=.93,tidal=false,finish=false)=>{
  const normal=.72+.22*age;
  const options={color,map:timber,normalMap:timberNormal,normalScale:new T.Vector2(normal,normal),
   roughnessMap:timberRelief,roughness,vertexColors:true,side:T.DoubleSide,
   userData:{timberRelief:true,timberFinish:{age,tidal},citongSkyReflection:finish}};
  if(finish)return new T.MeshPhysicalMaterial({...options,clearcoat:.55,clearcoatRoughness:.39,
   clearcoatNormalMap:timberNormal,clearcoatNormalScale:new T.Vector2(.17,.17),envMapIntensity:.54});
  return new T.MeshStandardMaterial(options);
 };
 const forged=(color,roughness,weather,strikes)=>surface(color,{
  map:metalWear,normalMap:metalNormal,normalScale:new T.Vector2(.59,.59),
  roughnessMap:metalRelief,roughness,metalness:.73,envMapIntensity:.79,
  userData:{forgedIron:{weather,strikes}},
 });
 const fabric=(color,vertexColors=false)=>surface(color,{map:hemp,normalMap:hempNormal,normalScale:new T.Vector2(.6,.6),vertexColors});
 return {
  fresh:wood('#e0bd92',.16),sapwood:wood('#ebcca7',.05),dark:wood('#807972',1),
  shavings:wood('#c5a47a',.22),
  aged:wood('#a99886',.67),oiled:wood('#b38d64',.27,.66,false,true),
  tideWood:wood('#9b8976',.87,.83,true),
  woodChecks:surface('#4d3828',{roughness:.93,side:T.DoubleSide}),
  logBark:surface('#918174',{roughness:.97,map:timber,normalMap:timberNormal,
   normalScale:new T.Vector2(1.1,1.1),roughnessMap:timberRelief,vertexColors:true,side:T.DoubleSide}),
  logEnd:surface('#e8d9bd',{roughness:.87,normalMap:timberNormal,
   normalScale:new T.Vector2(.25,.25),vertexColors:true,side:T.DoubleSide}),
  mud:surface('#c1b4a7',{name:'Citong tidal mud',map:mud,normalMap:mudNormal,normalScale:new T.Vector2(.58,.58),
   roughnessMap:mudWear,roughness:.95,vertexColors:true}),
  pooled:surface('#433e2d',{roughness:.27,metalness:.12,normalMap:mudNormal,normalScale:new T.Vector2(.21,.21)}),
  shell:surface('#c5b99a',{roughness:.66,side:T.DoubleSide,vertexColors:true}),
  root:surface('#554734',{roughness:.94}),
  bark:surface('#655c4e',{roughness:.96,map:timber,normalMap:timberNormal,normalScale:new T.Vector2(.54,.54),vertexColors:true}),
  tile:surface('#785e54',{map:mud,normalMap:mudNormal,normalScale:new T.Vector2(.35,.35),vertexColors:true,side:T.DoubleSide}),
  stone:surface('#969384',{map:mud,normalMap:mudNormal,normalScale:new T.Vector2(.85,.85),vertexColors:true}),
  sootStone:surface('#807063',{map:mud,normalMap:mudNormal,normalScale:new T.Vector2(.86,.86),
   vertexColors:true,userData:{forgeSoot:true}}),
  bellowsLeather:surface('#796451',{map:mud,normalMap:mudNormal,normalScale:new T.Vector2(.30,.30),roughness:.76,vertexColors:true}),
  iron:forged('#a8a8a8',.92,.32,.38),
  ironFace:forged('#c0c2c4',.69,.14,.9),
  ironTidal:forged('#949295',.96,.86,.42),
  hotIron:surface('#79402a',{map:metalWear,normalMap:metalNormal,emissive:'#e44821',emissiveIntensity:.28,roughness:.87}),
  hemp:fabric('#b4a27d'),twistedHemp:fabric('#b4a27d',true),cloth:fabric('#a99b7e'),
  oakum:fabric('#977b54'),
  caulkPaste:surface('#baa075',{roughness:.85,map:mud,normalMap:mudNormal,normalScale:new T.Vector2(.28,.28)}),
  oil:new T.MeshPhysicalMaterial({color:'#855421',roughness:.24,clearcoat:.53,clearcoatRoughness:.23,
   envMapIntensity:.7,userData:{citongSkyReflection:true}}),
  shirts:['#d0c3ab','#8b9b9b','#aea083','#8e8981','#9e7759'].map(fabric),
  trousers:['#5d615d','#68645b','#645548'].map(fabric),
  wraps:['#a99c80','#696a60','#85837a'].map(fabric),
  skins:['#a16d51','#ad7959','#976a52'].map(color=>surface(color,{roughness:.74})),
  black:surface('#332b21'),hair:surface('#302b25'), foliage:surface('#647257',{vertexColors:true}),
  leaf:surface('#ffffff',{roughness:.94,vertexColors:true,side:T.DoubleSide}),
  ceramic:surface('#896343',{roughness:.66,normalMap:mudNormal,normalScale:new T.Vector2(.4,.4)}),
  lacquer:surface('#654137',{roughness:.51,normalMap:timberNormal}),
  lime:surface('#ded0ac',{normalMap:mudNormal,roughness:1,vertexColors:true}),
  coal:surface('#47332a',{normalMap:mudNormal,roughness:1,vertexColors:true}),
  warmCoal:surface('#6f3521',{map:mud,normalMap:mudNormal,emissive:'#9d3015',emissiveIntensity:.36,roughness:1}),
  ember:surface('#b84417',{map:mud,normalMap:mudNormal,emissive:'#eb4a1a',emissiveIntensity:.68,roughness:1}),
  lugSail:surface('#c6ad83',{map:hemp,normalMap:hempNormal,normalScale:new T.Vector2(.40,.40),
   side:T.DoubleSide,roughness:.94,vertexColors:true}),
  furledSail:surface('#9e8b6b',{map:hemp,normalMap:hempNormal,normalScale:new T.Vector2(.51,.51),roughness:.95}),
  bambooRoof:surface('#b19165',{map:hemp,normalMap:hempNormal,normalScale:new T.Vector2(.53,.53),
   roughness:.93,side:T.DoubleSide,vertexColors:true}),
  distantHull:surface('#7a7970',{side:T.DoubleSide}),
  distantMast:surface('#696a62'),
  distantCloth:surface('#a19a83',{side:T.DoubleSide}),
 };
}

