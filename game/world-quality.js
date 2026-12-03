import { effectiveGraphics, isNightScene } from './preferences.js';
import { setSunlight } from './sunlight.js';
import {marineEnvironment,toneMappings} from './scene-color.js';
import {setSkyPanorama} from './sky-panorama.js';

export function applyWorldQuality(world, settings, mobile = world.mobileGraphics ?? world.touchMode) {
  world.qualitySettings = settings;
  world.mobileGraphics = mobile;
  const graphics = effectiveGraphics(settings, mobile);
  const {renderer, sun} = world;
  if(world.graphics?.fps!==graphics.fps)world.renderAt=undefined;
  const night=isNightScene(settings,Boolean(world.trial&&!world.temporalComparison));
  if(night){graphics.clouds=0;graphics.fog=false;graphics.panorama=false;}
  const atSea=Boolean(world.trial||world.isNavigation);
  const nightAtSea=night&&atSea&&graphics.level!=='low'&&settings.effects;
  graphics.localSeaMist=atSea&&(graphics.seaMist||nightAtSea&&settings.seaMist==='auto');
  if(nightAtSea&&settings.shafts==='auto')graphics.shafts=true;
  world.graphics = graphics;
  renderer.toneMapping=toneMappings[settings.colorGrade]??toneMappings.agx;
  world.scene.environment=graphics.materialDetail==='basic'?null:marineEnvironment(night);
  world.scene.environmentIntensity=night?.8:.54;
  world.temporalTrialEnabled=settings.temporalTrial&&settings.upscale!=='off'&&(settings.upscale!=='nativeAA'||settings.temporalEngine!=='pmndrs');
  sun.castShadow = renderer.shadowMap.enabled = graphics.shadows > 0;
  const shadow = Math.max(512, Math.min(graphics.shadows, renderer.capabilities.maxTextureSize));
  if (shadow !== sun.shadow.mapSize.x) {
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    sun.shadow.mapSize.set(shadow, shadow);
  }
  world.ambientOcclusion.configure(graphics.ambientOcclusion,graphics.globalIllumination,graphics.giStrength);
  world.water.setQuality(graphics);
  setSkyPanorama(world.water.shared,graphics.panorama);
  if(world.buildSite?.sky?.material.uniforms.skyPanorama)setSkyPanorama(world.buildSite.sky.material.uniforms,graphics.panorama);
  setSunlight(world,settings,graphics);
  world.materialQuality.refresh();
  world.resize();
}
