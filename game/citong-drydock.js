import * as T from 'three';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
import {citongDawn,riverMist} from './citong-atmosphere.js';
import {skyDetail} from './ocean-style.js';
import {planarWaterReflection} from './water-reflections.js';

export const dockWaterLevel=-.14;

// Clip each bed triangle against the waterline. The same terrain triangles
// define the visible bed and the wetted footprint, including raised silt bars.
export function retainedWaterSurface(bed,level){
 const position=bed.attributes.position,index=bed.index;
 const points=[],depths=[];
 const vertex=new T.Vector3();
 const pointAt=i=>vertex.fromBufferAttribute(position,index.getX(i)).toArray();
 const add=p=>{points.push(p[0],level+.001,p[2]);depths.push(Math.max(0,level-p[1]));};
 for(let i=0;i<index.count;i+=3){
  const tri=[pointAt(i),pointAt(i+1),pointAt(i+2)],wet=[];
  for(let j=0;j<3;j++){
   const a=tri[j],b=tri[(j+1)%3];
   const inside=a[1]<level,next=b[1]<level;
   if(inside)wet.push(a);
   if(inside!==next){
    const t=(level-a[1])/(b[1]-a[1]);
    wet.push([a[0]+(b[0]-a[0])*t,level,a[2]+(b[2]-a[2])*t]);
   }
  }
  for(let j=1;j<wet.length-1;j++){
   add(wet[0]);add(wet[j]);add(wet[j+1]);
  }
 }
 const surface=new T.BufferGeometry();
 surface.setAttribute('position',new T.Float32BufferAttribute(points,3));
 surface.setAttribute('mudDepth',new T.Float32BufferAttribute(depths,1));
 return surface;
}

export function makeRetainedWater(group,river,uniforms){
 const source=river.material.uniforms;
 const surfaces=new Map();
 const material=new T.ShaderMaterial({
  uniforms:{time:uniforms.time,atmosphere:uniforms.atmosphere,lightDirection:uniforms.lightDirection,
   mistColor:uniforms.mistColor,mistRiverOffset:uniforms.mistRiverOffset,reflection:source.tDiffuse,reflectionMatrix:source.textureMatrix,
   riverLevel:{value:river.position.y},shoreOffset:uniforms.shoreOffset,reflectionReady:uniforms.reflectionReady},
  transparent:true,depthWrite:false,
  vertexShader:`
   attribute float mudDepth;
   varying float depth;
   varying vec3 world;
   varying vec4 reflectionUV;
   uniform mat4 reflectionMatrix;
   uniform float riverLevel;
   uniform float shoreOffset;
   void main(){
    depth=mudDepth;
    world=(modelMatrix*vec4(position,1.)).xyz;
    // Reuse the river's reflection view, correcting the projected height at each pool.
    reflectionUV=reflectionMatrix*vec4(world.x,shoreOffset-world.z,riverLevel-world.y,1.);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
   }
  `,
  fragmentShader:`
   uniform sampler2D reflection;
   uniform float reflectionReady;
   varying float depth;
   varying vec3 world;
   varying vec4 reflectionUV;
   ${skyDetail}
   ${riverMist}
   ${citongDawn}
   ${planarWaterReflection}
   void main(){
    vec2 p=world.xz;
    float bend=1.8*sin(p.y*.7+p.x*.61);
    float rippleA=dot(p,vec2(13.1,6.3))-time*1.05+bend;
    float rippleB=dot(p,vec2(-5.4,23.8))-time*1.32+.6*bend;
    float footprint=max(length(dFdx(p)),length(dFdy(p)));
    vec2 slope=vec2(.011*cos(rippleA),.006*sin(rippleA))*(1.-smoothstep(.018,.115,footprint));
    slope+=vec2(-.004*sin(rippleB),.008*cos(rippleB))*(1.-smoothstep(.018,.066,footprint));
    slope*=smoothstep(.003,.062,depth);
    vec3 normal=normalize(vec3(slope.x,1.,slope.y));
    vec3 eye=normalize(cameraPosition-world);
    float viewAngle=clamp(dot(eye,normal),0.,1.);
    float fresnel=.021+.955*pow(1.-viewAngle,5.);
    vec3 direction=reflect(-eye,normal);
    float mirrorStrength=smoothstep(.005,.075,eye.y);
    vec2 uv=reflectionUV.xy/max(.001,reflectionUV.w)+slope*vec2(.34,-.31)*mirrorStrength;
    vec2 edge=min(uv,1.-uv);
    float reflectionFade=reflectionReady*smoothstep(.004,.065,min(edge.x,edge.y))*step(.001,reflectionUV.w);
    vec3 sky=dawnSkyBase(direction);
    vec3 mirrored=mix(sky,filterPlanarReflection(reflection,uv,mix(2.7,1.7,mirrorStrength)),reflectionFade*.94);
    mirrored+=.58*dawnGlints(eye,normal,.58,footprint);

    // The uncovered part of the light comes from the actual mud mesh beneath the pool.
    float opticalDepth=depth/max(.28,viewAngle);
    float sedimentWeight=(1.-fresnel)*(1.-exp(-2.15*opticalDepth));
    float opacity=fresnel+sedimentWeight;
    float silt=.68*weatherNoise(p*.7)+.32*weatherNoise(p*2.15);
    vec3 sediment=mix(vec3(.048,.057,.037),vec3(.095,.092,.061),silt);
    vec3 color=(mirrored*fresnel+sediment*sedimentWeight)/max(.001,opacity);
    color=throughRiverMist(color,cameraPosition,world);
    float boundary=smoothstep(0.,max(.0025,fwidth(depth)),depth);
    gl_FragColor=vec4(color,opacity*boundary);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }
  `,
 });
 return {
  add(bed,level,name){
   const geometry=retainedWaterSurface(bed,level);
   if(!geometry.attributes.position.count){geometry.dispose();return;}
   if(!surfaces.has(name))surfaces.set(name,[]);
   surfaces.get(name).push(geometry);
  },
  mount(){
   for(const [name,parts] of surfaces){
    const geometry=parts.length===1?parts[0]:mergeGeometries(parts);
    if(parts.length>1)for(const part of parts)part.dispose();
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    group.add(mesh);
   }
   surfaces.clear();
  },
 };
}
