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
  assert.equal(health.topicCount, 208);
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
  assert.match(sent[1].message.text, /^Дэлгүүрийн мэдээлэл/);
  assert.ok(sent[1].message.quick_replies.length);
  assert.deepEqual(await (await session.fetch(request('/enqueue', event('first', 'Цэс')))).json(), { status: 'duplicate' });
  assert.equal((await db.list({ prefix: 'job:' })).size, 0);
  assert.equal(sent.length, 2);
});
test('Durable session persists delivery failure and retries after restart', async () => {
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
  assert.match(sent[0].message.text, /9912 9016/);
  assert.equal((await db.list({ prefix: 'job:' })).size, 0);
  assert.equal((await db.get('message:retry')).status, 'done');
});
test('quick reply payload retains full topic name and unsupported attachments request text', async () => {
  const db = storage();
  const sent = [];
  const session = new MessengerSession({ storage: db }, config, async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('ok'); });
  await session.fetch(request('/enqueue', { sender: { id: '123' }, message: { mid: 'quick', text: 'truncated title', quick_reply: { payload: 'Бүтээгдэхүүний үнэ' } } }));
  db.clearAlarm(); await session.alarm();
  assert.match(sent[0].message.text, /^Бүтээгдэхүүний үнэ/);
  await session.fetch(request('/enqueue', { sender: { id: '123' }, message: { mid: 'photo', attachments: [{ type: 'image' }] } }));
  db.clearAlarm(); await session.alarm();
  assert.match(sent[1].message.text, /текстээр/);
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
