import {trialSkyGLSL} from './trial-look.js';

export const skyDetail = `
uniform float atmosphere;
uniform float trialGrade;
${trialSkyGLSL}
uniform sampler2D skyPanorama;
uniform float skyPanoramaBlend;
float weatherHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float weatherNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(weatherHash(i),weatherHash(i+vec2(1,0)),f.x),mix(weatherHash(i+vec2(0,1)),weatherHash(i+1.),f.x),f.y);
}
vec3 solarColor(vec3 light) {
  return exp(-vec3(.028,.077,.152)/(max(0.,light.y)+.10));
}
vec3 sunDisk(vec3 ray,vec3 light) {
  float cosine=max(0.,dot(ray,light));
  float disk=smoothstep(.999976,.999991,cosine);
  return solarColor(light)*(disk*24.+pow(cosine,1850.)*1.1);
}
vec3 proceduralSky(vec3 ray, vec3 light) {
  float elevation = max(0.,ray.y);
  float cosine=clamp(dot(ray,light),-1.,1.);
  if(atmosphere>.5){
    float path=1./(elevation+.15);
    vec3 molecular=1.-exp(-path*vec3(.053,.119,.237));
    float rayleigh=.75*(1.+cosine*cosine);
    float anisotropy=.82;
    float mie=(1.-anisotropy*anisotropy)/pow(max(.025,1.+anisotropy*anisotropy-2.*anisotropy*cosine),1.5);
    float aerosol=1.-exp(-path*.047);
    vec3 scattered=vec3(.025,.061,.101)+molecular*vec3(.53,.73,1.13)*rayleigh;
    scattered+=solarColor(light)*aerosol*(.38+.088*mie);
    return mix(scattered,vec3(.35,.34,.29),smoothstep(.0,.23,-ray.y)*.55);
  }
  vec3 color = mix(vec3(.71,.61,.45),vec3(.09,.25,.42),pow(elevation,.39));
  color += vec3(.49,.25,.09) * pow(max(0.,cosine),10.) * (1.0-elevation*.6);
  return color;
}
vec3 clearSky(vec3 ray,vec3 light){
  vec3 base=proceduralSky(ray,light);
  if(skyPanoramaBlend<.5||ray.y<-.07)return base;
  vec2 uv=vec2(atan(ray.z,ray.x)*.15915494+.62,asin(clamp(ray.y,-1.,1.))*.31830989+.5);
  vec3 panorama=texture(skyPanorama,uv).rgb;
  vec3 tint=mix(vec3(1.14,.93,.78),vec3(1.03,1.06,1.15),smoothstep(.09,.73,light.y));
  return mix(base,panorama*tint,.77*smoothstep(-.07,.13,ray.y));
}
vec3 trialReflectionSky(vec3 ray,vec3 light){
  vec3 sky=trialSky(ray,light);
  if(nightScene<.5&&skyPanoramaBlend>.5)sky=mix(sky,min(clearSky(ray,light),vec3(1.22)),.42);
  return sky;
}
float cloudCover(vec3 ray,float time) {
  if(ray.y<=.025)return 0.;
  vec2 uv=ray.xz/max(.1,ray.y+.11)*2.25+vec2(time*.004,-time*.002);
  float body=.56*weatherNoise(uv)+.29*weatherNoise(uv*2.06+9.)+.115*weatherNoise(uv*4.2)+.06*weatherNoise(uv*8.4+3.);
  float wisps=weatherNoise(uv*vec2(.8,2.7)+4.)*.13;
  return smoothstep(.43,.68,body+wisps)*smoothstep(.025,.18,ray.y);
}
vec3 detailedSky(vec3 ray,vec3 light,float time) {
  vec3 sky=clearSky(ray,light);
  float cloud=skyPanoramaBlend>.5?0.:cloudCover(ray,time);
  float rim=max(0.,cloud-cloudCover(normalize(ray+light*.075),time));
  vec3 sun=solarColor(light);
  vec3 shaded=mix(vec3(.24,.28,.34),sun*1.12,pow(max(0.,dot(ray,light)),4.)*.73);
  return mix(sky,shaded,cloud*.95)+sun*(rim*.72)+sunDisk(ray,light)*(1.-cloud*.98);
}`;

export const oceanRipples = `
vec2 rippleSlope(vec2 p, vec2 k, float phase, float footprint) {
  return normalize(k)*cos(dot(p,k)+phase)*(1.-smoothstep(.55,2.45,length(k)*footprint));
}
vec2 windRipples(vec2 point, float time, float footprint, int quality, vec2 wind) {
  vec2 p=vec2(dot(point,wind),dot(point,vec2(-wind.y,wind.x)));
  float meander=sin(dot(p,vec2(.19,.13))-time*.7);
  float crossing=sin(dot(p,vec2(.08,-.31))+time*.54);
  vec2 q=p+vec2(1.0*meander,.58*crossing);
  vec2 slope=.020*rippleSlope(q,vec2(2.38,.39),-2.4*time,footprint)
    +.013*rippleSlope(q,vec2(3.71,-1.18),-3.1*time+crossing,footprint);
  if(quality>0){
    slope+=.013*rippleSlope(q,vec2(1.28,.47),-1.7*time+meander,footprint)
      +.009*rippleSlope(q,vec2(5.17,1.79),-4.1*time,footprint);
  }
  if(quality>1){
    slope+=.008*rippleSlope(q,vec2(7.24,-2.82),-5.3*time+meander,footprint)
      +.006*rippleSlope(q,vec2(9.52,2.17),-6.4*time+crossing,footprint);
  }
  if(quality>2)slope+=.005*rippleSlope(q,vec2(15.64,-5.35),-8.4*time,footprint);
  float packet=.76+.24*sin(dot(p,vec2(.13,-.073))+time*.6+meander);
  return packet*(slope.x*wind+slope.y*vec2(-wind.y,wind.x));
}
`;

export const oceanDetail = `
  vec2 p=vWorld.xz;
  vec3 reflected=reflect(-eye,n);
  float reflectance=.06+.94*pow(1.-clamp(dot(eye,n),0.,1.),4.2);
  vec3 water=mix(vec3(.009,.095,.115),vec3(.015,.17,.17),.25+.42*weatherNoise(p*.043+vec2(time*.03,-time*.015)));
  color=mix(water,clearSky(reflected,light),reflectance*.84);
  float shine=max(0.,dot(reflect(-light,n),eye));
  color+=vec3(1.,.80,.47)*(filteredSunGlint(shine,110.,glintVariance)*1.45+pow(shine,25.)*.10);
`;
