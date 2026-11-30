const key='haisi-lessons-v1';
const ids=['bulkhead','seam','flood','wando'];
export function lessonProgress(){
 try{
  const value=JSON.parse(localStorage.getItem(key));
  return ids.filter(id=>Array.isArray(value)&&value.includes(id));
 }catch{return [];}
}
export function saveLesson(id){
 if(!ids.includes(id))return;
 try{localStorage.setItem(key,JSON.stringify([...new Set([...lessonProgress(),id])]))}catch{}
}
