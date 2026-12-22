// Ekrany i działania. Układ: Szukaj, Kartony, Skanuj, Sesje, Wyjęte.
import {VIEW,SHAPES} from './logo.js'
import {VERSION,SUPABASE_URL,SUPABASE_KEY} from './config.js'
import * as store from './store.js'
import * as camera from './camera.js'
import * as ai from './ai.js'
import {find,fold} from './search.js'
import {palette,closest} from './colors.js'
import {decode,prepare,shrink} from './image.js'

const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const I=(p,s=26)=>`<svg width="${s}" height="${
  s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`
const P={find:'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5 21 21',box:'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9',
  scan:'M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10',cal:'M4 6h16v15H4zM4 11h16M8 3v5M16 3v5',
  out:'M4 11v9h16v-9M12 15V3M7.5 7.5 12 3l4.5 4.5',plus:'M12 5v14M5 12h14',back:'M15 5l-7 7 7 7',x:'M6 6l12 12M18 6 6 18',ok:'M5 12.5l4.5 4.5L19 7.5',
  undo:'M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3',
  gear:'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M9 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5',
  dots:'M5 12h.01M12 12h.01M19 12h.01',cam:'M4 7h3l2-3h6l2 3h3v13H4zM12 9.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  pics:'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15.500 8h.01'}

const client=self.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{storageKey:'grasiarnia-auth'}})
const things=n=>n+' '+(n===1?'rzecz':'rzeczy')
const label=x=>x.name||'Bez nazwy'
const some=a=>a.slice(0,3).map(label).join(', ')+(a.length>3?' i jeszcze '+(a.length-3):'')
const full=e=>/quota/i.test(e?.name||''),NOROOM='Telefon nie ma miejsca na zdjęcia. Zwolnij pamięć i spróbuj jeszcze raz.'
// Zdjęcia z sesji: pamiątka aranżacji. Nie idą do Gemini, bo mogą być na nich ludzie.
const SNAPS=12,snaps=s=>s?.photos||[]
const earlier=s=>{for(let p=store.get('session',s?.prev),n=0;p&&n<20;p=store.get('session',p.prev),n++)if(snaps(p).length)return p}
const boxName=b=>store.get('box',b)?.name||''
const boxFull=b=>'Karton '+b+(boxName(b)?' · '+boxName(b):'')
const uid=()=>crypto.randomUUID()
const pref={get:k=>{try{return localStorage.getItem('grasiarnia-'+k)}catch{return null}},
  set:(k,v)=>{try{v===null?localStorage.removeItem('grasiarnia-'+k):localStorage.setItem('grasiarnia-'+k,v)}catch{}}}
const fresh=()=>({tab:'find',q:'',tag:'',colors:[],sel:null,target:null,box:null,ses:null,sheet:null,id:null,shown:60,only:false,mode:'all'})
let ui=fresh(),H=[],signed=null,draft=[],timer,shownSheet=null

// Przeglądarka sama zgłasza, że można zainstalować aplikację. Zachowujemy to dla przycisku w ustawieniach.
let installer=null
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installer=e})
addEventListener('appinstalled',()=>{installer=null;say('Aplikacja jest już na pulpicie')})
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true

/* ---------- cegiełki ---------- */
const btn=(a,html,cls='',x='')=>`<button type="button" data-a="${esc(a)}" class="${cls}" ${x}>${html}</button>`
const pic=x=>{const u=store.cachedUrl(x.photo);
  return `<span class="pic"><img alt="${esc(label(x))}" ${u?`decoding="sync" src="${u}"`:`data-p="${esc(x.photo)}"`}></span>`}
const title=(t,back,extra='')=>`<div class="head">${back?btn(back,I(P.back),'ic','aria-label="Wróć"'):''}<h2>${esc(t)}</h2>${extra}</div>`
const close=btn('close',I(P.x),'ic','aria-label="Zamknij"')
const pop=(name,h,cls='')=>`<div class="veil" data-veil><div class="sheet ${cls}" role="dialog" aria-modal="true" aria-label="${esc(name)}">${
  title(name,'',close)}${h}</div></div>`
const field=(l,v='',x='')=>`<label class="f">${l}<input id="nm" autocomplete="off" value="${esc(v)}" ${x}></label>`
// Kolor podstawowy ma za klucz swoją nazwę, własny ma numer, więc zmiana nazwy nie rusza rzeczy.
const allColors=()=>[...palette.keys(),...store.colors().map(c=>c.id)]
const colorName=c=>palette.has(c)?c:store.get('color',c)?.name||''
const colorHex=c=>palette.get(c)||store.get('color',c)?.hex
const withColor=c=>store.items().filter(x=>(x.colors||[]).includes(c))
const BRAND=`<svg class="logo" viewBox="${VIEW}" aria-hidden="true">${SHAPES}</svg><span>grASIArnia</span>`
const swatch=h=>`<i class="sw1" style="background:${h}"></i>`
const dots=(act,list,on)=>list.map(c=>
  {const n=esc(colorName(c));return btn(act+':'+c,`<i style="background:${colorHex(c)}">${I(P.ok,20)}</i>`,'dot',
  `aria-label="${n}" title="${n}" aria-pressed="${on.includes(c)}"`)}).join('')
const OWN_MAX=8
const group=a=>[...new Set(a.map(x=>x.box))].sort().map(b=>[b,a.filter(x=>x.box===b)])
const listItems=s=>(s?.items||[]).map(i=>store.get('item',i)).filter(x=>x&&!x.deleted)
const cur=()=>store.get('session',ui.ses)
const outItems=()=>store.items().filter(x=>x.out)
function allTags(){
 const n=new Map();for(const x of store.items())for(const t of x.tags||[]){const k=fold(t),v=n.get(k)||{t,n:0};v.n++;n.set(k,v)}
 return [...n.values()].sort((a,b)=>b.n-a.n).map(v=>v.t)
}
const sameTag=(a,b)=>fold(a)===fold(b)
const tidyTag=t=>{t=t.replace(/[,;]/g,' ').replace(/\s+/g,' ').trim().slice(0,40);return allTags().find(k=>sameTag(k,t))||t}
const withTag=t=>store.items().filter(x=>(x.tags||[]).some(k=>sameTag(k,t)))
function toggle(a,v,same=Object.is){return a.some(x=>same(x,v))?a.filter(x=>!same(x,v)):[...a,v]}

/* ---------- widoki ---------- */
// Komputer ma szersze ustawienia i menu z boku.
const wide=matchMedia('(min-width:900px) and (min-height:561px)')
wide.addEventListener('change',()=>{if(signed)draw()})
const seg=(act,list,on,name)=>`<div class="seg" role="group" aria-label="${name}">${
  list.map(([k,t,n])=>btn(act+':'+k,t+(n===undefined?'':` <small>${n}</small>`),'',`aria-pressed="${k===on}"`)).join('')}</div>`
const byBox=a=>group(a).flatMap(g=>g[1])
// Karton i sesja: po wyjętej rzeczy zostaje wyblakłe miejsce ze znaczkiem. Wyjęte zawsze mieszczą się w czterech miniaturkach.
const mosaic=a=>{
 const four=new Set([...a.filter(x=>x.out),...a.filter(x=>!x.out)].slice(0,4))
 return `<span class="mos">${a.filter(x=>four.has(x)).map(x=>x.out?`<span class="away">${pic(x)}<i>${I(P.out,18)}</i></span>`:pic(x)).join('')}</span>`
}
function card(x){
 if(ui.sel){const on=ui.sel.includes(x.id);
   return btn('pick:'+x.id,pic(x)+`<span class="t">${esc(label(x))}<small>Karton ${x.box}</small></span><span class="tick">${I(P.ok,22)}</span>`,
   'card '+(on?'sel':''),`aria-pressed="${on}"`)}
 // Kropki kolorów rzeczy działają tak samo jak duże kropki nad listą.
 const tones=ui.tab==='find'?`<div class="tones">${
   (x.colors||[]).filter(colorHex).map(c=>
   {const n=esc(colorName(c));return btn('tone:'+c,`<i style="background:${colorHex(c)}"></i>`,'tone',
   `aria-label="Filtr koloru: ${n}" title="${n}" aria-pressed="${ui.colors.includes(c)}"`)}).join('')}</div>`:''
 return `<div class="card${tones&&' toned'}">${
   btn('item:'+x.id,pic(x)+`<span class="t">${esc(label(x))}<small>${x.out?'Wyjęte, wraca do '+x.box:'Karton '+x.box}</small></span>`,'open')}${
   btn('flip:'+x.id,x.out?'Odłóż':'Wyjmij','act '+(x.out?'back':''))}${tones}</div>`
}
const grid=a=>`<div class="grid">${a.slice(0,ui.shown).map(card).join('')}</div>${
  a.length>ui.shown?`<div class="stack">${btn('more','Pokaż więcej','sec','id="more"')}</div>`:''}`
function found(){
 let a=store.items()
 if(ui.only)a=a.filter(x=>!x.out)
 if(ui.tag)a=a.filter(x=>(x.tags||[]).some(t=>sameTag(t,ui.tag)))
 a=find(a,ui.q,boxName,colorName)
 if(ui.colors.length){
  const hits=x=>ui.colors.filter(c=>(x.colors||[]).includes(c)).length,first=x=>ui.colors.includes(x.colors?.[0])?1:0
  a=a.filter(hits);if(!ui.q)a.sort((x,y)=>hits(y)-hits(x)||first(y)-first(x))
 }
 return a
}
function results(){
 const a=found(),what=[ui.only&&'w kartonach',ui.q&&'„'+ui.q+'”',ui.tag,...ui.colors.map(colorName)].filter(Boolean).join(' + ')
 if(a.length)return `<div class="bar">${seg('only',[['','Wszystkie'],['1','W kartonach']],ui.only?'1':'','Filtr rekwizytów')}<span>${things(a.length)}${
   ui.colors.length?' · '+esc(ui.colors.map(colorName).join(', ').toLowerCase()):''}</span>${ui.sel?'':btn('select','Wybierz do sesji','link')}</div>`+grid(a)
 return `<div class="empty"><b>Nic nie pasuje</b>${esc(what)}<div class="stack">${btn('clear','Pokaż wszystko','sec')}</div></div>`
}
const album=s=>{
 const a=snaps(s),old=earlier(s)
 return `<section class="snaps">${a.length?`<h3>Zdjęcia z sesji <small>${a.length} z ${SNAPS}</small></h3><div class="grid">${
  a.map((photo,i)=>btn('snapsee:'+photo,pic({photo,name:'Zdjęcie '+(i+1)}))).join('')}</div>`:''}<div class="stack">${
  a.length<SNAPS?btn('sheet:snapadd',a.length?'Dodaj zdjęcia':'Dodaj zdjęcia z sesji','sec'):''}${
  old?btn('snapold','Zobacz zdjęcia z poprzedniej','sec'):''}</div></section>`
}
// Pierwsze wczytanie. Gdy się nie uda, mówi dlaczego i pozwala spróbować jeszcze raz.
function loading(){
 const s=store.status,why=!s.online?'net':s.problem
 if(!why)return '<div class="empty" id="load"><b>Wczytuję Twoje rzeczy…</b></div>'
 const t={net:'Sprawdź internet.',login:'Otwórz Ustawienia, stuknij Wyloguj i zaloguj się jeszcze raz.',phone:'Zwolnij miejsce w pamięci telefonu.'}[why]||
   'Chmura chwilowo nie działa. Spróbuj za chwilę.'
 return `<div class="empty" id="load"><b>Nie mogę wczytać Twoich rzeczy</b>${t} Nic nie zginęło.<div class="stack">${
   btn('retry','Spróbuj jeszcze raz','main')}</div></div>`
}
let shownLoad=''
function load(){const e=$('load'),h=e&&loading();if(e&&h!==shownLoad){shownLoad=h;e.outerHTML=h}}
const V={
find(){
 const all=store.items()
 if(!all.length)return !store.status.ready?loading():
   `<div class="empty"><b>Tu będą Twoje rekwizyty</b>Zacznij od przeniesienia rzeczy ze starej aplikacji albo dodaj pierwsze zdjęcia.<div class="stack">${
   btn('oldapp','Przenieś ze starej aplikacji','main')}${btn('add','Dodaj zdjęcia','sec')}</div></div>`
 const used=new Set(all.flatMap(x=>x.colors||[])),tags=allTags().slice(0,14),none=all.filter(x=>!x.name).length
 return `${ui.sel?`<h2>${ui.target?'Co zabierasz?':'Wybierz rzeczy do sesji'}</h2>`:''}<div class="find">${
   I(P.find)}<input id="q" type="text" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Czego szukasz?" aria-label="Czego szukasz?" value="${
   esc(ui.q)}">${btn('clearq',I(P.x),'hb','aria-label="Wyczyść" id="cl"'+(ui.q?'':' hidden'))}</div>
 <div class="filters"><div class="dots row" style="margin-top:10px" role="group" aria-label="Kolory">${
   dots('color',allColors().filter(c=>used.has(c)||ui.colors.includes(c)),ui.colors)}</div>
 ${tags.length?`<div class="chips row" style="margin-top:0">${
   ['',...tags].map(t=>btn('tag:'+t,esc(t||'Wszystko'),'chip',`aria-pressed="${t?sameTag(ui.tag,t):!ui.tag}"`)).join('')}</div>`:''}</div>
 ${none&&!ui.sel?btn('nameless',`<span>Bez nazwy: ${things(none)}</span>Nazwij`,'notice'):''}<div id="res">${results()}</div>`
},
boxes(){
 const all=store.items()
 if(ui.box){
  const a=all.filter(x=>x.box===ui.box),inn=a.filter(x=>!x.out).length
  return title(boxFull(ui.box),'box:',
    btn('menu',I(P.dots),'ic','aria-label="Więcej o kartonie"'))+(a.length?`<div class="bar"><span>${things(a.length)}${
    inn<a.length?', wyjęte: '+(a.length-inn):''}</span>${btn('boxall',inn?'Wyjmij wszystkie':'Odłóż wszystkie','link')}</div>`+grid(a):
    `<div class="empty"><b>Karton jest pusty</b><div class="stack">${btn('add','Dodaj zdjęcia','main')}</div></div>`)
 }
 const b=store.boxes()
 // Otwarty karton ma coś wyjętego, kompletny ma wszystkie swoje rzeczy w środku.
 const state=k=>{const a=all.filter(x=>x.box===k.id);return !a.length?'empty':a.some(x=>x.out)?'open':'full'},of=m=>m==='all'?b:b.filter(k=>state(k)===m)
 const modes=[['all','Wszystkie'],['full','Kompletne'],['open','Otwarte'],['empty','Puste']].map(([k,t])=>[k,t,of(k).length]),shown=of(ui.mode)
 return `<h2>Kartony</h2>${b.length?seg('mode',modes,ui.mode,'Filtr kartonów'):''}${
   b.length&&!shown.length?`<div class="empty"><b>${
   {full:'Żaden karton nie jest kompletny',open:'Wszystkie rzeczy są w kartonach',empty:'Nie ma pustych kartonów'}[ui.mode]}</b></div>`:b.length?
   `<div class="grid">${shown.map(k=>
   {const a=all.filter(x=>x.box===k.id),o=a.filter(x=>x.out).length;
   return btn('box:'+k.id,mosaic(a)+`<span class="t">${k.id}${k.name?' · '+esc(k.name):''}<small${o?' class="hot"':''}>${
   !a.length?'Pusty':o?'Wyjęte: '+o+' z '+a.length:things(a.length)}</small></span>`,'card')}).join('')}</div>`:
   '<div class="empty"><b>Nie ma jeszcze kartonów</b></div>'}<div class="stack tools">${btn('newbox','Nowy karton','sec')}${
   b.length?btn('print:','Drukuj etykiety i listy','sec'):''}</div>`
},
ses(){
 const s=cur()
 if(s){
  const a=listItems(s),o=a.filter(x=>x.out).length
  return title(s.name,'ses:',btn('sesmenu',I(P.dots),'ic','aria-label="Więcej o sesji"'))+(a.length?`<div aria-live="polite">Zabrane <b>${o} z ${
    a.length}</b></div><div class="prog"><i style="width:${100*o/a.length}%"></i></div><div class="frames">${
    group(a).map(([b,l])=>`<section class="frame" style="--n:${l.length}"><h3 title="${esc(boxFull(b))}"><span>Karton ${b}${
    boxName(b)?` <i>${esc(boxName(b))}</i>`:''}</span><small>Zabrane ${l.filter(x=>x.out).length} z ${l.length}</small></h3><div class="grid">${
    l.map(card).join('')}</div></section>`).join('')}</div><div class="stack tools">${o<a.length?btn('sesout','Zabierz wszystko naraz','sec'):''}${
    btn('change','Dodaj lub usuń rzeczy','sec')}${btn('sespdf','Drukuj listę (PDF)','sec')}</div>`:
    `<div class="empty"><b>Lista jest pusta</b>Wybierz rzeczy, które zabierasz.<div class="stack">${btn('change','Wybierz rzeczy','main')}</div></div>`)+album(s)
 }
 const all=store.sessions(),now=all.filter(s=>!s.done),old=all.filter(s=>s.done)
 const tile=s=>{const a=listItems(s),
   h=(s.done&&snaps(s).length?pic({photo:snaps(s)[0],name:'Zdjęcie z sesji '+s.name}):mosaic(a))+`<span class="t">${esc(s.name)}<small>${
   !a.length?'Lista jest pusta':s.done?things(a.length):'Zabrane '+a.filter(x=>x.out).length+' z '+a.length}</small></span>`
  return s.done?`<div class="card">${btn('ses:'+s.id,h,'open')}${btn('repeat:'+s.id,'Powtórz','act',`aria-label="Powtórz: ${esc(s.name)}"`)}</div>`:
    btn('ses:'+s.id,h,'card')}
 const tiles=(t,l)=>l.length?`<h3>${t}</h3><div class="grid">${l.map(tile).join('')}</div>`:''
 return `<h2>Sesje</h2>${btn('newses','Przygotuj nową sesję','main')}${tiles('Obecne',now)}${tiles('Archiwalne',old)}`
},
out(){
 const a=outItems()
 return `<h2>Wyjęte</h2>`+(a.length?`${btn('back','Odłóż wszystko ('+a.length+')','main')}${grid(byBox(a))}`:
   `<div class="empty"><b>Wszystko jest w kartonach</b>Tu zobaczysz rzeczy zabrane na sesję.</div>`)
}}

/* ---------- okna ---------- */
const boxTiles=(act,skip)=>`<div class="boxes">${
  store.boxes().filter(b=>b.id!==skip).map(b=>btn(act+':'+b.id,b.id+`<small>${esc(b.name||'bez opisu')}</small>`,'bx')).join('')}${
  freeBox()?btn(act+':new','Nowy<small>numer '+freeBox()+'</small>','bx'):''}</div>`
// Kolory i tagi obok zdjęcia, tylko na dużym ekranie.
const facts=x=>{const c=(x.colors||[]).filter(colorHex),t=x.tags||[],line=a=>a.length?`<div class="facts">${a.join('')}</div>`:'';
  return line(c.map(k=>`<span>${swatch(colorHex(k))}${esc(colorName(k))}</span>`))+line(t.map(k=>`<span class="tg">${esc(k)}</span>`))}
function freeBox(){for(let i=1;i<100;i++){const n=String(i).padStart(2,'0');if(!store.get('box',n))return n}}
const W={
item(){const x=store.get('item',ui.id),scan=ui.scanned;
  return pop(label(x),`<div class="hero"><img alt="${esc(label(x))}" data-full="${esc(x.photo)}"></div><div class="side"><p class="where">${
  x.out?scan?'Wraca do: ':'Teraz wyjęte. Wraca do: ':scan?'Jest już odłożone: ':'Leży tu: '}<b>${esc(boxFull(x.box))}</b></p>${facts(x)}${
  scan?x.out?btn('packup','Zapakuj do '+x.box,'main'):btn('scan','Skanuj dalej','main'):
  btn('flip:'+x.id,x.out?'Odłóż do kartonu '+x.box:'Wyjmij','main')}<div class="stack pair">${btn('one:'+x.id,'Dodaj do sesji','sec')}${
  btn('edit','Edytuj','sec')}${btn('sheet:move',x.out?(scan?'Zapakuj do innego kartonu':'Odłóż do innego kartonu'):'Przenieś do innego kartonu',
  'sec')}</div></div>`,'fit thing')},
edit(){const x=store.get('item',ui.id),e=ui.edit,tags=[...e.tags,...allTags().filter(t=>!e.tags.some(k=>sameTag(k,t)))].slice(0,Math.max(16,e.tags.length));
  return pop('Edytuj',`<div class="rev" style="padding:0;background:none">${pic(x)}<div>${btn('onephoto','Zmień zdjęcie','sec')}</div></div>${
  field('Nazwa',e.name,'maxlength="90"')}${btn('hint','Podpowiedz nazwę','link')}<h3>Kolor</h3><div class="dots wrap">${
  dots('ecolor',allColors(),e.colors)}</div>${btn('picker','Pobierz ze zdjęcia','link')}<h3>Okazja i rodzaj</h3><div class="chips">${
  tags.map(t=>btn('etag:'+t,esc(t),'chip',
  `aria-pressed="${e.tags.includes(t)}"`)).join('')}</div><label class="f">Własne słowo<input id="tg" autocomplete="off" maxlength="40" placeholder="np. Komunia" value="${
  esc(e.word||'')}"></label><div class="stack">${btn('del','Usuń tę rzecz','link')}</div><div class="stick">${btn('save','Zapisz','main')}</div>`)},
picker:()=>pop('Pobierz kolor',
  `<div class="hero pick" id="pick"><canvas id="photo" role="img" aria-label="Zdjęcie rzeczy"></canvas><canvas id="loupe" width="132" height="132" hidden></canvas></div><p class="where found" id="found" role="status">Wczytuję zdjęcie…</p><div class="stack" style="margin:0">${
  btn('pickuse','Użyj tego koloru','main','id="pickuse" disabled')}${btn('picknew','Zapisz jako nowy kolor','sec','id="picknew" disabled')}</div>`,'fit'),
newcolor:()=>pop('Nowy kolor',`<p class="where found">${swatch(ui.pick)}<span>Pokaże się przy wyszukiwarce, a nowe zdjęcia dostaną go same.</span></p>${
  field('Jak go nazwać?','','maxlength="24" placeholder="np. Szałwiowy"')}<p id="wrong" class="wrong" role="alert"></p><div class="stack">${
  btn('makecolor','Zapisz kolor','main')}</div>`),
owncolors(){
 const a=store.colors()
 return pop('Własne kolory',`${ui.colorNote?`<div class="notice" role="status"><span>${esc(ui.colorNote)}</span>${btn('colorundo','Cofnij','link')}</div>`:''}${
   a.length?a.map(c=>btn('coloropen:'+c.id,
   `${swatch(c.hex)}<span class="n">${esc(c.name)}</span><small style="font-weight:400">${things(withColor(c.id).length)}</small>`,
   'item" style="min-height:60px;padding-left:16px')).join(''):
   '<div class="empty"><b>Nie ma jeszcze własnych kolorów</b>Otwórz rzecz, stuknij Edytuj, a pod kolorami „Pobierz ze zdjęcia”.</div>'}`)
},
owncolor(){const c=store.get('color',ui.color);
  return pop('Kolor „'+c.name+'”',
  `<p class="where found">${swatch(c.hex)}<span>Ma go: ${things(withColor(c.id).length)}.</span></p>${
  field('Nazwa koloru',c.name,'maxlength="24"')}<p id="wrong" class="wrong" role="alert"></p><div class="stack">${btn('colorsave','Zapisz nazwę','main')}${
  btn('colordel','Usuń kolor','sec')}</div><p class="sim">Po usunięciu te rzeczy dostaną najbliższy kolor: ${closest(c.hex,true).id}.</p>`)},
move:()=>pop('Do którego kartonu?',boxTiles('moveto',store.get('item',ui.id).box)),
choose:()=>pop('Do której sesji?',
  `<div class="stack" style="margin:0">${store.sessions().filter(s=>!s.done).map(s=>btn('into:'+s.id,esc(s.name),'sec')).join('')}${
  btn('sheet:newses','Nowa sesja','main')}</div>`),
newses(){const y=new Date().getFullYear(),m=new Date().getMonth(),n=[['Wielkanoc '+(m>4?y+1:y)],['Komunie '+(m>5?y+1:y)],['Boże Narodzenie '+y],['Noworodki']];
  return pop('Nowa sesja',`${field('Jak ją nazwać?','','maxlength="60" placeholder="np. Wielkanoc"')}<div class="chips">${
  n.map(t=>btn('name:'+t,t,'chip')).join('')}</div><div class="stack">${
  btn('makeses',ui.sel?.length?'Utwórz i dodaj ('+ui.sel.length+')':'Dalej: wybierz rzeczy','main')}</div>`)},
sesmenu:()=>pop(cur().name,`<div class="stack" style="margin:0">${btn('sheet:sesname','Zmień nazwę','sec')}${btn('repeat:'+ui.ses,'Powtórz tę sesję','sec')}${
  cur().done?btn('sesdone:','Przywróć do obecnych','sec'):btn('sesdone:1','Zakończ sesję','sec')}${btn('delses','Usuń sesję','link')}</div>`),
sesname:()=>pop('Nazwa sesji',`${field('Nazwa',cur().name,'maxlength="60"')}<div class="stack">${btn('saveses','Zapisz','main')}</div>`),
back(){const a=backList();return pop('Co wraca gdzie',
  group(a).map(([b,l])=>`<h3>${esc(boxFull(b))}: ${things(l.length)}</h3><div class="shots" style="margin:0">${
  l.map(pic).join('')}</div>`).join('')+`<div class="stack">${btn('backok','Gotowe, odłożone','main')}</div>`)},
add:()=>pop(ui.addBox?'Dodaj do kartonu '+ui.addBox:'Dodaj rzeczy',
  `<div class="two">${btn('shoot',I(P.cam,38)+'Aparat')}${
  btn('gallery',I(P.pics,38)+'Z galerii')}</div><p id="busy" class="sim"></p><div class="shots" id="strip"></div><div class="stack" id="next"></div>`),
shoot:()=>pop('Zrób zdjęcia',`<div class="cam" id="cam"><video playsinline muted></video><p id="camsay">Włączam aparat…</p></div><div class="shots" id="strip"></div><div class="stack" style="margin:0">${
  btn('snap','Zrób zdjęcie','main')}<div id="next"></div></div>`,'fit'),
snapadd:()=>pop('Dodaj zdjęcia z sesji',`<div class="two">${btn('sheet:snapcam',I(P.cam,38)+'Aparat')}${
  btn('snapfiles',I(P.pics,38)+'Z galerii')}</div><p id="busy" class="sim">Możesz dodać jeszcze: ${SNAPS-snaps(cur()).length}. Tych zdjęć nie wysyłamy do rozpoznawania.</p>`),
snapcam:()=>pop('Zdjęcia z sesji',`<div class="cam" id="cam"><video playsinline muted></video><p id="camsay">Włączam aparat…</p></div><div class="shots" id="snapstrip"></div>
  <div class="stack" style="margin:0">${btn('snap','Zrób zdjęcie','main','id="snapbtn"')}${btn('close','Gotowe','sec')}</div>`,'fit'),
snapsee(){const s=store.get('session',ui.snapses),a=snaps(s),i=a.indexOf(ui.snap);
  return pop(s.name,`<div class="hero"><img alt="Zdjęcie ${i+1} z sesji" data-full="${esc(ui.snap)}"></div><p class="where" role="status">Zdjęcie ${i+1} z ${a.length}</p>${
  a.length>1?`<div class="two flat">${btn('snapgo:-1','Poprzednie','sec')}${btn('snapgo:1','Następne','sec')}</div>`:''}${
  ui.snapses===ui.ses?`<div class="stack" style="margin:0">${btn('snapdel','Usuń to zdjęcie','link')}</div>`:''}`,'fit')},
sesdel:()=>pop('Usunąć sesję?',`<p class="where">Razem z sesją znikną jej zdjęcia: ${snaps(cur()).length}. Rzeczy zostaną w katalogu.</p><div class="stack">${
  btn('sheet:sesmenu','Nie, zostaw','main')}${btn('delsesok','Tak, usuń sesję','sec')}</div>`),
pack:()=>pop('Do którego kartonu?',boxTiles('pack')),
review(){const tags=allTags().slice(0,8);
  return pop(draft.length===1?'Sprawdź nazwę':'Sprawdź nazwy',
  `<div id="revs">${draft.map(rev).join('')}</div>${
  draft.length>1&&tags.length?`<h3>Dodaj do wszystkich</h3><div class="chips">${
  tags.map(t=>btn('alltag:'+t,esc(t),'chip',`aria-pressed="${draft.every(d=>d.tags.includes(t))}"`)).join('')}</div>`:''}<div class="stick">${
  btn('finish',ui.naming?'Zapisz':'Gotowe, dodaj ('+draft.length+')','main')}</div>`)},
scan:()=>pop('Skanuj',`<div class="cam" id="cam"><video playsinline muted></video><div class="aim"></div><p id="camsay">Włączam aparat…</p></div><p class="where" style="margin:14px 0 0" role="status">${
  ui.packed?`<b>${esc(ui.packed)}</b>`:'Kod kartonu otworzy się sam. Rekwizyt ustaw w ramce i stuknij przycisk.'}</p><div class="stack">${
  btn('guess','Rozpoznaj rekwizyt','main')}</div>`,'fit'),
guess:()=>pop('Rozpoznaję…',`<p class="where" id="busy">Porównuję zdjęcia.</p><div class="prog"><i id="bar" style="width:4%"></i></div><div class="stack">${
  btn('scan','Anuluj','sec')}</div>`),
options(){const a=ui.options.map(i=>store.get('item',i)).filter(Boolean);
  return pop(a.length?'Czy to któraś z tych rzeczy?':'Nie rozpoznaję tej rzeczy',
  a.map(x=>btn('item:'+x.id,pic(x)+`<span class="n">${esc(label(x))}<small style="display:block;font-weight:400">${esc(boxFull(x.box))}</small></span>`,
  'item')).join('')+`<div class="stack">${ui.pool==='out'?btn('guessall','Szukaj we wszystkich rzeczach',a.length?'sec':'main'):''}${
  btn('scan','Spróbuj jeszcze raz',a.length||ui.pool==='out'?'sec':'main')}${btn('tab:find','Poszukam po nazwie','sec')}</div>`)},
nobox:()=>pop('Karton '+ui.newBox,
  `<p class="where">Tego kartonu nie ma jeszcze w aplikacji.</p><div class="stack">${btn('makebox:'+ui.newBox,'Dodaj karton '+ui.newBox,'main')}${
  btn('scan','Skanuj dalej','sec')}</div>`),
menu:()=>pop(boxFull(ui.box),`<div class="stack" style="margin:0">${btn('add','Dodaj zdjęcia','sec')}${btn('sheet:boxname','Zmień opis','sec')}${
  btn('print:'+ui.box,'Drukuj etykietę lub listę','sec')}${store.items().some(x=>x.box===ui.box)?'':btn('delbox','Usuń pusty karton','link')}</div>`),
boxname:()=>pop('Opis kartonu '+ui.box,
  `${field('Co jest w środku?',boxName(ui.box),'maxlength="40"')}<div class="stack">${btn('savebox','Zapisz','main')}</div>`),
print(){const n=ui.print.length,all=store.boxes();
  return pop('Drukuj',`${all.length>1?`<div class="bar"><span>Wybrane kartony: ${n} z ${all.length}</span>${
  btn('printall',n===all.length?'Odznacz':'Wszystkie','link')}</div><div class="boxes">${
  all.map(b=>btn('printbox:'+b.id,b.id+`<small>${esc(b.name||'bez opisu')}</small>`,'bx',`aria-pressed="${ui.print.includes(b.id)}"`)).join('')}</div>`:
  ''}<div class="stick stack">${btn('pdf:labels','Etykiety z kodem QR (PDF)','main',n?'':'disabled')}${
  btn('pdf:contents','Lista zawartości ze zdjęciami (PDF)','main',n?'':'disabled')}</div>`)},
wait:()=>pop(ui.wait,`<p class="where" id="busy">Przygotowuję…</p><div class="prog"><i id="bar" style="width:4%"></i></div>`),
file(){const f=ui.file;return pop('Gotowe',
  `<p class="where">${esc(f.note||f.name)}</p><a class="main" style="display:grid;place-items:center;text-decoration:none" href="${f.url}" download="${
  esc(f.name)}">Zapisz plik</a><div class="stack">${
  navigator.canShare?.({files:[f.file]})?btn('share','Udostępnij lub drukuj','sec'):f.file.type==='application/pdf'?
  `<a class="sec" style="display:grid;place-items:center;text-decoration:none" target="_blank" href="${f.url}">Otwórz i drukuj</a>`:''}</div>`)},
set:()=>wide.matches?pop('Ustawienia',`<div class="cols">${[
 ['Katalog',btn('tags','Tagi ('+allTags().length+')','sec')+btn('owncolors','Własne kolory ('+store.colors().length+')','sec')+btn('print:',
   'Drukuj etykiety i listy','sec')+btn('sheet:trash','Kosz ('+store.trash().length+')','sec')],
 ['Kopia i dane',btn('backup','Zapisz kopię zapasową','sec')+btn('zips','Wczytaj kopię zapasową','sec')+btn('oldapp','Przenieś rzeczy ze starej aplikacji',
   'sec')+'<p class="sim"><span id="space"></span></p>'],
 ['Aplikacja',`<button type="button" class="sw" role="switch" data-a="big" aria-checked="${
   pref.get('big')==='1'}">Większe litery<i></i></button>`+btn('update','Sprawdź aktualizację',
   'sec')+(installed()?'':btn('install','Zainstaluj aplikację','sec'))+`<p class="sim">Wersja ${VERSION}</p>`],
 ['Konto',btn('sheet:pass','Zmień hasło','sec')+btn('logout','Wyloguj','sec')]
].map(([t,h])=>`<section><h3>${t}</h3><div class="stack rows">${h}</div></section>`).join('')}</div>`,'settings'):
  pop('Ustawienia',`<button type="button" class="sw" role="switch" data-a="big" aria-checked="${
  pref.get('big')==='1'}">Większe litery<i></i></button><div class="stack">${btn('print:','Drukuj etykiety i listy','sec')}${
  btn('backup','Zapisz kopię zapasową','sec')}${btn('sheet:trash','Kosz ('+store.trash().length+')','sec')}${btn('sheet:pass','Zmień hasło','sec')}${
  btn('logout','Wyloguj','sec')}</div><details><summary>Więcej</summary><div class="stack" style="margin:0">${
  installed()?'':btn('install','Zainstaluj aplikację','sec')}${btn('tags','Tagi ('+allTags().length+')','sec')}${
  btn('owncolors','Własne kolory ('+store.colors().length+')','sec')}${btn('update','Sprawdź aktualizację','sec')}${
  btn('zips','Wczytaj kopię zapasową','sec')}${btn('oldapp','Przenieś rzeczy ze starej aplikacji','sec')}</div><p class="sim">Wersja ${
  VERSION}. <span id="space"></span></p></details>`),
install(){
 const a=navigator.userAgent,ios=/iPhone|iPad/.test(a)||/Macintosh/.test(a)&&navigator.maxTouchPoints>1
 const steps=ios?['Otwórz tę stronę w Safari.','Stuknij Udostępnij (kwadrat ze strzałką w górę).','Wybierz „Do ekranu początkowego”.']
 :/SamsungBrowser/.test(a)?['Stuknij menu ☰ na dole ekranu.','Wybierz „Dodaj stronę do”.','Wybierz „Ekran startowy”.']
 :/Android/.test(a)?['Otwórz tę stronę w przeglądarce Chrome.','Stuknij ⋮ w prawym górnym rogu.','Wybierz „Dodaj do ekranu głównego”.']
 :['Otwórz tę stronę w Chrome albo Edge.','Kliknij ikonę instalacji po prawej stronie paska adresu.','Potwierdź „Zainstaluj”.']
 return pop('Jak zainstalować',`<ol class="where" style="padding-left:26px">${
   steps.map(t=>`<li style="margin-bottom:10px">${
   t}</li>`).join('')}</ol><p class="sim">Jeśli aplikacja jest już zainstalowana, znajdziesz ją na liście aplikacji w urządzeniu.</p><div class="stack">${
   btn('close','Rozumiem','main')}</div>`)
},
tags(){
 const a=allTags().sort((x,y)=>x.localeCompare(y,'pl'))
 return pop('Tagi',`${ui.tagNote?`<div class="notice" role="status"><span>${esc(ui.tagNote)}</span>${btn('tagundo','Cofnij','link')}</div>`:a.length?
   '<p class="where">Stuknij tag, żeby go usunąć albo zmienić.</p>':''}${
   a.length?a.map(t=>btn('tagopen:'+t,`<span class="n">${esc(t)}</span><small style="font-weight:400">${things(withTag(t).length)}</small>`,
   'item" style="min-height:60px;padding-left:16px')).join(''):'<div class="empty"><b>Nie ma żadnych tagów</b></div>'}`)
},
tagedit(){const n=withTag(ui.tagOld).length;
  return pop('Tag „'+ui.tagOld+'”',
  `<p class="where">Ma go: ${things(n)}.</p>${field('Nazwa tagu',ui.tagOld,'maxlength="40"')}<div class="stack">${btn('tagsave','Zapisz nazwę','main')}${
  btn('tagdel','Usuń tag','sec')}</div><p class="sim">Usunięcie tagu nie usuwa rzeczy ani zdjęć.</p>`)},
trash(){const a=store.trash();return pop('Kosz',
  a.length?a.map(x=>`<div class="item">${pic(x)}<span class="n">${esc(label(x))}</span>${
  btn('restore:'+x.id,'Przywróć','link')}</div>`).join('')+`<div class="stack">${btn('sheet:purge','Opróżnij kosz','link')}</div>`:
  '<div class="empty"><b>Kosz jest pusty</b></div>')},
purge:()=>pop('Usunąć na zawsze?',
  `<p class="where">Tych zdjęć nie da się potem odzyskać: ${store.trash().length}.</p><div class="stack">${btn('sheet:trash','Nie, zostaw','main')}${
  btn('purgeok','Tak, usuń na zawsze','sec')}</div>`),
pass:()=>pop('Nowe hasło',`<form id="passform"><label class="f">Wpisz nowe hasło<input id="pw" type="password" minlength="8" required autocomplete="new-password"></label><p class="err" id="err"></p><div class="stack"><button class="main">Zapisz hasło</button></div></form>`),
bye:()=>pop('Nie wszystko jest wysłane',
  `<p class="where">${store.status.problem==='login'?'Część zmian jest tylko w tym telefonie. Zostaną tu i wyślą się, gdy zalogujesz się ponownie.':
  'Część zmian jest tylko w tym telefonie. Połącz się z internetem i poczekaj chwilę.'}</p><div class="stack">${btn('close','Zostań','main')}${
  btn('logoutok','Wyloguj mimo to','sec')}</div>`)
}
const rev=(d,i)=>`<div class="rev" data-i="${i}">${pic(d)}<div><input data-rev="${
  i}" aria-label="Nazwa" maxlength="90" autocomplete="off" placeholder="Nazwa" value="${esc(d.name)}"><small>${
  d.wait?'Rozpoznaję…':d.name?'':'Wpisz nazwę albo zostaw na później.'}</small></div>${
  d.tags.length?`<div class="chips">${d.tags.map(t=>btn('dtag:'+i+':'+t,esc(t)+' ×','chip',`aria-label="Usuń słowo ${esc(t)}"`)).join('')}</div>`:''}</div>`
const backList=()=>ui.tab==='ses'&&ui.ses?listItems(cur()).filter(x=>x.out):outItems()

/* ---------- rysowanie ---------- */
const seen=new IntersectionObserver(es=>
  {for(const e of es)if(e.isIntersecting){seen.unobserve(e.target);if(e.target.id==='more')A.more();else paint(e.target)}},{rootMargin:'400px'})
async function paint(im){
 const id=im.dataset.p
 try{const u=await store.photoUrl(id);if(im.dataset.p===id){im.src=u;delete im.dataset.p}}catch{}
}
function pictures(root){
 for(const im of root.querySelectorAll('img[data-p]'))seen.observe(im)
 const m=root.querySelector('#more');if(m)seen.observe(m)
 const f=root.querySelector('img[data-full]')
 if(f){
  const id=f.dataset.full,u=store.cachedUrl(id);if(u)f.src=u;else store.photoUrl(id).then(v=>{if(!f.src)f.src=v}).catch(()=>{})
  store.photo(id,'full').then(b=>{const v=URL.createObjectURL(b);f.onload=()=>URL.revokeObjectURL(v);f.src=v}).catch(()=>{})
 }
}
function draw(top){
 if(!signed)return
 if(ui.tab==='boxes'&&ui.box&&!store.get('box',ui.box))ui.box=null
 if(ui.ses&&!cur())ui.ses=null
 if(ui.target&&!store.get('session',ui.target)){ui.target=null;ui.sel=null}
 const v=$('view'),y=v.scrollTop,focus=document.activeElement?.dataset?.a
 document.body.classList.toggle('big',pref.get('big')==='1')
 $('top').innerHTML='<strong>'+BRAND+'</strong>'+(H.length?btn('undo',I(P.undo,22)+'Cofnij','hb undo'):'')+btn('add',I(P.plus,22)+'Dodaj',
   'hb dark')+btn('sheet:set',I(P.gear),'hb','aria-label="Ustawienia"')
 $('top').className=H.length?'u':'';v.innerHTML=!store.status.ready&&!store.items().length&&!store.boxes().length?loading():V[ui.tab]()
 shownLoad=$('load')?loading():''
 const n=outItems().length,t=(k,l,i)=>btn('tab:'+k,I(P[i])+l+(k==='out'&&n?`<i>${n}</i>`:''),'',ui.tab===k?'aria-current="page"':'')
 $('nav').innerHTML='<strong>'+BRAND+'</strong>'+t('find','Szukaj','find')+t('boxes','Kartony','box')+btn('scan',I(P.scan)+'Skanuj','scan')+t('ses','Sesje',
   'cal')+t('out','Wyjęte','out')+btn('add',I(P.plus)+'Dodaj','desk')+btn('sheet:set',I(P.gear)+'Ustawienia','desk')+btn('undo',I(P.undo)+'Cofnij','desk undo',
   H.length?'':'disabled')
 let f=''
 if(ui.sel)f=btn('cancel','Anuluj','sec')+btn('addsel',ui.target?'Gotowe ('+ui.sel.length+')':'Dodaj do sesji ('+ui.sel.length+')','main',
   ui.sel.length||ui.target?'':'disabled')
 else if(ui.tab==='ses'&&ui.ses&&listItems(cur()).some(x=>x.out))f=btn('back','Po sesji: odłóż wszystko',
   listItems(cur()).every(x=>x.out)?'main':'sec" style="flex:1')
 $('foot').className=f?'foot':'';$('foot').innerHTML=f;$('nav').style.display=ui.sel?'none':'';$('nav').inert=!!ui.sel
 v.scrollTop=top?0:y;pictures(v);net()
 if(focus&&document.activeElement===document.body)document.querySelector(`#app [data-a="${CSS.escape(focus)}"]`)?.focus({preventScroll:true})
 sheet();route()
}
let opener=''
function sheet(){
 if(ui.sheet&&!shownSheet)opener=document.activeElement?.dataset?.a||''
 const s=ui.sheet,same=s===shownSheet,box=$('over').querySelector('.sheet'),y=same&&box?box.scrollTop:0
 if(!same||!['scan','shoot','snapcam'].includes(s))camera.stop()
 $('over').innerHTML=s?W[s]():'';$('app').inert=!!s
 if(s){
  if(!same)hush()
  const n=$('over').querySelector('.sheet');n.scrollTop=y;pictures(n)
  if(!same)n.querySelector('.ic').focus({preventScroll:true})
  After[s]?.()
 }else if(shownSheet&&document.activeElement===document.body){
  // Po zamknięciu okna klawiatura wraca do przycisku, który je otworzył.
  const from=opener&&[...document.querySelectorAll(`#app [data-a="${CSS.escape(opener)}"]`)].find(b=>b.offsetParent&&!b.disabled);
    (from||$('view')).focus({preventScroll:true})
 }
 shownSheet=s
}
function open(s){ui.sheet=s;sheet();route()}
function hush(){clearTimeout(timer);$('say').innerHTML=''}
function say(t,quiet){
 // Zwykłe działania widać na ekranie, a cofa je przycisk u góry. Na dole pokazują się tylko ważne informacje.
 hush();$('say').innerHTML=quiet?`<span class="sr">${esc(t)}</span>`:`<div class="toast"><span>${esc(t)}</span></div>`
 timer=setTimeout(hush,Math.max(4000,t.length*70))
}
let slow
function net(){
 const s=store.status,n=$('net');let t='',c='net'
 if(s.broken){t='Telefon nie zapisuje zmian. Zwolnij miejsce w pamięci telefonu.';c='net bad'}
 else if(!s.online)t='Bez internetu. Możesz normalnie pracować, wyślę później.'
 else if(s.problem&&s.pending){
  const x=s.stuck,safe=' Zmiany są zapisane w telefonie'
  t={net:'Słaby internet.'+safe+', wyślę je później.',
   server:'Chmura chwilowo nie działa.'+safe+', wyślę je później.',
   login:'Chmura nie przyjmuje zmian. Otwórz Ustawienia, stuknij Wyloguj i zaloguj się jeszcze raz.'+safe+'.',
   full:'W chmurze brakuje miejsca. Opróżnij kosz w Ustawieniach.'+safe+'.',
   refused:'Chmura nie przyjęła jednej zmiany: '+(x?{box:'karton '+x.id,session:'sesja „'+x.name+'”',color:'kolor „'+x.name+'”'}[x.kind]||label(x):
     '')+'. Popraw nazwę i zapisz jeszcze raz. Reszta działa normalnie.',
   phone:'Telefon nie zapisuje zmian. Zwolnij miejsce w pamięci telefonu.',
   file:x?.kind==='session'?'Brakuje zdjęcia w sesji „'+x.name+'”. Usuń je i dodaj jeszcze raz.':x?.deleted?'Brakuje zdjęcia rzeczy z kosza: '+label(x)+'. Opróżnij kosz w Ustawieniach.':
     'Brakuje zdjęcia: '+(x?label(x):'')+'. Otwórz tę rzecz, stuknij Edytuj i zmień zdjęcie.'}[s.problem]
  if(s.problem==='phone')c='net bad'
 }
 if(t&&s.pending)t+=' Czeka na wysłanie: '+store.waiting()+'.'
 n.className=t?c:'';if(n.textContent!==t)n.textContent=t
}
let down=false,late=false
addEventListener('pointerdown',()=>{down=true},true)
for(const e of ['pointerup','pointercancel'])addEventListener(e,()=>{down=false;if(late)setTimeout(remote,60)},true)
function remote(){
 // Zmiany z drugiego urządzenia nie przerywają pisania ani stuknięcia.
 if(!signed)return
 if(down||ui.sheet){late=true;return}
 late=false
 if(document.activeElement?.id==='q'){$('res').innerHTML=results();pictures($('res'));return}
 draw()
}
store.onChange(w=>{if(w==='local')return;if(w==='status'||w==='error'){if(signed){net();load()}return}remote()})

/* ---------- przycisk Wstecz w telefonie ---------- */
let depth=0,skipping=false
const wanted=()=>(ui.tab!=='find')+!!((ui.tab==='boxes'&&ui.box)||(ui.tab==='ses'&&ui.ses))+!!ui.sel+!!ui.sheet
function route(){
 if(skipping)return
 const w=wanted()
 while(depth<w)history.pushState({d:++depth},'')
 if(depth>w){skipping=true;const by=w-depth;depth=w;history.go(by)}
}
addEventListener('popstate',()=>{
 if(skipping){skipping=false;route();return}
 if(!signed||!depth)return
 depth--
 if(ui.sheet)A.close();else if(ui.sel)A.cancel();else if(ui.box&&ui.tab==='boxes')A.box('');else if(ui.ses&&ui.tab==='ses')A.ses('');
   else if(ui.tab!=='find')A.tab('find')
})

/* ---------- działania ---------- */
// what: co powie „Cofnij”, np. „wyjęcie: Królik”. trash: cofnięte dodanie ma trafić do kosza.
function remember(r,what,trash){if(r){H.push({back:r.back,what,trash});if(H.length>40)H.shift()}}
function act(changes,msg,what,trash){
 const r=store.change(changes);remember(r,what,trash)
 ui.sheet=null;draw();if(msg)say(msg,!!r)
 return r
}
const setItems=(list,set)=>list.map(x=>({kind:'item',id:x.id,set}))
const putBack=list=>setItems(list,{out:false})
const newBoxChange=b=>store.get('box',b)?[]:[{kind:'box',id:b,set:{name:''}}]
const showBox=b=>{ui.mode='all';ui.tab='boxes';ui.box=b;ui.sel=null;ui.target=null;ui.shown=60}
const A={
retry(){store.status.problem='';load();store.sync()},
tab(k){const f=fresh();ui={...f,tab:k,q:ui.q,tag:ui.tag,colors:ui.colors,only:ui.only,mode:ui.mode};
  if(k==='find'&&ui.sheet!==undefined)ui.sheet=null;draw(true)},
only(v){ui.only=!!v;ui.shown=60;draw()},
mode(m){ui.mode=m;draw(true)},
clear(){ui.only=false;ui.q='';ui.tag='';ui.colors=[];ui.shown=60;draw(true)},
clearq(){ui.q='';ui.shown=60;draw(true);$('q')?.focus()},
tag(t){ui.tag=sameTag(ui.tag,t)?'':t;ui.shown=60;bars()},
color(c){ui.colors=toggle(ui.colors,c);ui.shown=60;bars()},
tone(c){A.color(c);$('view').scrollTop=0},
more(){ui.shown+=60;draw()},
select(){ui.sel=[];ui.target=null;draw()},
cancel(){const t=ui.target;ui.sel=null;ui.target=null;if(t){ui.tab='ses';ui.ses=t}draw(true)},
pick(i){ui.sel=toggle(ui.sel,i);draw()},
addsel(){if(!ui.target)return open('choose');const s=store.get('session',ui.target),keep=(s.items||[]).filter(i=>ui.sel.includes(i));
  into(s.id,store.mergeList(ui.start,[...ui.sel.filter(i=>!keep.includes(i)),...keep],s.items),'Lista zapisana: '+things(ui.sel.length))},
into(id){const s=store.get('session',id),n=ui.sel.filter(i=>!s.items?.includes(i));into(id,[...n,...(s.items||[])],'Dodano do sesji: '+things(n.length))},
one(i){ui.sel=[i];ui.single=true;open(store.sessions().some(s=>!s.done)?'choose':'newses')},
item(i){ui.scanned=['guess','options'].includes(ui.sheet);ui.id=i;open('item')},
sheet(s){open(s)},
edit(){const x=store.get('item',ui.id);ui.edit={name:x.name||'',tags:[...(x.tags||[])],colors:[...(x.colors||[])]};open('edit')},
keepName(){if($('nm')&&ui.edit)ui.edit.name=$('nm').value;if($('tg')&&ui.edit)ui.edit.word=$('tg').value},
picker(){A.keepName();ui.pick=null;open('picker')},
pickuse(){useColor(closest(ui.pick).id)},
picknew(){open('newcolor');$('nm').focus()},
makecolor(){
 const name=colorTitle();if(!name)return
 const id=uid();act([{kind:'color',id,set:{name,hex:ui.pick,at:Date.now()}}],'Dodano kolor '+name,'dodanie koloru „'+name+'”');useColor(id)
},
owncolors(){ui.colorNote='';open('owncolors')},
coloropen(c){ui.color=c;open('owncolor')},
colorsave(){
 const c=store.get('color',ui.color),name=colorTitle(c.id);if(!name)return
 if(name!==c.name){act([{kind:'color',id:c.id,set:{name}}],'','zmianę nazwy koloru „'+c.name+'”');ui.colorNote='Zmieniono na „'+name+'”.'}
 open('owncolors')
},
colordel(){
 const c=store.get('color',ui.color),to=closest(c.hex,true).id
 ui.colors=ui.colors.filter(k=>k!==c.id)
 act([...[...store.items(),...store.trash()].filter(x=>x.colors?.includes(c.id)).map(x=>
   ({kind:'item',id:x.id,set:{colors:[...new Set(x.colors.map(k=>k===c.id?to:k))]}})),{kind:'color',id:c.id,set:{gone:true}}],'',
   'usunięcie koloru „'+c.name+'”')
 ui.colorNote='Usunięto kolor „'+c.name+'”.';open('owncolors')
},
colorundo(){A.undo();ui.colorNote='';open('owncolors')},
etag(t){A.keepName();const own=$('tg').value;ui.edit.tags=toggle(ui.edit.tags,t,sameTag);sheet();$('tg').value=own},
ecolor(c){A.keepName();const own=$('tg').value;ui.edit.colors=ui.edit.colors.includes(c)?ui.edit.colors.filter(k=>k!==c):[...ui.edit.colors,c].slice(-3);
  sheet();$('tg').value=own},
async hint(){
 const id=ui.id,b=$('over').querySelector('[data-a=hint]');b.textContent='Rozpoznaję…';b.disabled=true
 const r=await ai.suggest(await store.photo(store.get('item',id).photo,'full').catch(()=>null),allTags())
 if(ui.sheet!=='edit'||ui.id!==id)return
 if(!r){b.disabled=false;b.textContent='Podpowiedz nazwę';return say('Teraz nie mogę podpowiedzieć. Wpisz nazwę ręcznie.')}
 A.keepName();const own=$('tg').value;ui.edit.name=r.name;for(const t of r.tags.map(tidyTag))if(!ui.edit.tags.some(k=>sameTag(k,t)))ui.edit.tags.push(t);
   sheet();$('tg').value=own
},
save(){A.keepName();const own=tidyTag($('tg').value),e=ui.edit;if(own&&!e.tags.some(t=>sameTag(t,own)))e.tags.push(own);
  act([{kind:'item',id:ui.id,set:{name:e.name.trim(),tags:e.tags,colors:e.colors}}],'Zapisane','zmianę: '+label(store.get('item',ui.id)))},
onephoto(){$('one').value='';$('one').click()},
del(){act([{kind:'item',id:ui.id,set:{deleted:true,out:false}}],'Przeniesione do kosza','usunięcie: '+label(store.get('item',ui.id)))},
restore(i){const x=store.get('item',i);
  act([{kind:'item',id:i,set:{deleted:false}},...newBoxChange(x.box)],'Przywrócone do kartonu '+x.box,'przywrócenie z kosza: '+label(x))},
async purgeok(){const a=store.trash();ui.sheet=null;await store.purge(a);H=[];draw();say('Kosz opróżniony')},
moveto(b){if(b==='new')b=freeBox();
  const x=store.get('item',ui.id),
  go=()=>act([...newBoxChange(b),{kind:'item',id:x.id,set:{box:b,out:false}}],(x.out?'Odłożone do kartonu ':'Przeniesione do kartonu ')+b,
  (x.out?'odłożenie: ':'przeniesienie: ')+label(x));ui.scanned&&x.out?packed(b,go):go()},
flip(i){const x=store.get('item',i);
  if(x)act([{kind:'item',id:i,set:{out:!x.out}}],x.out?'Odłożone do kartonu '+x.box:'Wyjęte z kartonu '+x.box,(x.out?'odłożenie: ':'wyjęcie: ')+label(x))},
box(b){ui.tab='boxes';ui.box=b||null;ui.sheet=null;ui.sel=null;ui.shown=60;draw(true)},
menu(){open('menu')},
savebox(){act([{kind:'box',id:ui.box,set:{name:$('nm').value.trim()}}],'Zapisane','zmianę opisu kartonu '+ui.box)},
newbox(){A.makebox(freeBox())},
makebox(b){if(!b)return say('Są już wszystkie kartony od 01 do 99.');showBox(b);act(newBoxChange(b),'Dodano karton '+b,'dodanie kartonu '+b);open('boxname');
  $('nm').focus()},
delbox(){const b=ui.box;ui.box=null;act([{kind:'box',id:b,set:{gone:true}}],'Usunięto karton '+b,'usunięcie kartonu '+b)},
boxall(){const a=store.items().filter(x=>x.box===ui.box),o=a.some(x=>!x.out),list=a.filter(x=>!!x.out!==o),n=things(list.length);
  act(setItems(list,{out:o}),(o?'Wyjęte: ':'Odłożone: ')+n,(o?'wyjęcie: ':'odłożenie: ')+n)},
ses(i){ui.tab='ses';ui.ses=i||null;ui.sheet=null;ui.sel=null;draw(true)},
newses(){ui.sel=null;open('newses')},
sesmenu(){open('sesmenu')},
name(t){$('nm').value=t},
makeses(){
 const v=$('nm').value.trim();if(!v){$('nm').focus();return say('Wpisz nazwę albo wybierz jedną z podpowiedzi.')}
 let s=store.sessions().find(z=>!z.done&&fold(z.name)===fold(v)),id=s?.id||uid()
 const sel=ui.sel||[],items=[...sel,...(s?.items||[]).filter(i=>!sel.includes(i))];ui.single=false;ui.sel=null
 if(!s||sel.length)act([{kind:'session',id,set:{name:s?.name||v,items,done:false,at:s?.at||Date.now()}}],sel.length?'Dodano do sesji: '+things(sel.length):'',
   s?'dodanie do sesji „'+s.name+'”':'nową sesję „'+v+'”')
 ui.sheet=null;ui.ses=id;ui.tab='ses';if(sel.length)draw(true);else A.change()
},
change(){ui.only=false;const s=cur();ui.target=s.id;ui.sel=listItems(s).map(x=>x.id);ui.start=[...ui.sel];ui.tab='find';ui.sheet=null;ui.q='';ui.tag='';
  ui.colors=[];ui.shown=60;draw(true)},
saveses(){const v=$('nm').value.trim();if(v)act([{kind:'session',id:ui.ses,set:{name:v}}],'Zapisane','zmianę nazwy sesji „'+cur().name+'”')},
sesdone(v){act([{kind:'session',id:ui.ses,set:{done:!!v}}],v?'Sesja zakończona':'Sesja jest znów na liście',
  (v?'zakończenie sesji „':'przywrócenie sesji „')+cur().name+'”')},
snapfiles(){$('snaps').value='';$('snaps').click()},
snapsee(i){ui.snap=i;ui.snapses=ui.ses;open('snapsee')},
snapold(){const s=earlier(cur());ui.snapses=s.id;ui.snap=snaps(s)[0];open('snapsee')},
snapgo(d){
 const a=snaps(store.get('session',ui.snapses));ui.snap=a[(a.indexOf(ui.snap)+(+d)+a.length)%a.length];sheet()
 $('over').querySelector(`[data-a="snapgo:${d}"]`)?.focus({preventScroll:true})
},
snapdel(){const s=cur();act([{kind:'session',id:s.id,set:{photos:snaps(s).filter(i=>i!==ui.snap)}}],'Usunięto zdjęcie','usunięcie zdjęcia z sesji „'+s.name+'”')},
delses(){snaps(cur()).length?open('sesdel'):A.delsesok()},
delsesok(){const id=ui.ses,name=cur().name;ui.ses=null;act([{kind:'session',id,set:{gone:true}}],'Usunięto sesję. Rzeczy zostały.','usunięcie sesji „'+name+'”')},
repeat(i){const o=store.get('session',i),id=uid(),name=/\d{4}/.test(o.name)?o.name.replace(/\d{4}/,y=>+y+1):o.name;ui.tab='ses';
  act([{kind:'session',id,set:{name,items:listItems(o).map(x=>x.id),done:false,at:Date.now(),prev:i}}],'','nową sesję „'+name+'”');ui.ses=id;draw(true);
  say('Gotowa lista: '+name,true)},
sesout(){const a=listItems(cur()).filter(x=>!x.out);act(setItems(a,{out:true}),'Zabrane: '+things(a.length),'zabranie: '+things(a.length))},
back(){open('back')},
backok(){const a=backList(),s=ui.tab==='ses'&&ui.ses;
  act([...putBack(a),...(s?[{kind:'session',id:s,set:{done:true}}]:[])],'Odłożone: '+things(a.length),'odłożenie: '+things(a.length))},
undo(){
 const h=H.pop();if(!h)return
 const added=c=>c.kind==='item'&&c.set.gone,here=c=>store.get('item',c.id)
 // Nowe zdjęcia istnieją tylko tutaj, więc idą do kosza. Rzeczy wczytane z kopii znikają, bo można je wczytać jeszcze raz.
 if(h.trash)store.change(h.back.filter(c=>!added(c)||here(c)).map(c=>added(c)?{...c,set:{deleted:true,out:false}}:c))
 else{
  const lost=h.back.filter(added).map(c=>here(c)?.photo).filter(Boolean)
  store.change(h.back);if(lost.length)store.discard(lost).catch(()=>{})
 }
 ui.sheet=null;draw();say('Cofnięto '+h.what+(h.trash?'. Zdjęcia są w koszu, w Ustawieniach.':'.'))
},
add(){ui.addBox=ui.tab==='boxes'?ui.box:null;ui.naming=false;open('add')},
shoot(){open('shoot')},gallery(){$('files').value='';$('files').click()},
async snap(){
 const c=camera.frame();if(!c)return say('Aparat jeszcze się włącza.')
 $('cam').classList.remove('flash');void $('cam').offsetWidth;$('cam').classList.add('flash');navigator.vibrate?.(20)
 camera.relax();await (ui.sheet==='snapcam'?snapTake(c):take(c)).catch(e=>say(full(e)?NOROOM:'Nie udało się zapisać zdjęcia. Spróbuj jeszcze raz.'))
},
zoom(d){const s=[.5,1,1.5,2,3,4,6,8],n=camera.zoomNow(),v=d==='+'?s.find(k=>k>n+.05):s.findLast(k=>k<n-.05);if(v)setZoom(v)},
drop(i){const d=draft.splice(+i,1)[0];if(d)store.dropPhotos([d.photo]).catch(()=>{});keepDraft();strip()},
next(){if(ui.addBox&&store.get('box',ui.addBox))return A.pack(ui.addBox);open('pack')},
pack(b){ui.packBox=b==='new'?freeBox():b;open('review')},
alltag(t){const on=draft.every(d=>d.tags.includes(t));for(const d of draft){d.tags=d.tags.filter(k=>!sameTag(k,t));if(!on)d.tags.push(t)}sheet()},
dtag(v){const k=v.indexOf(':'),d=draft[+v.slice(0,k)];d.tags=d.tags.filter(t=>t!==v.slice(k+1));sheet()},
nameless(){const a=store.items().filter(x=>!x.name).slice(0,20);draft=a.map(x=>({id:x.id,photo:x.photo,name:'',tags:[...(x.tags||[])],colors:x.colors||[]}));
  ui.naming=true;for(const d of draft)suggest(d);open('review')},
async finish(){
 const list=draft,b=ui.packBox,naming=ui.naming
 if(naming){draft=[];ui.naming=false;const c=list.filter(d=>d.name.trim()).map(d=>({kind:'item',id:d.id,set:{name:d.name.trim(),tags:d.tags}}));
   act(c,c.length?'Zapisane: '+things(c.length):'','nazwanie: '+things(c.length));loadDraft();return}
 const now=Date.now(),changes=[...newBoxChange(b),
   ...list.map((d,i)=>({kind:'item',id:d.id??=uid(),set:{name:d.name.trim(),tags:d.tags,colors:d.colors,box:b,out:false,photo:d.photo,at:now+list.length-i}}))]
 try{await store.queueUpload(list.map(d=>d.photo))}catch{return say(NOROOM)}
 draft=[];keepDraft();for(const d of list)d.saved=true
 showBox(b);act(changes,'Dodane do kartonu '+b+': '+things(list.length),'dodanie: '+things(list.length),true);$('view').scrollTop=0
},
scan(){ui.packed='';open('scan')},
packup(){const x=store.get('item',ui.id);packed(x.box,()=>act(putBack([x]),'Zapakowane do kartonu '+x.box,'odłożenie: '+label(x)))},
async guess(){const c=camera.frame();if(!c)return say('Aparat jeszcze się włącza.');ui.shot=c;ui.pool=outItems().length?'out':'all';guess()},
guessall(){ui.pool='all';guess()},
print(b){ui.print=b?[b]:store.boxes().map(x=>x.id);open('print')},
printbox(b){ui.print=toggle(ui.print,b).sort();sheet()},
printall(){const all=store.boxes().map(x=>x.id);ui.print=ui.print.length===all.length?[]:all;sheet()},
async pdf(kind){
 const boxes=ui.print.map(b=>store.get('box',b)).filter(Boolean),one=boxes.length===1?'-karton-'+boxes[0].id:''
 await job('Przygotowuję PDF',async step=>{
  const m=await import('./pdf.js')
  if(kind==='labels')return {blob:await m.labels(boxes),name:'etykiety'+one+'.pdf',
    note:'Etykiety: '+boxes.length+'. Wydrukuj w skali 100% i wytnij po kreskach.'}
  const ids=new Set(boxes.map(b=>b.id)),r=await m.contents(boxes,store.items().filter(x=>ids.has(x.box)),step)
  return {blob:r.blob,name:'zawartosc'+one+'.pdf',
    note:'Lista zawartości, kartony: '+boxes.length+'.'+(r.missing?' Bez internetu zabrakło zdjęć: '+r.missing+'.':'')}
 },'Nie udało się przygotować pliku. Spróbuj jeszcze raz.')
},
async sespdf(){
 const s=cur(),a=byBox(listItems(s)),
   file=s.name.replace(/ł/g,'l').replace(/Ł/g,'L').normalize('NFD').replace(/[^\w -]/g,'').trim().replace(/\s+/g,'-').toLowerCase()
 await job('Przygotowuję PDF',async step=>{
  const r=await (await import('./pdf.js')).session(s,a,step)
  return {blob:r.blob,name:'sesja-'+(file||'lista')+'.pdf',note:s.name+': '+things(a.length)+'.'+(r.missing?' Bez internetu zabrakło zdjęć: '+r.missing+'.':'')}
 },'Nie udało się przygotować pliku. Spróbuj jeszcze raz.')
},
async share(){try{await navigator.share({files:[ui.file.file],title:'grASIArnia'})}catch{}},
backup:()=>job('Zapisuję kopię',async step=>{
 const {blob,missing}=await (await import('./backup.js')).save(step)
 return {blob,name:'grasiarnia-kopia-'+new Date().toLocaleDateString('sv')+'.zip',
   note:(missing.length?'Kopia zawiera wszystkie rzeczy, ale brakuje zdjęć: '+missing.length+' ('+some(missing)+').':
   'Kopia zawiera wszystkie rzeczy i zdjęcia.')+' Zachowaj ją w bezpiecznym miejscu.'}
},'Nie udało się zapisać kopii. Sprawdź internet i spróbuj jeszcze raz.'),
zips(){$('zips').value='';$('zips').click()},
oldapp:()=>bring(async step=>(await import('./backup.js')).fromOldApp(step)),
async install(){
 if(!installer)return open('install')
 const e=installer;installer=null
 try{await e.prompt();if((await e.userChoice).outcome==='accepted'){ui.sheet=null;draw()}}catch{open('install')}
},
async update(){
 const b=$('over').querySelector('[data-a=update]');if(!navigator.onLine)return say('Do tego potrzebny jest internet.')
 b.disabled=true;b.textContent='Sprawdzam…'
 try{if(await checkUpdate()){b.textContent='Włączam nową wersję…';return}say('Masz najnowszą wersję '+VERSION+'.')}
 catch(e){console.warn('aktualizacja',e?.message||e);say('Nie udało się sprawdzić. Spróbuj za chwilę.')}
 b.disabled=false;b.textContent='Sprawdź aktualizację'
},
tags(){ui.tagNote='';open('tags')},
tagopen(t){ui.tagOld=t;open('tagedit')},
tagdel(){retag(ui.tagOld,null,'Usunięto tag „'+ui.tagOld+'”.')},
tagsave(){
 const old=ui.tagOld,v=$('nm').value.replace(/[,;]/g,' ').replace(/\s+/g,' ').trim().slice(0,40)
 if(!v){$('nm').focus();return say('Wpisz nazwę albo usuń tag.')}
 if(v===old)return open('tags')
 // Gdy taki tag już jest, oba łączą się w jeden.
 const other=allTags().find(t=>!sameTag(t,old)&&sameTag(t,v))
 retag(old,other||v,other?'Połączono z tagiem „'+other+'”.':'Zmieniono na „'+v+'”.')
},
tagundo(){A.undo();ui.tagNote='';open('tags')},
big(){pref.set('big',pref.get('big')==='1'?null:'1');draw()},
async logout(){await store.sync();if(store.status.pending)return open('bye');A.logoutok()},
async logoutok(){pref.set('uid',null);await client.auth.signOut({scope:'local'}).catch(()=>{});leave()},
close(){
 if(ui.sheet==='review'&&ui.naming){draft=[];ui.naming=false;loadDraft()}
 if(ui.single){ui.sel=null;ui.single=false}
 const back={sesdel:'sesmenu',edit:'item',move:'item',shoot:'add',pack:'add',guess:'scan',boxname:null,purge:'trash',install:'set',tags:'set',tagedit:'tags',picker:'edit',
   newcolor:'picker',owncolors:'set',owncolor:'owncolors'}[ui.sheet]
 ui.sheet=back&&(back!=='item'||store.get('item',ui.id))?back:null
 ui.sheet?sheet():draw();if(late&&!ui.sheet)remote();route()
}}
function into(id,items,msg){const was=ui.target||ui.sel,name=store.get('session',id)?.name;ui.sel=null;ui.single=false;ui.target=null;ui.q='';ui.tag='';
  ui.colors=[];ui.tab='ses';ui.ses=id;act([{kind:'session',id,set:{items}}],msg,'zmianę listy sesji „'+name+'”');$('view').scrollTop=0;return was}
function bars(){
 // Filtr zmienia tylko wyniki i zaznaczenia, więc pasek kolorów nie przeskakuje.
 for(const b of document.querySelectorAll('#view .dot'))b.setAttribute('aria-pressed',ui.colors.includes(b.dataset.a.slice(6)))
 for(const b of document.querySelectorAll('#view .chip')){const t=b.dataset.a.slice(4);b.setAttribute('aria-pressed',t?sameTag(ui.tag,t):!ui.tag)}
 $('res').innerHTML=results();pictures($('res'))
}

/* ---------- dodawanie ---------- */
const keepDraft=()=>store.kv.set('draft',draft.map(({photo,name,tags,colors})=>({photo,name,tags,colors}))).catch(()=>{})
async function loadDraft(){draft=(await store.kv.get('draft').catch(()=>null))||[];for(const d of draft)if(!d.name)suggest(d);if(ui.sheet==='add')strip()}
async function take(source){
 const p=await prepare(source);if(source.getContext)source.width=1
 const photo=await store.addPhoto(p.full,p.mini);await store.photoUrl(photo)
 const d={photo,name:'',tags:[],colors:p.colors};draft.push(d);await keepDraft();suggest(d);strip()
}
/* ---------- zdjęcia z sesji ---------- */
// Dokłada zdjęcia do sesji, najwyżej do limitu. Zwraca liczbę dodanych.
async function attach(id,photos,closing){
 const s=store.get('session',id),ok=s?photos.slice(0,Math.max(0,SNAPS-snaps(s).length)):[],extra=photos.filter(i=>!ok.includes(i))
 if(extra.length)store.dropPhotos(extra).catch(()=>{})
 if(!ok.length)return 0
 await store.queueUpload(ok)
 const now=store.get('session',id);if(!now)return 0
 const set=[{kind:'session',id,set:{photos:[...snaps(now),...ok]}}],what='dodanie zdjęć do sesji „'+s.name+'”: '+ok.length
 if(closing())act(set,'Dodano zdjęcia: '+ok.length,what);else remember(store.change(set),what)
 return ok.length
}
async function snapTake(c){
 const id=ui.ses,p=await prepare(c);c.width=1
 const photo=await store.addPhoto(p.full,p.mini);await store.photoUrl(photo)
 if(!await attach(id,[photo],()=>false))return say('W sesji może być najwyżej '+SNAPS+' zdjęć.')
 if(ui.sheet==='snapcam')snapStrip();else remote()
}
function snapStrip(){
 const a=snaps(cur()),b=$('snapbtn');$('snapstrip').innerHTML=a.map((photo,i)=>pic({photo,name:'Zdjęcie '+(i+1)})).join('');$('snapstrip').scrollLeft=1e6
 pictures($('snapstrip'));b.disabled=a.length>=SNAPS;b.textContent=b.disabled?'Jest już '+SNAPS+' zdjęć':'Zrób zdjęcie ('+a.length+' z '+SNAPS+')'
}
async function suggest(d){
 if(!ai.aiReady())return
 d.wait=true
 const r=await store.photo(d.photo,'full').then(b=>ai.suggest(b,allTags())).catch(()=>null)
 d.wait=false
 if(r&&!d.typed){d.name=r.name;for(const t of r.tags.map(tidyTag))if(!d.tags.some(k=>sameTag(k,t)))d.tags.push(t)}
 // Odpowiedź przyszła już po dodaniu: uzupełnij tylko rzecz, która nadal nie ma nazwy.
 if(d.saved){const x=store.get('item',d.id);if(r&&x&&!x.name){store.change([{kind:'item',id:d.id,set:{name:d.name,tags:d.tags}}]);remote()}return}
 if(draft.includes(d)&&!ui.naming)keepDraft()
 const i=draft.indexOf(d),el=ui.sheet==='review'&&$('over').querySelector(`.rev[data-i="${i}"]`)
 if(el){if(el.contains(document.activeElement)){el.querySelector('small').textContent='';
   if(!d.typed)el.querySelector('input').value=d.name}else{el.outerHTML=rev(d,i);pictures($('revs'))}}
}
function strip(){
 if(!$('strip'))return
 $('strip').innerHTML=draft.map((d,i)=>btn('drop:'+i,pic(d)+`<b>${I(P.x,16)}</b>`,'','aria-label="Usuń zdjęcie '+(i+1)+'"')).join('');$('strip').scrollLeft=1e6
 $('next').innerHTML=draft.length?
   btn('next',(ui.addBox?'Dalej':'Dalej: wybierz karton')+' ('+draft.length+')','main" style="'+(ui.sheet==='shoot'?'background:var(--dark)':'')):''
 pictures($('strip'))
}
async function lens(ready){
 const v=$('cam').querySelector('video'),t=$('camsay')
 try{
  if(!await camera.start(v))return
  t.textContent='';if(camera.hasTorch())$('cam').insertAdjacentHTML('beforeend','<button type="button" class="torch" id="torch">Światło</button>')
  $('cam').insertAdjacentHTML('beforeend',
    `<div class="zoom">${btn('zoom:-','−','','aria-label="Oddal"')}<b id="zoomed" aria-live="polite"></b>${btn('zoom:+','+','','aria-label="Przybliż"')}</div>`)
  setZoom(1);touch($('cam'))
  let on=false;if($('torch'))$('torch').onclick=()=>camera.torch(on=!on)
  ready?.()
 }catch(e){console.warn('aparat',e?.name);
   if(t.isConnected)t.textContent=e?.name==='NotAllowedError'?'Aparat jest zablokowany. Zezwól na aparat w ustawieniach telefonu albo użyj zdjęć z galerii.':
   'Nie mogę włączyć aparatu. Użyj zdjęć z galerii.'}
}
/* ---------- próbnik koloru ---------- */
function useColor(id){const c=ui.edit.colors;if(!c.includes(id))ui.edit.colors=[...c,id].slice(-3);open('edit')}
function colorTitle(mine){
 const v=$('nm').value.replace(/\s+/g,' ').trim().slice(0,24),wrong=t=>{$('wrong').textContent=t;$('nm').focus();return ''}
 if(!v){return wrong('Wpisz nazwę koloru.')}
 if(allColors().some(c=>c!==mine&&fold(colorName(c))===fold(v))){return wrong('Kolor „'+v+'” już jest. Wpisz inną nazwę.')}
 return v
}
async function pickColor(){
 const box=$('pick'),c=$('photo'),lens=$('loupe'),x=store.get('item',ui.id);let src
 try{const im=await decode(await store.photo(x.photo,'full'));src=shrink(im,1280);im.close?.()}
 catch{if(box.isConnected)$('found').textContent='Nie mogę wczytać zdjęcia. Spróbuj, gdy będzie internet.';return}
 if(!box.isConnected)return
 c.width=src.width;c.height=src.height
 const g=c.getContext('2d',{willReadFrequently:true}),z=lens.getContext('2d');g.drawImage(src,0,0)
 // Średnia z małego pola: faktura i szum zdjęcia nie zmieniają odczytu.
 const r=Math.max(2,Math.round(Math.max(c.width,c.height)/200))
 const show=()=>{
  const n=closest(ui.pick),name=colorName(n.id),near=n.diff<5,full=store.colors().length>=OWN_MAX
  $('found').innerHTML=swatch(ui.pick)+`<span>${near?'Masz już taki kolor: ':'Najbliższy: '}<b>${esc(name)}</b>${
    !near&&full?'<small>Masz już '+OWN_MAX+' własnych kolorów. Zbędne usuniesz w Ustawieniach.</small>':''}</span>`
  $('pickuse').textContent='Użyj: '+name;$('pickuse').disabled=false;$('picknew').disabled=near||full
 }
 const at=e=>{
  const b=c.getBoundingClientRect(),k=Math.min(b.width/c.width,b.height/c.height),lim=(v,max)=>Math.min(max-1,Math.max(0,Math.round(v)))
  const px=lim((e.clientX-b.left-(b.width-c.width*k)/2)/k,c.width),py=lim((e.clientY-b.top-(b.height-c.height*k)/2)/k,c.height)
  const x0=Math.max(0,px-r),y0=Math.max(0,py-r),d=g.getImageData(x0,y0,Math.min(c.width,px+r+1)-x0,Math.min(c.height,py+r+1)-y0).data,s=[0,0,0]
  for(let i=0;i<d.length;i+=4)for(let j=0;j<3;j++)s[j]+=d[i+j]
  ui.pick='#'+s.map(v=>Math.round(v/(d.length/4)).toString(16).padStart(2,'0')).join('')
  const o=box.getBoundingClientRect(),fx=((b.width-c.width*k)/2+b.left-o.left+px*k)/o.width,fy=((b.height-c.height*k)/2+b.top-o.top+py*k)/o.height
  const w=r*8;z.imageSmoothingEnabled=false;z.fillStyle='#fff';z.fillRect(0,0,132,132);z.drawImage(src,px-w/2,py-w/2,w,w,0,0,132,132)
  z.lineWidth=2;for(const [col,m] of [['#fff',18],['#000',16]]){z.strokeStyle=col;z.beginPath();z.arc(66,66,m,0,7);z.stroke()}
  // Lupa jest nad palcem, a przy górnej krawędzi pod nim.
  lens.hidden=false;lens.style.cssText=`left:${Math.min(.82,Math.max(.18,fx))*100}%;top:${fy*100}%;border-color:${ui.pick}`;
    lens.className=e.clientY-o.top<150?'low':'';show()
 }
 let on=false
 box.onpointerdown=e=>{on=true;box.setPointerCapture(e.pointerId);at(e)}
 box.onpointermove=e=>{if(on)at(e)}
 box.onpointerup=box.onpointercancel=()=>{on=false}
 if(ui.pick)show();else $('found').textContent=matchMedia('(pointer:fine)').matches?'Kliknij kolor na zdjęciu.':
   'Dotknij koloru na zdjęciu. Możesz przesuwać palec.'
}
const After={
 picker:pickColor,
 add:strip,shoot(){strip();lens()},snapcam(){snapStrip();lens()},
 scan(){
  ai.model().catch(()=>{})
  lens(()=>camera.watchQr(text=>{
   if(ui.sheet!=='scan')return
   const m=/^Asiarnia:(\d{2})$/.exec(text)
   if(!m||m[1]==='00'){$('camsay').textContent='To nie jest kod kartonu.';return}
   navigator.vibrate?.(60)
   if(store.get('box',m[1]))A.box(m[1]);else{ui.newBox=m[1];open('nobox')}
  }))
 },
 set(){if(navigator.onLine)store.cloudUsage().then(b=>{if($('space'))$('space').textContent='Zdjęcia zajmują '+Math.round(b/1e6)+' z 1000 MB.'}).catch(()=>{})}
}
function setZoom(v){
 const r=camera.zoom(v),[a,b]=camera.zoomRange();if(!$('zoomed'))return
 $('zoomed').textContent=r.toLocaleString('pl-PL',{maximumFractionDigits:1})+'×'
 const [m,p]=$('cam').querySelectorAll('.zoom button');m.disabled=r<=a+.01;p.disabled=r>=b-.01
}
// Dwa palce przybliżają, jedno stuknięcie ustawia ostrość.
function touch(el){
 const at=new Map();let pinch=0,from=1,tap=null
 const gap=()=>{const [p,q]=[...at.values()];return Math.hypot(p.x-q.x,p.y-q.y)}
 el.addEventListener('pointerdown',e=>{
  if(e.target.closest('button'))return
  el.setPointerCapture(e.pointerId);at.set(e.pointerId,{x:e.clientX,y:e.clientY})
  tap=at.size===1?{x:e.clientX,y:e.clientY}:null
  if(at.size===2){pinch=gap();from=camera.zoomNow()}
 })
 el.addEventListener('pointermove',e=>{
  if(!at.has(e.pointerId))return
  at.set(e.pointerId,{x:e.clientX,y:e.clientY})
  if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>14)tap=null
  if(at.size===2&&pinch>10)setZoom(from*gap()/pinch)
 })
 const end=e=>{if(!at.delete(e.pointerId))return;if(e.type==='pointerup'&&tap&&!at.size)sharpen(el,tap);tap=null}
 el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end)
 el.addEventListener('wheel',e=>{e.preventDefault();setZoom(camera.zoomNow()*(e.deltaY<0?1.12:1/1.12))},{passive:false})
}
let told=false
async function sharpen(el,p){
 const r=el.getBoundingClientRect(),x=(p.x-r.left)/r.width,y=(p.y-r.top)/r.height
 el.querySelector('.ring')?.remove();const ok=await camera.focus(x,y);if(!el.isConnected)return
 if(!ok){if(!told){told=true;say('Ten aparat sam ustawia ostrość.')}return}
 el.insertAdjacentHTML('beforeend',`<i class="ring" style="left:${x*100}%;top:${y*100}%"></i>`)
 const ring=el.lastElementChild;setTimeout(()=>ring.remove(),1500)
}
// Po zapakowaniu aparat od razu czeka na następną rzecz.
function packed(box,save){
 save();const n=outItems().length
 if(!n)return say('Zapakowane do '+box+'. Wszystko jest już w kartonach.')
 ui.packed='Zapakowane do '+box+'. Zostało: '+n+'.';open('scan')
}
function retag(old,now,note){
 // Rzeczy w koszu też, żeby tag nie wrócił po przywróceniu.
 const list=[...store.items(),...store.trash()].filter(x=>(x.tags||[]).some(t=>sameTag(t,old)))
 if(ui.tag&&sameTag(ui.tag,old))ui.tag=now||''
 act(list.map(x=>{
  const tags=[];for(const t of x.tags){const v=sameTag(t,old)?now:t;if(v&&!tags.some(k=>sameTag(k,v)))tags.push(v)}
  return {kind:'item',id:x.id,set:{tags}}
 }),note,(now?'zmianę tagu „':'usunięcie tagu „')+old+'”')
 ui.tagNote=note;open('tags')
}
let guessing=0
async function guess(){
 const me=++guessing,alive=()=>me===guessing&&ui.sheet==='guess';open('guess')
 const pool=ui.pool==='out'?outItems():store.items()
 try{
  const r=await ai.recognize(ui.shot,pool,alive,(i,n)=>{if($('bar'))$('bar').style.width=(5+90*i/n)+'%'})
  if(!r||!alive())return
  if(r.sure)return A.item(r.sure.id)
  ui.options=r.options.map(x=>x.id)
 }catch(e){console.warn('rozpoznawanie',e?.message||e);if(!alive())return;ui.options=[];open('options');
   return say(navigator.onLine?'Rozpoznawanie teraz nie działa. Poszukaj po nazwie.':'Pierwsze rozpoznawanie wymaga internetu.')}
 open('options')
}
async function job(name,work,fail){
 ui.wait=name;open('wait')
 const mine=()=>ui.sheet==='wait'&&ui.wait===name
 try{
  const r=await work((i,n)=>{if(!mine())return false;$('bar').style.width=Math.round(100*i/n)+'%';$('busy').textContent=i+' z '+n})
  if(!mine())return
  if(ui.file)URL.revokeObjectURL(ui.file.url)
  const file=new File([r.blob],r.name,{type:r.name.endsWith('.pdf')?'application/pdf':'application/zip'})
  ui.file={...r,file,url:URL.createObjectURL(file)};open('file')
 }catch(e){console.warn(e);if(mine()){ui.sheet=null;draw();say(fail)}}
}
let bringing=false
async function bring(work){
 if(bringing)return say('Poprzednie wczytywanie jeszcze trwa.')
 bringing=true;ui.wait='Wczytuję rzeczy';open('wait')
 // Okno można zamknąć i pracować dalej. Koniec wczytywania nie przerywa wtedy tego, co jest na ekranie.
 const mine=()=>ui.sheet==='wait'&&ui.wait==='Wczytuję rzeczy',end=t=>{if(mine()){ui.sheet=null;draw()}say(t)}
 try{
  const r=await work((i,n)=>{if(mine()){$('bar').style.width=Math.round(100*i/n)+'%';$('busy').textContent=i+' z '+n}})
  if(!r.changes.length)return end('Wszystko już tu jest. Nic nie dodano.')
  const what='wczytanie: '+things(r.added)
  if(mine()){ui.tab='find';act(r.changes,'',what)}else{remember(store.change(r.changes),what);remote()}
  say('Dodane: '+things(r.added)+(r.skipped?'. Były już wcześniej: '+r.skipped:'')+(r.missing.length?'. Bez zdjęcia: '+some(r.missing):''))
 }catch(e){console.warn(e);end(full(e)?NOROOM:!navigator.onLine?'Do tego potrzebny jest internet.':/kopi|częś/i.test(e.message||'')?e.message:
   'Nie udało się wczytać. Nic nie zostało zmienione.')}
 finally{bringing=false}
}
$('files').onchange=async e=>{
 const list=[...e.target.files];let bad=0,room=true
 for(const [i,f] of list.entries()){
  if($('busy'))$('busy').textContent='Wczytuję zdjęcia: '+(i+1)+' z '+list.length
  try{const im=await decode(f);await take(im);im.close?.()}catch(err){console.warn('plik',err?.message||err);if(full(err)){room=false;break}bad++}
 }
 if($('busy'))$('busy').textContent=!room?NOROOM:bad?'Nie udało się odczytać zdjęć: '+bad+'.':''
}
$('snaps').onchange=async e=>{
 const id=ui.ses,s=store.get('session',id);if(!s)return
 const all=[...e.target.files],room=SNAPS-snaps(s).length,list=all.slice(0,room),here=()=>ui.sheet==='snapadd'&&ui.ses===id,ids=[];let bad=0,note=''
 for(const [i,f] of list.entries()){
  if(here())$('busy').textContent='Wczytuję zdjęcia: '+(i+1)+' z '+list.length
  try{const im=await decode(f),p=await prepare(im);im.close?.();ids.push(await store.addPhoto(p.full,p.mini))}
  catch(err){console.warn('plik',err?.message||err);if(full(err)){note=NOROOM;break}bad++}
 }
 const n=await attach(id,ids,here).catch(err=>{note=full(err)?NOROOM:'Nie udało się dodać zdjęć. Spróbuj jeszcze raz.';return 0})
 here()?sheet():remote()
 if(bad)note||='Nie udało się odczytać zdjęć: '+bad+'.'
 if(all.length>n+bad&&!note)note='Dodano zdjęcia: '+n+'. W sesji może być ich najwyżej '+SNAPS+'.'
 if(note)say(note)
}
$('one').onchange=async e=>{
 const f=e.target.files[0],id=ui.id;if(!f)return
 try{const im=await decode(f),p=await prepare(im);im.close?.();const photo=await store.addPhoto(p.full,p.mini);await store.queueUpload([photo]);
   await store.photoUrl(photo)
  const x=store.get('item',id);if(!x)return
  const set=[{kind:'item',id,set:{photo,colors:p.colors}}],what='zmianę zdjęcia: '+label(x)
  if(ui.sheet!=='edit'||ui.id!==id){remember(store.change(set),what);return remote()}
  // Okno zostaje otwarte razem z tym, co jest już wpisane. Kolory wybrane ręcznie też.
  A.keepName();const mine=JSON.stringify(ui.edit.colors)!==JSON.stringify(x.colors||[])
  act(set,'',what);if(!mine)ui.edit.colors=[...p.colors];open('edit')
 }
 catch(err){say(full(err)?NOROOM:'Nie udało się odczytać tego zdjęcia.')}
}
$('zips').onchange=e=>{const f=[...e.target.files];if(f.length)bring(async step=>(await import('./backup.js')).load(f,step))}

/* ---------- zdarzenia ---------- */
let last={t:0}
addEventListener('click',e=>{
 if(e.target.hasAttribute?.('data-veil'))return A.close()
 const b=e.target.closest?.('[data-a]');if(!b||b.disabled)return
 const s=b.dataset.a,i=s.indexOf(':'),k=i<0?s:s.slice(0,i)
 // Drugie szybkie stuknięcie w to samo miejsce nie cofa pierwszego ani nie trafia w sąsiednią rzecz.
 if(e.detail){
  const t=performance.now(),near=t-last.t<450&&Math.hypot(e.clientX-last.x,e.clientY-last.y)<30
  if(near&&!['snap','big','zoom','snapgo'].includes(k))return
  last={t,x:e.clientX,y:e.clientY}
 }
 i<0?A[s]():A[k](s.slice(i+1))
})
addEventListener('input',e=>{
 const t=e.target
 if(t.id==='q'){ui.q=t.value;ui.shown=60;$('res').innerHTML=results();pictures($('res'));$('cl').hidden=!ui.q}
 if(t.dataset.rev){const d=draft[+t.dataset.rev];d.name=t.value;d.typed=true;if(!ui.naming)keepDraft()}
})
addEventListener('keydown',e=>{
 if(e.key==='Escape'&&ui.sheet)A.close()
 if(ui.sheet==='snapsee'&&/^Arrow(Left|Right)$/.test(e.key))A.snapgo(e.key==='ArrowLeft'?-1:1)
 if(e.key==='Enter'&&['nm','tg'].includes(e.target.id)){e.preventDefault();$('over').querySelector('.main').click()}
 if(e.key==='Enter'&&e.target.id==='q')e.target.blur()
})
addEventListener('submit',async e=>{
 e.preventDefault();const b=e.target.querySelector('.main'),err=$('err');err.textContent='';b.disabled=true
 try{
  if(e.target.id==='login'){
   const {data,error}=await client.auth.signInWithPassword({email:$('em').value.trim(),password:$('pw').value})
   if(error)err.textContent=!navigator.onLine||error.name==='AuthRetryableFetchError'?'Brak internetu. Spróbuj za chwilę.':
     'E-mail lub hasło się nie zgadza. Sprawdź i spróbuj jeszcze raz.'
   else await enter(data.user.id)
  }else if(e.target.id==='forgot'){
   const {error}=await client.auth.resetPasswordForEmail($('em').value.trim(),{redirectTo:location.origin+location.pathname})
   err.textContent=error?'Nie udało się wysłać. Spróbuj za kilka minut.':'Wysłane. Otwórz wiadomość i stuknij w link.'
  }else{
   const {error}=await client.auth.updateUser({password:$('pw').value})
   if(error)err.textContent=error.code==='same_password'?'To jest obecne hasło. Wpisz inne.':'Hasło jest za słabe albo brak internetu. Spróbuj jeszcze raz.'
   else{ui.sheet=null;draw();say('Hasło zmienione')}
  }
 }finally{b.disabled=false}
})

/* ---------- logowanie i start ---------- */
function gate(forgot,mail='',note=''){
 signed=null;for(const i of ['top','net','foot','nav','over'])$(i).innerHTML='';$('net').className=$('foot').className='';$('app').inert=false;
   $('nav').style.display='none';$('top').style.display='none';camera.stop()
 $('view').innerHTML=forgot?`<form class="login" id="forgot"><h2>Nowe hasło</h2><p>Wpisz swój e-mail. Wyślemy link do ustawienia nowego hasła.</p><label class="f">E-mail<input id="em" type="email" required autocomplete="username" value="${
   esc(mail)}"></label><p class="err" id="err" role="alert">${
   esc(note)}</p><button class="main">Wyślij link</button><div class="stack"><button type="button" class="sec" id="swap">Wróć</button></div></form>`
 :`<form class="login" id="login"><h1>${
   BRAND}</h1><p>Zaloguj się. Wystarczy raz na tym urządzeniu.</p><label class="f">E-mail<input id="em" type="email" required autocomplete="username" value="${
   esc(mail)}"></label><label class="f">Hasło<input id="pw" type="password" required autocomplete="current-password"></label><p class="err" id="err" role="alert"></p><button class="main">Zaloguj się</button><div class="stack"><button type="button" class="link" style="text-align:center" id="swap">Nie pamiętam hasła</button></div></form>`
 $('swap').onclick=()=>gate(!forgot,$('em').value)
}
async function enter(id){
 if(signed===id)return
 await store.open(client,id);signed=id;pref.set('uid',id);H=[];ui=fresh();$('nav').style.display=$('top').style.display=''
 draw(true);if(pref.get('nowa')){pref.set('nowa',null);say('Aplikacja zaktualizowana do wersji '+VERSION+'.')}
 loadDraft();store.sync();navigator.storage?.persist?.().catch(()=>{})
}
function leave(){if(signed){store.close();draft=[];hush()}gate()}
async function boot(){
 const recovery=/type=recovery/.test(location.hash),expired=/[#?&]error(_code)?=/.test(location.hash+location.search)
 let wantPass=recovery
 client.auth.onAuthStateChange((ev,s)=>{
  if(ev==='PASSWORD_RECOVERY')wantPass=true
  if(ev==='SIGNED_OUT'&&signed)setTimeout(()=>{pref.set('uid',null);leave()})
  if(ev==='TOKEN_REFRESHED'&&signed)store.later()
 })
 const known=!recovery&&pref.get('uid')
 if(known)await enter(known)           // od razu, bez czekania na internet
 const {data,error}=await client.auth.getSession()
 if(data.session)await enter(data.session.user.id)
 else if(!error||!signed)leave()
 else if(navigator.onLine&&error.name!=='AuthRetryableFetchError')leave()
 if(expired){
  history.replaceState(null,'',location.pathname)
  if(signed)say('Ten link już nie działa. Nowe hasło ustawisz w Ustawieniach.');else gate(true,'','Ten link już nie działa. Wpisz e-mail, a wyślemy nowy.')
 }
 if(wantPass&&signed){history.replaceState(null,'',location.pathname);open('pass')}
}
boot().catch(e=>{console.error(e);if(!signed)gate()})

/* ---------- instalacja i aktualizacja ---------- */
let reg=null,controlled=!!navigator.serviceWorker?.controller,reloaded=false
if('serviceWorker' in navigator&&!new URLSearchParams(location.search).has('nosw')){
 navigator.serviceWorker.register('sw.js').then(r=>{
  reg=r
  // Nowa wersja włącza się sama, gdy nikt akurat nie pracuje.
  const swap=()=>{if(r.waiting&&controlled&&!ui.sheet&&!ui.sel&&document.hidden)r.waiting.postMessage('nowa')}
  document.addEventListener('visibilitychange',()=>{swap();if(!document.hidden)r.update().catch(()=>{})})
  if(r.waiting&&controlled)r.waiting.postMessage('nowa')
 }).catch(()=>{})
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(!controlled){controlled=true;return}   // pierwsze uruchomienie, nic się nie zmieniło
  if(!reloaded){reloaded=true;location.reload()}
 })
}
// Zwraca true, gdy nowa wersja jest pobrana i zaraz się włączy.
async function checkUpdate(){
 if(!reg)throw Error('brak')
 await reg.update()
 const w=reg.installing
 if(w)await new Promise((ok,no)=>{
  const t=setTimeout(()=>no(Error('czas')),60000)
  const look=()=>{if(w.state==='redundant'){clearTimeout(t);no(Error('pobieranie'))}else if(w.state!=='installing'){clearTimeout(t);ok()}}
  w.addEventListener('statechange',look);look()
 })
 if(!reg.waiting)return false
 pref.set('nowa','1');reg.waiting.postMessage('nowa');return true
}
