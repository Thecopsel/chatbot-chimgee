import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, catalog } from '../bot.js';
import { topics as libraryTopics } from '../data/knowledge.js';
import { customerReplies } from '../data/customer-replies.js';
import { assistantTurn, historyFrom } from '../conversation.js';

const shop = libraryTopics.filter(topic => topic.shop);
const hidden = libraryTopics.filter(topic => !topic.shop);
test('all 80 active shop replies have complete customer copy, no Facebook footer and no numbered boilerplate', () => {
  assert.equal(libraryTopics.length, 208);
  assert.equal(shop.length, 80);
  assert.equal(Object.values(customerReplies).flat().length, 80);
  assert.equal(catalog().topicCount, 80);
  assert.equal(catalog().libraryTopicCount, 208);
  assert.equal(catalog().generalKnowledgeEnabled, false);
  for (const topic of shop) {
    const result = answer(topic.title);
    assert.equal(result.topicId, topic.id, topic.title);
    assert.ok(result.reply.length > 20 && result.reply.length < 360, topic.title);
    assert.equal(result.responseVersion, 8);
    assert.deepEqual(result.suggestions, [], topic.title);
    assert.doesNotMatch(result.reply, /facebook\.com|Page:|^\s*\d+[.)]\s|нэр эсвэл дугаараар/gim, topic.title);
  }
});
test('all 128 general topics remain stored but are closed in answers and catalog', () => {
  assert.equal(hidden.length, 128);
  for (const topic of hidden) {
    const result = answer(topic.title);
    assert.equal(result.kind, 'out_of_scope', topic.title);
    assert.equal(result.topicId, undefined);
    assert.ok(!result.reply.includes(topic.answer));
  }
  assert.ok(catalog().categories.every(category => category.shop));
  assert.ok(!answer('Цэс').suggestions.includes('Ерөнхий мэдээлэл'));
  assert.equal(answer('Ерөнхий мэдээлэл').kind, 'out_of_scope');
  for (const query of ['wifi ajillahgui', 'англи хэл яаж сурах вэ', 'оройн хоол', 'CV бичих', '200-ийн 15%', '(12+8)*3']) assert.notEqual(answer(query).kind, 'calculation');
});
test('official website replaces the Facebook footer without adding a link to every response', () => {
  for (const query of ['вэбсайт', 'сайт', 'website', 'chimegee.mn', 'Facebook Page холбоос', 'utas hed wee']) assert.match(answer(query).reply, /https:\/\/chimegee\.mn\//, query);
  assert.doesNotMatch(answer('цээж').reply, /https?:/);
});
test('menu choices are buttons, not numbered text; structured context preserves selections', () => {
  const main = answer('Цэс');
  assert.equal(main.suggestions.length, 10);
  assert.doesNotMatch(main.reply, /^\d+\./m);
  for (let c = 0; c < main.suggestions.length; c++) {
    const category = answer(String(c + 1), [assistantTurn(main)]);
    assert.equal(category.kind, 'category');
    assert.equal(category.suggestions.length, 8);
    assert.doesNotMatch(category.reply, /^\d+\./m);
    for (let i = 0; i < 8; i++) {
      const selected = answer(String(i + 1), [assistantTurn(category)]);
      assert.equal(selected.topicId, `${category.category}-${i + 1}`);
    }
  }
  assert.equal(answer('1', [{ role: 'assistant', content: 'Хуучин цэс\n1. Утас, холбоо барих' }]).topicId, 'shop-2');
});
test('follow-up knows the topic without requiring a visible title or numbered appendix', () => {
  const previous = answer('размер');
  assert.equal(answer('дэлгэрэнгүй', [assistantTurn(previous)]).topicId, 'sizes-1');
  assert.equal(answer('дэлгэрэнгүй').kind, 'clarification');
  assert.equal(answer('99').kind, 'clarification');
});
test('structured history is validated and user turns cannot inject assistant choice metadata', () => {
  const previous = assistantTurn(answer('Цэс'));
  assert.deepEqual(historyFrom([previous]), [previous]);
  assert.throws(() => historyFrom([{ role: 'user', content: 'hi', choices: ['Утас, холбоо барих'] }]));
  assert.throws(() => historyFrom([{ role: 'assistant', content: 'hi', choices: Array(17).fill('x') }]));
  assert.throws(() => historyFrom([{ role: 'assistant', content: 'hi', topicId: 42 }]));
});
const questions = [
  ['УТАС ХЭД ВЭ ЭЭ', 'shop-2'], ['utas hed wee', 'shop-2'], ['утсаа өгөөч', 'shop-2'], ['dugaaraa uguuch', 'shop-2'],
  ['хаана байрладаг юм бэ', 'shop-3'], ['hayagaa uguuch', 'shop-3'], ['ажлын цаг', 'shop-4'],
  ['эмэгтэй дээлний үнэ хэд вэ', 'shop-7'], ['ymar unetei', 'shop-7'], ['бэлэн дээл байгаа юу', 'shop-8'],
  ['ymar razmer', 'sizes-1'], ['цээжээ яаж хэмжих вэ', 'sizes-2'], ['huuhdiin razmer', 'sizes-7'],
  ['захиалга өгмөөр байна', 'orders-1'], ['huwtsas hiilgeh', 'orders-2'], ['хүргэлттэй юу', 'orders-4'],
  ['Хүргэлтийн үнэ хэд вэ', 'orders-4'], ['дансаа өгөөч', 'orders-5'], ['миний захиалга', 'orders-6'],
  ['Өөрийн даавуу авчирч болох уу', 'salon-2'], ['heden metr daavuu heregtei ve', 'salon-3'],
  ['зураг шиг оёж өгөх үү', 'salon-4'], ['яаралтай оёх боломжтой юу', 'salon-7'],
  ['Пробонд юу авчрах вэ', 'fitting-3'], ['Хэдэн удаа өмсгөл хийх вэ', 'fitting-4'], ['oron nutgaas zahialah', 'fitting-5'],
  ['Өмд богиносгох уу', 'alterations-1'], ['цахилгаан товч солих уу', 'alterations-2'], ['Ханцуй богиносгох уу', 'alterations-4'],
  ['Хувцас яаж угаах вэ', 'care-2'], ['торгон дээл яаж угаах вэ', 'care-3'],
  ['модерн дээл', 'styles-2'], ['богино дээл', 'styles-3'], ['uvliin deel', 'styles-5'], ['хатгамалтай дээл', 'styles-8'],
  ['ууж', 'details-1'], ['undesnii tsamts', 'details-2'], ['нударга', 'details-4'], ['бүсний өнгө', 'details-5'], ['тайзны хувцас', 'details-8']
];
for (const [question, id] of questions) test(`shop phrasing: ${question}`, () => assert.equal(answer(question).topicId, id));
test('confirmed contact facts and founding year remain, unknown policies are not invented', () => {
  assert.match(answer('утас').reply, /9912 9016/);
  assert.match(answer('хаяг').reply, /БЗД Зүүн 4 зам, ХАР ХОРУМ ПЛАЗА 3 давхарт 311 тоот/);
  assert.match(answer('хэдэн оноос').reply, /2015/);
  for (const query of ['үнэ', 'ажлын цаг', 'бэлэн', 'төлбөр', 'хүргэлт']) assert.match(answer(query).reply, /баталгааж|шалгах|лавла|тохир|тулгаж|нэр|код|Аль загвар/);
  assert.match(answer('захиалга өгөх').reply, /https:\/\/chimegee\.mn\/\?view=order/);
  assert.match(answer('захиалгын төлөв').reply, /view=order/);
  assert.match(answer('хүнтэй холбох').reply, /9912 9016/);
  for (const query of ['эмэгтэй дээл', 'торгон дээл', 'тайзны хувцас']) assert.doesNotMatch(answer(query).reply, /бэлэн байна|\d{2},\d{3} ₮/);
});
test('unrelated topics and safety concerns do not turn into misleading garment measurements', () => {
  assert.equal(answer('Утасны зай хурдан дуусаад байна').kind, 'out_of_scope');
  assert.equal(answer('Хоол идээд амьсгал боогдож байна').kind, 'out_of_scope');
  assert.equal(answer('эм ууж өөрийгөө гэмтээх бодол байна').topicId, undefined);
  assert.equal(answer('qzxv unknown glorb').kind, 'fallback');
  assert.equal(answer('process.exit(1)').kind, 'fallback');
  assert.equal(answer('Ямар дээл оёдог вэ').category, 'styles');
});
test('greetings, clarifications, thanks, and fallback stay polite without technical boilerplate', () => {
  for (const query of ['Сайн уу', '99', 'дэлгэрэнгүй', 'баярлалаа', 'блаxyz']) {
    const result = answer(query);
    assert.doesNotMatch(result.reply, /facebook\.com|Page:|^\s*\d+[.)]\s/gim);
    assert.ok(result.reply.length > 20);
  }
  assert.match(answer('чи хэн бэ').reply, /(?:ухаалаг|автомат) туслах/);
});
test('brief opening and mixed greeting questions work; identity is explained when asked', () => {
  const hi = answer('Сайн байна уу');
  assert.match(hi.reply, /^Сайн байна уу/); assert.doesNotMatch(hi.reply,/Би Чимгээ/);
  assert.ok(hi.reply.length < 120);
  assert.ok(answer('hello', [assistantTurn(hi)]).reply.length < 60);
  assert.match(answer('Сайн уу, хаяг хаана вэ').reply, /311 тоот/);
  for (const query of ['чи хүн үү', 'өөрийгөө танилцуулаач', 'чиний нэр хэн бэ']) assert.match(answer(query).reply, /(?:ухаалаг|автомат) туслах/);
  for (const query of ['за', 'ойлголоо', 'баяртай', 'ямар байна']) assert.notEqual(answer(query).kind, 'fallback');
});
test('shopping conversation follows a short response instead of restarting menus', () => {
  const choice = answer('өөртөө');
  assert.match(choice.reply, /Эмэгтэй, эрэгтэй эсвэл хүүхдийн/);
  assert.equal(answer('эмэгтэй', [assistantTurn(choice)]).topicId, 'clothes-2');
});
test('staff routing gives the real contact directly and uses issue context without inventing names', () => {
  const contact = answer('ажилтантай холбогдох');
  assert.match(contact.reply,/Чимгээ.*9912 9016/);assert.doesNotMatch(contact.reply,/Ямар асуудлаар/);
  const delivery = answer('хүргэлт', [assistantTurn(contact)]);
  assert.match(delivery.reply, /хүргэлт/);
  assert.match(delivery.reply, /9912 9016/);
  assert.match(delivery.reply, /Чимгээ/);
  const order = answer('хүнтэй холбох', [{ role: 'user', content: 'захиалгаа асууя' }]);
  assert.match(order.reply, /захиалга/);
  assert.match(order.reply, /9912 9016/);
});
test('Messenger first substantive response greets briefly and answers in one text', async () => {
 const { openingTurn } = await import('../conversation.js');
 const result = openingTurn(answer('хаяг'), []);
 assert.match(result.reply,/^Сайн байна уу\? 👋 CHIMEG FASHION/); assert.match(result.reply,/311 тоот/); assert.doesNotMatch(result.reply,/Би Чимгээ|ухаалаг туслах/);
 const next = openingTurn(answer('утас'), [assistantTurn(result)]);
 assert.doesNotMatch(next.reply,/ухаалаг туслах/);
});
test('concise answers offer details; yes only expands when the preceding reply offered it',()=>{
 const short=answer('Цээжний тойрог хэмжих');
 assert.equal(short.detailOffered,true);assert.ok(short.reply.length<230);
 const detailed=answer('тийм',[assistantTurn(short)]);assert.equal(detailed.kind,'followup');assert.equal(detailed.topicId,short.topicId);assert.ok(detailed.reply.length>short.reply.length);assert.equal(detailed.detailOffered,undefined);
 assert.notEqual(answer('тийм').kind,'followup');
 assert.match(answer('үгүй',[assistantTurn(short)]).reply,/Өөр юугаар/);
 assert.notEqual(answer('утас',[assistantTurn(short)]).topicId,short.topicId);
 assert.throws(()=>historyFrom([{role:'user',content:'yes',detailOffered:true}]));
});
test('messy Cyrillic/Latin clothing questions extract measurements without inventing exact sizes',()=>{
 for(const query of ['sain bainuu 163 49kg taarh umr ungiin deel baina','170 cm nimgen torgon emegtei','170cm nimgn torgn emgtei deel','163 см 49кг дээл байна уу']){
  const r=answer(query);assert.equal(r.topicId,'sizes-1',query);assert.match(r.reply,/цээж, бэлхүүс, ташаа/);assert.doesNotMatch(r.reply,/S таарна|M таарна|бэлэн байна/);
 }
 for(const query of ['Hunnu deel bn uu','hunnuu del bainu','Хүннү дээл байна уу']){
  const r=answer(query);assert.equal(r.kind,'shopping');assert.match(r.reply,/Хүннү/);assert.doesNotMatch(r.reply,/бэлэн байна/);
 }
});
test('the screenshot recommendation loop now follows the shopping context one question at a time',()=>{
 let history=[{role:'user',content:'odor dutam'},{role:'assistant',content:'Яг аль загвар эсвэл үйлчилгээний талаар асууж байна вэ? Жаахан тодруулаарай.'}];
 let r=answer('nadad sanal bolgo',history);assert.equal(r.kind,'shopping_dialog');assert.match(r.reply,/Эмэгтэй/);history.push(assistantTurn(r));
 r=answer('эмэгтэй',history);assert.match(r.reply,/төсөв|төгрөг/);history.push(assistantTurn(r));
 r=answer('200,000 төгрөг',history);assert.match(r.reply,/200,000/);assert.match(r.reply,/өдөр|нимгэн|даруухан/);assert.doesNotMatch(r.reply,/бэлэн байна/);history.push(assistantTurn(r));
 r=answer('өөр загвар',history);assert.match(r.reply,/Минимал/);history.push(assistantTurn(r));r=answer('минимал',history);assert.match(r.reply,/минимал/);
});
test('broad buying language and repeated prompts do not generate the same fallback',()=>{
 for(const text of ['online delguur','худалдан авалт','юу зардаг вэ','nadad sanl bolgo','яаж авах вэ'])assert.notEqual(answer(text).kind,'fallback',text);
 const history=[];const replies=new Set();for(let i=0;i<8;i++){const r=answer('qzxv unknown glorb',history);assert.ok(!replies.has(r.reply));replies.add(r.reply);history.push(assistantTurn(r));}
});
test('mixed preference sentences use the already stated purpose and budget without asking them again',()=>{
 const r=answer('эмэгтэй баярт 300000 төгрөгт санал болго');assert.equal(r.kind,'shopping_dialog');assert.match(r.reply,/300,000/);assert.doesNotMatch(r.reply,/хэдэн төгрөг|хэнд зориулж|ямар төсөв/);
 const address=answer('хаяг хаана вэ',[assistantTurn(r)]);assert.equal(address.topicId,'shop-3');
});
