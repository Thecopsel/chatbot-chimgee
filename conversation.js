import {formatText,presentReply} from './text-format.js';
import store from './data/store.json' with { type: 'json' };
// Menu context is structured metadata, never appended as boilerplate to visible replies.
export function assistantTurn(result) {
  return { role: 'assistant', content: result.reply.slice(0, 4000), choices: (result.suggestions || []).slice(0, 16), ...(result.topicId ? { topicId: result.topicId } : {}), ...(result.detailOffered ? { detailOffered: true } : {}), ...(result.handoverOffered ? { handoverOffered: true } : {}), ...(result.sourceQuery?{sourceQuery:result.sourceQuery}:{}), ...(result.flow ? { flow: result.flow } : {}) };
}
export function historyFrom(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) throw new Error('invalid history');
  return value.map(item => {
    if (!item || !['user', 'assistant'].includes(item.role) || typeof item.content !== 'string' || item.content.length > 4000) throw new Error('invalid history');
    const turn = { role: item.role, content: item.content };
    if (item.choices !== undefined) {
      if (item.role !== 'assistant' || !Array.isArray(item.choices) || item.choices.length > 16 || item.choices.some(choice => typeof choice !== 'string' || choice.length > 150)) throw new Error('invalid choices');
      turn.choices = item.choices;
    }
    if (item.topicId !== undefined) {
      if (item.role !== 'assistant' || typeof item.topicId !== 'string' || item.topicId.length > 512) throw new Error('invalid topic');
      turn.topicId = item.topicId;
    }
    if(item.sourceQuery!==undefined){if(item.role!=='assistant'||typeof item.sourceQuery!=='string'||item.sourceQuery.length>500)throw new Error('invalid source query');turn.sourceQuery=item.sourceQuery;}
    if (item.detailOffered !== undefined) {
      if (item.role !== 'assistant' || typeof item.detailOffered !== 'boolean') throw new Error('invalid detail offer');
      turn.detailOffered = item.detailOffered;
    }
    if (item.handoverOffered !== undefined) {
      if (item.role !== 'assistant' || typeof item.handoverOffered !== 'boolean') throw new Error('invalid handover offer');
      turn.handoverOffered = item.handoverOffered;
    }
    if (item.flow !== undefined) {
      const f=item.flow;
      const order=f?.kind==='order';
      const allowedSteps=order?['product','variant','quantity','name','phone','delivery','address','confirm']:['who','occasion','budget','style','result'];
      const allowedKeys=order?['product','variant','quantity','name','phone','delivery','area']:['gender','occasion','budget','color','style'];
      if (item.role!=='assistant' || !f || !['order','recommend'].includes(f.kind) || !allowedSteps.includes(f.step) || !f.data || Array.isArray(f.data) || typeof f.data!=='object' || Object.keys(f.data).length>8 || Object.entries(f.data).some(([k,v])=>!allowedKeys.includes(k) || typeof v!=='string' || v.length>160)) throw new Error('invalid request flow');
      turn.flow={kind:f.kind,step:f.step,data:{...f.data}};
    }
    return turn;
  });
}

// Enforce the owner's checkout destination even for cached replies and source excerpts.
export function officialOrderLinks(result) {
  if(!result || typeof result.reply!=='string')return result;
  const old=/https?:\/\/chatbot-chimgee\.anarbayr444\.workers\.dev\/(?:order|orders-admin)(?:\.html)?(?=[?#\s<>"'.,)]|$)(?:[?#][^\s<>"']*)?/gi;
  const reply=result.reply.replace(old,store.orderUrl);
  if(typeof result.productUrl==='string' && /workers\.dev\/order(?:[/?#. ]|$)/i.test(result.productUrl)) {
    const {productUrl,...safe}=result;return {...safe,reply};
  }
  return reply===result.reply?result:{...result,reply};
}

// One brief greeting, joined to the actual first answer; never a separate welcome send.
export function openingTurn(result, history, alreadyGreeted = false) {
  result=presentReply(officialOrderLinks(result));
  if (alreadyGreeted || history.some(turn => turn.role === 'assistant')) return result;
  const greeting = 'Сайн байна уу? 👋 CHIMEG FASHION-д тавтай морилно уу. 🇲🇳✨';
  if (result.kind === 'greeting') return { ...result, reply: greeting };
  const reply = result.reply.replace(/^Сайн(?: байна)? уу[!.?\s😊🌿]*/i, '').trim();
  return { ...result, reply: `${greeting}\n${reply}` };
}

export function detailAccepted(message, history) {
  const last = history.findLast(turn => turn.role === 'assistant');
  return last?.detailOffered === true && /^(тийм(?: ээ)?|tiim(?: ee)?|тэгье|tegii|tegye|yes|дэлгэрэнгүй|delgerengui)[.!?\s]*$/i.test(message.trim());
}
export function sourceExcerpt(text, max = 220) {
  if (text.length <= max) return text.trim();
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 35)).trim() + '…';
}

// Compare the actual content, including replies written by older prefixed versions.
export function replySignature(value) {
 let text=formatText(value).normalize('NFKC').trim();
 const blocks=text.split(/\n\s*\n/);
 if(blocks.length>1 && /^Сайн[^\n]*Би Чимгээ[^\n]*туслах/im.test(blocks[0]))text=blocks.slice(1).join('\n\n');
 const oldWrappers=['Тодруулж хэлбэл:','Таны асуусан мэдээлэл:','Танд дахин баталгаажуулъя:','Энэ асуултын хувьд:','Гол мэдээлэл нь:','Товчхон тайлбарлая:','Таны сонголтод туслах мэдээлэл:','Дараах байдлаар ойлгож болно:','Асуултад тань хариулахад:','Баттай хэлж болох нь:','Танд хэрэгтэй хэсэг нь:','Үүнийг товч тайлбарлавал:','Таны лавласан зүйл:','Энэ талаар мэдээлэхэд:','Сонирхсон мэдээллийг тань хэлбэл:','Нэмж тодруулбал:','Энд өгч болох мэдээлэл:','Таны асуултад нийцүүлбэл:','Танд тайлбарлахад:','Үндсэн мэдээлэл:','Энэ тухайд:'];
 for(let i=0;i<5;i++){
  const prefix=oldWrappers.find(x=>text.toLowerCase().startsWith(x.toLowerCase()));
  if(!prefix)break;text=text.slice(prefix.length).trim();
 }
 text=text.replace(/^Сайн байна уу\? 👋 CHIMEG FASHION-д тавтай морилно уу\. 🇲🇳✨\s*/i,'');
 text=text.replace(/^Сайн(?: байна)? уу[!.?\s😊🌿]*/i,'');
 text=text.replace(/Дэлгэрэнгүй тайлбарлах уу\??\s*$/i,'');
 return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

// Never disguise a duplicate answer by adding a heading or prefix.
export function freshReply(result, history = []) {
 result=presentReply(result);
 if(result.requestHandover)return result;
 const seen=new Set(history.filter(x=>x.role==='assistant').map(x=>replySignature(x.content)));
 if(!seen.has(replySignature(result.reply)))return result;
 if(result.kind==='knowledge'){
  const reply='Үүнийг өмнө хэлсэн байна. 😊 Аль хэсэг нь ойлгомжгүй байгааг бичвэл өөрөөр тайлбарлая. Эсвэл ажилтантай холбож өгөх үү?';
  if(!seen.has(replySignature(reply)))return {...result,reply,handoverOffered:true};
 }
 const specific=result.kind==='acknowledgement'?['За, ойлголоо. 😊','Хэрэгтэй үедээ бичээрэй.','Баярлалаа. 🌿']:result.kind==='courtesy'?['Таатай байна. 😊','Сайхан өдөр өнгөрүүлээрэй. 🌿','Хэрэгтэй үедээ бичээрэй.']:result.kind==='image_handover'?[
  'Энэ зургийн үнийг одоогоор баттай хэлэх мэдээлэл алга. Чимгээтэй 9912 9016 дугаараар шууд холбогдоно уу.',
  'Зурагтай холбоотой хүсэлтэд ажилтны шалгалт хэрэгтэй байна. Холбоо барих утас 9912 9016.'
 ]:result.kind==='catalog_link'?[
  'Аль загварын зургийг хайж байна вэ? Нэр эсвэл кодыг хэлж өгнө үү.',
  'Каталогийн холбоос нээгдэж байна уу, эсвэл зураг ачаалахгүй байна уу?',
  'Та тодорхой загварын зураг үзэхийг хүсэж байна уу, эсвэл өөр хэв маяг сонирхож байна уу?'
 ]:result.kind==='order_link'?[
  'Захиалгын хуудас нээгдэхгүй байна уу, эсвэл бөглөх алхмыг нь тайлбарлах уу?',
  'Хүсэлт илгээхэд аль хэсэг дээр саатаж байна вэ?'
 ]:result.kind==='greeting'?[
  'Тавтай морилно уу. Танд ямар сонголт хэрэгтэй байна вэ? 🌿',
  'Таныг сонсож байна. Юуг тодруулах вэ?'
 ]:[];
 const nextQuestions=[
  'Өмнөх тайлбарын аль хэсгийг дэлгэрүүлж өгөх вэ?',
  'Та загварын зураг үзэх үү, эсвэл размер сонгох талаар ярилцах уу?',
  'Таны сонирхсон загварын нэр эсвэл код байгаа юу?',
  'Та өөр сонголт харахыг хүсэж байна уу?',
  'Аль хэсэг нь таны хүсэлттэй тохироогүйг хэлж өгнө үү.',
  'Та материал, өнгө эсвэл хийцийн алийг нь тодруулах вэ?',
  'Хувцас сонголт, размер эсвэл захиалгын аль талаар туслах вэ?',
  'Танд илүү даруухан эсвэл гоёлын хийцийн аль нь ойр вэ?',
  'Та бэлэн загвар сонирхож байна уу, эсвэл оёулах талаар лавлах уу?',
  'Та сонирхсон загвараа сайтаас олсон уу?',
  'Танд тохирох сонголтыг нарийсгахад юу хамгийн чухал байна вэ?',
  'Та эхлээд зурагтай каталог харахыг хүсэж байна уу?',
  'Ямар мэдээлэл дутуу байгааг хэлбэл тэр хэсгийг нь тайлбарлая.',
  'Та шийдэхэд эргэлзэж буй зүйлээ хэлж өгнө үү.',
  'Загварын сонголт эсвэл өмсөх эвийн талаар аль нь чухал вэ?',
  'Та энэ удаа өмнөх сонголтоо үргэлжлүүлэх үү, эсвэл өөр төрлийн хувцас сонирхох уу?',
  'Танд ажилтны зөвлөгөө хэрэгтэй байна уу?',
  'Та захиалах алхмыг нь мэдэхийг хүсэж байна уу?',
  'Хүссэн загварынхаа нэг онцлогийг хэлж өгнө үү.',
  'Таны асуултын гол анхаарах хэсэг юу байна вэ?',
  'Та харьцуулж буй өөр загварын нэрийг хэлж өгнө үү.',
  'Та сонголтоо хийхээс өмнө юуг баталгаажуулахыг хүсэж байна вэ?',
  'Та аль мэдээллийг өөрөөр, илүү ойлгомжтой тайлбарлуулах вэ?'
 ];
 const reply=[...specific,...nextQuestions].find(text=>!seen.has(replySignature(text))) || 'Таны хүсэлтийг ажилтантай хамт тодруулах уу?';
 const {detailOffered,...rest}=result;
 return {...rest,reply};
}
