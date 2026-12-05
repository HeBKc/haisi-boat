import {WebGLRenderer} from 'three';

export function createWebGLRenderer({antialias=false,alpha=false,powerPreference='high-performance'}={}){
  let lastMessage='';
  for(const attributes of [{antialias,alpha,powerPreference},{antialias:false,alpha,powerPreference:'default'}]){
    const canvas=document.createElement('canvas');
    canvas.addEventListener('webglcontextcreationerror',event=>{lastMessage=event.statusMessage;});
    let context;
    try{context=canvas.getContext('webgl2',attributes);}catch(error){lastMessage=error.message;}
    if(context){
      canvas.style.display='block';
      return new WebGLRenderer({...attributes,canvas,context});
    }
  }
  const error=new Error(lastMessage||'浏览器未返回 WebGL 2 上下文');
  error.name='WebGLContextUnavailable';
  throw error;
}

export function renderStartupMessage(scene,error){
  if(error.name==='WebGLContextUnavailable')
    return `${scene}无法建立 WebGL 2 上下文。请检查浏览器硬件加速，或关闭其他 3D 页面后重试。`;
  if(/dynamically imported module|module script|Loading module|Importing a module/i.test(error.message))
    return `${scene}的程序资源加载失败。请刷新页面后重试。详情：${error.message}`;
  return `${scene}初始化失败。刷新页面后重试。详情：${error.message}`;
}
