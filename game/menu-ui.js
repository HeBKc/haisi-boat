import { lessons, lessonProgress } from './lessons.js';
import { applyGraphicsPreset, defaultPreferences, normalizePreferences, upscaleChoices } from './preferences.js';
import { probeTemporalGraphics, verifyTemporalEngine } from './graphics-capabilities.js';
import {modules} from './module-catalog.js';
import {trialDepths} from './trial-setup.js';

const field = (name, title, choices) => `<label class="setting-row"><span>${title}</span><select name="${name}">${choices.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>`;
const onOff=[['auto','跟随画质'],['off','关闭'],['on','开启']];

export function installGameMenu(api) {
  const menu = document.createElement('dialog');
  menu.className = 'game-menu';
  menu.setAttribute('aria-labelledby','game-menu-title');
  document.body.append(menu);
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'game-menu-open';
  button.textContent = '菜单';
  button.setAttribute('aria-label','打开游戏菜单');
  document.querySelector('.topbar').append(button);
  button.onclick = () => open();
  let tab = 'home';
  let available;
  let temporalCapabilities;
  const pending=new Set();
  document.addEventListener('haisi-render-capabilities',()=>{
    menu.querySelector('form')?.dispatchEvent(new Event('haisi-capabilities'));
  });

  function settingsContent() {
    return `<form class="game-settings">
      <section><h3>画面</h3>
        ${field('waterEffects','水面特效',[['auto','跟随画质'],['low','流畅 · 轻量波纹'],['standard','标准 · 水线泡沫'],['high','高 · 多尺度波纹与飞沫'],['ultra','极致 · 精细波纹与飞沫']])}
        ${field('graphics','画质预设',[['auto','自动'],['low','流畅'],['standard','标准'],['high','高'],['ultra','极致']])}
        <button type="button" data-reapply-preset>重新应用所选预设</button>
        <p>画质即时应用。切换时域算法或档位时会短暂准备画面，无须重启。应用预设会覆盖手动画质设置。</p>
        ${field('scale','输出分辨率',[['0','跟随画质'],['0.5','50%'],['0.75','75%'],['1','100%'],['1.25','125%'],['1.65','165%'],['2','200%']])}
        ${field('upscale','超分辨率档位',upscaleChoices)}
        <p data-upscale-help>百分比为三维场景相对输出的单边渲染比例。菜单文字保持原有清晰度。</p>
        <label class="setting-row"><span>时域超分（WebGPU 试航）</span><input name="temporalTrial" type="checkbox"></label>
        ${field('temporalEngine','时域算法',[['pmndrs','兼容 · pmndrs'],['fsr2','FSR 2 · WGSL 移植'],['fsr3','FSR 3.1.4 · WGSL 移植']])}
        <label class="setting-row"><span>WebGPU 高画质海试</span><input name="temporalHigh" type="checkbox"></label>
        <p>高画质加入船体与岸物倒影，以及按距离和高度变化的海雾。默认关闭。</p>
        <p data-temporal-help>自由海试支持三种时域算法，沿用上方档位。其他场景、剖面和教学对照使用 WebGL。</p>
        ${field('fps','渲染帧率上限',[['0','跟随预设'],['30','30 帧'],['60','60 帧'],['120','120 帧']])}
        <details class="setting-details"><summary>光照与材质</summary>
        ${field('colorGrade','色调映射',[['agx','AgX · 柔和高光'],['neutral','PBR Neutral · 保留色相'],['aces','ACES · 电影对比']])}
        ${field('shadow','阴影',[['auto','跟随预设'],['off','关闭'],['low','1024'],['high','2048']])}
        ${field('ambientOcclusion','环境光遮蔽（SSAO）',[['auto','跟随预设'],['off','关闭'],['standard','标准'],['high','精细']])}
        ${field('globalIllumination','全局光照（WebGL）',[['auto','跟随画质'],['off','关闭'],['standard','标准'],['high','精细'],['cinematic','极致']])}
        ${field('giStrength','间接光强度',[['0.5','50%'],['1','100%'],['1.5','150%'],['2','200%']])}
        ${field('materialDetail','表面材质',[['auto','跟随预设'],['basic','基础'],['hd','高清 + 法线'],['relief','高清 + 法线 + 视差']])}
        <p>SSAO 加深结构相接处的环境阴影。视差在近距离改变木纹的可见深度。</p>
        ${field('lighting','水面光线渲染',[['auto','跟随预设'],['standard','标准'],['optical','屏幕空间追踪']])}
        ${field('refraction','水下折射',[['auto','跟随预设'],['off','关闭'],['on','开启']])}
        ${field('waterClarity','海水透光',[['coastal','近海 · 青绿'],['clear','清澈 · 蓝绿'],['deep','深海 · 深蓝']])}
        ${field('seaMist','局部海雾',onOff)}
        ${field('waterCaustics','浅水焦散（WebGL）',onOff)}
        ${field('softReflections','柔化水面倒影（WebGL）',onOff)}
        ${field('edgeAA','边缘抗锯齿（WebGL）',onOff)}
        ${field('sky','天空光照',[['auto','跟随预设'],['atmosphere','大气散射'],['basic','简洁天空']])}
        ${field('sun','太阳高度',[['golden','金色斜阳 · 11°'],['morning','晨光 · 25°'],['day','日间 · 48°'],['noon','正午 · 68°']])}
        ${field('skyPanorama','实拍 HDR 天空',[['auto','跟随预设'],['off','关闭'],['on','开启']])}
        ${field('volumetricClouds','体积云',[['auto','跟随预设'],['off','关闭'],['standard','标准'],['high','精细']])}
        ${field('volumetricFog','体积雾',[['auto','跟随预设'],['off','关闭'],['on','开启']])}
        ${field('bloom','高光泛光',[['auto','跟随预设'],['off','关闭'],['on','开启']])}
        ${field('shafts','日月光束',[['auto','跟随预设'],['on','开启'],['off','关闭']])}
        <label class="setting-row"><span>海面与材质特效</span><input name="effects" type="checkbox"></label>
        </details>
        <details class="setting-details"><summary>昼夜与船灯</summary>
        ${field('timeOfDay','场景光照',[['day','白天'],['night-sea','夜间行船'],['night','全场景夜景']])}
        <label class="setting-row"><span>界面夜间模式</span><input name="nightInterface" type="checkbox"></label>
        <label class="setting-row"><span>启用船灯</span><input name="boatLights" type="checkbox"></label>
        </details>
      </section>
      <section><h3>模拟</h3>
        ${field('oceanModel','海浪模型',[['classic','常规'],['spectrum','JONSWAP · FFT']])}
        <div data-fft-settings hidden>
          ${field('seaFetch','FFT 风区长度',[['3000','3 km · 港外'],['12000','12 km · 近海'],['50000','50 km · 海湾'],['120000','120 km · 开阔海域']])}
        </div>
        ${field('seaDepth','下次启航水深',trialDepths)}
        ${field('waterModel','水物理',[['standard','标准'],['fine','精细']])}
        <p>FFT 由风速、风向、风区长度与本次水深生成海浪，手动浪幅不可用。海浪模型和水物理即时应用于自由海试；水深在下次启航时采用。教学对照使用固定海况。</p>
        <details class="setting-details"><summary>计算频率与试航速度</summary>
        ${field('physicsHz','物理计算频率',[['30','30 次／模拟秒'],['60','60 次／模拟秒'],['120','120 次／模拟秒']])}
        ${field('maxSteps','每帧最多补算步数',[['6','6 步'],['12','12 步'],['24','24 步']])}
        ${field('speed','默认试航速度',[['0.5','0.5×'],['1','1×'],['2','2×'],['4','4×']])}
        <p>下次自由试航时采用。设备来不及补算时，模拟时间可能慢于现实时间。</p></details>
        <button type="button" data-menu-action="reset">恢复默认值</button>
      </section></form>`;
  }

  function homeContent() {
    const done = lessonProgress();
    return `<div class="game-menu-intro"><div class="menu-hero-copy">
      <p class="menu-port">泉州 · 刺桐港</p><h2 id="game-menu-title">海丝造船坊</h2>
      <p>逐板造船，检查船壳，出海试航。</p>
      <div class="game-menu-actions"><button class="menu-primary" type="button" data-menu-action="resume">${api.inTrial?.() ? '返回试航' : api.lesson ? '继续当前任务' : '进入自由船坞'}</button>
      ${api.lesson ? '<a href="./?play=1">返回自由船坞</a>' : '<button type="button" data-menu-action="blueprints">打开蓝图库</button>'}</div></div></div>
      <a class="navigation-entry" href="./navigation.html"><strong>海丝航海 · 看图寻港 ↗</strong><span>用海图、罗盘与航海日志，驶向视距外的港口。</span></a>
      <a class="navigation-entry" href="./cargo.html"><strong>泰兴号 · 海丝货物馆 ↗</strong><span>旋转观察青花碗、盘、茶碗、单色釉碟和带盖盒，了解货物背后的贸易。</span></a>
      <a class="navigation-entry" href="./harbor.html"><strong>刺桐港 · 造船工具与器械 ↗</strong><span>走进独立船场，观察放样、开料、接合、艌缝与吊装工具。</span></a>
      <a class="navigation-entry" href="./home.html"><strong>学习中心 · 查看全部内容 ↗</strong><span>查找模块、最近打开与学习进度。</span></a>
      <details class="menu-workbenches"><summary>建造工作台与试验记录</summary><div class="workbench-links">${modules.filter(item=>['build','research'].includes(item.group)).map(item=>`<a href="${item.href}"><b>${item.title}</b><span>${item.summary}</span></a>`).join('')}</div></details>
      <div class="menu-lessons"><h3>造船教学 <span>${done.length} / ${lessons.length}</span></h3>
        ${lessons.map(chapter => `<a href="?lesson=${chapter.id}" class="menu-lesson-card">
          <img src="./game/art/lesson-${chapter.id}.webp" alt="" width="480" height="320">
          <div class="menu-lesson-copy"><span>${chapter.topic}${done.includes(chapter.id) ? ' · 已完成' : ''}</span><strong>${chapter.title}</strong><p>${chapter.summary}</p></div>
        </a>`).join('')}
      </div><details class="menu-credits"><summary>第三方组件许可</summary>
       <p><a href="./vendor/THREE-LICENSE.txt" target="_blank" rel="noopener noreferrer">Three.js</a>
       · <a href="./vendor/CANNON-LICENSE.txt" target="_blank" rel="noopener noreferrer">cannon-es</a>
       · <a href="./vendor/FSR1-LICENSE.txt" target="_blank" rel="noopener noreferrer">FSR 1</a>
       · <a href="./vendor/webgpu/PMNDRS-LICENSE.txt" target="_blank" rel="noopener noreferrer">pmndrs/upscaler</a>
       · <a href="./vendor/webgpu/fidelity/LICENSE.txt" target="_blank" rel="noopener noreferrer">sp-fidelity</a></p>
      </details>`;
  }

  function render() {
    menu.dataset.page=tab;
    menu.innerHTML = `<div class="game-menu-tabs"><button type="button" data-menu-tab="home" aria-pressed="${tab === 'home'}">主菜单</button>
      <button type="button" data-menu-tab="settings" aria-pressed="${tab === 'settings'}">设置</button><button type="button" data-menu-action="resume" class="menu-close" aria-label="关闭菜单">×</button></div>
      ${tab === 'home' ? homeContent() : `<h2 id="game-menu-title">画面与模拟</h2>${settingsContent()}`}`;
    const form = menu.querySelector('form');
    if (!form) return;
    const fftSettings=form.querySelector('[data-fft-settings]');
    const syncFields=()=>{
      for (const [name, value] of Object.entries(api.settings())) {
        const input = form.elements.namedItem(name);
        if (!input) continue;
        if (input.type === 'checkbox') input.checked = value;
        else input.value = String(value);
      }
    };
    syncFields();
    const temporalHelp=form.querySelector('[data-temporal-help]');
    const temporalDescription=temporalHelp.textContent;
    const updateUpscaleStatus=()=>{
      const supported=api.upscaleSupported();
      const {upscale,temporalTrial,temporalEngine,temporalHigh,globalIllumination,giStrength}=form.elements;
      const usable=engine=>available?.[engine]&&!api.temporalFailed(engine);
      const webgpu=['pmndrs','fsr2','fsr3'].some(usable);
      const wanted=temporalTrial.checked;
      const native=upscale.querySelector('option[value=nativeAA]');
      native.disabled=!usable(temporalEngine.value)||temporalEngine.value==='pmndrs'||!wanted;
      native.textContent=(native.disabled?'⊘ ':'')+'原生时域抗锯齿 · 100%';
      upscale.disabled=!supported&&!(webgpu&&wanted);
      temporalTrial.disabled=!webgpu;
      temporalEngine.disabled=!webgpu||!wanted;
      for(const option of temporalEngine.options){
        option.dataset.label??=option.textContent;
        option.disabled=!usable(option.value);
        option.textContent=(pending.has(option.value)?'… ':option.disabled?'⊘ ':'')+option.dataset.label;
      }
      temporalHigh.disabled=temporalEngine.disabled||upscale.value==='off';
      const activeGPU=api.usesTemporalGraphics();
      const relief=form.elements.materialDetail.querySelector('option[value=relief]');
      relief.disabled=activeGPU;
      relief.textContent=activeGPU?'⊘ 视差需要 WebGL（当前使用高清 + 法线）':'高清 + 法线 + 视差';
      globalIllumination.disabled=activeGPU;
      giStrength.disabled=activeGPU||globalIllumination.value==='off';
      const atNight=form.elements.timeOfDay.value==='night'||
        (form.elements.timeOfDay.value==='night-sea'&&api.inTrial());
      form.elements.sun.disabled=atNight;
      form.elements.sky.disabled=activeGPU;
      form.elements.sky.closest('.setting-row').title=activeGPU?'WebGPU 海试使用内建海天光照':'';
      for(const name of ['skyPanorama','volumetricClouds','volumetricFog']){
        const input=form.elements[name];
        input.disabled=atNight||activeGPU||(!supported&&name!=='skyPanorama');
        input.closest('.setting-row').title=input.disabled?
          (activeGPU?'当前试航使用 WebGPU':atNight?'白天模式可选':'需要浮点颜色缓冲'):'';
      }
      form.elements.ambientOcclusion.disabled=activeGPU;
      form.elements.bloom.disabled=activeGPU||!supported;
      form.elements.seaMist.disabled=!activeGPU&&!supported;
      form.elements.seaMist.closest('.setting-row').title=form.elements.seaMist.disabled?'需要浮点颜色缓冲':'自由海试和看图寻港中可见';
      const graphics=api.graphics();
      form.elements.edgeAA.disabled=activeGPU||!supported;
      form.elements.waterCaustics.disabled=activeGPU||atNight||!graphics.refraction;
      form.elements.softReflections.disabled=activeGPU||!graphics.optics;
      for(const input of [temporalTrial,temporalHigh]){
        const row=input.closest('.setting-row');
        let marker=row.querySelector('.setting-blocked');
        if(!marker){
          marker=document.createElement('span');
          marker.className='setting-blocked';
          const box=document.createElement('span');
          box.className='setting-checkbox';
          input.before(box);
          box.append(input,marker);
          marker.setAttribute('aria-hidden','true');
          marker.textContent='⊘';
        }
        const reason=input===temporalTrial?(available?'当前设备未提供可用的 WebGPU':'正在检测 WebGPU'):
          !webgpu?'当前设备未提供可用的 WebGPU':!wanted?'请先开启 WebGPU 时域超分':'请选择超分辨率档位';
        marker.hidden=!input.disabled;
        row.title=input.disabled?reason:'';
        if(input.disabled)input.setAttribute('aria-description',reason);
        else input.removeAttribute('aria-description');
      }
      for(const [name,reason] of [['edgeAA',activeGPU?'当前试航使用 WebGPU':'需要浮点颜色缓冲'],
        ['waterCaustics',activeGPU?'当前试航使用 WebGPU':atNight?'需要日光':'请先开启水下折射'],
        ['softReflections',activeGPU?'当前试航使用 WebGPU':'请先开启屏幕空间追踪']]){
        const input=form.elements[name];
        input.closest('.setting-row').title=input.disabled?reason:'';
      }
      temporalHelp.textContent=api.temporalStatus()||
        (pending.size?'正在运行 FSR GPU 试算。通过后即可选择，无须重启。':
          available?webgpu?temporalDescription:
            globalThis.isSecureContext?'浏览器未提供可用的 WebGPU 适配器。':'WebGPU 需要 HTTPS 或 localhost。':
            '正在检测 WebGPU 和 FSR 能力…');
      form.querySelector('[data-upscale-help]').textContent=upscale.value==='nativeAA'?
        '原生抗锯齿使用 100% 输入。FSR 初始化失败时使用 WebGL 原生分辨率。':
        supported?'WebGL 使用 FSR 1。百分比为场景相对输出的单边渲染比例。':webgpu?'自由海试开启 WebGPU 后可选超分档位。':'当前图形设备使用原始分辨率。';
    };
    temporalCapabilities??=probeTemporalGraphics().then(result=>{
      available={pmndrs:result.pmndrs,fsr2:false,fsr3:false};
      for(const engine of ['fsr2','fsr3'])if(result[engine]){
        pending.add(engine);
        verifyTemporalEngine(engine).then(ok=>{
          pending.delete(engine);
          available[engine]=ok;
          menu.querySelector('form')?.dispatchEvent(new Event('haisi-capabilities'));
        });
      }
    });
    form.addEventListener('haisi-capabilities',updateUpscaleStatus);
    updateUpscaleStatus();
    temporalCapabilities.then(()=>{if(form.isConnected)updateUpscaleStatus();});
    const apply=next=>{
      api.apply(next);
      syncFields();
      fftSettings.hidden=next.oceanModel!=='spectrum';
      updateUpscaleStatus();
    };
    form.querySelector('[data-reapply-preset]').onclick=()=>apply(applyGraphicsPreset(api.settings(),form.elements.graphics.value));
    fftSettings.hidden=api.settings().oceanModel!=='spectrum';
    form.onchange = ({target}) => {
      if(!target.name||target.disabled)return;
      const previous = api.settings();
      const value = target.type === 'checkbox' ? target.checked : typeof previous[target.name] === 'number' ? Number(target.value) : target.value;
      if(target instanceof HTMLSelectElement&&target.selectedOptions[0]?.disabled){syncFields();return;}
      const options={...previous,[target.name]:value};
      if(target.name==='temporalTrial'&&value){
        if(options.upscale==='off')options.upscale='balanced';
        const activeOption=Array.from(form.elements.temporalEngine.options).find(option=>option.value===options.temporalEngine);
        if(activeOption?.disabled){
          const alternative=Array.from(form.elements.temporalEngine.options).find(option=>!option.disabled);
          if(alternative)options.temporalEngine=alternative.value;
        }
      }
      if(options.upscale==='nativeAA'&&(!options.temporalTrial||options.temporalEngine==='pmndrs'))options.upscale='off';
      apply(target.name==='graphics'?applyGraphicsPreset(previous,value):normalizePreferences(options));
    };
  }
  function open() {
    tab = 'home';
    render();
    api.beforeOpen();
    menu.showModal();
  }
  menu.addEventListener('close',()=>api.afterClose?.());
  menu.addEventListener('click', event => {
    const page = event.target.closest('[data-menu-tab]');
    if (page) {
      tab = page.dataset.menuTab;
      render();
      menu.querySelector(`[data-menu-tab="${tab}"]`).focus();
      return;
    }
    const action = event.target.closest('[data-menu-action]')?.dataset.menuAction;
    if (action === 'reset') {
      api.apply({ ...defaultPreferences });
      render();
      menu.querySelector('[data-menu-action="reset"]').focus();
    }
    if (action === 'resume') menu.close();
    if (action === 'blueprints') { menu.close(); api.blueprints(); }
  });
  return { open };
}
