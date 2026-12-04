import test from 'node:test';
import assert from 'node:assert/strict';
import {MessengerSession} from '../worker.js';
import {productCard} from '../messenger-product.js';
const result={kind:'website',responseVersion:8,topicId:'product:WD4',reply:'WD4 · Эмэгтэй дээл\nҮнэ: 420000 ₮\nРазмер: S, M, L\nhttps://chimegee.mn/?product=wd4',productUrl:'https://chimegee.mn/?product=wd4',productId:'wd4',imageUrl:'https://chimegee.mn/images/wd4.jpg',suggestions:[]};
test('product image, facts and exact product button are one card; unavailable images do not invent attachments',()=>{
 const card=productCard(result),item=card.attachment.payload.elements[0];assert.equal(item.image_url,result.imageUrl);assert.equal(item.buttons[0].url,result.productUrl);assert.match(item.subtitle,/420000/);
 assert.equal(productCard({...result,imageUrl:null}),null);assert.equal(productCard({...result,productUrl:'https://evil.test/wd4'}),null);
});
test('first product request sends one greeting-bearing card, not an image plus a duplicate text reply',async()=>{
 const map=new Map();let alarm=null;
 const db={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),getAlarm:async()=>alarm,setAlarm:async a=>{alarm=a;},list:async({prefix,limit=Infinity})=>new Map([...map].filter(([k])=>k.startsWith(prefix)).sort().slice(0,limit)),transaction:async f=>f(db)};
 const env={META_PAGE_ACCESS_TOKEN:'test',MESSAGE_SESSIONS:{idFromName:n=>n,get:()=>({fetch:async()=>Response.json({result})})}};
 const sent=[];const session=new MessengerSession({storage:db},env,async(_,init)=>{sent.push(JSON.parse(init.body));return Response.json({message_id:'sent'});});
 await session.fetch(new Request('https://internal/enqueue',{method:'POST',body:JSON.stringify({sender:{id:'123'},message:{mid:'wd4-request',text:'WD4'}})}));await session.alarm();
 assert.equal(sent.length,1);assert.equal(sent[0].message.text,undefined);
 const item=sent[0].message.attachment.payload.elements[0];assert.match(item.title,/^Сайн байна уу/);assert.match(item.subtitle,/^WD4/);assert.equal(item.default_action.url,result.productUrl);
});

test('a rejected image card falls back to one delivered text with the exact product link',async()=>{
 const map=new Map();let alarm=null;
 const db={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),getAlarm:async()=>alarm,setAlarm:async a=>{alarm=a;},list:async({prefix,limit=Infinity})=>new Map([...map].filter(([k])=>k.startsWith(prefix)).sort().slice(0,limit)),transaction:async f=>f(db)};
 const env={META_PAGE_ACCESS_TOKEN:'test',MESSAGE_SESSIONS:{idFromName:n=>n,get:()=>({fetch:async()=>Response.json({result})})}};
 let rejected=0;const delivered=[];
 const session=new MessengerSession({storage:db},env,async(_,init)=>{const body=JSON.parse(init.body);if(body.message.attachment){rejected++;return Response.json({error:{code:100}},{status:400});}delivered.push(body);return Response.json({message_id:'sent'});});
 const request=()=>new Request('https://internal/enqueue',{method:'POST',body:JSON.stringify({sender:{id:'123'},message:{mid:'image-rejected',text:'WD4'}})});
 await session.fetch(request());await session.alarm();assert.equal(rejected,1);assert.equal(delivered.length,1);assert.match(delivered[0].message.text,/product=wd4/);
 await session.fetch(request());await session.alarm();assert.equal(delivered.length,1);
});
