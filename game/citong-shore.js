import * as T from 'three';
import {bankHeight,dockGateZ,dockPit} from './citong-geometry.js';

export const riverLevel=-.03;

export function makeShoreMap(){
 const bounds=new T.Vector4(-112,-9,112,26);
 const width=768,height=128,data=new Uint8Array(width*height);
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const x=T.MathUtils.lerp(bounds.x,bounds.z,(i+.5)/width);
  const z=T.MathUtils.lerp(bounds.y,bounds.w,(j+.5)/height);
  const atGate=x>dockPit.left&&x<dockPit.right&&z>=dockGateZ(x)&&z<dockPit.front;
  const bed=atGate?T.MathUtils.lerp(dockPit.bottom+.47,bankHeight(x,z),
   T.MathUtils.smoothstep(z,dockGateZ(x),dockPit.front)):bankHeight(x,z);
  data[j*width+i]=Math.round(255*T.MathUtils.clamp((bed+2.25)/5,0,1));
 }
 const texture=new T.DataTexture(data,width,height,T.RedFormat,T.UnsignedByteType);
 texture.minFilter=texture.magFilter=T.LinearFilter;
 texture.needsUpdate=true;
 return {shoreBed:{value:texture},shoreBounds:{value:bounds}};
}

export const shoreShader=`
uniform sampler2D shoreBed;
uniform vec4 shoreBounds;
vec2 shoreDepth(vec2 p){
 vec2 uv=(p-shoreBounds.xy)/(shoreBounds.zw-shoreBounds.xy);
 vec2 edge=min(uv,1.-uv);
 float coverage=smoothstep(0.,.065,edge.x)*smoothstep(0.,.09,edge.y);
 float bed=texture2D(shoreBed,clamp(uv,0.,1.)).r*5.-2.25;
 return vec2(-.03-bed,coverage);
}
float shoreBreakers(vec2 p,float depth,float coverage,float footprint){
 float layer=smoothstep(-.018,.052,depth)*(1.-smoothstep(.15,.48,depth));
 float phase=depth*19.+time*1.62+weatherNoise(p*.42)*1.38;
 float band=.5+.5*cos(phase);
 float wash=smoothstep(.18,.64,weatherNoise(p*.57+vec2(time*.12,-time*.04)));
 float contrast=smoothstep(.68,.96,band)*(.25+.75*wash);
 float fade=1.-smoothstep(.30,1.80,footprint);
 return coverage*layer*fade*contrast;
}
`;
