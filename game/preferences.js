export const graphicsPresets = Object.freeze({
  low: { scale: .75, fps: 60, shadows: 0, sea: 96, detail: false },
  standard: { scale: 1, fps: 60, shadows: 1024, sea: 176, detail: false },
  high: { scale: 1.25, fps: 60, shadows: 2048, sea: 240, detail: false },
  ultra: { scale: 1.65, fps: 60, shadows: 4096, sea: 360, detail: true },
});

export const waterPresets = Object.freeze({
  low: { segments: 96, detail: 0, spray: 0 },
  standard: { segments: 176, detail: 1, spray: 28 },
  high: { segments: 240, detail: 2, spray: 64 },
  ultra: { segments: 320, detail: 3, spray: 120 },
});

export const upscaleModes=Object.freeze({
  off:{label:'关闭',ratio:1},ultraQuality:{label:'极限质量',ratio:1.3},
  nativeAA:{label:'原生时域抗锯齿',ratio:1},
  quality:{label:'质量',ratio:1.5},balanced:{label:'平衡',ratio:1.7},performance:{label:'性能',ratio:2},
});
export const upscaleChoices=Object.entries(upscaleModes).map(([key,{label,ratio}])=>
  [key,key==='off'?label:`${label} · ${Math.round(100/ratio)}%`]);

export const defaultPreferences = Object.freeze({
  graphics: 'auto', scale: 0, upscale:'off', temporalTrial:false, temporalEngine:'pmndrs', temporalHigh:false, fps: 0, shadow: 'auto', effects: true, lighting: 'auto',
  sky: 'auto', shafts: 'auto', sun: 'golden',
  skyPanorama:'auto', volumetricClouds:'auto', volumetricFog:'auto', bloom:'auto',
  ambientOcclusion: 'auto', globalIllumination:'auto', giStrength:1, materialDetail: 'auto',
  refraction:'auto', timeOfDay:'day', nightInterface:false, boatLights:true,
  edgeAA:'auto', waterCaustics:'auto', softReflections:'auto',
  colorGrade:'agx', waterClarity:'coastal', seaMist:'auto',
  physicsHz: 60, maxSteps: 24, speed: 1, waterModel: 'standard', oceanModel: 'classic',
  seaFetch: 12000, seaDepth: 100, waterEffects: 'auto',
});

const key = 'haisi-settings-v1';
const presetOverrides=['scale','fps','shadow','effects','waterEffects','upscale','temporalTrial','temporalEngine','temporalHigh',
  'lighting','refraction','sky','shafts','skyPanorama','volumetricClouds','volumetricFog','bloom',
  'ambientOcclusion','globalIllumination','giStrength','materialDetail','edgeAA','waterCaustics','softReflections','colorGrade','waterClarity','seaMist'];

export function applyGraphicsPreset(settings,graphics){
  return normalizePreferences({...settings,...Object.fromEntries(presetOverrides.map(name=>[name,defaultPreferences[name]])),graphics});
}

export function normalizePreferences(input = {}) {
  input ??= {};
  const result = { ...defaultPreferences };
  if (Object.hasOwn(graphicsPresets, input.graphics) || input.graphics === 'auto') result.graphics = input.graphics;
  if(Object.hasOwn(upscaleModes,input.upscale))result.upscale=input.upscale;
  for (const [name, values] of Object.entries({
    temporalEngine:['pmndrs','fsr2','fsr3'],
    scale: [0,.5,.75,1,1.25,1.65,2], fps: [0,30,60,120], shadow: ['auto','off','low','high'],
    lighting: ['auto','standard','optical'], sky: ['auto','basic','atmosphere'],
    refraction:['auto','off','on'],timeOfDay:['day','night-sea','night'],
    edgeAA:['auto','off','on'],waterCaustics:['auto','off','on'],softReflections:['auto','off','on'],
    colorGrade:['agx','neutral','aces'],waterClarity:['coastal','clear','deep'],seaMist:['auto','off','on'],
    globalIllumination:['auto','off','standard','high','cinematic'],giStrength:[.5,1,1.5,2],
    shafts: ['auto','off','on'], sun: ['golden','morning','day','noon'],
    skyPanorama:['auto','off','on'],volumetricClouds:['auto','off','standard','high'],
    volumetricFog:['auto','off','on'],bloom:['auto','off','on'],
    ambientOcclusion: ['auto','off','standard','high'], materialDetail: ['auto','basic','hd','relief'],
    physicsHz: [30,60,120], maxSteps: [6,12,24], speed: [.5,1,2,4],
    waterModel: ['standard','fine'], oceanModel: ['classic','spectrum'],
    waterEffects: ['auto','low','standard','high','ultra'],
    seaFetch: [3000,12000,50000,120000], seaDepth: [8,30,100,300,1000],
  })) {
    if (values.includes(input[name])) result[name] = input[name];
  }
  if(input.globalIllumination===undefined&&typeof input.diffuseBounce==='boolean')
    result.globalIllumination=input.diffuseBounce?'standard':'off';
  for(const name of ['effects','temporalHigh','temporalTrial','nightInterface','boatLights'])
    if(typeof input[name]==='boolean')result[name]=input[name];
  return result;
}

export function loadPreferences() {
  try { return normalizePreferences(JSON.parse(localStorage.getItem(key))); }
  catch { return { ...defaultPreferences }; }
}

export function storePreferences(settings) {
  try { localStorage.setItem(key, JSON.stringify(settings)); } catch { /* Storage may be disabled. */ }
}

export function wavePreferences({waterModel,oceanModel,seaFetch,seaDepth}) {
  return {waterModel,oceanModel,seaFetch,seaDepth};
}

export function isNightScene(settings,seafaring){
  return settings.timeOfDay==='night'||(settings.timeOfDay==='night-sea'&&seafaring);
}

export function nextRenderTime(timestamp, deadline, fps) {
  if(deadline!==undefined&&timestamp+1<deadline)return null;
  const interval=1000/fps;
  if(deadline===undefined)return timestamp+interval;
  // Keep the deadline phase so normal refresh jitter does not accumulate.
  return deadline+interval*(1+Math.max(0,Math.floor((timestamp+1-deadline)/interval)));
}

export function effectiveGraphics(settings, mobile) {
  const level = settings.graphics === 'auto' ? (mobile ? 'standard' : 'high') : settings.graphics;
  const preset = graphicsPresets[level];
  const water = waterPresets[settings.waterEffects] ?? waterPresets[level];
  const manualShadows = { off: 0, low: 1024, high: 2048 };
  const rich = preset.shadows >= 2048 && settings.effects;
  const ultra = level==='ultra';
  const optics=settings.lighting==='optical'||(settings.lighting==='auto'&&ultra&&settings.effects);
  const refraction=settings.refraction==='on'||(settings.refraction!=='off'&&(optics||(rich&&!mobile)));
  const gi=settings.globalIllumination??'auto';
  const ambientOcclusion = settings.ambientOcclusion ?? 'auto';
  const materialDetail = settings.materialDetail ?? 'auto';
  return {
    ...preset,
    level,
    seaMist:settings.seaMist==='on'||(settings.seaMist!=='off'&&rich),
    water,
    scale: settings.scale || preset.scale,
    upscaleRatio:upscaleModes[settings.upscale]?.ratio??1,
    fps: settings.fps || preset.fps,
    shadows: manualShadows[settings.shadow] ?? preset.shadows,
    effects: settings.effects,
    temporalHigh: Boolean(settings.temporalHigh),
    optics,
    refraction,
    edgeAA:settings.edgeAA==='on'||(settings.edgeAA!=='off'&&rich),
    waterCaustics:refraction&&(settings.waterCaustics==='on'||(settings.waterCaustics!=='off'&&ultra&&settings.effects)),
    softReflections:optics&&(settings.softReflections==='on'||(settings.softReflections!=='off'&&ultra&&settings.effects)),
    atmosphere: settings.sky === 'atmosphere' || (settings.sky === 'auto' && preset.shadows >= 2048),
    shafts: settings.shafts === 'on' || (settings.shafts === 'auto' && rich && (!mobile || ultra)),
    panorama:settings.skyPanorama==='on'||(settings.skyPanorama==='auto'&&rich),
    clouds:settings.volumetricClouds==='high'?2:settings.volumetricClouds==='standard'?1:
      settings.volumetricClouds==='auto'&&rich&&(!mobile||ultra)?(ultra?2:1):0,
    fog:settings.volumetricFog==='on'||(settings.volumetricFog==='auto'&&rich&&!mobile),
    bloom:settings.bloom==='on'||(settings.bloom==='auto'&&rich&&(!mobile||ultra)),
    globalIllumination:gi==='auto'?(ultra&&settings.effects?'cinematic':'off'):gi,
    giStrength:settings.giStrength??1,
    ambientOcclusion: ambientOcclusion !== 'auto' ? ambientOcclusion :
      rich ? (ultra ? 'high' : 'standard') : 'off',
    materialDetail: materialDetail !== 'auto' ? materialDetail :
      rich ? (ultra ? 'relief' : 'hd') : 'basic',
  };
}
