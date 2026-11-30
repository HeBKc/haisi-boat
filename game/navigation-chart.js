// Physical coastlines only. Political boundaries/country classifications from
// third-party datasets are deliberately not imported into this local chart.
let coast;
export async function loadChartCoast(){
 const response=await fetch(new URL('./art/navigation-coast.json',import.meta.url));
 if(!response.ok)throw Error('海岸数据加载失败，请检查本地资源。');
 coast=await response.json();
 return coast;
}
export function drawChartCoast(context,xy,project,clip){
 if(!coast)return false;
 context.save();
 context.beginPath();context.rect(clip.left,clip.top,clip.width,clip.height);context.clip();
 context.beginPath();
 for(const ring of coast.rings){
  ring.forEach(([lon,lat],i)=>{
   const point=xy(project({lon,lat}));
   if(i)context.lineTo(...point);else context.moveTo(...point);
  });
  context.closePath();
 }
 context.fillStyle='#617968';context.fill('evenodd');
 context.strokeStyle='#bac6a0';context.lineWidth=.8;context.stroke();
 context.restore();return true;
}
export const chartSourceText='局部教学海图 · WGS84 · 自然岸线 Natural Earth 1:1000万';
