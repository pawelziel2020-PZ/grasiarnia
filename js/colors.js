// Rozpoznawanie kolorów rekwizytu ze zdjęcia. Algorytm z poprzedniej wersji grASIArni (CIEDE2000).
import {colors as own} from './store.js'
export const palette=new Map([
 ['Biały','#ffffff'],['Szary','#898c91'],['Czarny','#222326'],['Brązowy','#895637'],
 ['Czerwony','#d83633'],['Pomarańczowy','#f38125'],['Żółty','#f8da39'],['Zielony','#459652'],
 ['Niebieski','#3578cf'],['Fioletowy','#8657ae'],['Różowy','#ed90b2'],['Beżowy','#decaab'],
 ['Złoty','#c59829'],['Srebrny','#c4cbd0'],['Turkusowy','#2bbdb5'],['Bordowy','#850505']
])

function rgbLab(r,g,b){
 const linear=v=>(v/=255,v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 r=linear(r);g=linear(g);b=linear(b)
 const f=t=>t>216/24389?Math.cbrt(t):(24389/27*t+16)/116
 const x=f((.4124564*r+.3575761*g+.1804375*b)/.95047)
 const y=f(.2126729*r+.7151522*g+.072175*b)
 const z=f((.0193339*r+.119192*g+.9503041*b)/1.08883)
 return [116*y-16,500*(x-y),200*(y-z)]
}

function hexLab(hex){
 const n=parseInt(hex.slice(1),16)
 return rgbLab(n>>16,n>>8&255,n&255)
}

function deltaE00([l1,a1,b1],[l2,a2,b2]){
 const rad=Math.PI/180,cos=x=>Math.cos(x*rad)
 const ratio=c=>Math.sqrt(c**7/(c**7+25**7))
 const g=(1-ratio((Math.hypot(a1,b1)+Math.hypot(a2,b2))/2))/2
 a1*=1+g;a2*=1+g
 const c1=Math.hypot(a1,b1),c2=Math.hypot(a2,b2)
 const hue=(a,b)=>(Math.atan2(b,a)/rad+360)%360
 const h1=hue(a1,b1),h2=hue(a2,b2)
 const zero=c1*c2===0
 let dh=zero?0:h2-h1
 if(dh>180)dh-=360
 if(dh< -180)dh+=360
 const sum=h1+h2
 const h=zero?sum:Math.abs(h1-h2)<=180?sum/2:(sum+(sum<360?360:-360))/2
 const t=1-.17*cos(h-30)+.24*cos(2*h)+.32*cos(3*h+6)-.2*cos(4*h-63)
 const c=(c1+c2)/2,u=((l1+l2)/2-50)**2
 const dl=(l2-l1)/(1+.015*u/Math.sqrt(20+u))
 const dc=(c2-c1)/(1+.045*c)
 const dH=2*Math.sqrt(c1*c2)*Math.sin(rad*dh/2)/(1+.015*c*t)
 const rt=-2*ratio(c)*Math.sin(60*rad*Math.exp(-(((h-275)/25)**2)))
 return Math.sqrt(dl*dl+dc*dc+dH*dH+rt*dc*dH)
}

function makeMatcher(entries){
 const swatches=entries.map(([key,hex])=>[key,hexLab(hex)])
 const neutral=new Set(swatches.filter(([,v])=>v[0]>45&&Math.hypot(v[1],v[2])<10).map(([key])=>key))
 const cache=new Map()
 function nearest(r,g,b){
 const id=r*65536+g*256+b
 const found=cache.get(id)
 if(found)return found
 const lab=rgbLab(r,g,b)
 let best=Infinity,match
 for(const [key,target] of swatches){
 const diff=deltaE00(lab,target)
 if(diff<best){best=diff;match=key}
 }
 if(cache.size>=100000)cache.clear()
 cache.set(id,match)
 return match
 }
 return {nearest,neutral}
}

function rankPixels(pixels,matcher){
 const size=64
 const bins=new Map(),labels=new Array(size*size)
 let area=0,edge=0
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 const i=4*(y*size+x),r=pixels[i],g=pixels[i+1],b=pixels[i+2]
 if(pixels[i+3]<128)continue
 const dx=(x-31.5)/32,dy=(y-31.5)/32
 const radius2=dx*dx+dy*dy
 if(radius2>1)continue
 const key=matcher.nearest(r,g,b)
 labels[y*size+x]=key
 const bin=bins.get(key)||{key,weight:0,border:0,solid:0}
 const weight=.035+Math.exp(-4.6*radius2)
 area+=weight;bin.weight+=weight
 if(radius2>.75){edge++;bin.border++}
 bins.set(key,bin)
 }
 // Narrow JPEG fringes have no consistent interior.
 for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){
 const i=y*size+x,k=labels[i]
 if(k&&labels[i-1]===k&&labels[i+1]===k&&labels[i-size]===k&&labels[i+size]===k)bins.get(k).solid++
 }
 // The outer annulus estimates the backdrop, including mixed whites and greys.
 const neutral=key=>matcher.neutral.has(key)
 const rim=[...bins.values()].reduce((n,v)=>n+(neutral(v.key)?v.border:0),0)/(edge||1)
 const ranked=[...bins.values()].map(v=>{
 const fraction=v.border/(edge||1)
 const background=neutral(v.key)&&rim>.68&&fraction>.12
 const penalty=background ? .99 : .93
 const confidence=background?Math.min(1,fraction*2.6):Math.min(1,fraction*1.35)
 return {...v,score:v.weight*(1-penalty*confidence)}
 }).sort((a,b)=>b.score-a.score)
 return ranked.filter((v,i)=>!i||v.solid>=4&&v.weight>=area*.04&&v.score>=ranked[0].score*.14).slice(0,3).map(v=>v.key)
}

const matcher=makeMatcher([...palette])
let mixed=matcher,made=''
// Lista podstawowa razem z własnymi kolorami użytkowniczki.
function current(){
 const list=own().map(c=>[c.id,c.hex]),key=JSON.stringify(list)
 if(key!==made){made=key;mixed=list.length?makeMatcher([...palette,...list]):matcher}
 return mixed
}
// Najbliższy kolor i różnica widoczna dla oka (do ok. 5 odcienie są prawie takie same).
export function closest(hex,onlyBase){
 const lab=hexLab(hex);let id,diff=Infinity
 for(const [k,h] of [...palette,...(onlyBase?[]:own().map(c=>[c.id,c.hex]))]){const d=deltaE00(lab,hexLab(h));if(d<diff){diff=d;id=k}}
 return {id,diff}
}

// Zwraca najwyżej trzy nazwy kolorów, od najważniejszego.
export function colorsOfCanvas(source){
 const c=document.createElement('canvas');c.width=c.height=64
 const g=c.getContext('2d',{willReadFrequently:true}),side=Math.min(source.width,source.height)
 g.drawImage(source,(source.width-side)/2,(source.height-side)/2,side,side,0,0,64,64)
 return rankPixels(g.getImageData(0,0,64,64).data,current())
}

// Własne próbki ze starej aplikacji zamienia na najbliższy kolor z listy.
export function nearestName(color){
 if(palette.has(color))return color
 if(!/^#[0-9a-f]{6}$/.test(color))return null
 const n=parseInt(color.slice(1),16)
 return matcher.nearest(n>>16,n>>8&255,n&255)
}
