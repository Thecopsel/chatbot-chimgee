import test from 'node:test';
import assert from 'node:assert/strict';
import {answer} from '../bot.js';
test('Messenger checkout guides users to the real web form instead of collecting personal details',()=>{
 for(const message of ['Захиалга өгөх','захиалга өгмөөр байна','zahialya','яаж захиалах вэ']){const r=answer(message);assert.equal(r.kind,'order_link',message);assert.match(r.reply,/https:\/\/chatbot-chimgee.anarbayr444.workers.dev\/order/);assert.equal(r.flow,undefined);assert.equal(r.serviceAction,undefined);assert.doesNotMatch(r.reply,/утсаа бич|нэрээ бич/);}
 const status=answer('захиалгын төлөв шалгах');assert.equal(status.topicId,'orders-6');assert.match(status.reply,/view=orders/);
 const old=answer('тийм',[{role:'assistant',content:'Хүсэлт илгээх үү?',flow:{kind:'order',step:'confirm',data:{}}}]);assert.equal(old.kind,'order_link');assert.equal(old.serviceAction,undefined);
});
