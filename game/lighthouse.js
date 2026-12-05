import * as T from 'three';

const TAU=2*Math.PI;
const shaftSides=72;
const windows=[{y:.26,sector:11},{y:.51,sector:39},{y:.76,sector:63}];

function masonryDetail(){
  const width=192,height=256,bytes=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const row=Math.floor(y/16),joint=(x+(row%2)*8)%16;
    const mortar=y%16<2||joint<2;
    const grain=Math.sin((x*43+y*91)*1.31)*Math.sin((x*79-y*33)*.73);
    const value=(mortar?84:185)+Math.round(grain*22);
    const offset=(y*width+x)*4;
    bytes[offset]=bytes[offset+1]=bytes[offset+2]=value;
    bytes[offset+3]=255;
  }
  const detail=new T.DataTexture(bytes,width,height);
  detail.wrapS=detail.wrapT=T.RepeatWrapping;
  detail.magFilter=T.LinearFilter;
  detail.minFilter=T.LinearMipmapLinearFilter;
  detail.generateMipmaps=true;
  detail.needsUpdate=true;
  return detail;
}

function towerWall(height,radius){
  const positions=[],normals=[],uv=[],indices=[];
  const bands=[0,.17,.38,.59,.81,1];
  const levels=[...bands,...windows.flatMap(({y})=>[y-.037,y+.037])].sort((a,b)=>a-b);
  const geometry=new T.BufferGeometry();
  const slope=(radius(0)-radius(1))/height;
  for(let row=0;row<levels.length-1;row++){
    const bottom=levels[row],top=levels[row+1],mid=(bottom+top)/2;
    const opening=windows.find(({y})=>Math.abs(mid-y)<.037);
    const start=indices.length;
    for(let i=0;i<shaftSides;i++){
      if(opening&&(i===opening.sector||i===opening.sector+1))continue;
      const index=positions.length/3;
      for(const [sector,y] of [[i,bottom],[i+1,bottom],[i+1,top],[i,top]]){
        const a=sector/shaftSides*TAU,s=Math.sin(a),c=Math.cos(a);
        positions.push(s*radius(y),y*height,c*radius(y));
        const length=Math.hypot(1,slope);
        normals.push(s/length,slope/length,c/length);
        uv.push(sector/shaftSides,y);
      }
      indices.push(index,index+1,index+2,index,index+2,index+3);
    }
    const band=bands.findIndex(y=>y>mid)-1;
    geometry.addGroup(start,indices.length-start,band===1||band===3?1:0);
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  return geometry;
}

export class Lighthouse {
  constructor({position=[0,0,0],height=12,foundation=3.2,range=205,intensity=135000,
    phase=0,speed=.19,shadows=true}={}){
    this.root=new T.Group();
    this.root.name='Lighthouse';
    this.root.position.set(...position);
    this.speed=speed;
    this.shadows=shadows;
    this.intensity=intensity;
    this.rotor=new T.Group();
    this.rotor.rotation.y=phase;
    const unit=Math.sqrt(height/12);
    this.rotor.position.y=height+1.38*unit;
    this.root.add(this.rotor);
    this.spot=new T.SpotLight('#ffe2bb',0,range,.16,.35,2);
    this.spot.target.position.set(0,-range*.112,range);
    this.spot.castShadow=shadows;
    this.spot.shadow.mapSize.setScalar(2048);
    this.spot.shadow.camera.near=.55*unit;
    this.spot.shadow.camera.far=range;
    this.spot.shadow.camera.fov=T.MathUtils.radToDeg(this.spot.angle*2);
    this.spot.shadow.camera.updateProjectionMatrix();
    this.spot.shadow.bias=-.00012;
    this.spot.shadow.normalBias=.033;
    this.spot.shadow.radius=1;
    this.fill=new T.PointLight('#ffe2bb',0,5*unit,2);
    this.rotor.add(this.spot,this.spot.target,this.fill);
    this.detail=masonryDetail();
    this.build(height,unit,foundation);
    this.setNight(false);
  }

  build(height,u,foundation){
    const {root,rotor}=this;
    const standard=(color,roughness,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
    const stone=standard('#6b706b',.91),trim=standard('#d8c9a8',.67);
    const iron=standard('#394a4b',.29,.77),copper=standard('#547568',.35,.68);
    const brass=standard('#b98c55',.27,.68),oak=standard('#432e22',.65);
    const roughnessMap=this.detail,bumpMap=this.detail;
    const facade=['#e2d6b8','#934835'].map(color=>new T.MeshStandardMaterial({color,
      roughness:.88,roughnessMap,bumpMap,bumpScale:.042*u}));
    this.windowGlass=new T.MeshPhysicalMaterial({color:'#745a38',roughness:.28,clearcoat:1,emissive:'#e1ae60'});
    this.core=new T.MeshStandardMaterial({color:'#eee0c3',roughness:.25,emissive:'#ffe1b2'});
    const outerGlass=new T.MeshPhysicalMaterial({color:'#cbe2d8',roughness:.12,metalness:.04,
      clearcoat:1,transparent:true,opacity:.18,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
    const lens=new T.MeshPhysicalMaterial({color:'#f4e6b5',roughness:.08,transmission:.78,
      thickness:.08*u,ior:1.56,clearcoat:1});
    const put=(geometry,material,x,y,z,parent=root,castShadow=true)=>{
      const mesh=new T.Mesh(geometry,material);
      mesh.position.set(x*u,y,z*u);
      mesh.castShadow=castShadow;
      mesh.receiveShadow=true;
      parent.add(mesh);
      return mesh;
    };
    const ring=(radius,tube,y,material,parent=root)=>{
      const mesh=put(new T.TorusGeometry(radius*u,tube*u,8,48),material,0,y,0,parent);
      mesh.rotation.x=Math.PI/2;
      return mesh;
    };
    const cylinder=(top,bottom,h,y,material,sides=48)=>
      put(new T.CylinderGeometry(top*u,bottom*u,h*u,sides),material,0,y,0);
    const box=(w,h,d,material,x,y,z,parent=root,shadow=true)=>
      put(new T.BoxGeometry(w*u,h*u,d*u),material,x,y,z,parent,shadow);

    put(new T.CylinderGeometry(2.22*u,2.83*u,foundation,10),stone,0,.12*u-foundation/2,0);
    cylinder(2.27,2.34,.24,.21*u,trim,10);
    cylinder(1.65,1.82,.35,.4*u,stone);
    const shaftBase=.5*u;
    const wallHeight=height-shaftBase;
    const radius=t=>T.MathUtils.lerp(1.62,1.04,t)*u;
    put(towerWall(wallHeight,radius),facade,0,shaftBase,0);
    for(const y of [.18,.39,.62,.84])ring(radius(y)/u,.048,shaftBase+wallHeight*y,trim);
    for(let i=0;i<3;i++)box(1.24,.11,.46,stone,0,(.28+i*.11)*u,2.49-i*.3);
    box(.94,1.54,.16,trim,0,1.37*u,1.6);
    box(.7,1.27,.11,oak,0,1.34*u,1.71);
    for(const y of [1,1.68])box(.68,.065,.035,iron,0,y*u,1.774);
    put(new T.SphereGeometry(.043*u,12,8),brass,.22,1.26*u,1.803);
    for(const {y,sector} of windows){
      const angle=(sector+1)/shaftSides*TAU;
      const frame=new T.Group(),r=radius(y);
      frame.position.set(Math.sin(angle)*r,shaftBase+wallHeight*y,Math.cos(angle)*r);
      frame.rotation.y=angle;
      root.add(frame);
      const w=2*r*Math.sin(TAU/shaftSides)/u,h=.074*wallHeight/u;
      box(w+.1,.075,.19,trim,0,h*u*.51,-.035,frame);
      box(w+.16,.1,.24,trim,0,-h*u*.55,-.015,frame);
      for(const x of [-w*.51,w*.51])box(.07,h,.17,trim,x,0,-.04,frame);
      box(w*.95,h*.94,.04,this.windowGlass,0,0,-.106,frame,false);
      box(.028,h*.94,.045,iron,0,0,-.074,frame);
    }

    cylinder(1.79,1.24,.42,height-.03*u,trim);
    cylinder(1.86,1.86,.14,height+.22*u,stone);
    ring(1.77,.042,height+.89*u,iron);
    ring(1.77,.032,height+.57*u,iron);
    const upright=new T.CylinderGeometry(.026*u,.031*u,.68*u,8);
    const bracket=new T.BoxGeometry(.10*u,.75*u,.11*u);
    const mullion=new T.BoxGeometry(.043*u,1.55*u,.075*u);
    for(let i=0;i<16;i++){
      const a=i/16*TAU,s=Math.sin(a),c=Math.cos(a);
      put(upright,iron,1.77*s,height+.57*u,1.77*c);
      if(i%2===0){
        const support=put(bracket,iron,1.43*s,height-.27*u,1.43*c);
        support.rotation.set(.66,a,0,'YXZ');
      }
      const post=put(mullion,iron,1.11*s,height+1.05*u,1.11*c);
      post.rotation.y=a;
    }
    cylinder(1.16,1.19,.13,height+.38*u,iron,16);
    put(new T.CylinderGeometry(1.115*u,1.115*u,1.36*u,16,1,true),outerGlass,
      0,height+1.09*u,0,root,false);
    ring(1.125,.028,height+1.05*u,iron);

    const profile=[new T.Vector2(.20*u,-.36*u)];
    for(let i=0;i<8;i++){
      const y=-.36+i*.09,r=.30+.14*Math.sin((i+.5)/8*Math.PI);
      profile.push(new T.Vector2((r-.023)*u,y*u),new T.Vector2((r+.018)*u,(y+.05)*u),
        new T.Vector2((r-.027)*u,(y+.087)*u));
    }
    put(new T.LatheGeometry(profile,48),lens,0,0,0,rotor,false);
    for(const y of [-.385,.365])ring(.38,.035,y*u,brass,rotor);
    for(const x of [-.36,.36])box(.06,.76,.065,brass,x,0,0,rotor,false);
    box(.23,.18,.19,brass,0,-.46*u,0,rotor,false);
    put(new T.SphereGeometry(.095*u,20,12),this.core,0,0,0,rotor,false);
    put(new T.TorusGeometry(.134*u,.021*u,8,28),brass,0,0,.45,rotor,false);

    cylinder(1.3,1.22,.14,height+1.8*u,iron,32);
    const dome=put(new T.SphereGeometry(1.28*u,40,18,0,TAU,0,Math.PI/2),copper,0,height+1.84*u,0);
    dome.scale.y=.65;
    for(let i=0;i<8;i++){
      const a=i/8*TAU;
      const curve=new T.CatmullRomCurve3(Array.from({length:8},(_,j)=>{
        const t=j/7*1.5,r=1.284*u*Math.cos(t);
        return new T.Vector3(r*Math.sin(a),u*.837*Math.sin(t),r*Math.cos(a));
      }));
      put(new T.TubeGeometry(curve,10,.015*u,5,false),copper,0,height+1.84*u,0);
    }
    cylinder(.17,.23,.23,height+2.73*u,iron,16);
    put(new T.SphereGeometry(.23*u,20,10),copper,0,height+2.88*u,0).scale.y=.53;
    cylinder(.013,.024,.64,height+3.26*u,brass,12);
  }

  setNight(night){
    this.spot.visible=this.fill.visible=night;
    this.spot.intensity=night?this.intensity:0;
    this.fill.intensity=night?22:0;
    this.core.emissiveIntensity=night?6:0;
    this.windowGlass.emissiveIntensity=night?.55:0;
  }

  update(deltaTime){
    this.rotor.rotation.y=(this.rotor.rotation.y+deltaTime*this.speed)%TAU;
  }

  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    this.root.removeFromParent();
    const geometries=new Set(),materials=new Set();
    this.root.traverse(node=>{
      if(!node.isMesh)return;
      geometries.add(node.geometry);
      for(const material of [node.material].flat())materials.add(material);
    });
    for(const geometry of geometries)geometry.dispose();
    for(const material of materials)material.dispose();
    this.detail.dispose();
    this.spot.dispose();
    this.fill.dispose();
    this.rotor.clear();
    this.root.clear();
  }
}
