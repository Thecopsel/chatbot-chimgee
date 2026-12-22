// "What do you have / how much / which is cheapest" without a product code: real items from the synced site.
import { normalize } from './language.js';
import { codesIn } from './product-catalog.js';
import { publicStore } from './data/shop.js';
import store from './data/store.json' with { type: 'json' };

const shopLink = () => new URL('?view=shop', publicStore().website).href;
const money = value => `${value.toLocaleString('en-US')}₮`;
const LIST = /\b(?:yamar|yuu?|ymar|belen)\b.*\b(?:deel\w*|zagvar\w*|baraa\w*|huvtsas\w*|hantaaz\w*|tsamts\w*)\b.*\b(?:baigaa|bga|bnu|baina|bii|baidag|bdag|zardag|bn)\b/;
const CHEAPEST = /\bhamgiin (?:hyamd|hymd|hyamdhan|hymdhan|baga une)\w*/;
const ASKS_PRICE = /\b(?:hed|hediin|une\w*|ontei)\b/;
const DEAREST = /\bhamgiin (?:unetei|ontei|undur une|ih une)\w*/;

export function products(records) {
  return records.map(({ code, name, text }) => {
    const price = Number(/^Үнэ: ([\d ,.]+) ₮$/m.exec(text)?.[1].replace(/[ ,.]/g, ''));
    const sizes = /^Размер: (.+)$/m.exec(text)?.[1] || '';
    const counts = [...text.matchAll(/: (\d+) ширхэг$/gm)].map(match => Number(match[1]));
    return { code, name, price, sizes, soldOut: counts.length > 0 && counts.every(count => count === 0) };
  }).filter(item => item.code && item.price > 0 && !item.soldOut);
}

export function wanted(query) {
  const gender = /\b(?:em[e]?gtei\w*|emgtei)\b/.test(query) ? 'эмэгтэй' : /\b(?:er[e]?gtei\w*)\b/.test(query) ? 'эрэгтэй' : /\b(?:huuhed\w*|huuhdiin)\b/.test(query) ? 'хүүхд' : null;
  const kind = /\bhantaaz\w*/.test(query) ? 'хантааз' : /\btsamts\w*/.test(query) ? 'цамц' : /\bdeel\w*/.test(query) ? 'дээл' : null;
  return { gender, kind };
}
function select(items, { gender, kind }) {
  return items.filter(({ name }) => {
    const title = name.toLowerCase();
    return (!gender || title.includes(gender)) && (!kind || title.includes(kind));
  });
}
// One line per name and price, so ten items stay readable.
function lines(items) {
  const groups = new Map();
  for (const item of [...items].sort((a, b) => a.price - b.price)) {
    const key = `${item.name}|${item.price}`;
    if (!groups.has(key)) groups.set(key, { ...item, codes: [] });
    groups.get(key).codes.push(item.code);
  }
  return [...groups.values()].slice(0, 6).map(({ name, price, codes }) => `• ${name} – ${money(price)} (${codes.slice(0, 5).join(', ')})`).join('\n');
}

export function overview(query, records) {
  const items = products(records);
  if (!items.length) return null;
  const filter = wanted(query);
  const found = select(items, filter);
  if (!found.length) return `Яг ийм бэлэн загвар сайтад одоогоор алга. Захиалгаар оёулах боломжийг ажилтнаас лавлаж болно.\nОдоо байгаа бусад загвар:\n${shopLink()}`;
  const extreme = CHEAPEST.test(query) ? Math.min(...found.map(item => item.price)) : DEAREST.test(query) ? Math.max(...found.map(item => item.price)) : null;
  if (extreme) return `${CHEAPEST.test(query) ? 'Хамгийн хямд' : 'Хамгийн өндөр үнэтэй'} нь:\n${lines(found.filter(item => item.price === extreme))}\nКодыг нь бичвэл зураг, размер, үлдэгдлийг харуулъя.`;
  const usual = filter.kind === 'дээл' && filter.gender !== 'хүүхд' && ASKS_PRICE.test(query) ? `Манай дээл ихэвчлэн ${store.prices.deel}.\n` : '';
  return `${usual}Одоо сайтад байгаа загвар:\n${lines(found)}\nКодыг нь бичвэл зураг, размер, үлдэгдлийг харуулъя.`;
}
export function matches(data, records) {
  const budget = Number(data.budget);
  const gender = { 'эмэгтэй': 'эмэгтэй', 'эрэгтэй': 'эрэгтэй', 'хүүхдийн': 'хүүхд' }[data.gender];
  const found = select(products(records), { gender, kind: null });
  const affordable = budget > 0 ? found.filter(item => item.price <= budget) : found;
  if (affordable.length) return `Сайтад байгаагаас танд тохирох нь:\n${lines(affordable)}\nКодыг нь бичвэл зургийг нь үзүүлье.`;
  if (found.length) return `Энэ төсөвт багтах бэлэн загвар одоогоор алга. Хамгийн ойр нь:\n${lines(found.filter(item => item.price === Math.min(...found.map(x => x.price))))}`;
  return gender ? 'Ийм бэлэн загвар сайтад одоогоор алга. Захиалгаар оёулах боломжийг ажилтнаас лавлаарай.' : null;
}

export async function answerWithCatalogue(message, history, result, env) {
  if (!env.MESSAGE_SESSIONS || codesIn(message).length || result.requestHandover) return result;
  const query = normalize(message);
  const finished = result.kind === 'shopping_dialog' && result.flow?.step === 'result';
  const asksPrice = ['shop-7', 'shop-8'].includes(result.topicId) && result.kind === 'answer' || result.topicId === 'kb:deel-price';
  const asksList = CHEAPEST.test(query) || DEAREST.test(query) || LIST.test(query) && !['service', 'image_help', 'catalog_link'].includes(result.kind) && !/material|daavuu|ungu|ongo|razmer/.test(query);
  if (!finished && !asksPrice && !asksList) return result;
  let records;
  try {
    const stub = env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('website-library'));
    records = (await (await stub.fetch('https://internal/website-catalogue')).json()).products;
  } catch { return result; }
  if (!Array.isArray(records) || !records.length) return result;
  if (finished) {
    const text = matches(result.flow.data, records);
    return text ? { ...result, reply: `${result.reply}\n\n${text}` } : result;
  }
  const reply = overview(query, records);
  return reply ? { mode: 'local', responseVersion: 8, kind: 'website', topicId: 'catalog:overview', suggestions: [], reply } : result;
}
