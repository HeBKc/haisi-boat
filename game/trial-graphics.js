import {applyGraphicsPreset,effectiveGraphics,graphicsPresets} from './preferences.js';

const trialQualityLabels={low:'流畅',standard:'标准',high:'高',ultra:'极致'};
export function trialQualityLabel(graphics){
  return trialQualityLabels[graphics.level]+(graphics.scale===.5?' · 50% 分辨率':'');
}

export function requestsTemporalTrial(settings){
  return settings.temporalTrial&&settings.upscale!=='off'&&
    (settings.upscale!=='nativeAA'||settings.temporalEngine!=='pmndrs');
}

export async function selectTrialGraphics(settings,mobile,check,onFallback){
  const original=effectiveGraphics(settings,mobile);
  const levels=Object.keys(graphicsPresets);
  const webgl={...settings,temporalTrial:false,temporalHigh:false,
    upscale:settings.upscale==='nativeAA'?'off':settings.upscale};
  const candidates=requestsTemporalTrial(settings)?[settings,webgl]:[settings];
  for(const level of levels.slice(0,levels.indexOf(original.level)+1).reverse()){
    const preset=applyGraphicsPreset(settings,level);
    candidates.push({...preset,colorGrade:settings.colorGrade,waterClarity:settings.waterClarity,
      ...(level==='low'?{effects:false,fps:30,scale:.5}:{})});
  }

  const tested=new Set();
  let reason;
  for(const candidate of candidates){
    const graphics=effectiveGraphics(candidate,mobile);
    const signature=JSON.stringify([graphics,requestsTemporalTrial(candidate)]);
    if(tested.has(signature))continue;
    tested.add(signature);
    if(reason)await onFallback(reason,graphics);
    const failure=await check(candidate,graphics);
    if(!failure)return {settings:candidate,reason};
    reason??=failure;
  }
  return {settings:null,reason};
}

export class GraphicsCheckTimeout extends Error {}

export async function withGraphicsDeadline(work,milliseconds){
  let timer;
  try{
    return await Promise.race([work,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new GraphicsCheckTimeout('画面渲染超时')),milliseconds);
    })]);
  }finally{clearTimeout(timer);}
}

export async function waitForWebGLFrame(gl,milliseconds){
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!fence)throw Error('WebGL 无法提交画面');
  gl.flush();
  const deadline=performance.now()+milliseconds;
  try{
    for(;;){
      const status=gl.clientWaitSync(fence,0,0);
      if(status===gl.WAIT_FAILED||gl.isContextLost())throw Error('WebGL 上下文不可用');
      if(status!==gl.TIMEOUT_EXPIRED)return;
      if(performance.now()>=deadline)throw new GraphicsCheckTimeout('WebGL 画面渲染超时');
      await new Promise(resolve=>setTimeout(resolve,4));
    }
  }finally{gl.deleteSync(fence);}
}
