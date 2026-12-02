// Fixed-budget raymarch, adapted from the Three.js WebGL volume cloud demo.
// https://threejs.org/examples/webgl_volume_cloud.html
import {skyDetail} from './ocean-style.js';

export const cameraRay=`
uniform mat4 inverseProjection;
uniform mat4 cameraWorld;
vec3 viewPoint(vec2 uv,float depth){
  vec4 p=inverseProjection*vec4(uv*2.-1.,depth*2.-1.,1.);
  return p.xyz/p.w;
}
`;

export const cloudFragment=`
uniform vec2 resolution;
uniform sampler3D cloudNoise;
uniform sampler2D sceneDepth;
uniform vec3 sunDirection;
uniform float clockTime;
uniform int cloudSteps;
${cameraRay}
out vec4 outputColor;
float density(vec3 p){
  float h=clamp((p.y-330.)/250.,0.,1.);
  vec2 drift=vec2(clockTime*2.9,-clockTime*1.3);
  vec3 samplePoint=vec3((p.xz+drift)/2500.,p.y/880.);
  float shape=texture(cloudNoise,samplePoint).r;
  float erosion=texture(cloudNoise,samplePoint*2.12+vec3(.27,.41,.52)).r;
  float profile=smoothstep(0.,.19,h)*(1.-smoothstep(.64,1.,h));
  return max(0.,shape-.48-(1.-erosion)*.14)*profile*2.05;
}
void main(){
  vec2 uv=gl_FragCoord.xy/resolution;
  if(texture(sceneDepth,uv).r<1.){outputColor=vec4(0.);return;}
  vec3 direction=normalize(mat3(cameraWorld)*viewPoint(uv,1.));
  if(direction.y<.024){outputColor=vec4(0.);return;}
  vec3 origin=cameraWorld[3].xyz;
  float start=max(0.,(330.-origin.y)/direction.y),finish=min(7500.,(580.-origin.y)/direction.y);
  if(finish<=start){outputColor=vec4(0.);return;}
  float dt=(finish-start)/float(cloudSteps);
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 color=vec3(0.);
  float transmittance=1.;
  float backlight=pow(max(0.,dot(sunDirection,direction)),9.);
  vec3 lightColor=mix(vec3(1.,.69,.47),vec3(1.,.96,.9),smoothstep(.10,.68,sunDirection.y));
  for(int i=0;i<20;i++){
    if(i>=cloudSteps)break;
    vec3 p=origin+direction*(start+(float(i)+jitter)*dt);
    float d=density(p);
    if(d>.001){
      float shade=exp(-2.2*density(p+sunDirection*55.)-1.25*density(p+sunDirection*128.));
      vec3 lit=vec3(.24,.31,.42)+lightColor*(.13+.73*shade+.41*backlight*shade);
      float alpha=1.-exp(-d*dt*.027);
      color+=lit*alpha*transmittance;
      transmittance*=1.-alpha;
      if(transmittance<.025)break;
    }
  }
  float fade=smoothstep(.024,.092,direction.y);
  outputColor=vec4(color*fade,(1.-transmittance)*fade);
}
`;

// Small multiscale bloom pyramid. All filtering happens in scene-linear HDR.
// https://threejs.org/docs/pages/UnrealBloomPass.html
export const bloomFragment=`
uniform sampler2D source;
uniform vec2 resolution;
uniform bool threshold;
out vec4 outputColor;
vec3 readBright(vec2 uv){
  vec3 value=texture(source,uv).rgb;
  if(!threshold)return value;
  float peak=max(value.r,max(value.g,value.b));
  float knee=clamp(peak-1.10,0.,.75);
  return min(value,vec3(8.))*max(knee*knee/1.5,peak-1.48)/max(peak,.001);
}
void main(){
  vec2 uv=gl_FragCoord.xy/resolution;
  vec2 d=.78/resolution;
  vec3 color=.28*readBright(uv);
  color+=.12*(readBright(uv+vec2(d.x,0))+readBright(uv-vec2(d.x,0))
    +readBright(uv+vec2(0,d.y))+readBright(uv-vec2(0,d.y)));
  color+=.06*(readBright(uv+d)+readBright(uv-d)
    +readBright(uv+vec2(d.x,-d.y))+readBright(uv+vec2(-d.x,d.y)));
  outputColor=vec4(color,1.);
}
`;

export const atmosphereDisplay=`
uniform sampler2D sceneDepth,clouds,bloomNear,bloomMedium,bloomFar;
uniform vec2 renderSize;
uniform vec3 sunDirection;
uniform bool useClouds,useBloom,useFog,atPort;
uniform bool localSeaMist;
${cameraRay}
${skyDetail}
vec3 atmosphereColor(vec3 color,vec2 uv){
  if(useFog||useClouds||localSeaMist){
    float depth=texture(sceneDepth,uv).r;
    bool sky=depth>=1.;
    if(useClouds&&sky){
      vec4 cloud=texture(clouds,uv);
      color=color*(1.-cloud.a)+cloud.rgb;
    }
    if(useFog&&!sky){
      vec3 delta=mat3(cameraWorld)*viewPoint(uv,depth);
      vec3 ray=normalize(delta);
      float eye=cameraWorld[3].y,endpoint=eye+delta.y;
      float height=atPort?13.:32.;
      float lowest=max(0.,min(eye,endpoint));
      float dh=abs(max(0.,eye)-max(0.,endpoint))/height;
      float density=exp(-lowest/height)*(dh<.015?1.-dh*.5:(1.-exp(-dh))/dh);
      float distanceToScene=min(length(delta),3400.);
      float transmittance=exp(-distanceToScene*(atPort?.00034:.00115)*density);
      vec3 air=mix(vec3(.30,.43,.50),clearSky(ray,sunDirection),.47);
      air+=solarColor(sunDirection)*.39*pow(max(0.,dot(ray,sunDirection)),16.);
      color=mix(air,color,transmittance);
    }
    if(localSeaMist){
      vec3 eye=cameraWorld[3].xyz;
      vec3 delta=mat3(cameraWorld)*viewPoint(uv,depth);
      vec3 ray=normalize(delta);
      float range=min(length(delta),520.);
      float opacity=0.;
      for(int i=0;i<8;i++){
        vec3 point=eye+ray*range*(float(i)+.5)/8.;
        vec2 a=(point.xz-vec2(115.,-14.))/vec2(72.,49.);
        vec2 b=(point.xz-vec2(235.,71.))/vec2(98.,57.);
        opacity+=(exp(-dot(a,a))+exp(-dot(b,b)))*exp(-abs(point.y-1.5)/12.);
      }
      float scatter=1.-exp(-opacity*range*.00068);
      float glow=pow(max(dot(ray,sunDirection),0.),11.);
      vec3 mist=mix(vec3(.34,.44,.54),vec3(.039,.071,.12),nightScene);
      mist+=mix(vec3(.68,.50,.32),vec3(.16,.24,.42),nightScene)*glow;
      color=mix(color,mist,scatter);
    }
  }
  if(useBloom)color+=.24*texture(bloomNear,uv).rgb+.15*texture(bloomMedium,uv).rgb+.09*texture(bloomFar,uv).rgb;
  return color;
}
`;
