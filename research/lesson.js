const $ = id => document.getElementById(id);
const time = $('time');
const pause = $('pause');
const status = $('status');
const modes = ['sealed', 'connected'];
const played = new Set();
let timer;
let current;

try {
  const response = await fetch('./comparison-results-v1.json');
  if (!response.ok) throw Error('记录不可用');
  const { scenarios, conditions } = await response.json();
  time.max = conditions.duration;
  const maximum = Math.max(...modes.flatMap(mode => scenarios[mode].flatMap(row => [row.sourceL, row.neighborL])));

  function draw(second) {
    time.value = second;
    $('second').value = `${second} 秒`;
    for (const mode of modes) {
      const sample = scenarios[mode][second];
      $(`${mode}-a`).textContent = Math.round(sample.sourceL);
      $(`${mode}-b`).textContent = Math.round(sample.neighborL);
    }
    const sample = scenarios[current][second];
    $('water-a').style.height = `${sample.sourceL / maximum * 90}%`;
    $('water-b').style.height = `${sample.neighborL / maximum * 90}%`;
  }

  function stop() {
    clearInterval(timer);
    pause.disabled = true;
  }

  function play(mode) {
    stop();
    current = mode;
    for (const item of modes) $(item).setAttribute('aria-pressed', String(item === mode));
    $('wall').classList.toggle('open', mode === 'connected');
    status.textContent = `正在播放${$(mode).textContent}条件`;
    time.disabled = false;
    pause.disabled = false;
    draw(0);
    timer = setInterval(() => {
      const second = Number(time.value) + 1;
      draw(second);
      if (second === conditions.duration) {
        stop();
        played.add(mode);
        status.textContent = `${$(mode).textContent}试验结束`;
        $('deduce').hidden = played.size !== modes.length;
      }
    }, 500);
  }

  for (const mode of modes) {
    $(mode).disabled = false;
    $(mode).onclick = () => play(mode);
  }
  pause.onclick = () => { stop(); status.textContent = '已暂停，可拖动滑块回看'; };
  time.oninput = () => { stop(); draw(Number(time.value)); status.textContent = '正在回看'; };
  status.textContent = '选择一个条件开始播放';
} catch {
  status.textContent = '试验记录未能载入，请刷新页面重试。';
}
