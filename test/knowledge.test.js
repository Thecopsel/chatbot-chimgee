import test from 'node:test';
import assert from 'node:assert/strict';
import { answer } from '../bot.js';
import { answers } from '../data/answers.js';
import { fold, OFFER, answerById } from '../shop-knowledge.js';
import { normalize } from '../language.js';
import { assistantTurn, historyFrom } from '../conversation.js';
import { overview, matches } from '../catalogue-overview.js';
import { readChoice, DAILY_CALLS } from '../understand.js';
import { unansweredEntry } from '../unanswered.js';
import { publicCommentReply } from '../comments.js';
import worker, { MessengerSession } from '../worker.js';

test('answers are short, unique and use Latin patterns; unknown facts say so and offer a person', () => {
  assert.equal(new Set(answers.map(entry => entry.id)).size, answers.length);
  assert.ok(answers.length >= 110);
  for (const entry of answers) {
    assert.ok(entry.reply.length <= 420, entry.id);
    for (const pattern of [...entry.when, entry.not || '']) {
      assert.doesNotMatch(pattern, /[а-яөүё]/i, entry.id);
      // A very short beginning would match unrelated words.
      for (const term of pattern.split(/[ |]/)) if (term.endsWith('*')) assert.ok(fold(term.slice(0, -1)).length >= 2, `${entry.id}: ${term}`);
    }
    if (entry.ask) { assert.doesNotMatch(entry.reply, /₮|%/, entry.id); assert.ok(answerById(entry.id).reply.endsWith(OFFER), entry.id); }
  }
});

const cases = {
  'kb:parking': ['parking bga uu', 'Машинаа хаана тавих вэ', 'zogsool bii yu'],
  'kb:route': ['taksigaar yaj ochih ve', 'танайд яаж очих вэ'],
  'kb:ebarimt': ['ebarimt ugdug uu', 'и-баримт өгөх үү'],
  'kb:abroad': ['bi amerikt baidag zahialj boloh uu'],
  'kb:deposit': ['uridchilgaa heden huvi ve'],
  'kb:rush': ['hurdan oyulj boloh uu 3 honogt'],
  'kb:same-day': ['udur hurgeh uu', 'өнөөдөр хүргэж өгөх үү'],
  'kb:plus-size': ['xxl hemjee bdag uu', 'том размер байгаа юу'],
  'kb:pregnant': ['jiremsen huntei deel oyulj boloh uu'],
  'kb:sash-tie': ['deeliin busiig yaj busleh ve', 'бүсээ яаж бүслэх вэ'],
  'kb:ethnic': ['buriyad deel gej yu ve', 'halh deel yamar baidag ve'],
  'kb:enger': ['Монгол дээл яагаад энгэртэй байдаг вэ', 'har buruu engertei deel'],
  'kb:defect': ['tovch n unasan', 'авсан дээл маань урагдчихлаа'],
  'kb:repair': ['deel jijig bolson'],
  'kb:couple': ['hosiin deel hiideg uu', 'Хуримын дээл захиалж болох уу'],
  'kb:summer': ['зуны дээл'],
  'kb:stain': ['deel deer minii tos dusjee yah we'],
  'kb:custom-price': ['deel oyoh ajliin hols hed ve', 'Захиалгын хөлс хэд вэ', 'материал нь орсон уу'],
  'kb:own-fabric': ['materialaa uguud yu', 'өөрөө даавуугаа авчирч болох уу'],
  'kb:pockets': ['emegtei deel halaastai yu', 'карматай юу'],
  'kb:pockets-men': ['eregtei deel halaastai yu'],
  'kb:vest-price': ['zuimel hantaaz hed ve'],
  'kb:shirt': ['engiin mongol tsamts une'],
  'orders-3': ['deel hed honogt oyoh ve', 'deel oyohod hed honoh ve'],
  'talk:robot': ['chi robot uu'],
  'talk:not-now': ['nadad deel hereggui']
};
for (const [id, questions] of Object.entries(cases)) for (const question of questions) test(`knowledge: ${question}`, () => assert.equal(answer(question).topicId, id));

test('phone-keyboard spelling is understood without touching sizes and product codes', () => {
  assert.equal(normalize('cagaan ceej camc 4i 6ine xuvcas'), 'tsagaan tseej tsamts chi shine huvcas');
  for (const value of ['xl', 'xxl', 'md5', '4 honog', '6 sar']) assert.equal(normalize(value), value);
});

test('measurements named in any order give the chart size', () => {
  assert.match(answer('цээж 92 бэлхүүс 75 ташаа 98').reply, /M размер/);
  assert.match(answer('tashaa 98 tseej 92').reply, /Бэлхүүсний/);
});

test('accepting an offered person hands over once; declining does not', () => {
  const offer = answer('parking bga uu');
  const history = historyFrom([assistantTurn(offer)]);
  assert.equal(history[0].handoverOffered, true);
  for (const yes of ['тийм', 'za', 'tegii', 'holboj ogooch', 'ok']) assert.equal(answer(yes, history).requestHandover, true, yes);
  for (const no of ['үгүй', 'hereggui']) assert.equal(answer(no, history).requestHandover, undefined, no);
  assert.throws(() => historyFrom([{ role: 'user', content: 'x', handoverOffered: true }]));
});

const records = [
  { code: 'WD1', name: 'Эмэгтэй дээл', text: 'WD1 · Эмэгтэй дээл\nҮнэ: 380000 ₮\nРазмер: S, M\ndefault:S: 1 ширхэг' },
  { code: 'WD2', name: 'Эмэгтэй дээл', text: 'WD2 · Эмэгтэй дээл\nҮнэ: 420000 ₮' },
  { code: 'MD1', name: 'Эрэгтэй дээл', text: 'MD1 · Эрэгтэй дээл\nҮнэ: 320000 ₮' },
  { code: 'Z1', name: 'Хантааз', text: 'Z1 · Хантааз\nҮнэ: 220000 ₮' },
  { code: 'Z2', name: 'Хантааз', text: 'Z2 · Хантааз\nҮнэ: 100000 ₮\ndefault:S: 0 ширхэг' }
];
test('catalogue answers use real, in-stock items and admit when there is none', () => {
  assert.match(overview('hamgiin hymd', records), /Хантааз – 220,000₮ \(Z1\)/);
  const cheapest = overview('hamgiin hymd deel', records);
  assert.match(cheapest, /MD1/); assert.doesNotMatch(cheapest, /Z1|WD/);
  assert.match(overview('emegtei deel hed ve', records), /380,000₮[\s\S]*420,000₮/);
  assert.match(overview('huuhdiin deel hed ve', records), /алга/);
  assert.match(matches({ gender: 'эмэгтэй', budget: '400000' }, records), /WD1/);
  assert.match(matches({ gender: 'эмэгтэй', budget: '100000' }, records), /багтах бэлэн загвар одоогоор алга/);
});

function environment(ai) {
  const objects = new Map(), logged = [];
  const env = {
    CHAT_RATE_LIMITER: { limit: async () => ({ success: true }) },
    AI: ai && { run: async (...args) => { env.calls++; return ai(...args); } }, calls: 0, logged,
    QUESTION_LOG: { prepare: () => ({ bind: (...values) => ({ run: async () => logged.push(values) }) }) },
    MESSAGE_SESSIONS: { idFromName: name => name, get: name => {
      if (name !== 'ai-understanding') return { fetch: async () => new Response(JSON.stringify({ result: null, products: name === 'website-library' ? records : null })) };
      if (!objects.has(name)) {
        const db = new Map();
        objects.set(name, new MessengerSession({ storage: { get: async key => db.get(key), put: async (key, value) => { db.set(key, value); } } }, env));
      }
      return { fetch: (url, init) => objects.get(name).fetch(new Request(url, init)) };
    } }
  };
  return env;
}
const say = async (env, message, history = []) => (await worker.fetch(new Request('https://example.test/api/chat', { method: 'POST', body: JSON.stringify({ message, history }) }), env)).json();
const numberOf = async title => { let list = ''; const env = environment(async (_, input) => { list = input.messages[0].content; return { response: 'N' }; }); await say(env, 'huchtei salhind daarah bolov uu'); return new RegExp(`^(\\d+)\\. ${title}`, 'm').exec(list)[1]; };

test('Workers AI only suggests a reviewed question; the customer confirms before the answer is given', async () => {
  const number = await numberOf('Өвлийн дээл дулаан уу');
  const env = environment(async () => ({ response: number }));
  const result = await say(env, 'huchtei salhind daarah bolov uu');
  assert.equal(result.topicId, 'guess:kb:winter');
  assert.match(result.reply, /«Өвлийн дээл дулаан уу» гэж асууж байна уу/);
  assert.doesNotMatch(result.reply, /доторлогоо/);
  const history = [assistantTurn(result)];
  assert.equal((await say(env, 'тийм', history)).topicId, 'kb:winter');
  assert.equal((await say(env, 'үгүй', history)).handoverOffered, true);
  assert.equal(answer('holboj ogooch', history).requestHandover, true);
  await say(env, 'huchtei salhind daarah bolov uu');
  assert.equal(env.calls, 1, 'a repeated question is not paid for twice');
  assert.equal(env.logged[0][2], 'guess');
});
test('Workers AI is not asked when a rule already answers, or about orders, health or single words', async () => {
  const env = environment(async () => ({ response: 'S' }));
  for (const text of ['хаяг хаана вэ', 'parking bga uu', 'үнэ хэд вэ', 'glorbz', 'tolgoi uvduud baina glorb']) await say(env, text);
  assert.equal(env.calls, 0);
});
test('free model text never reaches the customer, and failures or the daily limit fall back politely', async () => {
  for (const response of ['Манай зогсоол үнэгүй', '999', '', '12 yes']) assert.equal(readChoice(response), null);
  for (const ai of [undefined, async () => ({ response: 'Үнэгүй хүргэнэ!' }), async () => { throw new Error('down'); }]) {
    const result = await say(environment(ai), 'huchtei salhind daarah bolov uu');
    assert.equal(result.kind, 'fallback'); assert.match(result.reply, /ажилтантай холбож өгөх үү/);
  }
  const env = environment(async () => ({ response: 'N' }));
  for (let i = 0; i < DAILY_CALLS + 5; i++) await say(env, `huchtei salhind daarah bolov ${'abcdefghij'[i % 10]}${'klmnopqrst'[Math.floor(i / 10) % 10]}${'uvwxyz'[Math.floor(i / 100)]}zq`);
  assert.equal(env.calls, DAILY_CALLS);
});
test('a second question in a row without an answer goes to a person; the website chat gives real contacts instead', async () => {
  const env = environment(async () => ({ response: 'S' }));
  const first = await say(env, 'huchtei salhind daarah bolov uu');
  assert.equal(first.topicId, 'unanswered'); assert.match(first.reply, /баттай мэдээлэл алга/);
  const second = await say(env, 'glorb qzxv salhi', [assistantTurn(first)]);
  assert.match(second.reply, /9912 9016/); assert.match(second.reply, /m\.me/); assert.doesNotMatch(second.reply, /илгээж байна/);
});
test('price and list questions show live items', async () => {
  const env = environment();
  for (const text of ['hamgiin hymd deel hed we', 'yamar yamar deel baigaa ve', 'eregtei deel hed ve']) {
    const result = await say(env, text);
    assert.equal(result.topicId, 'catalog:overview', text); assert.match(result.reply, /MD1/, text);
  }
});

test('questions about facts the shop has not given are logged for the owner', () => {
  assert.equal(unansweredEntry('parking bga uu', answer('parking bga uu'), [], 'web').reason, 'unknown_fact');
  assert.equal(unansweredEntry('deel yaj evheh ve', answer('deel yaj evheh ve'), [], 'web'), null);
});

test('comments get reviewed knowledge, never a guess or small talk', async () => {
  const reply = (message, result) => publicCommentReply({ message, nested: false }, async text => result || answer(text), []);
  assert.match(await reply('бүсээ яаж бүслэх вэ'), /бэлхүүсээр/);
  assert.match(await reply('parking bga uu'), /m\.me/);
  assert.equal(await reply('chi robot uu'), null);
  const guess = await reply('huchtei salhind daarah bolov uu', { kind: 'clarification', topicId: 'guess:kb:winter', guessed: true, reply: 'x' });
  assert.match(guess, /m\.me/); 
  assert.equal(await reply('goy shuu', { kind: 'fallback', topicId: 'unanswered', aboutShop: true, reply: 'x' }), null);
  assert.equal(await reply('asdf qwer uu', { kind: 'fallback', topicId: 'unanswered', reply: 'x' }), null);
});

test('owner prices of 2026-12-22 are quoted, and items on the site keep their own price', async () => {
  assert.match(answer('deel oyoh ajliin hols hed ve').reply, /Эрэгтэй дээл – 350,000₮\n• Эмэгтэй дээл – 250,000₮[\s\S]*зөвхөн оёх хөлс/);
  assert.match(answer('zuimel hantaaz hed ve').reply, /160,000–220,000₮/);
  assert.match(answer('engiin mongol tsamts une').reply, /95,000₮/);
  const deel = await say(environment(), 'deel hed ve');
  assert.match(deel.reply, /420,000–850,000₮[\s\S]*320,000₮ \(MD1\)/);
  assert.doesNotMatch(overview('huuhdiin deel hed ve', records), /850,000/);
});
test('sewing, vest and shirt prices are also answered in public comments', async () => {
  const reply = message => publicCommentReply({ message, nested: false }, async text => answer(text), []);
  assert.match(await reply('дээл оёх хөлс хэд вэ?'), /350,000₮/);
  assert.match(await reply('зүймэл хантааз хэд вэ'), /160,000–220,000₮/);
  assert.match(await reply('монгол цамц хэд вэ'), /95,000₮/);
  assert.match(await reply('эмэгтэй дээл хэд вэ'), /420,000–850,000₮/);
});
