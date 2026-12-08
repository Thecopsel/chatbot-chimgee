import {mentionsProductCode} from './product-catalog.js';
import { normalize } from './bot.js';
import { publicStore } from './data/shop.js';
// Checkout is on the web; do not collect names/phones in Messenger.
export function requestFlow(message, history) {
 const q=normalize(message),previous=history.findLast(x=>x.role==='assistant')?.flow;
 const status=/zahialg.*(?:tolov|tuluv|yavts|haana|status|belen|garsan)|huselt.*(?:tolov|tuluv|yavts)|order status/.test(q);
 const purchase=!/hemj|razmer|tseej|belhuus|tashaa/.test(q) && /\b(?:yaa?j|herhen)\b.*(?:avah|avdag|avch|zahial)/.test(q);
 const chosen=mentionsProductCode(message)||history.findLast(x=>x.role==='assistant')?.topicId?.startsWith('product:')||/\b(?:ene|ter|eniig|teriig)\b/.test(q);
 const intent=chosen&&/\b(?:avya|avii|avmaar|avay|aviy)\b/.test(q) || purchase || /zahialga (?:og|ug)|zahialmaar|zahialg.*(?:hiiy|hiiye|hiih|uguh|ugmuur)|zahialya|zahialay|yaa?j.*zahial|haana.*zahial/.test(q);
 if(!intent&&!status&&previous?.kind!=='order')return null;
 const url=publicStore().orderUrl;
 return {mode:'local',responseVersion:8,kind:'order_link',topicId:status?'orders-6':'orders-1',suggestions:[],reply:status?`Захиалгынхаа явцыг Чимгээ · 9912 9016-аас лавлаарай.\nЗахиалгын хэсэг: ${url}`:`Захиалгаа манай сайтын энэ хэсгээс өгөөрэй:\n${url}`};
}
