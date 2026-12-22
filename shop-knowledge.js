// Matches a message to the reviewed answers in data/answers.js.
// Deterministic: same message, same answer. No match returns null and the other handlers continue.
import { normalize } from './language.js';
import { answers } from './data/answers.js';
import { approximateSize } from './shopping.js';
import { publicStore } from './data/shop.js';

export const OFFER = 'Ажилтантай холбож өгөх үү?';

// People write ө/ү/у as o, u or v and double letters freely, so compare a folded spelling.
export function fold(text) {
 return text.replace(/u/g, 'o').replace(/y/g, 'i').replace(/ts/g, 'c').replace(/(.)\1+/g, '$1');
}
const compile = pattern => pattern.split(' ').map(group => group.split('|').map(term => {
 const prefix = term.endsWith('*');
 return { text: fold(normalizeTerm(prefix ? term.slice(0, -1) : term)), prefix };
}));
// Terms are already Latin; only the letter rules of normalize() apply, never its spelling correction.
function normalizeTerm(term) { return term.toLowerCase().replace(/w/g, 'v').replace(/kh/g, 'h'); }
const hit = (word, term) => term.prefix ? word.startsWith(term.text) : word === term.text;

const compiled = answers.map(entry => ({
 entry, ways: entry.when.map(compile), not: entry.not ? compile(entry.not)[0] : []
}));

// Each group needs its own word: "deel* yamar|deel*" is not satisfied by one "deel".
function assign(groups, words, used = new Set()) {
 if (!groups.length) return 0;
 let best = -1;
 for (let i = 0; i < words.length; i++) {
  if (used.has(i)) continue;
  const term = groups[0].find(item => hit(words[i], item));
  if (!term) continue;
  used.add(i);
  const rest = assign(groups.slice(1), words, used);
  used.delete(i);
  if (rest >= 0) best = Math.max(best, rest + 10 + term.text.length);
 }
 return best;
}

export function findAnswer(message) {
 const words = fold(normalize(message)).split(' ').filter(Boolean).slice(0, 40);
 let found = null, top = 0;
 for (const { entry, ways, not } of compiled) {
  if (entry.max && words.length > entry.max) continue;
  if (words.some(word => not.some(term => hit(word, term)))) continue;
  for (const way of ways) {
   const score = assign(way, words);
   if (score > top) { top = score; found = entry; }
  }
 }
 return found;
}

export function present(entry) {
 const offer = entry.ask || entry.offer;
 return {
  mode: 'local', responseVersion: 8, kind: entry.as ? 'answer' : 'knowledge', topicId: entry.as || entry.id, suggestions: [],
  reply: entry.reply + (entry.ask ? `\n${OFFER}` : ''),
  ...(entry.ask ? { unknownFact: true } : {}),
  ...(offer ? { handoverOffered: true } : {}), ...(entry.handover ? { requestHandover: true } : {}),
  ...(entry.lookup ? { lookup: true } : {})
 };
}
const byId = new Map(answers.map(entry => [entry.id, entry]));
export const answerById = id => byId.has(id) ? present(byId.get(id)) : null;

// "цээж 92 бэлхүүс 75 ташаа 98" in any order.
export function labelledMeasurements(message) {
 const q = normalize(message);
 const value = pattern => Number(new RegExp(`\\b(?:${pattern})\\w*(?: (?:ni|n|bol|hemjee|toirog))? (\\d{2,3})\\b`).exec(q)?.[1]) || null;
 const chest = value('tseej'), waist = value('b[eo]lh'), hip = value('tasha|ongon|bogs');
 if ([chest, waist, hip].filter(Boolean).length < 2) return null;
 const make = reply => ({ mode: 'local', responseVersion: 8, kind: 'shopping', topicId: 'sizes-1', suggestions: [], reply });
 const heard = [chest && `цээж ${chest}`, waist && `бэлхүүс ${waist}`, hip && `ташаа ${hip}`].filter(Boolean).join(', ');
 if (!chest || !waist || !hip) return make(`Баярлалаа, ${heard} см гэж тэмдэглэлээ. ${!chest ? 'Цээжний' : !waist ? 'Бэлхүүсний' : 'Ташааны'} тойргоо бас хэлээрэй, тэгвэл размерыг тань хэлье.`);
 const size = approximateSize(chest, waist, hip);
 return make(size
  ? `Баярлалаа, ${heard} см гэж ойлголоо. Танд ойролцоогоор ${size} размер тохирно. Загвар бүрийн эсгүүр өөр тул захиалахын өмнө ${publicStore().phone}-д баталгаажуулаарай.`
  : `Баярлалаа, ${heard} см гэж ойлголоо. Энэ нь манай XS–XL хүснэгтээс гадуур тул биеийн хэмжээгээр оёулах нь тохиромжтой. Чимгээтэй ярилцаарай: ${publicStore().phone}`);
}
