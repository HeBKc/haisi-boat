import * as T from 'three';

export const maxBoatLights=6;

export function buildLantern(root,frame){
  const base=new T.Mesh(new T.CylinderGeometry(.155,.19,.08,8),frame);
  base.position.y=.04;
  const lens=new T.Mesh(new T.CylinderGeometry(.145,.16,.29,8),new T.MeshStandardMaterial({
    color:'#d09855',emissive:'#ff9a48',emissiveIntensity:0,roughness:.45,
  }));
  lens.position.y=.225;
  const roof=new T.Mesh(new T.ConeGeometry(.21,.17,8),frame);
  roof.position.y=.454;
  root.add(base,lens,roof);
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    const bar=new T.Mesh(new T.CylinderGeometry(.012,.012,.31,5),frame);
    bar.position.set(.15*Math.cos(angle),.23,.15*Math.sin(angle));
    root.add(bar);
  }
  const light=new T.PointLight('#ffae6e',100,15,2);
  light.position.y=.25;
  light.visible=false;
  root.add(light);
  root.userData.lantern={light,lens};
}

export function updateBoatLights(world){
  const surface=world.water.shared.waterLamp.value;
  surface.set(0,0,0,0);
  const active=world.activeBoatLights;
  active.length=0;
  for(const part of world.design?.parts??[]){
    if(part.type!=='lantern')continue;
    const node=world.partNodes.get(part.id);
    const {light,lens}=node.userData.lantern;
    const on=world.qualitySettings.boatLights&&part.lightOn!==false&&node.visible;
    lens.material.emissiveIntensity=on?2.2:0;
    light.visible=on&&active.length<maxBoatLights;
    if(light.visible)active.push(light);
  }
  if(active.length){
    const point=world.lampWorldPosition;
    active[0].getWorldPosition(point);
    surface.set(point.x,point.y,point.z,world.night?2.1:.45);
  }
}
