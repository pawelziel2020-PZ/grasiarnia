// Szukanie odporne na brak polskich liter, końcówki i drobne literówki.
export const fold=s=>String(s??'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ł','l')
const words=a=>fold(a.join(' ')).split(/[^a-z0-9]+/).filter(Boolean)
function near(a,b){
 if(b.startsWith(a))return 0
 if(/^\d/.test(a))return 9
 if(a.length>3&&b.startsWith(a.slice(0,Math.max(3,a.length-2))))return 1
 if(a.length<4)return 9
 const s=b.slice(0,a.length+1);let p=Array.from({length:s.length+1},(_,i)=>i)
 for(let i=1;i<=a.length;i++){const n=[i];for(let j=1;j<=s.length;j++)n[j]=Math.min(n[j-1]+1,p[j]+1,p[j-1]+(a[i-1]!==s[j-1]));p=n}
 return Math.min(...p.slice(-3))<=1?1:9
}
const cache=new WeakMap()
export function find(items,query,boxName,colorName=c=>c){
 const q=words([query]);if(!q.length)return items
 return items.map(x=>{
  const box=boxName(x.box),dye=(x.colors||[]).map(colorName),key=box+'|'+dye;let c=cache.get(x)
  if(!c||c.key!==key){c={key,own:words([x.name,x.box,...(x.tags||[]),...dye]),far:words(['karton',box,(x.tags||[]).some(t=>/narodzen|wielkan/i.test(t))?'święta':''])};cache.set(x,c)}
  let score=0
  for(const w of q)score+=Math.min(...c.own.map(v=>near(w,v)),...c.far.map(v=>near(w,v)+1.5),9)
  return [x,score]
 }).filter(r=>r[1]<9).sort((a,b)=>a[1]-b[1]).map(r=>r[0])
}
