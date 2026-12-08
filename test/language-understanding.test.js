import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/language-cases.json' with {type:'json'};
import {answer,normalize} from '../bot.js';
import {shoppingIntent} from '../shopping.js';
import {codesIn,productReply} from '../product-catalog.js';
for(const group of cases)for(const q of group.questions)test(`language intent: ${q}`,()=>{const r=answer(q);assert.equal(group.topic?r.topicId:r.kind,group.topic||group.kind);assert.doesNotMatch(r.reply,/workers\.dev\/order/);});
test('numbers and model codes do not undergo fuzzy identity matching',()=>{
 for(const value of ['163','49kg','500000','md5','wd4'])assert.match(normalize(value),/\d/);
 assert.deepEqual(codesIn('ｗｄ４ үнэ'),['WD4']);
 const docs=[{productCode:'MD5',title:'Дээл',text:'MD5 · Дээл\nҮнэ: 420000 ₮\nРазмер: S, M',url:null}];
 assert.equal(productReply('MD6 үнэ',[],docs).kind,'website_unavailable');assert.match(productReply('MD5 razmr',[],docs).reply,/Размер: S, M/);assert.doesNotMatch(productReply('MD5 razmr',[],docs).reply,/420000/);
});
test('measurements never become an invented exact size and contact questions answer both facts',()=>{
 const r=shoppingIntent('163 49kg emegtei torgon deel');assert.match(r.reply,/163 см, 49 кг/);assert.doesNotMatch(r.reply,/S размер|M размер|таарна/);
 const contact=answer('хаяг утас өгөөч');assert.match(contact.reply,/311 тоот/);assert.match(contact.reply,/9912 9016/);
 for(const q of ['утасны зай яагаад дуусдаг','facebook хаяг сэргээх','санхүүгийн үнэ цэнэ'])assert.notEqual(answer(q).topicId,'shop-7');
});

test('short misspelled followups keep the current product, including requests for its image',()=>{
 const docs=[{productCode:'MD5',title:'Дээл',text:'MD5 · Дээл\nҮнэ: 420000 ₮\nРазмер: S, M',url:null,imageUrl:'https://chimegee.mn/media/md5.png'}];
 const history=[{role:'assistant',content:'MD5 загвар',topicId:'product:MD5'}];
 assert.match(productReply('vne',history,docs).reply,/420000/);
 assert.match(productReply('razmr',history,docs).reply,/S, M/);
 const photo=productReply('зургийг нь харъя',history,docs);assert.equal(photo.imageUrl,docs[0].imageUrl);assert.match(photo.reply,/Загварын зураг/);
 for(const q of ['MD 5 үнэ','ＭＤ５ үнэ','мд5ийн үнэ'])assert.equal(productReply(q,[],docs).topicId,'product:MD5');
});

test('the deployed chat routing reaches exact product facts for mixed-script and spaced codes',async()=>{
 const {default:worker}=await import('../worker.js');const {WebsiteLibrary}=await import('../website.js');
 const data=new Map([['site:meta',{state:'ready',lastSync:new Date().toISOString()}],['site:doc:product:MD5',{productCode:'MD5',title:'Дээл',text:'MD5 · Дээл\nҮнэ: 420000 ₮\nРазмер: S, M',checkedAt:new Date().toISOString()}]]);
 const library=new WebsiteLibrary({get:async k=>data.get(k),list:async({prefix})=>new Map([...data].filter(([k])=>k.startsWith(prefix)))});
 const env={CHAT_RATE_LIMITER:{limit:async()=>({success:true})},MESSAGE_SESSIONS:{idFromName:n=>n,get:()=>({fetch:(u,init)=>library.fetch(new Request(u,init))})}};
 for(const message of ['мд5ийн razmr','MD 5 размер','ｍｄ５ vne']){
  const result=await(await worker.fetch(new Request('https://example.test/api/chat',{method:'POST',body:JSON.stringify({message,history:[]})}),env)).json();assert.equal(result.topicId,'product:MD5');assert.doesNotMatch(result.reply,/Жаахан тодруулаарай/);
 }
});

test('short hours and contact replies do not repeat the same phone number',()=>{for(const q of ['ажлын цаг','Ажилтантай холбогдох'])assert.ok((answer(q).reply.match(/9912 9016/g)||[]).length<=1);});

test('joined, shortened and punctuated greetings never swallow the actual first question',()=>{
 for(const q of ['Сайнуу, хаяг','Сайн байнуу? хаяг','sainbnuu hayg','snbnu hayg','Өдрийнмэнд хаяг','Сайн байнауу хаяг']){
  const r=answer(q);assert.equal(r.topicId,'shop-3');assert.match(r.reply,/311 тоот/);assert.doesNotMatch(r.reply,/Танд.*туслах вэ/);
 }
});

test('real storefront inventory keys answer availability and size followups without leaking internal labels',async()=>{
 const {openingTurn}=await import('../conversation.js');const {productCard}=await import('../messenger-product.js');
 const doc={productCode:'MD5',title:'Дээл',text:'MD5 · Дээл\nҮнэ: 420000 ₮\nРазмер: S, M, L\ndefault:S: 1 ширхэг\ndefault:M: 0 ширхэг\ndefault:L: 3 ширхэг',imageUrl:'https://chimegee.mn/media/md5.png'};
 const history=[{role:'assistant',content:'MD5',topicId:'product:MD5'}];
 const stock=productReply('MD5 beeln bnu',[],[doc]);assert.match(stock.reply,/S — 1, M — 0, L — 3/);assert.doesNotMatch(stock.reply,/default|тодорхой бичигдээгүй|Нийт үлдэгдэл: 1/);assert.ok(productCard(openingTurn(stock,[])));
 const size=productReply('S байна уу',history,[doc]);assert.match(size.reply,/S — 1/);assert.doesNotMatch(size.reply,/M —|L —|тодорхой бичигдээгүй/);
 assert.equal(productReply('XXL байна уу',history,[doc]).requestHandover,true);
});
