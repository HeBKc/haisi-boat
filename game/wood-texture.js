import * as T from 'three';

export function woodTexture() {
  const canvas = document.createElement('canvas');
  const width = canvas.width = 1024;
  const height = canvas.height = 128;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const turn = 2 * Math.PI;
  const offsets = Array.from({length: width}, (_, x) => {
    const u = x / width * turn;
    return 2.9 * Math.sin(u) + 1.4 * Math.sin(3 * u + .8) + .75 * Math.sin(7 * u);
  });
  let grainSeed = 79;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width * turn;
      const v = y / height * turn;
      const grain = (y + offsets[x] * (.64 + .36 * Math.cos(v))) / height * turn;
      const bands = 10 * Math.sin(4 * grain) + 7 * Math.sin(9 * grain + 1.6 * Math.sin(3 * grain));
      const pores = 5 * Math.sin(31 * grain + Math.sin(5 * u))
        + 4 * Math.sin(58 * grain + .5 * Math.sin(17 * u));
      grainSeed = (Math.imul(grainSeed, 1664525) + 1013904223) >>> 0;
      const tone = bands + pores + (grainSeed / 4294967296 - .5) * 7;
      const offset = (y * width + x) * 4;
      image.data[offset] = 204 + tone;
      image.data[offset + 1] = 172 + tone * .95;
      image.data[offset + 2] = 131 + tone * .80;
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

export function sailTexture(image){
  const canvas=document.createElement('canvas');
  canvas.width=image?.width??512;
  canvas.height=image?.height??512;
  const ctx=canvas.getContext('2d');
  ctx.scale(canvas.width/512,canvas.height/512);
  if(image)ctx.drawImage(image,0,0,512,512);
  else{
    ctx.fillStyle='#eddfbc';ctx.fillRect(0,0,512,512);
    for(let i=0;i<512;i+=3){
      ctx.strokeStyle=i%2?'#b9ab8b22':'#fff5d022';
      ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,512);ctx.moveTo(0,i);ctx.lineTo(512,i);ctx.stroke();
    }
    let seed=497;
    for(let i=0;i<4800;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const x=seed&511,y=(seed>>>11)&511;
      ctx.fillStyle=i%2?'#7757360e':'#fffdf31f';
      ctx.fillRect(x,y,1+(seed>>>26)%5,1);
    }
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}
