// Match known media references and exact product codes; do not pretend to understand pixels.
import { normalize } from './bot.js';
export const IMAGE_TTL = 30 * 60 * 1000;
export function mediaReference(value) {
 try {
  const url=new URL(value);
  if(url.protocol!=='https:' || url.port || url.username || url.password)return null;
  if(url.hostname==='fbcdn.net'||url.hostname.endsWith('.fbcdn.net')){
   const file=url.pathname.split('/').pop();
   return /^\d+(?:_\d+){1,5}_[a-z]\.(?:jpg|jpeg|png|webp)$/i.test(file||'')?'meta:'+file:null;
  }
  if(url.hostname==='lookaside.fbsbx.com' && /^\d{6,40}$/.test(url.searchParams.get('id')||''))return 'meta-id:'+url.searchParams.get('id');
  if(['chimegee.mn','www.chimegee.mn'].includes(url.hostname) && /\.(?:jpe?g|png|webp)$/i.test(url.pathname))return 'site:'+url.pathname;
 }catch{}
 return null;
}
export function messageImage(message,at=Date.now()) {
 const images=(message.attachments||[]).filter(item=>item?.type==='image');
 if(!images.length)return null;
 return {at,references:[...new Set(images.map(item=>mediaReference(item.payload?.url)).filter(Boolean))].slice(0,10)};
}
export function productCodes(text) {
 const codes=[...text.matchAll(/(?:^|[^\p{L}\p{N}])([A-Z]{1,4}[-_]\d{1,8})(?![\p{L}\p{N}])/giu)].map(x=>x[1].toUpperCase());
 for(const match of text.matchAll(/(?:^|\s)(?:код|sku|code)\s*[:#-]?\s*([A-Za-z0-9_-]{2,24})/giu))codes.push(match[1].toUpperCase());
 return [...new Set(codes)].slice(0,5);
}
export function refersToImage(message) {
 const q=normalize(message);
 return /\b(?:ene\w*|ter\w*|zurag\w*|zurg\w*)\b/.test(q) || q.split(' ').length<=6 && /une|uniin|unetei|belen|uldegdel|razmer|hemje|material|ongo|ungu|price|size|stock/.test(q);
}
export const imageAcknowledgement = () => ({mode:'local',responseVersion:8,kind:'image_received',reply:'Зургийг хүлээн авлаа. Энэ загварын үнэ, размер эсвэл бэлэн байдлын алийг мэдэхийг хүсэж байна вэ?',suggestions:[]});
export async function answerImageQuestion(message, history, image, env) {
 const codes=productCodes(message);
 try {
  if(env.MESSAGE_SESSIONS && image.references.length){
   const posts=env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('page-post-library'));
   const response=await posts.fetch('https://internal/posts-match-image',{method:'POST',body:JSON.stringify({references:image.references})});
   const data=await response.json();if(!codes.length && data.match?.productCodes)codes.push(...data.match.productCodes);
  }
  const unique=[...new Set(codes)];
  if(env.MESSAGE_SESSIONS && unique.length===1){
   const site=env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('website-library'));
   const response=await site.fetch('https://internal/website-search',{method:'POST',body:JSON.stringify({message,history:[],lookupQuery:unique[0]})});
   const data=await response.json(),answer=data.result;
   const codeMatches=answer && productCodes(answer.reply);
   const question=normalize(message);
   const hasFact=/une|price/.test(question)?/\d[\d ,.]*\s*(?:₮|MNT|төгрөг)/i.test(answer?.reply||''):/belen|stock|uldegdel/.test(question)?/(?:бэлэн байна|бэлэн биш|үлдэгдэл\s*[:：]\s*\d|InStock|OutOfStock|PreOrder)/i.test(answer?.reply||''):false;
   if(answer?.kind==='website' && codeMatches.length===1 && codeMatches[0]===unique[0] && hasFact && !/баталгаажаагүй|жишиг|демо|demo/i.test(answer.reply))return {...answer,responseVersion:8,kind:'image_answer'};
  }
 }catch{/* Unknown images or unavailable sources go to staff, never to guessed prices. */}
 return {mode:'local',responseVersion:8,kind:'image_handover',reply:'Энэ зургийн загвар, үнийг ажилтан баталгаажуулах шаардлагатай. Чимгээ · 9912 9016. 📞',suggestions:[],requestHandover:true};
}
