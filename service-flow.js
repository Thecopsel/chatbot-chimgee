import { normalize } from './bot.js';
import { publicStore } from './data/shop.js';
// Checkout is on the web; do not collect names/phones in Messenger.
export function requestFlow(message, history) {
 const q=normalize(message),previous=history.findLast(x=>x.role==='assistant')?.flow;
 const status=/zahialg.*(?:tolov|tuluv|yavts|haana|status)|huselt.*(?:tolov|tuluv|yavts)|order status/.test(q);
 const purchase=!/hemj|razmer|tseej|belhuus|tashaa/.test(q) && /\b(?:yaa?j|herhen)\b.*(?:avah|avdag|avch|zahial)/.test(q);
 const intent=purchase || /zahialga og|zahialg.*(?:hiiy|hiiye|hiih|uguh|ugmuur)|zahialya|zahialay|yaa?j.*zahial|haana.*zahial/.test(q);
 if(!intent&&!status&&previous?.kind!=='order')return null;
 const url=publicStore().orderUrl;
 return {mode:'local',responseVersion: 7,kind:'order_link',topicId:status?'orders-6':'orders-1',suggestions:[],reply:status?`Өөрийн хүсэлтийн төлөвийг эндээс хараарай:\n${url}?view=orders\nӨөр төхөөрөмжөөс бол хадгалсан баримтын холбоосоо нээнэ.`:`Захиалгын хүсэлтээ энд илгээгээрэй:\n${url}\nЗагвар, өнгө, хэмжээсээ бичнэ. Чимгээ эзэн шалгаад баталгаажуулна.`};
}
