import {wordVariants,joinedPhrases} from './data/writing-variants.js';
// Bounded retail-language normalization. Product codes and numbers are never fuzzy-corrected.
const alphabet={а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'j',з:'z',и:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',ө:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ү:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sh',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya'};
const variants={...wordVariants,sainbnuu:'sain uu',snbnu:'sain uu',snbnuu:'sain uu',bainuu:'baina uu',bainauu:'baina uu',udriinmend:'udriin mend',ugluuniimend:'ugluunii mend',oroinmend:'oroin mend',zahialya:'zahialya',hayg:'hayag',hyag:'hayag',hyg:'hayag',haanaa:'haana',bdag:'baidag',bdagiin:'baidag',bdiin:'baidag',baidgiin:'baidag',baidgiim:'baidag',dugar:'dugaar',dugr:'dugaar',utsny:'utas',utasny:'utas',utsnii:'utas',vne:'une',hvrgelt:'hurgelt',hvrgelttei:'hurgelttei',razmr:'razmer',razmir:'razmer',zahialg:'zahialga',zahialii:'zahialya',zahialiy:'zahialya',zahialay:'zahialya',sainuu:'sain uu',sainu:'sain uu',sainbainuu:'sain baina uu',snu:'sain uu',bnuu:'bnu',tutmiin:'tutam',tutmynh:'tutam',ongoihoor:'ongoih'};
const joined=new Map(joinedPhrases.map(phrase=>[phrase.replace(/ /g,''),phrase]));
const vocabulary=['utas','unee','belen','uldegdel','hayag','hurgelt','zahialga','razmer','hemjee','dugaar','material','emegtei','eregtei','huuhdiin','torgon','nimgen','hunnu','zagvar','huvtsas','bairshil','ajillah','ongoih','delguur','butsaalt','butsaah','solilt','solih','tulbur','daavuu','oyodol','archilgaa','ugaah'];
const exact=new Set(vocabulary);
const known=new Set(['zaavar','zasvar','beleg']);
export function registerKnownWords(texts){for(const text of texts)for(const word of text.normalize('NFKC').toLowerCase().replace(/[а-яёөү]/g,c=>alphabet[c]).replace(/w/g,'v').replace(/kh/g,'h').split(/[^a-z0-9%]+/))if(word)known.add(word);memo.clear();}
function oneEdit(a,b){
 if(Math.abs(a.length-b.length)>1)return false;
 if(a.length===b.length){const diff=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i])diff.push(i);return diff.length===1||diff.length===2&&diff[1]===diff[0]+1&&a[diff[0]]===b[diff[1]]&&a[diff[1]]===b[diff[0]];}
 const short=a.length<b.length?a:b,long=a.length<b.length?b:a;let i=0,j=0,errors=0;while(i<short.length&&j<long.length){if(short[i]===long[j]){i++;j++;}else{if(++errors>1)return false;j++;}}return true;
}
const memo=new Map();
function word(value){
 if(joined.has(value))return joined.get(value).split(' ').map(word).join(' ');
 if(variants[value])return variants[value];
 if(!/\d/.test(value)){const folded=value.replace(/([a-z])\1{2,}/g,'$1$1');if(folded!==value){if(variants[folded]||exact.has(folded)||known.has(folded))return word(folded);const candidates=vocabulary.filter(v=>oneEdit(folded,v));if(candidates.length===1)return candidates[0];}}
 if(value.length<5||/\d/.test(value)||exact.has(value)||known.has(value))return value;
 if(memo.has(value))return memo.get(value);
 const matches=vocabulary.filter(v=>oneEdit(value,v));
 const result=matches.length===1?matches[0]:value;
 if(memo.size>=500)memo.clear();memo.set(value,result);return result;
}
// Phone-keyboard habits: x for х, c for ц, 4 for ч, 6 for ш. Sizes and product codes stay as typed.
const latinX=new Set(['xs','xl','xxs','xxl','xxxs','xxxl','max','text','fax','box','sex','next','six','taxi','tax','luxury','fix','mix','extra','express','facebook']);
function chatSpelling(value){
 if(/^[46][aeiou]/.test(value)&&!/^[46](?:iin|n|d|t|oo|uu)$/.test(value))value=(value[0]==='4'?'ch':'sh')+value.slice(1);
 if(/\d/.test(value)||latinX.has(value))return value;
 return value.replace(/x/g,'h').replace(/^c(?=ag|eej|en[ht]|am[ct]|uv|ud|ah|ai)/,'ts').replace(/^tsamc/,'tsamts');
}
export function normalize(text){
 const clean=text.normalize('NFKC').toLowerCase().replace(/[а-яёөү]/g,c=>alphabet[c]).replace(/w/g,'v').replace(/kh/g,'h').replace(/[^a-z0-9%]+/g,' ').trim().replace(/\s+/g,' ').replace(/[^ ]+/g,chatSpelling);
 return clean.split(' ').map(word).join(' ').replace(/\bhaan(?=\s+(?:baidag|bdag|baidgiin)\b)/g,'haana').replace(/\bhaan(?:a)?(?:baidag|bdag|baidgiin)\b/g,'haana baidag');
}
