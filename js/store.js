// Dane na urządzeniu + wysyłanie w tle. Każda zmiana działa od razu, internet nigdy jej nie blokuje.
import {BUCKET} from './config.js'

let db,client,uid,busy=false,again=false,timer,chain=Promise.resolve()
const base=new Map(),out=new Map(),view=new Map()   // stan z chmury, niewysłane zmiany, wynik dla ekranu
let uploads=new Set(),removals=new Set(),replaced=new Map(),refused=new Map(),cursor=[0,'','']
const listeners=new Set(),tabs='BroadcastChannel' in self?new BroadcastChannel('grasiarnia'):null
export const status={online:navigator.onLine,state:'idle',pending:0,broken:false,ready:false,problem:'',stuck:null}
export const onChange=f=>listeners.add(f)
const tell=(what='data')=>{status.pending=out.size+uploads.size;for(const f of listeners)f(what)}

const wrap=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
function write(stores,work){
 // Zapisy idą po kolei. Błąd jednego nie zatrzymuje następnych.
 const job=chain.then(()=>new Promise((ok,no)=>{
  const t=db.transaction(stores,'readwrite');t.oncomplete=()=>ok();t.onabort=t.onerror=()=>no(t.error||Error('zapis'))
  work(...stores.map(s=>t.objectStore(s)))
 }))
 chain=job.catch(()=>{})
 return job
}
const read=(store,key)=>wrap(db.transaction(store).objectStore(store).get(key))
export const kv={get:k=>read('kv',k),set:(k,v)=>write(['kv'],s=>v===undefined?s.delete(k):s.put(v,k))}
const clean=o=>{const r={};for(const k in o)if(o[k]!==null&&o[k]!==undefined)r[k]=o[k];return r}
const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null)
function merge(key){
 const b=base.get(key),o=out.get(key)
 if(!b&&!o)view.delete(key)
 else{const [kind,...id]=key.split('/');view.set(key,{...clean({...b,...o}),id:id.join('/'),kind})}
}

export async function open(supabase,userId){
 client=supabase;uid=userId;refused.clear();status.problem='';base.clear();out.clear();view.clear();status.ready=false
 db=await new Promise((ok,no)=>{
  const r=indexedDB.open('grasiarnia-'+userId,1)
  r.onupgradeneeded=()=>{for(const s of ['base','out','kv','photos'])r.result.createObjectStore(s)}
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)
 })
 db.onversionchange=()=>db.close()
 await reload()
 // Po zmianie zdjęcia stare czeka dobę, żeby „Cofnij” miało do czego wrócić. Potem znika, jeśli nikt go nie używa.
 const old=[...replaced].filter(([,t])=>t<Date.now()-864e5).map(([i])=>i)
 if(old.length){
  for(const i of old){replaced.delete(i);removals.add(i)}
  await write(['kv'],s=>{s.put([...removals],'removals');s.put([...replaced],'replaced')}).catch(()=>{})
 }
}
async function reload(){
 const t=db.transaction(['base','out','kv']),all=async s=>{const o=t.objectStore(s),k=wrap(o.getAllKeys()),v=wrap(o.getAll());return [await k,await v]}
 const [[bk,bv],[ok,ov],cur,up,rem,rep]=await Promise.all([all('base'),all('out'),wrap(t.objectStore('kv').get('cursor')),wrap(t.objectStore('kv').get('uploads')),wrap(t.objectStore('kv').get('removals')),wrap(t.objectStore('kv').get('replaced'))])
 base.clear();out.clear();view.clear()
 bk.forEach((k,i)=>base.set(k,bv[i]));ok.forEach((k,i)=>out.set(k,ov[i]))
 for(const k of new Set([...bk,...ok]))merge(k)
 cursor=cur||[0,'',''];uploads=new Set(up||[]);removals=new Set(rem||[]);replaced=new Map(rep||[])
 status.ready=status.ready||!!cur;tell()
}
if(tabs)tabs.onmessage=()=>{if(db)chain.then(reload).catch(()=>{})}
export function close(){db?.close();db=null;clearTimeout(timer);base.clear();out.clear();view.clear()}

const list=kind=>[...view.values()].filter(x=>x.kind===kind&&!x.gone)
export const items=()=>list('item').filter(x=>!x.deleted).sort((a,b)=>(b.at||0)-(a.at||0)||(a.id<b.id?1:-1))
export const trash=()=>list('item').filter(x=>x.deleted)
export const boxes=()=>list('box').sort((a,b)=>a.id<b.id?-1:1)
export const sessions=()=>list('session').sort((a,b)=>(b.at||0)-(a.at||0))
export const colors=()=>list('color').filter(x=>/^#[0-9a-f]{6}$/.test(x.hex)).sort((a,b)=>(a.at||0)-(b.at||0)||(a.id<b.id?-1:1))
export const get=(kind,id)=>{const x=view.get(kind+'/'+id);return x&&!x.gone?x:null}
export const known=(kind,id)=>view.has(kind+'/'+id)

// Lista sesji zmieniona w dwóch miejscach: zostają obie zmiany, dodane i usunięte rzeczy.
export function mergeList(from,mine,theirs){
 const f=new Set(from||[]),m=new Set(mine||[]),t=new Set(theirs||[])
 return [...[...m].filter(i=>t.has(i)||!f.has(i)),...[...t].filter(i=>!f.has(i)&&!m.has(i))]
}
const LISTS=['items','photos']   // rzeczy i zdjęcia sesji
// changes: [{kind,id,set:{pole:wartość}}]. Zwraca zmianę odwrotną, czyli gotowe „Cofnij”.
export function change(changes){
 const back=[],puts=[];let swapped=false
 for(const {kind,id,set:put,from} of changes){
  const key=kind+'/'+id,now=view.get(key)||{},old={}
  const set={...put};for(const f of LISTS)if(from?.[f]&&now[f])set[f]=mergeList(from[f],put[f],now[f])
  for(const f in set)if(!same(now[f],set[f]))old[f]=now[f]??null
  if(!Object.keys(old).length&&view.has(key)&&!(now.gone&&!set.gone))continue
  if(!view.has(key)||now.gone)old.gone=true
  // Cofnięcie listy albo zdjęć sesji odwraca tylko tę zmianę, nie rusza dopisanych w międzyczasie rzeczy.
  back.unshift({kind,id,set:old,...(kind==='session'&&{from:{items:set.items,photos:set.photos}})})
  if(kind==='item'&&set.photo&&now.photo&&set.photo!==now.photo){replaced.set(now.photo,Date.now());swapped=true}
  // Zdjęcie wyjęte z sesji albo usunięte razem z nią.
  if(kind==='session'&&now.photos&&(set.gone||'photos' in set))for(const i of now.photos)if(set.gone||!set.photos?.includes(i)){replaced.set(i,Date.now());swapped=true}
  const next={...out.get(key),...set}
  if(!('gone' in set)&&now.gone)next.gone=null
  out.set(key,next);merge(key);puts.push([key,next])
 }
 if(!puts.length)return null
 const saved=write(['out'],s=>{for(const [k,v] of puts)s.put(v,k)})
 saved.then(()=>{status.broken=false;tabs?.postMessage(1)},()=>{status.broken=true;tell('error')})
 if(swapped)kv.set('replaced',[...replaced]).catch(()=>{})
 tell('local');later(500)
 return {back,saved}
}

/* ---------- zdjęcia ---------- */
const urls=new Map()
export const cachedUrl=id=>urls.get(id)
export async function addPhoto(full,mini,id=crypto.randomUUID()){
 await write(['photos'],s=>{s.put(full,id+'/full');s.put(mini,id+'/mini')})
 return id
}
export async function queueUpload(ids){for(const i of ids)uploads.add(i);await kv.set('uploads',[...uploads])}
export async function dropPhotos(ids){await write(['photos'],s=>{for(const i of ids){s.delete(i+'/full');s.delete(i+'/mini')}})}
// Pliku nie ma w chmurze. To coś innego niż brak internetu, wtedy zdjęcie jeszcze się znajdzie.
export const noPhoto=e=>e?.message==='zdjecie'||!/bucket/i.test(e?.message||'')&&(String(e?.statusCode)==='404'||e?.status===404||/not.?found/i.test(e?.message||''))
export const signedIn=async()=>!!(await client.auth.getSession()).data.session
export async function photo(id,type='mini'){
 if(!id)throw Error('zdjecie')
 const here=await read('photos',id+'/'+type);if(here)return here
 const {data,error}=await client.storage.from(BUCKET).download(uid+'/'+id+'/'+type+'.jpg')
 if(error||!data?.size)throw error||Error('zdjecie')
 write(['photos'],s=>s.put(data,id+'/'+type)).catch(()=>{})
 return data
}
export async function photoUrl(id){
 if(!urls.has(id)){const b=await photo(id);if(!urls.has(id))urls.set(id,URL.createObjectURL(b))}
 return urls.get(id)
}
async function upload(id){
 for(const type of ['full','mini']){
  const blob=await read('photos',id+'/'+type);if(!blob)throw Error('brak pliku')
  const {error}=await client.storage.from(BUCKET).upload(uid+'/'+id+'/'+type+'.jpg',blob,{contentType:'image/jpeg'})
  if(error&&!/exists|duplicate/i.test(error.message||'')&&String(error.statusCode||error.status)!=='409')throw error
 }
}
// Kasuje pliki dopiero po potwierdzeniu, że wpisy zniknęły z katalogu.
export async function purge(list){
 const r=change(list.map(x=>({kind:'item',id:x.id,set:{gone:true,deleted:true}})))
 for(const x of list)if(x.photo)removals.add(x.photo)
 await kv.set('removals',[...removals]);later(100);return r
}

// Po cofnięciu dodawania pliki zdjęć nie są już potrzebne.
export async function discard(ids){
 for(const i of ids){uploads.delete(i);removals.add(i)}
 await write(['kv'],s=>{s.put([...uploads],'uploads');s.put([...removals],'removals')});later(500)
}
export const api=()=>({client,uid})
export async function cloudUsage(){const {data,error}=await client.rpc('grasiarnia_usage');if(error)throw error;return data}

/* ---------- wysyłanie i pobieranie ---------- */
// Od przyczyny zależy, co można zrobić: poczekać, zalogować się, zwolnić miejsce albo zmienić zdjęcie.
function reason(e){
 const code=Number(e?.statusCode||e?.status)||0,text=[e?.name,e?.code,e?.message].join(' ')
 if(e instanceof DOMException&&e.name!=='AbortError')return 'phone'
 if(code===402||/quota|read-only transaction|25006|53100/i.test(text))return 'full'
 if(code===401||code===403||/jwt|42501|not_allowed|unauthorized|row-level/i.test(text))return 'login'
 if(!code&&/fetch|network|load failed|abort|timeout/i.test(text))return 'net'
 return 'server'
}
// Ile rzeczy czeka na wysłanie. Rzecz i jej zdjęcie liczą się razem.
export function waiting(){const own=new Set([...out.values()].flatMap(x=>[x.photo,...x.photos||[]]));return out.size+[...uploads].filter(i=>!own.has(i)).length}
export function later(ms=0){clearTimeout(timer);timer=setTimeout(sync,ms)}
export async function sync(){
 if(busy){again=true;return}
 if(!db||!client)return
 // Po zwolnieniu miejsca zapisz jeszcze raz to, czego telefon nie przyjął.
 if(status.broken)write(['out'],s=>{for(const [k,v] of out)s.put(v,k)}).then(()=>{status.broken=false;tell('status')},()=>{})
 status.online=navigator.onLine
 if(!navigator.onLine){status.state='offline';tell('status');return}
 busy=true;const mine=uid
 try{
  const work=async()=>{
   status.state='busy';tell('status')
   // Najpierw poznaj listy sesji z drugiego urządzenia, dopiero potem wyślij swoje.
   if([...out].some(([k,v])=>k.startsWith('session/')&&LISTS.some(f=>f in v)&&base.has(k))){await pull();if(uid!==mine)return}
   const failed=await push();if(uid!==mine)return
   await pull();if(uid!==mine)return
   heal()
   await clearFiles()
   status.state=failed&&failed!=='refused'?'error':'idle';status.problem=failed;if(!status.ready){status.ready=true;tell()}
  }
  await (navigator.locks?navigator.locks.request('grasiarnia-sync',work):work())
 }catch(e){status.state=navigator.onLine?'error':'offline';status.problem=navigator.onLine?reason(e):'';console.warn('sync',e?.message||e)}
 busy=false;tell('status')
 if(again){again=false;later(50)}
 else if(status.state==='error')later(20000)
}
// Karton usunięty na jednym urządzeniu, gdy na drugim coś do niego włożono: wraca razem ze swoim opisem.
function heal(){
 const lost=new Set(list('item').filter(x=>!x.deleted&&/^(0[1-9]|[1-9]\d)$/.test(x.box)&&!get('box',x.box)).map(x=>x.box))
 if(!lost.size)return
 change([...lost].map(id=>({kind:'box',id,set:{name:view.get('box/'+id)?.name||''}})));tell()
}
// Wysyła paczkę. Gdy baza odrzuci dane, dzieli paczkę, aż znajdzie wadliwy wpis, a resztę wysyła. Zwraca przyjęte wpisy.
async function send(part){
 const {error,status:code}=await client.rpc('grasiarnia_push',{changes:part.map(([k,set])=>{const [kind,...id]=k.split('/');return {kind,id:id.join('/'),set}})})
 if(!error)return part
 const e=Object.assign(error,{status:code})
 if(![400,409,413,422].includes(code)||reason(e)!=='server')throw e
 if(part.length>1){const half=part.length>>1;return [...await send(part.slice(0,half)),...await send(part.slice(half))]}
 // Tyle odrzuconych naraz to awaria chmury, a nie wada pojedynczych wpisów.
 if(refused.size>=10)throw e
 console.warn('odrzucony wpis',part[0][0],e.message);refused.set(part[0][0],JSON.stringify(part[0][1]));return []
}
async function push(){
 let failed='';status.stuck=null
 for(const id of [...uploads]){
  try{await upload(id);uploads.delete(id);await kv.set('uploads',[...uploads]);tell('status')}
  catch(e){
   console.warn('zdjęcie',e?.message||e)
   if(e?.message==='brak pliku'){
    const x=[...view.values()].find(x=>!x.gone&&(x.kind==='item'&&x.photo===id||x.kind==='session'&&x.photos?.includes(id)))
    if(x){status.stuck=x;failed||='file'}else{uploads.delete(id);await kv.set('uploads',[...uploads])}   // nikt już go nie potrzebuje
   }else failed=reason(e)
   if(!navigator.onLine)break
  }
 }
 // Wpis czeka na swoje zdjęcie, reszta idzie dalej.
 const ready=[...out].filter(([k])=>!(k.startsWith('item/')&&uploads.has(view.get(k)?.photo))&&refused.get(k)!==JSON.stringify(out.get(k)))
 for(let i=0;i<ready.length;i+=200){
  const part=await send(ready.slice(i,i+200).map(([k,set])=>[k,structuredClone(set)]))
  const baseRows=[],outRows=[]
  for(const [k,sent] of part){
   base.set(k,{...base.get(k),...sent})
   const now={...out.get(k)};for(const f in sent)if(same(now[f],sent[f]))delete now[f]
   Object.keys(now).length?out.set(k,now):out.delete(k)
   merge(k);baseRows.push([k,base.get(k)]);outRows.push([k,out.get(k)])
  }
  await write(['base','out'],(b,o)=>{for(const [k,v] of baseRows)b.put(v,k);for(const [k,v] of outRows)v?o.put(v,k):o.delete(k)})
 }
 for(const [k,v] of refused)if(!out.has(k)||JSON.stringify(out.get(k))!==v)refused.delete(k)
 if(refused.size&&!failed){failed='refused';status.stuck=view.get([...refused.keys()][0])}
 return failed
}
async function pull(){
 for(;;){
  const {data,error,status:code}=await client.rpc('grasiarnia_pull',{after_rev:cursor[0],after_kind:cursor[1],after_id:cursor[2],lim:500})
  if(error)throw Object.assign(error,{status:code})
  let changed=false;const lists=[]
  for(const r of data){
   const k=r.kind+'/'+r.id,mine=out.get(k)
   if(r.kind==='session'&&mine)for(const f of LISTS)if(f in mine&&r.data[f]){mine[f]=mergeList(base.get(k)?.[f],mine[f],r.data[f]);lists.push([k,mine])}
   if(!same(base.get(k),r.data)){base.set(k,r.data);changed=true}merge(k)
  }
  if(data.length){const l=data.at(-1);cursor=[l.rev,l.kind,l.id]}
  await write(['base','kv','out'],(b,s,o)=>{for(const r of data)b.put(r.data,r.kind+'/'+r.id);for(const [k,v] of lists)o.put(v,k);s.put(cursor,'cursor')})
  if(changed){tell();tabs?.postMessage(1)}
  if(data.length<500)return
 }
}
async function clearFiles(){
 if(!removals.size)return
 const used=new Set([...view.values()].filter(x=>!x.gone).flatMap(x=>x.kind==='item'?[x.photo]:x.kind==='session'?x.photos||[]:[]))
 const ids=[...removals].filter(i=>!used.has(i)&&!uploads.has(i))
 for(let i=0;i<ids.length;i+=50){
  const part=ids.slice(i,i+50),{error}=await client.storage.from(BUCKET).remove(part.flatMap(p=>[uid+'/'+p+'/full.jpg',uid+'/'+p+'/mini.jpg']))
  if(error)throw error
  await dropPhotos(part);for(const p of part)removals.delete(p)
 }
 removals=new Set([...removals].filter(i=>!used.has(i)));await kv.set('removals',[...removals])
}
addEventListener('online',()=>later());addEventListener('offline',()=>{status.online=false;status.state='offline';tell('status')})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)later(200)})
setInterval(()=>{if(!document.hidden&&db)sync()},60000)
