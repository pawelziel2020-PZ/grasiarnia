// Kopia zapasowa, wczytanie kopii (nowej i ze starej aplikacji) oraz przeniesienie prosto ze starego katalogu.
import * as store from './store.js'
import * as zip from './zip.js'
import {decode,prepare} from './image.js'
import {nearestName} from './colors.js'
import {fold} from './search.js'

const ID=/^[A-Za-z0-9-]{1,40}$/
const boxOk=b=>/^(0[1-9]|[1-9]\d)$/.test(b)
const texts=(a,max)=>Array.isArray(a)?a.filter(t=>typeof t==='string'&&t.trim()).map(t=>t.trim().slice(0,60)).slice(0,max):[]

export async function save(progress){
 const w=zip.writer(),items=[...store.items(),...store.trash()],missing=[]
 const own=store.sessions().flatMap(s=>(s.photos||[]).map(id=>({id,name:'sesja „'+s.name+'”'}))),all=items.length+own.length
 const file=id=>id?store.photo(id,'full').catch(e=>{if(store.noPhoto(e))return null;throw e}):null
 for(const [i,x] of items.entries()){
  progress(i+1,all)
  const jpg=await file(x.photo)
  if(jpg)await w.add('zdjecia/'+x.id+'.jpg',jpg);else missing.push(x)
 }
 for(const [i,x] of own.entries()){
  progress(items.length+i+1,all)
  const jpg=await file(x.id);if(jpg)await w.add('sesje/'+x.id+'.jpg',jpg);else missing.push(x)
 }
 // Bez logowania chmura też odpowiada „nie ma takiego pliku”. Taka kopia byłaby pusta.
 if(missing.length&&!await store.signedIn())throw Error('logowanie')
 const strip=({kind,photo,...x})=>x
 await w.add('katalog.json',new Blob([JSON.stringify({app:'grasiarnia',version:6,items:items.map(strip),boxes:store.boxes().map(strip),sessions:store.sessions().map(strip),ownColors:store.colors().map(strip)})]))
 return {blob:w.close(),missing}
}

// Stare sesje były zapisane jako nazwy przy rekwizytach. Zamieniamy je na listy.
function oldShape(items,boxes,names){
 const live=items.filter(x=>x&&!x.deleted&&boxOk(String(x.box).slice(-2))),lists=new Map()
 const out=live.map(x=>{
  const id='old-'+x.id
  for(const s of texts(x.sessions,50)){const k=fold(s);if(!lists.has(k))lists.set(k,{name:s,items:[],out:false});const l=lists.get(k);l.items.push(id);l.out||=!!x.out}
  return {id,old:x,name:String(x.name||'').trim().slice(0,90),box:String(x.box).slice(-2),tags:texts(x.tags,12),colors:[...new Set((x.colors||[]).map(nearestName).filter(Boolean))].slice(0,3),out:!!x.out,at:Number(x.id)||0}
 })
 return {items:out,boxes:(boxes||[]).filter(boxOk).map(id=>({id,name:String(names?.[id]||'').slice(0,40)})),
  sessions:[...lists].map(([k,l],i)=>({id:'old-'+k.replace(/[^a-z0-9]+/g,'-').slice(0,34),name:l.name,items:l.items,done:!l.out,at:i+1}))}
}

// Tylko dokłada brakujące rzeczy. Tego, co już jest w katalogu, nie nadpisuje.
async function put(data,photoOf,progress,sessionPhoto){
 const fresh=data.items.filter(x=>!store.get('item',x.id)),changes=[],photos=[],missing=[]
 const sessions=data.sessions.filter(s=>!store.get('session',s.id)),shots=new Map(),all=fresh.length+sessions.reduce((n,s)=>n+(s.photos?.length||0),0);let n=0
 // Rzecz bez zdjęcia albo z uszkodzonym też wraca do katalogu. Zdjęcie można potem zrobić od nowa.
 const read=jpg=>jpg?decode(jpg).then(async im=>{const p=await prepare(im);im.close?.();return p}).catch(()=>null):null
 const keep=async(p,x)=>{if(!p){missing.push(x);return null}const id=await store.addPhoto(p.full,p.mini);photos.push(id);return id}
 try{
  for(const x of fresh){
   progress(++n,all)
   const p=await read(await photoOf(x)),photo=await keep(p,x)
   changes.push({kind:'item',id:x.id,set:{name:x.name,box:x.box,tags:x.tags,colors:x.colors?.length?x.colors:p?.colors||[],out:!!x.out,deleted:!!x.deleted,at:x.at||Date.now(),photo}})
  }
  for(const s of sessions){
   const ids=[]
   for(const old of s.photos||[]){progress(++n,all);const id=await keep(await read(await sessionPhoto(old)),{name:'sesja „'+s.name+'”'});if(id)ids.push(id)}
   shots.set(s.id,ids)
  }
 }catch(e){await store.dropPhotos(photos).catch(()=>{});throw e}
 const need=new Set(data.items.map(x=>x.box))
 for(const b of [...data.boxes,...[...need].map(id=>({id,name:''}))])if(!store.get('box',b.id)&&!changes.some(c=>c.kind==='box'&&c.id===b.id))changes.push({kind:'box',id:b.id,set:{name:b.name||''}})
 for(const s of sessions)changes.push({kind:'session',id:s.id,set:{name:s.name,items:s.items,done:!!s.done,at:s.at||Date.now(),...(shots.get(s.id).length&&{photos:shots.get(s.id)}),...(s.prev&&{prev:s.prev})}})
 for(const c of data.ownColors||[])if(!store.get('color',c.id))changes.push({kind:'color',id:c.id,set:{name:c.name,hex:c.hex,at:c.at||Date.now()}})
 await store.queueUpload(photos)
 return {changes,added:fresh.length,skipped:data.items.length-fresh.length,missing}
}

export async function load(files,progress){
 const zips=[],items=[],where=new Map();let first,main
 for(const f of files){
  const z=await zip.open(f),raw=await z.get('katalog.json');if(!raw)throw Error('To nie jest kopia grASIArni.')
  const m=JSON.parse(await raw.text());first??=m;main??=z
  if(!Array.isArray(m.items)||(m.set||'')!==(first.set||''))throw Error('To pliki z różnych kopii. Wybierz części jednej kopii.')
  zips.push(m.part||1);for(const x of m.items){items.push(x);where.set(x.id,z)}
 }
 if(first.app==='grasiarnia'){
  const ok=items.filter(x=>/^[A-Za-z0-9-]{1,40}$/.test(x.id)&&boxOk(x.box)).map(x=>({...x,name:String(x.name||'').slice(0,90),tags:texts(x.tags,12),colors:texts(x.colors,3)}))
  return put({items:ok,boxes:(first.boxes||[]).filter(b=>boxOk(b.id)),sessions:(first.sessions||[]).filter(s=>ID.test(s.id)&&Array.isArray(s.items)).map(s=>({...s,photos:Array.isArray(s.photos)?s.photos.filter(i=>ID.test(i)).slice(0,50):[],prev:ID.test(s.prev)?s.prev:null})),
   ownColors:(Array.isArray(first.ownColors)?first.ownColors:[]).filter(c=>/^[A-Za-z0-9-]{1,40}$/.test(c?.id)&&/^#[0-9a-f]{6}$/.test(c.hex)&&typeof c.name==='string').map(c=>({...c,name:c.name.slice(0,24)}))},x=>where.get(x.id).get('zdjecia/'+x.id+'.jpg'),progress,id=>main.get('sesje/'+id+'.jpg'))
 }
 if((first.parts||1)!==new Set(zips).size)throw Error('Kopia ma '+first.parts+' części. Zaznacz wszystkie naraz.')
 return put(oldShape(items,first.boxes,first.names),x=>where.get(x.old.id).get(x.old.box+'/'+x.old.id+'.jpg'),progress)
}

export async function fromOldApp(progress){
 const {client,uid}=store.api(),items=[]
 for(let from=0;;from+=500){
  const {data,error}=await client.from('asiarnia_gallery').select('id,item').order('id').range(from,from+499);if(error)throw error
  items.push(...data.map(r=>r.item).filter(Boolean));if(data.length<500)break
 }
 const {data:rev,error}=await client.from('asiarnia_revision').select('*').limit(1);if(error)throw error
 return put(oldShape(items,rev[0]?.boxes,rev[0]?.box_names),async x=>{
  const r=await client.storage.from('asiarnia').download(uid+'/'+x.old.photo+'/full.jpg');if(r.error&&!store.noPhoto(r.error))throw r.error
  return r.error?null:r.data
 },progress)
}
