import test from 'node:test';
import assert from 'node:assert/strict';
import {MessengerSession} from '../worker.js';
import {answer} from '../bot.js';
import {openingTurn,assistantTurn} from '../conversation.js';
import {answerImageQuestion,mediaReference,refersToImage} from '../image-assistance.js';
import {PagePostLibrary} from '../page-posts.js';
function storage(){const data=new Map();let alarm=null;const db={get:async k=>structuredClone(data.get(k)),put:async(k,v)=>data.set(k,structuredClone(v)),delete:async k=>data.delete(k),getAlarm:async()=>alarm,setAlarm:async v=>{alarm=v;},list:async({prefix,limit=Infinity})=>new Map([...data].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit).map(([k,v])=>[k,structuredClone(v)])),transaction:async fn=>fn(db)};return db;}
const env={META_APP_SECRET:'test-secret',META_PAGE_ACCESS_TOKEN:'test-page'};
const image={sender:{id:'123'},message:{mid:'image-1',attachments:[{type:'image',payload:{url:'https://scontent.test.fbcdn.net/123456_987654_111222_n.jpg?private=not-for-logs'}}]}};
const enqueue=(session,event)=>session.fetch(new Request('https://internal/enqueue',{method:'POST',body:JSON.stringify(event)}));
function makeSession(db,sent,handovers){return new MessengerSession({storage:db},env,async(url,init)=>{if(String(url).endsWith('/pass_thread_control')){handovers.push(JSON.parse(init.body));return Response.json({success:true});}sent.push(JSON.parse(init.body));return Response.json({message_id:'test-sent'});});}
test('the first arbitrary question gets a brief greeting plus its direct answer in one message; greeting survives context expiry',async t=>{
 let now=1800000000000;t.mock.method(Date,'now',()=>now);const db=storage(),sent=[],session=makeSession(db,sent,[]);
 await enqueue(session,{sender:{id:'123'},message:{mid:'a',text:'Hayg'}});await session.alarm();
 assert.equal(sent.length,1);assert.match(sent[0].message.text,/^Сайн байна уу\? 👋 CHIMEG FASHION.*311 тоот/s);assert.doesNotMatch(sent[0].message.text,/Би Чимгээ|тодруулаарай|Яг аль/);
 now+=31*60*1000;await enqueue(session,{sender:{id:'123'},message:{mid:'b',text:'utas'}});await session.alarm();assert.equal(sent.length,2);assert.doesNotMatch(sent[1].message.text,/Сайн байна уу|Би Чимгээ/);assert.match(sent[1].message.text,/9912 9016/);
 for(const q of ['Hayg','Hyg','Хаяг','Үнэ','зураг үзье','захиалга өгөх']){const reply=openingTurn(answer(q),[]);assert.match(reply.reply,/^Сайн байна уу/);assert.ok(reply.reply.length<1900);assert.doesNotMatch(reply.reply,/Би Чимгээ/);}
});
test('an image followed by Une produces one contextual staff reply, never unsupported-image and model-code replies',async()=>{
 const db=storage(),sent=[],handovers=[],session=makeSession(db,sent,handovers);
 await enqueue(session,image);await session.alarm();assert.equal(sent.length,0);
 await enqueue(session,{sender:{id:'123'},message:{mid:'price-1',text:'Une'}});await session.alarm();await session.alarm();
 assert.equal(sent.length,1);assert.match(sent[0].message.text,/^Сайн байна уу/);assert.match(sent[0].message.text,/ажилтан|Чимгээ/);assert.doesNotMatch(sent[0].message.text,/кодыг|Цэс|унших боломжгүй|аль загварын/);assert.equal(handovers.length,1);assert.equal(await db.get('greeted'),true);
 await enqueue(session,image);await session.alarm();assert.equal(sent.length,1);
});
test('a photo with a caption takes the same direct path and does not greet twice',async()=>{
 const db=storage(),sent=[],handovers=[],session=makeSession(db,sent,handovers);
 await enqueue(session,{...image,message:{...image.message,text:'Үнэ хэд вэ'}});await session.alarm();
 assert.equal(sent.length,1);assert.equal((sent[0].message.text.match(/Сайн байна уу/g)||[]).length,1);assert.equal(handovers.length,1);
});
test('multiple adjacent images are held as one reference request before the question',async()=>{
 const db=storage(),sent=[],session=makeSession(db,sent,[]);
 await enqueue(session,image);await enqueue(session,{...image,message:{...image.message,mid:'image-2'}});await enqueue(session,{sender:{id:'123'},message:{mid:'q',text:'Бэлэн үү'}});
 await session.alarm();await session.alarm();await session.alarm();assert.equal(sent.length,1);assert.doesNotMatch(sent[0].message.text,/кодыг|Цэс/);
});
test('media matching uses stable known references; price is read only from a verified website result',async()=>{
 const ref=mediaReference(image.message.attachments[0].payload.url);assert.equal(ref,'meta:123456_987654_111222_n.jpg');assert.equal(mediaReference('https://evil.test/123456_987654_111222_n.jpg'),null);
 assert.equal(refersToImage('Une'),true);assert.equal(refersToImage('Hayg'),false);
 const db=storage();await db.put('posts:meta',{state:'ready',lastSync:new Date().toISOString()});await db.put('post:1',{message:'Загвар H-12. Пост дахь үнэ 999999₮.',mediaReferences:[ref]});
 const posts=new PagePostLibrary(db,env,'123');const result=await(await posts.fetch(new Request('https://internal/posts-match-image',{method:'POST',body:JSON.stringify({references:[ref]})}))).json();assert.deepEqual(result.match.productCodes,['H-12']);assert.doesNotMatch(JSON.stringify(result),/999999|private/);
 const e={MESSAGE_SESSIONS:{idFromName:n=>n,get:name=>({fetch:async()=>name==='page-post-library'?Response.json(result):Response.json({result:{kind:'website',reply:'H-12 · 250000₮\nhttps://chimegee.mn/product/h12',suggestions:[]}})})}};
 const response=await answerImageQuestion('Une',[],{references:[ref]},e);assert.equal(response.kind,'image_answer');assert.match(response.reply,/250000/);assert.doesNotMatch(response.reply,/999999/);
 e.MESSAGE_SESSIONS.get=()=>({fetch:async()=>Response.json({result:{kind:'website',reply:'Баталгаажаагүй жишиг H-12 250000₮'}})});
 const fallback=await answerImageQuestion('H-12 үнэ',[],{references:[]},e);assert.equal(fallback.requestHandover,true);assert.doesNotMatch(fallback.reply,/250000/);
});

test('a first model-price question follows the requested welcome immediately, without an offer-of-help question',()=>{
 const result=openingTurn(answer('wdd zagwar hed we'),[]);
 assert.equal(result.topicId,'shop-7');
 assert.match(result.reply,/^Сайн байна уу\? 👋 CHIMEG FASHION-д тавтай морилно уу\. 🇲🇳✨\n/);
 assert.doesNotMatch(result.reply,/Танд.*туслах|онцгой мөч|Жаахан тодруулаарай/);
 assert.ok(result.reply.length<250);
 assert.equal(openingTurn(answer('sain uu'),[]).reply,'Сайн байна уу? 👋 CHIMEG FASHION-д тавтай морилно уу. 🇲🇳✨');
});
