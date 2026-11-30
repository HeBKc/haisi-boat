import {meanNavigationWind} from './navigation-environment.js';
export const origin={lat:24.85,lon:118.85};
const cos=Math.cos(24*Math.PI/180),rad=Math.PI/180;
export const chartBounds={west:118.25,east:120.75,south:22.9,north:25.4};
export const project=({lat,lon})=>({east:(lon-origin.lon)*60*cos,north:(lat-origin.lat)*60});
export const unproject=({east,north})=>({lon:origin.lon+east/(60*cos),lat:origin.lat+north/60});
export const start=project(origin),destination=project({lat:23.57,lon:119.55});
export const wrap=angle=>(angle%360+360)%360;
export function measurement(a,b){
 const east=b.east-a.east,north=b.north-a.north;
 return {distance:Math.hypot(east,north),bearing:wrap(Math.atan2(east,north)/rad)};
}
function crossed(a,b,c,radius){
 const x=b.east-a.east,y=b.north-a.north,length=x*x+y*y;
 const t=length?Math.max(0,Math.min(1,((c.east-a.east)*x+(c.north-a.north)*y)/length)):0;
 return Math.hypot(a.east+t*x-c.east,a.north+t*y-c.north)<=radius;
}
export class NavigationVoyage{
 constructor(mode='guided'){
  this.mode=mode;this.east=0;this.north=0;this.heading=90;this.speed=0;this.power=.8;this.rudder=0;
  this.time=0;this.paused=true;this.state='ready';this.marks=[];this.track=[{east:0,north:0,time:0}];
  this.current=mode==='challenge'?{east:.85,north:.15}:{east:.25,north:0};
  this.windFrom=meanNavigationWind.from;this.windSpeed=meanNavigationWind.speed;this.observed=false;this.lastTrack=0;
 }
 begin(){this.state='sailing';this.paused=false;}
 step(dt){
  if(this.paused||this.state!=='sailing')return;
  const prior={east:this.east,north:this.north};
  this.heading=wrap(this.heading+this.rudder*.045*dt*Math.min(1,this.speed/2));
  const angle=Math.abs(((this.heading-this.windFrom+540)%360)-180);
  const polar=angle<35?.12:.3+.7*Math.sin(angle*rad*.7);
  const desired=10*this.power*polar*this.windSpeed/8;
  this.speed+=(desired-this.speed)*(1-Math.exp(-dt/100));
  this.east+=(this.speed*Math.sin(this.heading*rad)+this.current.east)*dt/3600;
  this.north+=(this.speed*Math.cos(this.heading*rad)+this.current.north)*dt/3600;
  this.time+=dt;
  if(this.time-this.lastTrack>=60){this.track.push({east:this.east,north:this.north,time:this.time});this.lastTrack=this.time;}
  if(crossed(prior,this,destination,2.0))this.finish('arrived');
  else{
   const geo=unproject(this);
   if(geo.lon<chartBounds.west||geo.lon>chartBounds.east||geo.lat<chartBounds.south||geo.lat>chartBounds.north||this.time>20*3600)this.finish('lost');
  }
 }
 finish(state){this.state=state;this.paused=true;this.track.push({east:this.east,north:this.north,time:this.time});}
 mark(point,note=''){
  const error=measurement(this,point).distance;
  this.marks.push({...point,time:this.time,note:note.slice(0,100),error});
 }
}
