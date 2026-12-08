import test from 'node:test';
import assert from 'node:assert/strict';
import {answer} from '../bot.js';
test('Messenger checkout guides users to the real web form instead of collecting personal details',()=>{
 for(const message of ['Захиалга өгөх','захиалга өгмөөр байна','zahialya','яаж захиалах вэ']){const r=answer(message);assert.equal(r.kind,'order_link',message);assert.match(r.reply,/https:\/\/chimegee\.mn\/\?view=order/);assert.equal(r.flow,undefined);assert.equal(r.serviceAction,undefined);assert.doesNotMatch(r.reply,/утсаа бич|нэрээ бич/);}
 const status=answer('захиалгын төлөв шалгах');assert.equal(status.topicId,'orders-6');assert.match(status.reply,/view=order/);
 const old=answer('тийм',[{role:'assistant',content:'Хүсэлт илгээх үү?',flow:{kind:'order',step:'confirm',data:{}}}]);assert.equal(old.kind,'order_link');assert.equal(old.serviceAction,undefined);
});

test('legacy order links in excerpts and returning-user replies always become the official checkout',async()=>{
 const {openingTurn}=await import('../conversation.js');
 for(const url of ['https://chatbot-chimgee.anarbayr444.workers.dev/order','https://chatbot-chimgee.anarbayr444.workers.dev/order?view=orders#receipt=private','https://chatbot-chimgee.anarbayr444.workers.dev/order.html']){
  const result=openingTurn({reply:`Эндээс захиална: ${url}`},[],true);
  assert.equal(result.reply,'Эндээс захиална:\nhttps://chimegee.mn/?view=order');assert.doesNotMatch(result.reply,/workers\.dev\/order|receipt|private/);
 }
 for(const message of ['WD4 захиалъя','Захиалга өгөх','Захиалгын явц','zahialga ogmoor baina']){
  const result=answer(message);assert.match(result.reply,/https:\/\/chimegee\.mn\/\?view=order/);assert.doesNotMatch(result.reply,/workers\.dev\/order|баримтын холбоос|view=orders/);
 }
});
test('an unsent cached Messenger job cannot emit the former Worker checkout link',async()=>{
 const {MessengerSession}=await import('../worker.js');const map=new Map();let alarm=null;
 const db={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),getAlarm:async()=>alarm,setAlarm:async a=>{alarm=a;},list:async({prefix,limit=Infinity})=>new Map([...map].filter(([k])=>k.startsWith(prefix)).sort().slice(0,limit)),transaction:async f=>f(db)};
 const sent=[],session=new MessengerSession({storage:db},{META_PAGE_ACCESS_TOKEN:'test'},async(_,init)=>{sent.push(JSON.parse(init.body));return Response.json({message_id:'sent'});});
 await session.fetch(new Request('https://internal/enqueue',{method:'POST',body:JSON.stringify({sender:{id:'123'},message:{mid:'cached-order',text:'Захиалга өгөх'}})}));
 const [[key,job]]=await db.list({prefix:'job:'});job.result={responseVersion:8,kind:'order_link',reply:'Захиалга: https://chatbot-chimgee.anarbayr444.workers.dev/order?product=WD4',suggestions:[]};await db.put(key,job);
 await session.alarm();assert.equal(sent.length,1);assert.equal(sent[0].message.text,'Захиалга:\nhttps://chimegee.mn/?view=order');assert.doesNotMatch((await db.get('context')).history.at(-1).content,/workers\.dev\/order/);
});
