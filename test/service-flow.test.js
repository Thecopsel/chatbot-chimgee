import test from 'node:test';
import assert from 'node:assert/strict';
import {answer} from '../bot.js';
import {assistantTurn,historyFrom} from '../conversation.js';
test('request flow collects a draft and asks consent before creating an unpriced pending request',()=>{
 let history=[],result;
 for(const text of ['Захиалга өгөх','Хүннү H-12','цэнхэр, размерыг хэмжээсээр','2','Болор','99112233','Дэлгүүрээс авах']){
  result=answer(text,history);assert.equal(result.kind,'request_flow');history=historyFrom([...history,{role:'user',content:text},assistantTurn(result)].slice(-12));
 }
 assert.equal(result.flow.step,'confirm');assert.match(result.reply,/хүсэлт илгээх үү/);assert.equal(result.serviceAction,undefined);
 const sent=answer('тийм',history);assert.equal(sent.serviceAction.type,'order_request');assert.equal(sent.serviceAction.data.quantity,'2');assert.equal(sent.serviceAction.data.phone,'99112233');assert.equal(sent.requestHandover,true);assert.doesNotMatch(sent.reply,/батлагдлаа/);
});
test('invalid phone, amount and cancellation are handled before a request can be submitted',()=>{
 let r=answer('захиалга өгөх');r=answer('торгон дээл',[assistantTurn(r)]);r=answer('хөх M',[assistantTurn(r)]);
 assert.equal(answer('0',[assistantTurn(r)]).flow.step,'quantity');r=answer('1',[assistantTurn(r)]);r=answer('Сараа',[assistantTurn(r)]);
 assert.equal(answer('123',[assistantTurn(r)]).flow.step,'phone');assert.equal(answer('болих',[assistantTurn(r)]).flow,undefined);
 assert.throws(()=>historyFrom([{role:'user',content:'hello',flow:{kind:'order',step:'confirm',data:{}}}]));
});
