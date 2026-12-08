// Synthetic spelling fixtures, never customer chat exports or generated business facts.
import {shopTopics} from '../data/shop.js';
import {writeFileSync} from 'node:fs';
const abc={а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'j',з:'z',и:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',ө:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ү:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sh',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya'};
const latin=s=>s.toLowerCase().replace(/[а-яёөү]/g,c=>abc[c]);
const words=s=>s.split(/(\s+)/);
const abbreviate=s=>words(s).map(w=>({baidag:'bdg',baigaa:'bga',baina:'bn',yamar:'ymar',hayag:'hayg',utasnii:'utsnii',hurgelt:'hvrgelt',dugaar:'dugr',zahialga:'zahialg',razmer:'razmr'}[w]||w)).join('');
function change(s,repeat){let done=false;return words(s).map(w=>{if(done||/\d/.test(w)||!/^[a-z]{5,}$/.test(w))return w;done=true;return repeat?w.slice(0,2)+w[1]+w.slice(2):w.slice(0,1)+w[2]+w[1]+w.slice(3);}).join('');}
const rows=[];
for(const t of shopTopics){
 const seeds=new Set([t.title,...t.aliases,...[' талаар мэдээлэл өгөөч',' талаар тайлбарлаач',' талаар асуух гэсэн юм'].map(s=>t.title+s)]);
 for(const seed of seeds){const l=latin(seed);const forms={original:seed,latin:l,mixed:words(seed).map((w,i)=>i%4===0?latin(w):w).join(''),abbreviated:abbreviate(l),joined:l.replace(/\s+/g,''),repeated:change(l,true),typo:change(l,false)};
 for(const [form,text]of Object.entries(forms))rows.push({topicId:t.id,seed,form,text});
 }
}
writeFileSync(new URL('../data/faq-variants.json',import.meta.url),JSON.stringify({origin:'synthetic; reviewed shop topics; no private chats; no new business facts',topics:shopTopics.length,rows},null,2)+'\n');
console.log(JSON.stringify({topics:shopTopics.length,seeds:new Set(rows.map(r=>r.topicId+'|'+r.seed)).size,variants:rows.length}));
