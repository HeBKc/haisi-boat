// Executed in the benchmark tab through Chrome DevTools Protocol.
export async function measureTrial(durationMs){
 const world=window.qaWorld,temporal=world.temporalTrial;
 const intervals=[],frames={webgl:[],webgpu:[]};
 const webgl=world.upscaler.present,webgpu=temporal?.render;
 const start=performance.now();
 let visible=!document.hidden,previous;
 const checkVisibility=()=>{if(document.hidden)visible=false;};
 document.addEventListener('visibilitychange',checkVisibility);
 world.upscaler.present=function(...args){
  const result=webgl.apply(this,args);
  frames.webgl.push(performance.now());
  return result;
 };
 if(temporal)temporal.render=function(...args){
  const pending=this.framePending;
  const result=webgpu.apply(this,args);
  if(this.framePending&&this.framePending!==pending)this.framePending.then(()=>{
   if(!this.failed&&!this.canvas.hidden)frames.webgpu.push(performance.now());
  });
  return result;
 };
 const renderSize=()=>{
  if(temporal&&!temporal.canvas.hidden)return {
   input:[temporal.pass.upscaler.renderWidth,temporal.pass.upscaler.renderHeight],
   output:[temporal.width,temporal.height]
  };
  return {input:world.renderSize.toArray(),output:world.upscaler.outputSize.toArray()};
 };
 const initialSize=renderSize(),initialSimulatedTime=world.trial.time;
 try{
  const end=await new Promise(resolve=>{
   const frame=now=>{
    if(previous!==undefined)intervals.push(now-previous);
    previous=now;
    if(now-start>=durationMs)resolve(now);
    else requestAnimationFrame(frame);
   };
   requestAnimationFrame(frame);
  });
  const summarize=samples=>{
   const sorted=samples.toSorted((a,b)=>a-b);
   return {count:sorted.length,p50:sorted[Math.ceil(sorted.length*.5)-1]??null,
    p95:sorted[Math.ceil(sorted.length*.95)-1]??null};
  };
  const measuredFrames=Object.fromEntries(Object.entries(frames).map(([backend,times])=>{
   const window=times.filter(time=>time>=start&&time<end);
   return [backend,{count:window.length,fps:window.length*1000/(end-start),intervalMs:summarize(window.slice(1).map((time,i)=>time-window[i]))}];
  }));
  const finalSize=renderSize();
  return {visible,stableSize:JSON.stringify(initialSize)===JSON.stringify(finalSize),durationMs:end-start,
   ...finalSize,animationFrameMs:summarize(intervals),frames:measuredFrames,
   simulatedSeconds:world.trial.time-initialSimulatedTime};
 }finally{
  document.removeEventListener('visibilitychange',checkVisibility);
  world.upscaler.present=webgl;
  if(temporal)temporal.render=webgpu;
 }
}
