// Convex clipping and exact polyhedral volume moments. All faces face outwards.
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s);
export const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit=v=>mul(v,1/Math.max(1e-20,Math.hypot(...v)));
const same=(a,b)=>Math.hypot(...sub(a,b))<1e-8;
const cleanPolygon=points=>{const out=points.filter((p,i)=>!points.slice(0,i).some(q=>same(p,q)));let changed=true;while(changed&&out.length>3){changed=false;for(let i=0;i<out.length;i++){const a=sub(out[(i+out.length-1)%out.length],out[i]),b=sub(out[(i+1)%out.length],out[i]);if(Math.hypot(...cross(a,b))<1e-10*Math.max(1,Math.hypot(...a)*Math.hypot(...b))){out.splice(i,1);changed=true;break;}}}return out;};
export function polyhedron(vertices,faces,kinds=[]){
 let volume=0,first=[0,0,0],second=Array(9).fill(0);
 for(const face of faces)for(let i=1;i<face.length-1;i++){
  const [a,b,c]=[vertices[face[0]],vertices[face[i]],vertices[face[i+1]]],v=dot(a,cross(b,c))/6,sum=add(add(a,b),c);volume+=v;first=first.map((x,k)=>x+v*sum[k]/4);
  for(let j=0;j<3;j++)for(let k=0;k<3;k++)second[j*3+k]+=v*(sum[j]*sum[k]+a[j]*a[k]+b[j]*b[k]+c[j]*c[k])/20;
 }
 if(volume<1e-12)return null;
 const center=first.map(v=>v/volume),min=[0,1,2].map(i=>Math.min(...vertices.map(v=>v[i]))),max=[0,1,2].map(i=>Math.max(...vertices.map(v=>v[i])));
 const planes=faces.map(face=>{let normal=[0,0,0];for(let i=1;i<face.length-1;i++)normal=add(normal,cross(sub(vertices[face[i]],vertices[face[0]]),sub(vertices[face[i+1]],vertices[face[0]])));const n=unit(normal);return {normal:n,offset:dot(n,vertices[face[0]])};});
 return {vertices,faces,kinds,planes,volume,center,second,min,max};
}
export function clipConvex(solid,normal,offset,kind='cut'){
 const distance=p=>dot(normal,p)-offset;if(solid.vertices.every(p=>distance(p)<=1e-9))return solid;
 if(solid.vertices.every(p=>distance(p)>-1e-9))return null;
 const polygons=[],kinds=[],intersections=[];
 solid.faces.forEach((face,f)=>{const out=[];for(let i=0;i<face.length;i++){const a=solid.vertices[face[i]],b=solid.vertices[face[(i+1)%face.length]],da=distance(a),db=distance(b),inside=da<=1e-9;if(inside)out.push(a);if(inside!==(db<=1e-9)){const p=add(a,mul(sub(b,a),da/(da-db)));out.push(p);if(!intersections.some(v=>same(v,p)))intersections.push(p);}}
  const unique=out.filter((p,i)=>!out.slice(0,i).some(v=>same(v,p)));let changed=true;while(changed&&unique.length>3){changed=false;for(let j=0;j<unique.length;j++){const a=sub(unique[(j+unique.length-1)%unique.length],unique[j]),b=sub(unique[(j+1)%unique.length],unique[j]);if(Math.hypot(...cross(a,b))<1e-10*Math.max(1,Math.hypot(...a)*Math.hypot(...b))){unique.splice(j,1);changed=true;break;}}}if(unique.length>=3&&Math.hypot(...cross(sub(unique[1],unique[0]),sub(unique[2],unique[0])))>1e-12){polygons.push(unique);kinds.push(solid.kinds?.[f]||'surface');}
 });
 if(intersections.length>=3){const center=mul(intersections.reduce(add,[0,0,0]),1/intersections.length),n=unit(normal),u=unit(cross(n,Math.abs(n[0])<.8?[1,0,0]:[0,1,0])),v=cross(n,u);intersections.sort((a,b)=>Math.atan2(dot(sub(a,center),v),dot(sub(a,center),u))-Math.atan2(dot(sub(b,center),v),dot(sub(b,center),u)));polygons.push(intersections);kinds.push(kind);}
 const vertices=[],faces=polygons.map(poly=>cleanPolygon(poly)).map(poly=>poly.map(p=>{let i=vertices.findIndex(v=>same(v,p));if(i<0){i=vertices.length;vertices.push(p);}return i;}));
 const result=polyhedron(vertices,faces,kinds);if(result)result.clipped=true;return result;
}
export function convexSamples(solid){const result=[],o=solid.center;for(const face of solid.faces)for(let i=1;i<face.length-1;i++){const a=solid.vertices[face[0]],b=solid.vertices[face[i]],c=solid.vertices[face[i+1]],volume=Math.abs(dot(sub(a,o),cross(sub(b,o),sub(c,o))))/6;if(volume>1e-12)result.push({position:o.map((v,k)=>(v+a[k]+b[k]+c[k])/4),volume});}return result;}
