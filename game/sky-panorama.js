import * as T from 'three';
import {HDRLoader} from '../vendor/HDRLoader.js';

const neutral=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);
neutral.needsUpdate=true;
let panorama;

export function skyPanoramaUniforms(){
  return {skyPanorama:{value:neutral},skyPanoramaBlend:{value:0}};
}

export async function setSkyPanorama(uniforms,enabled){
  if(uniforms.skyPanoramaBlend.enabled===enabled)return;
  uniforms.skyPanoramaBlend.value=0;
  uniforms.skyPanoramaBlend.enabled=enabled;
  if(!enabled)return;
  panorama??=new HDRLoader().setDataType(T.FloatType)
    .loadAsync(new URL('./art/kloofendal-sky.hdr',import.meta.url).href)
    .then(texture=>{
      // The photograph contains a fixed sun. Limit its luminance so that the
      // scene's movable analytic sun provides the direct light and highlights.
      const original=texture.image.data, data=new Uint16Array(original.length);
      for(let i=0;i<original.length;i+=4){
        const peak=Math.max(original[i],original[i+1],original[i+2]);
        const scale=1.8/(1.8+peak);
        for(let channel=0;channel<3;channel++)data[i+channel]=T.DataUtils.toHalfFloat(original[i+channel]*scale);
        data[i+3]=T.DataUtils.toHalfFloat(1);
      }
      texture.type=T.HalfFloatType;
      texture.image.data=data;
      texture.wrapS=T.RepeatWrapping;
      texture.generateMipmaps=true;
      texture.minFilter=T.LinearMipmapLinearFilter;
      texture.needsUpdate=true;
      return texture;
    }).catch(()=>null);
  const texture=await panorama;
  if(!texture||!uniforms.skyPanoramaBlend.enabled)return;
  uniforms.skyPanorama.value=texture;
  uniforms.skyPanoramaBlend.value=1;
}
