{
const $=s=>document.querySelector(s);
const F=['titel','vorname','nachname','firma','position','email','telefon','mobil','website','strasse','plz','ort','linkedin','tags','notiz'];
const OPT=[['titel','Titel'],['position','Position'],['email','E-Mail'],['telefon','Telefon'],['mobil','Mobile'],['website','Website'],['strasse','Strasse'],['plz','PLZ'],['ort','Ort'],['linkedin','LinkedIn'],['tags','Tags'],['notiz','Notizen']];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TJS='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/';
const TCORE='https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0';
let ocr=null,stTimer=0;
const status=(t,ms)=>{$('#status').textContent=t||'';clearTimeout(stTimer);if(t)stTimer=setTimeout(()=>{$('#status').textContent=''},ms||3500)};
const statusHold=t=>{clearTimeout(stTimer);$('#status').textContent=t||''};
/* split text that was read across two columns (big gaps) into left block + right block */
function columns(raw){
 const L=String(raw||'').replace(/\r/g,'').replace(/\t/g,'    ').split('\n');
 const segs=[];let maxLen=0;
 for(const l of L){maxLen=Math.max(maxLen,l.length);const re=/\S+(?: {1,2}\S+)*/g;let m;const parts=[];while((m=re.exec(l)))parts.push({t:m[0],x:m.index});segs.push(parts)}
 const multi=segs.filter(p=>p.length>1).length;
 if(multi<2){
  const left=[],right=[],RX=/\s+(?=(?:Telefon|Tel\.?|Phone|Mobile?|Natel|Handy|Fax|E-?Mail|Web)\b|(?:\+|00)\d|[\w.+-]+@[\w-]+\.|www\.|[wv]{2,4}\w{0,2}\.\w|[\w-]+\.(?:ch|com|de|at|net|org|swiss|li|eu|io)\b|https?:|\d{4,5}\s+\p{Lu})/u;
  for(let l of L){l=l.replace(/\s{2,}/g,' ').trim();if(!/[\p{L}\d]/u.test(l))continue;
   const m=l.match(RX);
   if(m&&m.index>0){const lp=l.slice(0,m.index).trim(),rp=l.slice(m.index).trim();if(/[\p{L}\d]/u.test(lp))left.push(lp);right.push(rp)}
   else(right.length&&left.length&&/@|www\.|\+\d|^\d{4,5}\s/.test(l)?right:left).push(l)}
  return right.length?left.join('\n')+'\n\n'+right.join('\n'):left.join('\n');
 }
 // column boundary: smallest x of a right-hand part on multi-part lines
 const xs=segs.filter(p=>p.length>1).map(p=>p[p.length-1].x).sort((a,b)=>a-b);
 const cut=Math.max(8,xs[Math.floor(xs.length/4)]-4);
 const left=[],right=[];
 for(const p of segs)for(const s of p)if(/[\p{L}\d]/u.test(s.t))(s.x>=cut?right:left).push(s.t);
 return left.join('\n')+'\n\n'+right.join('\n');
}
function parseText(raw){
 raw=columns(raw);
 const o={};
 // --- clean OCR noise ---
 let t=raw.replace(/\r/g,'').replace(/\s+[|¦]\s+/g,'\n').replace(/[|¦]/g,' ').replace(/\b(AG|GmbH|SA|Ltd\.?|Inc\.?|LLC|S\.A\.)[ \t]+(?=\p{Lu}\p{Ll}+[ \t]+\p{Lu}\p{Ll}+)/gu,'$1\n').replace(/[“”„]/g,'"').replace(/[‘’]/g,"'")
  .replace(/\s*(\(at\)|\[at\]| at )\s*/gi,'@').replace(/\s*@\s*/g,'@').replace(/(\w)\s*\.\s*(ch|com|de|at|net|org|swiss|li)\b/gi,'$1.$2');
 const lines=t.split('\n').map(s=>s.replace(/\s{2,}/g,' ').replace(/^[^\p{L}\d+(]+/u,'').replace(/[;|_~=]+$/,'').trim()).filter(s=>s.replace(/[^A-Za-zÄÖÜäöüéèàç0-9]/g,'').length>=2);
 for(let i=0;i<lines.length;i++)lines[i]=lines[i].replace(/^(herr|frau|mr\.?|mrs\.?|ms\.?|monsieur|madame)\s+/i,'');
 for(let i=lines.length-1;i>=0;i--)if(/^(herr|frau|mr\.?|mrs\.?|ms\.?|monsieur|madame)$/i.test(lines[i])||lines[i].replace(/[^\p{L}\d]/gu,'').length<2)lines.splice(i,1);
 const used=new Set();
 const cap=s=>s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase());
 const capWords=s=>s.split(/\s+/).map(w=>w.length>2&&w===w.toUpperCase()&&/\p{L}/u.test(w)?cap(w):w).join(' ');
 const lev=(x,y)=>{const m=x.length,n=y.length;if(Math.abs(m-n)>3)return 9;const d=Array.from({length:m+1},(_,i)=>[i]);for(let j=1;j<=n;j++)d[0][j]=j;for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(x[i-1]===y[j-1]?0:1));return d[m][n]};
 // academic / professional titles (CFA, lic. rer. pol., MBA …)
 const DEGTOK=/^(?:CFA|CAIA|CIIA|FRM|CFP|CESGA?|CESG®?|CIA|CPA|ACCA|TEP|FCII|ARM-E|ANZIIF(?:\s*\(Fellow\))?|LL\.?\s?[BM]\.?|Ph\.?\s?D\.?|MBA|EMBA|MAS(?:\s[\p{L}&. ]+)?|CAS|DAS|BBA|M\.?\s?A\.?(?:\s?HSG)?|M\.?\s?Sc\.?(?:\s?E\.?)?|B\.?\s?Sc\.?(?:\s?BA)?|B\.?\s?A\.?|Master of [\p{L} ]+|lic\.?\s?(?:rer\.?\s?(?:pol|publ|oec)|oec|iur|phil)\.?(?:\s?publ\.?)?(?:\s?HSG)?|Mag\.?\s?iur\.?|Dr\.?(?:\s?(?:med|phil|iur|oec|rer\.?\s?nat))?\.?|Prof\.?|Dipl\.?[\s-]?[\p{L}.-]+(?:\s?FH)?|eidg\.?\s?dipl\.?[\p{L}\s.-]*|Expert diplômé[\p{L}\s]*|Certified [\p{L} ]+(?:\([^)]*\))?|Master of Law[\p{L} ]*)$/iu;
 const splitDeg=s=>{const toks=s.split(/\s*[,|\/]\s*/).map(x=>x.trim()).filter(Boolean);return{deg:toks.filter(x=>DEGTOK.test(x)),rest:toks.filter(x=>!DEGTOK.test(x))}};
 const onlyDeg=s=>{const r=splitDeg(s);return r.deg.length>0&&r.rest.length===0};
 const fmtPhone=v=>{let s=String(v).replace(/\(0\)/g,'').replace(/[^\d+]/g,'');if(s.startsWith('00'))s='+'+s.slice(2);if(/^0\d{9}$/.test(s))s='+41'+s.slice(1);if(/^[1-9]\d{8}$/.test(s))s='+41'+s;
  let m=s.match(/^\+41(\d{2})(\d{3})(\d{2})(\d{2})$/);if(m)return'+41 '+m.slice(1).join(' ');
  m=s.match(/^\+423(\d{3})(\d{2})(\d{2})$/);if(m)return'+423 '+m.slice(1).join(' ');
  m=s.match(/^\+49(\d{2,4})(\d{3,})$/);if(m)return'+49 '+m[1]+' '+m[2];
  return String(v).replace(/\(0\)\s?/g,'').replace(/[^\d+ ]/g,' ').replace(/\s+/g,' ').trim()};
 // --- email, linkedin, website ---
 const em=t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);o.email=em?em[0].replace(/[.,;:]$/,'').toLowerCase():'';
 const li=t.match(/(https?:\/\/)?([\w]+\.)?linkedin\.com\/in\/[\w%-]+\/?/i);o.linkedin=li?li[0]:'';
 const dom=o.email?o.email.split('@')[1]:'',domBase=dom?dom.split('.').slice(-2)[0]:'';
 const free=/^(gmail|gmx|bluewin|hotmail|outlook|yahoo|icloud|me|web|sunrise|hispeed|protonmail)$/i.test(domBase);
 const webs=(t.match(/\b(https?:\/\/)?(www\.)?[\w-]+(\.[\w-]+)*\.(ch|com|de|at|net|org|io|swiss|eu|li|fr|it|co)(\/[\w./-]*)?\b/gi)||[]).filter(w=>!/linkedin/i.test(w)&&!(o.email&&o.email.endsWith(w.replace(/^https?:\/\/(www\.)?/,'').toLowerCase())&&!/www/i.test(w)));
 o.website=webs.find(w=>/www|https?:/i.test(w))||webs[0]||(dom&&!free?'www.'+dom:'');
 if(o.website&&dom&&!free){const hst=o.website.replace(/^https?:\/\//i,'').split('/')[0].toLowerCase();if(hst!==dom&&hst!=='www.'+dom&&hst.endsWith(dom))o.website='www.'+dom}
 lines.forEach((l,i)=>{if(/@|linkedin|www\.|https?:|\.(ch|com|de|swiss)\b/i.test(l)&&!/\d{4}\s+\p{L}/u.test(l))used.add(i)});
 // --- phones (label aware: direct / mobile / central, fax ignored) ---
 const tels=[];
 lines.forEach((l,i)=>{
  const re=/(?:\+|00)?\d[\d\s().\/-]{7,}\d/g;let r,last=0;
  while((r=re.exec(l))){
   const digs=r[0].replace(/\D/g,'');if(digs.length<9||digs.length>15){last=re.lastIndex;continue}
   const before=l.slice(last,r.index).toLowerCase();last=re.lastIndex;
   if(/(fax|facsimile|telefax|\bf)\s*[:.]?\s*$/.test(before))continue;
   const n=fmtPhone(r[0]),nd=n.replace(/\D/g,'');
   const lab=/(mob\w*|natel|handy|cell|iphone|\bm|\bc)\s*[:.]?\s*$/.test(before)?'m':/(direct|direkt\w*|dir|ddi|\bd)\s*[:.]?\s*$/.test(before)?'d':'t';
   const mob=lab==='m'||(lab!=='d'&&(/^417[5-9]/.test(nd)||/^491[5-7]/.test(nd)||/^436[5-9]/.test(nd)));
   if(!tels.some(x=>x.n.replace(/\D/g,'')===nd))tels.push({n,mob,lab});
  }
  if(/(?:\+|00)?\d[\d\s().\/-]{8,}\d/.test(l))used.add(i);
 });
 const mob=tels.find(x=>x.mob),dir=tels.find(x=>!x.mob&&x.lab==='d'),gen=tels.filter(x=>!x.mob&&x!==dir);
 o.mobil=mob?mob.n:'';o.telefon=dir?dir.n:(gen[0]?gen[0].n:'');
 const central=dir&&gen.length?gen[0].n:'';
 // --- address ---
 lines.forEach((l,i)=>{
  if(o.plz||used.has(i))return;
  const r=l.match(/(?:^|[\s,])(?:CH|D|A|FL)?-?\s?(\d{4,5})\s+(\p{Lu}[\p{L}.\- ]{1,30})/u);if(!r)return;
  o.plz=r[1];o.ort=r[2].replace(/\s+[-–|·,]+.*$/,'').replace(/\s+(Schweiz|Switzerland|Suisse|Svizzera|Liechtenstein|Deutschland|Germany|Österreich|Austria|Partner\w*|[a-zäöü]{1,2})$/i,'').trim();if(o.ort===o.ort.toUpperCase())o.ort=cap(o.ort);used.add(i);
  const pre=l.slice(0,r.index).replace(/[,\s]+$/,'');
  if(/\p{L}.*\d|\d.*\p{L}/u.test(pre))o.strasse=pre;
  else{const p=lines[i-1];if(p&&!used.has(i-1)&&/\d/.test(p)&&/(str|weg|gasse|platz|allee|ring|rain|matt|hof|strasse|straße|rue|via|\d+[a-z]?$)/i.test(p)){o.strasse=p;used.add(i-1)}}
 });
 if(!o.strasse){const si=lines.findIndex((l,i)=>!used.has(i)&&/\p{L}{3,}.*(str\.?|strasse|straße|weg|gasse|platz|allee|ring|rue|via)\s*\d+/iu.test(l));if(si>=0){o.strasse=lines[si];used.add(si)}}
 // --- position (keywords) ---
 const POS2=/(leiter|leiterin|leitung|manager|managerin|berater|beraterin|verantwortliche?r?|assistent|assistentin|direktor|direktorin|ingenieur|spezialist|koordinator|referent|analyst|verkäufer|disponent|techniker|sachbearbeiter|mitarbeiter|inhaber|geschäftsführer|vertreter|betreuer|chef|chefin)(in)?\b/i;
 const POS=/\b(chief|ceo|cfo|cto|coo|cmo|founder|gründer|inhaber\w*|owner|geschäftsführer\w*|direktor\w*|director|head|leiter\w*|leitung|manager\w*|managerin|verkauf\w*|sales|marketing|einkauf\w*|buyer|category|brand|key account|account|consultant|berater\w*|partner\w*|assistent\w*|assistant|specialist|spezialist\w*|projekt\w*|project|ingenieur\w*|engineer|officer|präsident\w*|president|vice|vp|mitglied|senior|junior|team ?lead\w*|koordinator\w*|coordinator|verantwortlich\w*|referent\w*|analyst\w*|chef\w*)\b/i;
 // --- company ---
 const LEGAL=/\b(AG|GmbH|SA|Sàrl|S\.à r\.l\.|Ltd|Inc|KG|LLC|S\.A\.|SE|Group|Gruppe|Holding|Genossenschaft|Stiftung|Verein|& Co)\b/;
 const dk=domBase.replace(/[^a-z0-9]/g,'');
 const hasDk=l=>domBase&&!free&&dk.length>=3&&l.toLowerCase().replace(/[^a-z0-9]/g,'').includes(dk);
 let fi=lines.findIndex((l,i)=>!used.has(i)&&!/\d{3}/.test(l)&&hasDk(l)&&LEGAL.test(l));
 if(fi<0)fi=lines.findIndex((l,i)=>!used.has(i)&&LEGAL.test(l)&&!/\d{3}/.test(l)&&!/@/.test(l));
 if(fi<0)fi=lines.findIndex((l,i)=>!used.has(i)&&!/\d{3}/.test(l)&&hasDk(l));
 let pre='';
 if(fi>=0&&dk.length>=3){const ws=lines[fi].split(/\s+/),wi=ws.findIndex(w=>w.toLowerCase().replace(/[^a-z0-9]/g,'').includes(dk));if(wi>0){pre=ws.slice(0,wi).join(' ');lines[fi]=ws.slice(wi).join(' ');if(lines[fi+1]&&lines[fi+1].startsWith(pre+' '))lines[fi+1]=lines[fi+1].slice(pre.length+1)}}
 if(fi>=0){o.firma=lines[fi];used.add(fi);const nx=lines[fi+1],pv=lines[fi-1];
  if(nx&&!used.has(fi+1)&&!/\d|@/.test(nx)&&(/(\bund|&|-|,)$/i.test(o.firma)||LEGAL.test(nx)&&!LEGAL.test(o.firma))){o.firma+=' '+nx;used.add(fi+1)}
  else if(pv&&!used.has(fi-1)&&!/\d|@/.test(pv)&&(/(\bund|&|-)$/i.test(pv)||(hasDk(pv)&&!hasDk(o.firma)))){o.firma=pv+' '+o.firma;used.add(fi-1)}}
 // --- name ---
 const local=o.email?o.email.split('@')[0].toLowerCase().split(/[._-]/).filter(x=>x.length>1):[];
 const TT=/^((?:prof\.?|dr\.?(?:\s?(?:med|phil|iur|oec|rer\.?\s?nat|sc\.?\s?nat|h\.?\s?c)\.?)*|dipl\.?[\s-]?[\p{L}.-]*|lic\.?\s?(?:iur|oec|phil)?\.?|mag\.?|ing\.?)\s+)+/iu;
 const DEG=/^((?:MSc|BSc|MBA|EMBA|MAS|CAS|DAS|MA|BA|PhD|LL\.?M\.?|BBA|eidg\.?\s?dipl\.?[\p{L}\s.-]*|dipl\.?[\p{L}\s.-]*FH)[\s,]*)+$/iu;
 const NONAME=/^(asset|assets|management|wealth|bank|banque|privatbank|private|capital|group|gruppe|holding|invest|investment|investments|fund|funds|desk|service|services|client|clients|associate|solutions?|partners?|consulting|consult|finance|financial|research|real|estate|immobilien|insurance|versicherung\w*|zürich|zurich|zug|basel|bern|genève|geneva|lugano|luzern|london|switzerland|schweiz|suisse|kundendienst|verkauf|sales|marketing|team|office|family|international|limited|global|swiss|direktion|direction|ihr|your|the|and|und)$/i;
 const cleanName=h=>{let w=h.replace(/[:;|_~=•·]+/g,' ').trim().split(/\s+/);const PART=/^(von|van|de|da|di|du|del|della|der|den|dos|le|la|d['’]\p{L}+)$/iu,ok=x=>(/^[\p{Lu}][\p{L}'’-]+$/u.test(x)||/^[\p{Lu}]\.$/u.test(x)||/^[\p{Lu}][\p{L}'’-]+\.$/u.test(x))||PART.test(x);
  while(w.length&&!(/^[\p{Lu}]/u.test(w[0])&&ok(w[0])))w.shift();while(w.length&&(!ok(w.at(-1))||PART.test(w.at(-1))))w.pop();return w.join(' ')};
 const isName=l=>{const w=cleanName(l.replace(/,.*$/,'').replace(TT,'')).split(/\s+/);if(w.some(x=>NONAME.test(x)))return false;return w.length>=2&&w.length<=4&&!/\d|@/.test(l)&&!POS.test(l.replace(/,.*$/,''))&&!POS2.test(l.replace(/,.*$/,''))&&!LEGAL.test(l)&&w.every(x=>/^[\p{Lu}][\p{L}'’.-]*$/u.test(x)||/^(von|van|de|da|di|du|del|della|der|den|dos|le|la)$/i.test(x))&&/^[\p{Lu}]/u.test(w[0])};
 let ni=-1;
 const fold=s=>s.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').normalize('NFD').replace(/[̀-ͯ]/g,'');
 if(local.length)ni=lines.findIndex((l,i)=>{const h=l.replace(/,.*$/,'').trim(),w=h.split(/\s+/).length;return !used.has(i)&&!/\d|@/.test(h)&&w>=2&&w<=5&&!h.split(/\s+/).some(x=>NONAME.test(x))&&local.some(q=>q.length>=3&&fold(h).includes(fold(q)))});
 if(ni<0)ni=lines.findIndex((l,i)=>!used.has(i)&&isName(l));
 if(ni>=0){
  const head=lines[ni].replace(/,.*$/,'').trim(),tm=head.match(TT);
  let n=cleanName(head.replace(TT,''))||head.replace(TT,'').trim();
  const tit=[];if(tm)tit.push(tm[0].trim());
  n=n===n.toUpperCase()?cap(n):capWords(n);
  let p=n.split(/\s+/);
  if(local.length>=1&&p.length>2){const k=p.findIndex(x=>local.includes(fold(x).replace(/[^a-z]/g,'')));if(k>0)p=p.slice(k)}
  if(p.length===1&&local.length>=2){const f=fold(p[0]).replace(/[^a-z]/g,'');p=local.length&&f===local.at(-1)?[cap(local[0]),p[0]]:[p[0]===cap(local[0])||f===local[0]?p[0]:cap(local[0]),cap(local.at(-1))]}
  let cut=p.length-1;for(let k=1;k<p.length-1;k++)if(/^(von|van|de|da|di|du|del|della|der|den|dos|le|la|d['’]\p{L}+)$/iu.test(p[k])){cut=k;break}
  o.vorname=p.slice(0,cut).join(' ');o.nachname=p.slice(cut).join(' ');used.add(ni);
  const after=lines[ni].split(',').slice(1).map(s=>s.trim()).filter(Boolean);
  const sd=splitDeg(after.join(', ')),deg=sd.deg,rest=sd.rest;tit.push(...deg);
  const rest2=rest.filter(s=>(s.match(/\p{L}/gu)||[]).length>=4&&/\p{Lu}\p{Ll}{2,}|\p{Lu}{3,}/u.test(s)&&!/^[\p{Lu}][\p{Ll}]?[\p{Lu}l]{1,2}$/u.test(s));if(rest2.length)o.position=rest2.join(', ');
  if(tit.length)o.titel=tit.join(', ');
  // correct OCR spelling with the e-mail address (Hallet → Hasler), but keep umlauts (Bötschi = boetschi)
  for(const k of['nachname','vorname']){const v=o[k];if(!v||!local.length)continue;const fv=fold(v).replace(/[^a-z]/g,'');if(local.some(q=>q===fv||fv.includes(q)))continue;
   if(local.some(q=>q.includes(fv)||fv.includes(q)))continue;
   const best=local.filter(q=>q.length>=5).map(q=>[q,lev(fv,q)]).sort((x,y)=>x[1]-y[1])[0];
   if(best&&best[1]>0&&best[1]<=2){const q=best[0];o[k]=q.replace(/([aou])e/g,'$1')===fv?cap(q.replace(/ae/g,'ä').replace(/oe/g,'ö').replace(/ue/g,'ü')):cap(q)}}
  // double surname written together in the e-mail (gadolahug → Gadola Hug)
  {const ws=[o.vorname,o.nachname].join(' ').split(/\s+/);if(ws.length>=3&&local.some(q=>q===fold(ws.slice(-2).join('')))){o.nachname=ws.slice(-2).join(' ');o.vorname=ws.slice(0,-2).join(' ')}}
 }else if(local.length>=2){o.vorname=cap(local[0]);o.nachname=cap(local.at(-1))}
 // stand-alone title lines («CFA, CAIA», «lic. rer. pol.») go to Titel, never to Position
 lines.forEach((l,i)=>{if(!used.has(i)&&onlyDeg(l)){o.titel=[o.titel,splitDeg(l).deg.join(', ')].filter(Boolean).join(', ');used.add(i)}});
 // --- position ---
 const LABEL=/^(telefon|tel|phone|mobile?|mob|natel|e-?mail|fax|web|www|direkt|direct|office)\b/i;
 const isCo=l=>dk.length>=3&&fold(l).replace(/[^a-z0-9]/g,'').includes(dk);
 const realText=l=>(l.match(/\p{L}/gu)||[]).length>=5&&/\p{Lu}\p{Ll}{2,}|\p{Lu}{3,}/u.test(l);
 if(!o.position){let pi=lines.findIndex((l,i)=>!used.has(i)&&(POS.test(l)||POS2.test(l))&&!/@|\d{3}/.test(l)&&!LEGAL.test(l)&&!isCo(l)&&!LABEL.test(l));
  if(pi<0&&ni>=0&&lines[ni+1]&&!used.has(ni+1)&&!/\d/.test(lines[ni+1])&&realText(lines[ni+1])&&!isCo(lines[ni+1]))pi=ni+1;
  if(pi>=0){const parts=[lines[pi]];used.add(pi);
   for(let k=pi+1;k<=pi+2&&k<lines.length;k++){const nx=lines[k];if(used.has(k)||/\d|@/.test(nx)||LEGAL.test(nx)||isName(nx))break;
    if(LABEL.test(nx)||isCo(nx)||!realText(nx)||/(str\.?|strasse|straße|weg|gasse|platz)\b/i.test(nx))break;
    const prev=parts[parts.length-1];
    if(/(&|-|,|\bund|\band|\bof|\bfür)$/i.test(prev)||prev.split(/\s+/).length===1||(nx.split(/\s+/).length<=2&&!(POS.test(nx)||POS2.test(nx))))parts[parts.length-1]+=' '+nx;
    else if(POS.test(nx)||POS2.test(nx)||/^(mitglied|member|chairman|vice|senior|deputy|division|wealth|global|asset)/i.test(nx))parts.push(nx);else break;used.add(k)}
   o.position=parts.join(', ')}}
 if(o.position){let w=o.position.split(/\s+/);while(w.length>1&&(/^[\p{Ll}\W]{1,3}$/u.test(w.at(-1))||LABEL.test(w.at(-1))||(dk&&fold(w.at(-1)).replace(/[^a-z]/g,'')===dk)))w.pop();o.position=w.join(' ')}
 if(o.position){const sd=splitDeg(o.position);if(sd.deg.length){o.titel=[o.titel,...sd.deg].filter(Boolean).join(', ');o.position=sd.rest.join(', ')}o.position=o.position===o.position.toUpperCase()?cap(o.position):o.position}
 if(central)o.notiz='Zentrale: '+central;
 // --- company fallback ---
 if(!o.firma){
  if(domBase&&!free)o.firma=dk.length<=4?domBase.toUpperCase():cap(domBase);
  else{const r=lines.findIndex((l,i)=>!used.has(i)&&!/\d/.test(l)&&l.length>2);if(r>=0)o.firma=lines[r]}
 }
 if(o.strasse){
  const m=o.strasse.match(/^(.*?\b(?:AG|GmbH|SA|Ltd\.?|S\.A\.))\s*[,«»·|-]\s*(.+)$/u);
  if(m&&/\d/.test(m[2])){if(!o.firma||!LEGAL.test(o.firma)||m[1].length>o.firma.length)o.firma=m[1];o.strasse=m[2]}
  o.strasse=o.strasse.replace(/\s+[-–]\s+/g,', ').replace(/\bPO\.\s?Box/gi,'P.O. Box').replace(/[\s,;+«»·-]+$/,'').replace(/^[\s,;+«»·-]+/,'').trim();
 }
 if(o.firma){const nm=[o.vorname,o.nachname].filter(Boolean).join(' ');if(nm.length>4&&o.firma.includes(nm))o.firma=o.firma.replace(nm,'').replace(/[\s,;-]+$/,'').replace(/^[\s,;-]+/,'').trim();
  if(dk.length>=3){const ws=o.firma.split(/\s+/),k=ws.findIndex(w=>w.toLowerCase().replace(/[^a-z0-9]/g,'').includes(dk));if(k>0){const pre=new Set(ws.slice(0,k));o.firma=ws.slice(k).filter(w=>!pre.has(w)).join(' ')}}
  o.firma=o.firma.replace(/["“”«»]+/g,'').replace(/\s+[^\p{L}\d&+().]+$/u,'').trim();
  if(o.firma===o.firma.toUpperCase()&&o.firma.split(/\s+/).length>=3)o.firma=capWords(o.firma)}
 for(const k in o)if(typeof o[k]==='string')o[k]=o[k].trim();
 return o;
}

/* ---------- find the card in the photo and cut it out ---------- */
function loadImg(file){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);res(im)};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('Bild konnte nicht gelesen werden'))};im.src=u})}
function findCard(im){
 const W=im.naturalWidth,H=im.naturalHeight,s=Math.min(1,500/Math.max(W,H)),w=Math.round(W*s),h=Math.round(H*s);
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;const x=cv.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0,w,h);
 const px=x.getImageData(0,0,w,h).data,n=w*h,g=new Uint8Array(n),sat=new Uint8Array(n);
 for(let i=0;i<n;i++){const r=px[i*4],gg=px[i*4+1],b=px[i*4+2],mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);g[i]=(r*.299+gg*.587+b*.114)|0;sat[i]=mx-mn}
 // card = bright and low-saturation (white/grey paper); try a few thresholds, keep the best rectangle-like blob
 const sorted=Array.from(g).sort((a,b)=>a-b);
 let best=null;
 for(const q of [.5,.6,.7,.8,.9]){
  const th=sorted[Math.floor(n*q)];if(th<90)continue;
  const m=new Uint8Array(n);for(let i=0;i<n;i++)m[i]=g[i]>=th&&sat[i]<70?1:0;
  const lab=new Int32Array(n),stack=new Int32Array(n);let id=0;
  for(let i=0;i<n;i++){if(!m[i]||lab[i])continue;id++;let sp=0,cnt=0,x0=w,y0=h,x1=0,y1=0;stack[sp++]=i;lab[i]=id;
   while(sp){const p=stack[--sp],px_=p%w,py=(p/w)|0;cnt++;if(px_<x0)x0=px_;if(px_>x1)x1=px_;if(py<y0)y0=py;if(py>y1)y1=py;
    for(const q2 of [p-1,p+1,p-w,p+w]){if(q2<0||q2>=n||lab[q2]||!m[q2])continue;if((q2===p-1&&px_===0)||(q2===p+1&&px_===w-1))continue;lab[q2]=id;stack[sp++]=q2}}
   const bw=x1-x0+1,bh=y1-y0+1,area=bw*bh,fill=cnt/area,ar=Math.max(bw,bh)/Math.min(bw,bh);
   if(area<n*.03||area>n*.97||fill<.6||ar>3)continue;
   const sc=cnt*fill;if(!best||sc>best.sc)best={sc,x0,y0,x1,y1};
  }
 }
 if(!best)return null;
 const mx=Math.round((best.x1-best.x0)*.03),my=Math.round((best.y1-best.y0)*.03);
 return{x:Math.max(0,(best.x0-mx)/s),y:Math.max(0,(best.y0-my)/s),w:Math.min(W,(best.x1+mx+1)/s)-Math.max(0,(best.x0-mx)/s),h:Math.min(H,(best.y1+my+1)/s)-Math.max(0,(best.y0-my)/s)};
}
// returns {photo: cropped colour JPEG, gray: canvas for OCR, bw: adaptive black/white canvas for OCR}
async function cardImages(file){
 const im=await loadImg(file),W=im.naturalWidth,H=im.naturalHeight;
 const r=findCard(im)||{x:0,y:0,w:W,h:H};
 const target=2400,s=Math.min(4,target/Math.max(r.w,r.h));
 const cw=Math.round(r.w*s),ch=Math.round(r.h*s);
 const c=document.createElement('canvas');c.width=cw;c.height=ch;const x=c.getContext('2d',{willReadFrequently:true});
 x.imageSmoothingQuality='high';x.drawImage(im,r.x,r.y,r.w,r.h,0,0,cw,ch);
 const photo=await new Promise(res=>{const t=document.createElement('canvas'),k=Math.min(1,1000/Math.max(cw,ch));t.width=Math.round(cw*k);t.height=Math.round(ch*k);t.getContext('2d').drawImage(c,0,0,t.width,t.height);t.toBlob(res,'image/jpeg',.8)});
 const d=x.getImageData(0,0,cw,ch),p=d.data,n=cw*ch,g=new Float32Array(n);
 for(let i=0;i<n;i++)g[i]=p[i*4]*.299+p[i*4+1]*.587+p[i*4+2]*.114;
 // grayscale with contrast stretch (1st..99th percentile)
 const hist=new Uint32Array(256);for(let i=0;i<n;i++)hist[g[i]|0]++;
 let lo=0,hi=255,acc=0;for(let i=0;i<256;i++){acc+=hist[i];if(acc>n*.01){lo=i;break}}acc=0;for(let i=255;i>=0;i--){acc+=hist[i];if(acc>n*.01){hi=i;break}}
 const k=255/Math.max(1,hi-lo);
 const gc=document.createElement('canvas');gc.width=cw;gc.height=ch;const gd=new ImageData(cw,ch);
 for(let i=0;i<n;i++){const v=Math.max(0,Math.min(255,(g[i]-lo)*k));gd.data[i*4]=gd.data[i*4+1]=gd.data[i*4+2]=v;gd.data[i*4+3]=255}
 gc.getContext('2d').putImageData(gd,0,0);
 // adaptive threshold (local mean, Bradley) – copes with shadows across the card
 const I=new Float64Array((cw+1)*(ch+1));
 for(let y=0;y<ch;y++){let row=0;for(let xx=0;xx<cw;xx++){row+=g[y*cw+xx];I[(y+1)*(cw+1)+xx+1]=I[y*(cw+1)+xx+1]+row}}
 const R=Math.max(8,Math.round(Math.max(cw,ch)/40)),bd=new ImageData(cw,ch);let dark=0;
 for(let y=0;y<ch;y++)for(let xx=0;xx<cw;xx++){
  const x0=Math.max(0,xx-R),x1=Math.min(cw-1,xx+R),y0=Math.max(0,y-R),y1=Math.min(ch-1,y+R),cnt=(x1-x0+1)*(y1-y0+1);
  const sum=I[(y1+1)*(cw+1)+x1+1]-I[y0*(cw+1)+x1+1]-I[(y1+1)*(cw+1)+x0]+I[y0*(cw+1)+x0];
  const v=g[y*cw+xx]*cnt<sum*.85?0:255;if(!v)dark++;const j=(y*cw+xx)*4;bd.data[j]=bd.data[j+1]=bd.data[j+2]=v;bd.data[j+3]=255}
 if(dark>n/2)for(let i=0;i<n;i++){const j=i*4;bd.data[j]=bd.data[j+1]=bd.data[j+2]=255-bd.data[j]}
 const bc=document.createElement('canvas');bc.width=cw;bc.height=ch;bc.getContext('2d').putImageData(bd,0,0);
 return{photo,gray:gc,bw:bc,cropped:r.w<W*.95||r.h<H*.95};
}

/* ---------- OCR (Tesseract, runs on the iPhone) ---------- */
function loadScript(u){return new Promise((res,rej)=>{if(window.Tesseract)return res();const s=document.createElement('script');s.src=u;s.onload=res;s.onerror=()=>rej(new Error('Texterkennung konnte nicht geladen werden'));document.head.append(s)})}
async function getOcr(){
 if(ocr)return ocr;
 await loadScript(TJS+'tesseract.min.js');
 ocr=await Tesseract.createWorker(['deu','eng','fra'],1,{workerPath:TJS+'worker.min.js',corePath:TCORE,logger:m=>{if(m.status&&m.status.includes('load'))status('Texterkennung wird vorbereitet … '+Math.round((m.progress||0)*100)+' %');else if(m.status==='recognizing text')status('Karte wird gelesen … '+Math.round((m.progress||0)*100)+' %')}});
 try{await ocr.setParameters({preserve_interword_spaces:'1',user_defined_dpi:'300'})}catch(e){}
 return ocr;
}

function unesc(v){return v.replace(/\\n/gi,'\n').replace(/\\([,;:\\])/g,'$1').trim()}
function parseVcard(t){
 const o={},lines=t.replace(/\r\n[ \t]/g,'').replace(/\n[ \t]/g,'').split(/\r?\n/);
 for(const l of lines){const i=l.indexOf(':');if(i<0)continue;const head=l.slice(0,i),val=l.slice(i+1),[k,...ps]=head.split(';'),K=k.toUpperCase().replace(/^ITEM\d+\./,''),P=ps.join(';').toUpperCase();
  const parts=val.split(/(?<!\\);/).map(unesc);
  if(K==='N'){o.nachname=parts[0]||'';o.vorname=[parts[1],parts[2]].filter(Boolean).join(' ');if(parts[3])o.titel=parts[3];if(parts[4])o.titel=[o.titel,parts[4]].filter(Boolean).join(', ')}
  else if(K==='FN'&&!o.vorname&&!o.nachname){const p=unesc(val).split(/\s+/);o.vorname=p.slice(0,-1).join(' ');o.nachname=p.at(-1)}
  else if(K==='ORG')o.firma=parts.filter(Boolean).join(', ');
  else if(K==='TITLE'||K==='ROLE')o.position=o.position||unesc(val);
  else if(K==='EMAIL')o.email=o.email||unesc(val);
  else if(K==='TEL'){const v=unesc(val).replace(/^tel:/i,'');if(/CELL|MOBILE|IPHONE/.test(P))o.mobil=o.mobil||v;else if(!/FAX/.test(P))o.telefon=o.telefon||v}
  else if(K==='URL'||K==='X-SOCIALPROFILE'){const v=unesc(val);if(/linkedin\.com/i.test(v))o.linkedin=v;else o.website=o.website||v}
  else if(K==='ADR'){o.strasse=parts[2]||'';o.ort=parts[3]||'';o.plz=parts[5]||''}
  else if(K==='NOTE')o.notiz=unesc(val);}
 return o;
}
function parseMecard(t){
 const o={},body=t.replace(/^MECARD:/i,''),re=/([A-Z\-]+):((?:\\.|[^;])*);/gi;let m;
 while((m=re.exec(body))){const k=m[1].toUpperCase(),v=unesc(m[2]);
  if(k==='N'){const [ln,fn]=v.split(',');o.nachname=(ln||'').trim();o.vorname=(fn||'').trim()}
  else if(k==='TEL')(/^(\+41|0041|0)7[5-9]/.test(v.replace(/\s/g,''))&&!o.mobil)?o.mobil=v:o.telefon=o.telefon||v;
  else if(k==='EMAIL')o.email=v;else if(k==='URL')/linkedin/i.test(v)?o.linkedin=v:o.website=v;else if(k==='ORG')o.firma=v;else if(k==='TITLE')o.position=v;else if(k==='NOTE')o.notiz=v;
  else if(k==='ADR'){const p=v.split(',');o.strasse=(p[2]||'').trim();o.ort=(p[3]||'').trim();o.plz=(p[5]||'').trim()}}
 return o;
}
const MAP=[['','Zuordnen …'],['name','Name (ganz)'],['titel','Titel'],['vorname','Vorname'],['nachname','Nachname'],['firma','Firma'],['position','Position'],['email','E-Mail'],['telefon','Telefon'],['mobil','Mobile'],['website','Website'],['strasse','Strasse'],['plzort','PLZ + Ort'],['linkedin','LinkedIn'],['notiz','Zu Notizen']];

/* ================= state & settings ================= */
let cards=[],cur=null,editingId=null,pend={front:null,back:null},texts={front:'',back:'',raw:''},dupOk=false;
let filt={firma:'',ort:'',date:'',sort:'az',tags:new Set()};
const urls=new Map();
const SKEY='vk_settings_v1',MEKEY='vk_me_v1';
let S={fs:0,hidden:[],remind:true,lastBackup:0,firstUse:Date.now()};
try{Object.assign(S,JSON.parse(localStorage.getItem(SKEY)||'{}'))}catch(e){}
const saveS=()=>{try{localStorage.setItem(SKEY,JSON.stringify(S))}catch(e){}};
let ME=null;try{ME=JSON.parse(localStorage.getItem(MEKEY)||'null')}catch(e){}
const saveMe=()=>{try{localStorage.setItem(MEKEY,JSON.stringify(ME))}catch(e){}};

const fmtD=t=>t?new Date(t).toLocaleDateString('de-CH',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
const name=c=>[c.vorname,c.nachname].filter(Boolean).join(' ')||c.firma||'Ohne Namen';
const fullName=c=>(c.vorname||c.nachname)?[c.titel,c.vorname,c.nachname].filter(Boolean).join(' '):name(c);
const ini=c=>{const a=(c.vorname||'')[0]||'',b=(c.nachname||'')[0]||'';return((a+b)||(c.firma||'?').slice(0,2)).toUpperCase()};
const tagsOf=c=>String(c.tags||'').split(',').map(s=>s.trim()).filter(Boolean);
const key=c=>(filt.sort==='firma'?(c.firma||c.nachname||c.vorname):(c.nachname||c.vorname||c.firma)||'').trim();
const href=u=>{u=String(u||'').trim();if(!u)return'';if(!/^https?:\/\//i.test(u))u='https://'+u.replace(/^\/+/,'');return/^https:\/\/[^\s<>"']+$/i.test(u)||/^http:\/\/[^\s<>"']+$/i.test(u)?u:''};
const telHref=v=>v?'tel:'+v.replace(/[^\d+]/g,''):'';
const shown=f=>!S.hidden.includes(f);
function blobUrl(c,side){const k=c.id+side,b=side==='b'?c.photoBack:c.photo;if(!(b instanceof Blob))return side==='f'&&typeof c.photoData==='string'&&c.photoData.startsWith('data:image/')?c.photoData:'';if(!urls.has(k))urls.set(k,URL.createObjectURL(b));return urls.get(k)}
function dropUrls(id){for(const s of['f','b']){const k=id+s;if(urls.has(k)){URL.revokeObjectURL(urls.get(k));urls.delete(k)}}}

/* ================= storage (IndexedDB on this device) ================= */
const idb=new Promise((res,rej)=>{const r=indexedDB.open('visitenkarten',1);r.onupgradeneeded=()=>r.result.createObjectStore('cards',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function tx(mode,fn){const d=await idb;return new Promise((res,rej)=>{const t=d.transaction('cards',mode),r=fn(t.objectStore('cards'));t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error)})}
async function load(){try{cards=await tx('readonly',s=>s.getAll())||[]}catch(e){cards=[];status('Speicher nicht verfügbar.')}render();usage()}
async function saveCard(c){await tx('readwrite',s=>s.put(c));const i=cards.findIndex(x=>x.id===c.id);i<0?cards.push(c):cards[i]=c;dropUrls(c.id);render()}
async function removeCard(c){await tx('readwrite',s=>s.delete(c.id));cards=cards.filter(x=>x.id!==c.id);dropUrls(c.id);render()}
async function usage(){try{const e=await navigator.storage.estimate();$('#usage').textContent=cards.length+' Kontakte · belegt ca. '+(e.usage/1048576).toFixed(1)+' MB'}catch(e){$('#usage').textContent=cards.length+' Kontakte'}}

/* ================= images ================= */
function shrink(file,max,q){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*s);cv.height=Math.round(im.naturalHeight*s);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);URL.revokeObjectURL(u);cv.toBlob(b=>b?res(b):rej(new Error('Bild')),'image/jpeg',q)};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('Bild konnte nicht gelesen werden'))};im.src=u})}
const toData=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
const fromData=async d=>(await fetch(d)).blob();

/* ================= tabs ================= */
function showPage(id){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('on',p.id===id));document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.p===id));window.scrollTo(0,0);if(id==='pMe')renderMe();if(id==='pSet')renderSet()}
document.querySelector('.tabs').onclick=e=>{const b=e.target.closest('button');if(b)showPage(b.dataset.p)};

/* ================= list ================= */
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
const STAR='<svg class="star" viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>';
const rowHtml=c=>'<button class="row" data-id="'+esc(c.id)+'"><span class="av">'+esc(ini(c))+'</span><span class="ri"><b>'+esc(fullName(c))+'</b><span>'+esc([c.firma,c.ort].filter(Boolean).join(' · ')||c.email||'')+'</span></span>'+(c.fav?STAR:'')+'</button>';
function render(){
 const uniq=f=>[...new Set(cards.map(c=>c[f]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
 opts($('#fFirma'),uniq('firma'),filt.firma,'Alle Firmen');opts($('#fOrt'),uniq('ort'),filt.ort,'Alle Orte');
 const tags=[...new Set(cards.flatMap(tagsOf))].sort((a,b)=>a.localeCompare(b,'de'));
 $('#tagChips').innerHTML=tags.length?tags.map(t=>'<button type="button" class="chip'+(filt.tags.has(t)?' on':'')+'" data-t="'+esc(t)+'">'+esc(t)+'</button>').join(''):'<span class="hint">Noch keine Tags vergeben.</span>';
 const n=(filt.firma?1:0)+(filt.ort?1:0)+(filt.date?1:0)+filt.tags.size;$('#fcount').textContent=n||'';
 $('#count').textContent=cards.length?cards.length+(cards.length===1?' Kontakt':' Kontakte'):'Karte scannen, prüfen, speichern.';
 // backup reminder
 const days=Math.floor((Date.now()-(S.lastBackup||S.firstUse))/864e5);
 const rm=S.remind&&cards.length>0&&days>=30;$('#remind').classList.toggle('on',rm);
 if(rm)$('#remindTxt').textContent=S.lastBackup?'Letztes Backup vor '+days+' Tagen.':'Noch kein Backup gemacht.';
 const r=filtered();
 if(!cards.length){$('#list').innerHTML='<div class="empty"><b>Noch keine Karten</b>Tippe oben auf «Karte scannen» und fotografiere die erste Visitenkarte.</div>';return}
 if(!r.length){$('#list').innerHTML='<div class="empty"><b>Keine Treffer</b>Suche oder Filter anpassen.</div>';return}
 let h='';
 const favs=r.filter(c=>c.fav);
 if(favs.length&&!$('#q').value.trim())h+='<div class="sec">'+STAR+'Favoriten</div><div class="box">'+favs.map(rowHtml).join('')+'</div>';
 if(filt.sort==='new'){h+='<div class="sec">Neueste</div><div class="box">'+r.map(rowHtml).join('')+'</div>'}
 else{const g=new Map();for(const c of r){const L=(key(c)[0]||'#').toUpperCase().normalize('NFD')[0],LL=/[A-Z]/.test(L)?L:'#';if(!g.has(LL))g.set(LL,[]);g.get(LL).push(c)}
  for(const [L,list] of g)h+='<div class="sec">'+L+'</div><div class="box">'+list.map(rowHtml).join('')+'</div>'}
 $('#list').innerHTML=h;
 if(view==='map')drawMap(false);
}

/* ================= edit sheet ================= */
function applyFieldVis(){document.querySelectorAll('#eForm label[data-f]').forEach(l=>{const f=l.dataset.f;l.classList.toggle('off',f!=='firma'&&!shown(f))})}
function liHref(){const f=$('#eForm');const k=[f.vorname.value,f.nachname.value,f.firma.value].filter(Boolean).join(' ');$('#liSearch').href=k?'https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent(k):'https://www.linkedin.com/'}
function fill(o,onlyEmpty){const f=$('#eForm');for(const k of F){const v=o[k];if(v==null||v==='')continue;if(onlyEmpty&&f[k].value.trim())continue;f[k].value=v}liHref();if(typeof liveDup==='function')liveDup()}
function phRender(){
 const set=(el,blob,url,label)=>{const src=blob?URL.createObjectURL(blob):url;el.innerHTML=src?'<img alt="" src="'+esc(src)+'"><small>'+label+'</small>':label+'<br>scannen'};
 const c=cur||{};
 set($('#phFront'),pend.front,pend.front?'':(c.id?blobUrl(c,'f'):''),'Vorderseite');
 set($('#phBack'),pend.back,pend.back?'':(c.id?blobUrl(c,'b'):''),'Rückseite');
}
function openEdit(c,{mode='card',ocrOpen=false}={}){
 editMode=mode;dupOk=false;$('#dup').classList.remove('on');
 cur=c?{...c}:{id:'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),createdAt:Date.now()};
 editingId=c&&mode==='card'&&cards.some(x=>x.id===c.id)?c.id:null;
 const f=$('#eForm');f.reset();fill(cur);
 $('#pasteTxt').value=[texts.front,texts.back].filter(Boolean).join('\n\n');$('#lineMap').innerHTML='';
 if($('#pasteTxt').value)lineMap();
 $('#ocrBox').open=ocrOpen;
 $('#eT').textContent=mode==='me'?'Meine Karte':editingId?'Bearbeiten':'Neuer Kontakt';
 $('#eDate').textContent=mode==='me'?'Diese Angaben stehen auf deiner Karte und im QR-Code.':'Abgelegt am '+fmtD(cur.createdAt);
 $('#phBox').style.display=mode==='me'?'none':'';
 applyFieldVis();
 if(mode==='me')document.querySelectorAll('#eForm label.off').forEach(l=>l.classList.remove('off'));
 phRender();
 $('#view').classList.remove('on');$('#edit').classList.add('on');$('#edit').scrollTop=0;
}
let editMode='card';
function closeEdit(){$('#edit').classList.remove('on');pend={front:null,back:null};texts={front:'',back:'',raw:''};cur=null;editingId=null}
function readForm(){const f=$('#eForm'),o={};for(const k of F)o[k]=f[k].value.trim();if(o.linkedin)o.linkedin=href(o.linkedin);if(o.website&&!/^https?:\/\//i.test(o.website))o.website='https://'+o.website;return o}
const digits=v=>String(v||'').replace(/\D/g,'').slice(-9);
const foldN=s=>String(s||'').toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z]/g,'');
const levN=(x,y)=>{const m=x.length,n=y.length;if(Math.abs(m-n)>2)return 9;const d=Array.from({length:m+1},(_,i)=>[i]);for(let j=1;j<=n;j++)d[0][j]=j;for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(x[i-1]===y[j-1]?0:1));return d[m][n]};
const near=(a,b)=>{a=foldN(a);b=foldN(b);if(!a||!b)return false;if(a===b)return true;return Math.min(a.length,b.length)>=4&&levN(a,b)<=(Math.min(a.length,b.length)>=7?2:1)};
// returns the best matching existing contact and why it matches
function findDup(o){
 let best=null;
 for(const c of cards){if(cur&&c.id===cur.id)continue;let why='';
  if(o.email&&c.email&&o.email.toLowerCase()===c.email.toLowerCase())why='gleiche E-Mail';
  else if(digits(o.mobil).length===9&&[c.mobil,c.telefon].some(x=>digits(x)===digits(o.mobil)))why='gleiche Handynummer';
  else if(o.nachname&&c.nachname&&near(o.nachname,c.nachname)&&(near(o.vorname,c.vorname)||(foldN(o.vorname)[0]&&foldN(o.vorname)[0]===foldN(c.vorname)[0])))why=foldN(o.nachname)===foldN(c.nachname)&&foldN(o.vorname)===foldN(c.vorname)?'gleicher Name':'ähnlicher Name';
  else if(digits(o.telefon).length===9&&digits(o.telefon)===digits(c.telefon)&&o.nachname&&near(o.nachname,c.nachname))why='gleiche Telefonnummer';
  if(why&&(!best||why.startsWith('gleich')))best={c,why};
 }
 return best;
}
function showDup(d){
 if(!d){$('#dup').classList.remove('on');return}
 $('#dupTxt').textContent='Schon gespeichert ('+d.why+'): '+fullName(d.c)+(d.c.firma?' · '+d.c.firma:'');
 $('#dup').dataset.id=d.c.id;$('#dup').classList.add('on');
}
let dupTimer=0;
function liveDup(){clearTimeout(dupTimer);dupTimer=setTimeout(()=>{if(editMode!=='card'||editingId||dupOk)return;const o=readForm();showDup(findDup(o))},350)}
async function doSave(){
 const o=readForm();
 if(editMode==='me'){ME={...o};saveMe();closeEdit();renderMe();status('Meine Karte gespeichert.');return}
 Object.assign(cur,o);
 if(!F.some(k=>cur[k])&&!pend.front&&!pend.back){status('Bitte mindestens ein Feld ausfüllen.');return}
 if(!editingId&&!dupOk){const d=findDup(o);if(d){showDup(d);$('#edit').scrollTop=0;status('Bitte wählen: ergänzen oder trotzdem neu.');return}}
 $('#eSave').disabled=true;
 try{
  if(pend.front)cur.photo=pend.front.size>450000?await shrink(pend.front,1100,.78):pend.front,delete cur.photoData;
  if(pend.back)cur.photoBack=pend.back.size>450000?await shrink(pend.back,1100,.78):pend.back;
  cur.updatedAt=Date.now();
  const saved=cur;await saveCard(saved);setTimeout(geoQueue,500);status('Gespeichert: '+fullName(saved));closeEdit();
 }catch(e){status('Speichern fehlgeschlagen: '+(e.message||e))}
 $('#eSave').disabled=false;
}
async function mergeDup(){
 const d=cards.find(x=>x.id===$('#dup').dataset.id);if(!d)return;
 const o=readForm(),m={...d};
 for(const k of F){if(!o[k])continue;if(!m[k])m[k]=o[k];else if(k==='notiz'&&!m.notiz.includes(o.notiz))m.notiz+='\n'+o.notiz;else if(k==='tags'){m.tags=[...new Set([...tagsOf(m),...tagsOf(o)])].join(', ')}}
 if(pend.front&&!(m.photo instanceof Blob))m.photo=pend.front.size>450000?await shrink(pend.front,1100,.78):pend.front;
 if(pend.back&&!(m.photoBack instanceof Blob))m.photoBack=pend.back.size>450000?await shrink(pend.back,1100,.78):pend.back;
 m.updatedAt=Date.now();await saveCard(m);closeEdit();openView(m.id);status('Bestehender Kontakt ergänzt.');
}

/* ---------- assign recognised lines to fields ---------- */
function lineMap(){
 const ls=$('#pasteTxt').value.split('\n').map(s=>s.trim()).filter(Boolean);
 $('#lineMap').innerHTML=ls.length?'<p class="hint">Falsch zugeordnet? Zeile einem Feld zuweisen:</p>'+ls.map((l,i)=>'<div class="lm"><span>'+esc(l)+'</span><select data-i="'+i+'" aria-label="Feld für Zeile">'+MAP.map(m=>'<option value="'+m[0]+'">'+m[1]+'</option>').join('')+'</select></div>').join(''):'';
 $('#lineMap').onchange=e=>{const s=e.target;if(s.tagName!=='SELECT'||!s.value)return;const l=ls[+s.dataset.i],f=$('#eForm');
  if(s.value==='name'){const re=/^((?:prof\.?|dr\.?|dipl\.?\S*|lic\.?|mag\.?)\s+)+/i,tm=l.match(re);const n=l.replace(re,'').trim().split(/\s+/);if(tm)f.titel.value=tm[0].trim();f.vorname.value=n.slice(0,-1).join(' ');f.nachname.value=n.at(-1)||''}
  else if(s.value==='plzort'){const r=l.match(/(\d{4,5})\s+(.+)/);if(r){f.plz.value=r[1];f.ort.value=r[2].trim()}else f.ort.value=l}
  else if(s.value==='notiz')f.notiz.value=[f.notiz.value,l].filter(Boolean).join('\n');
  else f[s.value].value=l;
  const lab=f[s.value==='name'?'vorname':s.value==='plzort'?'ort':s.value];if(lab)lab.closest('label').classList.remove('off');
  liHref();s.closest('.lm').classList.add('done')};
}

/* ================= detail view ================= */
const IC={
 tel:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2z"/></svg>',
 mob:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>',
 mail:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="4.5" width="19" height="15" rx="2"/><path d="m3 6 9 7 9-7"/></svg>',
 web:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5S9.4 5.3 12 2.5z"/></svg>',
 map:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
 li:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3zM9.5 9.5h3.8v1.6h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.2c0-1.3 0-2.9-1.8-2.9s-2 1.4-2 2.8V21h-4z"/></svg>',
 card:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6 15h4"/></svg>',
 chev:'<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m9 6 6 6-6 6"/></svg>',
 note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4h16v12l-4 4H4z"/><path d="M8 9h8M8 13h5"/></svg>',
 cal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
 person:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.3-4 4.4-6 8-6s6.7 2 8 6"/></svg>',
 star:'<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>',
 star0:'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>'
};
const PIN='<span class="map"><svg viewBox="0 0 24 24" fill="#14274a"><path d="M12 22s-7-6.4-7-12a7 7 0 0 1 14 0c0 5.6-7 12-7 12z"/><circle cx="12" cy="10" r="2.6" fill="#e6c97f"/></svg></span>';
const kv=(icon,label,val,link,ext)=>val?(link?'<a class="kv" href="'+esc(link)+'"'+(ext?' target="_blank" rel="noopener"':'')+'>':'<div class="kv">')+(icon||'')+'<div><small>'+label+'</small><span>'+esc(val)+'</span></div>'+(link?'</a>':'</div>'):'';
const grp=h=>h?'<div class="box">'+h+'</div>':'';
function openMaps(c){
 const q=encodeURIComponent(addrQ(c)),g=c.geo&&c.geo.lat!=null?c.geo:null;
 $('#msAddr').textContent=addrQ(c);
 $('#msGoogle').href='https://www.google.com/maps/search/?api=1&query='+q;
 $('#msApple').href='https://maps.apple.com/?q='+q;
 $('#msWaze').href=g?'https://waze.com/ul?ll='+g.lat+','+g.lon+'&navigate=yes':'https://waze.com/ul?q='+q+'&navigate=yes';
 $('#msheet').classList.add('on');
}
const mapsHref=c=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([c.strasse,[c.plz,c.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '));
function openView(id){
 const c=cards.find(x=>x.id===id);if(!c)return;cur=c;
 const web=href(c.website),li=href(c.linkedin),fr=blobUrl(c,'f'),bk=blobUrl(c,'b'),ts=tagsOf(c),addr=[c.strasse,[c.plz,c.ort].filter(Boolean).join(' ')].filter(Boolean).join('\n');
 const sub=[c.position,c.firma].filter(Boolean).join(' bei ');
 const callN=c.mobil||c.telefon;
 let h='<div class="hero"><div class="bigav">'+esc(ini(c))+'</div><h3 id="vName">'+esc(fullName(c))+'</h3>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>';
 if(fr||bk)h+='<button class="pill" id="pPhoto" aria-expanded="false">'+IC.card+'Visitenkarte'+IC.chev+'</button><div class="photo" id="photoBox"><img id="phImg" alt="Foto der Visitenkarte" src="'+esc(fr||bk)+'">'+(fr&&bk?'<div class="flip"><button class="on" data-s="'+esc(fr)+'">Vorderseite</button><button data-s="'+esc(bk)+'">Rückseite</button></div>':'')+'</div>';
 h+='<div class="quick">'+(callN?'<a class="qb" href="'+esc(telHref(callN))+'"><i>'+IC.tel+'</i>Anrufen</a>':'')+(c.email?'<a class="qb" href="mailto:'+esc(c.email)+'"><i>'+IC.mail+'</i>E-Mail</a>':'')+(web?'<a class="qb" href="'+esc(web)+'" target="_blank" rel="noopener"><i>'+IC.web+'</i>Website</a>':'')+(addr?'<button class="qb maps" style="border:0;background:none"><i>'+IC.map+'</i>Maps</button>':'')+'</div>';
 h+=grp(kv('','Titel',c.titel)+kv('','Position',c.position)+kv('','Organisation',c.firma));
 h+=grp(kv(IC.tel,'Telefon',c.telefon,telHref(c.telefon))+kv(IC.mob,'Mobile',c.mobil,telHref(c.mobil))+kv(IC.mail,'E-Mail',c.email,c.email?'mailto:'+c.email:'')+kv(IC.web,'Website',c.website?c.website.replace(/^https?:\/\//,''):'',web,1)+kv(IC.li,'LinkedIn',li?'Profil öffnen':'',li,1));
 if(addr)h+='<div class="box"><a class="kv maps" href="#">'+PIN+'<div><small>Adresse</small><span>'+esc(addr)+'</span></div>'+IC.chev+'</a></div>';
 h+=grp((ts.length?'<div class="kv">'+IC.note+'<div><small>Tags</small><div class="tgs">'+ts.map(t=>'<em>'+esc(t)+'</em>').join('')+'</div></div></div>':'')+kv(IC.note,'Notizen',c.notiz)+kv(IC.cal,'Abgelegt',fmtD(c.createdAt)));
 h+='<div class="dacts">'+(li?'':'<a class="btn lin" target="_blank" rel="noopener" href="https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent([c.vorname,c.nachname,c.firma].filter(Boolean).join(' '))+'">Auf LinkedIn suchen</a>')+'<button class="btn gold" id="vAdd">'+IC.person+'Ins Adressbuch</button><button class="btn" id="vShare">Kontakt teilen</button><button class="btn" id="vCopy">Daten kopieren</button><button class="btn del" id="vDel">Kontakt löschen</button></div>'+
  '<div id="confirm"><b>Kontakt wirklich löschen?</b><span class="hint">Das kann nicht rückgängig gemacht werden.</span><div class="dacts"><button class="btn del" id="vDelYes">Ja, löschen</button><button class="btn" id="vDelNo">Abbrechen</button></div></div>';
 $('#vBody').innerHTML=h;
 $('#vFav').innerHTML=c.fav?IC.star:IC.star0;$('#vFav').setAttribute('aria-pressed',!!c.fav);
 const pp=$('#pPhoto');if(pp)pp.onclick=()=>{const o=$('#photoBox').classList.toggle('on');pp.setAttribute('aria-expanded',o)};
 const fl=document.querySelector('.flip');if(fl)fl.onclick=e=>{const b=e.target.closest('button');if(!b)return;$('#phImg').src=b.dataset.s;fl.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b))};
 document.querySelectorAll('#vBody .maps').forEach(el=>el.onclick=e=>{e.preventDefault();openMaps(c)});
 $('#vAdd').onclick=()=>toContacts(c);
 $('#vShare').onclick=()=>shareFile(fileName(c)+'.vcf',vcard(c),'text/vcard');
 $('#vCopy').onclick=async()=>{try{await navigator.clipboard.writeText(plain(c));status('Kopiert.')}catch(e){status('Kopieren nicht möglich.')}};
 $('#vDel').onclick=()=>{$('#confirm').classList.add('on');$('#confirm').scrollIntoView({block:'center'})};
 $('#vDelNo').onclick=()=>$('#confirm').classList.remove('on');
 $('#vDelYes').onclick=async()=>{try{await removeCard(c);$('#view').classList.remove('on');status('Gelöscht.')}catch(e){status('Löschen fehlgeschlagen.')}};
 $('#view').classList.add('on');$('#view').scrollTop=0;
}
$('#vFav').onclick=async()=>{if(!cur)return;const c={...cur,fav:!cur.fav};await saveCard(c);cur=c;$('#vFav').innerHTML=c.fav?IC.star:IC.star0;status(c.fav?'Zu Favoriten hinzugefügt.':'Aus Favoriten entfernt.',1800)};

/* ================= export / contacts ================= */
const ve=v=>String(v||'').replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/([,;])/g,'\\$1');
function vcard(c,withNote=true){return['BEGIN:VCARD','VERSION:3.0','N:'+ve(c.nachname)+';'+ve(c.vorname)+';;'+ve(c.titel)+';','FN:'+ve(fullName(c)),c.firma&&'ORG:'+ve(c.firma),c.position&&'TITLE:'+ve(c.position),c.email&&'EMAIL;TYPE=INTERNET,WORK:'+c.email,c.telefon&&'TEL;TYPE=WORK,VOICE:'+c.telefon,c.mobil&&'TEL;TYPE=CELL:'+c.mobil,c.website&&'URL:'+href(c.website),c.linkedin&&'X-SOCIALPROFILE;TYPE=linkedin:'+c.linkedin,(c.strasse||c.ort||c.plz)&&'ADR;TYPE=WORK:;;'+ve(c.strasse)+';'+ve(c.ort)+';;'+ve(c.plz)+';',withNote&&(c.notiz||c.tags)&&'NOTE:'+ve([c.notiz,c.tags&&'Tags: '+c.tags].filter(Boolean).join(' | ')),'END:VCARD'].filter(Boolean).join('\r\n')}
const plain=c=>[fullName(c),c.position,c.firma,c.email,c.telefon,c.mobil,c.website,[c.strasse,[c.plz,c.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '),c.linkedin].filter(Boolean).join('\n');
const fileName=c=>fullName(c).replace(/[^\wäöüÄÖÜ -]/g,'').trim()||'Kontakt';
async function shareFile(fn,data,type,title){
 const file=new File([data],fn,{type});
 try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:title||fn});return true}}catch(e){if(e.name==='AbortError')return false}
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=fn;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);return true;
}
// iPhone: opening a .vcf directly shows the contact card with «Neuen Kontakt erstellen»
function toContacts(c){
 const blob=new Blob([vcard(c)],{type:'text/vcard;charset=utf-8'}),u=URL.createObjectURL(blob);
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 if(ios){const a=document.createElement('a');a.href=u;a.target='_blank';a.rel='noopener';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);status('Falls nichts erscheint: «Kontakt teilen» → Kontakte wählen.',5000)}
 else{const a=document.createElement('a');a.href=u;a.download=fileName(c)+'.vcf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
}

/* ================= Meine Karte ================= */
function qrSvg(text){
 if(!window.makeQR)return'<p class="hint">QR-Code nicht verfügbar.</p>';
 let q;try{q=makeQR(text,'M')}catch(e){try{q=makeQR(text,'L')}catch(e2){return'<p class="hint">Zu viele Angaben für einen QR-Code – bitte Notizen kürzen.</p>'}}
 const n=q.getModuleCount(),b=3;let p='';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))p+='M'+(c+b)+' '+(r+b)+'h1v1h-1z';
 return'<svg viewBox="0 0 '+(n+2*b)+' '+(n+2*b)+'" shape-rendering="crispEdges" role="img" aria-label="QR-Code mit Kontaktdaten"><rect width="100%" height="100%" fill="#fff"/><path d="'+p+'" fill="#14274a"/></svg>';
}
function renderMe(){
 const el=$('#meBody');
 if(!ME||!F.some(k=>ME[k])){el.innerHTML='<div class="biz"><div><b>Dein Name</b><span class="bp">Position · Firma</span></div><div class="bl">Telefon · E-Mail · Website</div></div><p>Trage einmal deine eigenen Kontaktdaten ein. Daraus entsteht ein QR-Code: Andere scannen ihn mit der normalen Kamera ihres Handys (iPhone, Android usw.) und können dich direkt in ihre Kontakte übernehmen – ohne diese App.</p><button class="btn gold" id="meSetup" style="width:100%">Meine Karte einrichten</button>';$('#meSetup').onclick=()=>openEdit(ME||{},{mode:'me'});return}
 const m=ME,lines=[m.mobil&&'M '+m.mobil,m.telefon&&'T '+m.telefon,m.email,m.website&&m.website.replace(/^https?:\/\//,''),[m.strasse,[m.plz,m.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean);
 el.innerHTML='<div class="biz"><div><b>'+esc(fullName(m))+'</b><span class="bp">'+esc([m.position,m.firma].filter(Boolean).join(' · '))+'</span></div><div class="bl">'+lines.map(esc).join('<br>')+'</div></div>'+
  '<div class="qrbox">'+qrSvg(vcard(m,false))+'<b>Scannen, um mich zu speichern</b><span class="hint" style="color:#555">Mit der Kamera-App öffnen – funktioniert auf iPhone und Android.</span></div>'+
  '<div class="mact"><button class="btn" id="meEdit">Bearbeiten</button><button class="btn gold" id="meShare">Karte senden</button></div>';
 $('#meEdit').onclick=()=>openEdit(ME,{mode:'me'});
 $('#meShare').onclick=()=>shareFile(fileName(m)+'.vcf',vcard(m,false),'text/vcard');
}

/* ================= Einstellungen ================= */
function applyFs(){document.documentElement.classList.remove('fs1','fs2');if(S.fs)document.documentElement.classList.add('fs'+S.fs);document.querySelectorAll('#fsSeg button').forEach(b=>b.classList.toggle('on',+b.dataset.f===S.fs))}
function renderSet(){
 applyFs();
 $('#fieldToggles').innerHTML=OPT.map(([k,l])=>'<label class="tg"><span>'+l+'</span><input type="checkbox" class="sw" data-k="'+k+'"'+(shown(k)?' checked':'')+'></label>').join('');
 $('#remindSw').checked=!!S.remind;
 $('#lastBak').textContent=S.lastBackup?'Letztes Backup: '+fmtD(S.lastBackup):'Noch kein Backup gespeichert.';
 usage();
}
$('#fsSeg').onclick=e=>{const b=e.target.closest('button');if(!b)return;S.fs=+b.dataset.f;saveS();applyFs()};
$('#fieldToggles').onchange=e=>{const k=e.target.dataset.k;if(!k)return;S.hidden=S.hidden.filter(x=>x!==k);if(!e.target.checked)S.hidden.push(k);saveS()};
$('#remindSw').onchange=e=>{S.remind=e.target.checked;saveS();render()};

/* ================= backup ================= */
async function backup(){
 statusHold('Backup wird erstellt …');
 const out=[];for(const c of cards){const o={...c};delete o.photo;delete o.photoBack;if(c.photo instanceof Blob)o.photoData=await toData(c.photo);if(c.photoBack instanceof Blob)o.photoBackData=await toData(c.photoBack);out.push(o)}
 const d=new Date(),stamp=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 status('');
 const ok=await shareFile('Visitenkarten-Backup-'+stamp+'.json',JSON.stringify({app:'visitenkarten',v:2,created:Date.now(),me:ME,cards:out}),'application/json','Visitenkarten-Backup');
 if(ok){S.lastBackup=Date.now();saveS();render();if($('#pSet').classList.contains('on'))renderSet();status('Backup erstellt. Am besten «In Dateien sichern» → NAS wählen.',5000)}
}
async function restore(file){
 try{
  const d=JSON.parse(await file.text()),list=Array.isArray(d)?d:d.cards;let n=0,up=0,skip=0;
  statusHold('Backup wird geladen …');
  for(const c of list||[]){
   if(!c||!c.id)continue;
   const id=String(c.id),ex=cards.find(x=>x.id===id),ts=+c.updatedAt||+c.createdAt||0;
   if(ex&&ts<=(+ex.updatedAt||+ex.createdAt||0)){skip++;continue}
   const o={};for(const k of F)o[k]=String(c[k]||'');o.id=id;o.createdAt=+c.createdAt||Date.now();o.updatedAt=ts||Date.now();o.fav=ex?!!(ex.fav||c.fav):!!c.fav;
   if(typeof c.photoData==='string'&&c.photoData.startsWith('data:image/'))o.photo=await fromData(c.photoData);else if(ex&&ex.photo)o.photo=ex.photo;
   if(typeof c.photoBackData==='string'&&c.photoBackData.startsWith('data:image/'))o.photoBack=await fromData(c.photoBackData);else if(ex&&ex.photoBack)o.photoBack=ex.photoBack;
   if(c.geo&&typeof c.geo==='object')o.geo={lat:+c.geo.lat,lon:+c.geo.lon,q:String(c.geo.q||''),...(c.geo.none?{none:true}:{})};else if(ex&&ex.geo)o.geo=ex.geo;
   if(o.geo&&(isNaN(o.geo.lat)||isNaN(o.geo.lon)))delete o.geo;
   await saveCard(o);ex?up++:n++;
  }
  if(d.me&&!ME){ME={};for(const k of F)ME[k]=String(d.me[k]||'');saveMe()}
  status([n&&n+' neu',up&&up+' aktualisiert',skip&&skip+' unverändert'].filter(Boolean).join(', ')+'.',6000);usage();setTimeout(geoQueue,800);
 }catch(err){status('Backup-Datei konnte nicht gelesen werden.')}
}

/* ================= scanning ================= */
let camTarget='front';
async function ocrRead(img){
 const w=await getOcr();
 const {data}=await w.recognize(img,{},{text:true,blocks:true});
 if(data&&Array.isArray(data.blocks)&&data.blocks.length)return data.blocks.map(b=>(b.paragraphs||[]).map(p=>(p.lines||[]).map(l=>(l.text||'').trim()).filter(Boolean).join('\n')).join('\n')).join('\n\n');
 return data&&data.text||'';
}
const score=t=>(t.match(/[\p{L}\d@+]/gu)||[]).length-(t.match(/[^\p{L}\d\s@+.,:\/()&'-]/gu)||[]).length*3;
async function scan(file,side){
 side=side||'front';
 const inEdit=$('#edit').classList.contains('on');
 statusHold(side==='back'?'Rückseite wird gelesen …':'Karte wird gesucht …');$('#scanBtn').disabled=true;
 let text='',photo=file;
 try{
  const ci=await cardImages(file);if(ci.photo)photo=ci.photo;
  const r1=await ocrRead(ci.gray);text=r1;
  if(score(r1)<60){const r2=await ocrRead(ci.bw);if(score(r2)>score(r1)*1.15)text=r2}
  text=text.trim();
 }catch(e){text=''}
 $('#scanBtn').disabled=false;
 const good=score(text)>=25&&/[@\d]/.test(text);
 pend[side]=photo;texts[side]=good?columns(text):'';
 if(!inEdit){openEdit(null,{ocrOpen:!good})}else{phRender();$('#pasteTxt').value=[texts.front,texts.back].filter(Boolean).join('\n\n');lineMap()}
 if(good){fill(parseText(text),side==='back'||inEdit);lineMap()}
 if(side==='front'&&!pend.back)status(good?'Bitte prüfen. Hat die Karte eine Rückseite? Oben «Rückseite scannen».':'Schlecht lesbar – näher fotografieren oder «Text scannen» nutzen.',6000);
 else status(good?'Rückseite ergänzt – bitte prüfen.':'Rückseite gespeichert, Text nicht lesbar.',4500);
}
function useQr(data){
 let o={};
 if(/BEGIN:VCARD/i.test(data))o=parseVcard(data);
 else if(/^MECARD:/i.test(data))o=parseMecard(data);
 else if(/linkedin\.com\/in\//i.test(data))o={linkedin:data.trim()};
 else if(/^https?:\/\//i.test(data))o={website:data.trim()};
 else o=parseText(data);
 texts.raw=data;
 if(!$('#edit').classList.contains('on'))openEdit(null);
 fill(o,$('#edit').classList.contains('on')&&!!editingId);
 status(/BEGIN:VCARD|MECARD/i.test(data)?'Kontakt aus QR-Code übernommen – bitte prüfen.':'QR-Code gelesen – bitte ergänzen.',4500);
}

/* ---------- live camera with card frame + QR mode ---------- */
let stream=null,qrMode=false,qrTimer=0,torchOn=false;
const vid=$('#vid');
async function openCam(target){
 camTarget=target||'front';
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){$('#cam').click();return}
 $('#camv').classList.add('on');$('#camv').classList.toggle('back',camTarget==='back');$('#cerr').style.display='none';setMode(false);
 if(camTarget==='back')$('#chint').textContent='Rückseite in den Rahmen legen';
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:3840},height:{ideal:2160}}});
  vid.srcObject=stream;await vid.play().catch(()=>{});
  const tr=stream.getVideoTracks()[0],cap=tr&&tr.getCapabilities?tr.getCapabilities():{};
  $('#torch').hidden=!cap.torch;torchOn=false;$('#torch').classList.remove('on');
  try{if(cap.focusMode&&cap.focusMode.includes('continuous'))await tr.applyConstraints({advanced:[{focusMode:'continuous'}]})}catch(e){}
 }catch(e){$('#cerr').style.display='block'}
}
function closeCam(){clearTimeout(qrTimer);if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;vid.srcObject=null;$('#camv').classList.remove('on');$('#shade').classList.remove('hit')}
function setMode(qr){qrMode=qr;$('#camv').classList.toggle('qr',qr);$('#mQr').classList.toggle('on',qr);$('#mCard').classList.toggle('on',!qr);
 $('#chint').textContent=qr?'QR-Code in den Rahmen halten':'Karte in den Rahmen legen';clearTimeout(qrTimer);if(qr)qrTimer=setTimeout(qrLoop,300)}
function frameRect(pad){
 const fr=$('#shade').getBoundingClientRect(),vr=vid.getBoundingClientRect(),vw=vid.videoWidth,vh=vid.videoHeight;
 const s=Math.max(vr.width/vw,vr.height/vh),ox=(vr.width-vw*s)/2,oy=(vr.height-vh*s)/2;
 const px=fr.width*pad,py=fr.height*pad;
 let x=(fr.left-vr.left-ox-px)/s,y=(fr.top-vr.top-oy-py)/s,w=(fr.width+2*px)/s,h=(fr.height+2*py)/s;
 x=Math.max(0,x);y=Math.max(0,y);w=Math.min(vw-x,w);h=Math.min(vh-y,h);return{x,y,w,h};
}
function grab(r,maxW){const s=maxW?Math.min(1,maxW/r.w):1,c=document.createElement('canvas');c.width=Math.round(r.w*s);c.height=Math.round(r.h*s);c.getContext('2d',{willReadFrequently:true}).drawImage(vid,r.x,r.y,r.w,r.h,0,0,c.width,c.height);return c}
async function shoot(){
 if(!vid.videoWidth)return;
 const c=grab(frameRect(.08));
 const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.95));
 closeCam();if(blob)scan(blob,camTarget);
}
function qrLoop(){
 if(!qrMode||!stream)return;
 if(vid.videoWidth&&window.jsQR){
  const c=grab(frameRect(.15),700),d=c.getContext('2d').getImageData(0,0,c.width,c.height);
  const q=jsQR(d.data,c.width,c.height,{inversionAttempts:'attemptBoth'});
  if(q&&q.data){$('#shade').classList.add('hit');if(navigator.vibrate)navigator.vibrate(40);setTimeout(()=>{closeCam();useQr(q.data)},250);return}
 }else if(!window.jsQR)$('#chint').textContent='QR-Leser lädt … (einmal Internet nötig)';
 qrTimer=setTimeout(qrLoop,250);
}


/* ================= map view (OpenStreetMap / Leaflet) ================= */
let view='list',map=null,layer=null,geoBusy=false;
const addrQ=c=>[c.strasse,[c.plz,c.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');
async function geocode(q){
 const r=await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=de&q='+encodeURIComponent(q));
 if(!r.ok)throw new Error('geo');const j=await r.json();return j&&j[0]?{lat:+j[0].lat,lon:+j[0].lon}:null;
}
async function geoQueue(){
 if(geoBusy||!navigator.onLine)return;geoBusy=true;
 try{
  const todo=cards.filter(c=>{const q=addrQ(c);return(c.plz||c.ort)&&(!c.geo||c.geo.q!==q)});
  let i=0;
  for(const c of todo){
   i++;if(view==='map')$('#mapInfo').textContent='Adressen werden auf der Karte gesucht … '+i+'/'+todo.length;
   const q=addrQ(c);let g=null;
   try{g=await geocode(q+(c.plz&&/^\d{4}$/.test(c.plz)?', Schweiz':''));if(!g&&c.ort)g=await geocode([c.plz,c.ort].filter(Boolean).join(' '))}catch(e){break}
   const fresh=cards.find(x=>x.id===c.id);if(fresh){const u={...fresh,geo:g?{...g,q}:{q,none:true}};await tx('readwrite',s=>s.put(u));cards[cards.indexOf(fresh)]=u}
   if(view==='map')drawMap(false);
   await new Promise(r=>setTimeout(r,1100));
  }
 }finally{geoBusy=false;if(view==='map')drawMap(false)}
}
function setView(v){
 view=v;document.querySelectorAll('#vSeg button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
 $('#list').hidden=v==='map';$('#mapWrap').hidden=v!=='map';
 if(v==='map'){drawMap(true);geoQueue()}
}
function drawMap(fit){
 if(!window.L){$('#mapInfo').textContent='Karte lädt … (Internet nötig)';setTimeout(()=>view==='map'&&drawMap(fit),800);return}
 if(!map){map=L.map('map',{zoomControl:true,attributionControl:true}).setView([47.1,8.4],7);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);layer=L.layerGroup().addTo(map)}
 setTimeout(()=>map.invalidateSize(),50);
 layer.clearLayers();
 const r=filtered(),groups=new Map();let noAddr=0,pending=0;
 for(const c of r){if(c.geo&&c.geo.lat!=null){const k=c.geo.lat.toFixed(5)+','+c.geo.lon.toFixed(5);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c)}else if(c.plz||c.ort)pending++;else noAddr++}
 const pts=[];
 for(const list of groups.values()){
  const g=list[0].geo;pts.push([g.lat,g.lon]);
  const icon=L.divIcon({className:'',html:'<div class="mk"><span>'+esc(list.length>1?list.length:ini(list[0]))+'</span></div>',iconSize:[38,38],iconAnchor:[19,38],popupAnchor:[0,-34]});
  const html='<div class="pop">'+list.map(c=>'<b>'+esc(fullName(c))+'</b><span>'+esc([c.position,c.firma].filter(Boolean).join(' · '))+'</span><span>'+esc(addrQ(c))+'</span><button data-id="'+esc(c.id)+'">Kontakt öffnen</button>').join('<hr>')+'</div>';
  L.marker([g.lat,g.lon],{icon}).bindPopup(html).addTo(layer);
 }
 if(fit&&pts.length)map.fitBounds(pts,{padding:[40,40],maxZoom:14});
 if(!geoBusy)$('#mapInfo').textContent=groups.size?(r.length-noAddr-pending)+' von '+r.length+' Kontakten auf der Karte'+(noAddr?' · '+noAddr+' ohne Adresse':'')+(pending&&!navigator.onLine?' · '+pending+' warten auf Internet':''):(noAddr===r.length?'Keine Kontakte mit Adresse.':'Adressen werden gesucht …');
}
$('#vSeg').onclick=e=>{const b=e.target.closest('button');if(b)setView(b.dataset.v)};
$('#mapWrap').addEventListener('click',e=>{const b=e.target.closest('.pop button');if(b)openView(b.dataset.id)});

$('#msClose').onclick=()=>$('#msheet').classList.remove('on');
$('#msheet').onclick=e=>{if(e.target.id==='msheet'||e.target.closest('a'))setTimeout(()=>$('#msheet').classList.remove('on'),200)};
/* ================= events ================= */
$('#scanBtn').onclick=()=>{texts={front:'',back:'',raw:''};pend={front:null,back:null};openCam('front')};
$('#pasteBtn').onclick=()=>{texts={front:'',back:'',raw:''};pend={front:null,back:null};openEdit(null)};
$('#phFront').onclick=()=>openCam('front');
$('#phBack').onclick=()=>openCam('back');
$('#mCard').onclick=()=>setMode(false);
$('#mQr').onclick=()=>setMode(true);
$('#cClose').onclick=closeCam;
$('#shoot').onclick=shoot;
$('#cGal').onclick=()=>{closeCam();$('#gal').click()};
$('#gal').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)scan(f,camTarget)};
$('#cam').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)scan(f,camTarget)};
$('#torch').onclick=async()=>{const tr=stream&&stream.getVideoTracks()[0];if(!tr)return;torchOn=!torchOn;try{await tr.applyConstraints({advanced:[{torch:torchOn}]});$('#torch').classList.toggle('on',torchOn)}catch(e){torchOn=false}};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)closeCam()});
$('#parseBtn').onclick=()=>{const t=$('#pasteTxt').value;if(!t.trim())return;$('#pasteTxt').value=columns(t);fill(parseText(t));lineMap();status('Felder ausgefüllt – bitte prüfen.')};
$('#eCancel').onclick=closeEdit;
$('#eSave').onclick=doSave;
$('#eForm').onsubmit=e=>{e.preventDefault();doSave()};
$('#eForm').oninput=e=>{if(['vorname','nachname','firma'].includes(e.target.name))liHref();if(['vorname','nachname','email','mobil','telefon'].includes(e.target.name))liveDup()};
$('#dupMerge').onclick=mergeDup;
$('#dupOpen').onclick=()=>{const id=$('#dup').dataset.id;closeEdit();openView(id)};
$('#dupNew').onclick=()=>{dupOk=true;$('#dup').classList.remove('on');doSave()};
$('#vBack').onclick=()=>{$('#view').classList.remove('on');cur=null};
$('#vEdit').onclick=()=>{texts={front:'',back:'',raw:''};pend={front:null,back:null};openEdit(cur)};
$('#list').onclick=e=>{const b=e.target.closest('.row');if(b)openView(b.dataset.id)};
$('#q').oninput=render;
$('#fBtn').onclick=()=>{const o=$('#fbox').classList.toggle('on');$('#fBtn').setAttribute('aria-expanded',o)};
$('#fFirma').onchange=e=>{filt.firma=e.target.value;render()};
$('#fOrt').onchange=e=>{filt.ort=e.target.value;render()};
$('#fDate').onchange=e=>{filt.date=e.target.value;render()};
$('#fSort').onchange=e=>{filt.sort=e.target.value;render()};
$('#tagChips').onclick=e=>{const b=e.target.closest('.chip');if(!b)return;const t=b.dataset.t;filt.tags.has(t)?filt.tags.delete(t):filt.tags.add(t);render()};
$('#fReset').onclick=()=>{filt={firma:'',ort:'',date:'',sort:filt.sort,tags:new Set()};$('#fDate').value='';$('#q').value='';render()};
$('#vcfAll').onclick=()=>{if(!cards.length)return status('Noch keine Kontakte.');shareFile('Visitenkarten.vcf',cards.map(c=>vcard(c)).join('\r\n'),'text/vcard')};
$('#bak').onclick=backup;$('#remindBtn').onclick=backup;
$('#restoreBtn').onclick=()=>$('#restore').click();
$('#restore').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)restore(f)};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('#camv').classList.contains('on'))closeCam();else if($('#edit').classList.contains('on'))closeEdit();else $('#view').classList.remove('on')}});

/* ================= start ================= */
if(!localStorage.getItem(SKEY))saveS();
applyFs();load();
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
