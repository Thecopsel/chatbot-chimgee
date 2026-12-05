import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {productReply,productPageUrl} from '../product-catalog.js';
import {productCard} from '../messenger-product.js';
const doc=code=>({productCode:code,title:'Эмэгтэй дээл',productId:'item-'+code.toLowerCase(),text:`${code} · Эмэгтэй дээл\nҮнэ: 420000 ₮\nРазмер: S, M, L`,url:null,imageUrl:`https://chimegee.mn/media/${code}.png`,checkedAt:new Date().toISOString()});
const env={MESSAGE_SESSIONS:{idFromName:n=>n,get:()=>({fetch:async url=>{const code=new URL(url).searchParams.get('code');return Response.json({product:['WD4','MD5','H1'].includes(code)?doc(code):null});}})}};
test('every code has a real own-host page, photo and exact Messenger button when the source exposes no deep link',async()=>{
 for(const code of ['WD4','MD5','H1']){
  const result=productReply(code,[],[doc(code)]),link=productPageUrl(code);
  assert.equal(result.productUrl,link);assert.equal(productCard(result).attachment.payload.elements[0].buttons[0].url,link);
  const response=await worker.fetch(new Request(link),env);assert.equal(response.status,200);
  const html=await response.text();assert.match(html,new RegExp('Код: '+code));assert.match(html,/420000/);assert.match(html,new RegExp('/media/'+code+'\\.png'));assert.doesNotMatch(html,/undefined|null/);assert.match(html,/href="https:\/\/chimegee\.mn\/\?view=order"/);assert.doesNotMatch(html,/href="\/order/);
  assert.match(response.headers.get('Content-Security-Policy'),/img-src 'self' https:/);
 }
});
test('missing and invalid products return a real 404, and rendered source facts are escaped',async()=>{
 assert.equal((await worker.fetch(new Request(productPageUrl('MD999')),env)).status,404);
 assert.equal((await worker.fetch(new Request(productPageUrl('<script>')),env)).status,404);
 const bad={MESSAGE_SESSIONS:{idFromName:n=>n,get:()=>({fetch:async()=>Response.json({product:{...doc('MD5'),title:'<script>alert(1)</script>',text:'MD5\n<img src=x onerror=alert(1)>'}})})}};
 const html=await(await worker.fetch(new Request(productPageUrl('MD5')),bad)).text();assert.doesNotMatch(html,/<script>|<img src=x/);assert.match(html,/&lt;script&gt;/);
});
