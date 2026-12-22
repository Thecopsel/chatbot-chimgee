// Interpret noisy shopping questions without inferring exact sizes or live inventory.
import { normalize } from './bot.js';
import { publicStore } from './data/shop.js';
function near(a,b) {
 if(a===b)return true;if(Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,errors=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++errors>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++;}return errors+a.length-i+b.length-j<=1;
}
// "200 myngand", "200k", "1.5 сая", "200,000₮" are money, never centimetres.
export function moneyAmounts(text) {
 const q=text.normalize('NFKC').toLowerCase().replace(/(\d)[, ](?=\d{3}(?:\D|$))/g,'$1');
 return [...q.matchAll(/(\d+(?:[.,]\d+)?)\s*(мянг|м[ыи]нг|m(?:ya|y|ia|i)ng|[kк](?!\p{L})|сая|saya)?/gu)]
  .map(([,number,unit])=>Math.round(Number(number.replace(',','.'))*(!unit?1:/^(?:сая|saya)$/.test(unit)?1e6:1e3)))
  .filter(n=>n>=10000&&n<=10000000);
}
// The published chest/waist/hip chart (cm). The largest measurement decides, so nothing is tight.
const sizeChart=[['XS',82,64,88],['S',88,70,94],['M',94,76,100],['L',100,82,106],['XL',108,90,114]];
export function approximateSize(chest,waist,hip) {
 if(chest<78||waist<60||hip<84)return null;
 return sizeChart.find(([,c,w,h])=>chest<=c&&waist<=w&&hip<=h)?.[0]||null;
}
export function shoppingIntent(message,history=[]) {
 const q=normalize(message),words=q.split(' ');
 const has=(...aliases)=>words.some(w=>aliases.some(a=>w===a||(a.length>=4&&w.startsWith(a))||(a.length>=5&&w.length>=4&&near(w,a))));
 const garment=has('deel','hunnu','hunuu','hunnuu','huvtsas','huwtsas');
 const female=has('emegtei','emgtei','emegte','emegti'),male=has('eregtei','eregte'),child=has('huuhdiin','huuhed');
 const silk=has('torgon','torgo','torgn'),thin=has('nimgen','nimge','nimgn'),hunnu=has('hunnu','hunuu','hunnuu');
 const heightMatch=message.match(/(?:^|\s)(1[2-9]\d|2[0-2]\d)\s*(?:cm|sm|см|сантиметр)?(?=$|[^\d])(?!\s*(?:мянг|м[ыи]нг|m(?:ya|y|ia|i)ng|[kк](?!\p{L})|₮|төг|t[uo]g))/iu);
 const weightMatch=message.match(/(?:^|[^\d])(\d{2,3}(?:[.,]\d+)?)\s*(?:kg|кг)(?=$|[^a-zа-я])/i);
 const hasNumbers=Boolean(heightMatch||weightMatch);
 const last=history.findLast(x=>x.role==='assistant');
 const sizingContext=last?.topicId?.startsWith('sizes-') || last?.flow?.kind==='recommend';
 const measurements=message.match(/^\s*(\d{2,3})[ ,/]+(\d{2,3})[ ,/]+(\d{2,3})\s*(?:см|cm)?\s*$/i);
 const result=(reply,extra={})=>({mode:'local',responseVersion: 8,kind:'shopping',suggestions:[],reply,...extra});
 if(sizingContext && measurements){
  const [chest,waist,hip]=measurements.slice(1).map(Number),size=approximateSize(chest,waist,hip);
  const heard=`Цээж ${chest}, бэлхүүс ${waist}, ташаа ${hip} см гэж ойлголоо.`;
  return result(size?`${heard} Танд ойролцоогоор ${size} размер тохирно. Загвар бүрийн эсгүүр өөр тул захиалахын өмнө Чимгээтэй баталгаажуулаарай: ${publicStore().phone}`:`${heard} Энэ нь манай XS–XL хүснэгтээс гадуур байна. Хэмжээгээр оёулах талаар Чимгээтэй ярилцаарай: ${publicStore().phone}`,{topicId:'sizes-1'});
 }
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


// A request to see photos is a new intent, not confirmation of a recommendation.
export function catalogRequest(message, history = []) {
 const q=normalize(message),last=history.findLast(x=>x.role==='assistant');
 const photo=/\b(?:zurag\w*|zurg\w*|photo\w*|picture\w*|image\w*)\b/.test(q);
 const offered=photo && (/\bbi\b.*(?:yavuul|ilge)/.test(q) || /yavuulbal|yavuulya|ilgeevel|ilgeeval|ilgeey/.test(q));
 if(offered)return {mode:'local',responseVersion:8,kind:'image_help',suggestions:[],reply:'Зургаа явуулаад асуултаа хамт бичээрэй. Загвар тодорхойгүй бол ажилтанд шилжүүлэх хүсэлт илгээнэ.'};
 const view=/\b(?:uz\w*|har\w*|uzuul\w*|yavuul\w*|yvuul\w*|bnu\w*|ugooch|ogooch|uguuch|please|plz|pls|pliz|send|show|see|bain\w*|bn)\b/.test(q) || /zur(?:ag|g)\w*(?:uz|har|yavuul)/.test(q);
 const catalog=/\b(?:katalog|catalog|lookbook)\b/.test(q);
 const model=/\b(?:zagvar\w*|baraa\w*|tsugluulga\w*)\b/.test(q);
 const bare=/^(?:zurag|zurgaa|zurgiig|photo|photos|picture|pictures|image|images)$/.test(q);
 const browse=/\b(?:uz\w*|harah|haray|harii|harya|haruul\w*|show|see)\b/.test(q);
 if(!(catalog || photo&&(view||bare) || model&&browse))return null;
 if(last?.topicId==='catalog:photos' && /neegdehgui|haragdahgui|achaallahgui/.test(q))return {mode:'local',responseVersion:8,kind:'catalog_link',topicId:'catalog:photos',suggestions:[],reply:'Холбоос нээгдэхгүй байна уу, эсвэл нээгдсэн хуудасны зураг ачаалахгүй байна уу?'};
 const link=new URL('?view='+(/lookbook|tsugluulga/.test(q)?'lookbook':'shop'),publicStore().website).href;
 return {mode:'local',responseVersion:8,kind:'catalog_link',topicId:'catalog:photos',suggestions:[],reply:`Сайтын зурагтай каталогийг эндээс үзээрэй:\n${link}\nТаалагдсан загварын нэр эсвэл кодыг хэлж өгнө үү.`,...(last?.flow?.kind==='recommend'?{flow:{kind:'recommend',step:last.flow.step,data:{...last.flow.data}}}:{})};
}

// Short, contextual turns: infer the shopping goal, then ask one useful question.
export function shoppingDialog(message,history=[]) {
 const q=normalize(message),last=history.findLast(x=>x.role==='assistant');
 const f=last?.flow?.kind==='recommend'?last.flow:null;
 const result=(reply,step,data={},extra={})=>({mode:'local',responseVersion: 8,kind:'shopping_dialog',suggestions:[],reply,...(step?{flow:{kind:'recommend',step,data}}:{}),...extra});
 if(/une.*(?:undur|ih|unetei)|het unetei|unetei baina/.test(q)) {
  const data={...(f?.data||{})};delete data.budget;
  if(data.gender && data.occasion)return result('Танд тохирох өөр сонголт харъя. Ямар төсөвт багтаахыг хүсэж байна вэ?','budget',data);
 }
 if(/\b(?:hayag\w*|hayg|hyg|hyag|bairshil\w*|utas\w*|holboo\w*|zahialg\w*|hurgelt\w*|tulbur\w*|butsaah|solih|ajillah|neelttei|huvaari|tsag\w*|operator|ezen)\b/.test(q))return null;
 if(/^(?:za )?bayar(?:lalaa|rlalaa|laa)|^thank|^(?:sain|hi|hello|bayartai|bye)(?: |$)/.test(q))return null;
 if(last?.detailOffered && /^(?:tiim|tegii|delgerengui|ugui|no)$/.test(q))return null;
 if(/^(?:bolih|bolyo|tses|menu|home)$/.test(q))return null;
 const money=moneyAmounts(message);
 if(f?.step==='result' && !money.length && (/\b(?:1[2-9]\d|2[0-2]\d)\s*(?:cm|sm)?\b|\d+\s*kg/.test(q) || /^\d{2,3} \d{2,3} \d{2,3}(?: cm| sm)?$/.test(q)))return null;
 const suggest=/san(?:a)?l.*bolgo|songo.*tusla|nadad.*(?:taarah|tusla)|yu avbal|yamar.*avbal|yamar.*zuvluh|songolt.*zuvlu/.test(q);
 const day=/\b(?:udur tut(?:am)?|odr tut(?:am)?|odor tut(?:am)?|odor dutam|udur dutam|odr dutam|udur|odor|ajil|ajild|ajildaa|daily|casual)\b/.test(q);
 const occasion=/\b(?:bayar|bayart|bayariin|bayartaa|naadam\w*|tsagaan\w*|hurim\w*|goel\w*|yoslol\w*)\b/.test(q);
 const gender=/emeg|emgtei/.test(q)?'эмэгтэй':/ereg/.test(q)?'эрэгтэй':/huuhed|huuhdiin/.test(q)?'хүүхдийн':null;
 if(f?.step==='result') {
  const updatedGender=gender && gender!==f.data.gender;
  const updatedOccasion=day && f.data.occasion!=='өдөр тутам' || occasion && f.data.occasion!=='баяр ёслол';
  const preference=/\b(?:huh|hoh|tsenher|har|tsagaan|daruu|minimal|engiin|goel|hatgamal|modern|orchin|ulamjlalt)\b/.test(q);
  const budget=money.length>0;
  const rejected=/taalagda.*gui|\b(?:uur|oor)(?: zagvar| yum)?\b/.test(q);
  if(!suggest && !updatedGender && !updatedOccasion && !preference && !budget && !rejected)return null;
 }

 const budgetAsk=!f&&money.length>0&&!/\d\s*(?:kg|cm|sm)\b|hyamdral/.test(q)&&/\b(?:bagt\w*|dotor|hurtel\w*|t[ou]s[ou]?v\w*|orchim|doosh|deel\w*|huvtsas\w*)\b/.test(q);
 const giftAsk=!f&&/\b(?:beleg\w*|belgend|belgiin|gift)\b/.test(q)&&q.includes(' ')&&!/\b(?:boodol\w*|kart\w*|card|dagal\w*|uramshuul\w*)\b/.test(q);
 if(!f&&!suggest&&!day&&!occasion&&!budgetAsk&&!giftAsk){
  if(/\b(?:online delguur|onlain delguur|onlayn delguur|online shop|hudaldan avalt|hudaldan avah|shopping|delguuriin tuhai)\b/.test(q) || q==='delguur')return result('Бид монгол дээл, үндэсний хувцас санал болгодог. Та өөртөө эсвэл бэлгэнд сонгох уу?','who');
  if(/yaj.*(?:avah|zahialah|hudaldan)|herhen.*(?:avah|zahialah)|avmaar baina/.test(q))return result('Загвараа сонгоод захиалгын хуудсанд хүсэлтээ илгээнэ. Та ямар хувцас сонирхож байна вэ?','who');
  if(/yuu? zardag|yamar baraa|yamar huvtsas|yuu? baidag|tanaih yuu?/.test(q))return result('Манайх монгол дээл, үндэсний хувцас хийдэг. Өдөр тутмын эсвэл баярын загвар сонирхож байна уу?','occasion');
  return null;
 }
 const data={...(f?.data||{})};
 const previous=history.filter(x=>x.role==='user').slice(-5).map(x=>normalize(x.content)).join(' ');
 if(gender)data.gender=gender;
 if(day)data.occasion='өдөр тутам';else if(occasion)data.occasion='баяр ёслол';
 if(!data.occasion && suggest && /udur tut|odor tut|odor dutam|udur dutam|ajild/.test(previous))data.occasion='өдөр тутам';
 if(!data.gender && suggest){if(/emeg|emgtei/.test(previous))data.gender='эмэгтэй';else if(/ereg/.test(previous))data.gender='эрэгтэй';}
 if(money.length)data.budget=String(Math.max(...money));
 if(giftAsk&&!data.gender)data.gender=/\b(?:eej\w*|emee\w*|egch\w*|ehner\w*)\b/.test(q)?'эмэгтэй':/\b(?:aav\w*|n[ou]h[ou]r\w*|[ou]v[ou]{2}\w*)\b/.test(q)?'эрэгтэй':undefined;
 const opening=giftAsk?'Бэлгэнд сонгоход тань тусалъя. ':budgetAsk?`${Number(data.budget).toLocaleString('en-US')}₮-ийн төсөв гэж ойлголоо. `:'';
 if(f?.step==='who' && /uurtuu|oortoo|belgend|belegend/.test(q))return result('Эмэгтэй, эрэгтэй эсвэл хүүхдийн загвар уу?','who',data);
 if(!data.gender)return result(opening+'Эмэгтэй, эрэгтэй эсвэл хүүхдийн загвар санал болгох уу?','who',data);
 if(!data.occasion)return result(opening+'Өдөр тутамд эсвэл баяр ёслолд өмсөх үү?','occasion',data);
 if(f?.step==='result' && /taalagda.*gui|uur zagvar|oor zagvar|uur yum|oor yum/.test(q))return result('Өөр чиглэл харъя. Минимал, уламжлалт эсвэл гоёлын хийцээс аль нь танд ойр вэ?','style',data);
 if(f?.step==='style'){
  data.style=/daruu|minimal|engiin/.test(q)?'цэвэрхэн, минимал':/ulamjlalt|classic/.test(q)?'уламжлалт':/goel|hatgamal/.test(q)?'гоёлын':/modern|orchin/.test(q)?'орчин үеийн':null;
  if(!data.style){delete data.style;return result('Та даруухан цэвэрхэн хийц үү, эсвэл чимэглэлтэй загвар уу?','style',data);}
 }
 if(f?.step==='budget' && !data.budget){
  if(/tusuv.*(?:togtoo|todoorhoigui)|medehgui|hamaagui|alga|tusuvgui|skip/.test(q))data.budget='тогтоогоогүй';
  else return result('Ойролцоогоор хэдэн төгрөгт багтаах вэ? Төсөв тогтоогоогүй байж болно.','budget',data);
 }
 if(!data.budget)return result('Ойролцоогоор хэдэн төгрөгт багтаах вэ?','budget',data);
 const style=data.style?data.style+' хийцтэй дээл':data.occasion==='өдөр тутам'?'нимгэн, хөдөлгөөнд эвтэй, даруухан дан дээл':'цэвэрхэн хийцтэй, бүс гоёлтой зохицох баярын дээл';
 const color=/huh|hoh|tsenher/.test(q)?'цэнхэр':/har/.test(q)?'хар':/tsagaan/.test(q)?'цагаан':null;
 if(color)data.color=color;
 const budget=data.budget==='тогтоогоогүй'?'':` ${Number(data.budget).toLocaleString('en-US')}₮-ийн төсөвт багтах загварын үнийг тусад нь шалгана.`;
 return result(`Танд ${data.color?data.color+' өнгийн ':''}${style} санал болгоё.${budget} ${/\b(?:1[2-9]\d|2[0-2]\d)\b/.test(previous)?'Цээж, бэлхүүс, ташааны':'Өндөр, цээж, бэлхүүсийн'} хэмжээсээ хэлбэл суултын талаар зөвлөе.`, 'result',data,{topicId:data.gender==='эмэгтэй'?'clothes-2':data.gender==='эрэгтэй'?'clothes-3':'clothes-4',detailOffered:true});
}
