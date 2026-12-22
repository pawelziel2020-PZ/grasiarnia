// Przygotowanie zdjęć: obrót, zmniejszenie, miniatura i kolory.
import {colorsOfCanvas} from './colors.js'

export function shrink(source,max){
 const w=source.videoWidth||source.width,h=source.videoHeight||source.height,k=Math.min(1,max/Math.max(w,h))
 const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k))
 const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high'
 g.drawImage(source,0,0,c.width,c.height);return c
}
export const jpeg=(canvas,q)=>new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('jpeg')),'image/jpeg',q))
export async function decode(blob){
 try{return await createImageBitmap(blob,{imageOrientation:'from-image'})}
 catch{
  const url=URL.createObjectURL(blob),im=new Image();im.src=url
  try{await im.decode();return shrink(im,4096)}finally{URL.revokeObjectURL(url)}
 }
}
export async function prepare(source){
 const big=shrink(source,1280),small=shrink(big,400)
 const [full,mini]=await Promise.all([jpeg(big,.82),jpeg(small,.8)])
 const colors=colorsOfCanvas(small);big.width=small.width=1
 return {full,mini,colors}
}
export const base64=async blob=>{
 const s=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsDataURL(blob)})
 return s.slice(s.indexOf(',')+1)
}
