import * as T from 'three';
import {seaLook} from './trial-look.js';

export const toneMappings={agx:T.AgXToneMapping,neutral:T.NeutralToneMapping,aces:T.ACESFilmicToneMapping};
export const waterProfiles={
  coastal:{tint:[.018,.095,.112],absorption:[.76,.31,.22],transmission:.9},
  clear:{tint:[.009,.078,.101],absorption:[.53,.16,.105],transmission:1},
  deep:{tint:[.007,.040,.068],absorption:[1.25,.68,.48],transmission:.6},
};

const environments=new Map();
export function marineEnvironment(night){
  if(environments.has(night))return environments.get(night);
  const width=128,height=64,data=new Uint16Array(width*height*4);
  const horizon=night?seaLook.nightHorizon:seaLook.horizonDay;
  const zenith=night?seaLook.nightZenith:seaLook.zenithDay;
  const ground=night?[.004,.009,.016]:[.071,.125,.137];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const altitude=Math.sin(((y+.5)/height-.5)*Math.PI);
    const azimuth=(x+.5)/width*2*Math.PI;
    const broad=Math.max(0,Math.cos(azimuth-2.4))**8*Math.max(0,1-Math.abs(altitude-.33)*2);
    const blend=Math.sqrt(Math.abs(altitude));
    const offset=(y*width+x)*4;
    for(let c=0;c<3;c++){
      const base=T.MathUtils.lerp(horizon[c],altitude<0?ground[c]:zenith[c],blend);
      const fill=(night?[.022,.037,.065]:[.43,.35,.23])[c];
      data[offset+c]=T.DataUtils.toHalfFloat(base+fill*broad);
    }
    data[offset+3]=T.DataUtils.toHalfFloat(1);
  }
  const texture=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
  texture.mapping=T.EquirectangularReflectionMapping;
  texture.colorSpace=T.LinearSRGBColorSpace;
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  environments.set(night,texture);
  return texture;
}
