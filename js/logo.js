// Logo: aparat narysowany linią. Na ekranie grubość kreski ustawia style.css, na wydruku picture().
export const VIEW='14 0 417 288'
export const SHAPES='<path d="M25 81C33 64 48 52.5 67 52.5H134C151 52.5 160 44 168 30C176 16 185 10 201 10H266C282 10 291 16 298 30C306 45 315 52.5 331 52.5H380C405 52.5 421 68 421 93V268M28 257C36 271 48 279 64 279C98 279 109 245 120 196C131 135 165 72 235.5 72A102 102 0 1 1 138.5 202M235.5 114A59.5 59.5 0 0 1 295 173M78 44C78 36 82 33 89 33H103C110 33 114 36 114 44"/><path class="ink" d="M139 190L134.5 206L143 203Z"/><circle cx="235.5" cy="173.5" r="80"/><circle class="ink" cx="370" cy="89" r="4.5"/>'

export async function picture(){
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW}" width="834" height="576" fill="none" stroke="#231f20" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"><style>.ink{fill:#231f20}</style>${SHAPES}</svg>`
 const i=new Image();i.src='data:image/svg+xml,'+encodeURIComponent(svg);await i.decode()
 const c=document.createElement('canvas');c.width=834;c.height=576
 const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,834,576);g.drawImage(i,0,0,834,576)
 return c.toDataURL('image/png')
}
