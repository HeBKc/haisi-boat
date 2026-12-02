import * as T from 'three';

const up=new T.Vector3(0,-1,0);
const horizon=new T.Vector3();
const beamLength=145;
const stone=new T.MeshStandardMaterial({color:'#c0b492',roughness:.81});
const base=new T.MeshStandardMaterial({color:'#465557',roughness:.94});
const roof=new T.MeshStandardMaterial({color:'#723c30',roughness:.57});
const lamp=new T.MeshStandardMaterial({color:'#e1b986',roughness:.27,emissive:'#ffd092'});

export function addSeaBeacon(parent,x,y,z,height,phase){
  const root=new T.Group();
  root.position.set(x,y,z);
  const plinth=new T.Mesh(new T.CylinderGeometry(1.75,2.9,2.8,9),base);
  plinth.position.y=-1.2;
  const tower=new T.Mesh(new T.CylinderGeometry(.76,1.33,height,12),stone);
  tower.position.y=height/2;
  const cap=new T.Mesh(new T.ConeGeometry(1.26,1.4,12),roof);
  cap.position.y=height+1.65;
  const lens=new T.Mesh(new T.CylinderGeometry(.83,.83,1.1,12),lamp.clone());
  lens.position.y=height+.48;
  const light=new T.SpotLight('#ffd39e',11500,beamLength,.105,.82,2);
  const beam=new T.Mesh(new T.ConeGeometry(beamLength*.105,beamLength,24,1,true),
    new T.MeshBasicMaterial({color:'#ffd3a3',transparent:true,opacity:.048,
      blending:T.AdditiveBlending,depthWrite:false,side:T.BackSide,toneMapped:false}));
  light.position.copy(lens.position);
  root.add(plinth,tower,cap,lens,light,light.target,beam);
  parent.add(root);
  return {light,beam,lens,phase};
}

export function updateSeaBeacons(beacons,night,mist,time){
  for(const {light,beam,lens,phase} of beacons){
    light.visible=night;
    beam.visible=night&&mist;
    lens.material.emissiveIntensity=night?3.1:0;
    if(!night)continue;
    const angle=time*.19+phase;
    horizon.set(Math.cos(angle),-.052,Math.sin(angle)).normalize();
    light.target.position.copy(light.position).addScaledVector(horizon,beamLength);
    beam.position.copy(light.position).addScaledVector(horizon,beamLength*.5);
    beam.quaternion.setFromUnitVectors(up,horizon);
  }
}
