import * as T from 'three';
import {hullPoint,CATALOG} from './design.js';
import {wave} from './water-waves.js';
import {spectralSampler,significantWaveHeight} from './spectral-ocean.js';

const maxDrops = 120;
const floatSize=CATALOG.find(part=>part.type==='float').size;
const vertex = `
attribute float opacity;
attribute float radius;
attribute float shape;
uniform float pixelScale;
varying float alpha;
varying float mist;
varying vec3 worldPoint;
varying float depthFade;
void main(){
  vec4 view=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*view;
  gl_PointSize=clamp(radius*pixelScale/max(.3,-view.z),1.,26.);
  depthFade=smoothstep(.35,1.4,-view.z)*(1.-smoothstep(30.,90.,-view.z));
  alpha=opacity;
  mist=shape;
  worldPoint=position;
}`;
const fragment = `
uniform vec3 lightDirection;
varying float alpha;
varying float mist;
varying vec3 worldPoint;
varying float depthFade;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  vec2 shape=p*vec2(mix(1.35,1.,mist),.96);
  float square=dot(shape,shape);
  float soft=clamp(1.-square,0.,1.);
  float localAlpha=alpha*depthFade*mix(soft,soft*soft,mist);
  if(localAlpha<.012)discard;
  vec3 eye=normalize(cameraPosition-worldPoint);
  float scatter=pow(max(0.,dot(-eye,lightDirection)),3.);
  float rim=pow(1.-sqrt(soft),2.);
  vec3 drop=mix(vec3(.31,.49,.51),vec3(.92,.95,.87),.35+.28*rim+.24*scatter);
  gl_FragColor=vec4(drop,localAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class WaterSpray {
  constructor(world) {
    this.world=world;
    this.drops=[];
    this.position=new Float32Array(maxDrops*3);
    this.opacity=new Float32Array(maxDrops);
    this.radius=new Float32Array(maxDrops);
    this.shape=new Float32Array(maxDrops);
    this.geometry=new T.BufferGeometry();
    for(const [name,data,size] of [['position',this.position,3],['opacity',this.opacity,1],['radius',this.radius,1],['shape',this.shape,1]]){
      this.geometry.setAttribute(name,new T.BufferAttribute(data,size).setUsage(T.DynamicDrawUsage));
    }
    this.material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
      uniforms:{pixelScale:{value:500},lightDirection:{value:new T.Vector3()}},
      transparent:true,depthWrite:false});
    this.points=new T.Points(this.geometry,this.material);
    this.points.frustumCulled=false;
    this.points.renderOrder=4;
    this.points.visible=false;
    world.scene.add(this.points);
    this.probe=new T.Vector3();
    this.direction=new T.Vector3();
    this.bufferSize=new T.Vector2();
  }

  clear() {
    this.drops.length=0;
    this.points.visible=false;
    this.credit=0;
    this.previousTime=null;
  }

  contact(design,trial,side,across,sea) {
    const hull=design.hull;
    if(hull.enabled!==false){
      const station=hull.length*(.46-across*.27);
      const place=t=>this.probe.fromArray(hullPoint(hull,station,t,side)).applyMatrix4(this.world.boat.matrixWorld);
      const difference=t=>{const p=place(t);return p.y-sea(p.x,p.z);};
      if(difference(0)>0||difference(1)<0)return null;
      let low=0,high=1;
      for(let i=0;i<8;i++){
        const mid=(low+high)/2;
        if(difference(mid)<0)low=mid;else high=mid;
      }
      return place((low+high)/2);
    }
    const grid=trial?.timber.grids.find(g=>trial.partGroup.get(g.owner)===trial.root);
    if(!grid){
      const floats=this.world.water.floats.filter(p=>trial&&trial.partGroup.get(p.id)===trial.root);
      const part=floats[Math.floor(across*floats.length)];
      const node=this.world.partNodes.get(part?.id);
      if(!node)return null;
      const [length,height,width]=floatSize;
      const place=u=>this.probe.set(length*.38,height*u,side*width*.505).applyMatrix4(node.matrixWorld);
      const distance=u=>{const p=place(u);return p.y-sea(p.x,p.z);};
      if(distance(0)>0||distance(1)<0)return null;
      let low=0,high=1;
      for(let i=0;i<7;i++){
        const middle=(low+high)*.5;
        if(distance(middle)<0)low=middle;else high=middle;
      }
      return place((low+high)*.5);
    }
    const {n:[nx,ny,nz],origin,resolution:h,blocked,data}=grid;
    const x=Math.min(nx-2,Math.floor(nx*(.82-.28*across)));
    // Find exterior shell adjacent to the enclosed air at this water level.
    for(let y=0;y<ny;y++){
      for(let z=side>0?nz-2:1;z>0&&z<nz-1;z-=side){
        const i=x+nx*(z+nz*y);
        if(!blocked[i]||!data[i-side*nx])continue;
        const local=[origin[0]+(x+.5)*h,origin[1]+(y+.5)*h,origin[2]+(z+.5+side*.6)*h];
        const p=this.probe.fromArray(trial.world(local,grid.owner));
        const height=sea(p.x,p.z);
        if(Math.abs(height-p.y)<h*.75){p.y=height;return p;}
        break;
      }
    }
    return null;
  }

  update(trial,elapsed,environment,offset,lightDirection) {
    const {world}=this;
    const cap=world.graphics.effects?world.graphics.water.spray:0;
    if(!cap||!world.design||(!trial&&!world.water.navigationSpeed)){this.clear();return;}
    const t=trial?.time??elapsed;
    const dt=Math.min(.1,Math.max(0,t-(this.previousTime??t)));
    this.previousTime=t;
    if(this.drops.length>cap)this.drops.length=cap;
    const speed=trial?Math.hypot(trial.velocity[0],trial.velocity[2]):world.water.navigationSpeed;
    const amplitude=environment.oceanModel==='spectrum'?significantWaveHeight(environment)/2:environment.wave;
    const sample=environment.oceanModel==='spectrum'
      ?spectralSampler(environment,t):(x,z)=>wave(x,z,t,environment);
    const sea=(x,z)=>sample(x+offset.x,z+offset.y);
    this.credit=Math.min(6,(this.credit||0)+dt*Math.min(100,speed*8+amplitude*17)*cap/64);
    const attempts=Math.floor(this.credit);
    this.credit-=attempts;
    for(let i=0;i<attempts&&this.drops.length<cap;i++){
      const side=Math.random()<.5?-1:1;
      const p=this.contact(world.design,trial,side,Math.random()**1.5,sea);
      if(!p)continue;
      const slope=Math.hypot(sea(p.x+.55,p.z)-sea(p.x-.55,p.z),sea(p.x,p.z+.55)-sea(p.x,p.z-.55))/1.1;
      const impact=Math.min(4,speed*.44+slope*(.8+amplitude*.65));
      if(impact<.42)continue;
      const sway=.43+Math.random()*.95+impact*.33;
      this.direction.set(-speed*.28,0,side*sway).applyQuaternion(world.boat.quaternion);
      const driftX=(trial?.velocity[0]??0)*.5,driftZ=(trial?.velocity[2]??0)*.5;
      this.spawn(p,this.direction.x+driftX,this.direction.z+driftZ,impact,cap);
    }
    if(cap>=64&&amplitude>.45&&dt>0&&this.drops.length<cap&&Math.random()<dt*cap*.08){
      const angle=Math.random()*Math.PI*2,distance=7+Math.random()*15;
      const p=this.probe.set(world.boat.position.x+distance*Math.cos(angle),0,world.boat.position.z+distance*Math.sin(angle));
      p.y=sea(p.x,p.z);
      const heading=(environment.windAngle||0)*Math.PI/180;
      const windX=Math.cos(heading),windZ=Math.sin(heading);
      const shoulder=sea(p.x-windX*.8,p.z-windZ*.8)-sea(p.x+windX*.8,p.z+windZ*.8);
      if(p.y>amplitude*.36&&shoulder>.24){
        this.spawn(p,windX*.8,windZ*.8,Math.min(2.8,1+shoulder),cap);
      }
    }
    let count=0;
    for(const p of this.drops){
      p.age+=dt;
      if(p.age>=p.life)continue;
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vy-=p.gravity*dt;
      const elevation=p.y-sea(p.x,p.z);
      if(elevation<-.035)continue;
      p.vx*=1-p.drag*dt;p.vz*=1-p.drag*dt;
      this.drops[count]=p;
      this.position[count*3]=p.x;this.position[count*3+1]=p.y;this.position[count*3+2]=p.z;
      const progress=p.age/p.life;
      this.opacity[count]=p.alpha*Math.min(1,progress*12)*(1-progress)**1.4*Math.min(1,(elevation+.035)*9);
      this.radius[count]=p.r*(1+progress*p.mist*.75);
      this.shape[count]=p.mist;
      count++;
    }
    this.drops.length=count;
    this.geometry.setDrawRange(0,count);
    for(const attr of Object.values(this.geometry.attributes))attr.needsUpdate=true;
    const height=world.renderSize?.y??world.renderer.getDrawingBufferSize(this.bufferSize).y;
    this.material.uniforms.lightDirection.value.copy(lightDirection);
    this.material.uniforms.pixelScale.value=height*world.camera.projectionMatrix.elements[5];
    this.points.visible=count>0;
  }

  // Niagara-style lightweight sprite bursts use a shared position buffer and
  // vary gravity, drag and opacity across heavy drops and softer mist.
  spawn(point,vx,vz,impact,cap){
    const count=Math.min(cap-this.drops.length,impact>1.25?3:1);
    for(let i=0;i<count;i++){
      const mist=Number(i===2&&cap>=64);
      const spread=.15+impact*.12;
      this.drops.push({x:point.x,y:point.y+.055,z:point.z,
        vx:vx+(Math.random()-.5)*spread*3,vz:vz+(Math.random()-.5)*spread*3,
        vy:(.75+Math.random()*.65+impact*.55)*(1-mist*.26),age:0,
        life:.39+Math.random()*.27+mist*.21,gravity:9.81-mist*6,drag:.6+mist*1.25,
        r:.028+Math.random()*.066+mist*.105,alpha:.81-mist*.57,mist});
    }
  }
}
