// PDF-y: etykiety kartonów z kodem QR i lista zawartości ze zdjęciami.
import * as store from './store.js'
import {script} from './camera.js'
import {base64} from './image.js'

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

export async function labels(boxes){
 const doc=await paper('grASIArnia – etykiety kartonów'),W=95,H=68
 for(const [i,b] of boxes.entries()){
  const at=i%8;if(i&&!at)doc.addPage()
  const x=10+(at%2)*W,y=12.5+Math.floor(at/2)*H
  doc.setDrawColor(170).setLineWidth(.2).setLineDashPattern([2,2],0).rect(x,y,W,H).setLineDashPattern([],0)
  qr(doc,b.id,x+6,y+6,40)
  font(doc,11,90).text('Karton',x+70.5,y+14,{align:'center'})
  doc.setFont('helvetica','bold').setFontSize(68).setTextColor(20).text(b.id,x+70.5,y+37,{align:'center'})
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

export async function contents(boxes,items,progress){
 const doc=await paper(boxes.length===1?'grASIArnia – karton '+boxes[0].id:'grASIArnia – zawartość kartonów')
 const line=y=>doc.setDrawColor(192).setLineWidth(.18).line(12,y,198,y)
 const total=items.length;let done=0,missing=0
 for(const [index,b] of boxes.entries()){
  if(index)doc.addPage()
  const here=items.filter(x=>x.box===b.id).sort((a,z)=>clean(a.name).localeCompare(clean(z.name),'pl')),out=here.filter(x=>x.out).length
  const header=()=>{
   qr(doc,b.id,174,12,24);font(doc,9,90).text('grASIArnia',12,15)
   doc.setFont('helvetica','bold').setFontSize(28).setTextColor(25).text('Karton '+b.id,12,27)
   if(b.name)font(doc,14).text(font(doc,14).splitTextToSize(clean(b.name),92).slice(0,2),72,b.name.length>34?20:26,{lineHeightFactor:1.15})
   font(doc,10,65).text('Rzeczy: '+here.length+(out?'     W kartonie: '+(here.length-out)+'     Wyjęte: '+out:''),12,37);line(42)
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
    try{
     const src='data:image/jpeg;base64,'+await base64(await store.photo(x.photo)),p=doc.getImageProperties(src),k=Math.min(41/p.width,30/p.height)
     doc.addImage(src,'JPEG',mid-p.width*k/2,top+15-p.height*k/2,p.width*k,p.height*k,x.photo)
    }catch{missing++;font(doc,8,120).text('brak zdjęcia',mid,top+15,{align:'center'})}
    font(doc,10).text(lines,mid,top+35,{align:'center',lineHeightFactor:1.2})
    if(x.out)font(doc,8).setTextColor(133,5,5).text('WYJĘTE',mid,top+35+lines.length*4.4,{align:'center'})
   }
   top+=h;if(top<276)line(top-1.5)
   await new Promise(r=>setTimeout(r))
  }
 }
 const pages=doc.getNumberOfPages(),date=new Date().toLocaleDateString('pl-PL')
 for(let n=1;n<=pages;n++){doc.setPage(n);line(281);font(doc,9,85).text(date,12,287);doc.text('Strona '+n+' z '+pages,198,287,{align:'right'})}
 return {blob:doc.output('blob'),missing}
}
