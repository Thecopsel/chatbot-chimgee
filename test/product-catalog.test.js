import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogueData,codesIn,pageProducts,productReply} from '../product-catalog.js';
import {WebsiteLibrary,websiteResult} from '../website.js';
import {assistantTurn} from '../conversation.js';
const url='https://chimegee.mn/?view=shop';
const products=[{code:'MD5',name:'Эмэгтэй дээл',price:420000,sizes:['S','M','L'],variants:[{size:'S',stock:1},{size:'M',stock:0}],material:'Торго',description:'Өдөр тутмын загвар.'},{code:'MD50',name:'Өөр дээл',price:990000,sizes:['XL']}];
const docs=catalogueData(products,url).map(p=>({...p,title:p.name,productCode:p.code,checkedAt:new Date().toISOString()}));
test('codes match exactly without confusing MD5 with MD50 or link paths',()=>{
 assert.deepEqual(codesIn('md5 үнэ H-12 https://chimegee.mn/product/h12'),['MD5','H-12']);
 const result=websiteResult('md5 үнэ',[],docs);assert.match(result.reply,/420000/);assert.doesNotMatch(result.reply,/990000/);assert.equal(result.topicId,'product:MD5');
 assert.equal(websiteResult('MD51 үнэ',[],docs).kind,'website_unavailable');
});
test('followups retain the product; selected variant inventory is never total inventory',()=>{
 const history=[assistantTurn(productReply('MD5',[],docs))];
 assert.match(productReply('размер',history,docs).reply,/S, M, L/);
 const stock=productReply('үлдэгдэл',history,docs);assert.match(stock.reply,/S: 1 ширхэг/);assert.match(stock.reply,/M: 0 ширхэг/);assert.doesNotMatch(stock.reply,/Нийт үлдэгдэл: 1/);
 assert.match(productReply('материал',history,docs).reply,/Торго/);
});
test('parse JSON state and static JS without executing scripts; provisional facts stay qualified',()=>{
 const js=`globalThis.bad=()=>{throw new Error('must not run')}; const products=${JSON.stringify(products)};`;
 assert.equal(catalogueData(js,url,{javascript:true}).length,2);
 assert.equal(pageProducts(`<script type="application/json">${JSON.stringify({products})}</script>`,url).length,2);
 assert.equal(catalogueData(`const p={code:'MD5',name:'Дээл',price:readPrivateValue()}`,url,{javascript:true}).length,0);
 assert.equal(productReply('MD5 үнэ',[],docs.map(d=>({...d,provisional:true}))).kind,'website_unavailable');
});
test('same-domain script ingestion refreshes facts and never follows foreign scripts',async()=>{
 const map=new Map(),db={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),list:async({prefix})=>new Map([...map].filter(([k])=>k.startsWith(prefix)))};
 let price=420000;const calls=[];const lib=new WebsiteLibrary(db,async target=>{calls.push(target);if(target.endsWith('robots.txt'))return new Response('');if(target.endsWith('sitemap.xml'))return new Response('',{status:404});if(target.endsWith('.js'))return new Response(`const catalogue=${JSON.stringify([{...products[0],price}])};`);return new Response('<main><h1>Chimeg Fashion</h1><p>Манай дэлгүүрийн барааны каталогиос загвараа сонгоорой.</p></main><script src="/assets/shop.js"></script><script src="https://evil.test/leak.js"></script>',{headers:{'Content-Type':'text/html'}});});
 const s=await lib.sync();assert.equal(s.productCount,1);assert.deepEqual(s.sampleProductCodes,['MD5']);assert.ok(!calls.some(x=>x.includes('evil.test')));
 const query=()=>lib.fetch(new Request('https://internal/website-search',{method:'POST',body:JSON.stringify({message:'MD5 үнэ'})})).then(r=>r.json());assert.match((await query()).result.reply,/420000/);
 await db.put('site:meta',{...await db.get('site:meta'),attemptAt:0});price=430000;await lib.sync();assert.match((await query()).result.reply,/430000/);
});

test('a page-wide demo note does not relabel individually supplied product facts; product-specific demo flags do',()=>{
 assert.equal(catalogueData([products[0]],url)[0].provisional,false);
 assert.equal(catalogueData([{...products[0],isDemo:true}],url)[0].provisional,true);
 assert.equal(catalogueData([{...products[0],description:'Жишиг бүтээгдэхүүн'}],url)[0].provisional,true);
});

test('nested per-colour and per-size inventory is preserved, including sold out sizes',()=>{
 const p=catalogueData([{...products[0],variants:[],stock:{Үндсэн:{S:1,M:0,L:0}}}],url)[0];
 assert.match(p.text,/Үндсэн \/ S: 1 ширхэг/);assert.match(p.text,/Үндсэн \/ M: 0 ширхэг/);assert.doesNotMatch(p.text,/Нийт үлдэгдэл/);
});

test('static module constants and own data properties resolve without executing functions or guessing dynamic values',()=>{
 const script=`const sizes=['S','M']; const inventory={MD5:{S:1,M:0}}; const p={sku:'MD5',name:'Дээл',price:420000,sizes,stock:inventory.MD5,material:['Торго']};`;
 const p=catalogueData(script,url,{javascript:true}).find(p=>p.code==='MD5');
 assert.match(p.text,/S: 1 ширхэг/);assert.match(p.text,/Размер: S, M/);assert.match(p.text,/Материал: Торго/);
});
