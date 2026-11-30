// Interpret noisy shopping questions without inferring exact sizes or live inventory.
import { normalize } from './bot.js';
function near(a,b) {
 if(a===b)return true;if(Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,errors=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++errors>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++;}return errors+a.length-i+b.length-j<=1;
}
export function shoppingIntent(message,history=[]) {
 const q=normalize(message),words=q.split(' ');
 const has=(...aliases)=>words.some(w=>aliases.some(a=>w===a||(a.length>=4&&w.startsWith(a))||(a.length>=5&&w.length>=5&&near(w,a))));
 const garment=has('deel','hunnu','hunuu','hunnuu','huvtsas','huwtsas');
 const female=has('emegtei','emgtei','emegte','emegti'),male=has('eregtei','eregte'),child=has('huuhdiin','huuhed');
 const silk=has('torgon','torgo','torgn'),thin=has('nimgen','nimge','nimgn'),hunnu=has('hunnu','hunuu','hunnuu');
 const heightMatch=message.match(/(?:^|[^\d])(1[2-9]\d|2[0-2]\d)\s*(?:cm|sm|см|сантиметр)?(?=$|[^\d])/i);
 const weightMatch=message.match(/(?:^|[^\d])(\d{2,3}(?:[.,]\d+)?)\s*(?:kg|кг)(?=$|[^a-zа-я])/i);
 const hasNumbers=Boolean(heightMatch||weightMatch);
 const sizingContext=history.findLast(x=>x.role==='assistant')?.topicId?.startsWith('sizes-');
 const measurements=message.match(/^\s*(\d{2,3})[ ,/]+(\d{2,3})[ ,/]+(\d{2,3})\s*(?:см|cm)?\s*$/i);
 const result=(reply,extra={})=>({mode:'local',responseVersion:5,kind:'shopping',suggestions:[],reply,...extra});
 if(sizingContext && measurements) return result(`Цээж ${measurements[1]}, бэлхүүс ${measurements[2]}, ташаа ${measurements[3]} см гэж ойлголоо. Аль загварын хэмжээний хүснэгттэй харьцуулах вэ?`,{topicId:'sizes-1'});
 const label=[female?'Эмэгтэй':male?'Эрэгтэй':child?'Хүүхдийн':'',thin?'нимгэн':'',silk?'торгон':'',hunnu?'Хүннү':'','дээл'].filter(Boolean).join(' ');
 const catalogQuery=[female?'эмэгтэй':male?'эрэгтэй':child?'хүүхдийн':'',silk?'торгон':'',hunnu?'Хүннү':'','дээл'].filter(Boolean).join(' ');
 if(hasNumbers&&(garment||female||male||child||silk||thin||sizingContext)) {
   const facts=[heightMatch?heightMatch[1]+' см':'',weightMatch?weightMatch[1]+' кг':''].filter(Boolean).join(', ');
   return result(`${facts} гэж ойлголоо. Яг размер сонгоход цээж, бэлхүүс, ташааны хэмжээсээ см-ээр хэлээрэй.`,{topicId:'sizes-1',catalogQuery,shoppingSummary:label});
 }
 if(hunnu&&garment)return result('Хүннү дээл сонирхож байна гэж ойлголоо. Эмэгтэй эсвэл эрэгтэй загвар уу?',{catalogQuery,shoppingSummary:label});
 if((female||male||child)&&(silk||thin)&&garment)return result(`${label} сонирхож байна гэж ойлголоо. Өнгө, размерын хүсэлтээ хэлээрэй.`,{catalogQuery,shoppingSummary:label});
 if(/(?:zagvar|deel|huvtsas).*(?:songoh|songolt|zuvlu|tusla)/.test(q)&&!hasNumbers)return result('Өдөр тутамд эсвэл баярт өмсөх үү? Өнгө, төсвийн хүсэлтээ хэлээрэй.',{topicId:'conversation:recommend'});
 return null;
}
