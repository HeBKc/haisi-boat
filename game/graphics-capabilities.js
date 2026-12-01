export async function probeTemporalGraphics(gpu=globalThis.navigator?.gpu){
  const adapter=options=>Promise.resolve().then(()=>gpu?.requestAdapter(options)).catch(()=>null);
  const [compatible,core]=await Promise.all([adapter({featureLevel:'compatibility'}),adapter({powerPreference:'low-power'})]);
  const storage=core?.features.has('float32-filterable')?core.limits.maxStorageTexturesPerShaderStage:0;
  return {pmndrs:Boolean(compatible||core),fsr2:storage>=5,fsr3:storage>=6};
}
