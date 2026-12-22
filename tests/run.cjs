// Uruchomienie: node tests/run.cjs [glowne|komputer|kolory|qr|rzecz|bledy|synchro|okna|album|offline|wersja]  (bez nazwy: wszystkie po kolei)
const {chromium}=require('playwright-core'),fs=require('fs'),path=require('path'),{execFileSync}=require('child_process'),{site,cloud,UID,next}=require('./fake.cjs')
const out=process.env.OUT||path.join(require('os').tmpdir(),'grasiarnia-test');fs.mkdirSync(out,{recursive:true})
let bad=0;const ok=(v,t,x='')=>{console.log((v?'ok   ':'BŁĄD ')+t+(v?'':'  '+JSON.stringify(x)));if(!v)bad++}
const chrome={channel:'chrome',headless:true},part=process.argv[2],run=n=>!part||part===n;let lastPage
;(async()=>{
 const s=await site()
 let b=await chromium.launch(chrome)
 /* przykładowe zdjęcia z makiety */
 const m=await b.newPage({viewport:{width:1000,height:900},deviceScaleFactor:3});await m.goto('file:///'+(process.env.MAKIETA||path.join(__dirname,"makieta.html")));const sample=[]
 for(const c of await m.locator('#res .card').all())sample.push({name:(await c.locator('.t').innerText()).split('\n')[0],jpg:await c.locator('.pic').first().screenshot({type:'jpeg',quality:85})})
 await m.close()
 const newPage=async(c,opts={})=>{
  const ctx=await (opts.browser||b).newContext({viewport:{width:390,height:800},hasTouch:!opts.mouse,isMobile:!opts.mouse,acceptDownloads:true,permissions:opts.camera?['camera']:[]});await ctx.route('https://*.supabase.co/**',c.handle)
  ctx.setDefaultTimeout(12000);const p=lastPage=await ctx.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));p.on('console',x=>{if(x.type()==='error'&&!/Created TensorFlow|Failed to load resource|ERR_/.test(x.text()))p.errors.push(x.text())})
  await p.goto(s.url+(opts.sw?'':'?nosw'));return p
 }
 const login=async p=>{await p.fill('#em','test@example.com');await p.fill('#pw','dobre-haslo');await p.click('#login .main');await p.waitForSelector('#nav button')}
 const text=(p,sel)=>p.locator(sel).innerText(),tap=(p,t,sel='body')=>p.locator(sel).getByRole('button',{name:t}).first().click()
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),shot=(p,n)=>p.screenshot({path:path.join(out,n+'.png')})
 const settle=async(p,c)=>{for(let i=0;i<60;i++){if(!await p.evaluate(async()=>{const st=await import('./js/store.js');return st.status.pending}))return true;await pause(200)}return false}

 const c=cloud()
 c.old={rev:{boxes:['01','02','03','04','05'],box_names:{'01':'Bombki i wianki','02':'Króliki i jajka','03':'Zima'}},items:sample.map((x,i)=>({id:i+1,name:x.name,box:'0'+(1+i%5),photo:'p'+i,tags:[i<7?'Wielkanoc':i<15?'Boże Narodzenie':'Noworodki'],sessions:i<7?['Wielkanoc 2026']:[],colors:i===0?['#fefefe']:[],out:i===8,deleted:i===21}))}
 sample.forEach((x,i)=>c.files.set(`asiarnia/${UID}/p${i}/full.jpg`,x.jpg))
 const bring=async p=>{await login(p);await tap(p,'Przenieś ze starej aplikacji');await p.waitForSelector('#res .card',{timeout:30000});await settle(p)}
 if(run('glowne')){
 /* ---- logowanie i przeniesienie ze starej aplikacji ---- */
 const p=await newPage(c)
 await p.fill('#em','test@example.com');await p.fill('#pw','zle');await p.click('#login .main');await p.waitForFunction(()=>document.querySelector('#err').textContent)
 ok(/nie zgadza/.test(await text(p,'#err')),'złe hasło: prosty komunikat');await shot(p,'01-logowanie')
 await login(p);await p.waitForSelector('text=Tu będą Twoje rekwizyty')
 await tap(p,'Przenieś ze starej aplikacji');await p.waitForSelector('#res .card',{timeout:30000})
 ok(/21 rzeczy/.test(await text(p,'#res .bar')),'przeniesienie 21 rzeczy bez kosza',await text(p,'#res .bar'))
 ok(await settle(p,c),'wszystko wysłane');ok(c.rows.size===21+5+1&&[...c.files.keys()].filter(k=>k.startsWith('grasiarnia/')).length===42,'w chmurze: rzeczy, kartony, sesja, zdjęcia',[c.rows.size,c.files.size])
 ok(!c.log.some(l=>/(POST|DELETE|PATCH|PUT) .*object\/asiarnia\/|(POST|PATCH|DELETE) .*rest\/v1\/asiarnia/.test(l)),'stara aplikacja tylko czytana')
 await pause(600);await shot(p,'02-szukaj')

 /* ---- szukanie i kolory ---- */
 for(const [q,want] of [['krolik','Królik'],['bomka','Bombka'],['bombki','Bombka'],['koszyki','Koszyk'],['karton 03',''],['święta zima','']]){await p.fill('#q',q);const n=await p.locator('#res .card').count();if(want)ok((await p.locator('#res .card .t').first().innerText()).startsWith(want),'szukanie: '+q,n);else console.log('     „'+q+'” → '+n)}
 await p.fill('#q','qwertyuiop');ok(await p.locator('text=Nic nie pasuje').count()===1,'pusty wynik');await tap(p,'Pokaż wszystko')
 const dots=await p.locator('#view .dot').count();ok(dots>=5,'kropki kolorów',dots)
 await p.click('#view .dot[aria-label=Czerwony]');const reds=await p.locator('#res .card .t').allInnerTexts();ok(reds.length>0&&reds.length<21,'filtr: czerwony',reds);console.log('     czerwone: '+reds.map(t=>t.split('\n')[0]).join(', '));await shot(p,'03-kolor')
 await pause(500);await p.click('#view .dot[aria-label=Czerwony]')

 /* ---- wyjmowanie, podwójne stuknięcie, cofanie ---- */
 const outs=()=>p.evaluate(async()=>(await import('./js/store.js')).items().filter(x=>x.out).length)
 const o0=await outs();await p.locator('#res .act').first().dblclick({delay:20});ok(await outs()===o0+1,'podwójne stuknięcie wyjmuje raz',await outs())
 await pause(500);const cards=p.locator('#res .act');await cards.nth(1).click();await cards.nth(2).click();ok(await outs()===o0+3,'szybkie stuknięcia w różne rzeczy',await outs())
 for(let i=0;i<3;i++){await pause(500);await p.click('#top [data-a=undo]')}ok(await outs()===o0,'trzy razy Cofnij',await outs())

 ok(/^Cofnięto wyjęcie: ./.test(await text(p,'.toast'))&&!await p.locator('#say button').count(),'napis mówi, co cofnięto, bez przycisku na dole',await text(p,'#say'))
 /* ---- logo w nagłówku i kropki kolorów ---- */
 const names=new Set();for(const [w,big] of [[430],[412],[390],[360],[320],[412,1],[390,1],[360,1],[320,1]]){await p.setViewportSize({width:w,height:800});await p.evaluate(b=>localStorage.setItem('grasiarnia-big',b?'1':'0'),big);await pause(460);await p.click('[data-a="tab:boxes"]');await p.click('[data-a="tab:find"]')
  // Arial jest szerszy od pisma w telefonach, więc daje zapas.
  for(const undo of [1,0])for(const font of ['','Arial']){const r=await p.evaluate(([u,font])=>{const h=document.querySelector('#top'),had=h.className;h.style.fontFamily=font;for(const b of h.querySelectorAll('button'))b.style.fontFamily=font;const nm=h.querySelector('strong span');const b=h.querySelector('.undo');if(!u){h.classList.remove('u');if(b)b.style.display='none'}
   const k=[...h.querySelectorAll('.logo,strong span,button')].map(e=>e.getBoundingClientRect()).filter(r=>r.width),o={n:k.length,logo:k[0].width,gaps:k.slice(1).map((r,i)=>Math.round(r.left-k[i].right)),end:Math.round(innerWidth-k.at(-1).right),b:!!b,name:nm.getBoundingClientRect().width,size:getComputedStyle(nm).fontSize};h.style.fontFamily='';for(const b of h.querySelectorAll('button'))b.style.fontFamily='';h.className=had;if(b)b.style.display='';return o},[undo,font]);names.add(r.size);ok((w<350||r.name>50)&&r.logo>=28&&r.end>=6&&r.gaps.every(g=>g>=3),`nagłówek ${w}${big?' duże':''}${undo?' z Cofnij':''}${font&&' '+font}`,r)}
  await shot(p,`naglowek-${w}${big?'-duze':''}`)}
 ok(names.size===1,'nazwa zawsze tej samej wielkości',[...names])
 await p.setViewportSize({width:390,height:800});await p.evaluate(()=>localStorage.removeItem('grasiarnia-big'));await pause(460);await p.click('[data-a="tab:boxes"]');await p.click('[data-a="tab:find"]')
 {const n0=await p.locator('#res .card').count(),lay=await p.evaluate(()=>[...document.querySelectorAll('#res .card')].map(e=>{const r=x=>x.getBoundingClientRect(),q=r(e.querySelector('.pic')),t=e.querySelector('.t'),n=r(t).top+parseFloat(getComputedStyle(t).paddingTop);return [...e.querySelectorAll('.tone')].every(b=>{const i=r(b.firstChild);return r(b).width>=36&&i.top>=q.bottom&&i.bottom<=n&&r(b).right<=q.right})}));ok(lay.every(Boolean),'telefon: kropki pod zdjęciem',lay)
 const t=p.locator('.tone').first(),k=(await t.getAttribute('data-a')).slice(5);await pause(460);await t.click();ok(await p.locator('#res .card').count()<n0&&await p.locator(`.dots [data-a="color:${k}"][aria-pressed=true]`).count()===1,'telefon: kropka filtruje');await shot(p,'42-kropki');await pause(460);await p.locator(`[data-a="tone:${k}"]`).first().click();ok(await p.locator('#res .card').count()===n0,'telefon: drugie stuknięcie zdejmuje filtr');await pause(460)}
 /* ---- wszystkie przyciski rzeczy widoczne ---- */
 for(const [w,h,big] of [[390,800],[360,640],[320,568],[390,800,1],[360,640,1],[740,360],[1366,650]]){
  await p.setViewportSize({width:w,height:h});await p.evaluate(async b=>{localStorage.setItem('grasiarnia-big',b?'1':'0')},big)
  await pause(480);await p.click('[data-a="tab:boxes"]');await p.click('[data-a="tab:find"]');await p.locator('#res .open').first().click();await pause(120)
  const r=await p.evaluate(()=>{const v=innerHeight,b=[...document.querySelectorAll('.sheet button')].map(e=>e.getBoundingClientRect()),i=document.querySelector('.hero').getBoundingClientRect();return {low:Math.round(Math.max(...b.map(x=>x.bottom))),v,n:b.length,photo:Math.round(i.height)}})
  ok(r.low<=r.v&&r.n===5&&r.photo>90,`rzecz ${w}×${h}${big?' duże litery':''}: zdjęcie ${r.photo} px`,r);await shot(p,`rzecz-${w}x${h}${big?'-duze':''}`);await p.click('[data-a=close]')
 }
 await p.setViewportSize({width:390,height:800});await p.evaluate(()=>localStorage.removeItem('grasiarnia-big'));await pause(480);await p.click('[data-a="tab:boxes"]');await p.click('[data-a="tab:find"]')

 /* ---- karton, Wstecz w telefonie ---- */
 await tap(p,'Kartony','#nav');await pause(500);await shot(p,'04-kartony');await p.locator('#view .card').nth(1).click();ok(/Karton 02/.test(await text(p,'#view h2')),'otwarcie kartonu')
 await p.locator('#view .card .open').first().click();await p.waitForSelector('.sheet .hero img[src]');await pause(300);await shot(p,'05-rzecz')
 await p.goBack();await pause(150);ok(await p.locator('.sheet').count()===0&&/Karton 02/.test(await text(p,'#view h2')),'Wstecz zamyka okno')
 await p.goBack();await pause(150);ok((await text(p,'#view h2')).trim()==='Kartony','Wstecz wraca do kartonów');await p.goBack();await pause(150);ok(await p.locator('#q').count()===1,'Wstecz wraca do Szukaj')

 {await pause(460);await tap(p,'Kartony','#nav');const n=await p.locator('#view .card').count();await pause(460);await tap(p,'Puste','.seg');ok(await p.locator('text=Nie ma pustych kartonów').count()===1,'telefon: filtr kartonów');await pause(460);await tap(p,'Wszystkie','.seg');ok(await p.locator('#view .card').count()===n&&await p.evaluate(()=>{const r=document.querySelector('.seg');return r.scrollWidth<=r.clientWidth}),'telefon: filtr mieści się');await shot(p,'37-filtr-kartony')}
 {await pause(460);await tap(p,'Szukaj','#nav');await pause(460);if(!await p.locator('[data-a^=flip].back').count()){await p.locator('#res .act').first().click();await pause(460)}
 const n=await p.locator('#res .card').count(),o=await outs();await tap(p,'W kartonach','.seg');ok(o>0&&await p.locator('#res .card').count()===n-o,'telefon: filtr W kartonach',[n,o]);await shot(p,'38-w-kartonach')
 const w=await p.evaluate(()=>[document.querySelector('.bar .seg').getBoundingClientRect().height,document.querySelector('#view').scrollWidth-document.querySelector('#view').clientWidth]);ok(w[0]>=44&&w[1]<=0,'telefon: filtr wygodny i mieści się',w)
 await pause(460);await tap(p,'Wszystkie','.seg');ok(await p.locator('#res .card').count()===n,'telefon: znów wszystkie')}
 /* ---- sesja ---- */
 await pause(500);await tap(p,'Sesje','#nav');await shot(p,'06-sesje');await p.locator('#view .act',{hasText:'Powtórz'}).click();ok(/Wielkanoc 2027/.test(await text(p,'#view h2')),'powtórzona sesja 2027')
 await pause(460);await p.locator('#view .act').first().click();await pause(500);ok(/1 z 7/.test(await text(p,'#view')),'odhaczenie');await shot(p,'07-sesja');{const g=await p.evaluate(async()=>{const s=await import('./js/store.js'),r=e=>e.getBoundingClientRect(),v=document.querySelector('#view');return {f:[...document.querySelectorAll('.frame')].map(f=>{const b=f.querySelector('h3').title.slice(7,9),q=r(f);return [...f.querySelectorAll('.card')].every(c=>s.get('item',c.querySelector('.open').dataset.a.slice(5)).box===b&&r(c).left>=q.left&&r(c).right<=q.right&&r(c).bottom<=q.bottom)&&r(f.querySelector('h3')).bottom<=r(f.querySelector('.card')).top}),n:document.querySelectorAll('.frame .card').length,over:v.scrollWidth-v.clientWidth}});ok(g.f.length>1&&g.f.every(Boolean)&&g.n===7&&g.over<=0,'telefon: kartony sesji w ramkach',g)}
 {const at=async t=>{await pause(460);await tap(p,t,'#nav');return p.evaluate(()=>{const r=document.querySelector('#view .card').getBoundingClientRect(),v=document.querySelector('#view');return [Math.round(r.left),Math.round(r.width),v.scrollWidth-v.clientWidth].join()})},w=[await at('Szukaj'),await at('Kartony'),await at('Wyjęte')];await shot(p,'39-wyjete');w.push(await at('Sesje'));{const left=()=>p.evaluate(()=>[...document.querySelectorAll('#view .mos img')].filter(i=>!i.naturalWidth).length),t0=Date.now();while(await left()&&Date.now()-t0<5000)await pause(50);const n=await p.locator('#view .mos img').count(),l=await left();console.log('miniatury',n,'brak',l,'po ms',Date.now()-t0);ok(n>=8&&l===0,'telefon: wszystkie miniatury sesji wczytane',[n,l])}await shot(p,'40-sesje');ok(new Set(w).size===1&&w[0].endsWith(',0')&&await p.locator('#view .away').count()>0,'telefon: jednakowe kafelki w czterech zakładkach',w);await pause(460);await p.locator('#view .card').first().click();await pause(460)}
 await tap(p,'Zabierz wszystko naraz');await pause(500);await tap(p,'Po sesji: odłóż wszystko');await shot(p,'08-co-wraca');await tap(p,'Gotowe, odłożone');ok(await outs()===o0,'po sesji wszystko wróciło',await outs())
 await pause(500);await tap(p,'Sesje','#nav');await tap(p,'Przygotuj nową sesję');await p.locator('.sheet .chip').nth(3).click();await tap(p,'Dalej: wybierz rzeczy','.sheet');await p.locator('#res .card').nth(0).click();await p.locator('#res .card').nth(3).click();await shot(p,'09-wybieranie');await tap(p,/Gotowe \(2\)/);ok(/0 z 2/.test(await text(p,'#view')),'nowa sesja z 2 rzeczami')

 /* ---- dodawanie z galerii z podpowiedzią ---- */
 await pause(500);await tap(p,'Dodaj','#top');await shot(p,'10-dodaj')
 await p.setInputFiles('#files',sample.slice(0,3).map((x,i)=>({name:i+'.jpg',mimeType:'image/jpeg',buffer:x.jpg})));await p.waitForFunction(()=>document.querySelectorAll('#strip button').length===3)
 await tap(p,/Dalej: wybierz karton \(3\)/);await shot(p,'11-karton');await p.locator('.sheet .bx').nth(4).click()
 await p.waitForFunction(()=>[...document.querySelectorAll('.rev input')].every(i=>i.value));ok(await p.locator('.rev input').first().inputValue()==='Króliczek pluszowy','AI podpowiada nazwę')
 ok((await p.locator('.rev').first().locator('.chip').allInnerTexts()).some(t=>t.startsWith('Wielkanoc')),'tag dopasowany do istniejącego „Wielkanoc”');await p.locator('.rev input').first().fill('Mój królik');await shot(p,'12-nazwy')
 await tap(p,/Gotowe, dodaj \(3\)/);await p.waitForSelector('.sheet',{state:'detached'});ok(/Karton 05/.test(await text(p,'#view h2'))&&await p.locator('text=Mój królik').count()>0,'dodane do kartonu 05')
 ok(await settle(p),'nowe zdjęcia wysłane');const n1=c.files.size;await p.click('#top [data-a=undo]');await settle(p);await pause(1500);{const k=await p.evaluate(async()=>(await import('./js/store.js')).trash().map(x=>x.name));ok(c.files.size===n1&&k.includes('Mój królik'),'cofnięte dodanie idzie do kosza, zdjęcia zostają',[n1,c.files.size,k])}

 /* ---- słaby internet ---- */
 c.down=true;await pause(300);await tap(p,'Szukaj','#nav');const t0=Date.now();await p.locator('#res .act').first().click();await p.waitForFunction(()=>/Wyjęte|Odłożone/.test(document.querySelector('#say').textContent));ok(Date.now()-t0<700,'stuknięcie bez sieci natychmiast',Date.now()-t0)
 await pause(1500);ok(/Słaby internet/.test(await text(p,'#net')),'komunikat o słabym internecie',await text(p,'#net'))
 await tap(p,'Dodaj','#top');await p.setInputFiles('#files',{name:'x.jpg',mimeType:'image/jpeg',buffer:sample[5].jpg});await p.waitForSelector('#next button');await tap(p,/wybierz karton/);await p.locator('.bx').first().click();await tap(p,/Gotowe, dodaj/);await p.waitForSelector('.sheet',{state:'detached'});ok(await p.locator('text=Bez nazwy').count()>0,'dodanie bez sieci')
 await p.reload();await p.waitForSelector('#nav button');ok(await p.locator('text=Bez nazwy: 1 rzecz').count()===1,'po ponownym uruchomieniu dane są w telefonie')
 c.down=false;await p.evaluate(async()=>(await import('./js/store.js')).later());ok(await settle(p),'po powrocie sieci wysłane')
 await p.click('[data-a=nameless]');await p.waitForFunction(()=>document.querySelector('.rev input')?.value);await tap(p,'Zapisz','.sheet');ok(await p.locator('text=Bez nazwy:').count()===0,'nazwanie później')

 /* ---- drugie urządzenie ---- */
 const p2=await newPage(c);await login(p2);await p2.waitForSelector('#res .card');const id=await p.evaluate(async()=>(await import('./js/store.js')).items()[0].id)
 const set=(pg,s)=>pg.evaluate(async([id,s])=>{const st=await import('./js/store.js');st.change([{kind:'item',id,set:s}]);await st.sync()},[id,s])
 await set(p,{name:'Z telefonu 1'});await set(p2,{out:true});await settle(p2);await p.evaluate(async()=>(await import('./js/store.js')).sync());await pause(300)
 const both=await p.evaluate(async id=>{const x=(await import('./js/store.js')).get('item',id);return [x.name,x.out]},id);ok(both[0]==='Z telefonu 1'&&both[1]===true,'zmiany z dwóch urządzeń się łączą',both);ok(!p2.errors.length,'drugie urządzenie bez błędów',p2.errors);await p2.context().close()

 /* ---- PDF, kopia ---- */
 const save=async(n)=>{const [d]=await Promise.all([p.waitForEvent('download'),p.click('.sheet a.main')]);const f=path.join(out,n);await d.saveAs(f);return f}
 await pause(500);await p.click('[data-a="sheet:set"]');await shot(p,'13-ustawienia');await tap(p,'Drukuj etykiety i listy','.sheet');await shot(p,'14-drukuj')
 await tap(p,/Etykiety z kodem/);await p.waitForSelector('.sheet a.main',{timeout:20000});ok(fs.statSync(await save('etykiety.pdf')).size>5000,'PDF etykiet')
 await p.click('[data-a=close]');await pause(500);await p.click('[data-a="sheet:set"]');await tap(p,'Drukuj etykiety i listy','.sheet');await tap(p,/Lista zawartości/);await p.waitForSelector('.sheet a.main',{timeout:30000});ok(fs.statSync(await save('zawartosc.pdf')).size>20000,'PDF zawartości');await p.click('[data-a=close]')
 {await pause(500);await tap(p,'Sesje','#nav');await pause(460);await p.locator('#view .card .open').first().click();await pause(460);await shot(p,'41-sesja-drukuj');await tap(p,'Drukuj listę (PDF)','#view');await p.waitForSelector('.sheet a.main',{timeout:30000});const n=await p.locator('.sheet a.main').getAttribute('download');ok(/^sesja-[a-z0-9-]+\.pdf$/.test(n)&&fs.statSync(await save('sesja.pdf')).size>20000,'PDF sesji',n);await p.click('[data-a=close]')
 // dużo rzeczy, długie nazwy i brak zdjęcia: kilka stron
 const b=await p.evaluate(async()=>{const s=await import('./js/store.js'),m=await import('./js/pdf.js'),a=s.items(),many=[...a,...a,...a].slice(0,46).map((x,i)=>i<26?{...x,box:'01'}:x).map((x,i)=>i===2?{...x,name:'Bardzo długa nazwa rekwizytu, która na pewno nie zmieści się w jednej linijce'}:i===3?{...x,photo:'brak'}:x),r=await m.session({name:'Sesja noworodkowa z bardzo długą nazwą, żółta łąka, źdźbła i ćmy, grudzień 2027'},many,()=>{});return [r.missing,[...new Uint8Array(await r.blob.arrayBuffer())]]});fs.writeFileSync(path.join(out,'sesja-duza.pdf'),Buffer.from(b[1]));ok(b[0]===1,'duża sesja w PDF',b[0]);await pause(460);await tap(p,'Szukaj','#nav')}
 await pause(500);await p.click('[data-a="sheet:set"]');await tap(p,'Zapisz kopię zapasową','.sheet');await p.waitForSelector('.sheet a.main',{timeout:30000});const zip=await save('kopia.zip');await p.click('[data-a=close]')
 const c3=cloud(),p3=await newPage(c3);await login(p3);await p3.waitForSelector('text=Tu będą');await p3.setInputFiles('#zips',zip);await p3.waitForSelector('#res .card',{timeout:30000});ok(/22 rzeczy/.test(await text(p3,'#res .bar')),'kopia wczytana na pustym koncie',await text(p3,'#res .bar'))
 const sess=await p3.evaluate(async()=>(await import('./js/store.js')).sessions().map(s=>s.name+':'+s.items.length));ok(sess.length===3,'sesje z kopii',sess)
 if(process.env.STARY_ZIP){const c4=cloud(),p4=await newPage(c4);await login(p4);await p4.waitForSelector('text=Tu będą');await p4.setInputFiles('#zips',process.env.STARY_ZIP.split(';'));await p4.waitForSelector('#res .card',{timeout:30000});ok(true,'kopia ze starej aplikacji: '+await text(p4,'#res .bar'));await p4.context().close()}
 await p3.setInputFiles('#zips',{name:'zly.zip',mimeType:'application/zip',buffer:Buffer.from('nic')});await p3.waitForSelector('.toast');ok(/kopii/.test(await text(p3,'.toast')),'zły plik: prosty komunikat',await text(p3,'.toast'));await p3.context().close()

 /* ---- lista tagów ---- */
 const tagi=()=>p.evaluate(async()=>{const n={};for(const x of (await import('./js/store.js')).items())for(const t of x.tags||[])n[t]=(n[t]||0)+1;return n}),tg0=await tagi(),rzeczy=await p.evaluate(async()=>(await import('./js/store.js')).items().length)
 await pause(500);await p.click('[data-a="sheet:set"]');await p.click('.sheet summary');await tap(p,/^Tagi/,'.sheet');await shot(p,'26-tagi');await pause(460)
 await p.click('[data-a="tagopen:Noworodki"]');await shot(p,'27-tag');await pause(460);await tap(p,'Usuń tag','.sheet');let t2=await tagi();ok(!t2.Noworodki&&t2.Wielkanoc===tg0.Wielkanoc,'usunięty tag znika ze wszystkich rzeczy',t2);await shot(p,'28-tag-usuniety')
 ok(rzeczy===await p.evaluate(async()=>(await import('./js/store.js')).items().length),'rzeczy zostają')
 await pause(460);await p.click('[data-a=tagundo]');ok(JSON.stringify(await tagi())===JSON.stringify(tg0),'Cofnij przywraca tag',await tagi())
 await pause(460);await p.click('[data-a="tagopen:Noworodki"]');await p.fill('#nm','noworodek');await tap(p,'Zapisz nazwę');t2=await tagi();ok(t2.noworodek===tg0.Noworodki&&!t2.Noworodki,'zmiana nazwy',t2)
 await pause(460);await p.click('[data-a="tagopen:noworodek"]');await p.fill('#nm','Noworodek');await tap(p,'Zapisz nazwę');ok((await tagi()).Noworodek===tg0.Noworodki,'zmiana wielkości liter')
 await pause(460);await p.click('[data-a="tagopen:Noworodek"]');await p.fill('#nm','WIELKANOC');await tap(p,'Zapisz nazwę');t2=await tagi();ok(!t2.Noworodek&&!t2.WIELKANOC&&t2.Wielkanoc===tg0.Wielkanoc+tg0.Noworodki,'łączenie dwóch tagów',[tg0,t2])
 await pause(460);await p.goBack();await pause(200);ok(!await p.locator('[data-a^=tagopen]').count(),'Wstecz wychodzi z listy');for(let i=0;i<3&&await p.locator('.sheet').count();i++){await pause(460);await p.click('[data-a=close]')}
 for(let i=0;i<3;i++){await pause(500);await p.click('#top [data-a=undo]')}ok(JSON.stringify(await tagi())===JSON.stringify(tg0),'górne Cofnij po kolei',await tagi())

 /* ---- kosz ---- */
 await pause(500);await p.locator('#res .open').first().click();await tap(p,'Edytuj','.sheet');await pause(400);await shot(p,'15-edycja');await tap(p,'Usuń','.sheet');const f0=c.files.size,k0=await p.evaluate(async()=>(await import('./js/store.js')).trash().length);await pause(500);await p.click('[data-a="sheet:set"]');await tap(p,/^Kosz/,'.sheet');await tap(p,'Opróżnij kosz','.sheet');await pause(500);await tap(p,/Tak, usuń/);await pause(2500);ok(k0===4&&c.files.size===f0-2*k0,'opróżniony kosz usuwa pliki',[k0,f0,c.files.size])
 await p.click('[data-a="sheet:set"]');await pause(500);await p.click('.sw');await p.click('[data-a=close]');await pause(300);await shot(p,'16-duze-litery')
 ok(!p.errors.length,'brak błędów w konsoli',p.errors)
 }
 if(run('komputer')){
 /* ---- układ na komputer: równe krawędzie, rozsądne przyciski, wszystko widoczne ---- */
 const k=cloud();k.old=c.old;sample.forEach((x,i)=>k.files.set(`asiarnia/${UID}/p${i}/full.jpg`,x.jpg));const p=await newPage(k,{mouse:true});await p.setViewportSize({width:1920,height:1080});await shot(p,'k0-logowanie');await bring(p)
 await p.evaluate(async()=>{const s=await import('./js/store.js'),a=s.items();s.change([{kind:'item',id:a[1].id,set:{out:true}},{kind:'item',id:a[4].id,set:{out:true}},{kind:'session',id:'s-kom',set:{name:'Komunie 2027',items:a.slice(3,9).map(x=>x.id),done:false,at:9e12}},{kind:'session',id:'s-stara',set:{name:'Boże Narodzenie 2025',items:a.slice(1,4).map(x=>x.id),done:true,at:1}}])})
 const undo=()=>p.evaluate(()=>{const u=document.querySelector('#nav .undo'),r=u.getBoundingClientRect(),others=[...document.querySelectorAll('#nav button:not(.undo)')].map(e=>e.getBoundingClientRect()).filter(r=>r.height);return {off:u.disabled,low:Math.round(innerHeight-r.bottom),clear:others.every(o=>o.bottom<=r.top),left:r.left<30,top:!!document.querySelector('#top').getBoundingClientRect().height}})
 const nice=async n=>{await pause(500);await shot(p,n);const r=await p.evaluate(()=>{
   const vis=e=>{const r=e.getBoundingClientRect();return r.width&&r.height},v=document.querySelector('#view'),L=v.getBoundingClientRect().left+33
   const off=[...v.children].filter(e=>vis(e)).map(e=>[e.className||e.tagName,Math.round(e.getBoundingClientRect().left-L)]).filter(x=>Math.abs(x[1])>6)
   const root=document.querySelector('.sheet')||document.querySelector('#app'),huge=[...root.querySelectorAll('.main,.sec,.act,.chip,nav button')].filter(vis).filter(e=>{const r=e.getBoundingClientRect();return r.height>60||r.width>430}).map(e=>e.textContent)
   return {off,huge,wide:v.scrollWidth-v.clientWidth}});ok(!r.off.length&&!r.huge.length&&r.wide<=0,'komputer '+n,r)}
 /* przeskok: wyjęcie i odłożenie nie rusza układu ani o piksel */
 {const sizes=()=>p.evaluate(()=>[...document.querySelectorAll('#res .pic')].slice(0,9).map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.width].map(Math.round)}).join('|')+' '+(document.documentElement.scrollHeight-innerHeight)+' '+(document.documentElement.scrollWidth-innerWidth))
 await pause(4200);const s0=await sizes(),seenSizes=new Set();for(let i=0;i<2;i++){await p.locator('#res .act').first().click();for(let j=0;j<8;j++){seenSizes.add(await sizes());await pause(60)}await pause(300)}
 ok(s0.endsWith(' 0 0')&&seenSizes.size===1&&seenSizes.has(s0),'komputer: wyjmij i odłóż bez przeskoku',[s0,...seenSizes])}
 const tab=async(t,n)=>{await pause(460);await p.click(`#nav [data-a="tab:${t}"]`);await nice(n)}
 for(const [w,h] of [[1920,1080],[1366,700],[940,620]]){const z=w+'-';await p.setViewportSize({width:w,height:h});await tab('find','k-'+z+'szukaj')
  {const u=await undo();ok(!u.off&&u.low>=0&&u.low<=24&&u.clear&&u.left&&!u.top,'komputer '+w+': Cofnij na dole panelu',u)}
  await pause(460);await p.locator('#res .open').first().click();await nice('k-'+z+'rzecz');ok(await p.evaluate(()=>{const s=document.querySelector('.sheet').getBoundingClientRect();return [...document.querySelectorAll('.sheet button')].every(b=>b.getBoundingClientRect().bottom<=s.bottom&&s.bottom<=innerHeight)}),'komputer '+w+': przyciski rzeczy widoczne');await p.click('[data-a=close]')
  await tab('boxes','k-'+z+'kartony');await tab('ses','k-'+z+'sesje');await tab('out','k-'+z+'wyjete')}
 await p.setViewportSize({width:1600,height:900});await tab('boxes','k-kartony');await pause(460);await p.locator('.card').first().click();await nice('k-karton');ok(await p.evaluate(()=>{const c=getComputedStyle(document.querySelector('main [data-a=menu]'));return c.borderTopWidth!=='0px'&&c.borderTopColor!=='rgba(0, 0, 0, 0)'}),'komputer: „...” wygląda jak przycisk');await tab('ses','k-ses');ok((await p.locator('#view h3').allInnerTexts()).join()==='Obecne,Archiwalne','sesje: Obecne i Archiwalne');
 for(const reducedMotion of ['no-preference','reduce']){await p.emulateMedia({reducedMotion});const o=()=>p.evaluate(()=>{const c=getComputedStyle(document.querySelector('#view .card .mos'));return [c.outlineColor,c.outlineOffset]});await p.mouse.move(5,890);await pause(400);const a=await o(),r=await p.locator('#view .card .mos').first().boundingBox();await p.mouse.move(r.x+60,r.y+60);const seen=[];for(let i=0;i<14;i++){seen.push((await o()).join());await pause(20)}await pause(300);const z=await o();ok(a[0]==='rgba(0, 0, 0, 0)'&&/^rgb\(/.test(z[0])&&z[1]==='2px'&&seen.some(x=>/rgba\(133, 5, 5, 0\.\d+\)/.test(x)),'ramka kafelka pojawia się płynnie: '+reducedMotion,[a,seen,z]);if(reducedMotion==='reduce')ok(await p.evaluate(()=>[...document.querySelectorAll('button,.card,nav *')].every(e=>parseFloat(getComputedStyle(e).transitionDuration)===0||e.matches('.pic,.mos'))),'inne animacje dalej słuchają systemu');await p.emulateMedia({reducedMotion:null})}await pause(460);await p.click('[data-a="ses:s-kom"]');await nice('k-sesja')
 {const g=await p.evaluate(async()=>{const s=await import('./js/store.js'),r=e=>e.getBoundingClientRect(),v=document.querySelector('#view');return {f:[...document.querySelectorAll('.frame')].map(f=>{const b=f.querySelector('h3').title.slice(7,9),q=r(f);return [...f.querySelectorAll('.card')].every(c=>s.get('item',c.querySelector('.open').dataset.a.slice(5)).box===b&&r(c).left>=q.left&&r(c).right<=q.right&&r(c).bottom<=q.bottom)&&r(f.querySelector('h3')).bottom<=r(f.querySelector('.card')).top}),n:document.querySelectorAll('.frame .card').length,over:v.scrollWidth-v.clientWidth}});ok(g.f.length>1&&g.f.every(Boolean)&&g.n===6&&g.over<=0,'komputer: kartony sesji w ramkach',g);await p.setViewportSize({width:940,height:620});await nice('k-sesja-male');await p.setViewportSize({width:1600,height:900})}
 await pause(460);await p.click('[data-a=change]');await nice('k-wybieranie');await p.click('[data-a=cancel]')
 await tab('find','k-f');await pause(460);await p.locator('#res .open').first().click();await pause(460);await tap(p,'Edytuj','.sheet');await nice('k-edycja');await pause(460);await tap(p,'Pobierz ze zdjęcia','.sheet');await nice('k-probnik');for(let i=0;i<4&&await p.locator('.sheet').count();i++){await pause(460);await p.click('[data-a=close]')}
 await p.click('#nav [data-a="sheet:set"]');await nice('k-ustawienia');await p.click('[data-a=close]');await pause(460);await p.click('#nav [data-a=add]');await nice('k-dodaj');await p.click('[data-a=close]')
 await p.evaluate(()=>{document.querySelector('#view').scrollTop=400});await pause(200);await shot(p,'k-przewiniete')
 await p.evaluate(()=>localStorage.setItem('grasiarnia-big','1'));await tab('find','k-duze');await p.evaluate(()=>localStorage.removeItem('grasiarnia-big'))
 ok(!await p.locator('#nav [data-a=scan]').isVisible()&&await p.locator('#nav [data-a=add]').isVisible(),'komputer: Skanuj ukryty, Dodaj w panelu')
 {await pause(460);await p.click('#nav [data-a="tab:find"]');await pause(460);const i=await p.evaluate(async()=>{const s=await import('./js/store.js');return s.items().find(x=>x.colors?.length&&x.tags?.length).id});await p.locator(`#res [data-a="item:${i}"]`).click();await pause(500)
 const f=await p.evaluate(()=>{const r=e=>e.getBoundingClientRect(),t=r(document.querySelector('.facts .tg')),c=[...document.querySelectorAll('.facts span:not(.tg):has(.sw1)')].map(r);return [c.length,t.left-c[0].left,t.top-Math.max(...c.map(x=>x.bottom))]});ok(f[0]>0&&Math.abs(f[1])<1&&f[2]>0,'tagi w osobnej linii pod kolorami',f);await nice('k-rzecz-tagi');await p.click('.sheet [data-a=close]')}
 /* kropki kolorów pod zdjęciem */
 {await pause(460);await p.click('#nav [data-a="tab:find"]');await pause(460);const st=()=>p.evaluate(()=>[document.querySelectorAll('#res .card').length,[...document.querySelectorAll('.dots .dot[aria-pressed=true]')].map(e=>e.dataset.a.slice(6)).join(),document.querySelector('#res .bar').textContent]),s0=await st()
 const lay=await p.evaluate(()=>[...document.querySelectorAll('#res .card')].map(e=>{const r=x=>x.getBoundingClientRect(),q=r(e.querySelector('.pic')),i=[...e.querySelectorAll('.tone i')].map(r),t=e.querySelector('.t'),n=r(t).top+parseFloat(getComputedStyle(t).paddingTop);return i.every(b=>b.top>=q.bottom&&b.bottom<=n&&b.right<=q.right)&&(!i.length||Math.abs(i[0].left-q.left)<=1)}));ok(lay.every(Boolean)&&await p.locator('.tone').count()>0,'kropki między zdjęciem a nazwą',lay)
 await nice('k-kropki');const t=p.locator('.tone').first(),c=(await t.getAttribute('data-a')).slice(5);await t.click();const s1=await st();ok(s1[1]===c&&s1[0]<s0[0]&&await p.evaluate(c=>[...document.querySelectorAll('#res .card')].every(e=>e.querySelector(`[data-a="tone:${c}"][aria-pressed=true]`)),c),'kropka pod zdjęciem filtruje',[c,s0,s1]);await nice('k-kropki-filtr')
 await pause(460);await p.click(`.dots [data-a="color:${c}"]`);ok(JSON.stringify(await st())===JSON.stringify(s0),'duża kropka zdejmuje ten sam filtr');await pause(460);await p.click(`.dots [data-a="color:${c}"]`);ok(JSON.stringify(await st())===JSON.stringify(s1),'duża i mała kropka dają to samo');await pause(460);await p.locator(`[data-a="tone:${c}"]`).first().click();ok(JSON.stringify(await st())===JSON.stringify(s0),'ponowne kliknięcie zdejmuje filtr')
 await pause(460);await p.click('#nav [data-a="tab:out"]');ok(await p.locator('.tone').count()===0,'kropki tylko w Szukaj')}
 /* filtry ze starej aplikacji */
 {await pause(460);await p.click('#nav [data-a="tab:find"]');const cnt=()=>p.locator('#res .card').count(),n=await cnt(),o=await p.evaluate(async()=>(await import('./js/store.js')).items().filter(x=>x.out).length)
 await pause(460);await p.click('[data-a="only:1"]');ok(o>0&&await cnt()===n-o,'filtr: W kartonach',[n,o,await cnt()]);await nice('k-w-kartonach');await pause(460);await p.locator('#res .act').first().click();ok(await cnt()===n-o-1,'wyjęta rzecz znika z „W kartonach”');await pause(460);await p.click('#nav [data-a=undo]');await pause(460);await p.click('[data-a="only:"]');ok(await cnt()===n,'filtr: Wszystkie')
 await p.evaluate(async()=>(await import('./js/store.js')).change([{kind:'box',id:'09',set:{name:'Zapas'}}]));await p.click('#nav [data-a="tab:boxes"]')
 const want=await p.evaluate(async()=>{const s=await import('./js/store.js'),r={all:0,full:0,open:0,empty:0};for(const b of s.boxes()){const a=s.items().filter(x=>x.box===b.id);r.all++;r[!a.length?'empty':a.some(x=>x.out)?'open':'full']++}return r}),got={}
 const mark=await p.evaluate(async()=>{const s=await import('./js/store.js');return [...document.querySelectorAll('#view .card')].map((e,i)=>[e.querySelectorAll('.away').length,Math.min(4,s.items().filter(x=>x.box===s.boxes()[i].id&&x.out).length),e.querySelectorAll('.pic').length<=4])});ok(mark.some(x=>x[1])&&mark.every(x=>x[0]===x[1]&&x[2]),'wyjęte oznaczone na kafelkach kartonów',mark)
 await pause(460);await p.click('#nav [data-a="tab:ses"]');const sm=await p.evaluate(async()=>{const s=await import('./js/store.js'),id=e=>(e.dataset.a||e.querySelector('[data-a^="ses:"]').dataset.a).slice(4);return [...document.querySelectorAll('#view .card')].map(e=>[e.querySelectorAll('.away').length,Math.min(4,s.get('session',id(e)).items.filter(i=>s.get('item',i)?.out).length)])});ok(sm.some(x=>x[1])&&sm.every(x=>x[0]===x[1]),'wyjęte oznaczone na kafelkach sesji',sm);await nice('k-sesje-wyjete');await pause(460);await p.click('#nav [data-a="tab:boxes"]')
 for(const m of ['full','open','empty','all']){await pause(460);await p.click(`[data-a="mode:${m}"]`);got[m]=await p.locator('#view .card').count();if(m==='open')await nice('k-otwarte')}
 ok(JSON.stringify(Object.entries(want).sort())===JSON.stringify(Object.entries(got).sort())&&want.empty===1,'filtr kartonów',[want,got])
 await pause(460);await p.click('#nav [data-a="sheet:set"]');ok(!await p.locator('.sheet details').count()&&await p.locator('.sheet .sec').count()>=11&&await p.evaluate(()=>{const s=document.querySelector('.sheet');return s.scrollHeight<=s.clientHeight+1}),'ustawienia w całości bez „Więcej”');await p.click('[data-a=close]')}
 /* te same kafelki w czterech zakładkach */
 {const w={};for(const x of ['find','boxes','ses','out']){await pause(460);await p.click(`#nav [data-a="tab:${x}"]`);w[x]=await p.evaluate(()=>{const r=document.querySelector('#view .card .pic, #view .card .mos').closest('.card').getBoundingClientRect();return [Math.round(r.left),Math.round(r.width)].join()})}ok(new Set(Object.values(w)).size===1,'komputer: kafelki jednakowe w zakładkach',w)}
 {for(let i=0;i<40&&!(await undo()).off;i++){await pause(460);await p.click('#nav .undo')}const u=await undo();ok(u.off&&u.low<=24,'komputer: Cofnij wyszarzone, gdy nie ma czego cofnąć',u);await nice('k-cofnij-szare')}
 ok(!p.errors.length,'komputer: brak błędów w konsoli',p.errors)
 }
 if(run('kolory')){
 /* ---- próbnik i własne kolory ---- */
 const k=cloud();k.old=c.old;sample.forEach((x,i)=>k.files.set(`asiarnia/${UID}/p${i}/full.jpg`,x.jpg));const p=await newPage(k);await bring(p)
 const st=f=>p.evaluate(f),own=()=>st(async()=>(await import('./js/store.js')).colors().map(x=>x.name+' '+x.hex)),of=()=>p.evaluate(async i=>(await import('./js/store.js')).get('item',i).colors,id)
 await p.fill('#q','miś');const id=(await p.locator('#res .open').first().getAttribute('data-a')).slice(5);await p.locator('#res .open').first().click();const c0=await of()
 await pause(460);await tap(p,'Edytuj','.sheet');await p.fill('#nm','Miś testowy');await p.fill('#tg','Testowe');await pause(460);await tap(p,'Pobierz ze zdjęcia','.sheet');await p.waitForFunction(()=>/Dotknij|Kliknij/.test(document.querySelector('#found').textContent))
 ok(await p.locator('#pickuse').isDisabled(),'przed wyborem przyciski nieaktywne')
 // znany kolor w znanym miejscu: lewa połowa szałwiowa, prawa czerwona
 await p.evaluate(async i=>{const s=await import('./js/store.js'),c=document.createElement('canvas');c.width=1200;c.height=900;const g=c.getContext('2d');g.fillStyle='#9caf88';g.fillRect(0,0,600,900);g.fillStyle='#d83633';g.fillRect(600,0,600,900);window.proba=await new Promise(r=>c.toBlob(r,'image/jpeg',.95));const n=await s.addPhoto(proba,proba);s.change([{kind:'item',id:i,set:{photo:n}}])},id)
 await pause(460);await p.click('[data-a=close]');ok(await p.locator('#nm').inputValue()==='Miś testowy'&&await p.locator('#tg').inputValue()==='Testowe','powrót nie gubi wpisanego tekstu')
 const go=async(fx,fy=.5)=>{await pause(460);await tap(p,'Pobierz ze zdjęcia','.sheet');await p.waitForFunction(()=>/Dotknij|Kliknij/.test(document.querySelector('#found').textContent));const r=await p.locator('#photo').boundingBox();await p.mouse.move(r.x+r.width*.5,r.y+r.height*.5);await p.mouse.down();await p.mouse.move(r.x+r.width*fx,r.y+r.height*fy,{steps:4});return r}
 await go(.25);await shot(p,'29-probnik');await p.mouse.up();ok(!await p.locator('#picknew').isDisabled()&&/Najbliższy/.test(await text(p,'#found')),'szałwiowy to nowy odcień',await text(p,'#found'))
 const fits=[];for(const [w,h] of [[390,800],[320,568],[740,360]]){await p.setViewportSize({width:w,height:h});await pause(80);fits.push(await st(()=>Math.max(...[...document.querySelectorAll('.sheet button')].map(e=>e.getBoundingClientRect().bottom))<=innerHeight&&document.querySelector('#photo').getBoundingClientRect().height>100))}ok(fits.every(Boolean),'próbnik mieści się na ekranie',fits);await p.setViewportSize({width:390,height:800})
 await pause(460);await tap(p,'Zapisz jako nowy kolor');await p.fill('#nm','zielony');await pause(460);await tap(p,'Zapisz kolor');await shot(p,'36-powtorzona');ok(/już jest/.test(await text(p,'#wrong')),'nazwa nie może się powtórzyć')
 await p.fill('#nm','Szałwiowy');await shot(p,'30-nowy-kolor');await pause(460);await tap(p,'Zapisz kolor');const o1=await own();ok(o1.length===1&&/^Szałwiowy #9[b-d]a[e-f0]8[7-9]$|^Szałwiowy #9[b-d]b08[7-9]$/.test(o1[0]),'odczytany kolor zgadza się ze zdjęciem',o1)
 ok(await p.locator('.sheet .dot[aria-label="Szałwiowy"][aria-pressed=true]').count()===1&&await p.locator('#nm').inputValue()==='Miś testowy','nowy kolor zaznaczony w edycji');await shot(p,'31-edycja-kolor')
 await go(.25,.4);await p.mouse.up();ok(/Masz już taki kolor: *Szałwiowy/.test(await text(p,'#found'))&&await p.locator('#picknew').isDisabled(),'drugi raz ten sam odcień: podpowiada istniejący',await text(p,'#found'))
 await pause(460);await p.click('#pickuse');await go(.75);await p.mouse.up();ok(await text(p,'#pickuse')==='Użyj: Czerwony','kolor z listy rozpoznany',await text(p,'#pickuse'));await pause(460);await p.click('#pickuse');await pause(460);await tap(p,'Zapisz','.sheet .stick')
 const it=await p.evaluate(async i=>{const x=(await import('./js/store.js')).get('item',i);return [x.name,x.tags.includes('Testowe'),x.colors.length<=3,x.colors.includes('Czerwony')]},id);ok(it[0]==='Miś testowy'&&it[1]&&it[2]&&it[3],'zapisana rzecz',it)
 await p.fill('#q','');await p.click('#view .dot[aria-label="Szałwiowy"]');ok(/1 rzecz · szałwiowy/.test(await text(p,'#res .bar')),'filtr po własnym kolorze',await text(p,'#res .bar'));await shot(p,'32-filtr');await pause(460);await p.click('#view .dot[aria-label="Szałwiowy"]')
 await p.fill('#q','szalwiowy');ok(await p.locator('#res .card').count()===1,'szukanie po nazwie koloru');await p.fill('#q','')
 const auto=await st(async()=>{const {prepare,decode}=await import('./js/image.js'),{colors}=await import('./js/store.js'),c=document.createElement('canvas');c.width=c.height=600;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,600,600);g.fillStyle='#9caf88';g.beginPath();g.arc(300,300,190,0,7);g.fill();return [(await prepare(c)).colors[0]===colors()[0].id,(await prepare(await decode(window.proba))).colors.length]});ok(auto[0],'nowe zdjęcie samo dostaje własny kolor',auto)
 ok(await settle(p)&&[...k.rows.values()].some(r=>r.kind==='color'),'kolor wysłany do chmury')
 const p2=await newPage(k);await login(p2);await p2.waitForSelector('#view .dot[aria-label="Szałwiowy"]');ok(true,'kolor widać na drugim urządzeniu');await p2.context().close()
 await pause(460);await p.click('[data-a="sheet:set"]');await tap(p,'Zapisz kopię zapasową','.sheet');await p.waitForSelector('.sheet a.main',{timeout:30000});const [d]=await Promise.all([p.waitForEvent('download'),p.click('.sheet a.main')]),zip=path.join(out,'kopia-kolory.zip');await d.saveAs(zip);await p.click('[data-a=close]')
 const p3=await newPage(cloud());await login(p3);await p3.waitForSelector('text=Tu będą');await p3.setInputFiles('#zips',zip);await p3.waitForSelector('#view .dot[aria-label="Szałwiowy"]',{timeout:30000});ok(true,'własny kolor wraca z kopii');await p3.context().close()
 /* limit */
 await st(async()=>{const s=await import('./js/store.js');s.change([1,2,3,4,5,6,7].map(i=>({kind:'color',id:'lim-'+i,set:{name:'Limit '+i,hex:'#0000'+(16*i+15).toString(16).padStart(2,'0'),at:9e12+i}})))})
 await p.locator('[data-a="item:'+id+'"]').first().click();await pause(460);await tap(p,'Edytuj','.sheet');await p.evaluate(async()=>{const s=await import('./js/store.js'),c=document.createElement('canvas');c.width=c.height=400;const g=c.getContext('2d');g.fillStyle='#e8b9a0';g.fillRect(0,0,400,400);window.nowe=await new Promise(r=>c.toBlob(r,'image/jpeg',.95));window.nowe=await s.addPhoto(window.nowe,window.nowe)});await p.evaluate(async i=>(await import('./js/store.js')).change([{kind:'item',id:i,set:{photo:window.nowe}}]),id)
 await go(.5);await p.mouse.up();ok(await p.locator('#picknew').isDisabled()&&/8 własnych/.test(await text(p,'#found')),'limit 8 własnych kolorów',await text(p,'#found'));await shot(p,'33-limit')
 for(let i=0;i<4&&await p.locator('.sheet').count();i++){await pause(460);await p.click('[data-a=close]')}
 /* lista w ustawieniach */
 const list=async()=>{await pause(460);await p.click('[data-a="sheet:set"]');await p.click('.sheet summary');await tap(p,/^Własne kolory/,'.sheet')};await list();await shot(p,'34-wlasne-kolory');await pause(460);await p.locator('[data-a^="coloropen:"]').first().click();await p.fill('#nm','Oliwka');await pause(460);await tap(p,'Zapisz nazwę');ok((await own())[0].startsWith('Oliwka'),'zmiana nazwy koloru',await own())
 const before=await of();await pause(460);await p.locator('[data-a^="coloropen:"]').first().click();await shot(p,'35-kolor');await pause(460);await tap(p,'Usuń kolor');const after=await of();ok((await own()).length===7&&after.every(x=>/^[A-ZŻ]/.test(x)&&x.length<13)&&new Set(after).size===after.length,'usunięcie: rzecz dostaje kolor z listy',[before,after])
 await pause(460);await p.click('[data-a=colorundo]');ok((await own()).length===8&&JSON.stringify(await of())===JSON.stringify(before),'Cofnij przywraca kolor',[await own(),await of()])
 ok(!p.errors.length,'kolory: brak błędów w konsoli',p.errors)
 }
 await b.close()

 /* ---- kamera: kod kartonu 05 i rozpoznawanie rekwizytu ---- */
 for(const kind of ['qr','rzecz'].filter(run)){
 b=await chromium.launch(chrome);const q=await b.newPage();await q.goto(s.url+'?nosw');await q.addScriptTag({url:'lib/qrcode.js'})
 const video=async(name,draw)=>{const url=await q.evaluate(draw.fn,draw.arg);const f=path.join(out,kind+'-'+name);fs.writeFileSync(f+'.png',Buffer.from(url.split(',')[1],'base64'));execFileSync('ffmpeg',['-y','-loglevel','error','-loop','1','-i',f+'.png','-t','1','-r','10','-pix_fmt','yuvj420p','-q:v','2',f+'.mjpeg']);return f+'.mjpeg'}
 const code=kind==='qr'&&await video('qr',{fn:()=>{const c=document.createElement('canvas');c.width=1280;c.height=960;const g=c.getContext('2d');g.fillStyle='#c59a68';g.fillRect(0,0,1280,960);const q=qrcode(0,'M');q.addData('Asiarnia:05');q.make();const n=q.getModuleCount(),z=10;g.fillStyle='#fff';g.fillRect(480,300,(n+8)*z,(n+8)*z);g.fillStyle='#111';for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(q.isDark(r,k))g.fillRect(480+(k+4)*z,300+(r+4)*z,z,z);return c.toDataURL()}})
 const prop=kind==='rzecz'&&await video('rekwizyt',{fn:async u=>{const i=new Image();i.src=u;await i.decode();const c=document.createElement('canvas');c.width=1280;c.height=960;const g=c.getContext('2d');g.fillStyle='#ddd8d2';g.fillRect(0,0,1280,960);g.drawImage(i,240,80,800,800);return c.toDataURL()},arg:'data:image/jpeg;base64,'+sample[1].jpg.toString('base64')});await b.close()
 {const feed=code||prop
  const cam=await chromium.launch({...chrome,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+feed]})
  const w=await newPage(c,{browser:cam,camera:true});await bring(w);await tap(w,'Skanuj','#nav')
  if(kind==='qr'){await w.waitForFunction(()=>/Karton 05/.test(document.querySelector('#view h2')?.textContent||''),null,{timeout:15000}).then(()=>ok(true,'kod QR „Asiarnia:05” otwiera karton 05'),()=>ok(false,'kod QR'))}
  else{
   await w.waitForFunction(()=>document.querySelector('#cam video')?.videoWidth);await pause(500);await shot(w,'17-skaner');c.match=0;await tap(w,'Rozpoznaj rekwizyt');await w.waitForFunction(()=>!/Rozpoznaję/.test(document.querySelector('.sheet h2')?.textContent),null,{timeout:90000}).catch(()=>{});console.log('     wynik (wśród wyjętych): '+(await text(w,'.sheet h2')));await shot(w,'18-wynik')
   if(await w.locator('[data-a=guessall]').count()){c.match=1;await tap(w,'Szukaj we wszystkich');await w.waitForFunction(()=>!/Rozpoznaję/.test(document.querySelector('.sheet h2')?.textContent),null,{timeout:90000}).catch(()=>{})}
   const got=await text(w,'.sheet h2');ok(got===sample[1].name||got==='Króliczek pluszowy'||/Królik/.test(got),'rozpoznany rekwizyt: '+got,sample[1].name)
   ok((c.lastAi.references||[]).length>0&&c.lastAi.references.every(r=>r.length<125000)&&c.lastAi.photo.length<420000,'zdjęcia do AI mieszczą się w limicie')
   ok(await text(w,'.sheet .main')==='Skanuj dalej','rzecz już w kartonie: „Skanuj dalej”',await text(w,'.sheet .main'))
   await w.evaluate(async()=>{const st=await import('./js/store.js');st.change(st.items().filter(x=>/Królik/.test(x.name)).map(x=>({kind:'item',id:x.id,set:{out:true}})))})
   const left=()=>w.evaluate(async()=>(await import('./js/store.js')).items().filter(x=>x.out).length),n0=await left()
   for(let i=n0;i>0;i--){
    if(i===n0)await tap(w,'Skanuj dalej','.sheet');await w.waitForSelector('#zoomed');await pause(500);await tap(w,'Rozpoznaj rekwizyt');await w.waitForSelector('[data-a=packup]',{timeout:30000})
    const [b1,box]=await w.evaluate(async()=>{const st=await import('./js/store.js'),n=document.querySelector('.sheet h2').textContent;return [document.querySelector('.sheet .main').textContent,st.items().find(x=>x.name===n).box]});if(i===n0)await shot(w,'24-zapakuj')
    await pause(460);await w.click('[data-a=packup]');await pause(200);const txt=i>1?await text(w,'.sheet .where'):await text(w,'.toast');if(i===n0)await shot(w,'25-nastepny')
    ok(b1==='Zapakuj do '+box&&await left()===i-1&&txt.startsWith('Zapakowane do '+box+(i>1?'. Zostało: '+(i-1):'. Wszystko')),b1+' → '+txt,[b1,box,txt])
   }
   await pause(500);await w.click('#top [data-a=undo]');ok(await left()===1,'Cofnij po pakowaniu')
   await w.goto(s.url+'?nosw');await w.waitForSelector('#nav button');await tap(w,'Dodaj','#top');await tap(w,'Aparat','.sheet');await w.waitForFunction(()=>document.querySelector('#cam video')?.videoWidth);await pause(300)
   const mod=f=>w.evaluate(f),lab=()=>text(w,'#zoomed')
   ok(await lab()==='1×','aparat zaczyna od 1×',await lab());await w.click('[data-a="zoom:+"]');await w.click('[data-a="zoom:+"]');ok(await lab()==='2×','przybliżanie przyciskiem',await lab())
   const full=await mod(async()=>{const c=await import('./js/camera.js'),f=c.frame();return [f.width,document.querySelector('#cam video').videoWidth,document.querySelector('#cam video').style.transform,c.zoomRange()]});console.log('     zoom: '+JSON.stringify(full))
   const pinch=await mod(()=>{const e=document.querySelector('#cam'),r=e.getBoundingClientRect(),y=r.top+r.height/2,m=r.left+r.width/2;e.setPointerCapture=()=>{};const f=(t,i,x)=>e.dispatchEvent(new PointerEvent(t,{pointerId:i,clientX:x,clientY:y,bubbles:true}));f('pointerdown',11,m-100);f('pointerdown',12,m+100);f('pointermove',11,m-75);f('pointermove',12,m+75);f('pointerup',11,m-75);f('pointerup',12,m+75);return document.querySelector('#zoomed').textContent});ok(pinch==='1,5×','dwa palce oddalają',pinch)
   await w.evaluate(async()=>{const v=document.querySelector('#cam video'),P=MediaStreamTrack.prototype;window.wyslane=[];P.getCapabilities=()=>({zoom:{min:1,max:8,step:.1},torch:true,focusMode:['continuous','single-shot'],exposureMode:['continuous']});P.applyConstraints=async function(c){window.wyslane.push(c.advanced[0])};const g=navigator.mediaDevices.getSupportedConstraints();navigator.mediaDevices.getSupportedConstraints=()=>({...g,pointsOfInterest:true})})
   await w.click('[data-a=close]');await pause(500);await w.click('[data-a=shoot]');await w.waitForSelector('#zoomed');await pause(400);await w.click('[data-a="zoom:+"]');await w.click('#torch')
   const box=await w.locator('#cam').boundingBox();await w.mouse.click(box.x+box.width/2,box.y+box.height/2);await w.waitForSelector('.ring');await shot(w,'23-ostrosc')
   const sent=await mod(()=>window.wyslane.at(-1));ok(sent.zoom===1.5&&sent.torch===true&&sent.focusMode==='single-shot'&&Math.abs(sent.pointsOfInterest[0].x-.5)<.02,'ostrość w punkcie nie gubi zoomu i światła',sent)
   await w.reload();await w.waitForSelector('#nav button');await pause(300);await tap(w,'Dodaj','#top');await tap(w,'Aparat','.sheet');await w.waitForSelector('#zoomed');await pause(300)
   const vis=await mod(()=>Math.max(...[...document.querySelectorAll('.sheet button')].map(e=>e.getBoundingClientRect().bottom))<=innerHeight);ok(vis,'aparat: przyciski widoczne')
   for(let i=0;i<3;i++){await w.click('[data-a=snap]');await pause(150)}await w.waitForFunction(()=>document.querySelectorAll('#strip button').length===3,null,{timeout:8000}).then(()=>ok(true,'trzy szybkie zdjęcia z aparatu'),()=>ok(false,'trzy szybkie zdjęcia'));await shot(w,'19-aparat')
   await w.reload();await w.waitForSelector('#nav button');await pause(500);await tap(w,'Dodaj','#top');ok(await w.locator('#strip button').count()===3,'niedokończone zdjęcia nie giną')
  }
  ok(!w.errors.length,'skaner bez błędów ('+kind+')',w.errors);await cam.close()
 }}

 /* ---- cofanie, zmiana zdjęcia, brakujące pliki, przyczyny błędów ---- */
 if(run('bledy')){
  b=await chromium.launch(chrome);const e=cloud();e.old=c.old;for(const [k,v] of c.files)if(k.startsWith('asiarnia/'))e.files.set(k,v)
  const gone=`asiarnia/${UID}/p2/full.jpg`;e.files.delete(gone)
  const p=await newPage(e),st=(f,a)=>p.evaluate(new Function('a','return import("./js/store.js").then(s=>('+f+')(s,a))'),a),say=()=>text(p,'.toast'),bar=()=>text(p,'#net')
  const again=()=>st('s=>s.sync()'),pick=async f=>{await p.setInputFiles('#one',{name:'n.jpg',mimeType:'image/jpeg',buffer:f});}
  await login(p);await tap(p,'Przenieś ze starej aplikacji');await p.waitForSelector('#res .card',{timeout:30000})
  ok(/21 rzeczy/.test(await text(p,'#res .bar'))&&(await say()).includes('Bez zdjęcia: '+sample[2].name),'stara aplikacja: brak zdjęcia nie blokuje',await say());await shot(p,'50-bez-zdjecia');await settle(p)

  /* cofnięte dodanie i przywrócenie z kosza */
  const n0=e.files.size;await pause(460);await tap(p,'Dodaj','#top');await p.setInputFiles('#files',sample.slice(0,2).map((x,i)=>({name:i+'.jpg',mimeType:'image/jpeg',buffer:x.jpg})));await p.waitForFunction(()=>document.querySelectorAll('#strip button').length===2)
  await tap(p,/wybierz karton/);await p.locator('.sheet .bx').last().click();await p.waitForFunction(()=>[...document.querySelectorAll('.rev input')].every(i=>i.value));await tap(p,/Gotowe, dodaj/);await p.waitForSelector('.sheet',{state:'detached'});await settle(p);const n1=e.files.size
  await pause(460);await p.click('#top [data-a=undo]');ok(/^Cofnięto dodanie: 2 rzeczy\. Zdjęcia są w koszu/.test(await say()),'napis po cofnięciu dodania',await say());await shot(p,'51-cofniete');await settle(p);await pause(900)
  ok(n1===n0+4&&e.files.size===n1&&await st('s=>s.trash().length')===2,'cofnięte zdjęcia są w koszu i w chmurze',[n0,n1,e.files.size]);ok(!await st('s=>!!s.get("box","06")'),'nowy karton znika')
  await p.click('[data-a="sheet:set"]');await tap(p,/^Kosz/,'.sheet');await tap(p,'Przywróć','.sheet');ok(await st('s=>s.trash().length===1&&!!s.get("box","06")'),'przywrócenie z kosza razem z kartonem');await settle(p)
  await pause(460);await p.click('#top [data-a=undo]');ok(/przywrócenie z kosza/.test(await say()),'cofnięte przywrócenie',await say())

  /* zmiana zdjęcia nie gubi wpisanego tekstu */
  const w=await st('s=>{const x=s.items().find(x=>x.photo);return [x.id,x.photo,x.name,x.colors]}');await pause(460);await p.click('[data-a="tab:find"]');await p.fill('#q',w[2]);await p.click('[data-a="item:'+w[0]+'"]');await tap(p,'Edytuj','.sheet')
  await p.fill('#nm','Nowa nazwa');await p.fill('#tg','Komunia');await pick(sample[9].jpg);await p.waitForFunction(async a=>(await import('./js/store.js')).get('item',a[0]).photo!==a[1],w);await p.waitForFunction(()=>document.querySelector('.sheet .pic img')?.src);await pause(200)
  ok(await p.inputValue('#nm')==='Nowa nazwa'&&await p.inputValue('#tg')==='Komunia','zmiana zdjęcia: tekst zostaje w otwartym oknie');await shot(p,'52-zmiana-zdjecia')
  await tap(p,'Zapisz','.sheet');const z=await st('(s,i)=>s.get("item",i)',w[0]);ok(z.name==='Nowa nazwa'&&z.tags.includes('Komunia')&&z.photo!==w[1],'zapisane zdjęcie i tekst',z)
  await pause(460);await p.click('#top [data-a=undo]');await pause(460);await p.click('#top [data-a=undo]');ok((await st('(s,i)=>s.get("item",i)',w[0])).photo===w[1]&&/zmianę zdjęcia/.test(await say()),'Cofnij przywraca zdjęcie',await say());await settle(p)
  await p.fill('#q',w[2]);await p.click('[data-a="item:'+w[0]+'"]');await tap(p,'Edytuj','.sheet');const col=p.locator('[data-a^="ecolor:"][aria-pressed=false]').first(),ck=(await col.getAttribute('data-a')).slice(7);await col.click();await pick(sample[4].jpg);await p.waitForFunction(async a=>(await import('./js/store.js')).get('item',a[0]).photo!==a[1],w);await pause(300)
  ok(await p.locator('[data-a="ecolor:'+ck+'"][aria-pressed=true]').count()===1,'zmiana zdjęcia: ręcznie wybrany kolor zostaje');await p.click('[data-a=close]');await pause(460);await p.click('[data-a=close]');await p.fill('#q','');await settle(p)

  /* kopia bez jednego zdjęcia */
  const copy=async()=>{await pause(460);await p.click('[data-a="sheet:set"]');await tap(p,'Zapisz kopię zapasową','.sheet')}
  await copy();await p.waitForSelector('.sheet a.main',{timeout:30000});const note=await text(p,'.sheet .where');ok(note.includes('brakuje zdjęć: 1 ('+sample[2].name+')'),'kopia mówi, czego brakuje',note);await shot(p,'53-kopia')
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('.sheet a.main')]),zip=path.join(out,'kopia-brak.zip');await d.saveAs(zip);await p.click('[data-a=close]')
  const q=await newPage(cloud());await login(q);await q.waitForSelector('text=Tu będą');await q.setInputFiles('#zips',zip);await q.waitForSelector('#res .card',{timeout:30000})
  ok(/21 rzeczy/.test(await text(q,'#res .bar'))&&(await text(q,'.toast')).includes('Bez zdjęcia: '+sample[2].name),'kopia bez zdjęcia wczytuje się cała',await text(q,'.toast'));ok(await settle(q),'rzecz bez zdjęcia też się wysyła');ok(!q.errors.length,'wczytanie bez błędów',q.errors);await q.context().close()
  const wipe=()=>p.evaluate(async()=>{const id=JSON.parse(atob(JSON.parse(localStorage['grasiarnia-auth']).access_token.split('.')[1])).sub,db=await new Promise(k=>{const r=indexedDB.open('grasiarnia-'+id);r.onsuccess=()=>k(r.result)});await new Promise(k=>{const t=db.transaction('photos','readwrite');t.objectStore('photos').clear();t.oncomplete=k});db.close()})
  await wipe();e.fail.download=[500,{statusCode:'500',error:'Internal',message:'Internal Server Error'}];await copy();await p.waitForSelector('.toast');ok(/Nie udało się zapisać kopii/.test(await say()),'awaria chmury: brak niepełnej kopii',await say());e.fail={}

  /* przyczyna błędu wysyłania */
  const flip=async()=>{await pause(460);await p.click('[data-a="tab:find"]');await p.locator('#res .act').first().click();await again()}
  for(const [n,f,want] of [['server',{push:[500,{message:'boom'}]},/Chmura chwilowo nie działa/],['logowanie',{push:[401,{code:'PGRST301',message:'JWT expired'}]},/zaloguj się jeszcze raz/],['pelna',{push:[402,{message:'exceed_storage_size_quota'}]},/brakuje miejsca/]]){e.fail=f;await flip();const t=await bar();ok(want.test(t)&&/Czeka na wysłanie: \d+\./.test(t)&&!/Słaby/.test(t),'przyczyna: '+n,t);await shot(p,'54-'+n)}
  await p.click('[data-a="sheet:set"]');e.fail={push:[401,{message:'JWT expired'}]};await tap(p,'Wyloguj','.sheet');await p.waitForSelector('text=Nie wszystko jest wysłane');ok(/gdy zalogujesz się ponownie/.test(await text(p,'.sheet')),'wylogowanie z czekającymi zmianami');const wait=await st('s=>s.status.pending');await tap(p,'Wyloguj mimo to','.sheet');e.fail={};await login(p);await p.waitForSelector('#res .card');ok(wait>0&&await settle(p),'po zalogowaniu zmiany się wysyłają',wait);await again();ok(await bar()==='','po wysłaniu komunikat znika',await bar())
  e.down=true;await flip();ok(/Słaby internet/.test(await bar()),'przyczyna: internet',await bar());e.down=false;await again()

  /* zdjęcie zginęło z telefonu przed wysłaniem */
  e.fail={upload:[500,{message:'x'}]};const lost=await st('s=>s.items().find(x=>x.name).id');await st('async(s,i)=>{const f=new Blob(["x"]),id=await s.addPhoto(f,f);await s.queueUpload([id]);s.change([{kind:"item",id:i,set:{photo:id}}])}',lost);await wipe();e.fail={};await again();const nm=await st('(s,i)=>s.get("item",i).name',lost);ok((await bar()).includes('Brakuje zdjęcia: '+nm),'przyczyna: brak zdjęcia z nazwą rzeczy',await bar());await shot(p,'55-brak-pliku')
  await pause(460);await p.click('[data-a="tab:find"]');await p.fill('#q',nm);await p.click('[data-a="item:'+lost+'"]');await tap(p,'Edytuj','.sheet');await pick(sample[3].jpg);await pause(1500);await tap(p,'Zapisz','.sheet');ok(await settle(p),'nowe zdjęcie odblokowuje wysyłanie',await bar());await again();ok(await bar()==='','komunikat o braku zdjęcia znika',await bar())
  ok(!p.errors.length,'bez błędów w konsoli',p.errors);await b.close()
 }
 /* ---- dwa urządzenia, odrzucony wpis, stare zdjęcia ---- */
 const tools=p=>({st:(f,a)=>p.evaluate(new Function('a','return import("./js/store.js").then(s=>('+f+')(s,a))'),a),bar:()=>text(p,'#net')})
 const copyOld=()=>{const e=cloud();e.old=c.old;for(const [k,v] of c.files)if(k.startsWith('asiarnia/'))e.files.set(k,v);return e}
 if(run('synchro')){
  b=await chromium.launch(chrome);const e=copyOld(),p=await newPage(e);await bring(p);const p2=await newPage(e);await login(p2);await p2.waitForSelector('#res .card')
  const A=tools(p),B=tools(p2),sync='s=>s.sync()',ids=await A.st('s=>s.items().map(x=>x.id)'),items='s=>s.get("session","s1")?.items'
  await A.st('(s,i)=>{s.change([{kind:"session",id:"s1",set:{name:"Próba",items:i,done:false,at:9e12}}])}',ids.slice(0,3));await settle(p);await B.st(sync)
  /* oba urządzenia zmieniają tę samą listę: A dodaje 3 i usuwa 0, B dodaje 4 */
  await A.st('(s,i)=>{s.change([{kind:"session",id:"s1",set:{items:[i[3],i[1],i[2]]}}])}',ids);await A.st(sync)
  await B.st('(s,i)=>{window.r=s.change([{kind:"session",id:"s1",set:{items:[i[4],i[0],i[1],i[2]]}}])}',ids);await B.st(sync);await A.st(sync)
  const want=[1,2,3,4].map(i=>ids[i]).sort().join(),la=(await A.st(items)).sort().join(),lb=(await B.st(items)).sort().join();ok(la===want&&lb===want,'lista sesji łączy zmiany z dwóch urządzeń',[la,lb,want])
  await B.st('s=>{s.change(window.r.back)}');await B.st(sync);await A.st(sync);ok((await A.st(items)).sort().join()===[1,2,3].map(i=>ids[i]).sort().join(),'cofnięcie listy nie rusza zmian z drugiego urządzenia',await A.st(items))
  /* w trakcie wybierania rzeczy dochodzi zmiana z drugiego urządzenia */
  await p.click('[data-a="tab:ses"]');await p.click('[data-a="ses:s1"]');await pause(460);await tap(p,'Dodaj lub usuń rzeczy','#view');await p.click('[data-a="pick:'+ids[5]+'"]')
  await B.st('(s,i)=>{s.change([{kind:"session",id:"s1",set:{items:[...s.get("session","s1").items,i[6]]}}])}',ids);await B.st(sync);await A.st(sync);await tap(p,/^Gotowe/);await settle(p)
  ok((await A.st(items)).sort().join()===[1,2,3,5,6].map(i=>ids[i]).sort().join(),'wybieranie rzeczy nie gubi dopisanej w tym czasie',await A.st(items));await B.st(sync)

  /* karton usunięty tu, rzecz włożona tam */
  await A.st('s=>{s.change([{kind:"box",id:"07",set:{name:"Lampki"}}])}');await A.st(sync);await B.st(sync)
  await A.st('s=>{s.change([{kind:"box",id:"07",set:{gone:true}}])}');await B.st('(s,i)=>{s.change([{kind:"item",id:i,set:{box:"07"}}])}',ids[8]);await A.st(sync);await B.st(sync);await settle(p2);await A.st(sync);await settle(p)
  ok(await A.st('s=>s.get("box","07")?.name')==='Lampki'&&await B.st('s=>s.get("box","07")?.name')==='Lampki','usunięty karton z rzeczą wraca z opisem')
  await A.st('s=>{s.change([{kind:"box",id:"08",set:{name:""}}]);s.change([{kind:"box",id:"08",set:{gone:true}}]);s.change([{kind:"box",id:"08",set:{name:""}}])}');ok(await A.st('s=>!!s.get("box","08")'),'usunięty karton bez opisu można dodać ponownie')

  /* odrzucony wpis */
  await settle(p);e.refuse=/ZATRUTE/;await A.st('(s,i)=>{s.change([{kind:"item",id:i[9],set:{name:"ZATRUTE"}},{kind:"item",id:i[10],set:{name:"Dobre"}},{kind:"item",id:i[11],set:{name:"Dobre 2"}}])}',ids)
  await B.st('(s,i)=>{s.change([{kind:"item",id:i,set:{name:"Z drugiego"}}])}',ids[12]);await B.st(sync);await A.st(sync);await pause(200)
  ok(e.rows.get('item/'+ids[10]).data.name==='Dobre'&&e.rows.get('item/'+ids[11]).data.name==='Dobre 2'&&await A.st('(s,i)=>s.get("item",i).name',ids[12])==='Z drugiego','jeden odrzucony wpis nie zatrzymuje reszty')
  ok(/nie przyjęła jednej zmiany: ZATRUTE/.test(await A.bar()),'komunikat wskazuje odrzuconą rzecz',await A.bar());await shot(p,'60-odrzucone');const k0=e.pushes,l0=e.log.length;await A.st(sync);ok(!e.log.slice(l0).some(x=>x.endsWith('grasiarnia_push')),'odrzucony wpis nie jest wysyłany w kółko')
  await A.st('(s,i)=>{s.change([{kind:"item",id:i,set:{name:"Poprawione"}}])}',ids[9]);await A.st(sync);ok(await settle(p)&&e.rows.get('item/'+ids[9]).data.name==='Poprawione'&&await A.bar()==='','po poprawieniu wszystko wysłane',await A.bar());e.refuse=null

  /* stare zdjęcie po zmianie */
  const old=await A.st('(s,i)=>s.get("item",i).photo',ids[2]);await A.st('async(s,i)=>{const f=await s.photo(s.get("item",i).photo,"full"),id=await s.addPhoto(f,f);await s.queueUpload([id]);s.change([{kind:"item",id:i,set:{photo:id}}])}',ids[2]);await settle(p)
  const has=x=>e.files.has(`grasiarnia/${UID}/${x}/full.jpg`);await p.reload();await p.waitForSelector('#res .card');await A.st(sync);ok(has(old),'stare zdjęcie zostaje przez dobę')
  const keep=await A.st('(s,i)=>s.get("item",i).photo',ids[3]);await A.st('(s,a)=>s.kv.set("replaced",a.map(i=>[i,1]))',[old,keep]);await p.reload();await p.waitForSelector('#res .card');await A.st(sync);await pause(500)
  ok(!has(old)&&has(keep)&&has(await A.st('(s,i)=>s.get("item",i).photo',ids[2])),'potem znika tylko nieużywane')
  ok(!p.errors.length&&!p2.errors.length,'synchronizacja bez błędów w konsoli',[p.errors,p2.errors]);await b.close()
 }
 /* ---- okna, pierwsze wczytanie, pełna pamięć, klawiatura ---- */
 if(run('okna')){
  b=await chromium.launch(chrome);const e=copyOld();e.fail={push:[500,{message:'x'}]}
  const p=await newPage(e),{st,bar}=tools(p),say=()=>text(p,'.toast');await p.route('**/rpc/grasiarnia_pull',r=>e.stop?r.fulfill({status:500,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:'{"message":"boom"}'}):r.fallback());e.stop=true;e.fail={}
  await login(p);await p.waitForSelector('text=Nie mogę wczytać Twoich rzeczy');ok(/Chmura chwilowo nie działa/.test(await text(p,'#load')),'pierwsze wczytanie: przyczyna zamiast czekania');await shot(p,'61-wczytanie')
  await p.click('[data-a="tab:boxes"]');ok(await p.locator('#load').count()===1,'pozostałe zakładki też mówią o wczytywaniu');await p.click('[data-a="tab:find"]')
  e.stop=false;await pause(460);await tap(p,'Spróbuj jeszcze raz');await p.waitForSelector('text=Tu będą Twoje rekwizyty');ok(true,'ponowna próba działa')

  /* wczytywanie w tle nie przerywa pisania */
  let go;e.slow=new Promise(r=>go=r);await pause(460);await tap(p,'Przenieś ze starej aplikacji');await p.waitForSelector('#bar');await pause(460);await p.click('[data-a=close]');await pause(460);await p.click('[data-a="tab:boxes"]');await tap(p,'Nowy karton');await p.fill('#nm','Mój opis')
  go();e.slow=null;await p.waitForSelector('.toast');ok(await p.inputValue('#nm')==='Mój opis'&&/^Dodane: 21/.test(await say()),'koniec wczytywania nie zamyka otwartego okna',await say());await tap(p,'Zapisz','.sheet');ok(await st('s=>s.items().length')===21&&await st('s=>s.boxes().some(b=>b.name==="Mój opis")'),'wpisany opis zapisany');await settle(p)

  /* pełna pamięć */
  await p.evaluate(()=>{const o=window.staryPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v,k){if(window.pelna)throw new DOMException('pelno','QuotaExceededError');return o.call(this,v,k)};window.pelna=true})
  await pause(460);await tap(p,'Dodaj','#top');await p.setInputFiles('#files',{name:'a.jpg',mimeType:'image/jpeg',buffer:sample[0].jpg});await p.waitForFunction(()=>/nie ma miejsca/.test(document.querySelector('#busy').textContent)).then(()=>ok(true,'pełna pamięć: właściwy komunikat'),()=>ok(false,'pełna pamięć: komunikat'))
  await p.click('[data-a=close]');await st('s=>{s.change([{kind:"box",id:"20",set:{name:"x"}}])}');await pause(200);ok(/nie zapisuje zmian/.test(await bar()),'pełna pamięć: ostrzeżenie',await bar());await p.evaluate(()=>{window.pelna=false});await st('s=>s.sync()');await pause(300);ok(await bar()==='','ostrzeżenie znika po zwolnieniu miejsca',await bar());ok(await settle(p),'zmiana sprzed zwolnienia miejsca wysłana')

  /* klawiatura wraca na miejsce */
  await p.click('[data-a="tab:find"]');const at=()=>p.evaluate(()=>document.activeElement?.dataset.a||document.activeElement?.id||document.activeElement?.tagName);const it=await p.locator('#res .open').nth(3).getAttribute('data-a');await p.locator('#res .open').nth(3).focus();await p.keyboard.press('Enter');await p.waitForSelector('.sheet');await p.keyboard.press('Escape');ok(await at()===it,'Esc oddaje fokus otwartej rzeczy',await at())
  await p.locator('[data-a="'+it+'"]').press('Enter');await p.locator('[data-a=edit]').press('Enter');await pause(100);await p.locator('[data-a=del]').press('Enter');ok(await at()==='view','po usunięciu rzeczy fokus na liście',await at())

  /* większe litery */
  await p.evaluate(()=>localStorage.setItem('grasiarnia-big','1'));for(const w of [320,360,390]){await p.setViewportSize({width:w,height:700});await pause(460);await p.click('[data-a="tab:find"]');await p.click('[data-a="tab:boxes"]')
   const o=await p.evaluate(()=>[...document.querySelectorAll('#view .seg button')].map(x=>{const r=document.createRange();r.selectNodeContents(x.firstChild);const q=r.getBoundingClientRect(),y=x.getBoundingClientRect();return Math.round(Math.min(q.left-y.left,y.right-q.right))}));ok(o.length===4&&o.every(x=>x>=3),'większe litery '+w+': filtry się nie stykają',o);await shot(p,'62-filtry-'+w)
   await pause(460);await p.click('[data-a="sheet:set"]');await tap(p,/^Kosz/,'.sheet');const t=await p.evaluate(()=>{const n=document.querySelector('.item .n'),r=document.createRange();r.selectNodeContents(n);return Math.round(document.querySelector('.item .link').getBoundingClientRect().left-r.getBoundingClientRect().right)});ok(t>=0,'większe litery '+w+': Przywróć obok nazwy',t);await shot(p,'63-kosz-'+w);await p.click('[data-a=close]')
   if(await p.locator('.sheet').count()){await pause(460);await p.click('[data-a=close]')}}
  /* wygasły link do hasła */
  const q=await newPage(e);await q.goto('about:blank');await q.goto(s.url+'?nosw#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid');await q.waitForSelector('#forgot');ok(/już nie działa/.test(await text(q,'#err')),'wygasły link: wyjaśnienie i nowy formularz');await shot(q,'64-link')
  await p.goto('about:blank');await p.goto(s.url+'?nosw#error=access_denied&error_code=otp_expired');await p.waitForSelector('.toast');ok(/w Ustawieniach/.test(await say()),'wygasły link po zalogowaniu',await say())
  ok(!p.errors.length&&!q.errors.length,'okna bez błędów w konsoli',[p.errors,q.errors]);await b.close()
 }
 /* ---- zdjęcia z sesji ---- */
 if(run('album')){
  b=await chromium.launch(chrome);const e=copyOld(),p=await newPage(e),{st,bar}=tools(p),say=()=>text(p,'#say');await bring(p)
  const pics=n=>sample.slice(0,n).map((x,i)=>({name:i+'.jpg',mimeType:'image/jpeg',buffer:x.jpg})),mine='s=>s.sessions().find(x=>x.name==="Wielkanoc 2026")',ph='s=>s.sessions().find(x=>x.name==="Wielkanoc 2026")?.photos||[]'
  const sid=(await st(mine)).id,has=i=>e.files.has(`grasiarnia/${UID}/${i}/full.jpg`)&&e.files.has(`grasiarnia/${UID}/${i}/mini.jpg`),ai0=e.log.filter(x=>/grasiarnia-ai/.test(x)).length
  await p.click('[data-a="tab:ses"]');await p.click('[data-a="ses:'+sid+'"]');await pause(460);await tap(p,'Dodaj zdjęcia z sesji','#view');await shot(p,'70-dodaj');await p.setInputFiles('#snaps',pics(3));await p.waitForFunction(()=>document.querySelectorAll('.snaps .pic').length===3)
  ok(!await p.locator('.sheet').count()&&/3 z 12/.test(await text(p,'.snaps h3')),'trzy zdjęcia dodane do sesji');await settle(p);let a=await st(ph);ok(a.length===3&&a.every(has)&&e.rows.get('session/'+sid).data.photos.length===3,'zdjęcia sesji w chmurze')
  await p.locator('.snaps').scrollIntoViewIfNeeded();await p.waitForFunction(()=>[...document.querySelectorAll('.snaps img')].every(i=>i.naturalWidth));await shot(p,'71-sesja')
  /* oglądanie */
  await pause(460);await p.locator('.snaps .grid button').first().click();ok(/Zdjęcie 1 z 3/.test(await text(p,'.sheet .where')),'podgląd zdjęcia');await p.waitForFunction(()=>document.querySelector('.hero img').naturalWidth);await shot(p,'72-podglad')
  await tap(p,'Następne','.sheet');await tap(p,'Następne','.sheet');const w3=await text(p,'.sheet .where');await tap(p,'Następne','.sheet');ok(/3 z 3/.test(w3)&&/1 z 3/.test(await text(p,'.sheet .where')),'następne, w kółko');await p.keyboard.press('ArrowLeft');ok(/3 z 3/.test(await text(p,'.sheet .where')),'strzałka na klawiaturze')
  /* usuwanie i cofanie */
  await tap(p,'Usuń to zdjęcie','.sheet');ok((await st(ph)).join()===a.slice(0,2).join(),'zdjęcie usunięte z sesji');await settle(p);await pause(460);await p.click('#top [data-a=undo]');ok((await st(ph)).join()===a.join()&&/Cofnięto usunięcie zdjęcia z sesji/.test(await say()),'Cofnij przywraca zdjęcie',await say());await settle(p);ok(a.every(has),'plik nadal w chmurze')
  /* limit */
  await pause(460);await tap(p,'Dodaj zdjęcia','.snaps');await p.setInputFiles('#snaps',pics(12));await p.waitForSelector('.toast',{timeout:30000});ok((await st(ph)).length===12&&/najwyżej 12/.test(await say())&&!await p.locator('.snaps [data-a="sheet:snapadd"]').count(),'limit 12 zdjęć',await say())
  await pause(460);await p.click('#top [data-a=undo]');ok((await st(ph)).join()===a.join()&&/dodanie zdjęć do sesji .*: 9/.test(await say()),'Cofnij zdejmuje dodane razem',await say());await settle(p)
  await pause(460);await tap(p,'Dodaj zdjęcia','.snaps');await p.setInputFiles('#snaps',[{name:'zly.jpg',mimeType:'image/jpeg',buffer:Buffer.from('nic')}]);await p.waitForSelector('.toast');ok(/Nie udało się odczytać/.test(await say())&&(await st(ph)).length===3,'zły plik: komunikat',await say());await p.click('[data-a=close]')
  /* drugie urządzenie dokłada w tym samym czasie */
  const p2=await newPage(e);await login(p2);await p2.waitForSelector('#res .card');const B=tools(p2),add='async(s,i)=>{const x=s.items().find(x=>x.photo),f=await s.photo(x.photo,"full"),id=await s.addPhoto(f,f);await s.queueUpload([id]);s.change([{kind:"session",id:i,set:{photos:[...(s.get("session",i).photos||[]),id]}}]);return id}'
  const i1=await st(add,sid),i2=await B.st(add,sid);await st('s=>s.sync()');await B.st('s=>s.sync()');await settle(p2);await st('s=>s.sync()');a=await st(ph);ok(a.length===5&&a.includes(i1)&&a.includes(i2)&&(await B.st(ph)).length===5,'zdjęcia z dwóch urządzeń się łączą',a.length)
  /* sprzątanie */
  await p2.click('[data-a="tab:ses"]');await p2.click('[data-a="ses:'+sid+'"]');await p2.click('[data-a="snapsee:'+i2+'"]');await tap(p2,'Usuń to zdjęcie','.sheet');await settle(p2);await B.st('async s=>s.kv.set("replaced",(await s.kv.get("replaced")).map(([i])=>[i,1]))');await p2.reload();await p2.waitForSelector('#nav button');await B.st('s=>s.sync()');await pause(600);await st('s=>s.sync()');a=await st(ph);ok(!has(i2)&&a.length===4&&a.every(has),'po dobie znika tylko usunięte zdjęcie',[has(i2),a.length]);await p2.context().close()
  /* bez internetu, archiwum i powtórzenie */
  e.down=true;await pause(460);await tap(p,'Dodaj zdjęcia','.snaps');await p.setInputFiles('#snaps',pics(1));await p.waitForFunction(()=>document.querySelectorAll('.snaps .pic').length===5);await pause(900);ok(/Czeka na wysłanie: 1\./.test(await bar()),'dodanie bez internetu',await bar());e.down=false;await st('s=>s.sync()');ok(await settle(p),'wysłane po powrocie sieci')
  await pause(460);await p.click('[data-a="ses:"]');a=await st(ph);const cover=p.locator('[data-a="ses:'+sid+'"]');ok(await cover.locator('.pic').count()===1&&await cover.locator('.mos').count()===0,'archiwalna sesja ma na kafelku swoje zdjęcie');await pause(300);await shot(p,'73-archiwalne')
  await p.click('[data-a="repeat:'+sid+'"]');await p.waitForSelector('text=Wielkanoc 2027');ok(await p.locator('.snaps .pic').count()===0,'powtórzona sesja bez zdjęć');await pause(460);await tap(p,'Zobacz zdjęcia z poprzedniej','.snaps');ok(/1 z 5/.test(await text(p,'.sheet .where'))&&!await p.locator('[data-a=snapdel]').count(),'podgląd poprzedniej sesji bez usuwania');await p.click('[data-a=close]');await settle(p)
  /* kopia */
  e.files.delete(`grasiarnia/${UID}/${a[4]}/full.jpg`);await st('async(s,i)=>s.dropPhotos([i])',a[4]);await pause(460);await p.click('[data-a="sheet:set"]');await tap(p,'Zapisz kopię zapasową','.sheet');await p.waitForSelector('.sheet a.main',{timeout:30000});ok(/brakuje zdjęć: 1 \(sesja „Wielkanoc 2026”\)/.test(await text(p,'.sheet .where')),'kopia mówi o brakującym zdjęciu sesji',await text(p,'.sheet .where'))
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('.sheet a.main')]),zip=path.join(out,'kopia-sesje.zip');await d.saveAs(zip);await p.click('[data-a=close]');const q=await newPage(cloud()),Q=tools(q);await login(q);await q.waitForSelector('text=Tu będą');await q.setInputFiles('#zips',zip);await q.waitForSelector('#res .card',{timeout:30000});await settle(q)
  const back=await Q.st('async s=>{const x=s.sessions().find(x=>x.name==="Wielkanoc 2026"),y=s.sessions().find(x=>x.name==="Wielkanoc 2027");return [x.photos.length,(await Promise.all(x.photos.map(i=>s.photo(i,"full").then(b=>b.size>1000)))).every(Boolean),y.prev===x.id]}');ok(back.join()==='4,true,true','zdjęcia sesji wracają z kopii',back);await q.context().close()
  /* usunięcie całej sesji */
  await p.click('[data-a="tab:ses"]');await p.click('[data-a="ses:'+sid+'"]');await pause(460);await p.click('[data-a=sesmenu]');await tap(p,'Usuń sesję','.sheet');ok(/znikną jej zdjęcia: 5/.test(await text(p,'.sheet')),'usunięcie sesji ze zdjęciami pyta o zgodę');await shot(p,'74-usun');await pause(460);await tap(p,'Tak, usuń sesję','.sheet');ok(!await st(mine),'sesja usunięta');await pause(460);await p.click('#top [data-a=undo]');ok((await st(ph)).length===5,'Cofnij przywraca sesję ze zdjęciami')
  ok(e.log.filter(x=>/grasiarnia-ai/.test(x)).length===ai0,'zdjęcia sesji nie idą do Gemini');ok(!p.errors.length,'album bez błędów w konsoli',p.errors)
  await p.setViewportSize({width:320,height:640});await p.evaluate(()=>localStorage.setItem('grasiarnia-big','1'));await pause(460);await p.click('[data-a="ses:'+sid+'"]').catch(()=>{});await p.locator('.snaps').scrollIntoViewIfNeeded();ok(await p.evaluate(()=>{const v=document.querySelector('#view');return v.scrollWidth<=v.clientWidth}),'320 z dużymi literami bez przewijania w bok');await pause(300);await shot(p,'75-waski');await p.locator('.snaps .grid button').first().click();await pause(300);ok(await p.evaluate(()=>[...document.querySelectorAll('.sheet button')].every(b=>b.getBoundingClientRect().bottom<=innerHeight)),'podgląd: przyciski widoczne');await shot(p,'76-waski-podglad');await b.close()
  /* komputer i aparat */
  b=await chromium.launch({...chrome,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});const k=await newPage(e,{camera:true,mouse:true});await k.setViewportSize({width:1366,height:800});await login(k);await k.waitForSelector('#res .card');const K=tools(k);await k.click('#nav [data-a="tab:ses"]');await k.locator('#view [data-a^="ses:"]',{hasText:'Wielkanoc 2027'}).click()
  await pause(460);await k.click('[data-a="sheet:snapadd"]');await pause(460);await k.click('[data-a="sheet:snapcam"]');await k.waitForSelector('#zoomed');await pause(500);for(let i=1;i<=2;i++){await k.click('[data-a=snap]');await k.waitForFunction(i=>document.querySelectorAll('#snapstrip .pic').length===i,i)}ok(/2 z 12/.test(await text(k,'#snapbtn')),'dwa zdjęcia z aparatu');await shot(k,'77-aparat');await k.click('.sheet .head [data-a=close]');ok(await k.locator('.snaps .pic').count()===2&&await settle(k),'zdjęcia z aparatu w sesji');await pause(400);await shot(k,'78-komputer');ok(!k.errors.length,'komputer bez błędów',k.errors);await b.close()
 }
 /* ---- start zupełnie bez internetu ---- */
 if(run('offline')){b=await chromium.launch(chrome);const w=await newPage(c,{sw:true});await bring(w);await w.evaluate(()=>navigator.serviceWorker.ready);await pause(1500);await w.reload();await w.waitForSelector('#res .card');await pause(800)
 await w.context().setOffline(true);c.down=true;const t1=Date.now();await w.reload();await w.waitForSelector('#res .card img[src]',{timeout:8000}).then(()=>ok(true,'start bez internetu w '+(Date.now()-t1)+' ms'),()=>ok(false,'start bez internetu'));ok(/Bez internetu/.test(await text(w,'#net')),'informacja o braku internetu');await shot(w,'20-offline');await b.close()}
 /* ---- instalacja i aktualizacja ---- */
 if(run('wersja')){b=await chromium.launch(chrome);const w=await newPage(c,{sw:true});await login(w);await w.evaluate(()=>navigator.serviceWorker.ready);await pause(1200)
 const more=async()=>{await pause(500);await w.click('[data-a="sheet:set"]');await w.click('.sheet summary')}
 await more();await tap(w,'Zainstaluj aplikację');ok(/Jak zainstalować/.test(await text(w,'.sheet h2'))&&/⋮|ikonę instalacji/.test(await text(w,'.sheet')),'instrukcja instalacji');await shot(w,'21-instalacja')
 await w.click('.sheet .main');await pause(500);await w.click('[data-a=close]')
 await w.evaluate(()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{window.pytanie=1};e.userChoice=Promise.resolve({outcome:'accepted'});dispatchEvent(e)})
 await more();await shot(w,'22-wiecej');await tap(w,'Zainstaluj aplikację');await pause(200);ok(await w.evaluate(()=>window.pytanie===1)&&!await w.locator('.sheet').count(),'przycisk otwiera okno instalacji przeglądarki')
 await more();await tap(w,'Sprawdź aktualizację');await w.waitForSelector('.toast');ok(/najnowszą/.test(await text(w,'.toast')),'brak nowej wersji: komunikat',await text(w,'.toast'))
 next.v='9.9.9';await pause(500);await tap(w,'Sprawdź aktualizację');await w.waitForFunction(()=>/9\.9\.9/.test(document.querySelector('.toast')?.textContent||''),null,{timeout:15000}).then(()=>ok(true,'nowa wersja włącza się po stuknięciu'),()=>ok(false,'nowa wersja'))
 ok(!w.errors.length,'aktualizacja bez błędów',w.errors);next.v=null;await b.close()}

 s.close();console.log(bad?'\nNieudane: '+bad:'\nWszystko przeszło');process.exit(bad?1:0)
})().catch(async e=>{console.error(String(e).slice(0,700),e.stack.match(/run.cjs:\d+/)?.[0],lastPage?.errors);await lastPage?.screenshot({path:path.join(out,'awaria-'+(part||'')+'.png')}).catch(()=>{});process.exit(2)})
