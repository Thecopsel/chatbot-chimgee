// Questions about services the shop has not published facts for.
// Name what was asked and route it to the owner; never promise availability or prices.
import { normalize } from './bot.js';
import { publicStore } from './data/shop.js';

// Unnamed countryside requests stay with the delivery topic, which asks for the destination.
const places=[
 ['Дархан',/\bdarhan\w*/],['Эрдэнэт',/\berdenet\w*/],['Архангай',/\barhangai\w*/],['Өвөрхангай',/\b[ou]v[ou]rhangai\w*/],
 ['Баянхонгор',/\bbayanhongor\w*/],['Баян-Өлгий',/\bbayan ?[ou]lgii\w*/],['Булган',/\bbulgan\w*/],['Говь-Алтай',/\bgovi? ?altai\w*/],
 ['Дорноговь',/\b(?:dornogov|sainshand)\w*/],['Дорнод',/\bdornod\w*/],['Дундговь',/\bdundgov\w*/],['Завхан',/\bzavhan\w*/],
 ['Өмнөговь',/\b(?:[ou]mn[ou]gov|dalanzadgad)\w*/],['Сэлэнгэ',/\bselenge\w*/],['Увс',/\buvs\b/],['Ховд',/\bhovd\w*/],
 ['Хөвсгөл',/\b(?:h[ou]vsg[ou]l|m[ou]r[ou]n\b)\w*/],['Хэнтий',/\bhentii\w*/],
 ['Солонгос',/\b(?:solongos\w*|korea)\b/],['Япон',/\b(?:yapon\w*|japan)\b/],['Америк',/\b(?:amerik\w*|america|usa)\b/],
 ['Хятад',/\b(?:hyatad\w*|china)\b/],['Герман',/\b(?:german\w*|germany)\b/],['Австрали',/\b(?:avstrali\w*|australia)\b/],
 ['Канад',/\b(?:kanad\w*|canada)\b/],['Гадаад',/\b(?:gadaad\w*|abroad|international)\b/]
];
const sending=/\b(?:r[uo]u?|l[uo]u?|yavuul\w*|yvuul\w*|hurg\w*|ilgee\w*|unaa\w*|avtobus\w*|shuudan\w*|kargo\w*|cargo|ship\w*|deliver\w*)\b/;
const made=(topicId,reply,extra={})=>({mode:'local',responseVersion:8,kind:'service',topicId,suggestions:[],reply,...extra});

export function serviceQuestion(message) {
 const q=normalize(message),{phone,website,ruralDelivery}=publicStore();
 const call=`Чимгээ · ${phone} 📞`;

 if(/\b(?:store ?pay\w*|l[iy][zs][ie]ng\w*|leasing|hesegchil\w*|hesegchlen\w*|huvaaj t[ou]l\w*|zeel(?:eer|er)\b)/.test(q))
  return made('service:installment',`Storepay, лизинг эсвэл хувааж төлөх боломжтой эсэхийг захиалахаас өмнө лавлаарай.\n${call}`);
 if(/\b(?:q ?pay\w*|social ?pay\w*|mon ?pay\w*)\b|\bkart(?:aar|aa)? (?:t[ou]l|unsh)/.test(q))
  return made('service:payment',`QPay эсвэл картаар төлөх боломжтой эсэхийг төлбөр хийхээс өмнө лавлаарай.\n${call}`);

 if(/\bturees\w*|\brent(?:al)?\b/.test(q)&&!/\b(?:bair|oron|suuts|mashin|gazar|oros|ofis|office)\w*/.test(q))
  return made('service:rental',`Хувцас түрээслэх боломж, нөхцөлийг Чимгээгээс лавлаарай: ${phone} 📞`);

 if(sending.test(q)) {
  const place=places.find(([,pattern])=>pattern.test(q));
  const abroad=place&&places.indexOf(place)>=places.findIndex(([name])=>name==='Солонгос');
  if(place&&!abroad&&ruralDelivery)return made('service:shipping',`${place[0]}: ${ruralDelivery}.\nИлгээх хугацаа, унааг Чимгээтэй тохироорой: ${phone} 📞`);
  if(place)return made('service:shipping',`${place[0]}: хүргэх боломж, үнэ, хугацааг захиалахаас өмнө тохироорой.\n${call}`);
  if(/\bunaan[da]\w*/.test(q)&&/\b(?:tavi|yavuul|ilgee|[ou]g)\w*/.test(q))
   return made('service:shipping',`Унаанд тавьж өгөх боломж, үнийг тохироорой: ${call}\nХаашаа явуулах вэ?`);
 }

 const item=/\bgutal\b|\bgutliin\b|\bshoes?\b|\bboots?\b/.test(q)?'Гутал':/\bmalgai\b|\bhats?\b/.test(q)?'Малгай':null;
 const selling=/\b(?:bga|bgaa|bgaayu|bnu|bn|bna|bain\w*|baigaa|baidag|bii|zar\w*|une|uniin|hed|avah|avya|avmaar|have|sell)\b/.test(q);
 const styling=/\b(?:hosl\w*|zoh\w*|taar\w*|ugaa\w*|avchr\w*|bogin\w*|yamar)\b/.test(q);
 // kind "shopping" keeps the live website lookup first, so newly listed items are found.
 if(item&&selling&&!styling)return made('service:accessory',`${item} одоо байгаа эсэхийг сайтын дэлгүүрээс хараарай, эсвэл Чимгээгээс лавлаарай: ${phone} 📞\n${new URL('?view=shop',website).href}`,{kind:'shopping'});
 return null;
}
