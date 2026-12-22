// Udawana baza do testów: ten sam sposób zapisu co w supabase/01_grasiarnia.sql.
const http=require('http'),fs=require('fs'),path=require('path')
const root=path.join(__dirname,'..'),UID='00000000-0000-4000-8000-000000000001'
const mime={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',png:'image/png',wasm:'application/wasm',webmanifest:'application/manifest+json'}
const next={v:null};exports.next=next   // udawane wydanie nowej wersji
exports.UID=UID
exports.site=()=>new Promise(ok=>{const s=http.createServer((q,r)=>{
 let p=decodeURIComponent(new URL(q.url,'http://x').pathname).replace(/^\/grasiarnia\//,'');if(!p||p==='/')p='index.html'
 const f=path.join(root,p);if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}
 r.writeHead(200,{'Content-Type':mime[f.split('.').pop()]||'application/octet-stream'});next.v&&/(sw|config)\.js$/.test(p)?r.end(fs.readFileSync(f,'utf8').replace(/VERSION='[^']+'/,`VERSION='${next.v}'`)):fs.createReadStream(f).pipe(r)
}).listen(0,'127.0.0.1',()=>ok({url:`http://127.0.0.1:${s.address().port}/grasiarnia/`,close:()=>s.close()}))})
exports.cloud=()=>{
 const c={rows:new Map(),files:new Map(),old:{items:[],rev:{}},rev:0,log:[],down:false,ai:{name:'Króliczek pluszowy',tags:['wielkanoc','pluszak']},aiDelay:50,match:1,pushes:0,fail:{}}   // fail: {push|upload|download: [kod, odpowiedź]}
 const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url')
 const session=()=>{const exp=Math.floor(Date.now()/1000)+3600;return {access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:UID,exp,role:'authenticated'})+'.x',token_type:'bearer',expires_in:3600,expires_at:exp,refresh_token:'r',user:{id:UID,aud:'authenticated',email:'test@example.com'}}}
 c.handle=async route=>{
  const r=route.request(),u=new URL(r.url()),p=u.pathname,cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
  const json=(o,status=200)=>route.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(o)})
  if(r.method()==='OPTIONS')return route.fulfill({status:200,headers:cors})
  c.log.push(r.method()+' '+p);if(c.down)return route.abort('internetdisconnected')
  const f=c.fail[p.endsWith('/grasiarnia_push')?'push':p.startsWith('/storage/')?{POST:'upload',GET:'download'}[r.method()]:''];if(f)return json(f[1],f[0])
  if(p.startsWith('/auth/v1/token')){const b=r.postDataJSON();return b.password&&b.password!=='dobre-haslo'?json({code:'invalid_credentials',message:'Invalid login credentials'},400):json(session())}
  if(p.startsWith('/auth/v1/user'))return json(session().user)
  if(p.startsWith('/auth/'))return json({})
  if(p.endsWith('/grasiarnia_push')){const {changes}=r.postDataJSON();if(c.refuse?.test(JSON.stringify(changes)))return json({code:'22P05',message:'unsupported Unicode escape sequence'},400);c.rev++;c.pushes++;for(const x of changes){const k=x.kind+'/'+x.id;c.rows.set(k,{kind:x.kind,id:x.id,rev:c.rev,data:{...c.rows.get(k)?.data,...x.set}})}return json(c.rev)}
  if(p.endsWith('/grasiarnia_pull')){const a=r.postDataJSON(),key=x=>[String(x.rev).padStart(9,'0'),x.kind,x.id].join('~'),from=[String(a.after_rev).padStart(9,'0'),a.after_kind,a.after_id].join('~');return json([...c.rows.values()].filter(x=>key(x)>from).sort((x,y)=>key(x)<key(y)?-1:1).slice(0,a.lim))}
  if(p.endsWith('/asiarnia_gallery')&&c.slow)await c.slow
  if(p.endsWith('/grasiarnia_usage'))return json([...c.files.values()].reduce((n,f)=>n+f.length,0))
  if(p.endsWith('/asiarnia_gallery'))return json(c.old.items.map(i=>({id:i.id,item:i})))
  if(p.endsWith('/asiarnia_revision'))return json([c.old.rev])
  if(p.startsWith('/storage/v1/object/')){
   const k=p.replace('/storage/v1/object/','').replace(/^authenticated\//,'')
   if(r.method()==='POST'){if(c.files.has(k))return json({statusCode:'409',error:'Duplicate',message:'The resource already exists'},400);const raw=r.postDataBuffer(),a=raw.indexOf(Buffer.from([255,216])),z=raw.lastIndexOf(Buffer.from([255,217]));c.files.set(k,raw.subarray(a,z+2));return json({Key:k})}
   if(r.method()==='DELETE'){for(const f of r.postDataJSON().prefixes)c.files.delete(k+'/'+f);return json([])}
   const f=c.files.get(k);return f?route.fulfill({status:200,headers:cors,contentType:'image/jpeg',body:f}):json({statusCode:'404',error:'not_found',message:'Object not found'},400)
  }
  if(p.endsWith('/grasiarnia-ai')){const b=r.postDataJSON();c.lastAi=b;await new Promise(z=>setTimeout(z,c.aiDelay));return json(b.references?{match:c.match}:c.ai)}
  c.log.push('NIEZNANE '+p);return json({},404)
 }
 return c
}
