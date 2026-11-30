// GLSL ES adaptation of AMD FidelityFX FSR 1 v1.0.2 (MIT).
// Source: https://github.com/GPUOpen-Effects/FidelityFX-FSR/blob/v1.0.2/ffx-fsr/ffx_fsr1.h
// Copyright (c) 2021 Advanced Micro Devices, Inc. See vendor/FSR1-LICENSE.txt.
// WebGL2 uses individual RGB texel reads and exact reciprocal/rsqrt.

const readSource = `
uniform sampler2D source;
vec3 readPixel(ivec2 pixel){
  return texelFetch(source,clamp(pixel,ivec2(0),textureSize(source,0)-1),0).rgb;
}
float luma(vec3 color){return color.g+.5*(color.r+color.b);}
`;

export const easuFragment = `
${readSource}
uniform vec2 sourcePerOutput;
out vec4 outputColor;

void edge(inout vec2 direction,inout float lengthAlongEdge,float weight,
    float top,float left,float center,float right,float bottom){
  vec2 gradient=vec2(right-left,bottom-top);
  vec2 extent=max(abs(vec2(right,bottom)-center),abs(center-vec2(left,top)));
  vec2 coherence=min(vec2(1.),abs(gradient)/max(extent,vec2(1e-6)));
  direction+=gradient*weight;
  lengthAlongEdge+=dot(coherence,coherence)*weight;
}

void tap(inout vec3 sum,inout float total,vec2 offset,vec2 direction,vec2 extent,
    float lobe,float cutoff,vec3 color){
  vec2 rotated=vec2(dot(offset,direction),dot(offset,vec2(-direction.y,direction.x)))*extent;
  float radius2=min(dot(rotated,rotated),cutoff);
  float base=.4*radius2-1.;
  float window=lobe*radius2-1.;
  float weight=(1.5625*base*base-.5625)*window*window;
  sum+=color*weight;
  total+=weight;
}

void main(){
  vec2 samplePosition=gl_FragCoord.xy*sourcePerOutput-.5;
  vec2 offset=fract(samplePosition);
  ivec2 origin=ivec2(floor(samplePosition));
  vec3 b=readPixel(origin+ivec2(0,-1)),c=readPixel(origin+ivec2(1,-1));
  vec3 e=readPixel(origin+ivec2(-1,0)),f=readPixel(origin),g=readPixel(origin+ivec2(1,0)),h=readPixel(origin+ivec2(2,0));
  vec3 i=readPixel(origin+ivec2(-1,1)),j=readPixel(origin+ivec2(0,1)),k=readPixel(origin+ivec2(1,1)),l=readPixel(origin+ivec2(2,1));
  vec3 n=readPixel(origin+ivec2(0,2)),o=readPixel(origin+ivec2(1,2));
  vec2 direction=vec2(0.);
  float len=0.;
  edge(direction,len,(1.-offset.x)*(1.-offset.y),luma(b),luma(e),luma(f),luma(g),luma(j));
  edge(direction,len,offset.x*(1.-offset.y),luma(c),luma(f),luma(g),luma(h),luma(k));
  edge(direction,len,(1.-offset.x)*offset.y,luma(f),luma(i),luma(j),luma(k),luma(n));
  edge(direction,len,offset.x*offset.y,luma(g),luma(j),luma(k),luma(l),luma(o));
  float dir2=dot(direction,direction);
  direction=dir2<1./32768.?vec2(1.,0.):direction*inversesqrt(dir2);
  len=.25*len*len;
  float stretch=1./max(abs(direction.x),abs(direction.y));
  vec2 extent=vec2(1.+(stretch-1.)*len,1.-.5*len);
  float lobe=.5-.29*len,cutoff=1./lobe;
  vec3 sum=vec3(0.);
  float weight=0.;
  tap(sum,weight,vec2(0,-1)-offset,direction,extent,lobe,cutoff,b);
  tap(sum,weight,vec2(1,-1)-offset,direction,extent,lobe,cutoff,c);
  tap(sum,weight,vec2(-1,0)-offset,direction,extent,lobe,cutoff,e);
  tap(sum,weight,vec2(0,0)-offset,direction,extent,lobe,cutoff,f);
  tap(sum,weight,vec2(1,0)-offset,direction,extent,lobe,cutoff,g);
  tap(sum,weight,vec2(2,0)-offset,direction,extent,lobe,cutoff,h);
  tap(sum,weight,vec2(-1,1)-offset,direction,extent,lobe,cutoff,i);
  tap(sum,weight,vec2(0,1)-offset,direction,extent,lobe,cutoff,j);
  tap(sum,weight,vec2(1,1)-offset,direction,extent,lobe,cutoff,k);
  tap(sum,weight,vec2(2,1)-offset,direction,extent,lobe,cutoff,l);
  tap(sum,weight,vec2(0,2)-offset,direction,extent,lobe,cutoff,n);
  tap(sum,weight,vec2(1,2)-offset,direction,extent,lobe,cutoff,o);
  vec3 low=min(min(f,g),min(j,k)),high=max(max(f,g),max(j,k));
  outputColor=vec4(clamp(sum/weight,low,high),1.);
}
`;

export const rcasFragment = `
${readSource}
uniform float sharpness;
out vec4 outputColor;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec3 top=readPixel(p+ivec2(0,1)),left=readPixel(p+ivec2(-1,0));
  vec3 right=readPixel(p+ivec2(1,0)),bottom=readPixel(p+ivec2(0,-1)),center=readPixel(p);
  vec3 low=min(min(top,left),min(right,bottom)),high=max(max(top,left),max(right,bottom));
  vec3 limitBelow=min(low,center)/max(4.*high,vec3(1e-6));
  vec3 limitAbove=(1.-max(high,center))/min(4.*low-4.,vec3(-1e-6));
  vec3 limits=max(-limitBelow,limitAbove);
  float lobe=clamp(max(limits.r,max(limits.g,limits.b)),-.1875,0.)*sharpness;
  float average=.25*(luma(top)+luma(left)+luma(right)+luma(bottom));
  float contrast=max(luma(center),max(max(luma(top),luma(left)),max(luma(right),luma(bottom))))
    -min(luma(center),min(min(luma(top),luma(left)),min(luma(right),luma(bottom))));
  lobe*=1.-.5*clamp(abs(average-luma(center))/max(contrast,1e-6),0.,1.);
  outputColor=vec4(clamp((lobe*(top+left+right+bottom)+center)/(1.+4.*lobe),0.,1.),1.);
}
`;
