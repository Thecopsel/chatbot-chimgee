import { Miniflare, convertV4MiniflareOptions, Log, LogLevel } from 'miniflare';
import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';

const sent = [];
const mf = new Miniflare(convertV4MiniflareOptions({
  log: new Log(LogLevel.WARN), cf: false,
  name: 'chimeg-worker-test', modules: true, scriptPath: 'dist/worker/worker-entry.js',
  compatibilityDate: '2026-11-30',
  bindings: { META_VERIFY_TOKEN: 'local-test-verify', META_APP_SECRET: 'local-test-secret', META_PAGE_ACCESS_TOKEN: 'local-test-page', ORDER_ADMIN_KEY_HASH: createHash('sha256').update('runtime-test-merchant-key').digest('hex') },
  durableObjects: { MESSAGE_SESSIONS: { className: 'MessengerSession', useSQLite: true } },
  ratelimits: { CHAT_RATE_LIMITER: { namespace_id: '1001', simple: { limit: 20, period: 60 } } },
  assets: { directory: './public', binding: 'ASSETS', run_worker_first: true, routerConfig: { has_user_worker: true } },
  outboundService: async request => {
    if (new URL(request.url).hostname === 'chimegee.mn') {
      assert.equal(request.headers.get('Authorization'), null);
      if (new URL(request.url).pathname === '/robots.txt') return new Response('User-agent: *');
      if (new URL(request.url).pathname === '/sitemap.xml') return new Response('<urlset><url><loc>https://chimegee.mn/products/hunnu</loc></url></urlset>', {headers:{'Content-Type':'application/xml'}});
      return new Response('<html><title>Хүннү дээл</title><main><h1>Хүннү торгон дээл</h1><p>Эмэгтэй нимгэн торгон дээл. Үнэ: 250000₮. Цэнхэр өнгө. Захиалахдаа бодит хэмжээсээ баталгаажуулна.</p></main><script type="application/json">'+JSON.stringify([{id:'item-wd4',sku:'WD4',name:'Эмэгтэй дээл',price:420000,sizes:['S','M','L'],image:'/media/wd4.png'}])+'</script></html>', {headers:{'Content-Type':'text/html'}});
    }
    assert.equal(new URL(request.url).hostname, 'graph.facebook.com');
    if (request.method === 'GET') {
      if (new URL(request.url).pathname.endsWith('/posts')) {
        assert.equal(request.headers.get('Authorization'), 'Bearer local-test-page');
        return Response.json({ data: [{ id: '100228752830527_777', message: 'Тестийн торгон дээл. Цэнхэр өнгө.\nҮнэ 250000₮.', created_time: '2026-11-30T10:00:00Z' }] });
      }
      const path=new URL(request.url).pathname;
      if(path.endsWith('/subscribed_apps'))return Response.json({data:[{name:'Test chatbot',subscribed_fields:['messages']}]});
      if(path.endsWith('/conversations')){assert.equal(new URL(request.url).searchParams.get('fields'),'id');return Response.json({data:[{id:'private-audit-conversation'}]});}
      if(path.endsWith('/messages')){assert.equal(new URL(request.url).searchParams.get('fields'),'id');return Response.json({data:[{id:'private-audit-message'}]});}
      if(path==='/v23.0/100085347003318')return Response.json({error:{code:100}},{status:400});
      if(path==='/v23.0/100228752830527')return Response.json({about:'Public Page description',phone:'99129016'});
      assert.equal(new URL(request.url).pathname, '/v23.0/me');
      assert.ok(new URL(request.url).searchParams.get('appsecret_proof'));
      return Response.json({ id: '100228752830527' });
    }
    if(new URL(request.url).pathname.endsWith('/pass_thread_control'))return Response.json({success:true});
    sent.push(await request.json());
    return Response.json({ message_id: 'mocked-delivery' });
  }
}));
async function waitForCount(count, iterations = 450) {
  for (let i = 0; i < iterations; i++) {
    if (sent.length >= count) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Expected ${count} deliveries, got ${sent.length}`);
}
async function incoming(mid, text, sender = '123', attachments) {
  const raw = JSON.stringify({ object: 'page', entry: [{ id: 'page-1', messaging: [{ sender: { id: sender }, message: { mid, text, ...(attachments?{attachments}:{}) } }] }] });
  const signature = `sha256=${createHmac('sha256', 'local-test-secret').update(raw).digest('hex')}`;
  const response = await mf.dispatchFetch('https://example.test/webhook', { method: 'POST', headers: { 'x-hub-signature-256': signature }, body: raw });
  assert.equal(response.status, 200, await response.text());
}
try {
  const health = await (await mf.dispatchFetch('https://example.test/health')).json();
  assert.equal(health.topicCount, 80);
  assert.equal(health.messengerConfigured, true);
  const connection = await (await mf.dispatchFetch('https://example.test/connection-check')).json();
  assert.equal(connection.meta.credentials, 'accepted');
  assert.equal(connection.meta.pageMatches, true);
  let postsStatus;
  for (let i = 0; i < 50; i++) {
    postsStatus = await (await mf.dispatchFetch('https://example.test/posts-status')).json();
    if (postsStatus.state === 'ready') break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(postsStatus.state, 'ready'); assert.equal(postsStatus.textPostCount, 1);
  assert.equal(postsStatus.imagesRead, false); assert.equal(postsStatus.historyComplete, true);
  const postChat = await mf.dispatchFetch('https://example.test/api/chat', { method: 'POST', body: JSON.stringify({ message: 'пост торгон дээл' }) });
  const postReply = await postChat.json();
  assert.equal(postReply.kind, 'page_post'); assert.doesNotMatch(postReply.reply, /250000/); assert.match(postReply.reply, /лавлаарай/);
  let siteStatus;
  for (let i=0;i<50;i++) {
    siteStatus=await(await mf.dispatchFetch('https://example.test/website-status')).json();
    if(siteStatus.state==='ready')break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(siteStatus.state,'ready'); assert.equal(siteStatus.coverageComplete,true); assert.equal(siteStatus.pageCount,3);
  const siteChat=await(await mf.dispatchFetch('https://example.test/api/chat',{method:'POST',body:JSON.stringify({message:'Хүннү дээл үнэ'})})).json();
  assert.equal(siteChat.kind,'website');assert.match(siteChat.reply,/250000/);assert.match(siteChat.reply,/https:\/\/chimegee.mn/);
  const itemPage=await mf.dispatchFetch('https://example.test/products/WD4');assert.equal(itemPage.status,200);const itemHtml=await itemPage.text();assert.match(itemHtml,/Код: WD4/);assert.match(itemHtml,/420000/);assert.match(itemHtml,/media\/wd4.png/);assert.match(itemHtml,/href="https:\/\/chimegee\.mn\/\?view=order"/);assert.doesNotMatch(itemHtml,/href="\/order/);
  const productStyles=await mf.dispatchFetch('https://example.test/product.css');assert.equal(productStyles.status,200);assert.match(await productStyles.text(),/max-width:650px/);
  const missingItem=await mf.dispatchFetch('https://example.test/products/WD999');assert.equal(missingItem.status,404);
  const html = await (await mf.dispatchFetch('https://example.test/')).text();
  assert.match(html, /Chimeg Fashion/);
  for (const path of ['/privacy.html', '/data-deletion.html']) {
    let target = `https://example.test${path}`;
    let page;
    for (let i = 0; i < 5; i++) {
      page = await mf.dispatchFetch(target);
      if (![301, 302, 307, 308].includes(page.status)) break;
      target = new URL(page.headers.get('Location'), target).href;
    }
    assert.equal(page.status, 200, path);
    assert.match(await page.text(), /9912 9016/);
  }
  for (const path of ['/order','/orders-admin']) {
    const page=await mf.dispatchFetch('https://example.test'+path);
    assert.ok([200,301,302,307,308].includes(page.status));
  }
  const orderSession=await mf.dispatchFetch('https://example.test/api/orders/session');
  const customerCookie=orderSession.headers.get('Set-Cookie').split(';')[0];
  const orderInput={name:'Runtime test',phone:'99112233',product:'Test only garment',variant:'blue, measurements pending',quantity:1,delivery:'pickup',area:'',note:'Automated local test',consent:true,idempotencyKey:'abcdef0123456789abcdef0123456789',receiptToken:'b'.repeat(64)};
  const createOrder=await mf.dispatchFetch('https://example.test/api/orders',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.test',Cookie:customerCookie},body:JSON.stringify(orderInput)});
  assert.equal(createOrder.status,201,await createOrder.clone().text());const saved=(await createOrder.json()).order;assert.equal(saved.status,'pending_review');
  assert.equal((await mf.dispatchFetch('https://example.test/api/orders/'+saved.reference)).status,404);
  const duplicateOrder=await mf.dispatchFetch('https://example.test/api/orders',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.test',Cookie:customerCookie},body:JSON.stringify(orderInput)});
  assert.equal((await duplicateOrder.json()).order.reference,saved.reference);
  assert.equal((await mf.dispatchFetch('https://example.test/api/staff/orders')).status,401);
  const staffLogin=await mf.dispatchFetch('https://example.test/api/staff/orders/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.test'},body:JSON.stringify({key:'runtime-test-merchant-key'})});
  assert.equal(staffLogin.status,200);const staffCookie=staffLogin.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await mf.dispatchFetch('https://example.test/api/staff/orders/messenger-check')).status,401);
  const auditResponse=await mf.dispatchFetch('https://example.test/api/staff/orders/messenger-check',{headers:{Cookie:staffCookie}});assert.equal(auditResponse.status,200);const audit=await auditResponse.json();assert.equal(audit.privateAccess.messageMetadata.state,'available');assert.equal(audit.privateMessageTextRead,false);assert.doesNotMatch(JSON.stringify(audit),/private-audit-conversation|private-audit-message/);
  const updateOrder=await mf.dispatchFetch('https://example.test/api/staff/orders/'+saved.reference,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.test',Cookie:staffCookie},body:JSON.stringify({status:'confirmed',quotePrice:150000,statusNote:'Confirmed in local test'})});
  assert.equal(updateOrder.status,200);
  const receiptOrder=await mf.dispatchFetch('https://example.test/api/orders/'+saved.reference,{headers:{'X-Order-Receipt':orderInput.receiptToken}});
  assert.equal((await receiptOrder.json()).order.status,'confirmed');
  await mf.dispatchFetch('https://example.test/api/staff/orders/'+saved.reference,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.test',Cookie:staffCookie},body:JSON.stringify({action:'delete'})});
  assert.equal((await mf.dispatchFetch('https://example.test/api/orders/'+saved.reference,{headers:{Cookie:customerCookie}})).status,404);
  const challenge = await mf.dispatchFetch('https://example.test/webhook?hub.mode=subscribe&hub.verify_token=local-test-verify&hub.challenge=real-runtime-test');
  assert.equal(challenge.status, 200);
  assert.equal(await challenge.text(), 'real-runtime-test');
  const chat = await mf.dispatchFetch('https://example.test/api/chat', { method: 'POST', body: JSON.stringify({ message: 'utas hed wee' }) });
  assert.equal(chat.status, 200);
  assert.match((await chat.json()).reply, /9912 9016/);
  const oldRecommendation={role:'assistant',content:'Танд нимгэн, хөдөлгөөнд эвтэй, даруухан дан дээл санал болгоё. 500,000₮-ийн төсөвт багтах загварын үнийг тусад нь шалгана. Өндөр, цээж, бэлхүүсийн хэмжээсээ хэлбэл суултын талаар зөвлөе.',topicId:'clothes-2',detailOffered:true,flow:{kind:'recommend',step:'result',data:{gender:'эмэгтэй',occasion:'өдөр тутам',budget:'500000'}}};
  const photo=await(await mf.dispatchFetch('https://example.test/api/chat',{method:'POST',body:JSON.stringify({message:'zurag uzii gewel yaah bilee',history:[oldRecommendation]})})).json();
  assert.equal(photo.kind,'catalog_link');assert.match(photo.reply,/view=shop/);assert.doesNotMatch(photo.reply,/нимгэн, хөдөлгөөнд эвтэй|500,000|Тодруулж хэлбэл/);
  const repeatedPhoto=await(await mf.dispatchFetch('https://example.test/api/chat',{method:'POST',body:JSON.stringify({message:'зураг үзье',history:[oldRecommendation,{role:'assistant',content:photo.reply,topicId:photo.topicId,flow:photo.flow}]})})).json();
  assert.notEqual(repeatedPhoto.reply,photo.reply);assert.doesNotMatch(repeatedPhoto.reply,/500,000|Тодруулж хэлбэл/);
  await incoming('menu', 'Цэс');
  await waitForCount(1);
  assert.match(sent[0].message.text, /Chimeg Fashion/);
  assert.deepEqual(Object.keys(sent[0].message), ['text']);
  await incoming('choice', '1');
  await waitForCount(2);
  assert.match(sent[1].message.text, /Манай дэлгүүрийн талаар/);
  await new Promise(resolve => setTimeout(resolve, 2000));
  await incoming('after-cleanup-scheduled', 'утас');
  await waitForCount(3, 50);
  assert.match(sent[2].message.text, /9912 9016/);
  await incoming('menu', 'Цэс');
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal(sent.length, 3);
  await incoming('photos', 'zurag uzii');
  await waitForCount(4);
  assert.match(sent[3].message.text,/view=shop/);
  assert.deepEqual(Object.keys(sent[3].message),['text']);
  await incoming('first-address', 'Hayg', '456');
  await waitForCount(5);assert.match(sent[4].message.text,/^Сайн байна уу\? 👋 CHIMEG FASHION/);assert.match(sent[4].message.text,/311 тоот/);assert.doesNotMatch(sent[4].message.text,/Би Чимгээ|Яг аль/);
  await incoming('second-phone', 'utas', '456');await waitForCount(6);assert.doesNotMatch(sent[5].message.text,/Сайн байна уу|Би Чимгээ/);
  await incoming('customer-photo',undefined,'789',[{type:'image',payload:{url:'https://scontent.test.fbcdn.net/987654_112233_445566_n.jpg?private=test'}}]);
  await incoming('photo-price','Une','789');await waitForCount(7);assert.match(sent[6].message.text,/ажилтан|Чимгээ/);assert.match(sent[6].message.text,/^Сайн байна уу/);assert.doesNotMatch(sent[6].message.text,/кодыг|Цэс|унших боломжгүй/);
  await new Promise(resolve=>setTimeout(resolve,300));assert.equal(sent.length,7);
  await incoming('product-card','WD4','890');await waitForCount(8);
  const item=sent[7].message.attachment.payload.elements[0];assert.match(item.subtitle,/^WD4/);assert.equal(item.image_url,'https://chimegee.mn/media/wd4.png');assert.equal(item.buttons[0].url,'https://chatbot-chimgee.anarbayr444.workers.dev/products/WD4');
  await incoming('official-checkout','Захиалга өгөх','891');await waitForCount(9);assert.match(sent[8].message.text,/https:\/\/chimegee\.mn\/\?view=order/);assert.doesNotMatch(sent[8].message.text,/workers\.dev\/order/);
  // Test a bounded burst rather than relying on requests before a minute boundary.
  const statuses=[];
  for(let i=0;i<41;i++)statuses.push((await mf.dispatchFetch('https://example.test/api/chat',{method:'POST',body:JSON.stringify({message:'hi'})})).status);
  assert.ok(statuses.every(status=>status===200||status===429));
  assert.ok(statuses.includes(429));
  console.log('Actual workerd checks passed: bundled assets, 80 active shop topics, challenge, HMAC, SQLite Durable Object enqueue/alarm delivery, numeric history, deduplication, native rate limit, Page text sync, website crawling, private/idempotent web requests, merchant auth/status updates/deletion and grounded retrieval. Meta delivery/posts mocked; no public deployment.');
} finally { await mf.dispose(); }
