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
/* ================= Kartentext verstehen (v12) =================
   ocrText : Wörter mit Position -> Textblöcke (Spalten werden sauber getrennt)
   parseText: Textblöcke -> Felder
   buildKB : lernt aus den eigenen gespeicherten Kontakten (bleibt auf dem Gerät) */
const foldX=s=>String(s||'').toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const alnum=s=>foldX(s).replace(/[^a-z0-9]/g,'');
const levX=(x,y,max=99)=>{const m=x.length,n=y.length;if(Math.abs(m-n)>max)return 99;let p=Array.from({length:n+1},(_,i)=>i);for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(x[i-1]===y[j-1]?0:1));p=c}return p[n]};
const FREEMAIL=/^(gmail|gmx|bluewin|bluemail|hotmail|outlook|yahoo|icloud|me|web|sunrise|hispeed|protonmail|proton)$/i;
const LABELONLY=/^(?:telefon|telephone|téléphone|tel|tél|phone|fon|office|büro|zentrale|direkt|direct|direktwahl|direct\s?(?:line|phone)|telefon\s+direkt|dir|mobile?|mobiltel|mobil|mob|natel|handy|cell|fax|telefax|facsimile|e-?mail|email|web|www|internet|[tdmfehgw])\s*[.:]*$/i;
function ocrText(data){
 if(!data||!Array.isArray(data.blocks)||!data.blocks.length)return data&&data.text||'';
 const segs=[];
 for(const b of data.blocks)for(const p of b.paragraphs||[])for(const l of p.lines||[]){
  const ws=(l.words||[]).filter(w=>w.text&&w.text.trim()&&w.bbox);
  if(!ws.length){if(l.text&&l.text.trim()&&l.bbox)segs.push({t:l.text.trim(),x0:l.bbox.x0,x1:l.bbox.x1,y0:l.bbox.y0,y1:l.bbox.y1,h:l.bbox.y1-l.bbox.y0,c:l.confidence||60});continue}
  const hs=ws.map(w=>w.bbox.y1-w.bbox.y0).sort((a,b)=>a-b),h=Math.max(12,hs[Math.floor(hs.length*.6)]);
  let cur=null;const out=[];
  for(const w of ws){const gap=cur?w.bbox.x0-cur.x1:0;
   if(cur&&(gap<h*1.7||LABELONLY.test(cur.t)&&gap<h*14)){cur.t+=' '+w.text;cur.x1=Math.max(cur.x1,w.bbox.x1);cur.y0=Math.min(cur.y0,w.bbox.y0);cur.y1=Math.max(cur.y1,w.bbox.y1);cur.cs.push(w.confidence)}
   else{cur={t:w.text,x0:w.bbox.x0,x1:w.bbox.x1,y0:w.bbox.y0,y1:w.bbox.y1,h,cs:[w.confidence]};out.push(cur)}}
  for(const s of out){s.c=s.cs.reduce((a,b)=>a+b,0)/s.cs.length;const n=(s.t.match(/[\p{L}\d]/gu)||[]).length;
   if(n<2&&!/^[A-Z]$/.test(s.t)||s.c<30||(n<=4&&s.c<55)||(s.c<48&&!/[@\d]{2}/.test(s.t)))continue;segs.push(s)}
 }
 if(!segs.length)return data.text||'';
 segs.sort((a,b)=>(a.y0+a.y1)-(b.y0+b.y1)||a.x0-b.x0);
 const groups=[];
 for(const s of segs){let best=null,bd=1e9;
  for(const g of groups){const l=g[g.length-1],hh=Math.max(s.h,l.h),dy=s.y0-l.y1;if(dy>hh*1.55||s.y0<l.y0+l.h*.4)continue;
   const ov=Math.min(s.x1,l.x1)-Math.max(s.x0,l.x0),mw=Math.min(s.x1-s.x0,l.x1-l.x0);
   const al=Math.min(Math.abs(s.x0-l.x0),Math.abs(s.x1-l.x1),Math.abs((s.x0+s.x1-l.x0-l.x1)/2));
   if(ov<mw*.25&&al>hh*1.2)continue;
   const d=Math.abs(dy)+al*.6;if(d<bd){bd=d;best=g}}
  best?best.push(s):groups.push([s])}
 groups.sort((a,b)=>a[0].y0-b[0].y0||a[0].x0-b[0].x0);
 return groups.map(g=>g.map(s=>s.t).join('\n')).join('\n\n');
}
/* Wissen aus den eigenen Kontakten: Firma je E-Mail-Domain, Schreibweise von Strassen und Orten */
function buildKB(list){
 const kb={dom:new Map(),plz:new Map(),str:new Map()},add=(m,k,v)=>{if(!k||!v)return;if(!m.has(k))m.set(k,new Map());const x=m.get(k);x.set(v,(x.get(v)||0)+1)};
 for(const c of list||[]){const d=String(c.email||'').toLowerCase().split('@')[1]||'';
  if(d&&!FREEMAIL.test(d.split('.')[0])){if(!kb.dom.has(d))kb.dom.set(d,{n:0,firma:new Map(),dot:0});const e=kb.dom.get(d);e.n++;if(c.strasse&&c.plz&&c.ort){const q=String(c.strasse).split(',').find(x=>/\d/.test(x)&&!BOX.test(x));if(q)(e.adr=e.adr||new Map()).set(q.trim()+'|'+c.plz,{s:q.trim(),z:String(c.plz),o:c.ort})}if(c.firma)e.firma.set(c.firma,(e.firma.get(c.firma)||0)+1);if(/^[^.@]{2,}\.[^.@]{2,}@/.test(c.email))e.dot++}
  const z=String(c.plz||'');if(/^\d{4,5}$/.test(z)){add(kb.plz,z,c.ort);add(kb.str,z,String(c.strasse||'').split(',').find(x=>/\d/.test(x)&&!BOX.test(x))?.trim())}}
 return kb;
}
const posish=l=>POSX.test(l.replace(/(?:&|und)\s?partners?\b/gi,''));
const DEPT=/\b(department|division|abteilung|bereich|management|investments?|solutions|services?|office|treasury|finance|finanzen|banking|consulting|advisory|kapitalanlagen|risikomanagement|equity|research|leitung)\b/i;
const topOf=m=>m&&m.size?[...m.entries()].sort((a,b)=>b[1]-a[1])[0][0]:'';
const BOX=/\b(?:post\s?fach|postbox|p\.?\s?o\.?\s?box|po\s?box|case\s+postale?|casella\s+postale|c\.?p\.?(?=\s*\d))\b/i;
const LEGAL=/(?:^|[\s,(])(AG|ag|GmbH|SA|S\.A\.|s\.a\.|Sàrl|S\.à r\.l\.|Ltd|LTD|Limited|LIMITED|Inc\.?|KG|LLC|LLP|plc|SE|e\.V\.|reg\.|& Co\.?|& Cie)(?=$|[\s,.:)])/;
const ORG=/(pensionskasse|pension fund|pensionsfonds|personalvorsorge|vorsorge(?:stiftung|einrichtung|kasse)?|sammelstiftung|anlagestiftung|investmentstiftung|investment foundation|kantonalbank|nationalbank|privatbank|\bbank\b|banque|banco|versicherung(?:en)?|insurance|assurance|genossenschaft|stiftung|foundation|fondation|holding|treuhand|caisse de pension|retraites|settlements|capital partners|asset managers|wealth management|immobilien|verband|universität|spital|direktion kanton|regierung|consult\b|conseil|associates|advisors|capital)/i;
const POSX=/\b(chief|ceo|cfo|cto|coo|cio|cmo|chro|founder|gründer\w*|inhaber\w*|owner|geschäftsführ\w*|geschäftsleit\w*|direktor\w*|directeur\w*|director|direktion|head|leiter\w*|leitung|manager\w*|verkauf\w*|sales|marketing|einkauf\w*|account|consultant|berater\w*|kundenbe\w*|partner|assistent\w*|assistant\w*|specialist|\w*spezialist\w*|projekt\w*|ingenieur\w*|engineer|officer|präsident\w*|president|vice|vize\w*|mitglied|member|membre|senior|junior|associate|koordinator\w*|verantwortlich\w*|responsable|referent\w*|analyst\w*|analyst|chef\w*|advisor|adviser|trader|strategist|controller|treasurer|treasury|chairman|chair|prokurist\w*|vermögensverwalt\w*|portfolio\w*|sachbearbeiter\w*|redakt\w*|stiftungsr\w*|verwaltungsrat\w*|gestionnaire|investment professional|actuary|broker|counsel|rechtsanw\w*|notar\w*|research|unternehmensentwicklung|vorsorge- und|anlagen|kapitalanlagen|vermögensanlagen|authorised|desk|innendienst|aussendienst)\b/iu;
const STREETW=/(str(?:asse|aße|\.)?|gasse|weg|platz|plaz|allee|quai|damm|ring|rain|matte?|hof|halde|steig|ufer|passage|graben|feld|berg|park|rietli?|riet|center|circle)\b|\b(rue|route|rte|avenue|av\.|ave|bd|boulevard|place|pl\.|chemin|ch\.|via|viale|piazza|piazzetta|corso|street|road|lane|square|avenue|broadway|house|tower|gate|plaza|fbg|faubourg|cours|terrasse|im\s\p{Lu}|am\s\p{Lu}|zum\s\p{Lu})\b/iu;
const COUNTRY=/\b(schweiz|switzerland|suisse|svizzera|swiss|liechtenstein|fürstentum|principality|deutschland|germany|allemagne|österreich|austria|france|frankreich|united kingdom|england|uk|luxembourg|luxemburg|usa|canada|italy|italia)\b/i;
const CITYFIX={zurich:'Zürich',zunch:'Zürich',zuerich:'Zürich',zurch:'Zürich',zürch:'Zürich',geneva:'Genève',geneve:'Genève',genf:'Genève',lucerne:'Luzern',basle:'Basel',vienna:'Wien',munich:'München',berne:'Bern',neuchatel:'Neuchâtel'};
const PLZCITY=[[8000,8099,'Zürich'],[3000,3030,'Bern'],[4000,4059,'Basel'],[1200,1211,'Genève'],[9000,9029,'St. Gallen'],[6300,6304,'Zug'],[1000,1018,'Lausanne'],[6000,6007,'Luzern'],[8400,8411,'Winterthur'],[6900,6907,'Lugano'],[5000,5004,'Aarau'],[8200,8208,'Schaffhausen'],[9490,9490,'Vaduz'],[9494,9494,'Schaan'],[6340,6340,'Baar'],[2000,2002,'Neuchâtel'],[1700,1701,'Fribourg'],[7000,7007,'Chur'],[2500,2505,'Biel/Bienne'],[4500,4509,'Solothurn'],[8600,8600,'Dübendorf'],[8152,8152,'Opfikon']];
/* Abschlüsse und Titel */
const DEG1=/^(?:CFA|CAIA|CIIA|CEFA|FRM|PRM|FIA|FCA|ACA|FRICS|MRICS|CFP|CIWM|CWMA|CIFB|CIPM|CESGA?|CIA|CPA|ACCA|FCCA|TEP|FSA|ASA|AZEK|FCII|ARM-E|PhD|MBA|EMBA|MSc|BSc|MAS|CAS|DAS|BBA|MRes|LL\.?M|LL\.?B|M\.?Sc\.?E\.?|M\.?Sc|B\.?Sc|M\.\s?A|B\.\s?A|MA|BA|Ph\.?\s?D|M\.\s?S|M\.?\s?B\.?\s?A)[.®™]*$/;
const DEG2=/^(?:(?:Prof|Dr)\.?(?:\s?(?:med|phil|iur|jur|oec|h\.?\s?c|rer\.?\s?(?:pol|nat|oec)|sc\.?\s?(?:nat|techn|math)|publ|HSG|ETH)\.?)*|lic\.?\s?(?:rer\.?\s?(?:pol|publ|oec|nat)|oec|iur|jur|phil|theol|sc\.?)\.?(?:\s?(?:et\s)?(?:publ|HSG|lic\.?\s?iur|I{1,2}\b)\.?)*|Mag\.?(?:\s?(?:iur|rer\.?\s?\w+)\.?)?|Me|(?:M\.?\s?A\.?|M\.?\s?Sc\.?|B\.?\s?A\.?|B\.?\s?Sc\.?|MA|BA|MSc|BSc|EMBA|MBA|MAS|CAS|DAS)\s(?:HSG|UZH|ETH|ZFH|BFH|FH|FHNW|MIT|in\s[\p{L} \/&.-]+|[A-Z]{2,5})(?:\s[\p{L} \/&.-]+)?|Master of \p{L}[\p{L} ]+|Bachelor of \p{L}[\p{L} ]+|Dipl(?:om)?\.?[\s-]?(?:Ing|Math|Phys|Kfm|Kff|Volkswirt\w*|Kauf\w+|Betr\w*|Oec|Masch|Verw|Arch|El|Chem|Inf)[\p{L}.\s-]*(?:ETH|FH|HTL)?|Dipl\.?\s(?:Wirtschaftsprüfer\w*|Pensionskassen\w+|Bankwirtschafter\w*|Pensionsversicherungsexpert\w*|Treuhand\w*|Fondsberater\w*(?:\sIAF)?|phys\.?)|Diplomierte?r?\s[\p{L}]+(?:\s(?:HF|FH))?|(?:Diplom[\s-]?)(?:volkswirt|kauf|ingenieur|betriebswirt|ökonom)\w*|eidg(?:en)?\.?\s?dipl\.?\s[\p{L}\s.-]+|Betriebs(?:ö|oe|o)konom\w*(?:\s(?:HWV|FH|KSZ|HF)(?:\s?\/\s?(?:FH|HWV))?)?|Betriebswirtschafter\w*(?:\s(?:HF|FH))?|Expert(?:e)? diplômée? [\p{L}\s]+|Certified [\p{L} ]+(?:\([^)]*\)|C[A-Z]{2,4})?|Ir\.?(?:\s[\p{L} ]+)?|Aktuar\w*(?:\s\w{2,4})?|Prin(?:z|ce|cess)|Prinzessin)$/iu;
const isDeg=s=>{s=s.replace(/^\(|\)$/g,'').trim();return !!s&&(DEG1.test(s)||DEG2.test(s))&&!/analytiker|vermögensverwalter/i.test(s)};
function takeDeg(s){const t=s.split(/\s*(?:,|;|\||\s\/\s|(?<=[A-Z]{2,4})\.\s|(?<=[A-Z]{3,4})\/(?=[A-Z]{3}))\s*/).map(x=>x.trim()).filter(Boolean);const deg=[],rest=[];
 for(const x of t){if(isDeg(x)){deg.push(x.replace(/^\(|\)$/g,''));continue}const w=x.split(/\s+/);if(w.length>1&&w.every(y=>DEG1.test(y)))deg.push(...w);else rest.push(x)}return{deg,rest}}
const ACR=/^(CEO|CFO|COO|CIO|CTO|CMO|CHRO|VP|ESG|IT|HR|PR|AG|SA|UBS|LGT|FX|EMEA|DACH|II|III|M&G|USA|UK|KG|SE|HSG|SBB|PKE|CPE|PK|BVG|ETH)$/;
const capX=s=>s.toLowerCase().replace(/(^|[\s\-('’&/.])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase());
const deCaps=s=>{const L=s.replace(/[^\p{L}]/gu,'');return L.length>4&&L===L.toUpperCase()?s.split(/(\s+)/).map(w=>ACR.test(w)?w:capX(w)).join('').replace(/\b(Und|Of|And|Für|De|Des|Der|Von)\b/g,m=>m.toLowerCase()).replace(/^\p{L}/u,c=>c.toUpperCase()):s};
const TLD='ch|com|de|at|li|net|org|swiss|io|eu|fr|it|lu|nl|no|uk|co\\.uk|biz|info|group|capital|legal|bank|finance|ltd|law|partners|gmbh';
/* Telefonnummern */
const MOBRX=/^(?:417[4-9]|4237|49(?:15|16|17)|43(?:6[4-9]\d)|447|33[67]|39 ?3|3526[0-9]1|316)/;
function fmtTel(v){
 let s=String(v).replace(/\(0\)/g,'').replace(/[^\d+]/g,'').replace(/^\++(?:00)?/,'+');if(s.startsWith('00'))s='+'+s.slice(2);
 if(/^0[1-9]\d{8}$/.test(s))s='+41'+s.slice(1);if(/^[1-9]\d{8}$/.test(s)&&!/^41/.test(s))s='+41'+s;if(/^(41\d{9}|423\d{7}|49\d{9,11}|44\d{10})$/.test(s))s='+'+s;
 s=s.replace(/^\+410(?=\d{9}$)/,'+41').replace(/^\+4141(?=\d{9}$)/,'+41');
 let m=s.match(/^\+41(\d{2})(\d{3})(\d{2})(\d{2})$/);if(m)return'+41 '+m.slice(1).join(' ');
 m=s.match(/^\+423(\d{3})(\d{2})(\d{2})$/);if(m)return'+423 '+m.slice(1).join(' ');
 m=s.match(/^\(?([2-9]\d{2})([2-9]\d{2})(\d{4})$/);if(m)return'+1 '+m.slice(1).join(' ');
 m=s.match(/^\+44(20)(\d{4})(\d{4})$/);if(m)return'+44 '+m.slice(1).join(' ');
 m=s.match(/^\+44(7\d{3})(\d{6})$/);if(m)return'+44 '+m[1]+' '+m[2];
 m=s.match(/^\+33(\d)(\d\d)(\d\d)(\d\d)(\d\d)$/);if(m)return'+33 '+m.slice(1).join(' ');
 const t=String(v).replace(/\(0\)\s?/g,'').replace(/^\s*\+*\s*/,s[0]==='+'?'+':'').replace(/[^\d+ -]/g,' ').replace(/\s+/g,' ').replace(/\s?-\s?/g,'-').trim();
 return t.replace(/^(\+(?:423|352|4[1-9]|3[0-46-9]))(?=\d)/,'$1 ')}
const numOf=t=>t.replace(/\D/g,'');
/* typische Lesefehler in E-Mail- und Webadressen reparieren */
const TLDFIX={ol:'ch',oh:'ch',cb:'ch',cn:'ch',eh:'ch',copital:'capital',corn:'com',con:'com',oom:'com',cam:'com'};
function fixMail(txt){
 txt=txt.replace(/@\(/g,'@l').replace(/@[\w-]*!\w+/g,m=>m.replace('!','l'))
  .replace(/(@[\w-]{2,}) (ch|com|li|de|net|org|at|eu|swiss|group)(?=\s|$)/gim,'$1.$2')
  .replace(/@([\w-]{4,}?)(com|ch)(?=\s|$)/gm,'@$1.$2')
  .replace(/(@[\w-]+)\.([a-z]+)(?=\s|$)/g,(m,a,t)=>TLDFIX[t]?a+'.'+TLDFIX[t]:m)
  .replace(/\bwww[ .]+([\w-]{3,}) (ch|com|li|de|net|org)(?=\s|$)/gim,'www.$1.$2');
 const words=new Set();txt.split('\n').forEach(l=>{if(!/@|www/i.test(l))l.split(/[^\p{L}-]+/u).forEach(w=>{if(w.length>2)words.add(foldX(w))})});
 /* «vorname nachname@firma.ch»: verlorener Punkt */
 txt=txt.replace(/(^|\s)([\p{L}-]{3,}) ([\p{L}-]{2,})@/gmu,(m,a,b,c)=>words.has(foldX(b))&&words.has(foldX(c))?a+foldX(b)+'.'+c+'@':m);
 /* «@» falsch gelesen: die Domain steht als Webadresse daneben */
 if(!/@[\w-]+\.\w/.test(txt)){const w=txt.match(/www\.([\w-]{3,}\.[a-z]{2,})/i);if(w){const d=w[1].toLowerCase();txt=txt.replace(/(\S+)/g,t=>{const k=t.toLowerCase();if(!k.endsWith(d)||/^www/.test(k))return t;let a=k.slice(0,-d.length);if(a.length<3)return t;for(let c=0;c<4;c++){const x=a.slice(0,a.length-c);if(words.has(x.split('.').pop()))return x+'@'+d}return t})}}
 return txt}
function parseText(raw,kb){
 const o={};let txt=String(raw||'').replace(/\r/g,'').replace(/\t/g,'    ');
 if(!/\n\s*\n/.test(txt)&&/\S {4,}\S/.test(txt)||/\S {6,}\S/.test(txt))txt=columns(txt);
 txt=txt.replace(/[“”„]/g,'"').replace(/[‘’´`]/g,"'").replace(/[©®](?=[a-z\d-]+\.)/g,'@').replace(/\s*(\(at\)|\[at\])\s*/gi,'@')
  .replace(/([\w.-])[ ]?@[ ]?\n?(?=[\w-]+\s?\.)/g,'$1@').replace(/@([\w-]+)\s?[.,]\s?([a-z]{2,})/g,'@$1.$2')
  .replace(/\b(www|WWW|Www|vwww|wwww|ww)\s?[.,]?\s?(?=[\w-]{2,}\s?\.\s?[a-z]{2})/g,'www.').replace(/(www\.[\w-]+)\s?\.\s?([a-z]{2,})/g,'$1.$2').replace(/(www\.[\w.-]+-)\n(\w+\.[a-z]{2,})/g,'$1$2')
  .replace(/(\.c)on\b/g,'$1om').replace(/(@[\w-]+)\.c(?=\s|$)/gm,'$1.ch').replace(/(@[\w-]+)\.l[l1I]\b/g,'$1.li')
  .replace(/\s+[|¦]\s+/g,'\n').replace(/[|¦]/g,' ').replace(/\s+[•·∙*«»]\s+/g,'\n').replace(/[•·∙]/g,' ');
 txt=fixMail(txt).replace(/(\p{Ll})(AG|GmbH)(?=\s|$)/gu,'$1 $2').replace(/ &(?=\p{Lu}\p{Ll})/gu,' & ').replace(/(\b\d{4} )(zürich|zurich|bern|basel|zug|luzern|genf|vaduz)\b/g,(m,a,b)=>a+b[0].toUpperCase()+b.slice(1));
 const L=[];txt.split('\n').forEach(l=>{l=l.replace(/\s{2,}/g,' ').trim();if(!l){if(L.length&&L[L.length-1]!==null)L.push(null);return}
  l=l.replace(/^[^\p{L}\d+(«"&@]+/u,'').replace(/[;|_~=<>\\]+$/,'').replace(/^(?:herr|frau|mr\.?|mrs\.?|ms\.?|monsieur|madame)\s+(?=\p{Lu})/iu,'').trim();
  if(/^(herr|frau|mr\.?|mrs\.?|ms\.?|monsieur|madame)$/i.test(l)||alnum(l).length<2)return;L.push(l)});
 const lines=[],grp=[];let g=0;for(const l of L){if(l===null){g++;continue}lines.push(l.replace(/(\p{Lu}\.)(?=\p{Lu}\p{Ll})/gu,(m,a,off)=>off<14&&!/@|www/.test(l)?a+' ':a));grp.push(g)}
 const used=new Set(),free=i=>i>=0&&i<lines.length&&!used.has(i);
 const T=lines.join('\n');
 /* --- E-Mail, LinkedIn, Website --- */
 const mails=[];lines.forEach((l,i)=>{const re=/((?:[A-Za-z][\w-]*\s?\.\s)?[\w.+-]+)@([\w-]+(?:\.[\w-]+)+)/g;let m;while((m=re.exec(l))){
   let a=m[1].replace(/^[EeMm]\s?\.\s/,'').replace(/\s/g,'').replace(/^\.+/,''),b=m[2].replace(/\.+$/,'');const pre=l.slice(0,m.index).match(/(?:^|\s)([\p{L}]{1,14})\s?$/u);
   if(/^\s?\./.test(m[1])&&pre&&!LABELONLY.test(pre[1]))a=foldX(pre[1])+'.'+a;
   mails.push({i,v:(a+'@'+b).toLowerCase()})}});
 const genericM=/^(info|office|contact|kontakt|mail|sekretariat|nav|funds?|admin|hello|service)[@.]/;
 const em=mails.find(x=>!genericM.test(x.v))||mails[0];o.email=em?em.v:'';
 if(o.email&&kb&&kb.dom.size){let[a,b]=o.email.split('@');if(!kb.dom.has(b)){let best='',bd=3;for(const d of kb.dom.keys()){const x=levX(b,d,2),conf=x===1&&b.replace(/[il1]/g,'l').replace(/[o0]/g,'o')===d.replace(/[il1]/g,'l').replace(/[o0]/g,'o');if(x<bd&&(conf||x===1&&d.length>10||x===2&&d.length>15)){bd=x;best=d}}if(best)o.email=a+'@'+best}}
 const dom=o.email?o.email.split('@')[1]:'',domBase=dom?dom.split('.').slice(0,-1).pop()||'':'',free_=FREEMAIL.test(domBase),dk=alnum(domBase);
 const li=T.match(/(https?:\/\/)?([\w]+\.)?linkedin\.com\/in\/[\w%-]+\/?/i);o.linkedin=li?li[0]:'';
 const wr=new RegExp('(?:https?:\\/\\/)?(?:www\\.)?[a-z\\d][\\w-]*(?:\\.[\\w-]+)*\\.(?:'+TLD+')(?:\\/[\\w./-]*)?(?![\\w@.])','gi');
 const webs=(T.replace(/[\w.+-]+@[\w.-]+/g,' ').match(wr)||[]).filter(w=>!/linkedin/i.test(w)&&!/^(e\.v|s\.a)/i.test(w)&&w.length>4);
 let web=webs.find(w=>/www\.|https?:/i.test(w))||webs.find(w=>/^[a-z\d.\/-]+$/.test(w))||'';web=web.replace(/^(https?:\/\/)?/i,x=>x.toLowerCase()).toLowerCase().replace(/[.\/-]+$/,'');
 if(web&&dom&&!free_){const h=web.replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0];if(h!==dom&&(levX(h,dom,2)<=2||dom.endsWith(h)&&h.length<dom.length-1&&!/\./.test(dom.slice(0,-h.length-1))))web=web.replace(h,dom)}
 o.website=web||(dom&&!free_?'www.'+dom:'');
 const webOnly=l=>new RegExp('^(?:(?:web|internet|w|www|h|homepage)\\s*[.:]?\\s*)?(?:https?:\\/\\/)?(?:www\\.)?[\\w-]+(?:\\.[\\w-]+)*\\.(?:'+TLD+')(?:\\/\\S*)?$','i').test(l);
 lines.forEach((l,i)=>{if(/@/.test(l)||webOnly(l)||/linkedin\.com|www\./i.test(l)&&!/\d{4}\s+\p{Lu}/u.test(l))used.add(i)});
 /* --- Telefon --- */
 const tels=[],LB=[['f',/(?:tele)?fax|facsimile|\brax\b|(?:^|[\s,/])f$/i],['m',/mob\w*|natel|handy|cell\w*|iphone|(?:^|[\s,/])[mc]$/i],['d',/direk\w*|direct\w*|dir$|ddi|durchwahl|(?:^|[\s,/])d$/i],['z',/zentral\w*|central\w*|switchboard/i],['t',/tel\w*|tél\w*|phone|fon|office|büro|(?:^|[\s,/])[tpog]$/i]];
 lines.forEach((l0,i)=>{
  const l=l0.replace(/(?<=[\d+] ?)[OoQ](?=[ \d])/g,'0').replace(/(?<=\d ?)[lI|](?=[ \d])/g,'1').replace(/\((?:O|o|0|Q|\))\)/g,'(0)');
  const re=/(?:\+{1,2}\s?|00|\()?\d[\d\s().\/–—-]{6,}\d/g;let r,last=0,found=false;
  while((r=re.exec(l))){let v=r[0];
   v=v.replace(/\s*\/\s*\d{1,2}$/,'');let dg=numOf(v.replace(/\(0\)/g,''));
   if(dg.length>13&&/\s/.test(v)){const sp=v.match(/^(.*?\d)\s+((?:\+|0)\d.*)$/);if(sp&&numOf(sp[1]).length>=9){re.lastIndex=r.index+sp[1].length;v=sp[1];dg=numOf(v)}}
   const before=l.slice(last,r.index).replace(/[\s.:;,–-]+$/,'');
   if(dg.length<9||dg.length>14||/^\d{4,5}\s\d{4,5}$/.test(v.trim())||(/^\d{4,5}\s/.test(v)&&!/^0/.test(v)&&!/tel|phone|fon|mob/i.test(before))){last=re.lastIndex;continue}
   const after=l.slice(r.index+r[0].length).match(/^\s*[—–-]*\s*(direct|direkt|telefax|fax|rax|tel|mobile?|cell)\b(?!\s*[.:]?\s*[+\d(])/i);
   last=re.lastIndex;found=true;let lab='';for(const[k,x]of LB)if(x.test(before)){lab=k;break}
   if(after)for(const[k,x]of LB)if(x.test(after[1])&&(!lab||lab==='t')){lab=k;break}
   const n=fmtTel(v),nd=numOf(n);if(tels.some(x=>numOf(x.n)===nd))continue;
   tels.push({n,nd,lab,mob:MOBRX.test(nd)||lab==='m',i})}
  if(found||/^(?:tele)?fax\b/i.test(l)||LABELONLY.test(l))used.add(i)});
 const nofax=tels.filter(x=>x.lab!=='f'),mob=nofax.find(x=>x.mob&&x.lab==='m')||nofax.find(x=>x.mob)||tels.find(x=>x.lab==='f'&&/^417[5-9]/.test(x.nd));
 const land=nofax.filter(x=>!x.mob),dir=land.find(x=>x.lab==='d'),nonz=land.filter(x=>x!==dir&&x.lab!=='z');
 const pers=!dir&&nonz.length>1&&em?nonz.slice().sort((a,b)=>Math.abs(a.i-em.i)-Math.abs(b.i-em.i))[0]:null;
 if(!land.length&&mob){const x=nofax.find(x=>x!==mob&&x.lab!=='m'&&!/^(417|4237)/.test(x.nd));if(x){x.mob=false;land.push(x);nonz.push(x)}}
 const main=dir||nonz[0]||pers||land[0];o.mobil=mob?mob.n:'';o.telefon=main?main.n:'';
 const other=land.filter(x=>x!==main);const notes=[];
 if(other.length)notes.push((dir||other[0].lab==='z'?'Zentrale: ':'Weitere Nummer: ')+other[0].n);
 const mob2=nofax.filter(x=>x.mob&&x!==mob);if(mob2.length)notes.push('Weitere Mobilnummer: '+mob2[0].n);
 const mail2=mails.find(x=>x!==em&&x.v!==o.email);if(mail2)notes.push('Weitere E-Mail: '+mail2.v);
 /* --- Adresse --- */
 const cityClean=c=>{c=c.split(/\s*(?:,|\s[-–/]\s|\bTel|\bT\s?[+:]|\bPhone|\bFax|\(0|\+)\s*/)[0].replace(COUNTRY,'').replace(/[^\p{L}\d.)'’ /-]+/gu,' ').replace(/\s+(?:[a-zäöü]{1,2}|\p{L})$/u,'').replace(/[\s.,-]+$/,'').trim();
  if(/^[\p{Lu}\s.-]+$/u.test(c)&&c.length>3)c=capX(c);const m=c.match(/^(.*?)(\s\d{1,2})?$/);const f=CITYFIX[(m[1]||'').toLowerCase().replace(/[^\p{L}]/gu,'')];return f?f+(m[2]||''):c};
 const PZ=/(?:^|[\s,(])(?:(CH|LI|FL|DE|D|AT|A|F|L|I)\s?[-–]?\s?)?(\d{4,5})\s+(\p{Lu}[\p{L}.'’/ -]{1,34}(?:\s\d{1,2}(?!\d))?)/u,UK=/\b([A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})\b/,CA=/\b([A-Z]\d[A-Z]\s?\d[A-Z]\d)\b/,US=/\b([A-Z]{2})\s(\d{5})\b/;
 let ai=-1,pre='';const cand=[];
 lines.forEach((l0,i)=>{const l=l0.replace(/(?<=^|[\s,-])([B8OS\dlI]{4})(?=\s+(?:Z[uü]r|Bern|Basel|Zug|Lu[zc]|St\.|Gen))/g,x=>/\d{2}/.test(x)?x.replace(/B/g,'8').replace(/O/g,'0').replace(/S/g,'5').replace(/[lI]/g,'1'):x);
  if(/@/.test(l)&&!/\d{4}/.test(l))return;let r=l.match(PZ);if(r&&/^(?:CH|LI|FL|DE|D|A)\b/.test(r[3])){const k=l.indexOf(r[3]),r2=l.slice(k).match(PZ);if(r2){r2.index+=k;r=r2}}
  if(r&&COUNTRY.test(r[3])&&!cityClean(r[3])&&lines[i-1]&&/^\p{Lu}[\p{L}. -]{2,20}$/u.test(lines[i-1])){cand.push({i,z:r[2],c:cityClean(lines[i-1]),pre:'',w:2});return}
  if(r&&!(tels.some(t=>t.i===i)&&!r[1]&&l.indexOf(r[2])>l.search(/\d[\d ]{7}/)&&l.search(/\d[\d ]{7}/)>=0)){const city=cityClean(r[3]);if(city.length>=2&&!BOX.test(l.slice(r.index,r.index+4))&&!STREETW.test(city.split(' ')[0]+'§')&&!/^(postfach|box|telefon|tel|fax)/i.test(city)){let z=r[2];if(new RegExp('(?:box|postfach|postale|cp|bp|cs)\\s*$','i').test(l.slice(0,l.indexOf(r[2])))&&!(!r[1]&&PLZCITY.some(x=>+z>=x[0]&&+z<=x[1]&&alnum(city).slice(0,3)===alnum(x[2]).slice(0,3))))return;if(r[1]==='L')z='L-'+z;cand.push({i,z,c:city,pre:l.slice(0,r.index).replace(/[,\s–-]+$/,''),w:(r[1]?2:0)+(kb&&kb.plz.has(z)?2:0)+(z.length===4?1:0)+(STREETW.test(l.slice(0,r.index))?1:0)});return}}
  let m;if((m=l.match(UK))&&/\d/.test(m[1])&&!/[+@]/.test(l)){const c=(l.replace(m[0],'').match(/\b(London|Edinburgh|Manchester|Oxford|Cambridge|Dublin|Birmingham|Glasgow|Leeds|Bristol)\b/i)||(lines[i-1]||'').match(/\b(London|Edinburgh|Manchester|Dublin)\b/i)||[])[1];cand.push({i,z:m[1],c:c||'',pre:l.slice(0,m.index).replace(new RegExp('[,\\s]*\\b'+(c||'§')+'\\b[,\\s]*$','i'),'').replace(/[,\s]+$/,''),w:c?3:1})}
  else if((m=l.match(CA))&&!/[+@]/.test(l))cand.push({i,z:m[1],c:l.slice(0,m.index).replace(/[,\s]+$/,''),pre:'',w:2});
  else if((m=l.match(US))&&/^[A-Z]/.test(l)&&!/[+@]/.test(l))cand.push({i,z:m[1]+' '+m[2],c:l.slice(0,m.index).replace(/[,\s]+$/,''),pre:'',w:2})});
 const isStreet=s=>!!s&&!/@|www\./.test(s)&&!/^\d{4,5}\s\p{Lu}/u.test(s)&&numOf(s).length<9&&(/\d/.test(s)&&(STREETW.test(s)||/^\d{1,4}[a-z]?,?\s+\p{L}{3,}/u.test(s)||/\p{L}{3,}\.?\s+\d{1,4}\s?[a-z]?(?:\s?[-–\/]\s?\d+[a-z]?)?$/iu.test(s)));
 const boxOf=s=>{const m=s.match(new RegExp('('+BOX.source+')\\.?\\s*(\\d[\\d ]*)?','i'));return m?(m[1]+(m[2]?' '+m[2].trim():'')).replace(/\s+/g,' '):''};
 if(cand.length){cand.sort((a,b)=>b.w-a.w||a.i-b.i);const top=cand[0].w,ph=main?main.i:em?em.i:0;
  const best=cand.filter(c=>c.w>=top-1).map(c=>{const near=[c.pre,lines[c.i-1],lines[c.i-2]].some(isStreet)?0:1;return{c,s:near*10-c.w+(BOX.test(c.pre)&&!STREETW.test(c.pre)?3:0)}}).sort((a,b)=>a.s-b.s||a.c.i-b.c.i)[0].c;
  ai=best.i;pre=best.pre;o.plz=best.z;o.ort=best.c;used.add(ai);
  for(const c of cand)if(c!==best){used.add(c.i)}}
 let st='',bx='',firmaHint='';
 const eat=s=>{s=s.replace(/^(?:office|büro|mail|besucheradresse|visitor's address)\s*:\s*/i,'');const lead=s.match(/^(\d{1,4}[a-z]?)\s*,\s*(\p{L}[^,]+)(.*)$/u);if(lead&&!st){st=lead[1]+', '+lead[2].trim();s=lead[3]||''}for(let p of s.split(/\s*[,;]\s+|\s+[-–]\s+|\s\/\s(?=\D)/)){p=p.replace(/[\s,]+$/,'').trim();if(!p)continue;const b=boxOf(p);if(b){if(!bx)bx=b;const r=p.replace(new RegExp(BOX.source+'\\.?\\s*\\d*[\\d ]*','i'),'').trim().replace(/[\s,–-]+$/,'');if(isStreet(r)&&!st)st=r;continue}
   if(isStreet(p)&&!LEGAL.test(p)){if(!st)st=p;else if(/^\d+[a-z]?$/.test(st))st=p;}
   else if(/^\d{1,4}[a-z]?$/.test(p)&&!st)st=p;
   else if((LEGAL.test(p)||ORG.test(p))&&!firmaHint)firmaHint=p}};
 if(ai>=0){if(pre)eat(pre);
  if(/^\d{1,4}[a-z]?$/.test(st)){const m=pre.match(/(\d{1,4}[a-z]?)\s*,\s*(\p{L}.+)/u);if(m)st=m[1]+', '+m[2].split(',')[0]}
  for(let k=ai-1;k>=Math.max(0,ai-4)&&!st;k--){if(used.has(k)&&!/\d{4}/.test(lines[k])&&tels.some(t=>t.i===k))continue;const l=lines[k];if(isStreet(l)||BOX.test(l)){const f0=firmaHint;const lead=l.match(/^(\d{1,4}[a-z]?)\s*,\s*(\p{L}[^,]+)(.*)$/u);if(lead){st=lead[1]+', '+lead[2].trim();if(lead[3])eat(lead[3])}else eat(l);if(st||bx)used.add(k);if(f0!==firmaHint)used.add(k)}else if(used.has(k))continue;else if(grp[k]!==grp[ai]||k<ai-2)break}
  if(!bx)for(const k of[ai-1,ai-2,ai+1])if(free(k)&&BOX.test(lines[k])){bx=boxOf(lines[k]);used.add(k);break}
 }
 if(!st){let si=lines.findIndex((l,i)=>free(i)&&isStreet(l)&&STREETW.test(l)&&!POSX.test(l)&&!LEGAL.test(l));if(si<0)si=lines.findIndex((l,i)=>free(i)&&/^\p{Lu}[\p{L}.-]*(?:strasse|straße|str\.|weg|gasse|platz|quai)\s?\d+/iu.test(l));if(si>=0){eat(lines[si]);used.add(si)}}
 st=st.replace(/(\p{L})(\d)/u,'$1 $2').replace(/strassc\b/,'strasse').replace(/\s+/g,' ').trim();
 bx=bx.replace(/^post ?fach/i,'Postfach').replace(/^p\.?\s?o\.?\s?box/i,m=>/\./.test(m)?'P.O. Box':'PO Box');
 if(o.plz&&/^\d{4}$/.test(o.plz)){const z=+o.plz,known=kb&&topOf(kb.plz.get(o.plz)),f=PLZCITY.find(x=>z>=x[0]&&z<=x[1]),want=known||f&&f[2];
  if(want){const a=alnum(o.ort).replace(/\d+$/,''),b=alnum(want).replace(/\d+$/,'');if(a!==b&&(levX(a,b,3)<=3||a.length<3||f&&a.startsWith(b.slice(0,3))))o.ort=want;else if(a===b&&!/\d/.test(o.ort))o.ort=want.replace(/\s\d+$/,'')}}
 if(st&&kb&&o.plz&&kb.str.has(o.plz)){for(const s of kb.str.get(o.plz).keys()){const a=alnum(st),b=alnum(s);if(a!==b&&numOf(st)===numOf(s)&&levX(a,b,3)<=(b.length>12?3:2)){st=s;break}}}
 /* gleiche Firma, gleiche Strasse: Adresse aus den eigenen Kontakten ergänzen */
 {const e=kb&&dom?kb.dom.get(dom):null;if(st&&e&&e.adr)for(const q of e.adr.values()){const a=alnum(st),b=alnum(q.s);if(numOf(st)===numOf(q.s)&&levX(a,b,4)<=(b.length>12?3:1)){st=q.s;if(!o.plz||o.plz!==q.z&&levX(o.plz,q.z,1)<=1&&foldX(o.ort)!==foldX(q.o)){o.plz=q.z;o.ort=q.o}break}}}
 if(st&&st===st.toUpperCase()&&/\p{L}{4}/u.test(st))st=deCaps(st);st=st.replace(/\.$/,'');
 o.strasse=[st,bx].filter(Boolean).join(', ');
 lines.forEach((l,i)=>{if(free(i)&&(COUNTRY.test(l)&&l.replace(COUNTRY,'').replace(/[^\p{L}]/gu,'').length<5||BOX.test(l)&&l.length<24))used.add(i)});
 /* Name und Funktion auf derselben Zeile trennen */
 {const q=o.email.split('@')[0].split(/[._-]/).pop()||'';if(q.length>2)for(let i=0;i<lines.length;i++){if(used.has(i))continue;const w=lines[i].split(/\s+/),k=w.findIndex(x=>alnum(x)===q);if(k>0&&k<4&&w[k+1]&&!/,$/.test(w[k])&&/^\p{Lu}/u.test(w[k+1])&&POSX.test(w.slice(k+1).join(' '))){lines[i]=w.slice(0,k+1).join(' ')+', '+w.slice(k+1).join(' ')}}}
 /* --- Name --- */
 const known0=kb&&dom?kb.dom.get(dom):null;
 const local=o.email&&!genericM.test(o.email)?o.email.split('@')[0].split(/[._-]/).filter(x=>x.length>1):[],loc1=local.length===1?local[0]:'';
 const NN=/^(asset|assets|management|wealth|bank|banque|privatbank|private|capital|group|gruppe|holding|invest|investment|investments|institutional|fund|funds|desk|service|services|client|clients|associate|solutions?|partners?|consulting|consult|finance|financial|research|real|estate|immobilien|insurance|versicherung\w*|vorsorge\w*|pensionskasse|pension|stiftung|zürich|zurich|zug|basel|bern|genève|geneva|lugano|luzern|london|vaduz|switzerland|schweiz|suisse|liechtenstein|kundendienst|verkauf|sales|marketing|team|office|family|international|limited|global|swiss|direktion|direction|ihr|your|the|and|und|make|tomorrow|today|with|sekretariat|postfach|box|telefon|mobile|phone|direct|nationalbank|kantonalbank|personal|life|national|nations|the|best|stadt|kanton|suisse|power|sociale?|advisory|advisors|securities|equity|treasury|portfolio|society|company|trust|analytics|department|head|fürstentums?|regierung|mutuel|groupe|helvetic|smart|solid|director|directo|partner|relations|europe|wave|svizzera|svizra|moderation|visionsentwicklung|cap|group\.|consultant|asset|markets?|manager|president|officer|risk|legal|data|vorsorgeexperten|investors?|experten)$/i;
 const PART=/^(?:von|van|de|da|di|du|del|della|der|den|dos|le|la|el|al|zu|und|zum|ten|ter|d['’]\p{L}+)$/iu,NW=/^(?:\p{Lu}[\p{L}'’-]{1,}|\p{Lu}\.|\p{Lu}\p{Ll}?\.\p{Lu}?\.?|[dD]['’]\p{Lu}\p{L}+)$/u;
 const nameOf=l=>{let s=l.replace(/[“”"*_~]+/g,' ').replace(/\s*\([^)]*\)?\s*$/,'');const tit=[];let m;
  while((m=s.match(/^((?:prof|dr|dipl|lic|mag|ing)\.?(?:\s?(?:med|phil|iur|jur|oec|rer|nat|pol|publ|sc|h\.?\s?c|ing)\.?)*|Me|Prinz|Prince(?:ss)?|Prinzessin|Ir\.?)\s+(?=\S)/iu))&&s.length>m[0].length){tit.push(m[1].trim());s=s.slice(m[0].length)}
  const par=l.match(/\(([^)]*)\)/);if(par&&isDeg(par[1]))tit.push(par[1]);
  const parts=s.split(/\s*[,|\/]\s*|\s+[-–]\s+/);let w=parts[0].split(/\s+/).filter(Boolean);const deg=[];
  while(w.length>2&&DEG1.test(w.at(-1)))deg.unshift(w.pop());
  while(w.length>1&&!NW.test(w[0])&&!PART.test(w[0]))w.shift();while(w.length>2&&(/^[^\p{L}]*$/u.test(w.at(-1))||/^\p{Ll}{1,3}$/u.test(w.at(-1))||/^\p{Lu}\p{Ll}?$/u.test(w.at(-1))))w.pop();
  return{w,tit,deg,tail:parts.slice(1)}};
 const nscore=(l,i)=>{if(/\d|@|&|\+/.test(l.split(',')[0]))return-9;const x=nameOf(l),w=x.w;if(w.length<2||w.length>6)return-9;
  if(!w.every(y=>NW.test(y)||PART.test(y))||PART.test(w[0])&&!/^(de|di|da|la|le)$/i.test(w[0])||PART.test(w.at(-1))&&!/['’]/.test(w.at(-1)))return-9;
  const real=w.filter(y=>!PART.test(y)&&!/\./.test(y));if(real.length<2&&!(real.length===1&&w.length>1&&/\./.test(w[0])))return-9;if(real.some(y=>NN.test(y)||DEG1.test(y)))return-5;
  if(real.every(y=>y.length<3)||real.some(y=>!/[aeiouyäöüéèàêâîôûáíóúąęø]/iu.test(y)))return-5;
  const h=x.w.join(' ');if(/^julius (?:bär|baer|bar)$/i.test(h)||LEGAL.test(h)||ORG.test(h)||STREETW.test(h+' ')&&!local.length)return-4;if(POSX.test(h))return-4;
  let s=2;const fw=w.map(alnum);
  if(local.length>1){const a=fw.some(y=>y===local[0]||levX(y,local[0],1)<=1&&y.length>3),b=fw.some(y=>y===local.at(-1)||levX(y,local.at(-1),2)<=(y.length>6?2:1)&&y.length>3)||fw.slice(-2).join('')===local.at(-1);s+=(a?4:0)+(b?5:0)}
  else if(loc1){const ls=fw.at(-1);if(ls.length>2&&(loc1.endsWith(ls)||loc1===ls||loc1.startsWith(ls)||levX(loc1.slice(1),ls,1)<=1||loc1===fw.map(y=>y[0]).join('')))s+=6;else if(fw.includes(loc1)||loc1===fw.join(''))s+=5}
  if(x.tit.length||x.deg.length||x.tail.some(isDeg))s+=2;const nx=lines[i+1];if(nx&&(POSX.test(nx)||takeDeg(nx).deg.length))s+=1.5;if(w.length<=3)s+=.5;if(/\p{Ll}/u.test(h))s+=.3;return s};
 let ni=-1,ns=0;lines.forEach((l,i)=>{if(used.has(i)&&!/@/.test(l))return;if(/@/.test(l))return;const s=nscore(l,i);if(s>ns){ns=s;ni=i}});
 if(ns<5&&local.length>1&&ni>=0){const f=alnum(lines[ni]);if(!local.some(q=>q.length>2&&f.split(/(?=)/).length&&(f.includes(q)||lines[ni].split(/\s+/).some(w=>levX(alnum(w),q,2)<=(q.length>5?2:1)))))ni=-1}
 if(ns<6&&local.length>1){const k=lines.findIndex((l,i)=>free(i)&&!/[@]/.test(l)&&alnum(l).includes(local.at(-1))&&(alnum(l).includes(local[0])||l.split(/\s+/).length<4)&&!LEGAL.test(l)&&!ORG.test(l));if(k>=0&&(ni<0||ns<4))ni=k}
 if(ni<0&&loc1.length>4&&!free_===true){const k=lines.findIndex((l,i)=>free(i)&&l.split(/\s+/).slice(0,4).some(w=>alnum(w).length>3&&loc1.endsWith(alnum(w)))&&!LEGAL.test(l)&&!isStreet(l)&&!ORG.test(l));if(k>=0)ni=k}
 const tit=[];let posTail=[];
 if(ni>=0){const x=nameOf(lines[ni]);let w=x.w;used.add(ni);tit.push(...x.tit,...x.deg);
  if(w.length===1&&lines[ni+1]&&free(ni+1)&&/^\p{Lu}[\p{L}-]+$/u.test(lines[ni+1])&&!NN.test(lines[ni+1])&&!POSX.test(lines[ni+1])){w=[w[0],lines[ni+1]];used.add(ni+1)}
  if(local.length>1&&w.length>2){const k=w.findIndex(y=>alnum(y)===local[0]);if(k>0&&k<w.length-1)w=w.slice(k)}
  w=w.map(y=>y.length>2&&y===y.toUpperCase()&&!/\./.test(y)?capX(y):PART.test(y)&&y===y.toUpperCase()?y.toLowerCase():y);
  if(w.length===1&&local.length>1)w=alnum(w[0])===local.at(-1)?[capX(local[0]),w[0]]:[w[0],capX(local.at(-1))];
  if(w.length===2&&local.length===2&&alnum(w[0])===local[1]&&alnum(w[1])===local[0])w=[w[1],w[0]];
  let cut=w.length-1;for(let k=1;k<w.length-1;k++)if(PART.test(w[k])){cut=k;break}
  if(w.length>=3&&cut===w.length-1){const two=w.slice(-2),j=two.map(alnum);if(local.length&&(local.at(-1)===j.join('')||local.length>2&&local.at(-2)===j[0]&&local.at(-1)===j[1])||loc1&&loc1.endsWith(j.join('')))cut=w.length-2;
   else if(local.length>1&&local[0]===alnum(w[0])&&local.at(-1)===j[0]&&!/\./.test(w.at(-2)))cut=w.length-2}
  if(/^(jr|sr)\.?$/i.test(w.at(-1))&&w.length>2)cut=w.length-2;
  o.vorname=w.slice(0,cut).join(' ');o.nachname=w.slice(cut).join(' ');
  const sd=takeDeg(x.tail.join(', '));tit.push(...sd.deg);posTail=sd.rest.filter(s=>(s.match(/\p{L}/gu)||[]).length>=4&&!/^\p{L}{1,4}$/u.test(s));
  /* Schreibfehler zwischen Name und E-Mail ausgleichen */
  if(local.length>1)for(const[k,q]of[['vorname',local[0]],['nachname',local.at(-1)]]){const v=o[k],f=alnum(v);if(!v||f===q||q.length<4||f.includes(q)||q.includes(f)&&f.length>3||/[\s-]/.test(v))continue;const d=levX(f,q,2);if(d>2||d>(q.length>5?2:1))continue;
    const odd=/[ßîïûôæœ]|\p{Ll}\p{Lu}|[^aeiouyäöü]{5}/iu.test(v)||/ii|rn$|ii/.test(f);
    if(odd||d===1&&/[iltfrn1]/.test(f+q)&&f.length<=q.length)o[k]=capX(q.replace(/ae/g,'ä').replace(/oe/g,'ö').replace(/ue(?!l)/g,'ü'));
    else o.email=o.email.replace(q,f)}
  if(o.email&&o.vorname&&o.nachname&&!free_){let[a,b]=o.email.split('@');const v=alnum(o.vorname.split(/\s/)[0]),n=alnum(o.nachname),e=known0,dotty=e&&e.n>1&&e.dot/e.n>.7,ln=lines[em.i]||'',k=ln.toLowerCase().indexOf(a.slice(0,3)),pw=alnum((ln.slice(0,Math.max(0,k)).match(/([\p{L}]+)[\s.]*$/u)||[])[1]||'');
   if(a===n&&(dotty||pw.length>2&&(v.endsWith(pw)||pw===v)))a=v+'.'+n;else if(a===v+n&&(!e||e.dot>0))a=v+'.'+n;else{const p=a.split('.');if(p.length===2&&p[1]===n&&p[0]!==v&&p[0].length>1&&(p[0].length>3&&p[0].slice(-3)===v.slice(-3)||v.endsWith(p[0])||v.startsWith(p[0])&&(dotty||p[0].length===v.length-1)||levX(p[0],v,2)<=1))a=v+'.'+n;else if(p.length===1&&dotty&&a.length<n.length&&n.endsWith(a))a=v+'.'+n;else if(p.length===1&&a.length>1&&a.length===n.length-1&&n.endsWith(a))a=n}
   o.email=a+'@'+b}
 }else if(local.length>1){o.vorname=capX(local[0]);o.nachname=capX(local.at(-1))}
 /* --- Titel auf eigenen Zeilen --- */
 lines.forEach((l,i)=>{if(!free(i)||l.length>70)return;const s=takeDeg(l);if(s.deg.length&&!s.rest.length){tit.push(...s.deg);used.add(i)}});
 /* --- Firma --- */
 const known=kb&&dom?kb.dom.get(dom):null,knownF=known?topOf(known.firma):'';
 const cs=(l,i)=>{if(numOf(l).length>4||/@|www\./.test(l)||LABELONLY.test(l))return-9;const a=alnum(l);if(a.length<2)return-9;let s=0;
  if(LEGAL.test(l))s+=6;if(ORG.test(l))s+=3;if(dk.length>=3&&!free_&&a.includes(dk))s+=3;else if(dk.length>3&&!free_){const ini=l.split(/[\s-]+/).filter(w=>/^\p{Lu}/u.test(w)).map(w=>alnum(w)[0]).join('');if(ini.length>2&&ini===dk||a.length>4&&dk.startsWith(a))s+=2}
  if(known)for(const f of known.firma.keys())if(levX(a,alnum(f),3)<=3)s+=6;
  if(!s)return-1;if(i===ai-1||i===ai-2||i===ai-3)s+=1.5;if(posish(l)&&!LEGAL.test(l))s-=3.5;if(/\b(is|are|by the|authori[sz]ed|regulated|member of|part of|mitglied|subsidiary|foundation of|affiliate)\b/i.test(l))s-=7;if(l.length>60)s-=2;if(i===ni+1&&POSX.test(l))s-=2;return s};
 let fi=-1,fs=0;const FL=lines.map((l,i)=>{if(i===ai&&pre&&LEGAL.test(pre))return pre.split(/,\s*/)[0];if(used.has(i)&&i!==ai&&LEGAL.test(l)&&/,/.test(l)&&!/@|www/.test(l))return l.split(/,\s*/)[0];return used.has(i)?'':l});
 FL.forEach((l,i)=>{if(!l)return;const s=cs(l,i);if(s>fs){fs=s;fi=i}});
 let firma='';
 if(fi>=0&&fs>=2){firma=FL[fi];used.add(fi);
  const m=firma.match(/^(.*?(?:\bAG|GmbH|\bSA|Ltd\.?|S\.A\.|LLC|plc))\s*,\s*(.+)$/);if(m){const rest=m[2];firma=m[1];if(!st&&isStreet(rest)){st=rest;o.strasse=[st,bx].filter(Boolean).join(', ')}}
  const pv=lines[fi-1],nx=lines[fi+1],same=k=>grp[k]===grp[fi];
  const okJoin=l=>l&&!/\d|@|www\./.test(l)&&!posish(l)&&l.length<48;
  if(free(fi-1)&&same(fi-1)&&okJoin(pv)&&/^[\p{Lu}(«]/u.test(pv)&&(/^\p{Ll}/u.test(firma)||/(?:-|&|\bund|\bof|\bfür|\bder|\bdes)$/.test(pv)||!LEGAL.test(pv)&&(/^(?:Asset|Investment|Lebensversicherungs|Gesellschaft|Holding|Management|Capital|Pension|AG|Investments|Vorsorge|Alternative|Niederlassung)\b/.test(firma)||firma.split(' ').length<4&&LEGAL.test(firma)&&pv.split(' ').length<4||/&/.test(pv)&&firma.split(' ').length<4))&&fi-1!==ni&&alnum(pv).length>2){firma=/-$/.test(pv)?pv+firma:pv+' '+firma;used.add(fi-1)}
  if(free(fi+1)&&same(fi+1)&&okJoin(nx)&&(/(?:-|&|\bund|\bof|\bfür|\bder|\bdes|\bdu|\bde)$/.test(firma)||!LEGAL.test(firma)&&(LEGAL.test(nx)||ORG.test(nx)&&!ORG.test(firma))||/^(?:der|des|für|of|in der|und|et|Niederlassung|Zurich Branch|International)\b/.test(nx)&&!/^International\s\w+\s/.test(nx))){firma=/-$/.test(firma)?firma+nx:firma+' '+nx;used.add(fi+1);const n2=lines[fi+2];if(free(fi+2)&&same(fi+2)&&okJoin(n2)&&!LEGAL.test(firma)&&(LEGAL.test(n2)||/^(?:der|des|in der|für)\b/.test(n2))){firma+=' '+n2;used.add(fi+2)}}
 }else if(firmaHint)firma=firmaHint;
 {const m=firma.match(/^(.*?\s(?:AG|GmbH|SA|Ltd\.?))\s+(\p{Lu}.+)$/u);if(m&&isStreet(m[2])){firma=m[1];if(!st){st=m[2];o.strasse=[st,bx].filter(Boolean).join(', ')}}
 if(/^(?:AG|GmbH|SA|Ltd\.?|LLC)$/i.test(firma)||alnum(firma).length<3&&!known)firma=''}
 firma=firma.replace(/^["'«»]+|["'«»*]+$/g,'').replace(/^[^\p{Lu}\d«(]*(?=\p{Lu}\p{L})/u,m=>/^\p{Ll}{3,}/u.test(m)?m:'').replace(/\s+[^\p{L}\d&+().]+$/u,'').replace(/[\s,;-]+$/,'').trim();
 if(knownF){const a=alnum(firma);let hit='';for(const f of known.firma.keys())if(levX(a,alnum(f),4)<=Math.max(1,alnum(f).length*.16))hit=f;
  if(hit)firma=hit;else if(!firma||!LEGAL.test(firma)&&(fs<6||alnum(knownF).includes(a)||known.n>1&&!/pension|stiftung|kasse|fund\b|foundation/i.test(firma))||a.length<4)firma=knownF;else if(alnum(knownF).endsWith(a)&&a.length>4)firma=knownF}
 if(!firma&&domBase&&!free_)firma=dk.length<=4?domBase.toUpperCase():capX(domBase.replace(/-/g,' '));
 if(firma&&firma.split(/\s+/).length>=2)firma=deCaps(firma);
 o.firma=firma;
 if(o.firma)lines.forEach((l,i)=>{if(free(i)&&alnum(l).length>2&&!posish(l)&&grp[i]!==grp[ni]&&(alnum(o.firma).includes(alnum(l))||alnum(l).length>8&&levX(alnum(l),alnum(o.firma).slice(0,alnum(l).length),3)<=2||dk.length>3&&alnum(l)===dk))used.add(i)});
 /* --- Position: die Zeilen direkt nach dem Namen --- */
 const letters=l=>(l.match(/\p{L}/gu)||[]).length,okPos=l=>letters(l)>=3&&!/@|www\.|\d{3}/.test(l)&&!LABELONLY.test(l)&&!isStreet(l)&&!LEGAL.test(l)&&!BOX.test(l)&&(/\p{Lu}/u.test(l)||POSX.test(l))&&letters(l)/l.length>.6&&!/\b(is authori|regulated by|mitglied (?:der|von) [A-Z]{3})\b/i.test(l);
 const parts=posTail.slice();
 const push=l=>{const s=takeDeg(l.replace(/\s*\/\s*/g,m=>m));if(s.deg.length)tit.push(...s.deg);const r=s.deg.length?s.rest.join(', '):l;if(!r)return;const pv=parts.at(-1);
  if(pv&&(/(?:&|-|\/|\bund|\band|\bof|\bfür|\bder|\bdes|\bde|\bdu|\bet)$/i.test(pv)||/^(?:&|und\b|and\b|of\b|für\b|et\b)/.test(r)||/^\p{Ll}/u.test(r)&&!POSX.test(r)))parts[parts.length-1]=pv.replace(/\/$/,' /')+' '+r;else parts.push(/^\p{Ll}/u.test(r)?r[0].toUpperCase()+r.slice(1):r)};
 if(ni>=0){let miss=0;for(let k=ni+1;k<lines.length&&parts.length<4&&k<=ni+6;k++){const l=lines[k];if(used.has(k)){if(LEGAL.test(l)||k===ai||tels.some(t=>t.i===k)||/@/.test(l))break;continue}
   if(!okPos(l)){if(++miss>1)break;continue}const kw=POSX.test(l),jo=parts.length&&/(?:&|-|\bund|\band|\bof|\bfür|\bder)$/i.test(parts.at(-1)),dp=parts.length&&DEPT.test(l)&&l.split(/\s+/).length<5;if(grp[k]>grp[ni]+1&&!jo)break;if(grp[k]!==grp[ni]&&!kw&&!jo&&!dp)break;if(!kw&&!parts.length&&letters(l)<6)continue;push(l);used.add(k)}}
 if(!parts.length){const k=lines.findIndex((l,i)=>free(i)&&POSX.test(l)&&okPos(l)&&!ORG.test(l));const k2=k>=0?k:lines.findIndex((l,i)=>free(i)&&POSX.test(l)&&okPos(l));
  if(k2>=0){push(lines[k2]);used.add(k2);for(let j=k2+1;j<=k2+2&&free(j)&&okPos(lines[j])&&grp[j]===grp[k2]&&j!==ni;j++){push(lines[j]);used.add(j)}}}
 o.position=[...new Set(parts.map(p=>deCaps(p.replace(/^[^\p{L}(]+/u,'').replace(/^\p{L}\.?\s(?=\p{Lu}\p{Ll})/u,'').replace(/[^\p{L}\d.)!]+$/u,''))))].filter(Boolean).join(', ');
 o.titel=[...new Set(tit.map(t=>t.replace(/^(eidg|dipl|lic)/i,m=>m).replace(/^dr\.?$/i,'Dr.').replace(/^prof\.?$/i,'Prof.').replace(/^Prince$/,'Prinz').trim()))].filter(Boolean).join(', ');
 const vsize=/^(\p{L}\.?)$/u;if(vsize.test(o.nachname||''))o.nachname='';
 o.notiz=notes.join('\n');for(const k in o)if(typeof o[k]==='string')o[k]=o[k].trim();
 return o;
}
/* Wie vollständig ist ein Leseergebnis? Name, E-Mail, Telefon, PLZ, Firma */
const fieldScore=o=>(o.vorname&&o.nachname?1:0)+(o.email?1:0)+(o.telefon||o.mobil?1:0)+(o.plz?1:0)+(o.firma?1:0);
/* Lücken aus einem zweiten Durchgang füllen, nie Gelesenes überschreiben */
function fillGaps(o,b){
 if(!o.vorname||!o.nachname){if(b.vorname&&b.nachname){o.vorname=b.vorname;o.nachname=b.nachname;if(b.position)o.position=b.position}}
 if(!o.plz&&b.plz){o.plz=b.plz;o.ort=b.ort||o.ort;if(b.strasse)o.strasse=b.strasse}
 if(!o.telefon&&b.telefon&&b.telefon!==o.mobil)o.telefon=b.telefon;
 if(!o.mobil&&b.mobil&&b.mobil!==o.telefon)o.mobil=b.mobil;
 for(const k of ['email','website','firma','position','titel','strasse','linkedin'])if(!o[k]&&b[k])o[k]=b[k];
 return o}
/* QR-Code auf der Karte: seine Angaben sind fehlerfrei und haben Vorrang */
function mergeQr(o,q){if(q.website)q.website=q.website.replace(/^https?:\/\/(?=www\.)/i,'').replace(/\/$/,'');for(const k in q)if(q[k]&&k!=='notiz'&&k!=='vcard'&&(k!=='website'||!o.website))o[k]=q[k];return o}
/* ================= Ende Kartentext ================= */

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
  if(K==='N'&&parts.filter(Boolean).length===1&&/\s/.test(parts[0])){const p=parts[0].split(/\s+/);o.vorname=p.slice(0,-1).join(' ');o.nachname=p.at(-1)}
  else if(K==='N'){o.nachname=parts[0]||'';o.vorname=[parts[1],parts[2]].filter(Boolean).join(' ');if(parts[3])o.titel=parts[3];if(parts[4])o.titel=[o.titel,parts[4]].filter(Boolean).join(', ')}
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
let filt={firma:'',ort:'',date:'',status:'',sort:'az',tags:new Set()};
let selMode=false;const sel=new Set();
const urls=new Map();
const SKEY='vk_settings_v1',MEKEY='vk_me_v1';
let S={fs:0,hidden:[],hideOld:false,remind:true,lastBackup:0,firstUse:Date.now()};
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
async function setOld(ids,on){let n=0;for(const id of ids){const c=cards.find(x=>x.id===id);if(!c||!!c.veraltet===on)continue;const u={...c,updatedAt:Date.now()};if(on){u.veraltet=true;u.veraltetAm=Date.now()}else{delete u.veraltet;delete u.veraltetAm}await tx('readwrite',s=>s.put(u));cards[cards.indexOf(c)]=u;n++}render();return n}
function setSel(on){selMode=on;sel.clear();document.body.classList.toggle('selecting',on);$('#selBtn').textContent=on?'Fertig':'Auswählen';selCount();render()}
function selCount(){const n=sel.size;$('#selN').textContent=n?n+' ausgewählt':'Karten antippen';$('#selOld').disabled=$('#selAkt').disabled=!n}
async function removeCard(c){await tx('readwrite',s=>s.delete(c.id));cards=cards.filter(x=>x.id!==c.id);dropUrls(c.id);render()}
async function usage(){try{const e=await navigator.storage.estimate();$('#usage').textContent=cards.length+' Kontakte · belegt ca. '+(e.usage/1048576).toFixed(1)+' MB'}catch(e){$('#usage').textContent=cards.length+' Kontakte'}}

/* ================= images ================= */
function shrink(file,max,q){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*s);cv.height=Math.round(im.naturalHeight*s);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);URL.revokeObjectURL(u);cv.toBlob(b=>b?res(b):rej(new Error('Bild')),'image/jpeg',q)};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('Bild konnte nicht gelesen werden'))};im.src=u})}
const toData=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
const fromData=async d=>(await fetch(d)).blob();

/* ================= tabs ================= */
function showPage(id){if(selMode)setSel(false);document.querySelectorAll('.page').forEach(p=>p.classList.toggle('on',p.id===id));document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.p===id));window.scrollTo(0,0);if(id==='pMe')renderMe();if(id==='pSet')renderSet()}
document.querySelector('.tabs').onclick=e=>{const b=e.target.closest('button');if(b)showPage(b.dataset.p)};

/* ================= list ================= */
/* Status: 'all' alle, 'akt' nur aktuelle, 'old' nur veraltete; leer = Standard aus den Einstellungen */
const statusDef=()=>S.hideOld?'akt':'all',statusNow=()=>filt.status||statusDef();
/* Suche ohne Akzente: zurich, zuerich und Zürich finden dasselbe */
const sFold=s=>foldX(s).replace(/([aou])e/g,'$1');
function filtered(anyStatus){
 const st=anyStatus||/veraltet/i.test($('#q').value)?'all':statusNow();
 const qv=$('#q').value.trim(),q=sFold(qv).split(/\s+/).filter(Boolean),qn=/^[\d+\s()\/-]+$/.test(qv)?qv.replace(/\D/g,'').replace(/^00?/,''):'',now=new Date();
 let r=cards.filter(c=>{
  if(st==='akt'&&c.veraltet||st==='old'&&!c.veraltet)return false;
  if(q.length){const t=sFold(F.map(f=>c[f]||'').join(' '))+(c.veraltet?' veraltet':''),d=t.replace(/[^\d]/g,'');if(!q.every(w=>t.includes(w)||/^\+?\d{3,}$/.test(w)&&d.includes(w.replace(/^\+/,'')))&&!(qn.length>4&&d.includes(qn)))return false}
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
const OLDB='<em class="ob">Veraltet</em>';
const rowHtml=c=>'<button class="row'+(c.veraltet?' old':'')+(sel.has(c.id)?' sel':'')+'" data-id="'+esc(c.id)+'"'+(selMode?' aria-pressed="'+sel.has(c.id)+'"':'')+'><span class="av">'+(selMode&&sel.has(c.id)?'✓':esc(ini(c)))+'</span><span class="ri"><b>'+esc(fullName(c))+'</b><span>'+esc([c.firma,c.ort].filter(Boolean).join(' · ')||c.email||'')+'</span></span>'+(c.veraltet?OLDB:'')+(c.fav?STAR:'')+'</button>';
function render(){
 const uniq=f=>[...new Set(cards.map(c=>c[f]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
 opts($('#fFirma'),uniq('firma'),filt.firma,'Alle Firmen');opts($('#fOrt'),uniq('ort'),filt.ort,'Alle Orte');
 const tags=[...new Set(cards.flatMap(tagsOf))].sort((a,b)=>a.localeCompare(b,'de'));
 $('#tagChips').innerHTML=tags.length?tags.map(t=>'<button type="button" class="chip'+(filt.tags.has(t)?' on':'')+'" data-t="'+esc(t)+'">'+esc(t)+'</button>').join(''):'<span class="hint">Noch keine Tags vergeben.</span>';
 const n=(filt.firma?1:0)+(filt.ort?1:0)+(filt.date?1:0)+(filt.status?1:0)+filt.tags.size;$('#fStatus').value=statusNow();$('#fcount').textContent=n||'';
 const nOld=cards.filter(c=>c.veraltet).length;
 $('#count').textContent=cards.length?cards.length+(cards.length===1?' Kontakt':' Kontakte')+(nOld?' · '+nOld+' veraltet':''):'Karte scannen, prüfen, speichern.';
 // backup reminder
 const days=Math.floor((Date.now()-(S.lastBackup||S.firstUse))/864e5);
 const rm=S.remind&&cards.length>0&&days>=30;$('#remind').classList.toggle('on',rm);
 if(rm)$('#remindTxt').textContent=S.lastBackup?'Letztes Backup vor '+days+' Tagen.':'Noch kein Backup gemacht.';
 const r=filtered(),nHid=statusNow()==='akt'?filtered(true).length-r.length:0;
 const hid=nHid?'<div class="hid"><span>'+nHid+(nHid===1?' veraltete Karte':' veraltete Karten')+' ausgeblendet</span><button class="btn" id="showOld">Anzeigen</button></div>':'';
 if(!cards.length){$('#list').innerHTML='<div class="empty"><b>Noch keine Karten</b>Tippe oben auf «Karte scannen» und fotografiere die erste Visitenkarte.</div>';return}
 if(!r.length){$('#list').innerHTML='<div class="empty"><b>Keine Treffer</b>'+(nHid?'Nur unter den veralteten Karten gefunden.':'Suche oder Filter anpassen.')+'</div>'+hid;if(view==='map')drawMap(false);return}
 let h='';
 const favs=r.filter(c=>c.fav);
 if(favs.length&&!$('#q').value.trim())h+='<div class="sec">'+STAR+'Favoriten</div><div class="box">'+favs.map(rowHtml).join('')+'</div>';
 if(filt.sort==='new'){h+='<div class="sec">Neueste</div><div class="box">'+r.map(rowHtml).join('')+'</div>'}
 else{const g=new Map();for(const c of r){const L=(key(c)[0]||'#').toUpperCase().normalize('NFD')[0],LL=/[A-Z]/.test(L)?L:'#';if(!g.has(LL))g.set(LL,[]);g.get(LL).push(c)}
  for(const [L,list] of g)h+='<div class="sec">'+L+'</div><div class="box">'+list.map(rowHtml).join('')+'</div>'}
 $('#list').innerHTML=h+hid;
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
 const f=$('#eForm').firma.value;$('#dupOld').hidden=!!d.c.veraltet||!f.trim()||!d.c.firma||foldN(f)===foldN(d.c.firma);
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
 let h=(c.veraltet?'<div class="oldbar"><span><b>Veraltet</b>'+(c.veraltetAm?'markiert am '+fmtD(c.veraltetAm):'')+'</span><button class="btn" id="vAkt">Wieder aktuell</button></div>':'')+'<div class="hero'+(c.veraltet?' old':'')+'"><div class="bigav">'+esc(ini(c))+'</div><h3 id="vName">'+esc(fullName(c))+'</h3>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>';
 if(fr||bk)h+='<button class="pill" id="pPhoto" aria-expanded="false">'+IC.card+'Visitenkarte'+IC.chev+'</button><div class="photo" id="photoBox"><img id="phImg" alt="Foto der Visitenkarte" src="'+esc(fr||bk)+'">'+(fr&&bk?'<div class="flip"><button class="on" data-s="'+esc(fr)+'">Vorderseite</button><button data-s="'+esc(bk)+'">Rückseite</button></div>':'')+'</div>';
 h+='<div class="quick">'+(callN?'<a class="qb" href="'+esc(telHref(callN))+'"><i>'+IC.tel+'</i>Anrufen</a>':'')+(c.email?'<a class="qb" href="mailto:'+esc(c.email)+'"><i>'+IC.mail+'</i>E-Mail</a>':'')+(web?'<a class="qb" href="'+esc(web)+'" target="_blank" rel="noopener"><i>'+IC.web+'</i>Website</a>':'')+(addr?'<button class="qb maps" style="border:0;background:none"><i>'+IC.map+'</i>Maps</button>':'')+'</div>';
 h+=grp(kv('','Titel',c.titel)+kv('','Position',c.position)+kv('','Organisation',c.firma));
 h+=grp(kv(IC.tel,'Telefon',c.telefon,telHref(c.telefon))+kv(IC.mob,'Mobile',c.mobil,telHref(c.mobil))+kv(IC.mail,'E-Mail',c.email,c.email?'mailto:'+c.email:'')+kv(IC.web,'Website',c.website?c.website.replace(/^https?:\/\//,''):'',web,1)+kv(IC.li,'LinkedIn',li?'Profil öffnen':'',li,1));
 if(addr)h+='<div class="box"><a class="kv maps" href="#">'+PIN+'<div><small>Adresse</small><span>'+esc(addr)+'</span></div>'+IC.chev+'</a></div>';
 h+=grp((ts.length?'<div class="kv">'+IC.note+'<div><small>Tags</small><div class="tgs">'+ts.map(t=>'<em>'+esc(t)+'</em>').join('')+'</div></div></div>':'')+kv(IC.note,'Notizen',c.notiz)+kv(IC.cal,'Abgelegt',fmtD(c.createdAt)));
 h+='<div class="dacts">'+(li?'':'<a class="btn lin" target="_blank" rel="noopener" href="https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent([c.vorname,c.nachname,c.firma].filter(Boolean).join(' '))+'">Auf LinkedIn suchen</a>')+'<button class="btn gold" id="vAdd">'+IC.person+'Ins Adressbuch</button><button class="btn" id="vShare">Kontakt teilen</button><button class="btn" id="vCopy">Daten kopieren</button>'+(c.veraltet?'':'<button class="btn" id="vOld">Als veraltet markieren</button>')+'<button class="btn del" id="vDel">Kontakt löschen</button></div>'+
  '<div id="confirm"><b>Kontakt wirklich löschen?</b><span class="hint">Das kann nicht rückgängig gemacht werden.</span><div class="dacts"><button class="btn del" id="vDelYes">Ja, löschen</button><button class="btn" id="vDelNo">Abbrechen</button></div></div>';
 $('#vBody').innerHTML=h;
 $('#vFav').innerHTML=c.fav?IC.star:IC.star0;$('#vFav').setAttribute('aria-pressed',!!c.fav);
 const pp=$('#pPhoto');if(pp)pp.onclick=()=>{const o=$('#photoBox').classList.toggle('on');pp.setAttribute('aria-expanded',o)};
 const fl=document.querySelector('.flip');if(fl)fl.onclick=e=>{const b=e.target.closest('button');if(!b)return;$('#phImg').src=b.dataset.s;fl.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b))};
 document.querySelectorAll('#vBody .maps').forEach(el=>el.onclick=e=>{e.preventDefault();openMaps(c)});
 const vo=$('#vOld'),va=$('#vAkt'),flag=on=>async()=>{try{await setOld([c.id],on);openView(c.id);status(on?'Als veraltet markiert.':'Wieder als aktuell markiert.',2200)}catch(e){status('Speichern fehlgeschlagen.')}};if(vo)vo.onclick=flag(true);if(va)va.onclick=flag(false);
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
function vcard(c,withNote=true){return['BEGIN:VCARD','VERSION:3.0','N:'+ve(c.nachname)+';'+ve(c.vorname)+';;'+ve(c.titel)+';','FN:'+ve(fullName(c)),c.firma&&'ORG:'+ve(c.firma),c.position&&'TITLE:'+ve(c.position),c.email&&'EMAIL;TYPE=INTERNET,WORK:'+c.email,c.telefon&&'TEL;TYPE=WORK,VOICE:'+c.telefon,c.mobil&&'TEL;TYPE=CELL:'+c.mobil,c.website&&'URL:'+href(c.website),c.linkedin&&'X-SOCIALPROFILE;TYPE=linkedin:'+c.linkedin,(c.strasse||c.ort||c.plz)&&'ADR;TYPE=WORK:;;'+ve(c.strasse)+';'+ve(c.ort)+';;'+ve(c.plz)+';',withNote&&(c.notiz||c.tags||c.veraltet)&&'NOTE:'+ve([c.veraltet&&'VERALTET',c.notiz,c.tags&&'Tags: '+c.tags].filter(Boolean).join(' | ')),'END:VCARD'].filter(Boolean).join('\r\n')}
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
 $('#hideOldSw').checked=!!S.hideOld;const nO=cards.filter(c=>c.veraltet).length;$('#oldInfo').textContent=(nO?nO+(nO===1?' Karte ist':' Karten sind')+' als veraltet markiert.':'Noch keine Karte als veraltet markiert.')+' Ausgeblendete Karten bleiben gespeichert und sind im Backup dabei.';
 $('#remindSw').checked=!!S.remind;
 $('#lastBak').textContent=S.lastBackup?'Letztes Backup: '+fmtD(S.lastBackup):'Noch kein Backup gespeichert.';
 usage();
}
$('#fsSeg').onclick=e=>{const b=e.target.closest('button');if(!b)return;S.fs=+b.dataset.f;saveS();applyFs()};
$('#fieldToggles').onchange=e=>{const k=e.target.dataset.k;if(!k)return;S.hidden=S.hidden.filter(x=>x!==k);if(!e.target.checked)S.hidden.push(k);saveS()};
$('#hideOldSw').onchange=e=>{S.hideOld=e.target.checked;filt.status='';saveS();render()};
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
   const o={};for(const k of F)o[k]=String(c[k]||'');o.id=id;o.createdAt=+c.createdAt||Date.now();o.updatedAt=ts||Date.now();o.fav=ex?!!(ex.fav||c.fav):!!c.fav;if(c.veraltet){o.veraltet=true;o.veraltetAm=+c.veraltetAm||ts||Date.now()}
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
/* QR-Code auf der fotografierten Karte (vCard/MeCard oder Weblink) */
function cardQr(cv){try{if(!window.jsQR)return null;const k=Math.min(1,1200/Math.max(cv.width,cv.height)),t=document.createElement('canvas');t.width=Math.round(cv.width*k);t.height=Math.round(cv.height*k);const x=t.getContext('2d',{willReadFrequently:true});x.drawImage(cv,0,0,t.width,t.height);const d=x.getImageData(0,0,t.width,t.height),q=jsQR(d.data,d.width,d.height,{inversionAttempts:'dontInvert'}),s=q&&q.data||'';
 if(/BEGIN:VCARD|^MECARD:/i.test(s)){const o=/^MECARD:/i.test(s)?parseMecard(s):parseVcard(s);for(const k of ['telefon','mobil'])if(o[k])o[k]=fmtTel(o[k]);if(!o.mobil&&o.telefon&&MOBRX.test(numOf(o.telefon))){o.mobil=o.telefon;o.telefon=''}for(const k of ['nachname','vorname']){const p=String(o[k]||'').split(/\s*,\s*/);if(p.length>1){o[k]=p[0];o.titel=[o.titel,...p.slice(1)].filter(Boolean).join(', ')}}if(o.nachname)o.nachname=deCaps(o.nachname);o.vcard=true;return o}if(/linkedin\.com\/in\//i.test(s))return{linkedin:s.trim()};return null}catch(e){return null}}
async function ocrRead(img,sparse){
 const w=await getOcr();
 try{await w.setParameters({tessedit_pageseg_mode:sparse?'11':'6'})}catch(e){}
 const {data}=await w.recognize(img,{},{text:true,blocks:true});
 return ocrText(data);
}
const score=t=>(t.match(/[\p{L}\d@+]/gu)||[]).length-(t.match(/[^\p{L}\d\s@+.,:\/()&'-]/gu)||[]).length*3;
async function scan(file,side){
 side=side||'front';
 const inEdit=$('#edit').classList.contains('on');
 statusHold(side==='back'?'Rückseite wird gelesen …':'Karte wird gesucht …');$('#scanBtn').disabled=true;
 let text='',photo=file,best=null,qrC=null;
 try{
  const ci=await cardImages(file);if(ci.photo)photo=ci.photo;
  const kb=buildKB(cards),qr=cardQr(ci.gray);
  text=await ocrRead(ci.gray);best=parseText(text,kb);
  /* fehlt Wichtiges, ein zweites Mal lesen: Schwarzweiss-Bild, einzelne Textstellen */
  if(score(text)<60||fieldScore(best)<5){
   statusHold('Karte wird genauer gelesen …');const t2=score(text)<60?await ocrRead(ci.bw):await ocrRead(ci.gray,true),b2=parseText(t2,kb);
   if(score(text)<60&&score(t2)>score(text)*1.15&&fieldScore(b2)>=fieldScore(best)){text=t2;const o=best;best=b2;fillGaps(best,o)}else fillGaps(best,b2)}
  if(qr){best=mergeQr(best,qr);if(qr.vcard&&qr.nachname){delete qr.vcard;qrC=qr}}
  text=text.trim();
 }catch(e){text='';best=null}
 $('#scanBtn').disabled=false;
 const good=score(text)>=25&&/[@\d]/.test(text)||!!(best&&best.nachname&&fieldScore(best)>2);
 pend[side]=photo;texts[side]=good?text:'';
 if(!inEdit){openEdit(null,{ocrOpen:!good})}else{phRender();$('#pasteTxt').value=[texts.front,texts.back].filter(Boolean).join('\n\n');lineMap()}
 if(good){fill(best||parseText(text,buildKB(cards)),side==='back'||inEdit);lineMap()}
 if(qrC&&!editingId)fill(qrC);
 if(side==='front'&&!pend.back)status(good?'Bitte prüfen. Hat die Karte eine Rückseite? Oben «Rückseite scannen».':'Schlecht lesbar – näher fotografieren oder «Text scannen» nutzen.',6000);
 else status(good?'Rückseite ergänzt – bitte prüfen.':'Rückseite gespeichert, Text nicht lesbar.',4500);
}
function useQr(data){
 let o={};
 if(/BEGIN:VCARD/i.test(data))o=parseVcard(data);
 else if(/^MECARD:/i.test(data))o=parseMecard(data);
 else if(/linkedin\.com\/in\//i.test(data))o={linkedin:data.trim()};
 else if(/^https?:\/\//i.test(data))o={website:data.trim()};
 else o=parseText(data,buildKB(cards));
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
 if(selMode)setSel(false);$('#selBtn').hidden=v==='map';$('#selBtn').parentNode.style.display=v==='map'?'none':'';view=v;document.querySelectorAll('#vSeg button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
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
  const icon=L.divIcon({className:'',html:'<div class="mk'+(list.every(c=>c.veraltet)?' old':'')+'"><span>'+esc(list.length>1?list.length:ini(list[0]))+'</span></div>',iconSize:[38,38],iconAnchor:[19,38],popupAnchor:[0,-34]});
  const html='<div class="pop">'+list.map(c=>'<b>'+esc(fullName(c))+(c.veraltet?' '+OLDB:'')+'</b><span>'+esc([c.position,c.firma].filter(Boolean).join(' · '))+'</span><span>'+esc(addrQ(c))+'</span><button data-id="'+esc(c.id)+'">Kontakt öffnen</button>').join('<hr>')+'</div>';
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
$('#parseBtn').onclick=()=>{const t=$('#pasteTxt').value;if(!t.trim())return;fill(parseText(t,buildKB(cards)));lineMap();status('Felder ausgefüllt – bitte prüfen.')};
$('#eCancel').onclick=closeEdit;
$('#eSave').onclick=doSave;
$('#eForm').onsubmit=e=>{e.preventDefault();doSave()};
$('#eForm').oninput=e=>{if(['vorname','nachname','firma'].includes(e.target.name))liHref();if(['vorname','nachname','firma','email','mobil','telefon'].includes(e.target.name))liveDup()};
$('#dupMerge').onclick=mergeDup;
$('#dupOpen').onclick=()=>{const id=$('#dup').dataset.id;closeEdit();openView(id)};
$('#dupOld').onclick=async()=>{const id=$('#dup').dataset.id,d=cards.find(x=>x.id===id);if(!d)return;const n=$('#eForm').notiz,t='Früher bei: '+d.firma;if(!n.value.includes(t))n.value=[n.value.trim(),t].filter(Boolean).join('\n');dupOk=true;$('#dup').classList.remove('on');await doSave();if($('#edit').classList.contains('on'))return;try{await setOld([id],true);status('Gespeichert. Die bisherige Karte ist als veraltet markiert.',4000)}catch(e){status('Neue Karte gespeichert, bisherige konnte nicht markiert werden.')}};
$('#dupNew').onclick=()=>{dupOk=true;$('#dup').classList.remove('on');doSave()};
$('#vBack').onclick=()=>{$('#view').classList.remove('on');cur=null};
$('#vEdit').onclick=()=>{texts={front:'',back:'',raw:''};pend={front:null,back:null};openEdit(cur)};
$('#list').onclick=e=>{if(e.target.closest('#showOld')){filt.status=statusDef()==='all'?'':'all';render();return}const b=e.target.closest('.row');if(!b)return;if(!selMode)return openView(b.dataset.id);const id=b.dataset.id,on=!sel.has(id);on?sel.add(id):sel.delete(id);document.querySelectorAll('#list .row').forEach(r=>{if(r.dataset.id!==id)return;r.classList.toggle('sel',on);r.setAttribute('aria-pressed',on);r.querySelector('.av').textContent=on?'✓':ini(cards.find(c=>c.id===id))});selCount()};
$('#selBtn').onclick=()=>setSel(!selMode);
const selDo=on=>async()=>{const ids=[...sel];try{const n=await setOld(ids,on);setSel(false);status(n+(n===1?' Karte':' Karten')+(on?' als veraltet markiert.':' wieder aktuell.'),3000)}catch(e){status('Speichern fehlgeschlagen.')}};
$('#selOld').onclick=selDo(true);$('#selAkt').onclick=selDo(false);
$('#q').oninput=render;
$('#fBtn').onclick=()=>{const o=$('#fbox').classList.toggle('on');$('#fBtn').setAttribute('aria-expanded',o)};
$('#fFirma').onchange=e=>{filt.firma=e.target.value;render()};
$('#fOrt').onchange=e=>{filt.ort=e.target.value;render()};
$('#fDate').onchange=e=>{filt.date=e.target.value;render()};
$('#fStatus').onchange=e=>{const v=e.target.value;filt.status=v===statusDef()?'':v;render()};
$('#fSort').onchange=e=>{filt.sort=e.target.value;render()};
$('#tagChips').onclick=e=>{const b=e.target.closest('.chip');if(!b)return;const t=b.dataset.t;filt.tags.has(t)?filt.tags.delete(t):filt.tags.add(t);render()};
$('#fReset').onclick=()=>{filt={firma:'',ort:'',date:'',status:'',sort:filt.sort,tags:new Set()};$('#fDate').value='';$('#q').value='';render()};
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
