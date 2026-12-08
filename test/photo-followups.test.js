import test from 'node:test';
import assert from 'node:assert/strict';
import {answer} from '../bot.js';
import {assistantTurn,freshReply,openingTurn,replySignature} from '../conversation.js';
import worker from '../worker.js';

const recommendation=()=>answer('эмэгтэй өдөр тутам 500000 төгрөгт санал болго');
test('the exact customer photo follow-up advances to the catalog without repeating the recommendation',()=>{
 const previous=recommendation();
 assert.equal(previous.flow.step,'result');
 for(const message of ['zurag uzii gewel yaah bilee','zurag uzii','зураг үзье','Зургаа харуулаач','зураг байна уу','зураг','photos please','загвар үзье','zuraguzie']){
  const response=answer(message,[assistantTurn(previous)]);
  assert.equal(response.kind,'catalog_link',message);
  assert.match(response.reply,/https:\/\/chimegee\.mn\/\?view=shop/);
  assert.doesNotMatch(response.reply,/нимгэн, хөдөлгөөнд эвтэй|500,000|Тодруулж хэлбэл/);
  assert.equal(response.detailOffered,undefined);
  assert.deepEqual(response.flow.data,previous.flow.data);
 }
});
test('photos interrupt every recommendation stage instead of replaying its last question',()=>{
 for(const step of ['who','occasion','budget','style','result']){
  const previous={role:'assistant',content:'Өмнөх асуулт',flow:{kind:'recommend',step,data:{gender:'эмэгтэй',occasion:'өдөр тутам',budget:'500000'}}};
  assert.equal(answer('зураг үзье',[previous]).kind,'catalog_link',step);
 }
 const upload=answer('Би зураг явуулбал таних уу',[assistantTurn(recommendation())]);
 assert.equal(upload.kind,'image_help');assert.match(upload.reply,/асуултаа хамт бичээрэй/);assert.match(upload.reply,/ажилтанд/);assert.doesNotMatch(upload.reply,/кодыг.*бич|яг танина/);
});
test('new questions and courtesy after a recommendation never replay the old clothing advice',()=>{
 const previous=recommendation();
 for(const message of ['үнэ хэд вэ','материал нь юу вэ','сайн уу','баярлалаа','за','тодорхойгүй шинэ асуулт']){
  const response=answer(message,[assistantTurn(previous)]);
  assert.doesNotMatch(response.reply,/нимгэн, хөдөлгөөнд эвтэй, даруухан дан дээл/,message);
  assert.doesNotMatch(response.reply,/^Тодруулж хэлбэл:/,message);
 }
 assert.equal(answer('орчин үеийн эмэгтэй баярын дээл',[assistantTurn(previous)]).kind,'shopping_dialog');
});
test('content duplicate guard rejects legacy prefixed bodies and opening introductions without recycling them',()=>{
 const previous=recommendation();
 for(const prefix of ['', 'Тодруулж хэлбэл: ', 'Таны асуусан мэдээлэл: ', 'Нэмж тодруулбал: Тодруулж хэлбэл: ']){
  const response=freshReply({...previous,reply:prefix+previous.reply},[assistantTurn(previous)]);
  assert.doesNotMatch(response.reply,/нимгэн, хөдөлгөөнд эвтэй|500,000|Тодруулж хэлбэл/);
  assert.equal(response.detailOffered,undefined);
 }
 const first=openingTurn(previous,[]);
 assert.equal(replySignature(first.reply),replySignature(previous.reply));
 assert.notEqual(freshReply(previous,[assistantTurn(first)]).reply,previous.reply);
 const updated={...previous,reply:previous.reply.replace('500,000','600,000')};
 assert.equal(freshReply(updated,[assistantTurn(previous)]).reply,updated.reply);
});
test('asking for photos again asks a relevant next question instead of resending the same catalog message',()=>{
 const history=[assistantTurn(recommendation())];const first=answer('зураг үзье',history);history.push(assistantTurn(first));
 const next=answer('зураг үзье',history);assert.notEqual(next.reply,first.reply);assert.match(next.reply,/загварын зургийг/);assert.doesNotMatch(next.reply,/Тодруулж|500,000/);
});
test('the Worker photo path never gets overwritten by Page post or website text lookups',async()=>{
 let lookups=0;
 const env={CHAT_RATE_LIMITER:{limit:async()=>({success:true})},MESSAGE_SESSIONS:{idFromName:name=>name,get:()=>({fetch:async()=>{lookups++;throw new Error('unexpected source lookup');}})}};
 const response=await worker.fetch(new Request('https://example.test/api/chat',{method:'POST',body:JSON.stringify({message:'zurag uzii gewel yaah bilee',history:[assistantTurn(recommendation())]})}),env);
 assert.equal(response.status,200);const body=await response.json();assert.equal(body.kind,'catalog_link');assert.equal(lookups,0);assert.doesNotMatch(body.reply,/нимгэн, хөдөлгөөнд эвтэй/);
});
