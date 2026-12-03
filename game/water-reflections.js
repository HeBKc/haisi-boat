// Perspective-correct screen-space ray traversal after McGuire & Mara,
// Efficient GPU Screen-Space Ray Tracing (JCGT 2014): https://jcgt.org/published/0003/04/04/
export const waterReflections = `
uniform float optical;
uniform float refraction;
uniform float opticalQuality;
uniform bool waterCaustics;
uniform bool softReflections;
uniform vec3 waterTint;
uniform vec3 waterAbsorption;
uniform float waterTransmission;
uniform sampler2D sceneColor;
uniform sampler2D sceneDepth;
uniform mat4 sceneProjection;

vec4 traceWaterRay(vec3 origin,vec3 ray,float surfaceY,float side,out float reach) {
  vec3 start=(viewMatrix*vec4(origin,1.)).xyz;
  vec3 direction=mat3(viewMatrix)*ray;
  // Read depth coefficients from the same projection used by the capture.
  float projectionA=sceneProjection[2][2],projectionB=sceneProjection[3][2];
  float nearPlane=projectionB/(projectionA-1.);
  reach=4.;
  if(-start.z<=nearPlane)return vec4(0.);
  float range=side<0.?16.:28.;
  if(direction.z>0.)range=min(range,(-start.z-nearPlane*1.005)/direction.z);
  if(range<=.05)return vec4(0.);
  vec3 end=start+direction*range;

  vec4 h0=sceneProjection*vec4(start,1.),h1=sceneProjection*vec4(end,1.);
  vec2 dimensions=vec2(textureSize(sceneDepth,0));
  vec2 p0=(h0.xy/h0.w*.5+.5)*dimensions;
  vec2 p1=(h1.xy/h1.w*.5+.5)*dimensions;
  if(any(lessThan(p0,vec2(.5))) || any(greaterThan(p0,dimensions-.5)))return vec4(0.);
  vec2 line=p1-p0;
  float lengthPx=max(abs(line.x),abs(line.y));
  if(lengthPx<.85)return vec4(0.);
  vec2 stepPx=line/lengthPx;
  vec2 border=mix(vec2(.5),dimensions-.5,step(vec2(0.),stepPx));
  vec2 edgeDistance=(border-p0)*sign(stepPx)/max(abs(stepPx),vec2(.0001));
  edgeDistance=mix(vec2(lengthPx),edgeDistance,step(vec2(.0001),abs(stepPx)));
  float screenEnd=min(lengthPx,min(edgeDistance.x,edgeDistance.y));
  if(screenEnd<=.85)return vec4(0.);

  int maxSteps=opticalQuality>.5?48:24;
  float stride=clamp(screenEnd/float(maxSteps),.8,5.);
  // Interleaved gradient noise in capture space breaks up coarse intervals.
  float jitter=fract(52.9829189*fract(dot(floor(p0),vec2(.06711056,.00583715))));
  float stepAlong=.5+stride*(.35+.55*jitter);
  float inverse0=1./h0.w,inverse1=1./h1.w;
  for(int i=0;i<48;i++){
    if(i>=maxSteps||stepAlong>screenEnd)break;
    vec2 pixel=p0+stepPx*stepAlong;
    float depth=texelFetch(sceneDepth,ivec2(pixel),0).r;
    if(depth<1.){
      float sceneInverse=(depth*2.-1.+projectionA)/projectionB;
      float t=stepAlong/lengthPx;
      float halfInterval=.5*stride/lengthPx;
      float left=mix(inverse0,inverse1,max(0.,t-halfInterval));
      float right=mix(inverse0,inverse1,min(1.,t+halfInterval));
      float rayNear=1./max(left,right),rayFar=1./min(left,right);
      float sceneZ=1./sceneInverse;
      float thickness=.045+.007*sceneZ;
      if(rayFar>=sceneZ && rayNear<sceneZ+thickness){
        // Resolve coverage gradually at silhouettes instead of turning whole
        // depth bands on and off as samples move past the object's edge.
        vec2 uv=pixel/dimensions;
        float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        float refine=clamp((sceneInverse-inverse0)/(inverse1-inverse0+1e-12),0.,1.);
        if(abs(inverse1-inverse0)<1e-8)refine=t;
        float rayDepth=1./mix(inverse0,inverse1,refine);
        reach=abs(direction.z)>.002?clamp((-rayDepth-start.z)/direction.z,0.,range):range*t;
        vec2 ndc=uv*2.-1.;
        vec3 hitView=vec3(ndc.x*sceneZ/sceneProjection[0][0],ndc.y*sceneZ/sceneProjection[1][1],-sceneZ);
        float hitY=cameraPosition.y+dot(hitView,viewMatrix[1].xyz);
        if((hitY-surfaceY)*side<-.13){stepAlong+=stride;continue;}
        float confidence=1.-smoothstep(0.,thickness,max(0.,rayNear-sceneZ));
        float validity=smoothstep(.002,.06,edge)*(1.-smoothstep(range*.7,range,reach))*confidence;
        vec3 color=textureLod(sceneColor,uv,0.).rgb;
        if(softReflections&&side>0.){
          vec2 spread=vec2(clamp(.8+reach*.13,1.,4.));
          float weights=1.;
          for(int j=0;j<4;j++){
            vec2 axis=j<2?vec2(1.,0.):vec2(0.,1.);
            vec2 tap=clamp(uv+axis*spread*(j%2==0?1.:-1.)/dimensions,vec2(.001),vec2(.999));
            float tapDepth=textureLod(sceneDepth,tap,0.).r;
            float tapZ=projectionB/(tapDepth*2.-1.+projectionA);
            float weight=.42*(1.-smoothstep(.06,.30+.015*sceneZ,abs(tapZ-sceneZ)));
            color+=textureLod(sceneColor,tap,0.).rgb*weight;
            weights+=weight;
          }
          color/=weights;
        }
        return vec4(color,validity);
      }
    }
    stepAlong+=stride;
  }
  return vec4(0.);
}

vec3 opticalWater(vec3 point,vec3 n,vec3 eye,vec3 light,vec3 tint,bool clouds) {
  vec3 reflection=reflect(-eye,n);
  vec3 sky=clouds?detailedSky(reflection,light,time):clearSky(reflection,light)+sunDisk(reflection,light);
  if(trialGrade>.5||nightScene>.5)sky=trialReflectionSky(reflection,light);
  float reflectionPath,refractionPath;
  vec4 reflected=vec4(0.),refracted=vec4(0.);
  refractionPath=0.;
  if(optical>.5)reflected=traceWaterRay(point+n*.065,reflection,point.y,1.,reflectionPath);
  vec3 underwater=refract(-eye,n,.7519);
  if(refraction>.5)refracted=traceWaterRay(point-n*.06,underwater,point.y,-1.,refractionPath);
  if(waterCaustics&&nightScene<.5&&refracted.a>0.){
    vec2 p=(point+underwater*refractionPath).xz;
    vec2 wave=p*2.7+vec2(sin(p.y*2.1+time*.91),cos(p.x*1.8-time*.77))*.86;
    float bands=abs(sin(wave.x)*cos(wave.y)+sin(wave.x*.78+wave.y*.71+time*.83)*.55);
    float focus=1.-smoothstep(.06,.14+min(.40,fwidth(bands)),bands);
    float shallow=1.-smoothstep(.8,5.5,refractionPath);
    refracted.rgb+=refracted.rgb*solarColor(light)*focus*shallow*.88;
  }
  vec3 transmission=exp(-waterAbsorption*refractionPath);
  vec3 volume=tint+refracted.a*waterTransmission*(refracted.rgb-tint)*transmission;
  float cosine=clamp(dot(n,eye),0.,1.);
  float fresnel=.0204+.9796*pow(1.-cosine,5.);
  return mix(volume,mix(sky,reflected.rgb,reflected.a),fresnel);
}
`;

// Planar capture is prefiltered by hardware mip maps. On low, nearly level
// views the footprint of a distorted UV can cover several capture texels.
export const planarWaterReflection = `
vec3 filterPlanarReflection(sampler2D reflectionMap,vec2 uv,float roughness){
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  return textureGrad(reflectionMap,clamp(uv,.001,.999),dx*roughness,dy*roughness).rgb;
}
`;

// Local normal variance widens specular highlights that would otherwise be
// smaller than a pixel. See Filament's geometric specular antialiasing.
// https://google.github.io/filament/main/materials.html#anti-aliasing:specularantialiasing
export const waterSpecular = `
float filteredSunGlint(float cosine,float power,float variance){
  float width=1.+power*variance;
  return pow(max(0.,cosine),power/width)/width;
}
`;
