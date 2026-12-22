import {faqTopic} from './faq-index.js';
import {conversationReply} from './dialogue.js';
import { normalize, registerKnownWords } from './language.js';
import { adviceAnswer } from './shopping-advice.js';
import { requestFlow } from './service-flow.js';
import { findAnswer, present, answerById, labelledMeasurements, OFFER } from './shop-knowledge.js';
import { codesIn } from './product-catalog.js';
import { serviceQuestion } from './service-questions.js';
import { shoppingIntent, shoppingDialog, catalogRequest } from './shopping.js';
import { detailAccepted, freshReply } from './conversation.js';
import { categories as libraryCategories, topics as libraryTopics } from './data/knowledge.js';
import { shopAnswer, shopCategories, publicStore, hasStoreFact } from './data/shop.js';

registerKnownWords([...libraryTopics.flatMap(t=>[t.title,...t.aliases]),...libraryCategories.flatMap(c=>[c.title,...c.aliases])]);

const generalEnabled = publicStore().generalKnowledgeEnabled === true;
const topics = libraryTopics.filter(topic => generalEnabled || topic.shop);
const categories = libraryCategories.filter(category => topics.some(topic => topic.category === category.id));
const hiddenTopics = libraryTopics.filter(topic => !generalEnabled && !topic.shop);


export { normalize } from './language.js';
const stop = new Set('vee veee bnu bn bgaa yuma yum yuum uuu yu ve be yaj bi nadad tuhai gej boloh bol bas baina bna ogooch uguuch hiih hii yah baina uu u ii iin yn nii niiig iig bolon ba n tuunii'.split(' '));
const tokens = text => normalize(text).split(' ').filter(token => token && !stop.has(token));
const hiddenNames = new Set([...hiddenTopics.map(topic => normalize(topic.title)), ...libraryCategories.filter(category => !categories.includes(category)).map(category => normalize(category.title))]);
const suffix = /^(?:ond|end|and|und|aa|ee|oo|uu|gaa|gee|goo|guu|iin|yn|nii|iig|g|ig|tai|tei|toi|gui|d|t|aar|eer|oor|uur|aas|ees|oos|uus|na|ne|san|sen|son|son|h|ah|eh|oh|uh|aad|eed|ood|uud|ud|nuud|nuudiig|iinhee|niihaa)$/;
function sameWord(word, alias) {
  return word === alias || ((alias.length >= 4 || alias === 'ug') && word.startsWith(alias) && suffix.test(word.slice(alias.length)));
}
const labelIndex = new WeakMap();
let cachedQuery, cachedWords, cachedNormalized;
function score(query, labels) {
  if (query !== cachedQuery) {
    cachedQuery = query;
    cachedWords = tokens(query);
    cachedNormalized = normalize(query);
  }
  let indexed = labelIndex.get(labels);
  if (!indexed) {
    indexed = labels.map(label => ({ keys: tokens(label), normalized: normalize(label) }));
    labelIndex.set(labels, indexed);
  }
  let best = 0;
  for (const { keys, normalized } of indexed) {
    if (!keys.length) continue;
    if (normalized === cachedNormalized) best = Math.max(best, 70 + keys.length);
    else if (keys.every(key => cachedWords.some(word => sameWord(word, key)))) {
      best = Math.max(best, keys.length === 1 ? 9 + Math.min(keys[0].length, 12) / 10 : 20 + keys.length * 5);
    }
  }
  return best;
}
const topicByTitle = new Map(topics.map(topic => [normalize(topic.title), topic]));
const categoryByTitle = new Map(categories.map(category => [normalize(category.title), category]));
const labels = topics.map(topic => ({ topic, labels: [topic.title, ...topic.aliases] }));
// Index static text once, keeping per-request work within a small CPU budget.
for (const item of labels) score('', item.labels);
for (const category of categories) score('', category.aliases);
for (const topic of hiddenTopics) score('', topic.aliases);
const menuCommands = new Set(['menu', 'tses', 'tses harah', 'buh sedev', 'sedevuud', 'ehleh', 'start', 'help', 'tuslamj', 'songolt', 'tsesruu butsah', 'butsa h', 'butsah', 'home', 'sedevuudiig haruul']);
const followupCommands = new Set(['delgerengui', 'delgeruul', 'jish ee', 'jishee', 'dahin tailbarla', 'iluu medeelel']);
const greetingCommands = new Set(['sain uu', 'sain baina uu', 'snu', 'sn uu', 'hi', 'hello', 'sainu', 'sain bnu', 'mend']);
const categoryChoices = () => [...shopCategories.map(({ title }) => title), ...(generalEnabled ? ['Ерөнхий мэдээлэл'] : [])];
const generalCategories = categories.filter(category => !shopCategories.some(shop => shop.id === category.id));
function make(reply, suggestions = [], kind = 'answer', extra = {}) {
  const choices = [...new Set(suggestions)].slice(0, 16);
  return { mode: 'local', responseVersion: 8, kind, reply: reply.trim(), suggestions: choices, ...extra };
}
function menu(prefix = 'Chimeg Fashion-ийн туслах байна. Дээл сонголт, размер, захиалга эсвэл хүргэлтийн талаар юуг мэдэхийг хүсэж байна вэ?') {
  return make(prefix, categoryChoices(), 'menu');
}
function outOfScope() {
  return make('Энэ чат Chimeg Fashion-ийн дээл, хувцас болон захиалгын лавлагаанд тусалдаг.\n\nТа сонирхсон загвар, хэмжээс эсвэл үйлчилгээний талаар асуугаарай.', ['Дээл ба хувцас', 'Захиалга өгөх'], 'out_of_scope');
}
function generalMenu() {
  if (!generalEnabled) return outOfScope();
  return make('Та ямар сэдвийн талаар мэдэхийг хүсэж байна вэ?', generalCategories.map(category => category.title), 'menu');
}
const categoryPrompts = {
  shop: 'Манай дэлгүүрийн талаар юуг тодруулахыг хүсэж байна вэ?',
  clothes: 'Та эмэгтэй, эрэгтэй эсвэл хүүхдийн хувцас сонирхож байна уу?',
  styles: 'Та уламжлалт эсвэл орчин үеийн дээл сонирхож байна уу?',
  details: 'Танд хувцасны аль хийц, хослолын талаар тайлбар хэрэгтэй байна вэ?',
  sizes: 'Хэмжээсээ авах эсвэл размер сонгоход тань тусалъя. Аль хэсгийг тодруулах вэ?',
  orders: 'Захиалга, төлбөр, хүргэлтийн талаар юуг мэдэхийг хүсэж байна вэ?',
  salon: 'Оёдлын захиалгын талаар асуугаарай. Та аль хэсгийг тодруулахыг хүсэж байна вэ?',
  fitting: 'Өмсгөл, хэмжилтэд бэлтгэхэд тань тусалъя. Аль талаар мэдэхийг хүсэж байна вэ?',
  alterations: 'Та хувцасныхаа аль хэсгийг засуулахыг хүсэж байна вэ? Тухайн ажлын боломжийг зөвлөхтэй баталгаажуулна.',
  care: 'Хувцсаа зөв арчлахад тань тусалъя. Аль талаар зөвлөгөө хэрэгтэй байна вэ?'
};
function categoryMenu(category) {
  return make(categoryPrompts[category.id] || `Та ${category.title} сэдвийн аль хэсгийг тодруулахыг хүсэж байна вэ?`, topics.filter(topic => topic.category === category.id).map(topic => topic.title), 'category', { category: category.id });
}
function topicAnswer(topic, detailed = false) {
  const text = topic.shop ? shopAnswer(topic, detailed) : topic.answer;
  const detailOffered = !detailed && !text.includes('?') && topic.shop && !hasStoreFact(topic) && !['shop-2','shop-3','shop-4','shop-5','shop-6','shop-7','shop-8'].includes(topic.id);
  return make(text + (detailOffered ? '\n\nДэлгэрэнгүй тайлбарлах уу?' : ''), [], detailed ? 'followup' : 'answer', { topicId: topic.id, ...(detailOffered ? {detailOffered:true} : {}) });
}
function lastAssistantMessage(history) { return history.findLast(item => item.role === 'assistant'); }
function lastAssistant(history) { return lastAssistantMessage(history)?.content || ''; }
function priorTopic(history) {
  const message = lastAssistantMessage(history);
  if (message?.topicId) return topics.find(topic => topic.id === message.topicId);
  return topicByTitle.get(normalize(lastAssistant(history).split('\n')[0]));
}
function editDistanceOne(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, errors = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++errors > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return errors + (a.length - i) + (b.length - j) <= 1;
}

const units = {
  'км': ['length', 1000], km: ['length', 1000], 'м': ['length', 1], m: ['length', 1],
  'см': ['length', .01], cm: ['length', .01], 'мм': ['length', .001], mm: ['length', .001],
  'кг': ['mass', 1000], kg: ['mass', 1000], 'г': ['mass', 1], g: ['mass', 1],
  'л': ['volume', 1], l: ['volume', 1], 'мл': ['volume', .001], ml: ['volume', .001]
};
const format = value => new Intl.NumberFormat('mn-MN', { maximumSignificantDigits: 12 }).format(value);
function calculations(message) {
  const text = message.toLowerCase().trim();
  const percent = text.match(/^(-?\d+(?:\.\d+)?)(?:-?ийн|-?ын|iin|\s+iin)?\s+(\d+(?:\.\d+)?)\s*%(?:\s*(?:хэд вэ|хэд|bod|бод|ол))?[?.!]*$/u);
  if (percent) {
    const result = Number(percent[1]) * Number(percent[2]) / 100;
    if (!Number.isFinite(result)) return make('Тоо хэт том байна. Бага хэмжээний тоогоор дахин оролдоно уу.');
    return make(`${percent[1]}-ийн ${percent[2]}% = ${format(result)}`, ['Хувь бодох', 'Хөнгөлөлт тооцох', 'Цэс'], 'calculation');
  }
  const unit = text.match(/^(-?\d+(?:\.\d+)?)\s*(км|см|мм|кг|мл|м|г|л|km|cm|mm|kg|ml|m|g|l)\s*(?:=|->|→|нь|to)?\s*(км|см|мм|кг|мл|м|г|л|km|cm|mm|kg|ml|m|g|l)(?:\s*(?:болго|хөрвүүл|хэд вэ))?[?.!]*$/u);
  if (unit) {
    const [, number, from, to] = unit;
    if (units[from][0] !== units[to][0]) return make('Өөр төрлийн хэмжигдэхүүнийг шууд хөрвүүлэхгүй. Жишээ: кг → г, км → м, л → мл.', ['Хэмжих нэгж хөрвүүлэх', 'Цэс']);
    const result = Number(number) * units[from][1] / units[to][1];
    return make(`${number} ${from} = ${format(result)} ${to}`, ['Хэмжих нэгж хөрвүүлэх', 'Цэс'], 'calculation');
  }
  // A bounded recursive-descent calculator; never eval user input.
  if (!/^[\d\s.()+*/%×÷−–+-]+$/.test(text) || !/\d/.test(text)) return null;
  try {
    if (text.length > 160) throw new Error('too long');
    const input = text.replace(/\s/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
    let pos = 0;
    function atom() {
      if (input[pos] === '+') { pos++; return atom(); }
      if (input[pos] === '-') { pos++; return -atom(); }
      if (input[pos] === '(') { pos++; const value = sum(); if (input[pos++] !== ')') throw new Error('parentheses'); return value; }
      const match = input.slice(pos).match(/^(?:\d+(?:\.\d*)?|\.\d+)/);
      if (!match) throw new Error('number');
      pos += match[0].length;
      let value = Number(match[0]);
      if (input[pos] === '%') { pos++; value /= 100; }
      return value;
    }
    function product() {
      let value = atom();
      while (input[pos] === '*' || input[pos] === '/') { const operator = input[pos++]; const next = atom(); if (operator === '/' && next === 0) throw new Error('zero'); value = operator === '*' ? value * next : value / next; }
      return value;
    }
    function sum() {
      let value = product();
      while (input[pos] === '+' || input[pos] === '-') { const operator = input[pos++]; const next = product(); value = operator === '+' ? value + next : value - next; }
      return value;
    }
    const result = sum();
    if (pos !== input.length || !Number.isFinite(result)) throw new Error('invalid');
    return make(`${message.trim()} = ${format(result)}`, ['Хувь бодох', 'Хэмжих нэгж хөрвүүлэх', 'Цэс'], 'calculation');
  } catch {
    return make('Илэрхийллийг бодож чадсангүй. 0-д хуваахгүй, хаалтаа шалгаад “(12 + 8) * 3” хэлбэрээр бичээрэй.', ['Хувь бодох', 'Цэс'], 'clarification');
  }
}

function baseAnswer(message, history = []) {
  const query = normalize(message);
  if (hiddenNames.has(query)) return outOfScope();
  if (menuCommands.has(query)) return menu();
  if (['eronhii medeelel', 'general', 'buh angilal'].includes(query)) return generalMenu();
  if (/^\d{1,2}$/.test(query)) {
    const choices = lastAssistantMessage(history)?.choices || [...lastAssistant(history).matchAll(/^\d+\. (.+)$/gm)].map(match => match[1]);
    const selected = choices[Number(query) - 1];
    if (selected) return answer(selected);
    return make('Өмнөх сонголтыг тань тодорхойлж чадсангүй. Та сэдвийн нэрээ бичих эсвэл “Цэс” гэж илгээгээрэй.', ['Цэс'], 'clarification');
  }
  if (greetingCommands.has(query)) return introduction(history);
  if (['bayarlalaa', 'bayrlalaa', 'thanks', 'thank you', 'mash ih bayarlalaa'].includes(query)) return make('Танд тусалсандаа баяртай байна. Өөр сэдэв сонирхвол асуугаарай.', ['Цэс']);
  if (['chi hen be', 'chi yu hiij chadah ve', 'yu hiij chadah ve', 'chinii bolomj', 'tanii bolomj'].includes(query)) return introduction([]);
  const topic = topicByTitle.get(query);
  if (topic) return topic.id === 'shop-6' ? contactAnswer(message, history) : topicAnswer(topic);
  const shopping = shoppingIntent(message, history);
  if (shopping) return shopping;
  const category = categoryByTitle.get(query);
  if (category) return categoryMenu(category);
  const previous = priorTopic(history);
  if (followupCommands.has(query)) {
    if (!previous) return make('Аль сэдвийн талаар дэлгэрүүлэх вэ? Сэдвийн нэр эсвэл бүтэн асуултаа бичээрэй.', categoryChoices(), 'clarification');
    return topicAnswer(previous, true);
  }
  const calculation = generalEnabled ? calculations(message) : null;
  if (calculation) return calculation;
  // Urgent guidance must not be displaced by a generic food/home keyword.
  const urgent = [
    [/амиа хорло|өөрийгөө гэмтээ|амьдрах хүсэлгүй|suicid|amia horlo|uuriiguu gemtee/i, 'wellbeing-7'],
    [/амьсгал\S* (?:боог|хүндр)|ухаан алд|цээж\S* (?:хүчтэй )?өвд|amisgal.*(?:boog|hundr)/i, 'health-7'],
    [/((?<![\p{L}])угаар[\p{L}]*|carbon monoxide)/iu, 'environment-8']
  ];
  for (const [pattern, id] of urgent) if (pattern.test(message)) {
    const topic = topics.find(item => item.id === id);
    return topic ? topicAnswer(topic) : make('Энэ чат хувцас, дээлтэй холбоотой лавлагаанд тусалдаг. Эрүүл мэнд, аюулгүй байдлын яаралтай асуудал бол чат хүлээлгүй орон нутгийн яаралтай тусламжтай шууд холбогдоорой.', [], 'out_of_scope');
  }
  if (!generalEnabled) {
    const hiddenScore = Math.max(0, ...hiddenTopics.map(topic => score(message, topic.aliases)));
    const activeScore = Math.max(0, ...labels.map(item => score(message, item.labels) + 4));
    if (hiddenScore > activeScore) return outOfScope();
  }
  if(/\bune tsene\b/.test(query)&&!/deel|huvtsas|baraa/.test(query))return outOfScope();
  const commerceIntents = [
    [/^(?=.*\b(?:hurgelt|hurgeltiin|hurgelttei|hurguuleh|delivery)\b)(?=.*\b(?:une|uniin|unetei|price)\b)/, 'orders-4'],
    [/\b(?:une|uniin|unetei|price)\b|\b(?:zagvar|zagwar|deel|deeliin)\b.*\b(?:hed|heden)\b/, 'shop-7'],
    [/\b(?:belen|uldegdel|stock)\b/, 'shop-8'],
    [/\b(?:utas|phone)\b(?!.*(?:zai|battery))/, 'shop-2'],
    [/\b(?:hayag|hayg|hyg|hyag|bairshil|location|address)\b(?!.*(?:facebook|sergee|hacked))/, 'shop-3'],
    [/\b(?:ajillah tsag|hours)\b/, 'shop-4']
  ];
  // Specific unrelated topics (e.g. phone battery, account recovery) stay in the general library.
  const commerceContext = /\b(?:deel|deelnii|huvtsas|huwtsas|tanai|tanaih|delguur|zahialga|baraa)\b/.test(query);
  for (const [pattern, id] of commerceIntents) {
    if (pattern.test(query) && (commerceContext || tokens(message).length <= 3)) return topicAnswer(topics.find(topic => topic.id === id));
  }
  const matches = labels.map(({ topic, labels }) => ({ topic, score: (() => { const value = score(message, labels); return value > 0 ? value + (topic.shop ? 4 : 0) : 0; })() })).filter(item => item.score > 0).sort((a, b) => b.score - a.score);
  const strongCategory = categories.map(item => ({ item, score: score(message, item.aliases) })).sort((a, b) => b.score - a.score)[0];
  if (strongCategory.score >= 30 && strongCategory.score > (matches[0]?.score || 0) + 4) return categoryMenu(strongCategory.item);
  if (matches.length) {
    const best = matches[0];
    const close = matches.filter(item => best.score - item.score < 2);
    if (close.length > 1) return make(`Тодруулж асууя: ${close.slice(0, 3).map(item=>item.topic.title).join(', ')} — аль талаар нь сонирхож байна вэ?`, close.slice(0, 6).map(item => item.topic.title), 'clarification');
    return topicAnswer(best.topic);
  }
  const categoryMatch = categories.map(item => ({ item, score: score(message, item.aliases) })).sort((a, b) => b.score - a.score)[0];
  if (categoryMatch.score > 0) return categoryMenu(categoryMatch.item);
  const words = tokens(message).filter(word => word.length >= 5);
  const nearby = labels.filter(({ labels }) => labels.some(label => tokens(label).some(key => key.length >= 5 && words.some(word => editDistanceOne(word, key))))).slice(0, 5).map(({ topic }) => topic.title);
  return notSure(false, nearby.length ? nearby : categoryChoices());
}

const intro = 'Би Чимгээ, Chimeg Fashion-ийн ухаалаг туслах. Дээл, размер, захиалгын мэдээллээр тусална.';
function introduction(history) {
  return make(history.some(turn => turn.role === 'assistant') ? 'Тавтай морилно уу. Танд хэрхэн туслах вэ? 🌿' : 'Сайн байна уу! 😊 Танд хэрхэн туслах вэ?', [], 'greeting');
}
function contactAnswer(message, history) {
  const query = normalize(message);
  const previous = history.filter(turn => turn.role === 'user').slice(-3).map(turn => normalize(turn.content)).join(' ');
  const combined = query + ' ' + previous;
  const areas = [
    ['delivery', /hurgelt|hurguul|delivery/, 'хүргэлт'],
    ['payment', /tulbur|dans|butsaalt|mongo|payment/, 'төлбөр, буцаалт'],
    ['order', /zahialg|order/, 'захиалга'],
    ['sizing', /razmer|hemje|size|omsgo/, 'размер, өмсгөл'],
    ['repair', /zasvar|oyodol|oyoh/, 'оёдол, засвар']
  ];
  const area = areas.find(([, pattern]) => pattern.test(combined));
  const contacts = publicStore().contacts || [];
  const contact = area && contacts.find(person => person.areas?.includes(area[0]) && person.name && person.phone);
  let reply;
  if (contact) reply = `${contact.name} · ${contact.phone} 📞\n${contact.role || ''}${area ? ' — ' + area[2] + 'ийн асуудлаар холбогдоорой.' : ''}`;
  else if (area) reply = `Чимгээ эзэнтэй ${publicStore().phone} дугаараар ${area[2]}ийн талаар ярилцаарай. 📞`;
  else reply = `Чимгээтэй холбогдож болно: ${publicStore().phone}. 📞`;
  const handover = /holboh|holboj|holbood|huntei|hun tei|ajiltantai|operator/.test(query);
  return make(handover ? `За, ажилтантай холбох хүсэлт илгээж байна. 🙏 Асуултаа энд бичээд үлдээгээрэй.\n${reply}` : reply, [], 'answer', { topicId: 'shop-6', ...(handover ? {requestHandover:true} : {}) });
}
// Accepting an offered handover, or asking for a person twice in a row, needs no further questions.
export function handoverReply() {
  return make(`За, ажилтантай холбох хүсэлт илгээж байна. 🙏 Асуултаа энд бичээд үлдээгээрэй, ажилтан хараад хариулна. Яаралтай бол ${publicStore().phone}.`, [], 'answer', { topicId: 'shop-6', requestHandover: true });
}
const accepts = /^(?:tiim(?: ee| tegeerei| holboj| holbo)?|teg(?:ii|ye|eerei|eech|ey)|za+(?: tegii| tegye| holbo\w*)?|ok|okay|yes|bol(?:no|ohoo)|holbo\w*(?: ogooch| ogno uu| uguuch)?)$/;
const declines = /^(?:ugui(?: ee)?|ogui|no|hereggui|zugeer|bolyo|bolloo)(?: bayar\w*)?$/;

// Say plainly that we do not know and offer a person.
export function notSure(aboutShop = false, suggestions = []) {
  return make(aboutShop
    ? `Сайн асуулт байна. Энэ талаар надад баттай мэдээлэл алга, таамаглаж хэлэхийг хүсэхгүй байна. 🙏\n${OFFER}`
    : 'Уучлаарай, асуултыг тань сайн ойлгосонгүй. 🙏 Арай өөрөөр бичээд үзэх үү? Эсвэл ажилтантай холбож өгөх үү?', suggestions, 'fallback', { topicId: 'unanswered', handoverOffered: true, ...(aboutShop ? { aboutShop: true } : {}) });
}
export const topicById = id => { const topic = topics.find(item => item.id === id && item.shop); return topic ? topicAnswer(topic) : null; };

function knowledgeReply(message, history) {
  const query = normalize(message);
  // Titles and reviewed spellings already have an exact answer; a product code belongs to the catalogue.
  if (topicByTitle.has(query) || categoryByTitle.has(query) || !['shop-6', undefined].includes(faqTopic(message)) || codesIn(message).length) return null;
  const measured = labelledMeasurements(message);
  if (measured) return measured;
  // A one- or two-word reply inside a guided conversation answers our question, not a new one.
  if (lastAssistantMessage(history)?.flow && query.split(' ').length <= 2) return null;
  const entry = findAnswer(message);
  return entry ? present(entry) : null;
}
function rawAnswer(message, history = []) {
  const guessed = /^guess:(.+)$/.exec(lastAssistantMessage(history)?.topicId || '')?.[1];
  if (guessed) {
    const reply = normalize(message);
    if (/^holbo/.test(reply)) return handoverReply();
    if (accepts.test(reply)) return answerById(guessed) || topicById(guessed) || notSure();
    if (declines.test(reply)) return make('Уучлаарай, буруу ойлгожээ. 🙏 Ажилтантай холбож өгөх үү? Эсвэл асуултаа арай өөрөөр бичээрэй.', [], 'conversation', { topicId: 'unanswered', handoverOffered: true });
  }
  if (lastAssistantMessage(history)?.handoverOffered) {
    if (accepts.test(normalize(message))) return handoverReply();
    if (declines.test(normalize(message))) return make('За, ойлголоо. 😊 Өөр асуух зүйл байвал бичээрэй.', [], 'conversation');
  }
  const courteous=message.replace(/^(?:баярлалаа|баярлаа|bayarlalaa|thanks|thank you|уучлаарай|sorry)[!.,\s]+/i,'').trim();
  if(courteous&&courteous!==message.trim())return answer(courteous,history);
  const conversational=conversationReply(message,history);if(conversational)return conversational;
  if (hiddenNames.has(normalize(message))) return baseAnswer(message, history);
  const photos = catalogRequest(message, history);
  if (photos) return photos;
  const request = requestFlow(message, history);
  if (request) return request;
  const service = !topicByTitle.has(normalize(message)) && serviceQuestion(message);
  if (service) return service;
  const known = knowledgeReply(message, history);
  if (known) return known;
  const contactQuery=normalize(message);
  if(/\b(?:hayag|bairshil|haana baidag)\b/.test(contactQuery)&&/\b(?:utas|dugaar|phone)\b/.test(contactQuery)&&!/facebook|battery|hacked/.test(contactQuery))return make(`📍 ${publicStore().address}\nЧимгээ · ${publicStore().phone} 📞`,[],'answer',{topicId:'shop-3'});
  const dialog = (!topicByTitle.has(normalize(message)) || lastAssistantMessage(history)?.flow?.kind==='recommend') && shoppingDialog(message, history);
  if (dialog) return dialog;
  const advice = adviceAnswer(message, history);
  if (advice) return advice;
  const query = normalize(message);
  if (/^(?:za )?bayar(?:lalaa|rlalaa|laa)|^thank/.test(query)) return make('Танд тусалсандаа баяртай байна. Өөр зүйл хэрэгтэй бол хэлээрэй. 🌿', [], 'courtesy');
  if (/^(?:chi|ta).*(?:ezen chimgee|delguuriin ezen)/.test(query)) return make('Би Chimeg Fashion-ийн ухаалаг туслах. Дэлгүүрийн эзэн Чимгээтэй 9912 9016 дугаараар холбогдоно уу.', [], 'identity');
  if (/gomdol|gomo(?:d|l)|asuudal garsan|buruu irsen/.test(query)) return make('Юу болсныг товч хэлж өгнө үү. Чимгээ эзэнтэй 9912 9016 дугаараар мөн шууд холбогдож болно.', [], 'support', {requestHandover:true});
  if (/ochij.*(?:uzeh|uzey|boloh)|bieer.*(?:uzeh|ochih)/.test(query)) return make(`Тавтай морилно уу. 📍 ${publicStore().address}\n${publicStore().hours || 'Ирэх өдрийн ажиллах цагийг 9912 9016-д лавлаарай.'}`, [], 'answer', {topicId:'shop-3'});
  if (detailAccepted(message, history)) {
    const previous = priorTopic(history);
    if (previous) return topicAnswer(previous, true);
  }
  if (lastAssistantMessage(history)?.detailOffered && /^(?:ugui|no|hereggui|bolyo)$/.test(query)) return make('За. 😊 Өөр юугаар туслах вэ?', [], 'conversation');
  if (/^(?:sain\s*(?:baina\s*)?uu|sainu|sain bainuu|sain bnu|snu|sn uu|hi|hello|mendchilgee|ugluunii mend|udriin mend|oroin mend)(?:\s|$)/.test(query)) {
    const words=[...message.matchAll(/[\p{L}\p{N}]+[^\p{L}\p{N}]*/gu)];let rest=message;
    for(let count=Math.min(4,words.length);count>=1;count--){const end=words[count-1].index+words[count-1][0].length;if(/^(?:sain (?:baina )?uu|sain bnu|sn uu|hi|hello|mendchilgee|ugluunii mend|udriin mend|oroin mend)$/.test(normalize(message.slice(0,end)))){rest=message.slice(end).trim();break;}}
    if (rest && normalize(rest) !== query) {
      const result = answer(rest, history);
      return { ...result, reply: `Сайн байна уу! 😊 ${result.reply}` };
    }
    return introduction(history);
  }
  if (/^(?:chi hun|chi bot)/.test(query)) return make('Би Chimeg Fashion-ийн автомат туслах. Дээл, размер, захиалгын мэдээллээр тусална.', [], 'identity');
  if (/^(?:chi hen|ta hen|tanii ner|chinii ner|uuriiguu tanilts|ooriigoo tanilts|uuriinhuu talaar|oorinhoo talaar|chi bot|chi hun|yu hiij chad|chi yu hiij chad)/.test(query)) return make(`${intro}\n\nЮугаар туслах вэ?`, [], 'identity');
  if (/\b(?:utas|dugaar|phone)\b/.test(query)&&/holbo/.test(query)&&!/ajiltan|operator|huntei|zai|battery|facebook|sergee|hacked/.test(query))return topicAnswer(topics.find(t=>t.id==='shop-2'));
  if (/\b(?:ajiltan\w*|operator\w*|hun tei|huntei|zuvluh|holboj|holbood|holboh|holbogdoh)\b/.test(query) || (lastAssistantMessage(history)?.topicId === 'shop-6' && /hurgelt|tulbur|zahialg|razmer|hemje|zasvar|oyodol/.test(query))) return contactAnswer(message, history);
  if (['za', 'zaa', 'ok', 'okay', 'oilgoloo', 'oilgomjtoi', 'tiim', 'tegii', 'bolno'].includes(query)) {
    const prior = priorTopic(history);
    const prompts = { 'shop-2': 'Өөр юуг тодруулахад тань туслах вэ?', 'shop-3': 'Та ажиллах цагийг нь мөн мэдэхийг хүсэж байна уу?', 'shop-6': 'Та ямар асуудлаар ажилтантай ярилцахыг хүсэж байна вэ?' };
    return make(prompts[prior?.id] || 'За. 😊 Өөр юугаар туслах вэ?', [], 'conversation', prior ? { topicId: prior.id } : {});
  }
  if (['oortoo', 'oortoo avna', 'oortoo huvtsas', 'uurtuu', 'uurtuu avna', 'uurtuu huvtsas', 'belgend', 'belegend', 'belgiin'].includes(query)) return make('Эмэгтэй, эрэгтэй эсвэл хүүхдийн хувцас сонирхож байна уу?', ['Эмэгтэй дээл сонгох', 'Эрэгтэй дээл сонгох', 'Хүүхдийн дээл сонгох'], 'conversation', { topicId: 'conversation:shopping' });
  if (lastAssistantMessage(history)?.topicId === 'conversation:shopping') {
    const target = /emegtei/.test(query) ? 'clothes-2' : /eregtei/.test(query) ? 'clothes-3' : /huuhed|huuhdiin/.test(query) ? 'clothes-4' : null;
    if (target) return topicAnswer(topics.find(topic => topic.id === target));
  }
  if (/^(?:bayartai|bye|goodbye|saikhan amraarai|saihan amraarai)$/.test(query)) return make('Баяртай! Сайхан өдөр өнгөрүүлээрэй. 🌿', [], 'farewell');
  if (/^(?:oilgosongui|oilgohgui baina|oilgohgui|yu gesen ug ve)$/.test(query)) return make('Аль хэсгийг нь тодруулж тайлбарлах вэ?', [], 'clarification');
  if (/^(?:yamar bain|sonin yu|sain biz|yu baina)/.test(query)) return make('Сайн байна, баярлалаа! 😊 Танд туслахад бэлэн байна. Та ямар хувцас сонирхож байна вэ?', [], 'conversation');
  const matchedFaq=faqTopic(message);
  if(matchedFaq && matchedFaq!=='shop-6') return topicAnswer(topics.find(t=>t.id===matchedFaq));
  return baseAnswer(message, history);
}

export function catalog() {
  return { categories: categories.map(({ id, title }) => ({ id, title, shop: shopCategories.some(category => category.id === id), topics: topics.filter(topic => topic.category === id).map(({ id, title, aliases }) => ({ id, title, keywords: aliases })) })), topicCount: topics.length, generalKnowledgeEnabled: generalEnabled, libraryTopicCount: libraryTopics.length, shopTopicCount: topics.filter(topic => topic.shop).length, mode: 'local' };
}

export function answer(message, history = []) { return freshReply(rawAnswer(message, history), history); }
