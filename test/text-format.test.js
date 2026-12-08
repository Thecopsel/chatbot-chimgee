import test from 'node:test';
import assert from 'node:assert/strict';
import {formatText,presentReply} from '../text-format.js';
import {topics} from '../data/knowledge.js';
import {customerReply,customerReplies,detailedReplies} from '../data/customer-replies.js';
import {answer} from '../bot.js';
import {assistantTurn,openingTurn} from '../conversation.js';

test('spacing, paragraphs and plain text markup are tidy and idempotent',()=>{
 const text='  **Үнэ** :420,000₮\r\n\n\n  Размер :S, M  \n\tНэмэлт  мэдээлэл.  ';
 const formatted=formatText(text);assert.equal(formatted,'Үнэ: 420,000₮\n\nРазмер: S, M\nНэмэлт мэдээлэл.');assert.equal(formatText(formatted),formatted);
});
test('formatting preserves every factual number, code, time and exact link',()=>{
 const url='https://chimegee.mn/?view=shop&product=H_12&x=1%202#photo';
 const facts=['MD5','H-12','H_12','9912 9016','+97699129016','420,000₮','1,63','10:00','18:00'];
 const text=formatText(facts.join('  ')+'\nСайт: '+url);for(const value of facts)assert.ok(text.includes(value),value);assert.ok(text.endsWith('\n'+url));
});
test('copied emoji hyperlinks render as glyphs and product hyperlinks remain exact',()=>{
 const text=formatText('[📞](https://static.xx.fbcdn.net/images/emoji.php/v9/t4/1/16/1f4de.png) **Утас**: 9912 9016\n[Бараа](https://chimegee.mn/?product=MD5)');
 assert.doesNotMatch(text,/fbcdn|\*\*|\]\(/);assert.match(text,/📞 Утас: 9912 9016/);assert.match(text,/https:\/\/chimegee.mn\/\?product=MD5/);
});
test('all existing library answers and all shop short/detailed copy follow the same layout',()=>{
 for(const topic of topics){assert.equal(formatText(topic.answer),topic.answer,topic.id);if(topic.shop){const short=customerReply(topic),long=customerReply(topic,true);assert.ok(short.length<=180,topic.id);assert.doesNotMatch(short,/\n\n|\r| {2}/);assert.equal(formatText(long),long);}}
 assert.equal(Object.values(customerReplies).flat().length,80);assert.equal(Object.values(detailedReplies).flat().length,80);
});
test('default replies remain short while requested detail stays intact',()=>{
 const short=answer('Цээжний тойрог хэмжих');assert.ok(short.reply.length<230);assert.doesNotMatch(short.reply,/\n\n/);
 const long=answer('тийм',[assistantTurn(short)]);assert.ok(long.reply.length>short.reply.length);assert.equal(presentReply(long).reply,long.reply);
 const first=openingTurn(answer('хаяг'),[]);assert.match(first.reply,/🇲🇳✨\n📍/);assert.doesNotMatch(first.reply,/\n\n/);
});
test('polite prefixes never hide the actual question and acknowledgements do not restart the interview',()=>{
 for(const q of ['Баярлалаа, хаяг өгөөч','Уучлаарай хаяг хаана вэ','thanks hayg'])assert.equal(answer(q).topicId,'shop-3');
 const ack=answer('ок',[{role:'assistant',content:'Хаяг',topicId:'shop-3'}]);assert.doesNotMatch(ack.reply,/\?|ямар|юугаар/i);assert.ok(ack.reply.length<90);
});
test('confusion gets one contextual clarification, and employee requests really carry handover intent',()=>{
 const budget={role:'assistant',content:'Төсөв?',flow:{kind:'recommend',step:'budget',data:{gender:'эмэгтэй'}}};
 const clarify=answer('ойлгосонгүй',[budget]);assert.equal(clarify.flow.step,'budget');assert.match(clarify.reply,/төгрөг/);assert.equal((clarify.reply.match(/\?/g)||[]).length,1);
 const product=answer('бишээ',[{role:'assistant',content:'MD5',topicId:'product:MD5'}]);assert.match(product.reply,/MD5/);assert.equal((product.reply.match(/\?/g)||[]).length,1);
 const staff=answer('оператортой холбоод өгөөч');assert.equal(staff.requestHandover,true);assert.match(staff.reply,/9912 9016/);assert.doesNotMatch(staff.reply,/холбочихлоо|холбогдлоо|\?/);
});

test('human-presence questions are answered honestly and repeated acknowledgements stay brief without new questions',()=>{
 const presence=answer('хүн байна уу');assert.match(presence.reply,/автомат туслах/);assert.match(presence.reply,/9912 9016/);assert.ok(presence.reply.length<120);
 let history=[{role:'assistant',content:'MD5',topicId:'product:MD5'}];
 for(let i=0;i<3;i++){const r=answer('ок',history);assert.ok(r.reply.length<90);assert.doesNotMatch(r.reply,/\?/);history.push(assistantTurn(r));}
});

test('short topic replies ask at most one question and explicit detail remains available',()=>{
 for(const topic of topics.filter(t=>t.shop)){
  const r=answer(topic.title);assert.ok((r.reply.match(/\?/g)||[]).length<=1,topic.id+': '+r.reply);
 }
 const short=answer('Дээлийн загварууд'),full=answer('дэлгэрэнгүй',[assistantTurn(short)]);assert.ok(full.reply.length>short.reply.length);
});

test('punctuation stays with closing quotation marks and emphatic runs',()=>{assert.equal(formatText('Тэр «Болох уу?» гэж асуув. Тэгье!!!'),'Тэр «Болох уу?» гэж асуув. Тэгье!!!');});
