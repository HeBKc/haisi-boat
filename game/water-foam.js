// Unity HDRP separates surface bubbles from submerged foam. Use two density
// scales and the existing water lighting instead of an opaque white overlay.
export const waterFoam = `
vec3 shadeFoam(vec3 water,vec2 p,float coverage,float footprint,vec3 normal,vec3 eye,vec3 light){
  float patches=weatherNoise(p*1.95+vec2(17.,4.));
  float threshold=mix(.73,.33,coverage);
  float broken=smoothstep(threshold-.10,threshold+.12,patches);
  float resolution=1.-smoothstep(.08,.44,footprint);
  float bubbles=1.;
  if(footprint<.44){
    float pores=weatherNoise(p*11.+vec2(2.,-13.));
    bubbles+=resolution*(smoothstep(.25,.75,pores)-.5)*.72;
  }
  float submerged=coverage*(.26+.28*broken);
  float surface=coverage*broken*bubbles;
  float sun=max(0.,dot(normal,light));
  float grazing=1.-max(0.,dot(normal,eye));
  vec3 deep=mix(vec3(.072,.22,.22),vec3(.18,.34,.32),sun);
  vec3 air=vec3(.44,.57,.55)+solarColor(light)*(.25+.32*sun);
  water=mix(water,deep,submerged*.52);
  return mix(water,air,clamp(surface*(.76+.16*grazing),0.,.9));
}
`;
