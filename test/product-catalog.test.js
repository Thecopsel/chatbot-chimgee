import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogueData,directProductUrl,codesIn,pageProducts,productReply} from '../product-catalog.js';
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

test('product replies link to the exact item and never substitute a homepage or another item',()=>{
 const item={...products[0],url:'https://chimegee.mn/?view=shop&product=MD5'};
 const p=catalogueData([item],url)[0];assert.equal(p.url,item.url);
 assert.match(productReply('MD5 үнэ',[],[{...p,productCode:p.code}]).reply,/product=MD5/);
 assert.equal(directProductUrl('https://chimegee.mn/',url,['MD5']),null);
 assert.equal(directProductUrl('https://chimegee.mn/?view=shop',url,['MD5']),null);
 assert.equal(directProductUrl('https://chimegee.mn/product/MD50',url,['MD5']),null);
 assert.equal(directProductUrl('https://evil.test/MD5',url,['MD5']),null);
 assert.doesNotMatch(productReply('MD5',[],docs).reply,/https:\/\/chimegee.mn\/\?view=shop/);
});

test('every code receives its own validated product URL and image, not a shared WD4 link',async()=>{
 const {productLinkFromRules,productImage,catalogueLinkRules}=await import('../product-catalog.js');
 const rules=catalogueLinkRules('params.get("product"); target.searchParams.set("product", item.id);');
 for(const code of ['WD4','MD5','H1']){
  const link=productLinkFromRules({id:code.toLowerCase(),code},rules);
  assert.equal(link,`https://chimegee.mn/?product=${code.toLowerCase()}`);
 }
 assert.equal(productImage('/images/wd4.webp'),'https://chimegee.mn/images/wd4.webp');
 assert.equal(productImage('http://127.0.0.1/x.jpg'),null);
});

test('storefront copy-link templates are used with each real product identifier',async()=>{
 const {catalogueLinkRules,productLinkFromRules}=await import('../product-catalog.js');
 const rules=catalogueLinkRules('const copy = (p) => `${window.location.origin}/?view=shop&product=${p.id}`;');
 assert.equal(productLinkFromRules({id:'wd4',code:'WD4'},rules),'https://chimegee.mn/?view=shop&product=wd4');
 assert.equal(productLinkFromRules({id:'md5',code:'MD5'},rules),'https://chimegee.mn/?view=shop&product=md5');
});

test('product view helpers and setters preserve the real id; collection routes are excluded',async()=>{
 const {catalogueLinkRules,productLinkFromRules}=await import('../product-catalog.js');
 const source='function route(view,id){return `/?view=${view}&id=${id}`}; route("product",p.id); route("collection",c.id);';
 const rules=catalogueLinkRules(source);assert.ok(rules.every(r=>!r.template?.includes('collection')));
 assert.equal(productLinkFromRules({id:'item-wd4',code:'WD4'},rules),'https://chimegee.mn/?view=product&id=item-wd4');
});

test('inline storefront scripts provide real product link templates during a crawl',async()=>{
 const map=new Map(),db={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),list:async({prefix})=>new Map([...map].filter(([k])=>k.startsWith(prefix)))};
 const html='<main><p>Манай дэлгүүрийн барааны мэдээлэл ба бүх загварууд.</p></main><script type="application/json">'+JSON.stringify([{...products[0],id:'item-md5',image:'/media/md5.png'}])+'</script><script>function link(view,id){return `/?view=${view}&id=${id}`} link("product",p.id);</script>';
 const lib=new WebsiteLibrary(db,async target=>target.endsWith('robots.txt')?new Response(''):target.endsWith('sitemap.xml')?new Response('',{status:404}):new Response(html,{headers:{'Content-Type':'text/html'}}));
 await lib.sync();const doc=await db.get('site:doc:product:MD5');assert.equal(doc.url,'https://chimegee.mn/?view=product&id=item-md5');assert.equal(doc.imageUrl,'https://chimegee.mn/media/md5.png');
});
