// Intrinsic YZX matches the editor's Euler convention (apply X, then Z, then Y).
export function rotateVector(v,a){let [x,y,z]=v,c=Math.cos(a[0]),s=Math.sin(a[0]);[y,z]=[y*c-z*s,y*s+z*c];c=Math.cos(a[2]);s=Math.sin(a[2]);[x,y]=[x*c-y*s,x*s+y*c];c=Math.cos(a[1]);s=Math.sin(a[1]);return [x*c+z*s,y,-x*s+z*c];}
