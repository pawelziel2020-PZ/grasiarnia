// PDF-y: etykiety kartonów z kodem QR, lista zawartości i lista rzeczy na sesję.
import * as store from './store.js'
import {script} from './camera.js'
import {base64} from './image.js'
import {picture} from './logo.js'

async function paper(title){
 await Promise.all([script('lib/pdf.js'),script('lib/qrcode.js')])
 const doc=new window.jspdf.jsPDF({unit:'mm',format:'a4',compress:true,putOnlyUsedFonts:true})
 doc.addFileToVFS('DejaVuSans.ttf',window.sheetFont);doc.addFont('DejaVuSans.ttf','Sheet','normal')
 doc.setProperties({title})
 return doc
}
const font=(doc,size,color=35)=>doc.setFont('Sheet','normal').setFontSize(size).setTextColor(color)
function qr(doc,box,x,y,size){
 // Ten sam zapis co w starej aplikacji, więc dawne naklejki nadal działają.
 const q=window.qrcode(0,'M');q.addData('Asiarnia:'+box);q.make()
 const n=q.getModuleCount(),s=size/n;doc.setFillColor(0)
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))doc.rect(x+c*s,y+r*s,s+.015,s+.015,'F')
}
const clean=s=>String(s||'').replace(/\s+/g,' ').trim()

const brand=(doc,logo)=>{doc.addImage(logo,'PNG',12,7,11,7.6,'logo');font(doc,11,35).text('grASIArnia',25,13.2)}

export async function labels(boxes){
 const doc=await paper('grASIArnia – etykiety kartonów'),logo=await picture(),W=95,H=68
 for(const [i,b] of boxes.entries()){
  const at=i%8;if(i&&!at)doc.addPage()
  const x=10+(at%2)*W,y=12.5+Math.floor(at/2)*H
  doc.setDrawColor(170).setLineWidth(.2).setLineDashPattern([2,2],0).rect(x,y,W,H).setLineDashPattern([],0)
  qr(doc,b.id,x+6,y+6,40)
  doc.addImage(logo,'PNG',x+64.5,y+5,12,8.3,'logo')
  font(doc,11,90).text('Karton',x+70.5,y+19,{align:'center'})
  doc.setFont('helvetica','bold').setFontSize(68).setTextColor(20).text(b.id,x+70.5,y+40,{align:'center'})
  const name=clean(b.name)
  if(name){
   let size=19,lines
   do lines=font(doc,size,20).splitTextToSize(name,W-12);while((lines.length>2||lines.some(l=>doc.getTextWidth(l)>W-12))&&--size>9)
   lines=lines.slice(0,3)
   doc.text(lines,x+W/2,y+57.5-(lines.length-1)*size*.19,{align:'center',lineHeightFactor:1.12})
  }
 }
 return doc.output('blob')
}

const line=(doc,y)=>doc.setDrawColor(192).setLineWidth(.18).line(12,y,198,y)
async function photo(doc,x,mid,top,w=41,h=30){
 try{
  const src='data:image/jpeg;base64,'+await base64(await store.photo(x.photo)),p=doc.getImageProperties(src),k=Math.min(w/p.width,h/p.height)
  doc.addImage(src,'JPEG',mid-p.width*k/2,top+h/2-p.height*k/2,p.width*k,p.height*k,x.photo);return true
 }catch{font(doc,8,120).text('brak zdjęcia',mid,top+h/2,{align:'center'});return false}
}
function footer(doc){
 const pages=doc.getNumberOfPages(),date=new Date().toLocaleDateString('pl-PL')
 for(let n=1;n<=pages;n++){doc.setPage(n);line(doc,281);font(doc,9,85).text(date,12,287);doc.text('Strona '+n+' z '+pages,198,287,{align:'right'})}
}

export async function contents(boxes,items,progress){
 const doc=await paper(boxes.length===1?'grASIArnia – karton '+boxes[0].id:'grASIArnia – zawartość kartonów'),logo=await picture()
 const total=items.length;let done=0,missing=0
 for(const [index,b] of boxes.entries()){
  if(index)doc.addPage()
  const here=items.filter(x=>x.box===b.id).sort((a,z)=>clean(a.name).localeCompare(clean(z.name),'pl')),out=here.filter(x=>x.out).length
  const header=()=>{
   qr(doc,b.id,174,12,24);brand(doc,logo)
   doc.setFont('helvetica','bold').setFontSize(28).setTextColor(25).text('Karton '+b.id,12,27)
   if(b.name)font(doc,14).text(font(doc,14).splitTextToSize(clean(b.name),92).slice(0,2),72,b.name.length>34?20:26,{lineHeightFactor:1.15})
   font(doc,10,65).text('Rzeczy: '+here.length+(out?'     W kartonie: '+(here.length-out)+'     Wyjęte: '+out:''),12,37);line(doc,42)
  }
  header();let top=46
  if(!here.length)font(doc,13,85).text('Pusty karton',105,72,{align:'center'})
  for(let i=0;i<here.length;i+=4){
   const row=here.slice(i,i+4).map(x=>({x,lines:font(doc,10).splitTextToSize(clean(x.name)||'Bez nazwy',43).slice(0,4)}))
   const h=38+(Math.max(...row.map(o=>o.lines.length))+(row.some(o=>o.x.out)?1:0))*4.4
   if(top+h>278){doc.addPage();header();top=46}
   for(const [j,{x,lines}] of row.entries()){
    if(progress(++done,total)===false)throw Error('przerwane')
    const mid=12+46.5*(j+.5)
    if(!await photo(doc,x,mid,top))missing++
    font(doc,10).text(lines,mid,top+35,{align:'center',lineHeightFactor:1.2})
    if(x.out)font(doc,8).setTextColor(133,5,5).text('WYJĘTE',mid,top+35+lines.length*4.4,{align:'center'})
   }
   top+=h;if(top<276)line(doc,top-1.5)
   await new Promise(r=>setTimeout(r))
  }
 }
 footer(doc)
 return {blob:doc.output('blob'),missing}
}

// Lista na sesję: każdy karton w swojej ramce jak w aplikacji, przy rzeczach kratka do odhaczenia długopisem.
const cut=(doc,text,w,max)=>{
 const all=doc.splitTextToSize(text,w),l=all.slice(0,max)
 if(all.length>max){let t=l[max-1];while(t&&doc.getTextWidth(t+'…')>w)t=t.slice(0,-1);l[max-1]=t.trimEnd()+'…'}
 return l
}
export async function session(s,items,progress){
 const doc=await paper('grASIArnia – '+clean(s.name)),logo=await picture(),n=items.length,CELL=41.25,PAD=1.5,GAP=3,END=277;let done=0,missing=0,top
 const boxes=[...new Set(items.map(x=>x.box))].sort()
 const header=()=>{
  brand(doc,logo)
  let size=24;while(font(doc,size,25).getTextWidth(clean(s.name))>186&&size>12)size--
  doc.text(cut(doc,clean(s.name)||'Sesja',186,1),12,26)
  font(doc,10,65).text('Rzeczy: '+n+'     Kartony: '+boxes.length,12,34);line(doc,39);top=43
 }
 // Rząd to kilka małych kartonów obok siebie albo cztery rzeczy z jednego dużego.
 const rows=[]
 for(const b of boxes){
  const all=items.filter(x=>x.box===b),name=clean(store.get('box',b)?.name)
  for(let i=0;i<all.length;i+=4){
   const part={b,name,first:!i,last:i+4>=all.length,items:all.slice(i,i+4)},w=(all.length>4?4:all.length)*CELL+2*PAD,r=rows.at(-1)
   part.w=w
   if(!i&&r&&r.x+w<=198.01){part.x=r.x;r.parts.push(part);r.x+=w+GAP}
   else{part.x=12;rows.push({parts:[part],x:12+w+GAP})}
  }
 }
 header();let open=null
 const frame=(p,from,to)=>doc.setDrawColor(150).setLineWidth(.3).roundedRect(p.x,from,p.w,to-from,2.5,2.5)
 for(const r of rows){
  for(const p of r.parts)p.lines=p.items.map(x=>cut(font(doc,10),clean(x.name)||'Bez nazwy',CELL-9,3))
  const head=r.parts.some(p=>p.name)?13:8.5,body=35+Math.max(...r.parts.flatMap(p=>p.lines.map(l=>l.length)))*4.4
  let titled=r.parts[0].first
  if(top+(titled?head:0)+body>END){if(open){frame(open.p,open.from,top);open=null}doc.addPage();header();titled=true}
  const from=open?open.from:top
  if(titled){
   for(const p of r.parts){
    doc.setFont('helvetica','bold').setFontSize(12).setTextColor(25).text('Karton '+p.b,p.x+PAD+2,top+6)
    if(!p.first){const w=doc.getTextWidth('Karton '+p.b);font(doc,9,90).text('ciąg dalszy',p.x+PAD+5+w,top+6)}
    if(p.name)doc.text(cut(font(doc,9,70),p.name,p.w-2*PAD-4,1),p.x+PAD+2,top+10.8)
   }
   top+=head
  }
  for(const p of r.parts)for(const [j,x] of p.items.entries()){
   if(progress(++done,n)===false)throw Error('przerwane')
   const left=p.x+PAD+j*CELL
   if(!await photo(doc,x,left+CELL/2,top,37,28))missing++
   doc.setDrawColor(60).setLineWidth(.35).rect(left+2,top+30.4,4.2,4.2)
   font(doc,10).text(p.lines[j],left+8,top+33.8,{lineHeightFactor:1.2})
  }
  top+=body
  if(r.parts[0].last){for(const p of r.parts)frame(p,from,top);open=null;top+=GAP}
  else open={p:r.parts[0],from}
  await new Promise(r=>setTimeout(r))
 }
 footer(doc)
 return {blob:doc.output('blob'),missing}
}
