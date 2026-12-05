// Directional JONSWAP spectrum, finite-depth dispersion and inverse FFT.
const size=64, count=size*size, gravity=9.81, tau=2*Math.PI, rate=24;
export const spectralSize=size;
export const spectralLengths=[512,64];
export const maxWindSpeed=60;
// Fetch-limited JONSWAP growth; Hs = 4 sqrt(m0). Wind is U10 in m/s.
// Cap by the fully developed sea and a conservative depth-breaking limit.
// Direction rotates the spectrum; uniform fetch has no preferred coastline.
export function significantWaveHeight(environment) {
  const wind=Math.max(0,Math.min(maxWindSpeed,Number(environment.wind??9)||0));
  const fetch=Math.max(1,Number(environment.seaFetch)||12000);
  const depth=Math.max(1,Number(environment.seaDepth)||100);
  return Math.min(.0016*wind*Math.sqrt(fetch/gravity),.21*wind*wind/gravity,.55*depth);
}
// A slowly varying phase offset breaks the exact FFT tile repetition. The same
// coordinates are used for the surface mesh, lighting and buoyancy.
export const spectralWarp=[[.017,.011,14],[-.013,.019,11]];
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const reverse=Uint8Array.from({length:size},(_,i)=>{
  let result=0;
  for(let k=1;k<size;k*=2){result=result*2+(i&1);i>>=1;}
  return result;
});
const stages=[];
for(let n=2;n<=size;n*=2){
  const half=n/2;
  stages.push({n,half,cos:Float64Array.from({length:half},(_,i)=>Math.cos(tau*i/n)),
    sin:Float64Array.from({length:half},(_,i)=>Math.sin(tau*i/n))});
}

function inverseLine(real,imag,start,stride) {
  for(let i=0;i<size;i++){
    if(reverse[i]<=i)continue;
    const a=start+i*stride,b=start+reverse[i]*stride;
    const r=real[a],v=imag[a];
    real[a]=real[b];imag[a]=imag[b];real[b]=r;imag[b]=v;
  }
  for(const {n,half,cos,sin} of stages){
    for(let block=0;block<size;block+=n){
      for(let j=0;j<half;j++){
        const a=start+(block+j)*stride,b=a+half*stride;
        const r=real[b]*cos[j]-imag[b]*sin[j],v=real[b]*sin[j]+imag[b]*cos[j];
        real[b]=real[a]-r;imag[b]=imag[a]-v;
        real[a]+=r;imag[a]+=v;
      }
    }
  }
}

function seeded(seed){
  return ()=>{
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return ((seed>>>0)+1)/4294967297;
  };
}

function makeBand(length,index,{wind,angle,fetch,depth}) {
  const initialR=new Float64Array(count),initialI=new Float64Array(count);
  const frequency=new Float64Array(count),mirror=new Uint16Array(count);
  const real=new Float64Array(count),imag=new Float64Array(count);
  const random=seeded(27853+1171*index),spacing=tau/length;
  const wx=Math.cos(angle),wz=Math.sin(angle);
  const speed=Math.max(.1,wind);
  const peak=Math.max(22*Math.cbrt(gravity*gravity/(speed*fetch)),.877*gravity/speed);
  let energy=0;
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const i=x+z*size,kx=(x<size/2?x:x-size)*spacing,kz=(z<size/2?z:z-size)*spacing;
    const k=Math.hypot(kx,kz),lengthCut=(size/2-1)*spacing;
    mirror[i]=((size-x)%size)+((size-z)%size)*size;
    if(!k||k>=lengthCut)continue;
    const split=smooth(.16,.32,k),band=(index===0?1-split:split)*(1-smooth(lengthCut*.7,lengthCut,k));
    if(!band)continue;
    const kd=k*depth,tanh=Math.tanh(kd),omega=Math.sqrt(gravity*k*tanh);
    frequency[i]=omega;
    const spread=omega<=peak?.07:.09;
    const resonance=Math.exp(-.5*((omega/peak-1)/spread)**2);
    const density=omega**-5*Math.exp(-1.25*(peak/omega)**4)*3.3**resonance;
    const direction=(kx*wx+kz*wz)/k;
    const sharpness=clamp(2+2.5*omega/peak,2,10);
    const directional=Math.max(0,direction)**sharpness+.075*Math.max(0,-direction)**3+.025;
    const derivative=gravity*(tanh+kd*(1-tanh*tanh))/(2*omega);
    const sigma=Math.sqrt(band*density*directional*derivative/k)*spacing;
    const phase=tau*random(),radius=Math.sqrt(-Math.log(random()))*sigma;
    initialR[i]=Math.cos(phase)*radius;
    initialI[i]=Math.sin(phase)*radius;
    energy+=2*(initialR[i]**2+initialI[i]**2);
  }
  return {length,energy,frequency,mirror,initialR,initialI,real,imag,
    first:new Float32Array(count),second:new Float32Array(count)};
}

function synthesize(band,time,output,scale) {
  const {real,imag,initialR,initialI,frequency,mirror}=band;
  for(let i=0;i<count;i++){
    const partner=mirror[i];
    const phase=frequency[i]*time,c=Math.cos(phase),s=Math.sin(phase);
    // H(k,t) = h0(k) exp(-iwt) + conjugate(h0(-k)) exp(iwt).
    real[i]=(initialR[i]+initialR[partner])*c+(initialI[i]+initialI[partner])*s;
    imag[i]=(initialI[i]-initialI[partner])*c-(initialR[i]-initialR[partner])*s;
  }
  for(let i=0;i<size;i++)inverseLine(real,imag,i*size,1);
  for(let i=0;i<size;i++)inverseLine(real,imag,i,size);
  for(let i=0;i<count;i++)output[i]=real[i]*scale;
}

const cached=new WeakMap();
export function spectralFrame(environment,time) {
  const wind=clamp(Number(environment.wind??9)||0,0,maxWindSpeed),angle=(environment.windAngle||0)*Math.PI/180;
  const fetch=Math.max(1,Number(environment.seaFetch)||12000),depth=Math.max(1,Number(environment.seaDepth)||100);
  let field=cached.get(environment);
  if(!field||field.wind!==wind||field.angle!==angle||field.fetch!==fetch||field.depth!==depth){
    field={wind,angle,fetch,depth,index:NaN,blend:0};
    field.bands=spectralLengths.map((length,i)=>makeBand(length,i,field));
    // Fold the inverse transform's 1/N² into the target RMS calibration.
    field.significantHeight=significantWaveHeight(environment);
    field.scale=(field.significantHeight/4)/Math.sqrt(Math.max(1e-20,field.bands.reduce((energy,band)=>energy+band.energy,0)));
    cached.set(environment,field);
  }
  const tick=Math.max(0,time)*rate,index=Math.floor(tick);
  if(field.index!==index){
    for(const band of field.bands){
      if(field.index+1===index){
        const previous=band.first;band.first=band.second;band.second=previous;
      }else synthesize(band,index/rate,band.first,field.scale);
      synthesize(band,(index+1)/rate,band.second,field.scale);
    }
    field.index=index;
  }
  field.blend=tick-index;
  return field;
}

function sampleBand(band,x,z,blend) {
  const gridX=x*size/band.length,gridZ=z*size/band.length;
  const ix=Math.floor(gridX),iz=Math.floor(gridZ),sx=gridX-ix,sz=gridZ-iz;
  const x0=ix&(size-1),x1=(ix+1)&(size-1),z0=(iz&(size-1))*size,z1=((iz+1)&(size-1))*size;
  const a=bilinear(band.first,z0,z1,x0,x1,sx,sz);
  const b=bilinear(band.second,z0,z1,x0,x1,sx,sz);
  return a*(1-blend)+b*blend;
}

function bilinear(array,z0,z1,x0,x1,sx,sz) {
  const a=array[z0+x0]*(1-sx)+array[z0+x1]*sx;
  const b=array[z1+x0]*(1-sx)+array[z1+x1]*sx;
  return a*(1-sz)+b*sz;
}

// Pack the slopes of both FFT ticks. Each renderer interpolates the same
// periodic central differences in space and time.
export function writeSpectralSlopes({first,second,length},pixels){
  const density=size/(2*length),mask=size-1;
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const i=(z*size+x)*4;
    const left=z*size+((x-1)&mask),right=z*size+((x+1)&mask);
    const up=((z-1)&mask)*size+x,down=((z+1)&mask)*size+x;
    pixels[i]=(first[right]-first[left])*density;
    pixels[i+1]=(first[down]-first[up])*density;
    pixels[i+2]=(second[right]-second[left])*density;
    pixels[i+3]=(second[down]-second[up])*density;
  }
}

export function spectralHeight(environment,x,z,time) {
  return spectralSampler(environment,time)(x,z);
}

export function spectralSampler(environment,time) {
  const {bands,blend}=spectralFrame(environment,time);
  const [[ax,az,a],[bx,bz,b]]=spectralWarp;
  return (x,z,swellWeight=1,windWeight=1)=>{
    if(!swellWeight&&!windWeight)return 0;
    const u=x+a*Math.sin(ax*x+az*z),v=z+b*Math.sin(bx*x+bz*z);
    const swell=swellWeight?sampleBand(bands[0],u,v,blend)*swellWeight:0;
    const wind=windWeight?sampleBand(bands[1],u,v,blend)*windWeight:0;
    return swell+wind;
  };
}
