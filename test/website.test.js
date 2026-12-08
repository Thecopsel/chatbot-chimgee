import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePage,siteUrl,WebsiteLibrary,websiteResult} from '../website.js';
import {assistantTurn} from '../conversation.js';
function storage(){const db=new Map();return {get:async k=>db.get(k),put:async(k,v)=>{db.set(k,v);},delete:async k=>db.delete(k),list:async({prefix})=>new Map([...db].filter(([k])=>k.startsWith(prefix)))};}
const html=`<html><head><title>Торгон дээл</title><script type="application/ld+json">{"@type":"Product","name":"Хүннү торгон дээл","sku":"H-12","offers":{"price":250000,"priceCurrency":"MNT"}}</script></head><body><nav>Noise</nav><main><h1>Хүннү торгон дээл</h1><p>Эмэгтэй нимгэн торгон дээл. Цэнхэр өнгө. Материалын найрлагыг шошгоос шалгана.</p><a href="/delivery">Хүргэлт</a></main><script>secretCode()</script></body></html>`;
test('only the owner domain can be crawled; internal/private and asset links are rejected',()=>{
 for(const url of ['http://chimegee.mn/','https://evil.test/','https://chimegee.mn@evil.test/','https://chimegee.mn:8443/','/cart','/admin','/a.jpg','javascript:alert(1)'])assert.equal(siteUrl(url),null,url);
 assert.equal(siteUrl('/products/12?utm_source=fb#image'),'https://chimegee.mn/products/12');
});
test('HTML and structured product facts are readable without executing scripts or copying navigation',()=>{
 const p=parsePage(html,'https://chimegee.mn/');assert.match(p.text,/250000 MNT/);assert.match(p.text,/H-12/);assert.doesNotMatch(p.text,/secretCode|Noise/);assert.ok(p.links.includes('https://chimegee.mn/delivery'));assert.equal(p.readable,true);
});
test('crawler follows sitemap/links, respects robots, refreshes changed text and reports coverage',async()=>{
 const db=storage();let price='250000';const fetched=[];
 const lib=new WebsiteLibrary(db,async(url,init)=>{
  fetched.push(url);assert.equal(init.headers.Authorization,undefined);assert.equal(init.redirect,'manual');
  if(url.endsWith('/robots.txt'))return new Response('User-agent: *\nDisallow: /private');
  if(url.endsWith('/sitemap.xml'))return new Response('<urlset><url><loc>https://chimegee.mn/private</loc></url></urlset>',{headers:{'Content-Type':'application/xml'}});
  return new Response(html.replace('250000',price),{headers:{'Content-Type':'text/html'}});
 });
 const status=await lib.sync();assert.equal(status.state,'ready');assert.equal(status.pageCount,3);assert.equal(status.coverageComplete,false);assert.ok(!fetched.some(x=>x.endsWith('/private')));
 const first=await(await lib.fetch(new Request('https://internal/website-search',{method:'POST',body:JSON.stringify({message:'Хүннү торгон дээл үнэ'})}))).json();assert.equal(first.result.kind,'website');assert.match(first.result.reply,/250000/);
 const meta=await db.get('site:meta');await db.put('site:meta',{...meta,attemptAt:0});price='260000';await lib.sync();const doc=await db.get('site:doc:https://chimegee.mn/');assert.match(doc.text,/260000/);
});
test('external redirects never receive another request and a failure does not become a success',async()=>{
 const calls=[];const lib=new WebsiteLibrary(storage(),async url=>{calls.push(url);return new Response(null,{status:302,headers:{Location:'https://evil.test/'}});});
 const s=await lib.sync();assert.equal(s.state,'website_fetch_error');assert.ok(calls.every(x=>x.startsWith('https://chimegee.mn/')));
});
test('brief website excerpt offers detail; affirmative continuation uses the same actual source',()=>{
 const doc={url:'https://chimegee.mn/deel',title:'Торгон дээл',text:('Торгон дээл, эмэгтэй нимгэн загвар.\n').repeat(40)};
 const first=websiteResult('торгон дээл',[],[doc]);assert.ok(first.reply.length<800);assert.equal(first.detailOffered,true);
 const full=websiteResult('тийм',[assistantTurn(first)],[doc]);assert.equal(full.topicId,first.topicId);assert.ok(full.reply.length>first.reply.length);assert.equal(full.detailOffered,undefined);
});
test('demo commercial conditions are not treated as verified customer policy',()=>{
 const page=parsePage('<main><h1>Хүргэлт</h1><p>Жишиг хүргэлт 5000₮. Бодит үйлчилгээний нөхцөл одоогоор баталгаажаагүй байна.</p></main>','https://chimegee.mn/');
 assert.equal(page.provisional,true);
 const result=websiteResult('хүргэлт',[],[{...page,url:'https://chimegee.mn/'}]);assert.equal(result,null); /* Demo delivery fees must never become customer policy. */
});

test('inflected matches extract the relevant section and detailed followups retain the original question',()=>{
 const text='Брэндийн нүүр хуудасны ерөнхий танилцуулга.\nӨөрийнхөөрөө тодор.\nЗагвараа сонгоорой.\nХүргэлт\nУлаанбаатар болон орон нутгийн хүргэлтийг ажилтантай тохирно.\n'+('Хүргэлтийн хүсэлтэд хаяг, холбоо барих дугаар хэрэгтэй.\n').repeat(15);
 const docs=[{url:'https://chimegee.mn/delivery',title:'Chimeg Fashion',text}];
 const result=websiteResult('hvrgelttei yu',[],docs);assert.match(result.reply,/Хүргэлт/);assert.doesNotMatch(result.reply,/Өөрийнхөөрөө тодор/);
 const detailed=websiteResult('тийм',[assistantTurn(result)],docs);assert.match(detailed.reply,/Хүргэлт/);assert.doesNotMatch(detailed.reply,/Өөрийнхөөрөө тодор/);
 const demo=websiteResult('хүргэлт',[],[{...docs[0],provisional:true}]);assert.equal(demo,null);
});
