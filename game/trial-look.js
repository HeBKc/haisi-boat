export const seaLook=Object.freeze({
  horizonWarm:[.39,.42,.40],horizonDay:[.37,.49,.58],
  zenithWarm:[.14,.29,.43],zenithDay:[.085,.25,.46],
  halo:[.35,.205,.102],deep:[.023,.125,.157],glint:[1,.80,.52],
  broadGlint:.095,sharpGlint:.48,
});

const glVec=name=>`vec3(${seaLook[name].join(',')})`;
export const trialSkyGLSL=`
vec3 trialSky(vec3 ray,vec3 light){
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
  float glint=${seaLook.broadGlint}*pow(lightFacing,26.)+
    ${seaLook.sharpGlint}*filteredSunGlint(lightFacing,112.,variance);
  return ${glVec('glint')}*glint;
}
vec3 trialWaterColor(vec3 reflection,vec3 light,float fresnel,float variance){
  return mix(${glVec('deep')},trialReflectionSky(reflection,light),fresnel)+trialWaterGlint(dot(reflection,light),variance);
}
`;
