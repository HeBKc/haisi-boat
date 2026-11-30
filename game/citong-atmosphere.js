import * as T from 'three';

export const citongSun=[-.74,.113,.64];

export function citongReflection(){
 const width=128,height=64;
 const data=new Uint16Array(width*height*4);
 const sun=new T.Vector3(...citongSun).normalize();
 const horizon=new T.Color('#b2b4ad');
 const zenith=new T.Color('#8a9bb2');
 const bank=new T.Color('#615348');
 const warm=new T.Color('#ffd1a2');
 const direction=new T.Vector3(),color=new T.Color();
 for(let row=0;row<height;row++){
  const latitude=((row+.5)/height-.5)*Math.PI;
  const y=Math.sin(latitude),circle=Math.cos(latitude);
  for(let col=0;col<width;col++){
   const longitude=((col+.5)/width-.5)*2*Math.PI;
   direction.set(circle*Math.cos(longitude),y,circle*Math.sin(longitude));
   const towardSun=Math.max(0,direction.dot(sun));
   const glow=.53*towardSun**21+1.65*towardSun**160;
   color.copy(horizon).lerp(y>0?zenith:bank,Math.min(1,Math.abs(y)*1.55)**.72);
   color.r+=warm.r*glow;color.g+=warm.g*glow;color.b+=warm.b*glow;
   const offset=(row*width+col)*4;
   data[offset]=T.DataUtils.toHalfFloat(color.r);
   data[offset+1]=T.DataUtils.toHalfFloat(color.g);
   data[offset+2]=T.DataUtils.toHalfFloat(color.b);
   data[offset+3]=T.DataUtils.toHalfFloat(1);
  }
 }
 const map=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
 map.mapping=T.EquirectangularReflectionMapping;
 map.minFilter=map.magFilter=T.LinearFilter;
 map.needsUpdate=true;
 return map;
}

// Shared by the solid riverbank and the reflective water so the haze meets at the shore.
export const riverMist=`
uniform vec3 lightDirection;
uniform vec3 mistColor;
uniform float time;
uniform float mistRiverOffset;

vec3 litMist(vec3 direction){
  float towardSun=max(0.,dot(direction,lightDirection));
  vec3 airborne=mistColor*mix(vec3(.92,1.01,1.08),vec3(1.16,1.03,.87),pow(towardSun,7.));
  return airborne+vec3(.29,.132,.047)*(pow(towardSun,18.)*.39+pow(towardSun,68.)*.61);
}

// Keep the cloud-veiled shafts tied to the horizon, with a soft angular falloff.
float dawnScattering(vec3 direction){
  vec2 horizontalSun=normalize(lightDirection.xz);
  vec2 tangent=vec2(-horizontalSun.y,horizontalSun.x);
  float side=dot(direction.xz,tangent);
  float source=max(0.,dot(direction,lightDirection));
  float band=.55+.36*sin(side*36.+.8*sin(side*16.)+time*.034);
  float height=1.-smoothstep(.13,.44,abs(direction.y-lightDirection.y));
  return pow(source,29.)*height*(.27+.73*band*band);
}

vec3 throughRiverMist(vec3 color,vec3 origin,vec3 point){
  vec3 ray=point-origin;
  float distanceToPoint=length(ray);
  vec3 direction=ray/max(.001,distanceToPoint);
  float low=max(0.,min(origin.y,point.y));
  float high=max(0.,max(origin.y,point.y));
  float rise=(high-low)/4.2;
  // Integrate an exponential density along the sightline, including when it is level.
  float averageDensity=exp(-low/4.2)*(rise<.02?1.-.5*rise:(1.-exp(-rise))/rise);
  vec2 midpoint=mix(origin.xz,point.xz,.58);
  midpoint.y-=mistRiverOffset;
  float drift=.61*sin(midpoint.y*.085+sin(midpoint.x*.046)*1.7-time*.13)
    +.39*sin(midpoint.y*.156+midpoint.x*.067+time*.071);
  float alongRiver=smoothstep(10.,58.,midpoint.y);
  float ribbon=smoothstep(-.23,.65,drift);
  float density=.00086+.017*averageDensity*(.27+alongRiver*(.55+.50*ribbon));
  vec3 scattered=litMist(direction)+vec3(.20,.107,.043)*dawnScattering(direction)*alongRiver;
  return mix(color,scattered,1.-exp(-distanceToPoint*density));
}
`;

// These sky and water functions share the same sun and haze as opaque meshes.
export const citongDawn=`
float dawnCloud(vec2 uv){
  vec2 wind=vec2(time*.0018,-time*.00113);
  uv=uv*vec2(.82,1.36)+wind;
  vec2 warp=vec2(weatherNoise(uv*.21+vec2(1.,8.)),weatherNoise(uv*.27+vec2(6.,2.)))-.5;
  vec2 p=uv+warp*2.15;
  return .58*weatherNoise(p)+.28*weatherNoise(p*2.13+12.)
    +.11*weatherNoise(p*4.48+22.)+.048*weatherNoise(p*8.61+6.);
}

vec3 dawnSkyBase(vec3 direction){
  float towardSun=max(0.,dot(direction,lightDirection));
  float haze=1.-smoothstep(.001,.136,direction.y);
  vec3 background=clearSky(direction,lightDirection)*vec3(.83,.90,.97);
  background=mix(background,litMist(direction),haze*.79);
  return background+vec3(.42,.175,.054)*pow(towardSun,13.)*(1.-smoothstep(.103,.36,direction.y));
}

vec3 dawnSky(vec3 direction,float solarDisk){
  vec3 background=dawnSkyBase(direction);
  vec2 uv=direction.xz/max(.13,direction.y+.155)*2.23;
  float source=max(0.,dot(direction,lightDirection));
  float dissipate=smoothstep(.037,.19,direction.y);
  float cloud=dawnCloud(uv);
  float cloudOpacity=(skyPanoramaBlend>.5?.30:1.)*smoothstep(.405,.65,cloud)*dissipate;
  vec2 toward=normalize(lightDirection.xz);
  float neighbour=dawnCloud(uv-toward*.43);
  float silver=max(0.,cloud-neighbour)*dissipate;
  vec3 shade=mix(vec3(.125,.163,.226),vec3(.45,.30,.23),pow(source,7.));
  vec3 underside=shade+vec3(.25,.232,.223)*smoothstep(.56,.80,cloud);
  vec3 result=mix(background,underside,cloudOpacity*.83);
  result+=vec3(.83,.43,.21)*silver*(.23+.77*pow(source,10.));
  float hazeLight=dawnScattering(direction)*(1.-cloudOpacity);
  result+=vec3(.44,.191,.065)*(1.-smoothstep(.096,.35,direction.y))*hazeLight*.75;
  float cosine=clamp(dot(direction,lightDirection),-1.,1.);
  float angular=length(cross(direction,lightDirection));
  float pixel=max(.00043,fwidth(angular)*.75);
  float core=(1.-smoothstep(.00465-pixel,.00465+pixel,angular))*step(0.,cosine);
  vec3 warmSun=solarColor(lightDirection)*vec3(1.12,.87,.64);
  result+=warmSun*pow(source,1550.)*(1.-cloudOpacity*.55)*.43;
  return result+warmSun*core*solarDisk*9.6*(1.-cloudOpacity*.93);
}

vec3 dawnGlints(vec3 eye,vec3 normal,float spread,float footprint){
  vec3 halfway=normalize(eye+lightDirection);
  vec2 error=halfway.xz-normal.xz;
  vec2 forward=normalize(lightDirection.xz);
  vec2 lateral=vec2(-forward.y,forward.x);
  float rippleAA=min(.024,footprint*.0029);
  vec2 slopes=vec2(dot(error,forward),dot(error,lateral));
  vec2 radius=vec2(.046,.023)*spread+vec2(rippleAA);
  float streak=1./pow(1.+dot(slopes/radius,slopes/radius),2.);
  float grazing=smoothstep(.028,.21,eye.y);
  return solarColor(lightDirection)*vec3(1.,.77,.51)*streak*grazing*1.86;
}
`;

export function applyRiverMist(material,uniforms){
 const compile=material.onBeforeCompile;
 const cacheKey=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>`${cacheKey}:citong-mist`;
 material.onBeforeCompile=shader=>{
  compile.call(material,shader);
  Object.assign(shader.uniforms,uniforms);
  const worldPoint='varying vec3 mistPoint;\n';
  shader.vertexShader=worldPoint+shader.vertexShader.replace('#include <project_vertex>',`
   vec4 mistPosition=vec4(transformed,1.);
   #ifdef USE_BATCHING
     mistPosition=batchingMatrix*mistPosition;
   #endif
   #ifdef USE_INSTANCING
     mistPosition=instanceMatrix*mistPosition;
   #endif
   mistPoint=(modelMatrix*mistPosition).xyz;
   #include <project_vertex>
  `);
  shader.fragmentShader=worldPoint+riverMist+shader.fragmentShader.replace('#include <opaque_fragment>',`
   outgoingLight=throughRiverMist(outgoingLight,cameraPosition,mistPoint);
   #include <opaque_fragment>
  `);
 };
}
