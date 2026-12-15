{
const $=s=>document.querySelector(s);
const F=['titel','vorname','nachname','firma','position','email','telefon','mobil','website','strasse','plz','ort','linkedin','tags','notiz'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TJS='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/';
const TCORE='https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0';
let cards=[],cur=null,photoBlob=null,photoUrl='',ocr=null,filt={firma:'',ort:'',date:'',sort:'az',tags:new Set()};
const urls=new Map();
const status=t=>{$('#status').textContent=t||''};
const fmtD=t=>t?new Date(t).toLocaleDateString('de-CH',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
const name=c=>[c.vorname,c.nachname].filter(Boolean).join(' ')||c.firma||'Ohne Namen';
const fullName=c=>(c.vorname||c.nachname)?[c.titel,c.vorname,c.nachname].filter(Boolean).join(' '):name(c);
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
function parseText(raw){
 const o={};
 // --- clean OCR noise ---
 let t=raw.replace(/\r/g,'').replace(/[|¦]/g,' ').replace(/[“”„]/g,'"').replace(/[‘’]/g,"'")
  .replace(/\s*(\(at\)|\[at\]| at )\s*/gi,'@').replace(/\s*@\s*/g,'@').replace(/(\w)\s*\.\s*(ch|com|de|at|net|org|swiss|li)\b/gi,'$1.$2');
 const lines=t.split('\n').map(s=>s.replace(/\s{2,}/g,' ').trim()).filter(s=>s.replace(/[^A-Za-zÄÖÜäöüéèàç0-9]/g,'').length>=2);
 const used=new Set();
 const cap=s=>s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase());
 // --- email, linkedin, website ---
 const em=t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);o.email=em?em[0].replace(/[.,;:]$/,'').toLowerCase():'';
 const li=t.match(/(https?:\/\/)?([\w]+\.)?linkedin\.com\/in\/[\w%-]+\/?/i);o.linkedin=li?li[0]:'';
 const dom=o.email?o.email.split('@')[1]:'',domBase=dom?dom.split('.').slice(-2)[0]:'';
 const free=/^(gmail|gmx|bluewin|hotmail|outlook|yahoo|icloud|me|web|sunrise|hispeed|protonmail)$/i.test(domBase);
 const webs=(t.match(/\b(https?:\/\/)?(www\.)?[\w-]+(\.[\w-]+)*\.(ch|com|de|at|net|org|io|swiss|eu|li|fr|it|co)(\/[\w./-]*)?\b/gi)||[]).filter(w=>!/linkedin/i.test(w)&&!(o.email&&o.email.endsWith(w.replace(/^https?:\/\/(www\.)?/,'').toLowerCase())&&!/www/i.test(w)));
 o.website=webs.find(w=>/www|https?:/i.test(w))||webs[0]||(dom&&!free?'www.'+dom:'');
 lines.forEach((l,i)=>{if(/@|linkedin|www\.|https?:|\.(ch|com|de|swiss)\b/i.test(l)&&!/\d{4}\s+\p{L}/u.test(l))used.add(i)});
 // --- phones ---
 const tels=[];
 lines.forEach((l,i)=>{
  const re=/(?:\+|00)?\d[\d\s().\/-]{7,}\d/g;let r;
  while((r=re.exec(l))){
   const n=r[0].replace(/[^\d+]/g,'');if(n.replace(/\D/g,'').length<9)continue;
   const before=l.slice(0,r.index).toLowerCase();
   if(/fax|f\s*[:.]?\s*$/.test(before))continue;
   const mob=/(mob|mobile|natel|handy|cell|\bm)\s*[:.]?\s*$/.test(before)||/^(\+41|0041|0)7[5-9]/.test(n)||/^(\+49|0049|0)1[5-7]/.test(n)||/^(\+43|0043|0)6[5-9]/.test(n);
   tels.push({n:r[0].trim().replace(/^[^\d+]+/,''),mob});
  }
  if(/(?:\+|00)?\d[\d\s().\/-]{8,}\d/.test(l))used.add(i);
 });
 const mob=tels.find(x=>x.mob),tel=tels.find(x=>!x.mob);o.mobil=mob?mob.n:'';o.telefon=tel?tel.n:'';
 // --- address ---
 lines.forEach((l,i)=>{
  if(o.plz||used.has(i))return;
  const r=l.match(/(?:^|[\s,])(?:CH|D|A|FL)?-?\s?(\d{4,5})\s+(\p{Lu}[\p{L}.\- ]{1,30})/u);if(!r)return;
  o.plz=r[1];o.ort=r[2].replace(/\s+(Schweiz|Switzerland|Suisse|Deutschland|Germany)$/i,'').trim();used.add(i);
  const pre=l.slice(0,r.index).replace(/[,\s]+$/,'');
  if(/\p{L}.*\d|\d.*\p{L}/u.test(pre))o.strasse=pre;
  else{const p=lines[i-1];if(p&&!used.has(i-1)&&/\d/.test(p)&&/(str|weg|gasse|platz|allee|ring|rain|matt|hof|strasse|straße|rue|via|\d+[a-z]?$)/i.test(p)){o.strasse=p;used.add(i-1)}}
 });
 if(!o.strasse){const si=lines.findIndex((l,i)=>!used.has(i)&&/\p{L}{3,}.*(str\.?|strasse|straße|weg|gasse|platz|allee|ring|rue|via)\s*\d+/iu.test(l));if(si>=0){o.strasse=lines[si];used.add(si)}}
 // --- position (keywords) ---
 const POS=/\b(ceo|cfo|cto|coo|cmo|founder|gründer|inhaber\w*|owner|geschäftsführer\w*|direktor\w*|director|head|leiter\w*|leitung|manager\w*|managerin|verkauf\w*|sales|marketing|einkauf\w*|buyer|category|brand|key account|account|consultant|berater\w*|partner\w*|assistent\w*|assistant|specialist|spezialist\w*|projekt\w*|project|ingenieur\w*|engineer|officer|präsident\w*|president|vice|vp|mitglied|senior|junior|team ?lead\w*|koordinator\w*|coordinator|verantwortlich\w*|referent\w*|analyst\w*|chef\w*)\b/i;
 // --- company ---
 const LEGAL=/\b(AG|GmbH|SA|Sàrl|S\.à r\.l\.|Ltd|Inc|KG|LLC|S\.A\.|SE|Group|Gruppe|Holding|Genossenschaft|Stiftung|Verein|& Co)\b/;
 const dk=domBase.replace(/[^a-z0-9]/g,'');
 let fi=domBase&&!free&&dk.length>=3?lines.findIndex((l,i)=>!used.has(i)&&!/\d{3}/.test(l)&&l.toLowerCase().replace(/[^a-z0-9]/g,'').includes(dk)):-1;
 if(fi<0)fi=lines.findIndex((l,i)=>!used.has(i)&&LEGAL.test(l)&&!/\d{3}/.test(l));
 if(fi>=0){o.firma=lines[fi];used.add(fi)}
 // --- name ---
 const local=o.email?o.email.split('@')[0].toLowerCase().split(/[._-]/).filter(x=>x.length>1):[];
 const TT=/^((?:prof\.?|dr\.?(?:\s?(?:med|phil|iur|oec|rer\.?\s?nat|sc\.?\s?nat|h\.?\s?c)\.?)*|dipl\.?[\s-]?[\p{L}.-]*|lic\.?\s?(?:iur|oec|phil)?\.?|mag\.?|ing\.?)\s+)+/iu;
 const DEG=/^((?:MSc|BSc|MBA|EMBA|MAS|CAS|DAS|MA|BA|PhD|LL\.?M\.?|BBA|eidg\.?\s?dipl\.?[\p{L}\s.-]*|dipl\.?[\p{L}\s.-]*FH)[\s,]*)+$/iu;
 const isName=l=>{const w=l.replace(/,.*$/,'').replace(TT,'').trim().split(/\s+/);return w.length>=2&&w.length<=4&&!/\d|@/.test(l)&&!POS.test(l.replace(/,.*$/,''))&&!LEGAL.test(l)&&w.every(x=>/^[\p{Lu}][\p{L}'.-]*$/u.test(x))};
 let ni=-1;
 const fold=s=>s.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').normalize('NFD').replace(/[̀-ͯ]/g,'');
 if(local.length)ni=lines.findIndex((l,i)=>{const h=l.replace(/,.*$/,'').trim(),w=h.split(/\s+/).length;return !used.has(i)&&!/\d|@/.test(h)&&w>=2&&w<=4&&local.some(q=>fold(h).includes(fold(q)))});
 if(ni<0)ni=lines.findIndex((l,i)=>!used.has(i)&&isName(l));
 if(ni>=0){
  const head=lines[ni].replace(/,.*$/,'').trim(),tm=head.match(TT);
  let n=head.replace(TT,'').trim();
  const tit=[];if(tm)tit.push(tm[0].trim());
  if(n===n.toUpperCase())n=cap(n);
  const p=n.split(/\s+/);o.vorname=p.slice(0,-1).join(' ');o.nachname=p.at(-1);used.add(ni);
  const after=lines[ni].split(',').slice(1).map(s=>s.trim()).filter(Boolean);
  const deg=after.filter(s=>DEG.test(s)),rest=after.filter(s=>!DEG.test(s));tit.push(...deg);
  if(rest.length)o.position=rest.join(', ');
  if(tit.length)o.titel=tit.join(', ');
 }else if(local.length>=2){o.vorname=cap(local[0]);o.nachname=cap(local.at(-1))}
 // --- position ---
 if(!o.position){let pi=lines.findIndex((l,i)=>!used.has(i)&&POS.test(l)&&!/@|\d{3}/.test(l));
  if(pi<0&&ni>=0&&lines[ni+1]&&!used.has(ni+1)&&!/\d/.test(lines[ni+1]))pi=ni+1;
  if(pi>=0){o.position=lines[pi];used.add(pi)}}
 // --- company fallback ---
 if(!o.firma){
  if(domBase&&!free)o.firma=dk.length<=4?domBase.toUpperCase():cap(domBase);
  else{const r=lines.findIndex((l,i)=>!used.has(i)&&!/\d/.test(l)&&l.length>2);if(r>=0)o.firma=lines[r]}
 }
 for(const k in o)if(typeof o[k]==='string')o[k]=o[k].trim();
 return o;
}

/* ---------- photo prep for OCR: upscale, grayscale, Otsu threshold ---------- */
function prep(file){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{
 const W=im.naturalWidth,H=im.naturalHeight,s=Math.min(2400/Math.max(W,H),3),cv=document.createElement('canvas');cv.width=Math.round(W*s);cv.height=Math.round(H*s);
 const x=cv.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0,cv.width,cv.height);URL.revokeObjectURL(u);
 const d=x.getImageData(0,0,cv.width,cv.height),px=d.data,n=px.length/4,g=new Uint8Array(n),hist=new Array(256).fill(0);
 for(let i=0;i<n;i++){const v=(px[i*4]*.299+px[i*4+1]*.587+px[i*4+2]*.114)|0;g[i]=v;hist[v]++}
 let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];let sB=0,wB=0,best=0,th=128;
 for(let i=0;i<256;i++){wB+=hist[i];if(!wB)continue;const wF=n-wB;if(!wF)break;sB+=i*hist[i];const mB=sB/wB,mF=(sum-sB)/wF,v=wB*wF*(mB-mF)**2;if(v>best){best=v;th=i}}
 let dark=0;for(let i=0;i<n;i++)if(g[i]<th)dark++;const inv=dark>n/2;
 for(let i=0;i<n;i++){let v=g[i]<th?0:255;if(inv)v=255-v;px[i*4]=px[i*4+1]=px[i*4+2]=v}
 x.putImageData(d,0,0);cv.toBlob(b=>b?res(b):rej(new Error('Bild')),'image/png')};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('Bild'))};im.src=u})}

/* ---------- OCR (Tesseract, runs on the iPhone) ---------- */
function loadScript(u){return new Promise((res,rej)=>{if(window.Tesseract)return res();const s=document.createElement('script');s.src=u;s.onload=res;s.onerror=()=>rej(new Error('Texterkennung konnte nicht geladen werden'));document.head.append(s)})}
async function getOcr(){
 if(ocr)return ocr;
 await loadScript(TJS+'tesseract.min.js');
 ocr=await Tesseract.createWorker(['deu','eng','fra'],1,{workerPath:TJS+'worker.min.js',corePath:TCORE,logger:m=>{if(m.status&&m.status.includes('load'))status('Texterkennung wird vorbereitet … '+Math.round((m.progress||0)*100)+' %');else if(m.status==='recognizing text')status('Karte wird gelesen … '+Math.round((m.progress||0)*100)+' %')}});
 try{await ocr.setParameters({preserve_interword_spaces:'1',user_defined_dpi:'300'})}catch(e){}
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

/* ---------- assign recognised lines to fields ---------- */
const MAP=[['','Zuordnen …'],['name','Name (ganz)'],['titel','Titel'],['vorname','Vorname'],['nachname','Nachname'],['firma','Firma'],['position','Position'],['email','E-Mail'],['telefon','Telefon'],['mobil','Mobile'],['website','Website'],['strasse','Strasse'],['plzort','PLZ + Ort'],['linkedin','LinkedIn'],['notiz','Zu Notizen']];
function lineMap(){
 const ls=$('#pasteTxt').value.split('\n').map(s=>s.trim()).filter(Boolean);
 $('#lineMap').innerHTML=ls.length?'<p class="hint">Falsch zugeordnet? Zeile einem Feld zuweisen:</p>'+ls.map((l,i)=>'<div class="lm"><span>'+esc(l)+'</span><select data-i="'+i+'" aria-label="Feld für Zeile">'+MAP.map(m=>'<option value="'+m[0]+'">'+m[1]+'</option>').join('')+'</select></div>').join(''):'';
 $('#lineMap').onchange=e=>{const s=e.target;if(s.tagName!=='SELECT'||!s.value)return;const l=ls[+s.dataset.i],f=$('#eForm');
  if(s.value==='name'){const tm=l.match(/^((?:prof\.?|dr\.?|dipl\.?\S*|lic\.?|mag\.?)\s+)+/i);const n=l.replace(/^((?:prof\.?|dr\.?|dipl\.?\S*|lic\.?|mag\.?)\s+)+/i,'').trim().split(/\s+/);if(tm)f.titel.value=tm[0].trim();f.vorname.value=n.slice(0,-1).join(' ');f.nachname.value=n.at(-1)||''}
  else if(s.value==='plzort'){const r=l.match(/(\d{4,5})\s+(.+)/);if(r){f.plz.value=r[1];f.ort.value=r[2].trim()}else f.ort.value=l}
  else if(s.value==='notiz')f.notiz.value=[f.notiz.value,l].filter(Boolean).join('\n');
  else f[s.value].value=l;
  liHref();s.closest('.lm').classList.add('done')};
}

/* ---------- edit sheet ---------- */
function liHref(){const f=$('#eForm');const k=[f.vorname.value,f.nachname.value,f.firma.value].filter(Boolean).join(' ');$('#liSearch').href=k?'https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent(k):'https://www.linkedin.com/'}
function fill(o){const f=$('#eForm');for(const k of F)if(o[k]!=null&&o[k]!=='')f[k].value=o[k];liHref()}
function openEdit(c,{paste=false,text=''}={}){
 cur=c?{...c}:{id:'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),createdAt:Date.now()};
 const f=$('#eForm');f.reset();fill(cur);
 $('#ePaste').hidden=!paste;$('#pasteTxt').value=text;$('#lineMap').innerHTML='';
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
  '<div><h3>'+esc(fullName(c))+'</h3><p class="pos">'+esc([c.position,c.firma].filter(Boolean).join(' · '))+'</p></div>'+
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
function vcard(c){return['BEGIN:VCARD','VERSION:3.0','N:'+ve(c.nachname)+';'+ve(c.vorname)+';;'+ve(c.titel)+';','FN:'+ve(fullName(c)),c.firma&&'ORG:'+ve(c.firma),c.position&&'TITLE:'+ve(c.position),c.email&&'EMAIL;TYPE=INTERNET,WORK:'+ve(c.email),c.telefon&&'TEL;TYPE=WORK,VOICE:'+ve(c.telefon),c.mobil&&'TEL;TYPE=CELL:'+ve(c.mobil),c.website&&'URL:'+ve(c.website),c.linkedin&&'X-SOCIALPROFILE;TYPE=linkedin:'+ve(c.linkedin),(c.strasse||c.ort||c.plz)&&'ADR;TYPE=WORK:;;'+ve(c.strasse)+';'+ve(c.ort)+';;'+ve(c.plz)+';',(c.notiz||c.tags)&&'NOTE:'+ve([c.notiz,c.tags&&'Tags: '+c.tags,'Abgelegt: '+fmtD(c.createdAt)].filter(Boolean).join(' | ')),'END:VCARD'].filter(Boolean).join('\r\n')}
const plain=c=>[fullName(c),c.position,c.firma,c.email,c.telefon,c.mobil,c.website,[c.strasse,[c.plz,c.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '),c.linkedin].filter(Boolean).join('\n');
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
  // two passes: plain grayscale and high-contrast black/white; keep the one with more usable text
  const score=t=>(t.match(/[\p{L}\d@+]/gu)||[]).length-(t.match(/[^\p{L}\d\s@+.,:\/()&'-]/gu)||[]).length*3;
  status('Karte wird gelesen …');
  const read=async img=>{const {data}=await w.recognize(img,{},{text:true,blocks:true});
   if(data&&Array.isArray(data.blocks)&&data.blocks.length)return data.blocks.map(b=>(b.paragraphs||[]).map(p=>(p.lines||[]).map(l=>(l.text||'').trim()).filter(Boolean).join('\n')).join('\n')).join('\n\n');
   return data&&data.text||''};
  const r1=await read(await shrink(file,2400,.92,true));
  const r2=await read(await prep(file));
  const text=(score(r2)>score(r1)?r2:r1).trim();
  status(text?'Bitte kurz prüfen und speichern.':'Kein Text erkannt – bitte Text einfügen oder manuell ausfüllen.');
  openEdit(null,{paste:true,text});if(text){fill(parseText(text));lineMap()}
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
$('#parseBtn').onclick=()=>{const t=$('#pasteTxt').value;if(!t.trim())return;fill(parseText(t));lineMap();status('Felder ausgefüllt – bitte prüfen.')};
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
