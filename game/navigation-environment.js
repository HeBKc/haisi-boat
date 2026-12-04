// Local Terrarium DEM samples retain the original negative bathymetry, without
// the shipyard apron or the display terrain's -40 m clamp.
export const meanNavigationWind=Object.freeze({speed:8,from:35});
export function navigationEnvironment(){
 return {oceanModel:'spectrum',wind:meanNavigationWind.speed,windAngle:125,
  seaFetch:50000,seaDepth:30,wave:.65};
}
export function terrariumHeight(pixels,x,y){
 const at=(a,b)=>{const i=(Math.min(255,b)*256+Math.min(255,a))*4;
  return pixels[i]*256+pixels[i+1]+pixels[i+2]/256-32768;};
 const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;
 return (1-v)*((1-u)*at(a,b)+u*at(a+1,b))+v*((1-u)*at(a,b+1)+u*at(a+1,b+1));
}
export class NavigationDepth {
 constructor(){this.root=new URL('./art/terrain/',import.meta.url);this.cache=new Map();}
 async sample({lat,lon}){
  this.manifest??=fetch(new URL('manifest.json',this.root)).then(r=>{
   if(!r.ok)throw Error('DEM manifest');
   return r.json();
  }).catch(error=>{this.manifest=null;throw error;});
  const manifest=await this.manifest;
  let missing=false;
  for(const z of [12,10]){
   const n=2**z,x=(lon+180)/360*n,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n;
   const tile=manifest.tiles.find(t=>t.z===z&&t.x===Math.floor(x)&&t.y===Math.floor(y));
   if(!tile)continue;
   if(!this.cache.has(tile.file)){
    const pending=(async()=>{
     const response=await fetch(new URL(tile.file,this.root));if(!response.ok)throw Error('DEM tile');
     const bitmap=await createImageBitmap(await response.blob());
     const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
     try{
      const context=canvas.getContext('2d',{willReadFrequently:true});
      context.drawImage(bitmap,0,0);
      return context.getImageData(0,0,256,256).data;
     }finally{bitmap.close();}
    })().catch(()=>null);
    this.cache.set(tile.file,pending);while(this.cache.size>4)this.cache.delete(this.cache.keys().next().value);
   }
   const pixels=await this.cache.get(tile.file);
   if(!pixels){missing=true;continue;}
   const h=terrariumHeight(pixels,Math.min(255,(x-tile.x)*256),Math.min(255,(y-tile.y)*256));
   if(h>=0)return {depth:2,source:'近岸陆地像元，按浅水 2 m 处理',land:true};
   return {depth:Math.max(2,Math.round(-h)),source:'ETOPO1 海底地形近似（非测深海图）'};
  }
  return {depth:30,source:missing?'海底地形读取失败，回退教学水深 30 m':'超出离线地形范围，回退教学水深 30 m',fallback:true};
 }
}
