// Podpowiedzi z Gemini przez funkcję w Supabase. Brak odpowiedzi nigdy nie blokuje pracy.
import * as store from './store.js'
import {decode,shrink,jpeg,base64} from './image.js'

let pause=0
export const aiReady=()=>navigator.onLine&&Date.now()>pause
async function ask(body){
 if(!aiReady())return null
 const stop=new AbortController(),t=setTimeout(()=>stop.abort(),25000)
 try{
  const {data,error}=await store.api().client.functions.invoke('grasiarnia-ai',{body,signal:stop.signal})
  if(error)return null
  if(data?.error==='limit')pause=Date.now()+10*60000
  if(data?.error==='setup')pause=Date.now()+60000
  return data?.error?null:data
 }catch{return null}finally{clearTimeout(t)}
}
const small=async(blob,max,q)=>{const im=await decode(blob),c=shrink(im,max);im.close?.();return base64(await jpeg(c,q))}

// Najwyżej dwa zapytania naraz.
let active=0;const line=[]
const slot=()=>active<2?(active++,Promise.resolve()):new Promise(ok=>line.push(ok))
const free=()=>{const n=line.shift();n?n():active--}
export async function suggest(blob,tags){
 await slot()
 try{return await ask({photo:await small(blob,768,.8),tags:tags.slice(0,60)})}catch{return null}finally{free()}
}

/* ---------- rozpoznawanie istniejącego rekwizytu: porównanie w telefonie, potem sprawdzenie w Gemini ---------- */
let engine
export function model(){
 engine??=(async()=>{
  const root=new URL('../vision/',import.meta.url)
  const {ImageEmbedder,FilesetResolver}=await import(new URL('vision_bundle.mjs',root).href)
  const files=await FilesetResolver.forVisionTasks(root.href.slice(0,-1))
  return ImageEmbedder.createFromOptions(files,{baseOptions:{modelAssetPath:new URL('model.tflite',root).href},l2Normalize:true})
 })().catch(e=>{engine=null;throw e})
 return engine
}
function views(m,source){
 const whole=shrink(source,384),side=Math.min(whole.width,whole.height)/1.42,mid=document.createElement('canvas');mid.width=mid.height=Math.round(side)
 mid.getContext('2d').drawImage(whole,(whole.width-side)/2,(whole.height-side)/2,side,side,0,0,mid.width,mid.height)
 return [whole,mid].map(c=>new Float32Array(m.embed(c).embeddings[0].floatEmbedding))
}
const dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s}
const alike=(a,b)=>Math.max(.45*dot(a[0],b[0])+.55*dot(a[1],b[1]),.96*dot(a[0],b[1]),.96*dot(a[1],b[0]))
export async function recognize(shot,items,alive,progress){
 const m=await model();if(!alive())return null
 const mine=views(m,shot),best=[]
 for(const [i,x] of items.entries()){
  if(!alive())return null
  if(i%8===0){progress(i,items.length);await new Promise(r=>setTimeout(r))}
  try{
   const key='cechy/'+x.photo;let v=await store.kv.get(key)
   if(!v){const im=await decode(await store.photo(x.photo));v=views(m,im);im.close?.();store.kv.set(key,v).catch(()=>{})}
   best.push({x,score:alike(mine,v)});best.sort((a,b)=>b.score-a.score);best.length=Math.min(3,best.length)
  }catch{}
 }
 if(!best.length)return {sure:null,options:[]}
 let vote=null
 if(aiReady())try{
  const refs=[];for(const b of best)refs.push(await small(await store.photo(b.x.photo),320,.8))
  vote=(await ask({photo:await base64(await jpeg(shrink(shot,640),.78)),references:refs}))?.match??null
 }catch{}
 if(!alive())return null
 if(vote>0)return {sure:best[vote-1].x,options:best.map(b=>b.x)}
 return {sure:null,options:best.filter(b=>b.score>.42).map(b=>b.x)}
}
