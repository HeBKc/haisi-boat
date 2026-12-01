export const seaLook=Object.freeze({
  horizonWarm:[.39,.42,.40],horizonDay:[.37,.49,.58],
  zenithWarm:[.14,.29,.43],zenithDay:[.085,.25,.46],
  halo:[.35,.205,.102],deep:[.023,.125,.157],glint:[1,.80,.52],
  broadGlint:.095,sharpGlint:.48,
  nightHorizon:[.019,.034,.062],nightZenith:[.0028,.006,.018],nightWater:[.004,.018,.029],moon:[.63,.77,1.0],
});

const glVec=name=>`vec3(${seaLook[name].join(',')})`;
export const trialSkyGLSL=`
uniform float nightScene;
vec3 nightSkyBase(vec3 ray,vec3 moon){
  float rise=pow(clamp(ray.y,0.,1.),.42);
  return mix(${glVec('nightHorizon')},${glVec('nightZenith')},rise)
    +${glVec('moon')}*.075*pow(max(0.,dot(ray,moon)),38.);
}
vec3 nightSkyVisible(vec3 ray,vec3 moon){
  vec2 coord=vec2(atan(ray.z,ray.x)*.15915494+.5,asin(clamp(ray.y,-1.,1.))*.31830989+.5)*vec2(360.,210.);
  vec2 cell=floor(coord);
  float seed=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
  vec2 offset=vec2(fract(seed*34.91),fract(seed*509.7))*.54+.23;
  float width=clamp(length(fwidth(coord)),.08,.38);
  float star=(1.-smoothstep(.025,.025+width,length(fract(coord)-offset)))*smoothstep(.949,.995,seed);
  star*=smoothstep(.05,.38,ray.y)*(1.-smoothstep(.94,1.,ray.y));
  float lunar=dot(ray,moon),disk=smoothstep(.99992,.99996,lunar);
  vec3 limb=normalize(cross(moon,vec3(0.,1.,0.)));
  float terminator=smoothstep(-.005,-.0003,dot(ray,limb));
  return nightSkyBase(ray,moon)+vec3(.64,.75,1.)*star
    +${glVec('moon')}*disk*(.05+2.3*terminator);
}
vec3 trialSky(vec3 ray,vec3 light){
  if(nightScene>.5)return nightSkyBase(ray,light);
  float day=smoothstep(.16,.73,light.y);
  float rise=pow(clamp(ray.y,0.,1.),.42);
  vec3 horizon=mix(${glVec('horizonWarm')},${glVec('horizonDay')},day);
  vec3 zenith=mix(${glVec('zenithWarm')},${glVec('zenithDay')},day);
  float halo=pow(max(0.,dot(ray,light)),24.);
  return mix(horizon,zenith,rise)+${glVec('halo')}*halo*mix(1.,.46,day);
}
vec3 trialSun(vec3 ray,vec3 light){
  return 3.5*${glVec('glint')}*smoothstep(.999976,.999991,dot(ray,light));
}
`;

export const trialWaterGLSL=`
vec3 trialWaterGlint(float lightFacing,float variance){
  lightFacing=max(0.,lightFacing);
  if(nightScene>.5)return ${glVec('moon')}*(.042*pow(lightFacing,23.)+.23*filteredSunGlint(lightFacing,95.,variance));
  float glint=${seaLook.broadGlint}*pow(lightFacing,26.)+
    ${seaLook.sharpGlint}*filteredSunGlint(lightFacing,112.,variance);
  return ${glVec('glint')}*glint;
}
vec3 trialWaterColor(vec3 reflection,vec3 light,float fresnel,float variance){
  return mix(nightScene>.5?${glVec('nightWater')}:${glVec('deep')},trialReflectionSky(reflection,light),fresnel)+trialWaterGlint(dot(reflection,light),variance);
}
`;
