import {displayTerrainHeight,trialTerrainHeight} from './terrain-height.js';
// Terrarium elevation = R * 256 + G + B / 256 - 32768 metres.
let manifest,tiles,zooms;
const cache=new Map();
const root=new URL('./art/terrain/',import.meta.url);
async function tileData(tile){
 const key=tile.file;
 if(cache.has(key)){const result=cache.get(key);cache.delete(key);cache.set(key,result);return result;}
 const pending=(async()=>{
  const response=await fetch(new URL(key,root));
  if(!response.ok)throw Error('DEM '+response.status);
  const bitmap=await createImageBitmap(await response.blob());
  const canvas=new OffscreenCanvas(256,256),ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(bitmap,0,0);bitmap.close();
  return ctx.getImageData(0,0,256,256).data;
 })().catch(()=>null);
 cache.set(key,pending);
 while(cache.size>8)cache.delete(cache.keys().next().value);
 return pending;
}
function tilePoint(lat,lon,z){
 const n=2**z,r=lat*Math.PI/180;
 return [(lon+180)/360*n,(1-Math.asinh(Math.tan(r))/Math.PI)/2*n];
}

async function sourcePixels(source,local){
 const pixels=await tileData(source);
 local.set(source.file,pixels);
 return pixels;
}

function pixelHeight(pixels,x,y){
 const offset=(y*256+x)*4;
 return pixels[offset]*256+pixels[offset+1]+pixels[offset+2]/256-32768;
}

async function sampleEdge(grid,zoom,x,y,source,pixels,local){
 const column=Math.floor(x/256),row=Math.floor(y/256);
 const neighbour=grid.get(`${zoom}/${column}/${row}`);
 if(neighbour){
  const sampled=local.has(neighbour.file)?local.get(neighbour.file):await sourcePixels(neighbour,local);
  if(sampled)return pixelHeight(sampled,x-column*256,y-row*256);
 }
 // The pack has an outer boundary. Fall back to the nearest loaded pixel
 // only when the adjacent tile at this resolution is unavailable.
 return pixelHeight(pixels,Math.max(0,Math.min(255,x-source.x*256)),
  Math.max(0,Math.min(255,y-source.y*256)));
}
self.onmessage=async({data})=>{
 try{
  if(data.type==='init'){
   const response=await fetch(new URL('manifest.json',root));
   if(!response.ok)throw Error('Missing DEM manifest');
   manifest=await response.json();
   tiles=new Map(manifest.tiles.map(tile=>[`${tile.z}/${tile.x}/${tile.y}`,tile]));
   zooms=[...new Set(manifest.tiles.map(tile=>tile.z))].sort((a,b)=>b-a);
   postMessage({type:'ready'});return;
  }
  const {id,x,z,size,segments,seaDepth}=data;
  const origin=manifest.origin,cos=Math.cos(origin.lat*Math.PI/180);
  const positions=new Float32Array((segments+1)**2);
  let missing=0,sourceZoom=0;
  // Cache each source used by this patch while the persistent LRU remains bounded.
  const local=new Map();
  for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
   const east=x+i/segments*size,south=z+j/segments*size;
   const lat=origin.lat-south/111320,lon=origin.lon+east/(111320*cos);
   let source,point,pixels;
   for(const zoom of zooms){
    point=tilePoint(lat,lon,zoom);
    source=tiles.get(`${zoom}/${Math.floor(point[0])}/${Math.floor(point[1])}`);
    if(!source)continue;
    pixels=local.has(source.file)?local.get(source.file):await sourcePixels(source,local);
    if(pixels)break;
   }
   if(!pixels){positions[j*(segments+1)+i]=seaDepth?-seaDepth:-40;missing++;continue;}
   sourceZoom=Math.max(sourceZoom,source.z);
   // DEM samples are at pixel centers. Cross the tile edge instead of
   // repeating its last sample, which can make a terrace at the seam.
   const u=point[0]*256-.5,v=point[1]*256-.5;
   const a=Math.floor(u),b=Math.floor(v),fx=u-a,fy=v-b;
   const left=a-source.x*256,top=b-source.y*256;
   let a00,a10,a01,a11;
   if(left>=0&&left<255&&top>=0&&top<255){
    a00=pixelHeight(pixels,left,top);a10=pixelHeight(pixels,left+1,top);
    a01=pixelHeight(pixels,left,top+1);a11=pixelHeight(pixels,left+1,top+1);
   }else{
    [a00,a10,a01,a11]=await Promise.all([[a,b],[a+1,b],[a,b+1],[a+1,b+1]]
     .map(([px,py])=>sampleEdge(tiles,source.z,px,py,source,pixels,local)));
   }
   const h=(1-fy)*((1-fx)*a00+fx*a10)+fy*((1-fx)*a01+fx*a11);
   // A small hand-built apron accommodates the illustrative historical shipyard.
   const apron=Math.min(1,Math.max(0,(Math.hypot(east,south)-140)/180));
   positions[j*(segments+1)+i]=seaDepth?trialTerrainHeight(h,seaDepth,east,south):displayTerrainHeight(h)*apron-3*(1-apron);
  }
  postMessage({type:'patch',id,positions,missing,sourceZoom,cache:cache.size},[positions.buffer]);
 }catch(error){postMessage({type:'error',id:data.id,message:error.message});}
};
