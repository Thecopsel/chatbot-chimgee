import { categories, topics } from './data/knowledge.js';
import { shopAnswer, shopCategories, publicStore } from './data/shop.js';

const transliteration = { а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ё:'yo', ж:'j', з:'z', и:'i', й:'i', к:'k', л:'l', м:'m', н:'n', о:'o', ө:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ү:'u', ф:'f', х:'h', ц:'ts', ч:'ch', ш:'sh', щ:'sh', ъ:'', ы:'y', ь:'', э:'e', ю:'yu', я:'ya' };
export const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[а-яёөү]/g, letter => transliteration[letter]).replace(/w/g, 'v').replace(/kh/g, 'h').replace(/[^a-z0-9%]+/g, ' ').trim().replace(/\s+/g, ' ');
const stop = new Set('vee veee bnu bn bgaa yuma yum yuum uuu yu ve be yaj bi nadad tuhai gej boloh bol bas baina bna ogooch uguuch hiih hii yah baina uu u ii iin yn nii niiig iig bolon ba n tuunii'.split(' '));
const tokens = text => normalize(text).split(' ').filter(token => token && !stop.has(token));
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
const menuCommands = new Set(['menu', 'tses', 'tses harah', 'buh sedev', 'sedevuud', 'ehleh', 'start', 'help', 'tuslamj', 'songolt', 'tsesruu butsah', 'butsa h', 'butsah', 'home', 'sedevuudiig haruul']);
const followupCommands = new Set(['delgerengui', 'delgeruul', 'jish ee', 'jishee', 'dahin tailbarla', 'iluu medeelel']);
const greetingCommands = new Set(['sain uu', 'sain baina uu', 'snu', 'sn uu', 'hi', 'hello', 'sainu', 'sain bnu', 'mend']);
const categoryChoices = () => [...shopCategories.map(({ title }) => title), 'Ерөнхий мэдээлэл'];
const generalCategories = categories.filter(category => !shopCategories.some(shop => shop.id === category.id));
function make(reply, suggestions = [], kind = 'answer', extra = {}) {
  const choices = [...new Set(suggestions)].slice(0, 16);
  return { mode: 'local', kind, reply: reply + (choices.length ? `\n\nТанд хэрэгтэй сэдвээ нэр эсвэл дугаараар сонгоорой:\n${choices.map((title, i) => `${i + 1}. ${title}`).join('\n')}` : ''), suggestions: choices, ...extra };
}
function menu(prefix = `Сайн байна уу! 🌿 ${publicStore().name || 'Манай Page'}-д тавтай морил.\n${publicStore().description}\nЗагвар, утас, хаяг, размер, захиалга, оёдлын салон, арчилгааны сэдвээс сонгоорой.`) {
  return make(prefix, categoryChoices(), 'menu');
}
function generalMenu() {
  return make('Ерөнхий мэдээллийн сан. Энэ хэсэг нь дэлгүүрийн бүтээгдэхүүний мэдээллээс тусдаа бэлэн зөвлөгөө юм.', generalCategories.map(category => category.title), 'menu');
}
function categoryMenu(category) {
  return make(`${category.title}\nДоорх сэдвээс сонгоорой.`, topics.filter(topic => topic.category === category.id).map(topic => topic.title), 'category', { category: category.id });
}
function topicAnswer(topic) {
  return make(`${topic.title}\n\n${topic.shop ? shopAnswer(topic) : topic.answer}`, [...topics.filter(item => item.category === topic.category && item.id !== topic.id).slice(0, 3).map(item => item.title), 'Цэс'], 'answer', { topicId: topic.id });
}
function lastAssistant(history) { return history.findLast(item => item.role === 'assistant')?.content || ''; }
function priorTopic(history) {
  const title = lastAssistant(history).split('\n')[0];
  return topicByTitle.get(normalize(title));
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

export function answer(message, history = []) {
  const query = normalize(message);
  if (menuCommands.has(query)) return menu();
  if (['eronhii medeelel', 'general', 'buh angilal'].includes(query)) return generalMenu();
  if (/^\d{1,2}$/.test(query)) {
    const choices = [...lastAssistant(history).matchAll(/^\d+\. (.+)$/gm)].map(match => match[1]);
    const selected = choices[Number(query) - 1];
    if (selected) return answer(selected);
    return make('Энэ дугаар өмнөх сонголтод алга байна. Та “Цэс” гэж бичээд сэдвээ дахин сонгоорой.', ['Цэс'], 'clarification');
  }
  if (greetingCommands.has(query)) return menu();
  if (['bayarlalaa', 'bayrlalaa', 'thanks', 'thank you', 'mash ih bayarlalaa'].includes(query)) return make('Танд тусалсандаа баяртай байна. Өөр сэдэв сонирхвол асуугаарай.', ['Цэс']);
  if (['chi hen be', 'chi yu hiij chadah ve', 'yu hiij chadah ve', 'chinii bolomj', 'tanii bolomj'].includes(query)) return menu();
  const topic = topicByTitle.get(query);
  if (topic) return topicAnswer(topic);
  const category = categoryByTitle.get(query);
  if (category) return categoryMenu(category);
  const previous = priorTopic(history);
  if (followupCommands.has(query)) {
    if (!previous) return make('Аль сэдвийн талаар дэлгэрүүлэх вэ? Сэдвийн нэр эсвэл бүтэн асуултаа бичээрэй.', categoryChoices(), 'clarification');
    return make(`${previous.title}\n\n${previous.shop ? shopAnswer(previous) : previous.answer}\n\nЭнэ сэдвээр одоогоор бэлдсэн тайлбар ийм байна. Илүү нарийн асуудлаа бүтэн өгүүлбэрээр бичих эсвэл холбоотой сэдвээс сонгоорой.`, [...topics.filter(item => item.category === previous.category && item.id !== previous.id).slice(0, 5).map(item => item.title), 'Цэс'], 'followup', { topicId: previous.id });
  }
  const calculation = calculations(message);
  if (calculation) return calculation;
  // Urgent guidance must not be displaced by a generic food/home keyword.
  const urgent = [
    [/амиа хорло|өөрийгөө гэмтээ|амьдрах хүсэлгүй|suicid|amia horlo|uuriiguu gemtee/i, 'wellbeing-7'],
    [/амьсгал\S* (?:боог|хүндр)|ухаан алд|цээж\S* (?:хүчтэй )?өвд|amisgal.*(?:boog|hundr)/i, 'health-7'],
    [/((?<![\p{L}])угаар[\p{L}]*|carbon monoxide)/iu, 'environment-8']
  ];
  for (const [pattern, id] of urgent) if (pattern.test(message)) return topicAnswer(topics.find(item => item.id === id));
  const commerceIntents = [
    [/^(?=.*\b(?:hurgelt|hurgeltiin|hurgelttei|hurguuleh|delivery)\b)(?=.*\b(?:une|uniin|unetei|price)\b)/, 'orders-4'],
    [/\b(?:une|uniin|unetei|price)\b/, 'shop-7'],
    [/\b(?:belen|uldegdel|stock)\b/, 'shop-8'],
    [/\b(?:utas|phone)\b(?!.*(?:zai|battery))/, 'shop-2'],
    [/\b(?:hayag|bairshil|location|address)\b(?!.*(?:facebook|sergee|hacked))/, 'shop-3'],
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
    if (close.length > 1) return make('Таны асуулт хэд хэдэн сэдэвтэй ойролцоо байна. Аль талаар мэдэх вэ?', close.slice(0, 6).map(item => item.topic.title), 'clarification');
    return topicAnswer(best.topic);
  }
  const categoryMatch = categories.map(item => ({ item, score: score(message, item.aliases) })).sort((a, b) => b.score - a.score)[0];
  if (categoryMatch.score > 0) return categoryMenu(categoryMatch.item);
  const words = tokens(message).filter(word => word.length >= 5);
  const nearby = labels.filter(({ labels }) => labels.some(label => tokens(label).some(key => key.length >= 5 && words.some(word => editDistanceOne(word, key))))).slice(0, 5).map(({ topic }) => topic.title);
  return make('Таны асуултад яг тохирох бэлэн мэдээлэл одоогоор олдсонгүй. Та сонирхсон загвар, үйлчилгээ эсвэл асуудлаа жаахан тодруулж бичнэ үү. Эсвэл доорх сэдвээс сонгоход тань тусалъя. Баталгаагүй мэдээлэл таамаглан хэлэхгүй.', nearby.length ? nearby : categoryChoices(), 'fallback');
}

export function catalog() {
  return { categories: categories.map(({ id, title }) => ({ id, title, shop: shopCategories.some(category => category.id === id), topics: topics.filter(topic => topic.category === id).map(({ id, title, aliases }) => ({ id, title, keywords: aliases })) })), topicCount: topics.length, shopTopicCount: topics.filter(topic => topic.shop).length, mode: 'local' };
}
