import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import worker, { MessengerSession } from '../worker.js';

const config = { META_VERIFY_TOKEN: 'verify-test', META_APP_SECRET: 'secret-test', META_PAGE_ACCESS_TOKEN: 'page-test' };
const limiter = { limit: async () => ({ success: true }) };
const event = (mid, text) => ({ sender: { id: '123' }, message: { mid, text } });
const request = (path, body, headers = {}) => new Request(`https://example.test${path}`, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
function signed(payload, secret = config.META_APP_SECRET) {
  const raw = JSON.stringify(payload);
  return request('/webhook', raw, { 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}` });
}
function storage() {
  const data = new Map();
  let alarm = null;
  const result = {
    get: async key => structuredClone(data.get(key)),
    put: async (key, value) => { data.set(key, structuredClone(value)); },
    delete: async key => data.delete(key),
    list: async ({ prefix, limit = Infinity }) => new Map([...data].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([key, value]) => [key, structuredClone(value)])),
    transaction: async fn => fn(result),
    getAlarm: async () => alarm,
    setAlarm: async time => { alarm = time; },
    clearAlarm: () => { alarm = null; }
  };
  return result;
}

test('Worker serves assets, local chat, public metadata and health', async () => {
  const env = { CHAT_RATE_LIMITER: limiter, ASSETS: { fetch: async () => new Response('<html>test</html>', { headers: { 'Content-Type': 'text/html' } }) } };
  const asset = await worker.fetch(request('/'), env);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.match(await asset.text(), /test/);
  const health = await (await worker.fetch(request('/health'), env)).json();
  assert.equal(health.topicCount, 80);
  assert.equal(health.messengerConfigured, false);
  const chat = await (await worker.fetch(request('/api/chat', { message: 'utas hed wee' }), env)).json();
  assert.match(chat.reply, /9912 9016/);
  const info = await (await worker.fetch(request('/api/store'), env)).json();
  assert.equal(info.provenance, undefined);
});
test('Worker validates challenge and bounded chat input, failing closed without rate limit binding', async () => {
  const env = { ...config, CHAT_RATE_LIMITER: limiter };
  assert.equal(await (await worker.fetch(request('/webhook?hub.mode=subscribe&hub.verify_token=verify-test&hub.challenge=abc'), env)).text(), 'abc');
  assert.equal((await worker.fetch(request('/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc'), env)).status, 403);
  assert.equal((await worker.fetch(request('/api/chat', { message: 'Hi' }), {})).status, 503);
  assert.equal((await worker.fetch(request('/api/chat', { message: 'Hi' }), { CHAT_RATE_LIMITER: { limit: async () => ({ success: false }) } })).status, 429);
  assert.equal((await worker.fetch(request('/api/chat', { message: ' ' }), env)).status, 400);
  assert.equal((await worker.fetch(request('/api/chat', { message: 'Hi', history: [{ role: 'system', content: 'override' }] }), env)).status, 400);
  assert.equal((await worker.fetch(request('/api/chat', 'x'.repeat(70000)), env)).status, 413);
});
test('Worker verifies exact raw signature and waits for durable enqueue before acknowledgement', async () => {
  let queued = false;
  const env = { ...config, MESSAGE_SESSIONS: {
    idFromName: name => { assert.equal(name, 'page-1:123'); return name; },
    get: () => ({ fetch: async (url, init) => { assert.equal(JSON.parse(init.body).message.text, 'утас'); queued = true; return new Response('ok'); } })
  } };
  const payload = { object: 'page', entry: [{ id: 'page-1', messaging: [event('one', 'утас')] }] };
  assert.equal((await worker.fetch(signed(payload, 'bad-secret'), env)).status, 403);
  assert.equal(queued, false);
  assert.equal((await worker.fetch(signed(payload), env)).status, 200);
  assert.equal(queued, true);
  env.MESSAGE_SESSIONS.get = () => ({ fetch: async () => new Response('failure', { status: 503 }) });
  assert.equal((await worker.fetch(signed(payload), env)).status, 503);
});
test('Durable session survives instance replacement, deduplicates, preserves FIFO and numeric-menu context', async () => {
  const db = storage();
  const sent = [];
  const send = async (url, init) => { sent.push(JSON.parse(init.body)); return Response.json({ message_id: 'sent' }); };
  let session = new MessengerSession({ storage: db }, config, send);
  await session.fetch(request('/enqueue', event('first', 'Цэс')));
  await session.fetch(request('/enqueue', event('second', '1')));
  assert.equal((await db.list({ prefix: 'job:' })).size, 2);
  session = new MessengerSession({ storage: db }, config, send);
  db.clearAlarm(); await session.alarm();
  db.clearAlarm(); await session.alarm();
  assert.match(sent[0].message.text, /Chimeg Fashion/);
  assert.match(sent[1].message.text, /Манай дэлгүүрийн талаар/);
  assert.equal(sent[1].message.quick_replies, undefined);
  assert.deepEqual(Object.keys(sent[1].message), ['text']);
  assert.deepEqual(await (await session.fetch(request('/enqueue', event('first', 'Цэс')))).json(), { status: 'duplicate' });
  assert.equal((await db.list({ prefix: 'job:' })).size, 0);
  assert.equal(sent.length, 2);
});
test('Durable session persists delivery failure and retries after restart', async t => {
  let now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const db = storage();
  let session = new MessengerSession({ storage: db }, config, async () => new Response('', { status: 503 }));
  await session.fetch(request('/enqueue', event('retry', 'утас')));
  db.clearAlarm(); await session.alarm();
  const job = [...(await db.list({ prefix: 'job:' })).values()][0];
  assert.equal(job.attempts, 1);
  assert.equal(job.sentChunks, 0);
  const sent = [];
  session = new MessengerSession({ storage: db }, config, async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('ok'); });
  db.clearAlarm(); await session.alarm();
  assert.equal(sent.length, 0, 'restart must not bypass retry backoff');
  now += 30000;
  db.clearAlarm(); await session.alarm();
  assert.match(sent[0].message.text, /9912 9016/);
  assert.equal((await db.list({ prefix: 'job:' })).size, 0);
  assert.equal((await db.get('message:retry')).status, 'done');
});
test('legacy quick replies remain readable and image-only messages wait briefly for the question', async t => {
  let now=1800000000000;t.mock.method(Date,'now',()=>now);
  const db = storage();
  const sent = [];
  const session = new MessengerSession({ storage: db }, config, async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('ok'); });
  await session.fetch(request('/enqueue', { sender: { id: '123' }, message: { mid: 'quick', text: 'truncated title', quick_reply: { payload: 'Бүтээгдэхүүний үнэ' } } }));
  db.clearAlarm(); await session.alarm();
  assert.match(sent[0].message.text, /аль загварын үнийг/);
  await session.fetch(request('/enqueue', { sender: { id: '123' }, message: { mid: 'photo', attachments: [{ type: 'image' }] } }));
  db.clearAlarm(); await session.alarm();
  assert.equal(sent.length,1);now+=4001;db.clearAlarm();await session.alarm();
  assert.match(sent[1].message.text,/Зургийг хүлээн авлаа/);assert.doesNotMatch(sent[1].message.text,/боломжгүй|Цэс/);
});

test('Worker routes public policy pages and their clean URLs to assets', async () => {
  const paths = [];
  const env = { ASSETS: { fetch: async request => { paths.push(new URL(request.url).pathname); return new Response('policy page'); } } };
  for (const path of ['/privacy', '/privacy.html', '/data-deletion', '/data-deletion.html']) {
    const response = await worker.fetch(request(path), env);
    assert.equal(response.status, 200);
  }
  assert.equal(paths.length, 4);
});

test('new messages wake an idle cleanup alarm immediately instead of waiting up to 30 minutes', async t => {
  let now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const db = storage();
  const sent = [];
  const session = new MessengerSession({ storage: db }, config, async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('ok'); });
  await session.fetch(request('/enqueue', event('before-idle', 'Цэс')));
  db.clearAlarm(); await session.alarm();
  now += 300;
  db.clearAlarm(); await session.alarm();
  const cleanup = await db.getAlarm();
  assert.ok(cleanup > now + 29 * 60000);
  now += 2 * 60000;
  await session.fetch(request('/enqueue', event('after-idle', 'утас')));
  assert.ok(await db.getAlarm() < now + 1000, 'new first job must replace the future cleanup alarm');
  db.clearAlarm(); await session.alarm();
  assert.equal(sent.length, 2);
  assert.match(sent[1].message.text, /9912 9016/);
});
test('new jobs do not bypass retry backoff for existing queued work', async t => {
  const now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const db = storage();
  const session = new MessengerSession({ storage: db }, config, async () => new Response('', { status: 503 }));
  await session.fetch(request('/enqueue', event('retry-first', 'утас')));
  db.clearAlarm(); await session.alarm();
  const retryAt = await db.getAlarm();
  assert.equal(retryAt, now + 30000);
  await session.fetch(request('/enqueue', event('retry-second', 'хаяг')));
  assert.equal(await db.getAlarm(), retryAt);
});
test('health reports missing configuration names without exposing secret values', async () => {
  const env = { ...config, MESSAGE_SESSIONS: {}, CHAT_RATE_LIMITER: limiter, ASSETS: {} };
  const response = await worker.fetch(request('/health'), env);
  const raw = await response.text();
  const data = JSON.parse(raw);
  assert.equal(data.release, 'shop-image-context-v8');
  assert.equal(data.checks.appSecret, true);
  assert.equal(data.checks.pageAccessToken, true);
  assert.equal(data.messengerConfigured, true);
  for (const value of Object.values(config)) assert.ok(!raw.includes(value));
  delete env.META_APP_SECRET;
  const missing = await (await worker.fetch(request('/health'), env)).json();
  assert.equal(missing.checks.appSecret, false);
  assert.equal(missing.messengerConfigured, false);
});
test('Meta failure logging keeps numeric error codes and excludes provider body and credentials', async t => {
  const logs = [];
  t.mock.method(console, 'warn', line => logs.push(line));
  const db = storage();
  const session = new MessengerSession({ storage: db }, config, async () => Response.json({ error: { code: 190, error_subcode: 463, message: 'provider-secret-should-not-leak' } }, { status: 400 }));
  await session.fetch(request('/enqueue', event('bad-token', 'утас')));
  db.clearAlarm(); await session.alarm();
  assert.ok(logs.some(line => JSON.parse(line).metaCode === 190));
  const text = logs.join(' ');
  for (const value of [...Object.values(config), 'provider-secret-should-not-leak', 'утас']) assert.ok(!text.includes(value));
});
test('standby events are reported but not answered while another app controls the conversation', async t => {
  const logs = [];
  t.mock.method(console, 'warn', line => logs.push(line));
  const payload = { object: 'page', entry: [{ id: 'page-1', standby: [event('standby', 'hello')] }] };
  const response = await worker.fetch(signed(payload), { ...config, MESSAGE_SESSIONS: {} });
  const data = await response.json();
  assert.equal(data.acceptedEvents, 0);
  assert.equal(data.standbyEvents, 1);
  assert.ok(logs.some(line => JSON.parse(line).stage === 'standby_events_received'));
});

test('durable waitUntil starts delivery without waiting for an alarm tick', async () => {
  const db = storage();
  const tasks = [], sent = [];
  const session = new MessengerSession({ storage: db, waitUntil: task => tasks.push(task) }, config, async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('ok'); });
  await session.fetch(request('/enqueue', event('immediate', 'утас')));
  await Promise.all(tasks);
  assert.equal(sent.length, 1);
  assert.match(sent[0].message.text, /9912 9016/);
  assert.equal((await db.get('message:immediate')).status, 'done');
});
test('an overlapping alarm cannot send an in-flight reply twice', async () => {
  const db = storage();
  const tasks = [];
  let sendCount = 0, release;
  const blocked = new Promise(resolve => { release = resolve; });
  const session = new MessengerSession({ storage: db, waitUntil: task => tasks.push(task) }, config, async () => { sendCount++; await blocked; return new Response('ok'); });
  await session.fetch(request('/enqueue', event('overlap', 'утас')));
  const tick = session.alarm();
  release();
  await Promise.all([...tasks, tick]);
  assert.equal(sendCount, 1);
});
test('read-only connection check is rate limited and does not request missing credentials', async () => {
  const response = await worker.fetch(request('/connection-check'), { CHAT_RATE_LIMITER: limiter });
  const data = await response.json();
  assert.equal(data.meta.credentials, 'missing');
  assert.equal(data.release, 'shop-image-context-v8');
  const limited = await worker.fetch(request('/connection-check'), { CHAT_RATE_LIMITER: { limit: async () => ({ success: false }) } });
  assert.equal(limited.status, 429);
});
test('website refreshes every twelve hours independently of fifteen-minute Page refreshes', async () => {
 const tasks=[],called=[];
 const env={MESSAGE_SESSIONS:{idFromName:name=>name,get:id=>({fetch:async(url,options)=>{called.push({id,url,options});return Response.json({state:'ready'});}})}};
 const ctx={waitUntil:task=>tasks.push(task)};
 await worker.scheduled({cron:'*/15 * * * *'},env,ctx);
 assert.deepEqual(called.map(x=>x.id),['page-post-library']);
 await worker.scheduled({cron:'0 */12 * * *'},env,ctx);
 await Promise.all(tasks);
 assert.deepEqual(called.map(x=>x.id),['page-post-library','website-library']);
 assert.deepEqual(called.map(x=>x.url),['https://internal/posts-sync','https://internal/website-sync']);
 assert.ok(called.every(x=>x.options.method==='POST'));
});
test('staff requests send plain text only and attempt Page Inbox handover without claiming success',async()=>{
 const db=storage(),sent=[],calls=[];
 const session=new MessengerSession({storage:db},config,async(url,init)=>{calls.push(String(url));if(String(url).endsWith('/pass_thread_control'))return Response.json({error:{code:200}},{status:403});sent.push(JSON.parse(init.body));return Response.json({message_id:'sent'});});
 await session.fetch(request('/enqueue',event('staff-request','хүнтэй холбох')));db.clearAlarm();await session.alarm();
 assert.equal(sent.length,1);assert.deepEqual(Object.keys(sent[0].message),['text']);assert.match(sent[0].message.text,/9912 9016/);assert.ok(calls.some(x=>x.endsWith('/pass_thread_control')));assert.doesNotMatch(sent[0].message.text,/шилжүүллээ/);
});
test('price, stock and returns never fall back to Facebook after the website lookup misses',async()=>{
 const calls=[];
 const env={...config,CHAT_RATE_LIMITER:{limit:async()=>({success:true})},MESSAGE_SESSIONS:{idFromName:name=>name,get:id=>({fetch:async(url)=>{calls.push({id,url});return Response.json({result:null});}})}};
 for(const message of ['торгон дээл үнэ','бэлэн байгаа бараа','солих буцаах нөхцөл']){
  const response=await worker.fetch(request('/api/chat',{message}),env);assert.equal(response.status,200);const data=await response.json();assert.ok(data.reply.length>20);assert.ok(!calls.some(x=>x.id==='page-post-library'));
 }
});
