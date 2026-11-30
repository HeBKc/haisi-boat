import * as T from 'three';

function assembly(parent, material, pieces, shadow=true) {
  const mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),material,pieces.length);
  const pose=new T.Object3D();
  const alongY=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI/2);
  const alongZ=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI/2);
  pieces.forEach(({size,position,rotation=[0,0,0],tint},index)=>{
    pose.position.set(...position);
    pose.rotation.set(...rotation);
    // Box UVs run along local X on the long faces.
    const [x,y,z]=size;
    if(material.userData.surfaceFamily==='timber'&&y>x&&y>z){
      pose.quaternion.multiply(alongY);
      pose.scale.set(y,x,z);
    }else if(material.userData.surfaceFamily==='timber'&&z>x&&z>y){
      pose.quaternion.multiply(alongZ);
      pose.scale.set(z,y,x);
    }else pose.scale.set(x,y,z);
    pose.updateMatrix();
    mesh.setMatrixAt(index,pose.matrix);
    if(tint!==undefined)mesh.setColorAt(index,new T.Color().setRGB(tint,tint,tint));
  });
  mesh.castShadow=shadow;
  mesh.receiveShadow=true;
  parent.add(mesh);
}

export function buildDock(scene,materials) {
  const root=new T.Group(),deck=[],supports=[],timbers=[],fittings=[];
  scene.add(root);
  const part=(size,position,rotation,tint)=>({size,position,rotation,tint});

  // Planks run across the wharf. Stagger tone and end joints over the joists.
  for(let i=0;i<64;i++){
    const x=-15.75+i*.5,split=-13.2+(i%4)*.68;
    const tint=.80+(i*17%13)*.025;
    deck.push(part([.478,.22,split+19],[x,.60,(split-19)/2],undefined,tint));
    deck.push(part([.478,.22,-9-split],[x,.60,(split-9)/2],undefined,tint*.91));
  }
  for(const z of [-18.4,-14,-9.6]){
    supports.push(part([32,.32,.27],[0,.35,z]));
    for(let x=-15.4;x<16;x+=4.4){
      supports.push(part([.35,4.5,.35],[x,-1.65,z]));
      if(z!==-14){
        supports.push(part([.24,1.24,.24],[x,1.25,z]));
        fittings.push(part([.35,.10,.35],[x,1.90,z]));
      }
    }
  }
  // Stocks and diagonal shores support the presentation hull in the dry dock.
  for(const x of [-7.7,-2.6,2.6,7.7]){
    supports.push(part([.66,.38,6.4],[x,1.91,0]));
    for(const side of [-1,1]){
      supports.push(part([.34,3.1,.35],[x,.35,side*2.6],[-side*.30,0,0]));
      supports.push(part([.47,.34,.75],[x,2.15,side*1.2]));
    }
  }
  // Slipway cranes and stacks of seasoned timber at the back of the wharf.
  for(const x of [-12,9]){
    for(const z of [-17.8,-12.4])supports.push(part([.36,7.5,.36],[x,4.35,z]));
    supports.push(part([.45,.50,8.1],[x,8.15,-14.4]));
    for(const z of [-16.9,-13.3])supports.push(part([.24,1.45,.25],[x,7.52,z],[.56,0,0]));
    fittings.push(part([.07,2.5,.07],[x,6.74,-11.1]));
  }
  for(const x of [-9,-3,3]){
    for(let layer=0;layer<3;layer++)for(let row=0;row<3;row++)
      timbers.push(part([3.45+.14*((layer+row)%3),.16,.24],[x+.12*layer,.83+.19*layer,-16.2+row*.28],undefined,.81+.09*layer));
    for(const gap of [-1.25,1.25])supports.push(part([.18,.10,1.12],[x+gap,.78,-15.9]));
  }
  assembly(root,materials.deck,deck);
  assembly(root,materials.dark,supports);
  assembly(root,materials.wood,timbers);
  assembly(root,materials.metal,fittings);
  const grid=new T.GridHelper(64,128,'#9cbcb0','#658888');
  grid.position.y=2.12;
  grid.material.transparent=true;
  grid.material.opacity=.19;
  grid.material.depthWrite=false;
  root.add(grid);
  return {root,grid};
}
