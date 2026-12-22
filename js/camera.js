// Aparat i ciągłe szukanie kodu QR.
let stream,video,loop,run=0
export function stop(){
 run++;clearTimeout(loop);stream?.getTracks().forEach(t=>t.stop());stream=null
 if(video){video.srcObject=null;video=null}
}
export async function start(el){
 stop();const me=run
 if(!navigator.mediaDevices?.getUserMedia)throw Error('brak aparatu')
 const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}})
 if(me!==run||!el.isConnected){s.getTracks().forEach(t=>t.stop());return false}
 stream=s;video=el;el.srcObject=s;el.muted=true;el.playsInline=true;await el.play()
 return true
}
export const live=()=>!!(stream&&video?.videoWidth&&video.readyState>1)
export function frame(){
 if(!live())return null
 const c=document.createElement('canvas');c.width=video.videoWidth;c.height=video.videoHeight
 c.getContext('2d').drawImage(video,0,0);return c
}
export const hasTorch=()=>!!stream?.getVideoTracks()[0]?.getCapabilities?.().torch
export const torch=on=>stream?.getVideoTracks()[0]?.applyConstraints({advanced:[{torch:on}]}).catch(()=>{})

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
   const k=Math.min(1,800/Math.max(video.videoWidth,video.videoHeight));c.width=video.videoWidth*k;c.height=video.videoHeight*k
   const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(video,0,0,c.width,c.height)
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
