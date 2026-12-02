export async function probeTemporalGraphics(gpu=globalThis.navigator?.gpu){
  const adapter=options=>Promise.resolve().then(()=>gpu?.requestAdapter(options)).catch(()=>null);
  const [compatible,core]=await Promise.all([adapter({featureLevel:'compatibility'}),adapter({powerPreference:'low-power'})]);
  const storage=core?.features.has('float32-filterable')?core.limits.maxStorageTexturesPerShaderStage:0;
  return {pmndrs:Boolean(compatible||core),fsr2:storage>=5,fsr3:storage>=6};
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
