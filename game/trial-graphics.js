import {applyGraphicsPreset,effectiveGraphics,graphicsPresets} from './preferences.js';

const trialQualityLabels={low:'流畅',standard:'标准',high:'高',ultra:'极致'};
export function trialQualityLabel(graphics){
  return trialQualityLabels[graphics.level]+(graphics.scale===.5?' · 50% 分辨率':'');
}

export function requestsTemporalTrial(settings){
  return settings.temporalTrial&&settings.upscale!=='off'&&
    (settings.upscale!=='nativeAA'||settings.temporalEngine!=='pmndrs');
}

export function recoveryGraphics(settings){
  return {...applyGraphicsPreset(settings,'low'),scale:.5,fps:30,effects:false,
    colorGrade:settings.colorGrade,waterClarity:settings.waterClarity};
}

export function initialTrialGraphics(settings,mobile){
  const graphics=effectiveGraphics(settings,mobile);
  if((mobile||settings.graphics!=='auto')&&graphics.scale<=1&&graphics.level!=='high'&&graphics.level!=='ultra'&&
     !graphics.optics&&!graphics.refraction&&!graphics.fog&&!graphics.clouds&&
     !graphics.bloom&&graphics.ambientOcclusion==='off'&&graphics.globalIllumination==='off')
    return settings;
  return trialGraphicsStep(settings,'low');
}

export function trialGraphicsStep(settings,level){
  const preset=level==='low'?recoveryGraphics(settings):applyGraphicsPreset(settings,level);
  return {...preset,colorGrade:settings.colorGrade,waterClarity:settings.waterClarity,
    ...(requestsTemporalTrial(settings)?{temporalTrial:true,
      temporalEngine:settings.temporalEngine,upscale:settings.upscale}: {})};
}

export async function selectTrialGraphics(settings,mobile,check,onFallback){
  const original=effectiveGraphics(settings,mobile);
  const levels=Object.keys(graphicsPresets);
  const candidates=[settings];
  for(const level of levels.slice(0,levels.indexOf(original.level)+1).reverse()){
    const preset=level==='low'?recoveryGraphics(settings):applyGraphicsPreset(settings,level);
    candidates.push({...preset,colorGrade:settings.colorGrade,waterClarity:settings.waterClarity});
  }

  const tested=new Set();
  let reason,lastFailure;
  for(const candidate of candidates){
    const graphics=effectiveGraphics(candidate,mobile);
    const signature=JSON.stringify(graphics);
    if(tested.has(signature))continue;
    tested.add(signature);
    if(reason)await onFallback(reason,graphics);
    const failure=await check(candidate,graphics);
    if(!failure)return {settings:candidate,reason};
    lastFailure=failure;
    reason??=failure;
  }
  return {settings:null,reason:lastFailure};
}

export class GraphicsCheckTimeout extends Error {}

export async function withGraphicsDeadline(work,milliseconds,signal){
  let timer,cancel;
  try{
    signal.throwIfAborted();
    return await Promise.race([work,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new GraphicsCheckTimeout('画面渲染超时')),milliseconds);
      cancel=()=>reject(signal.reason);
      signal.addEventListener('abort',cancel,{once:true});
    })]);
  }finally{
    clearTimeout(timer);
    if(cancel)signal.removeEventListener('abort',cancel);
  }
}
