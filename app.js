{
const $=s=>document.querySelector(s);
const F=['vorname','nachname','firma','position','email','telefon','mobil','website','strasse','plz','ort','linkedin','tags','notiz'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TJS='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/';
const TCORE='https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0';
let cards=[],cur=null,photoBlob=null,photoUrl='',ocr=null,filt={firma:'',ort:'',date:'',sort:'az',tags:new Set()};
const urls=new Map();
const status=t=>{$('#status').textContent=t||''};
const fmtD=t=>t?new Date(t).toLocaleDateString('de-CH',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
const name=c=>[c.vorname,c.nachname].filter(Boolean).join(' ')||c.firma||'Ohne Namen';
const tagsOf=c=>String(c.tags||'').split(',').map(s=>s.trim()).filter(Boolean);
const key=c=>(filt.sort==='firma'?(c.firma||c.nachname||c.vorname):(c.nachname||c.vorname||c.firma)||'').trim();
function imgSrc(c){if(c.photo instanceof Blob){if(!urls.has(c.id))urls.set(c.id,URL.createObjectURL(c.photo));return urls.get(c.id)}return typeof c.photoData==='string'&&c.photoData.startsWith('data:image/')?c.photoData:''}

/* ---------- storage: IndexedDB on this iPhone ---------- */
const idb=new Promise((res,rej)=>{const r=indexedDB.open('visitenkarten',1);r.onupgradeneeded=()=>r.result.createObjectStore('cards',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function tx(mode,fn){const d=await idb;return new Promise((res,rej)=>{const t=d.transaction('cards',mode),r=fn(t.objectStore('cards'));t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error)})}
async function load(){try{cards=await tx('readonly',s=>s.getAll())||[]}catch(e){cards=[];status('Speicher nicht verfügbar.')}render()}
async function saveCard(c){await tx('readwrite',s=>s.put(c));const i=cards.findIndex(x=>x.id===c.id);i<0?cards.push(c):cards[i]=c;if(urls.has(c.id)){URL.revokeObjectURL(urls.get(c.id));urls.delete(c.id)}render()}
async function removeCard(c){await tx('readwrite',s=>s.delete(c.id));cards=cards.filter(x=>x.id!==c.id);render()}

/* ---------- images ---------- */
function shrink(file,max,q,gray){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*s);cv.height=Math.round(im.naturalHeight*s);const x=cv.getContext('2d');if(gray)x.filter='grayscale(1) contrast(1.4)';x.drawImage(im,0,0,cv.width,cv.height);URL.revokeObjectURL(u);cv.toBlob(b=>b?res(b):rej(new Error('Bild')),'image/jpeg',q)};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('Bild konnte nicht gelesen werden'))};im.src=u})}
const toData=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
const fromData=async d=>(await fetch(d)).blob();

/* ---------- text parsing ---------- */
function parseText(t){
 const o={},lines=t.split(/\n+/).map(s=>s.trim()).filter(Boolean),used=new Set();
 const m=re=>{const r=t.match(re);return r?r[0].trim():''};
 o.email=m(/[\w.+-]+@[\w-]+\.[\w.-]+/);
 o.linkedin=m(/(https?:\/\/)?([\w]+\.)?linkedin\.com\/in\/[\w%-]+\/?/i);
 o.website=(t.match(/(https?:\/\/)?(www\.)?[\w-]+\.(ch|com|de|at|net|org|io|swiss|eu|li|fr|it)(\/[\w./-]*)?/gi)||[]).find(w=>!/linkedin|@/i.test(w)&&!(o.email&&o.email.includes(w.replace(/^https?:\/\//,''))))||'';
 const tels=[];lines.forEach((l,i)=>{const r=l.match(/(\+|00)?\d[\d\s().\/-]{7,}\d/);if(r&&!/@/.test(l)){const n=r[0].replace(/[\s().\/-]/g,'');tels.push({n:r[0].trim(),mob:/mob|mobile|natel|handy|cell|\bm[:.]/i.test(l)||/^(\+41|0041|0)7[5-9]/.test(n)||/^(\+49|0049|0)1[5-7]/.test(n)});used.add(i)}});
 const mob=tels.find(x=>x.mob),tel=tels.find(x=>!x.mob);o.mobil=mob?mob.n:'';o.telefon=tel?tel.n:'';
 lines.forEach((l,i)=>{const r=l.match(/\b(?:CH-|D-|A-)?(\d{4,5})\s+([A-ZÄÖÜ][\wÄÖÜäöüéè.\- ]+)/);if(r&&!o.plz&&!used.has(i)){o.plz=r[1];o.ort=r[2].trim();used.add(i);const p=lines[i-1];if(p&&/\d/.test(p)&&!used.has(i-1)&&!/@|\+/.test(p)){o.strasse=p;used.add(i-1)}}});
 lines.forEach((l,i)=>{if(/@|linkedin|www\.|https?:/i.test(l))used.add(i)});
 const fi=lines.findIndex((l,i)=>!used.has(i)&&/\b(AG|GmbH|SA|Sàrl|Ltd|Inc|KG|LLC|S\.A\.|Group|Holding)\b/.test(l));if(fi>=0){o.firma=lines[fi];used.add(fi)}
 const ni=lines.findIndex((l,i)=>!used.has(i)&&/^[A-ZÄÖÜ][a-zäöüéèë'-]+(\s[A-ZÄÖÜ][a-zäöüéèë'.-]+){1,2}$/.test(l)&&!/\d/.test(l));
 if(ni>=0){const p=lines[ni].split(/\s+/);o.vorname=p.slice(0,-1).join(' ');o.nachname=p.at(-1);used.add(ni);const nx=lines[ni+1];if(nx&&!used.has(ni+1)&&!/\d/.test(nx)){o.position=nx;used.add(ni+1)}}
 if(!o.firma){const r=lines.findIndex((l,i)=>!used.has(i)&&!/\d/.test(l)&&l.length>2);if(r>=0)o.firma=lines[r]}
 return o;
}

/* ---------- OCR (Tesseract, runs on the iPhone) ---------- */
function loadScript(u){return new Promise((res,rej)=>{if(window.Tesseract)return res();const s=document.createElement('script');s.src=u;s.onload=res;s.onerror=()=>rej(new Error('Texterkennung konnte nicht geladen werden'));document.head.append(s)})}
async function getOcr(){
 if(ocr)return ocr;
 await loadScript(TJS+'tesseract.min.js');
 ocr=await Tesseract.createWorker(['deu','eng'],1,{workerPath:TJS+'worker.min.js',corePath:TCORE,logger:m=>{if(m.status&&m.status.includes('load'))status('Texterkennung wird vorbereitet … '+Math.round((m.progress||0)*100)+' %');else if(m.status==='recognizing text')status('Karte wird gelesen … '+Math.round((m.progress||0)*100)+' %')}});
 return ocr;
}

/* ---------- list ---------- */
function filtered(){
 const q=$('#q').value.trim().toLowerCase(),now=new Date();
 let r=cards.filter(c=>{
  if(q&&!F.some(f=>String(c[f]||'').toLowerCase().includes(q)))return false;
  if(filt.firma&&c.firma!==filt.firma)return false;
  if(filt.ort&&c.ort!==filt.ort)return false;
  if(filt.date){const t=c.createdAt||0;if(filt.date==='y'){if(new Date(t).getFullYear()!==now.getFullYear())return false}else if(Date.now()-t>filt.date*864e5)return false}
  if(filt.tags.size){const ts=tagsOf(c);for(const g of filt.tags)if(!ts.includes(g))return false}
  return true});
 if(filt.sort==='new')r.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
 else r.sort((a,b)=>key(a).localeCompare(key(b),'de',{sensitivity:'base'}));
 return r;
}
function opts(sel,vals,cur,all){sel.innerHTML='<option value="">'+all+'</option>'+vals.map(v=>'<option'+(v===cur?' selected':'')+'>'+esc(v)+'</option>').join('')}
function render(){
 const uniq=f=>[...new Set(cards.map(c=>c[f]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
 opts($('#fFirma'),uniq('firma'),filt.firma,'Alle Firmen');opts($('#fOrt'),uniq('ort'),filt.ort,'Alle Orte');
 const tags=[...new Set(cards.flatMap(tagsOf))].sort((a,b)=>a.localeCompare(b,'de'));
 $('#tagChips').innerHTML=tags.length?tags.map(t=>'<button type="button" class="chip'+(filt.tags.has(t)?' on':'')+'" data-t="'+esc(t)+'">'+esc(t)+'</button>').join(''):'<span class="hint">Noch keine Tags vergeben.</span>';
 const n=(filt.firma?1:0)+(filt.ort?1:0)+(filt.date?1:0)+filt.tags.size;$('#fcount').textContent=n||'';
 $('#count').textContent=cards.length?cards.length+(cards.length===1?' Kontakt gespeichert':' Kontakte gespeichert'):'Karte fotografieren, prüfen, speichern.';
 const r=filtered();
 if(!cards.length){$('#list').innerHTML='<div class="empty"><b>Noch keine Karten</b>Tippe oben auf «Karte scannen» und fotografiere deine erste Visitenkarte.</div>';return}
 if(!r.length){$('#list').innerHTML='<div class="empty"><b>Keine Treffer</b>Suche oder Filter anpassen.</div>';return}
 let last=null,h='';
 for(const c of r){
  if(filt.sort!=='new'){const L=(key(c)[0]||'#').toUpperCase().normalize('NFD')[0];const LL=/[A-Z]/.test(L)?L:'#';if(LL!==last){h+='<div class="letter">'+LL+'</div>';last=LL}}
  const src=imgSrc(c);
  h+='<button class="item" data-id="'+esc(c.id)+'">'+(src?'<img class="thumb" alt="" loading="lazy" src="'+esc(src)+'">':'<span class="ini">'+esc((name(c)[0]||'?').toUpperCase())+'</span>')+'<span class="it"><b>'+esc(name(c))+'</b><span>'+esc([c.firma,c.ort].filter(Boolean).join(' · ')||c.email||'')+'</span><span>Abgelegt '+esc(fmtD(c.createdAt))+'</span></span></button>';
 }
 $('#list').innerHTML=h;
}

/* ---------- edit sheet ---------- */
function liHref(){const f=$('#eForm');const k=[f.vorname.value,f.nachname.value,f.firma.value].filter(Boolean).join(' ');$('#liSearch').href=k?'https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent(k):'https://www.linkedin.com/'}
function fill(o){const f=$('#eForm');for(const k of F)if(o[k]!=null&&o[k]!=='')f[k].value=o[k];liHref()}
function openEdit(c,{paste=false,text=''}={}){
 cur=c?{...c}:{id:'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),createdAt:Date.now()};
 const f=$('#eForm');f.reset();fill(cur);
 $('#ePaste').hidden=!paste;$('#pasteTxt').value=text;
 $('#eT').textContent=c?'Bearbeiten':'Neuer Kontakt';
 $('#eDate').textContent='Ablagedatum: '+fmtD(cur.createdAt);
 const src=photoUrl||imgSrc(cur);
 $('#ePhotoBox').innerHTML=src?'<img class="photo" alt="Foto der Visitenkarte" src="'+esc(src)+'">':'';
 $('#view').classList.remove('on');$('#edit').classList.add('on');$('#edit').scrollTop=0;
}
function closeEdit(){$('#edit').classList.remove('on');if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl='';photoBlob=null;cur=null}
async function doSave(){
 const f=$('#eForm');for(const k of F)cur[k]=f[k].value.trim();
 if(cur.linkedin&&!/^https?:\/\//i.test(cur.linkedin))cur.linkedin='https://'+cur.linkedin.replace(/^\/+/,'');
 if(cur.website&&!/^https?:\/\//i.test(cur.website))cur.website='https://'+cur.website;
 if(!F.some(k=>cur[k])&&!photoBlob){status('Bitte mindestens ein Feld ausfüllen.');return}
 $('#eSave').disabled=true;
 try{
  if(photoBlob){cur.photo=await shrink(photoBlob,1000,.75);delete cur.photoData}
  cur.updatedAt=Date.now();
  await saveCard(cur);status('Gespeichert: '+name(cur));closeEdit();
 }catch(e){status('Speichern fehlgeschlagen: '+(e.message||e))}
 $('#eSave').disabled=false;
}

/* ---------- detail sheet ---------- */
function openView(id){
 const c=cards.find(x=>x.id===id);if(!c)return;cur=c;
 const row=(l,v,href)=>v?'<div><dt>'+l+'</dt><dd>'+(href?'<a href="'+esc(href)+'" target="_blank" rel="noopener">'+esc(v)+'</a>':esc(v))+'</dd></div>':'';
 const web=c.website&&/^https:\/\//i.test(c.website)?c.website:'',li=c.linkedin&&/^https:\/\//i.test(c.linkedin)?c.linkedin:'';
 const tel=v=>v?'tel:'+v.replace(/[^\d+]/g,''):'';
 const src=imgSrc(c),ts=tagsOf(c);
 $('#vBody').innerHTML=(src?'<img class="photo" alt="Foto der Visitenkarte" src="'+esc(src)+'">':'')+
  '<div><h3>'+esc(name(c))+'</h3><p class="pos">'+esc([c.position,c.firma].filter(Boolean).join(' · '))+'</p></div>'+
  (ts.length?'<div class="tg">'+ts.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>':'')+
  '<dl class="kv">'+row('E-Mail',c.email,c.email?'mailto:'+c.email:'')+row('Telefon',c.telefon,tel(c.telefon))+row('Mobile',c.mobil,tel(c.mobil))+row('Website',c.website,web)+row('Adresse',[c.strasse,[c.plz,c.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '))+row('LinkedIn',li?'Profil öffnen':'',li)+row('Notizen',c.notiz)+row('Abgelegt',fmtD(c.createdAt))+'</dl>'+
  '<div class="dact">'+(li?'':'<a class="btn lnk" target="_blank" rel="noopener" href="https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent([c.vorname,c.nachname,c.firma].filter(Boolean).join(' '))+'">Auf LinkedIn suchen</a>')+'<button class="btn" id="vVcf">Zu Kontakten (.vcf)</button><button class="btn" id="vCopy">Daten kopieren</button><button class="btn del" id="vDel">Löschen</button></div>'+
  '<div id="confirm"><b>Kontakt wirklich löschen?</b><span class="hint">Das kann nicht rückgängig gemacht werden.</span><div class="dact"><button class="btn del" id="vDelYes">Ja, löschen</button><button class="btn" id="vDelNo">Abbrechen</button></div></div>';
 $('#vVcf').onclick=()=>save(fileName(c)+'.vcf',vcard(c),'text/vcard');
 $('#vCopy').onclick=async()=>{try{await navigator.clipboard.writeText(plain(c));status('Kopiert.')}catch(e){status('Kopieren nicht möglich.')}};
 $('#vDel').onclick=()=>$('#confirm').classList.add('on');
 $('#vDelNo').onclick=()=>$('#confirm').classList.remove('on');
 $('#vDelYes').onclick=async()=>{try{await removeCard(c);$('#view').classList.remove('on');status('Gelöscht.')}catch(e){status('Löschen fehlgeschlagen.')}};
 $('#view').classList.add('on');$('#view').scrollTop=0;
}

/* ---------- export ---------- */
const ve=v=>String(v||'').replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/([,;])/g,'\\$1');
function vcard(c){return['BEGIN:VCARD','VERSION:3.0','N:'+ve(c.nachname)+';'+ve(c.vorname)+';;;','FN:'+ve(name(c)),c.firma&&'ORG:'+ve(c.firma),c.position&&'TITLE:'+ve(c.position),c.email&&'EMAIL;TYPE=INTERNET,WORK:'+ve(c.email),c.telefon&&'TEL;TYPE=WORK,VOICE:'+ve(c.telefon),c.mobil&&'TEL;TYPE=CELL:'+ve(c.mobil),c.website&&'URL:'+ve(c.website),c.linkedin&&'X-SOCIALPROFILE;TYPE=linkedin:'+ve(c.linkedin),(c.strasse||c.ort||c.plz)&&'ADR;TYPE=WORK:;;'+ve(c.strasse)+';'+ve(c.ort)+';;'+ve(c.plz)+';',(c.notiz||c.tags)&&'NOTE:'+ve([c.notiz,c.tags&&'Tags: '+c.tags,'Abgelegt: '+fmtD(c.createdAt)].filter(Boolean).join(' | ')),'END:VCARD'].filter(Boolean).join('\r\n')}
const plain=c=>[name(c),c.position,c.firma,c.email,c.telefon,c.mobil,c.website,[c.strasse,[c.plz,c.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '),c.linkedin].filter(Boolean).join('\n');
const fileName=c=>name(c).replace(/[^\wäöüÄÖÜ -]/g,'').trim()||'Kontakt';
async function save(fn,data,type){
 const file=new File([data],fn,{type});
 try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file]});return}}catch(e){if(e.name==='AbortError')return}
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=fn;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);
}

/* ---------- scan ---------- */
async function scan(file){
 photoBlob=file;photoUrl=URL.createObjectURL(file);
 $('#scanBtn').disabled=true;status('Karte wird gelesen …');
 try{
  const w=await getOcr();
  const img=await shrink(file,1800,.9,true);
  const {data}=await w.recognize(img);
  const text=(data&&data.text||'').trim();
  status(text?'Bitte kurz prüfen und speichern.':'Kein Text erkannt – bitte Text einfügen oder manuell ausfüllen.');
  openEdit(null,{paste:true,text});if(text)fill(parseText(text));
 }catch(e){
  status((navigator.onLine?'':'Offline: ')+'Automatisches Lesen nicht möglich – bitte Text per Live Text einfügen oder manuell ausfüllen.');
  openEdit(null,{paste:true});
 }
 $('#scanBtn').disabled=false;
}

/* ---------- events ---------- */
$('#scanBtn').onclick=()=>$('#cam').click();
$('#cam').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)scan(f)};
$('#pasteBtn').onclick=()=>{photoBlob=null;photoUrl='';openEdit(null,{paste:true})};
$('#parseBtn').onclick=()=>{const t=$('#pasteTxt').value;if(!t.trim())return;fill(parseText(t));status('Felder ausgefüllt – bitte prüfen.')};
$('#eCancel').onclick=closeEdit;
$('#eSave').onclick=doSave;
$('#eForm').onsubmit=e=>{e.preventDefault();doSave()};
$('#eForm').oninput=e=>{if(['vorname','nachname','firma'].includes(e.target.name))liHref()};
$('#vBack').onclick=()=>{$('#view').classList.remove('on');cur=null};
$('#vEdit').onclick=()=>openEdit(cur);
$('#list').onclick=e=>{const b=e.target.closest('.item');if(b)openView(b.dataset.id)};
$('#q').oninput=render;
$('#fBtn').onclick=()=>{const o=$('#fbox').classList.toggle('on');$('#fBtn').setAttribute('aria-expanded',o)};
$('#fFirma').onchange=e=>{filt.firma=e.target.value;render()};
$('#fOrt').onchange=e=>{filt.ort=e.target.value;render()};
$('#fDate').onchange=e=>{filt.date=e.target.value;render()};
$('#fSort').onchange=e=>{filt.sort=e.target.value;render()};
$('#tagChips').onclick=e=>{const b=e.target.closest('.chip');if(!b)return;const t=b.dataset.t;filt.tags.has(t)?filt.tags.delete(t):filt.tags.add(t);render()};
$('#fReset').onclick=()=>{filt={firma:'',ort:'',date:'',sort:filt.sort,tags:new Set()};$('#fDate').value='';$('#q').value='';render()};
$('#vcfAll').onclick=()=>{if(!cards.length)return status('Noch keine Kontakte.');save('Visitenkarten.vcf',filtered().map(vcard).join('\r\n'),'text/vcard')};
$('#bak').onclick=async()=>{status('Backup wird erstellt …');const out=[];for(const c of cards){const o={...c};delete o.photo;if(c.photo instanceof Blob)o.photoData=await toData(c.photo);out.push(o)}status('');save('Visitenkarten-Backup-'+new Date().toLocaleDateString('de-CH').replace(/\./g,'-')+'.json',JSON.stringify({app:'visitenkarten',v:1,cards:out}),'application/json')};
$('#restoreBtn').onclick=()=>$('#restore').click();
$('#restore').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const d=JSON.parse(await f.text());const list=Array.isArray(d)?d:d.cards;let n=0;for(const c of list||[]){if(c&&c.id&&!cards.some(x=>x.id===String(c.id))){const o={};for(const k of F)o[k]=String(c[k]||'');o.id=String(c.id);o.createdAt=+c.createdAt||Date.now();if(typeof c.photoData==='string'&&c.photoData.startsWith('data:image/'))o.photo=await fromData(c.photoData);await saveCard(o);n++}}status(n+' Kontakte wiederhergestellt.')}catch(err){status('Backup-Datei konnte nicht gelesen werden.')}};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('#edit').classList.contains('on'))closeEdit();else $('#view').classList.remove('on')}});

/* ---------- start ---------- */
load();
$('#storeInfo').textContent='Kontakte werden nur auf diesem Gerät gespeichert. Regelmässig ein Backup machen (z. B. in iCloud Drive sichern).';
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
