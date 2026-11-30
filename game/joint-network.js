// Each component uses the same weighted graph for force and moment balance.
// Pin one potential to zero to remove the arbitrary additive constant.
export function jointNetwork(ids,edges,masses,weight=edge=>Math.sqrt(edge.capacity/1000)){
 const index=new Map(ids.map((id,i)=>[id,i]));
 const size=ids.length-1;
 const lower=Array.from({length:size},()=>new Float64Array(size));
 const links=edges.map(edge=>({edge,a:index.get(edge.a),b:index.get(edge.b),w:weight(edge)}));
 for(const {a,b,w} of links){
  if(a<size)lower[a][a]+=w;
  if(b<size)lower[b][b]+=w;
  if(a<size&&b<size){lower[a][b]-=w;lower[b][a]-=w;}
 }
 for(let i=0;i<size;i++)for(let j=0;j<=i;j++){
  let value=lower[i][j];
  for(let k=0;k<j;k++)value-=lower[i][k]*lower[j][k];
  lower[i][j]=i===j?Math.sqrt(value):value/lower[j][j];
 }
 const mass=masses.reduce((a,b)=>a+b,0);
 const shares=masses.map(value=>value/mass);
 return wrenches=>{
  const total=Array(6).fill(0);
  for(const wrench of wrenches)for(let k=0;k<6;k++)total[k]+=wrench[k];
  const potential=wrenches.map((wrench,i)=>wrench.map((v,k)=>i<size?v-shares[i]*total[k]:0));
  for(let i=0;i<size;i++)for(let k=0;k<6;k++){
   for(let j=0;j<i;j++)potential[i][k]-=lower[i][j]*potential[j][k];
   potential[i][k]/=lower[i][i];
  }
  for(let i=size-1;i>=0;i--)for(let k=0;k<6;k++){
   for(let j=i+1;j<size;j++)potential[i][k]-=lower[j][i]*potential[j][k];
   potential[i][k]/=lower[i][i];
  }
  return links.map(({edge,a,b,w})=>({edge,load:potential[a].map((v,k)=>w*(v-potential[b][k]))}));
 };
}
