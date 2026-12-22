// Mały ZIP: zapis bez kompresji (zdjęcia JPEG już są skompresowane) i odczyt pliku po kawałku.
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n>>>0})
export function crc32(u8){let c=0xFFFFFFFF;for(let i=0;i<u8.length;i++)c=table[(c^u8[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
const pack=(size,put)=>{const b=new Uint8Array(size);put(new DataView(b.buffer));return b}

export function writer(){
 const parts=[],dir=[];let at=0,count=0
 return {
  async add(name,blob){
   const file=new TextEncoder().encode(name),crc=crc32(new Uint8Array(await blob.arrayBuffer())),size=blob.size
   if(at+size>0xF0000000)throw Error('Kopia jest za duża.')
   const head=(v,o)=>{v.setUint16(o,20,true);v.setUint16(o+2,0x800,true);v.setUint16(o+8,0x21,true);v.setUint32(o+10,crc,true);v.setUint32(o+14,size,true);v.setUint32(o+18,size,true);v.setUint16(o+22,file.length,true)}
   parts.push(pack(30,v=>{v.setUint32(0,0x04034b50,true);head(v,4)}),file,blob)
   dir.push(pack(46,v=>{v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);head(v,6);v.setUint32(42,at,true)}),file)
   at+=30+file.length+size;count++
  },
  close(){
   const size=dir.reduce((n,p)=>n+p.length,0)
   return new Blob([...parts,...dir,pack(22,v=>{v.setUint32(0,0x06054b50,true);v.setUint16(8,count,true);v.setUint16(10,count,true);v.setUint32(12,size,true);v.setUint32(16,at,true)})],{type:'application/zip'})
  }
 }
}

export async function open(blob){
 const view=async(a,b)=>new DataView(await blob.slice(a,b).arrayBuffer())
 const from=Math.max(0,blob.size-65557),tail=await view(from,blob.size);let e=tail.byteLength-22
 while(e>=0&&tail.getUint32(e,true)!==0x06054b50)e--
 if(e<0)throw Error('To nie jest plik kopii.')
 const count=tail.getUint16(e+10,true),size=tail.getUint32(e+12,true),start=tail.getUint32(e+16,true)
 if(start===0xFFFFFFFF||count===0xFFFF)throw Error('Ta kopia jest za duża.')
 const d=await view(start,start+size),files=new Map();let p=0
 for(let i=0;i<count;i++){
  if(d.getUint32(p,true)!==0x02014b50)throw Error('Plik kopii jest uszkodzony.')
  const n=d.getUint16(p+28,true),x=d.getUint16(p+30,true),c=d.getUint16(p+32,true)
  files.set(new TextDecoder().decode(new Uint8Array(d.buffer,p+46,n)),{method:d.getUint16(p+10,true),crc:d.getUint32(p+16,true),packed:d.getUint32(p+20,true),size:d.getUint32(p+24,true),at:d.getUint32(p+42,true)})
  p+=46+n+x+c
 }
 return {names:[...files.keys()],async get(name,max=30e6){
  const f=files.get(name);if(!f)return null
  if(f.size>max)throw Error('Plik kopii jest uszkodzony.')
  const h=await view(f.at,f.at+30),a=f.at+30+h.getUint16(26,true)+h.getUint16(28,true)
  let part=blob.slice(a,a+f.packed)
  if(f.method===8)part=await new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()
  else if(f.method)throw Error('Nieznany rodzaj kopii.')
  const bytes=new Uint8Array(await part.arrayBuffer())
  if(bytes.length!==f.size||crc32(bytes)!==f.crc)throw Error('Plik kopii jest uszkodzony.')
  return new Blob([bytes])
 }}
}
