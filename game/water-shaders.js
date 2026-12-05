import {trialWaterGLSL} from './trial-look.js';
import { skyDetail, oceanDetail, oceanRipples } from './ocean-style.js';
import { oceanBoundary, liquidBoundary } from './water-geometry.js';
import { spectralSize, spectralWarp } from './spectral-ocean.js';
import { waterFoam } from './water-foam.js';
import { waterReflections, waterSpecular } from './water-reflections.js';

export const oceanFields = 8;
export const hullStations = 24;

const boundary = `
uniform sampler2D waterAtlas;
uniform vec2 atlasSize;
uniform int hullCount;
uniform float hullLength;
uniform float hullBeam;
uniform mat4 hullInverse;
uniform vec4 hullSection[${hullStations}];
uniform float hullFlare[${hullStations}];

vec2 fieldPixel(vec2 xz, vec3 dims, vec2 tile, float y) {
  vec2 base=vec2(mod(y,tile.y)*dims.x, tile.x+floor(y/tile.y)*dims.z);
  return base+xz;
}
vec2 fieldUV(vec3 p, vec3 dims, vec2 tile, float y) {
  return (fieldPixel(p.xz,dims,tile,y)+.5)/atlasSize;
}
float fieldAt(vec3 p, vec3 dims, vec2 tile) {
  if(any(lessThan(p,vec3(0.))) || any(greaterThan(p,dims-1.))) return 0.;
  float y=floor(p.y);
  return mix(texture2D(waterAtlas,fieldUV(p,dims,tile,y)).r,
    texture2D(waterAtlas,fieldUV(p,dims,tile,min(y+1.,dims.y-1.))).r,fract(p.y));
}
float hullBoundary(vec3 p) {
  float end=abs(p.x)-hullLength*.5;
  // Outside this conservative bound there can be neither hull nor foam.
  if(end>.50 || abs(p.z)>hullBeam+.50) return 1.;
  float x=clamp(p.x/hullLength+.5,0.,1.);
  vec4 a=hullSection[0], b=hullSection[1];
  float fa=hullFlare[0], fb=hullFlare[1];
  for(int i=1;i<${hullStations};i++){
    if(i>=hullCount) break;
    b=hullSection[i];fb=hullFlare[i];
    if(x<=b.x || i==hullCount-1) break;
    a=b;fa=fb;
  }
  float t=smoothstep(a.x,b.x,x);
  vec3 form=mix(a.yzw,b.yzw,t);
  float y=clamp((p.y-form.y)/max(.001,form.z-form.y),0.,1.);
  float halfWidth=.5*form.x*(.035+.965*pow(y,mix(fa,fb,t)));
  return max(max(end,abs(p.z)-halfWidth),max(form.y-p.y,p.y-form.z));
}
`;

// Both geometry and per-pixel lighting sample the same two FFT bands. Keeping
// the short waves in the fragment stage avoids a flat far sea on sparse geometry.
const spectrumGLSL = `
uniform sampler2D swellMap;
uniform sampler2D windWaveMap;
uniform sampler2D swellSlopeMap;
uniform sampler2D windSlopeMap;
uniform vec2 spectrumLength;
uniform float spectrumBlend;
uniform vec2 waveOffset;
const int fftSize=${spectralSize};
const vec2 warpA=vec2(${spectralWarp[0].slice(0,2).join(',')});
const vec2 warpB=vec2(${spectralWarp[1].slice(0,2).join(',')});
const vec2 warpScale=vec2(${spectralWarp[0][2]}.0,${spectralWarp[1][2]}.0);
vec2 waveCoordinates(vec2 p){
  return p+warpScale*sin(vec2(dot(warpA,p),dot(warpB,p)));
}
vec2 worldSlope(vec2 gradient,vec2 p){
  vec2 offset=gradient*warpScale*cos(vec2(dot(warpA,p),dot(warpB,p)));
  return gradient+offset.x*warpA+offset.y*warpB;
}
float waveTexel(sampler2D field,ivec2 cell){
  vec2 heights=texelFetch(field,cell & ivec2(fftSize-1),0).rg;
  return mix(heights.x,heights.y,spectrumBlend);
}
vec3 waveField(sampler2D field,vec2 point,float extent){
  float density=float(fftSize)/extent;
  vec2 grid=fract(point/extent)*float(fftSize);
  ivec2 cell=ivec2(floor(grid));vec2 f=fract(grid);
  float a=waveTexel(field,cell), b=waveTexel(field,cell+ivec2(1,0));
  float c=waveTexel(field,cell+ivec2(0,1)), d=waveTexel(field,cell+ivec2(1,1));
  return vec3(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),
    density*vec2(mix(b-a,d-c,f.y),mix(c-a,d-b,f.x)));
}
vec2 waveSlope(sampler2D field,vec2 point,float extent){
  vec2 grid=fract(point/extent)*float(fftSize);
  ivec2 cell=ivec2(floor(grid));vec2 f=fract(grid);
  vec4 a=texelFetch(field,cell & ivec2(fftSize-1),0);
  vec4 b=texelFetch(field,(cell+ivec2(1,0)) & ivec2(fftSize-1),0);
  vec4 c=texelFetch(field,(cell+ivec2(0,1)) & ivec2(fftSize-1),0);
  vec4 d=texelFetch(field,(cell+ivec2(1,1)) & ivec2(fftSize-1),0);
  vec4 slopes=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
  return mix(slopes.xy,slopes.zw,spectrumBlend);
}
`;
export const oceanVertex = `
#include <common>
#include <shadowmap_pars_vertex>
uniform float time;
uniform float amplitude;
uniform int waveCount;
uniform vec4 waveTerms[7];
uniform bool useSpectrum;
attribute float waveSpacing;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vWaveHeight;
${spectrumGLSL}
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  vec3 swell=vec3(0.);
  if(useSpectrum){
    vec2 p=waveCoordinates(world.xz+waveOffset);
    swell=waveField(swellMap,p,spectrumLength.x)*(1.-smoothstep(4.,18.,waveSpacing))
      +waveField(windWaveMap,p,spectrumLength.y)*(1.-smoothstep(1.1,6.,waveSpacing));
  }else{
    for(int i=0;i<7;i++){
      if(i>=waveCount)break;
      vec4 term=waveTerms[i];
      float phase=dot(term.xy,world.xz)-term.z*time;
      float resolved=1.-smoothstep(.8,2.8,length(term.xy)*waveSpacing);
      swell+=term.w*vec3(sin(phase)*resolved,cos(phase)*term.xy);
    }
  }
  world.y+=amplitude*swell.x;
  vNormal=normalize(vec3(-swell.y*amplitude,1.,-swell.z*amplitude));
  vWaveHeight=swell.x;
  vWorld=world.xyz;
  vec3 transformedNormal=mat3(viewMatrix)*vNormal;
  vec4 worldPosition=world;
  #include <shadowmap_vertex>
  gl_Position=projectionMatrix*viewMatrix*world;
}
`;

export const oceanFragment = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
uniform float time;
uniform float amplitude;
uniform bool useSpectrum;
uniform float detail;
uniform int waterEffect;
uniform vec2 rippleWind;
uniform float shoreMotion;
uniform float waveEnergy;
uniform mat4 wakeInverse;
uniform float wakeLength;
uniform int floatCount;
uniform mat4 floatInverse[6];
uniform vec3 floatBox[6];
uniform int waveCount;
uniform vec4 waveTerms[7];
uniform int oceanFogMode;
uniform vec3 oceanFogColor;
uniform vec3 oceanFogRange;
${spectrumGLSL}
uniform vec3 lightDirection;
uniform int fieldCount;
uniform vec3 fieldOrigin[${oceanFields}];
uniform vec3 fieldDims[${oceanFields}];
uniform float fieldSpacing[${oceanFields}];
uniform vec2 fieldTile[${oceanFields}];
uniform mat4 fieldInverse[${oceanFields}];
varying vec3 vWorld;
varying vec3 vNormal;
varying float vWaveHeight;
${boundary}
${skyDetail}
${waterReflections}
${waterSpecular}
${trialWaterGLSL}
uniform vec4 waterLamp;
${oceanRipples}
${waterFoam}

float oceanSunShadow(){
  float visibility=1.;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow shadow;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
      shadow=directionalLightShadows[i];
      visibility*=receiveShadow?getShadow(directionalShadowMap[i],shadow.shadowMapSize,
        shadow.shadowIntensity,shadow.shadowBias,shadow.shadowRadius,vDirectionalShadowCoord[i]):1.;
    }
    #pragma unroll_loop_end
  #endif
  return visibility;
}

#if NUM_SPOT_LIGHTS > 0
vec3 oceanSpotlight(vec3 worldNormal,vec3 worldEye){
  vec3 positionView=(viewMatrix*vec4(vWorld,1.)).xyz;
  vec3 n=normalize(mat3(viewMatrix)*worldNormal),v=normalize(mat3(viewMatrix)*worldEye);
  vec3 result=vec3(0.);
  IncidentLight incident;
  // Real light uniforms and the same PCF shadow maps used by opaque PBR meshes.
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
    getSpotLightInfo(spotLights[i],positionView,incident);
    if(incident.visible){
      float visibility=1.;
      #if defined(USE_SHADOWMAP) && (UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS)
        SpotLightShadow shadow=spotLightShadows[i];
        visibility=receiveShadow?getShadow(spotShadowMap[i],shadow.shadowMapSize,
          shadow.shadowIntensity,shadow.shadowBias,shadow.shadowRadius,vSpotLightCoord[i]):1.;
      #endif
      vec3 h=normalize(incident.direction+v);
      float nl=max(dot(n,incident.direction),0.),nv=max(dot(n,v),.001);
      float nh=max(dot(n,h),0.),vh=clamp(dot(v,h),0.,1.);
      // Effective roughness includes antialiasing of view-dependent wave normals.
      float roughness=.24;
      float alphaSq=pow4(roughness);
      float d=nh*nh*(alphaSq-1.)+1.;
      float distribution=alphaSq/(PI*d*d);
      float geometry=.5/max(nl*sqrt(nv*nv*(1.-alphaSq)+alphaSq)
        +nv*sqrt(nl*nl*(1.-alphaSq)+alphaSq),.001);
      float fresnel=.02+.98*pow(1.-vh,5.);
      result+=incident.color*visibility*nl*(waterTint*.18+vec3(distribution*geometry*fresnel));
    }
  }
  #pragma unroll_loop_end
  return result;
}
#endif

void main(){
  vec2 point=vWorld.xz+waveOffset;
  float footprint=max(length(dFdx(point)),length(dFdy(point)));
  float contact=0.;
  if(hullCount>1){
    float edge=hullBoundary((hullInverse*vec4(vWorld,1.)).xyz);
    if(edge<=0.) discard;
    contact=1.-smoothstep(.035,.48,edge);
  }
  for(int i=0;i<6;i++){
    if(i>=floatCount)break;
    vec3 local=(floatInverse[i]*vec4(vWorld,1.)).xyz;
    vec3 size=floatBox[i];
    float edge=max(max(abs(local.x)-size.x*.5,abs(local.z)-size.z*.5),max(-local.y,local.y-size.y));
    if(edge<0.)discard;
    contact=max(contact,1.-smoothstep(.028,.35,edge));
  }
  for(int i=0;i<${oceanFields};i++){
    if(i>=fieldCount)break;
    vec3 local=(fieldInverse[i]*vec4(vWorld,1.)).xyz;
    vec3 cell=(local-fieldOrigin[i])/fieldSpacing[i];
    vec3 dims=fieldDims[i];
    if(any(lessThan(cell,vec3(0.)))||any(greaterThanEqual(cell,dims)))continue;
    vec2 tile=fieldTile[i];
    float data=fieldAt(cell-.5,dims,tile);
    if(data>${oceanBoundary}) discard;
    // Smoothing the shell transition can erode the last interior cell below the rim.
    vec3 inner=floor(cell);
    if(texelFetch(waterAtlas,ivec2(fieldPixel(inner.xz,dims,tile,inner.y)),0).g>.5)discard;
    contact=max(contact,smoothstep(.08,${oceanBoundary},data));
  }
  vec3 sight=cameraPosition-vWorld;
  float dist=length(sight);
  vec3 eye=sight/dist;
  vec3 light=lightDirection;
  vec2 ripple=windRipples(point,time,footprint,waterEffect,rippleWind);
  vec3 surfaceNormal=vNormal;
  if(useSpectrum){
    vec2 warped=waveCoordinates(point);
    vec2 longWave=waveSlope(swellSlopeMap,warped,spectrumLength.x);
    vec2 shortWave=waveSlope(windSlopeMap,warped,spectrumLength.y);
    // Filter subpixel slopes by projected footprint, rather than deleting a
    // whole band at a fixed distance from the ship.
    vec2 slope=worldSlope(longWave*(1.-smoothstep(1.5,7.,footprint))+
      shortWave*(1.-smoothstep(.4,2.5,footprint)),point);
    surfaceNormal=normalize(vec3(-slope.x*amplitude,1.,-slope.y*amplitude));
  }else if(waterEffect>0){
    vec2 slope=vec2(0.);
    for(int i=0;i<7;i++){
      if(i>=waveCount)break;
      vec4 term=waveTerms[i];
      // Filter undersampled normals before they make regular highlights
      // across the horizon. Keep this fade independent of wave displacement.
      float fade=1.-smoothstep(.38,1.85,length(term.xy)*footprint);
      slope+=term.w*term.xy*cos(dot(term.xy,vWorld.xz)-term.z*time)*fade;
    }
    surfaceNormal=normalize(vec3(-slope.x*amplitude,1.,-slope.y*amplitude));
  }
  // Grazing angles compress successive wave crests into the same rows.
  // Bring the reflected normal toward the horizon's unresolved average.
  float grazingDetail=smoothstep(.015,.105,eye.y);
  vec3 n=normalize(mix(vec3(0.,1.,0.),surfaceNormal+vec3(ripple.x,0.,ripple.y),grazingDetail));
  vec3 normalDx=dFdx(n),normalDy=dFdy(n);
  float glintVariance=min(.015,.15*(dot(normalDx,normalDx)+dot(normalDy,normalDy)));
  float fresnel=pow(1.-max(dot(eye,n),0.),3.);
  vec3 color=mix(waterTint,vec3(.32,.49,.49),fresnel*.82);
  #ifdef LIGHTWEIGHT_WATER
  vec3 reflected=reflect(-eye,n);
  color=mix(waterTint*mix(1.,.25,nightScene),trialSky(reflected,light),fresnel);
  color+=trialWaterGlint(dot(reflected,light),glintVariance);
  #else
  if(trialGrade>.5||nightScene>.5){
    vec3 ray=reflect(-eye,n);
    color=trialWaterColor(ray,light,.022+.88*pow(1.-max(dot(eye,n),0.),4.),glintVariance);
    color=mix(color,waterTint*mix(1.,.25,nightScene),(.72-.6*fresnel)*mix(1.,.72,nightScene));
  }else{
    color+=vec3(1.,.82,.48)*filteredSunGlint(dot(reflect(-light,n),eye),190.,glintVariance)*2.5;
    if(detail>.5){${oceanDetail}}
    if(atmosphere>.5){
      vec3 reflected=reflect(-eye,n);
      float fres=.025+.975*pow(1.-max(0.,dot(eye,n)),5.);
      color=mix(color,clearSky(reflected,light),min(.75,fres*.75));
      color+=sunDisk(reflected,light)*fres*.24;
    }
  }
  if((optical>.5||refraction>.5) && dist<95.){
    vec3 tint=nightScene>.5?waterTint*.25:waterTint;
    vec3 enhanced=opticalWater(vWorld,n,eye,light,tint,detail>.5||atmosphere>.5);
    float sun=max(0.,dot(reflect(-light,n),eye));
    if(trialGrade>.5||nightScene>.5)enhanced+=trialWaterGlint(sun,glintVariance);
    else enhanced+=vec3(1.,.78,.46)*(filteredSunGlint(sun,142.,glintVariance)*2.8+pow(sun,25.)*.11);
    color=mix(color,enhanced,1.-smoothstep(60.,95.,dist));
  }
  #endif
  if(waterEffect>0){
    float foam=0.;
    float slope=length(surfaceNormal.xz)/max(.1,surfaceNormal.y);
    if(waterEffect>1 && waveEnergy>.14){
      // Lightspeed GDC 2023: use resolved surface steepness as a proxy for
      // breaking. Restrict the effect to the upper shoulder of the wave.
      float crest=smoothstep(.27,.73,vWaveHeight*amplitude/max(.12,waveEnergy));
      foam=crest*smoothstep(.11,.30,slope)*smoothstep(.14,.85,waveEnergy)
           *(1.-smoothstep(.36,1.5,footprint));
      if(foam>.018){
        // Wind-aligned streaks leave water between neighbouring caps.
        vec2 advected=point-rippleWind*time*.42;
        vec2 cap=vec2(dot(advected,rippleWind),dot(advected,vec2(-rippleWind.y,rippleWind.x)));
        float strands=weatherNoise(cap*vec2(1.35,.40));
        foam*=mix(.12,.79,smoothstep(.27,.70,strands));
      }
    }
    if(contact>.01 && footprint<.55){
      float calm=.12+.22*smoothstep(.045,.33,slope);
      float activity=calm+.81*smoothstep(.16,3.1,shoreMotion)+.26*smoothstep(.10,1.1,waveEnergy);
      float waterline=pow(contact,1.4)*activity*(1.-smoothstep(.14,.55,footprint));
      foam=max(foam,waterline);
    }
    if(wakeLength>0. && shoreMotion>.24 && footprint<.85){
      vec2 boat=(wakeInverse*vec4(vWorld,1.)).xz;
      float aft=-boat.x-wakeLength*.5;
      float reach=clamp(shoreMotion*5.,2.,24.);
      if(aft>0. && aft<reach){
        float edge=abs(boat.y)-(.17+aft*.21);
        float kelvin=exp(-8.*edge*edge)*(.53+.47*cos(aft*2.9-time*1.9));
        float churn=.48*exp(-2.4*boat.y*boat.y-aft*.20);
        float dissipate=(1.-smoothstep(reach*.28,reach,aft))*smoothstep(.24,2.,shoreMotion);
        foam=max(foam,(kelvin+churn)*dissipate*.78);
      }
    }
    if(foam>.012){
      vec3 foamed=shadeFoam(color,point-rippleWind*time*.31,min(1.,foam),footprint,n,eye,light);
      color=mix(foamed,color+(foamed-color)*.15,nightScene);
    }
  }
  color*=mix(vec3(.72,.80,.85),vec3(1.),oceanSunShadow());
  #if NUM_SPOT_LIGHTS > 0
    color+=oceanSpotlight(n,eye);
  #endif
  if(waterLamp.w>0.){
    vec3 toLamp=waterLamp.xyz-vWorld;
    float range=max(.12,length(toLamp));
    float glint=filteredSunGlint(dot(reflect(-eye,n),toLamp/range),40.,glintVariance);
    color+=vec3(1.,.46,.16)*waterLamp.w*glint*(1.-smoothstep(2.,13.,range))/(1.+range);
  }
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Match MeshStandardMaterial's camera-depth fog and output-colour ordering.
  // This keeps coastlines continuous across the terrain/water boundary.
  float fogDepth=max(0.,-(viewMatrix*vec4(vWorld,1.)).z);
  float fogAmount=0.;
  if(oceanFogMode==1)fogAmount=smoothstep(oceanFogRange.x,oceanFogRange.y,fogDepth);
  else if(oceanFogMode==2)fogAmount=1.-exp(-pow(oceanFogRange.z*fogDepth,2.));
  gl_FragColor.rgb=mix(gl_FragColor.rgb,oceanFogColor,fogAmount);
}
`;

export const liquidVertex = `
uniform vec2 slope;
varying vec3 vWorld;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  world.y+=dot(world.xz-modelMatrix[3].xz,slope);
  vWorld=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}
`;

export const liquidFragment = `
uniform float time;
uniform float detail;
uniform vec3 lightDirection;
uniform vec2 slope;
uniform int parametric;
uniform vec2 bayRange;
uniform vec3 regionOrigin;
uniform vec3 regionDims;
uniform float regionSpacing;
uniform vec2 regionTile;
uniform mat4 regionInverse;
varying vec3 vWorld;
${boundary}
${skyDetail}
${waterReflections}
void main(){
  if(parametric==1){
    vec3 p=(hullInverse*vec4(vWorld,1.)).xyz;
    if(p.x<bayRange.x || p.x>bayRange.y || hullBoundary(p)>.005) discard;
  }else{
    vec3 p=(regionInverse*vec4(vWorld,1.)).xyz;
    if(fieldAt((p-regionOrigin)/regionSpacing-.5,regionDims,regionTile)<${liquidBoundary}) discard;
  }
  vec3 eye=normalize(cameraPosition-vWorld);
  vec2 point=vWorld.xz;
  vec2 ripple=vec2(sin(dot(point,vec2(2.8,3.7))-time*.94),sin(dot(point,vec2(4.3,-2.5))+time*.7))*.027;
  vec3 n=normalize(vec3(ripple.x-slope.x,1.,ripple.y-slope.y));
  if(dot(n,eye)<0.) n=-n;
  vec3 tint=vec3(.017,.19,.21);
  float fres=pow(1.-max(dot(n,eye),0.),4.);
  vec3 color=mix(tint,clearSky(reflect(-eye,n),lightDirection),fres*.54);
  color+=vec3(.87,.96,.88)*pow(max(0.,dot(reflect(-lightDirection,n),eye)),87.)*.66;
  if(nightScene>.5){tint=vec3(.006,.024,.041);color=mix(tint,nightSkyBase(reflect(-eye,n),lightDirection),fres*.54);}
  if(optical>.5||refraction>.5)color=opticalWater(vWorld,n,eye,lightDirection,tint,detail>.5||atmosphere>.5);
  gl_FragColor=vec4(color,.90);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
