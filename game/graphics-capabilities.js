function adapterOptions(powerPreference){
  return [
    {powerPreference},
    {},
    {powerPreference,featureLevel:'compatibility'},
    {featureLevel:'compatibility'},
  ];
}

async function requestAdapter(gpu,options){
  try{return await gpu?.requestAdapter(options);}catch{return null;}
}

const optionalTemporalFeatures=[
  'core-features-and-limits','float32-filterable','float32-blendable',
  'rg11b10ufloat-renderable','shader-f16',
];

export async function requestTemporalDevice(gpu,powerPreference){
  let failure;
  for(const options of adapterOptions(powerPreference)){
    const adapter=await requestAdapter(gpu,options);
    if(!adapter)continue;
    try{
      const requiredFeatures=optionalTemporalFeatures.filter(feature=>adapter.features.has(feature));
      return await adapter.requestDevice({requiredFeatures});
    }catch(error){
      failure=error;
    }
  }
  throw failure??Error('浏览器未提供可用的 WebGPU 设备');
}

export async function probeTemporalGraphics(gpu=globalThis.navigator?.gpu,powerPreference='high-performance'){
  async function hasTemporalAdapter(){
    for(const options of adapterOptions(powerPreference))
      if(await requestAdapter(gpu,options))return true;
    return false;
  }
  const [pmndrs,core]=await Promise.all([hasTemporalAdapter(),requestAdapter(gpu,{powerPreference:'low-power'})]);
  const storage=core?.features.has('float32-filterable')?core.limits.maxStorageTexturesPerShaderStage:0;
  return {pmndrs,fsr2:storage>=5,fsr3:storage>=6};
}

const fidelityChecks=new Map();
let probeQueue=Promise.resolve();
export function verifyTemporalEngine(engine){
  if(engine==='pmndrs')return Promise.resolve(true);
  if(!fidelityChecks.has(engine)){
    const check=probeQueue.then(async()=>{
      const available=await probeTemporalGraphics();
      if(!available[engine])return false;
      const {verifyFidelity}=await import('./fidelity-upscaler.js');
      return verifyFidelity(engine);
    }).catch(error=>{
      console.warn(engine+' 功能检测失败',error);
      return false;
    });
    fidelityChecks.set(engine,check);
    probeQueue=check;
  }
  return fidelityChecks.get(engine);
}
