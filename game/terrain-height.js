// Presentation-only shoreline clearance. The source DEM includes broad exactly
// zero-metre ocean plateaus, which otherwise intersect every animated wave.
// Preserve elevations >= 3 m; navigation samples the original DEM separately.
export function displayTerrainHeight(height){
 if(height<=0)return Math.max(-40,Math.min(-3,height));
 if(height>=3)return height;
 const t=height/3,smooth=t*t*(3-2*t);
 return height-3*(1-smooth);
}

// Offline relief supplies the coastline, while the selected sea-trial depth
// defines the open-water seabed. Blend the narrow foreshore into that depth.
export function trialTerrainHeight(height,depth,x,z){
 if(height<=0)return -depth;
 const shore=Math.min(1,height/.65);
 const dock=Math.max(0,Math.min(1,(Math.hypot(x,z)-140)/180));
 const blend=shore*shore*(3-2*shore)*dock*dock*(3-2*dock);
 return -depth+(depth+height)*blend;
}
