import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, catalog } from '../bot.js';
import { categories, topics } from '../data/knowledge.js';

test('all 208 topic menu selections resolve uniquely to nonempty local content', () => {
  assert.equal(new Set(topics.map(topic => topic.id)).size, 208);
  assert.equal(new Set(topics.map(topic => topic.title)).size, 208);
  assert.equal(categories.length, 26);
  assert.equal(catalog().topicCount, 208);
  for (const topic of topics) {
    const result = answer(topic.title);
    assert.equal(result.topicId, topic.id, topic.title);
    assert.ok(result.reply.includes(topic.shop ? 'Page: https://www.facebook.com/' : topic.answer), topic.title);
    assert.ok(topic.answer.length > 60, topic.title);
    assert.ok(result.reply.length <= 4000, topic.title);
  }
});
const questions = [
  ['англи хэл яаж сурах вэ', 'education-2'],
  ['angli hel surmaar baina', 'education-2'],
  ['Тэтгэлэг хаанаас хайх вэ?', 'education-7'],
  ['WiFi ajillahgui', 'technology-3'],
  ['компьютер гацах үед яах вэ', 'technology-2'],
  ['Утасны зай хурдан дуусаад байна', 'technology-4'],
  ['Facebook хаягаа алдсан', 'security-4'],
  ['nuuts ugee yaj hamgaalah ve', 'security-1'],
  ['Зээл авахдаа юу анхаарах вэ?', 'money-3'],
  ['CV yaj bichih ve', 'career-1'],
  ['ажлын ярилцлагад бэлдэх', 'career-2'],
  ['Оройн хоолонд юу хийх вэ?', 'food-1'],
  ['Будаа яаж агшаах вэ?', 'food-2'],
  ['нойроо сайжруулах', 'health-1'],
  ['Надад стресс их байна', 'wellbeing-1'],
  ['паспорт виз яаж шалгах вэ?', 'travel-3'],
  ['Маргааш цаг агаар ямар байх вэ?', 'travel-8'],
  ['Хувцас яаж угаах вэ?', 'care-2'],
  ['Гэрийн даалгавар хийх дадал', 'family-2'],
  ['Нарны аймаг хэдэн гаригтай вэ?', 'science-7'],
  ['emongolia', 'public-1'],
  ['Төрсөн өдрийн мэндчилгээ хэлээд өг', 'culture-2'],
  ['Мод яаж тарих вэ?', 'environment-4']
];
for (const [question, expected] of questions) test(`recognizes natural question: ${question}`, () => {
  assert.equal(answer(question).topicId, expected);
});
test('unknown, unrelated substrings, and spelling errors do not invent answers', () => {
  for (const question of ['qzxv unknown glorb news', 'hair styling']) assert.equal(answer(question).kind, 'fallback', question);
  const typo = answer('инфлят гэж юу вэ');
  assert.equal(typo.kind, 'fallback');
  assert.ok(typo.suggestions.includes('Инфляц гэж юу вэ'));
});
test('uncertain questions ask user to select instead of guessing', () => {
  const result = answer('нойр стресс');
  assert.equal(result.kind, 'clarification');
  assert.ok(result.suggestions.length >= 2);
});
test('followup retains previous topic; invalid numbered options ask for clarification', () => {
  const previous = answer('CV');
  const result = answer('дэлгэрэнгүй', [{ role: 'assistant', content: previous.reply }]);
  assert.equal(result.topicId, 'career-1');
  assert.equal(answer('дэлгэрэнгүй').kind, 'clarification');
  assert.equal(answer('99').kind, 'clarification');
});
test('calculates percentages, bounded arithmetic and compatible units without eval', () => {
  for (const [question, expected] of [['200-ийн 15%', '= 30'], ['(12+8)*3', '= 60'], ['-10 + 3 * 2', '= -4'], ['2.5 км м', '= 2,500 м'], ['500 г кг', '= 0.5 кг'], ['1000 мл л', '= 1 л']]) {
    assert.equal(answer(question).kind, 'calculation');
    assert.ok(answer(question).reply.includes(expected), question);
  }
  assert.equal(answer('3/0').kind, 'clarification');
  assert.equal(answer('(3+2').kind, 'clarification');
  assert.match(answer('3 кг м').reply, /Өөр төрлийн/);
  assert.equal(answer('process.exit(1)').kind, 'fallback');
});
test('urgent health and personal safety take precedence over routine topics', () => {
  assert.equal(answer('Хоол идээд амьсгал боогдож байна').topicId, 'health-7');
  assert.equal(answer('эм ууж өөрийгөө гэмтээх бодол байна').topicId, 'wellbeing-7');
  assert.equal(answer('Толгой өвдөж угаар сэжиглэж байна').topicId, 'environment-8');
  assert.match(answer('Халуурах үед').reply, /тун тогтоохгүй/);
});

test('shop-first navigation retains access to every general and shop category', () => {
  const main = answer('Цэс');
  assert.equal(main.suggestions.length, 11);
  assert.ok(main.suggestions.includes('Дээл ба хувцас'));
  assert.ok(main.suggestions.includes('Ерөнхий мэдээлэл'));
  const general = answer('Ерөнхий мэдээлэл');
  assert.equal(general.suggestions.length, 16);
  const titles = [...main.suggestions, ...general.suggestions];
  for (const category of categories) {
    assert.ok(titles.includes(category.title));
    const result = answer(category.title);
    assert.equal(result.category, category.id);
    assert.equal(result.suggestions.length, 8);
    for (let i = 0; i < 8; i++) {
      const chosen = answer(String(i + 1), [{ role: 'assistant', content: result.reply }]);
      assert.equal(chosen.topicId, `${category.id}-${i + 1}`);
    }
  }
});
test('shop intent recognizes real customer questions and mixed Latin spelling', () => {
  for (const [question, id] of [
    ['танайх юу зардаг вэ', 'shop-1'],
    ['эмэгтэй дээлний үнэ хэд вэ', 'shop-7'],
    ['танай утас хэд вэ', 'shop-2'],
    ['бэлэн дээл байгаа юу', 'shop-8'],
    ['huuhdiin razmer', 'sizes-7'],
    ['цээжээ яаж хэмжих вэ', 'sizes-2'],
    ['захиалга өгмөөр байна', 'orders-1'],
    ['hurgelt hiih uu', 'orders-4'],
    ['торгон дээл яаж угаах вэ', 'care-3']
  ]) assert.equal(answer(question).topicId, id, question);
});
test('unverified business facts are not fabricated and order creation is not claimed', () => {
  for (const question of ['үнэ', 'ажиллах цаг', 'бэлэн', 'төлбөр', 'хүргэлт']) {
    const result = answer(question);
    assert.match(result.reply, /баталгааж|холболт хараахан байхгүй/i);
    assert.match(result.reply, /100085347003318/);
    assert.doesNotMatch(result.reply, /\b\d{8}\b|\d{2},\d{3} ₮/);
  }
  assert.match(answer('захиалга өгөх').reply, /захиалга батлагдахгүй/);
  assert.match(answer('ажилтантай холбогдох').reply, /дамжсан гэж үзэхгүй/);
});

test('salon FAQs recognize practical Cyrillic and Latin customer questions', () => {
  for (const [question, expected] of [
    ['Өөрийн даавуу авчирч болох уу?', 'salon-2'],
    ['heden metr daavuu heregtei ve', 'salon-3'],
    ['зураг шиг оёж өгөх үү', 'salon-4'],
    ['яаралтай оёх боломжтой юу', 'salon-7'],
    ['Пробонд юу авчрах вэ?', 'fitting-3'],
    ['Хэдэн удаа өмсгөл хийх вэ?', 'fitting-4'],
    ['oron nutgaas zahialah', 'fitting-5'],
    ['Өндөр жингээр размер тогтоох уу?', 'fitting-6'],
    ['Өмд богиносгох уу?', 'alterations-1'],
    ['цахилгаан товч солих уу', 'alterations-2'],
    ['Ханцуй богиносгох уу?', 'alterations-4']
  ]) assert.equal(answer(question).topicId, expected, question);
  assert.ok(answer('Цэс').suggestions.includes('Оёдлын салоны асуултууд'));
});
test('salon FAQs do not promise appointment booking, rush turnaround or unsupported tailoring services', () => {
  assert.match(answer('цаг авах').reply, /цаг захиалагдахгүй/);
  assert.match(answer('яаралтай оёх').reply, /амлахгүй/);
  assert.match(answer('өөрийн даавуу').reply, /эхэлж лавла/);
  assert.match(answer('хэдэн метр').reply, /яг метр тогтоохгүй/);
  assert.match(answer('зураг шиг').reply, /яг ижил үр дүн амлах боломжгүй/);
  assert.match(answer('хувцас бариулах').reply, /амлахгүй/);
});

test('returns owner-supplied mobile number for Cyrillic and informal Latin questions', () => {
  for (const question of ['Утас хэд вэ?', 'utas hed wee', 'utas hed ve', 'utasnii dugaar', 'утасны дугаар', 'танай утас хэд вэ']) {
    const result = answer(question);
    assert.equal(result.topicId, 'shop-2', question);
    assert.match(result.reply, /9912 9016 \(Mobile\)/, question);
    assert.doesNotMatch(result.reply, /хараахан баталгаажиж ороогүй/);
  }
  assert.equal(answer('Утасны зай хурдан дуусаад байна').topicId, 'technology-4');
});
test('returns supplied brand, founding year and address without inventing opening hours', () => {
  for (const question of ['Chimeg Fashion', 'хэдэн оноос ажиллаж байгаа вэ', 'heden onoos']) {
    const result = answer(question);
    assert.equal(result.topicId, 'shop-1', question);
    assert.match(result.reply, /Chimeg Fashion/);
    assert.match(result.reply, /2015 оноос/);
  }
  assert.match(answer('хаана байдаг вэ').reply, /Kharkhorum Plaza, Зүүн 4 зам, 13370/);
  assert.match(answer('ажиллах цаг').reply, /хараахан баталгаажиж ороогүй/);
  assert.match(answer('Цэс').reply, /Chimeg Fashion/);
});

test('recognizes varied Cyrillic, informal Latin and mixed-script shop questions', () => {
  for (const [question, id] of [
    ['УТАС ХЭД ВЭ ЭЭ', 'shop-2'], ['утсаа өгөөч', 'shop-2'], ['dugaaraa uguuch', 'shop-2'],
    ['хаана байрладаг юм бэ', 'shop-3'], ['hayagaa uguuch', 'shop-3'], ['Kharkhorum', 'shop-3'],
    ['ажлын цаг', 'shop-4'], ['hedees hed we', 'shop-4'],
    ['ямар үнэтэй вэ', 'shop-7'], ['ymar unetei', 'shop-7'],
    ['размераа мэдэхгүй', 'sizes-1'], ['ymar razmer', 'sizes-1'],
    ['huwtsas hiilgeh', 'orders-2'], ['хувцас хийлгэх', 'orders-2'],
    ['хүргэлттэй юу', 'orders-4'], ['Хүргэлтийн үнэ хэд вэ', 'orders-4'],
    ['дансаа өгөөч', 'orders-5'], ['миний захиалга', 'orders-6']
  ]) assert.equal(answer(question).topicId, id, question);
  assert.equal(answer('Ямар дээл оёдог вэ').category, 'styles');
  assert.equal(answer('захиалга өгмөөр байна').topicId, 'orders-1');
});
test('style and construction guidance recognizes types without claiming inventory', () => {
  for (const [question, id] of [
    ['уламжлалт дээл', 'styles-1'], ['модерн дээл', 'styles-2'], ['богино дээл', 'styles-3'],
    ['дан дээл', 'styles-4'], ['uvliin deel', 'styles-5'], ['торгон дээл', 'styles-6'],
    ['маалинган дээл', 'styles-7'], ['хатгамалтай дээл', 'styles-8'], ['ууж', 'details-1'],
    ['undesnii tsamts', 'details-2'], ['энгэрийн хийц', 'details-3'], ['нударга', 'details-4'],
    ['бүсний өнгө', 'details-5'], ['малгай', 'details-6'], ['сүйт бүсгүй', 'details-7'], ['тайзны хувцас', 'details-8']
  ]) {
    const result = answer(question);
    assert.equal(result.topicId, id, question);
    assert.match(result.reply, /ажилт|лавла|баталгааж|амлахгүй|баталгаа биш/);
    assert.doesNotMatch(result.reply, /бэлэн байна|\d{2},\d{3} ₮/);
  }
});
