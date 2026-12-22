import test from 'node:test';
import assert from 'node:assert/strict';
import {answer,normalize} from '../bot.js';
import store from '../data/store.json' with {type:'json'};
import {approximateSize,moneyAmounts,shoppingIntent} from '../shopping.js';
import {assistantTurn} from '../conversation.js';
import worker from '../worker.js';
const cases={
 'service:payment':['qpay bga yu','QPay-ээр төлж болох уу','q pay bolohuu','kartaar tuluh uu'],
 'service:installment':['storepay bolohuu','Storepay-ээр авч болох уу','lizingeer avch boloh uu','Лизингээр авч болох уу'],
 'service:rental':['deel turees bga yu','deel tureeslekh uu','Дээл түрээслэх үү'],
 'service:shipping':['darhan ruu unaand taviad uguh uu','Дархан руу унаанд тавиад өгөх үү','solongos ruu yavuulah uu','Солонгос руу явуулах уу','are you shipping to USA','unaand taviad yavuulj boloh uu'],
 'service:accessory':['gutal bga yu','Гутал байгаа юу','malgai zardag uu']
};
for(const [topic,questions] of Object.entries(cases))for(const q of questions)test(`service question: ${q}`,()=>{
 const r=answer(q);assert.equal(r.topicId,topic);assert.match(r.reply,/9912 9016/);
 if(/darhan|Дархан/.test(q)){assert.match(r.reply,/15,000₮/);return;}
 // Unconfirmed terms: no amounts, days, or statement that the service exists.
 assert.doesNotMatch(r.reply,/\d ?₮|\d+ ?(?:хоног|өдөр)|боломжтой\.|бий\./);
});
test('service detection leaves neighbouring topics alone',()=>{
 for(const q of ['darhan zagvar','bair turees','gutal hosluulah','gutal ugaah','орон нутагт хүргэлт бий юу','hurgelt hed ve'])assert.ok(!answer(q).topicId?.startsWith('service:'),q);
});
test('money is a budget and never a height, while real heights still work',()=>{
 for(const q of ['200 myngand bagtaah deel','200 мянганд багтаах дээл','200k dotor deel','200,000₮ хүртэл дээл','200myangan tugrugt bagtah deel']){
  assert.deepEqual(moneyAmounts(q),[200000],q);const r=answer(q);
  assert.equal(r.flow?.data.budget,'200000',q);assert.match(r.reply,/200,000₮/);assert.doesNotMatch(r.reply,/200 см/);
 }
 assert.deepEqual(moneyAmounts('1.5 сая'),[1500000]);assert.deepEqual(moneyAmounts('170 65kg 99129016'),[]);
 assert.match(shoppingIntent('200 cm deel').reply,/200 см/);assert.match(shoppingIntent('170 65kg deel').reply,/170 см, 65 кг/);
});
test('budget and gift requests carry what is already known into the recommendation',()=>{
 const history=[];const say=q=>{const r=answer(q,history);history.push({role:'user',content:q},assistantTurn(r));return r;};
 say('200 myngand bagtaah deel');assert.equal(say('emegtei').flow.step,'occasion');
 const done=say('bayart');assert.equal(done.flow.step,'result');assert.match(done.reply,/200,000₮/);
 assert.match(say('300 myngan').reply,/300,000₮/);
 const gift=answer('eejdee beleglehed yu zugeer ve');assert.equal(gift.flow.data.gender,'эмэгтэй');assert.equal(gift.flow.step,'occasion');
 assert.match(answer('beleglehed yu zugeer ve').reply,/Бэлгэнд/);assert.equal(normalize('beleg'),'beleg');
});
test('a budget typed with a short spelling completes the budget step',()=>{
 const history=[{role:'assistant',content:'Төсөв?',flow:{kind:'recommend',step:'budget',data:{gender:'эмэгтэй',occasion:'баяр ёслол'}}}];
 assert.match(answer('200 mynga',history).reply,/200,000₮/);
});
test('the deployed route keeps service answers even while a product is being discussed',async()=>{
 const env={CHAT_RATE_LIMITER:{limit:async()=>({success:true})}};
 const history=[{role:'assistant',content:'MD5',topicId:'product:MD5'}];
 const r=await(await worker.fetch(new Request('https://example.test/api/chat',{method:'POST',body:JSON.stringify({message:'qpay bga yu',history})}),env)).json();
 assert.equal(r.topicId,'service:payment');
});
test('store terms are answered in full from store.json without a dangling detail offer',()=>{
 for(const [q,field] of [['heden tsag hurtel ajilladag we','hours'],['hurgelt hed ve','deliveryPolicy'],['butsaaj boloh uu','returnPolicy'],['hed honogt oyoj uguh ve','productionLeadTime'],['размер сонгох заавар','sizeGuide']]){
  const r=answer(q);assert.equal(r.reply,store[field],q);assert.equal(r.detailOffered,undefined,q);
 }
 assert.match(answer('margaash ochij bolohuu').reply,/10:00–19:00/);
});
test('three measurements give the approximate chart size, or tailoring when outside it',()=>{
 assert.equal(approximateSize(90,72,96),'M');assert.equal(approximateSize(84,72,90),'M');assert.equal(approximateSize(108,90,114),'XL');
 assert.equal(approximateSize(82.5,64,88),'S');assert.equal(approximateSize(120,100,120),null);assert.equal(approximateSize(60,50,70),null);
 const history=[assistantTurn(answer('размер сонгох заавар'))];
 assert.match(answer('90 72 96',history).reply,/ойролцоогоор M размер/);assert.match(answer('120 100 120',history).reply,/хүснэгтээс гадуур/);
});
