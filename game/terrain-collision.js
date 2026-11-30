import {Body,Heightfield,Vec3} from '../vendor/cannon-es.js';

export function terrainBody(key,x,z,size,segments,heights,depth){
  let min=Infinity,max=-Infinity;
  for(const height of heights){min=Math.min(min,height);max=Math.max(max,height);}
  if(max<=-depth+.001)return null;

  const n=segments+1;
  // Cannon's heightfield is XY with positive Z up. Rotating it to Y up
  // reverses rows along our Z axis. Both meshes use the same cell diagonal.
  const data=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>heights[(segments-j)*n+i]));
  const shape=new Heightfield(data,{elementSize:size/segments,minValue:min,maxValue:max});
  // Cannon's default heightfield AABB is infinite. Bounds keep narrowphase
  // work local to the adjacent terrain a moving ship can actually touch.
  shape.calculateWorldAABB=(_position,_quaternion,lower,upper)=>{
    lower.set(x,min-1,z);upper.set(x+size,max,z+size);
  };
  const body=new Body({mass:0,shape,position:new Vec3(x,0,z+size),collisionFilterGroup:1,collisionFilterMask:2});
  body.quaternion.setFromEuler(-Math.PI/2,0,0);
  body.obstacle=`coast:${key}`;
  return body;
}
