import { fork, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const checking = process.argv.includes('--check');
const compatible = process.argv.includes('--compatible');
const openChrome = compatible || process.argv.includes('--webgpu');
const port = 47861;
const cwd = new URL('.', import.meta.url);
const build = '0.13-webgpu-relaunch-fft';
const host = '127.0.0.1';
const address = port => `http://${host}:${port}/`;
const localAppData = process.env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local');

function findChrome() {
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], localAppData].filter(Boolean);
  for (const root of roots) {
    const executable = path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe');
    if (existsSync(executable)) return executable;
  }
  throw new Error('此启动入口需要 Chrome。也可以双击 launch.bat 使用系统默认浏览器。');
}

async function request(url, path) {
  return fetch(new URL(path, url), {signal: AbortSignal.timeout(1500)});
}

async function existingVersion(url) {
  try {
    const response = await request(url, '__shipyard');
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

function open(url) {
  const executable = openChrome ? chromePath : 'rundll32.exe';
  const args = compatible ? ['--use-angle=gl',
    `--user-data-dir=${path.join(localAppData, 'Haisi-Shipwright', 'CompatibilityProfile')}`,
    '--no-first-run', url] : openChrome ? [url] : ['url.dll,FileProtocolHandler', url];
  const browser = spawn(executable, args, {windowsHide: true, stdio: 'ignore'});
  browser.on('error', error => console.error('无法打开浏览器。', error.message, url));
  browser.on('exit', code => {if (code) console.error('浏览器退出，返回代码', code, url);});
  browser.unref();
}

function waitForPort(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timed out.')), 8000);
    child.once('message', message => {clearTimeout(timer); resolve(message.port);});
    child.once('error', error => {clearTimeout(timer); reject(error);});
    child.once('exit', () => {clearTimeout(timer); reject(new Error('Close the previous shipyard window or free port 47861, then try again.'));});
  });
}

async function verify(url) {
  const resources = [
    ['/', 'text/html', '海丝造船坊'],
    ['home.html', 'text/html', '学习中心'],
    ['game/module-catalog.js', 'text/javascript', 'moduleGroups'],
    ['game/home.js', 'text/javascript', 'renderRecent'],
    ['game/lesson-progress.js', 'text/javascript', 'lessonProgress'],
    ['harbor.html', 'text/html', '刺桐港'],
    ['game/harbor.js', 'text/javascript', 'harbor'],
    ['game/citong-evidence.js', 'text/javascript', 'citongEvidence'],
    ['game/citong-atmosphere.js', 'text/javascript', 'applyRiverMist'],
    ['game/citong-build-site.js', 'text/javascript', 'makeCitongBuildSite'],
    ['game/citong-water.js', 'text/javascript', 'buildCitongWater'],
    ['game/citong-shore.js', 'text/javascript', 'makeShoreMap'],
    ['game/citong-lighting.js', 'text/javascript', 'shadowFraming'],
    ['game/citong-materials.js', 'text/javascript', 'applyTimberFinish'],
    ['game/citong-craftsmen.js', 'text/javascript', 'buildCraftsmen'],
    ['game/citong-imported-assets.js', 'text/javascript', 'loadCitongAssets'],
    ['game/citong-pitsaw.js', 'text/javascript', 'buildPitSaw'],
    ['game/citong-forge.js', 'text/javascript', 'buildForge'],
    ['game/citong-fleet.js', 'text/javascript', 'anchoredBoat'],
    ['game/citong-yard-ground.js', 'text/javascript', 'makeYardGroundMap'],
    ['game/citong-hemp.js', 'text/javascript', 'hempLine'],
    ['game/citong-hulls.js', 'text/javascript', 'buildPlanking'],
    ['game/citong-drydock.js', 'text/javascript', 'retainedWaterSurface'],
    ['game/citong-timber-yard.js', 'text/javascript', 'buildTimberYard'],
    ['game/citong-vegetation.js', 'text/javascript', 'buildBankPlants'],
    ['game/citong-relief-data.js', 'text/javascript', 'citongRelief'],
    ...['forge-smith','sawyer-upper','sawyer-lower','timber-carrier-front','timber-carrier-rear',
      'caulker','layout-worker','bellows-worker','yard-shrine','tool-winch','ceramic-ewer','ceramic-bowl','ceramic-plate']
      .map(name=>[`game/art/citong/${name}.glb`,'model/gltf-binary','glTF']),
    ['vendor/Reflector.js', 'text/javascript', 'class Reflector'],
    ['game/harbor-scene.js', 'text/javascript', 'harborTools'],
    ['game/terrain-worker.js', 'text/javascript', 'Terrarium'],
    ['game/terrain-height.js', 'text/javascript', 'displayTerrainHeight'],
    ['game/art/terrain/manifest.json', 'application/json', 'Terrarium'],
    ['game/art/terrain/14-13595-7025.webp', 'image/webp', 'WEBP'],
    ['cargo.html', 'text/html', '海丝货物馆'],
    ['game/cargo.js', 'text/javascript', 'cargoItems'],
    ['game/cargo-data.js', 'text/javascript', 'cargoSources'],
    ['game/cargo.css', 'text/css', '.stage'],
    ['navigation.html', 'text/html', '海丝航海'],
    ['game/navigation.js', 'text/javascript', 'NavigationVoyage'],
    ['game/navigation-model.js', 'text/javascript', 'NavigationVoyage'],
    ['game/navigation-environment.js', 'text/javascript', 'NavigationDepth'],
    ['game/navigation-chart.js', 'text/javascript', 'drawChartCoast'],
    ['game/art/navigation-coast.json', 'application/json', 'rings'],
    ['game/navigation.css', 'text/css', '.chart-panel'],
    ['game/scene-color.js', 'text/javascript', 'toneMappings'],
    ['game/lighthouse.js', 'text/javascript', 'class Lighthouse'],
    ['game/app.js', 'text/javascript', 'import '],
    ['game/trial-setup.js', 'text/javascript', 'showTrialSetup'],
    ['game/spectral-ocean.js', 'text/javascript', 'significantWaveHeight'],
    ['game/art/OCEAN-MODEL.txt', 'text/plain', 'r44'],
    ['game/lesson-ui.js', 'text/javascript', 'installLessonUI'],
    ['game/historical-loader.js', 'text/javascript', 'self.onmessage'],
    ['game/historical-trials.js', 'text/javascript', 'historicalTrials'],
    ['game/project-storage.js', 'text/javascript', 'openProjectStorage'],
    ['game/preflight-ui.js', 'text/javascript', 'openingWaterline'],
    ['game/dock-scene.js', 'text/javascript', 'buildDock'],
    ['game/wood-texture.js', 'text/javascript', 'woodTexture'],
    ['game/style.css', 'text/css', '{'],
    ['game/shipyard-ui.css', 'text/css', '.game-menu-intro'],
    ['game/workbench-controls.js', 'text/javascript', 'installWorkbenchControls'],
    ['game/ambient-occlusion.js', 'text/javascript', 'AmbientOcclusion'],
    ['game/material-quality.js', 'text/javascript', 'MaterialQuality'],
    ['game/water-shaders.js', 'text/javascript', 'fieldPixel'],
    ['game/water-spray.js', 'text/javascript', 'WaterSpray'],
    ['examples/interior-fitted-nanfeng.json', 'application/json', 'haisi-sandbox'],
    ...['harbor','lesson-bulkhead','lesson-seam','lesson-flood','lesson-wando']
      .map(name=>[`game/art/${name}.webp`,'image/webp','WEBP']),
    ...['timber','canvas'].flatMap(material=>['base','normal','surface']
      .map(map=>[`game/art/materials/${material}-${map}.webp`,'image/webp','WEBP'])),
    ...['timber','silt','iron'].flatMap(material=>['base','normal','surface']
      .map(map=>[`game/art/materials/citong-${material}-${map}.webp`,'image/webp','WEBP'])),
    ['vendor/three.module.min.js', 'text/javascript', 'export'],
    ['vendor/THREE-LICENSE.txt', 'text/plain', 'The MIT License'],
    ['vendor/CANNON-LICENSE.txt', 'text/plain', 'Copyright'],
    ['research/index.html', 'text/html', '<html'],
    ['examples/loft-nanfeng.json', 'application/json', '{'],
  ];
  for (const [path, type, expected] of resources) {
    const response = await request(url, path);
    if (!response.ok || !response.headers.get('content-type')?.startsWith(type) ||
        !(await response.text()).includes(expected)) {
      throw new Error(`Invalid packaged resource: ${path}`);
    }
  }
  const wasm = await request(url, 'vendor/webgpu/fidelity/haisi_fidelity_bg.wasm');
  const signature = Buffer.from(await wasm.arrayBuffer()).subarray(0,4);
  if (!wasm.ok || wasm.headers.get('content-type') !== 'application/wasm' ||
      !signature.equals(Buffer.from([0,97,115,109]))) {
    throw new Error('Invalid FidelityFX WASM resource.');
  }
  const oldHarborRoute = await request(url, '?harbor=1');
  if (new URL(oldHarborRoute.url).pathname !== '/harbor.html' || !oldHarborRoute.ok) {
    throw new Error('Legacy harbor link does not open the standalone exhibit.');
  }
  if ((await request(url, 'runtime/node.exe')).status !== 404) {
    throw new Error('Runtime is exposed by the local server.');
  }
  const {historicalBoats} = await import('./game/historical-boats.js');
  const {historicalTrials} = await import('./game/historical-trials.js');
  const shipIds = new Set(historicalBoats.map(ship => ship.id));
  if (shipIds.size !== historicalBoats.length ||
      shipIds.size !== Object.keys(historicalTrials.rows).length) {
    throw new Error('Packaged historical fleet and trial records do not match.');
  }
  for (const ship of historicalBoats) {
    const row = historicalTrials.rows[ship.id];
    const runs = row?.runs;
    if (!ship.evidence || !ship.modelNote || !ship.source ||
        Object.keys(historicalTrials.conditions).some(condition => !runs?.[condition])) {
      throw new Error(`Incomplete historical blueprint record: ${ship.id}`);
    }
    if (row.truncated || row.penetrations !== 0 || row.inactive !== 0 || row.leaks !== 0) {
      throw new Error(`Historical blueprint geometry did not pass: ${ship.id}`);
    }
    for (const condition of Object.keys(historicalTrials.conditions)) {
      const result = runs[condition];
      if (!result.finite || result.seconds !== historicalTrials.duration ||
          result.broken !== 0 || result.groups !== 1 || result.peakWater !== 0) {
        throw new Error(`Historical blueprint trial did not pass: ${ship.id} / ${condition}`);
      }
    }
  }
}

let chromePath;
if (!checking && openChrome) {
  try { chromePath = findChrome(); }
  catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

if (!checking && await existingVersion(address(port)) === build) {
  open(address(port));
} else {
  const child = fork(fileURLToPath(new URL('server.mjs', cwd)), [], {
    cwd, env: {...process.env, HOST: host, PORT: String(checking ? 0 : port),
      HAISI_PORTABLE: '1', HAISI_PORTABLE_BUILD: build},
    windowsHide: true,
  });
  try {
    const url = address(await waitForPort(child));
    if (checking) {
      await verify(url);
      console.log('Portable startup and offline assets verified.');
      child.kill();
    } else {
      open(url);
      console.log('Keep this window open while using the workshop. Ctrl+C stops it.');
    }
  } catch (error) {
    child.kill();
    console.error(error.message);
    process.exitCode = 1;
  }
}
