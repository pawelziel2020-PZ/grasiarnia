// Aparat i ciągłe szukanie kodu QR.
let stream,video,loop,run=0
// Przybliżenie: najpierw obiektywem lub czujnikiem telefonu, a gdy tego nie ma, wycinkiem obrazu.
let caps={},set={},ratio=1,cut=1,sending=null,again=false
const track=()=>stream?.getVideoTracks()[0]
const unit=()=>caps.zoom&&caps.zoom.min>=10?caps.zoom.min:1   // kamery w komputerze liczą 100 = 1×
export const zoomRange=()=>caps.zoom?[caps.zoom.min/unit(),Math.min(caps.zoom.max/unit(),8)]:[1,4]
function send(){
 // Telefon zastępuje wszystkie ustawienia naraz, więc wysyłamy zawsze komplet i po jednym żądaniu.
 if(sending){again=true;return sending}
 const t=track();if(!t)return Promise.resolve()
 return sending=t.applyConstraints({advanced:[{...set}]}).finally(()=>{sending=null;if(again){again=false;send().catch(()=>{})}})
}
export function zoom(value){
 const [a,b]=zoomRange();ratio=Math.min(b,Math.max(a,value))
 if(caps.zoom){set.zoom=ratio*unit();send().catch(()=>{caps={...caps,zoom:null};delete set.zoom;zoom(ratio)})}
 else{cut=ratio;if(video)video.style.transform=cut>1?`scale(${cut})`:''}
 return ratio
}
export const zoomNow=()=>ratio
// Miejsce stuknięcia (0–1 w oknie podglądu) zamienia na punkt w obrazie aparatu.
export async function focus(px,py){
 if(!live())return false
 const modes=caps.focusMode||[],mode=['single-shot','manual','continuous'].find(m=>modes.includes(m))
 if(!mode||!navigator.mediaDevices.getSupportedConstraints().pointsOfInterest)return false
 const W=video.clientWidth,H=video.clientHeight,k=Math.max(W/video.videoWidth,H/video.videoHeight),pos=(p,box,img)=>Math.min(1,Math.max(0,.5+(p-.5)*box/(img*k*cut)))
 set.pointsOfInterest=[{x:pos(px,W,video.videoWidth),y:pos(py,H,video.videoHeight)}];set.focusMode=mode
 if(caps.exposureMode?.includes(mode))set.exposureMode=mode
 try{await send();return true}catch{relax();return false}
}
// Po zdjęciu ostrość znów ustawia się sama.
export function relax(){
 if(!set.pointsOfInterest)return
 delete set.pointsOfInterest
 for(const k of ['focusMode','exposureMode'])if(set[k]){if(caps[k]?.includes('continuous'))set[k]='continuous';else delete set[k]}
 send().catch(()=>{})
}
function picture(c,max=1e9){
 const w=video.videoWidth/cut,h=video.videoHeight/cut,k=Math.min(1,max/Math.max(w,h));c.width=Math.round(w*k);c.height=Math.round(h*k)
 const g=c.getContext('2d',{willReadFrequently:max<1e9});g.drawImage(video,(video.videoWidth-w)/2,(video.videoHeight-h)/2,w,h,0,0,c.width,c.height);return g
}
export function stop(){
 run++;clearTimeout(loop);stream?.getTracks().forEach(t=>t.stop());stream=null
 if(video){video.srcObject=null;video=null}
}
export async function start(el){
 stop();const me=run
 if(!navigator.mediaDevices?.getUserMedia)throw Error('brak aparatu')
 const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}})
 if(me!==run||!el.isConnected){s.getTracks().forEach(t=>t.stop());return false}
 stream=s;video=el;caps=track().getCapabilities?.()||{};if(!(caps.zoom?.max>caps.zoom?.min))caps={...caps,zoom:null}
 set={};ratio=cut=1;again=false;el.style.transform='';el.srcObject=s;el.muted=true;el.playsInline=true;await el.play()
 return true
}
export const live=()=>!!(stream&&video?.videoWidth&&video.readyState>1)
export function frame(){
 if(!live())return null
 const c=document.createElement('canvas');picture(c);return c
}
export const hasTorch=()=>!!caps.torch
export const torch=on=>{set.torch=on;return send().catch(()=>{})}

let detector
async function reader(){
 if(detector!==undefined)return detector
 try{detector='BarcodeDetector' in self&&(await BarcodeDetector.getSupportedFormats()).includes('qr_code')?new BarcodeDetector({formats:['qr_code']}):null}catch{detector=null}
 if(!detector)await script('lib/jsqr.js')
 return detector
}
export async function watchQr(found){
 const me=run,d=await reader(),c=document.createElement('canvas')
 const tick=async()=>{
  if(me!==run)return
  if(live()&&!document.hidden){
   const g=picture(c,800)
   let text
   try{text=d?(await d.detect(c))[0]?.rawValue:self.jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data}catch{}
   if(me!==run)return
   if(text)found(text)
  }
  loop=setTimeout(tick,180)
 }
 tick()
}
const loaded=new Map()
export function script(src){
 if(!loaded.has(src))loaded.set(src,new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=()=>ok();s.onerror=()=>{loaded.delete(src);s.remove();no(Error(src))};document.head.append(s)}))
 return loaded.get(src)
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&video)video.play().catch(()=>{})})
