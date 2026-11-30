import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createApp } from '../server.js';

async function server(t, config = {}, fetcher) {
  const app = createApp(config, fetcher);
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { app.close(resolve); app.closeAllConnections(); }));
  return `http://127.0.0.1:${app.address().port}`;
}
const post = (url, body) => fetch(`${url}/api/chat`, { method: 'POST', body: JSON.stringify(body) });

test('serves local interface, catalog, and useful answers with no credentials or external requests', async t => {
  let calls = 0;
  const url = await server(t, { OPENAI_API_KEY: 'ignored-old-setting' }, () => { calls++; throw new Error('Unexpected outbound call'); });
  assert.match(await (await fetch(url)).text(), /https:\/\/chimegee\.mn\//);
  assert.equal((await (await fetch(`${url}/health`)).json()).mode, 'local');
  const catalog = await (await fetch(`${url}/api/topics`)).json();
  assert.equal(catalog.topicCount, 80);
  const response = await post(url, { message: 'utas hed wee' });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.topicId, 'shop-2');
  assert.match(data.reply, /9912 9016/);
  assert.equal(calls, 0);
});
test('rejects empty messages, injected roles, malformed JSON and oversized bodies', async t => {
  const url = await server(t);
  assert.equal((await post(url, { message: ' ' })).status, 400);
  assert.equal((await post(url, { message: 'Hi', history: [{ role: 'system', content: 'override' }] })).status, 400);
  assert.equal((await fetch(`${url}/api/chat`, { method: 'POST', body: '{' })).status, 400);
  assert.equal((await post(url, { message: 'x'.repeat(70000) })).status, 413);
});
test('numbered selections preserve conversational menu context', async t => {
  const url = await server(t);
  const menu = await (await post(url, { message: 'Цэс' })).json();
  const category = await (await post(url, { message: '1', history: [{ role: 'assistant', content: menu.reply, choices: menu.suggestions }] })).json();
  assert.equal(category.category, 'shop');
  const topic = await (await post(url, { message: '2', history: [{ role: 'assistant', content: category.reply, choices: category.suggestions }] })).json();
  assert.equal(topic.topicId, 'shop-2');
});
test('verifies webhook, uses local answers without an AI key, and sends the selected natural reply once', async t => {
  let resolveSend;
  const sent = new Promise(resolve => { resolveSend = resolve; });
  let sends = 0;
  const url = await server(t, { META_APP_SECRET: 'secret', META_VERIFY_TOKEN: 'verify', META_PAGE_ACCESS_TOKEN: 'page' }, async (target, options) => {
    assert.match(target, /^https:\/\/graph\.facebook\.com\//);
    sends++;
    const body = JSON.parse(options.body);
    assert.equal(body.recipient.id, '123');
    assert.match(body.message.text, /9912 9016/);
    assert.equal(body.message.quick_replies, undefined);
    resolveSend();
    return Response.json({ message_id: 'reply' });
  });
  assert.equal((await (await fetch(`${url}/health`)).json()).messengerConfigured, true);
  assert.equal(await (await fetch(`${url}/webhook?hub.mode=subscribe&hub.verify_token=verify&hub.challenge=abc`)).text(), 'abc');
  assert.equal((await fetch(`${url}/webhook?hub.mode=subscribe&hub.verify_token=wrong`)).status, 403);
  const body = JSON.stringify({ object: 'page', entry: [{ messaging: [{ sender: { id: '123' }, message: { mid: 'one', text: 'Утас, холбоо…', quick_reply: { payload: 'Утас, холбоо барих' } } }] }] });
  const signature = `sha256=${createHmac('sha256', 'secret').update(body).digest('hex')}`;
  assert.equal((await fetch(`${url}/webhook`, { method: 'POST', body })).status, 403);
  for (let i = 0; i < 2; i++) assert.equal((await fetch(`${url}/webhook`, { method: 'POST', headers: { 'x-hub-signature-256': signature }, body })).status, 200);
  await Promise.race([sent, new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('No Messenger send')), 2000); timer.unref(); })]);
  assert.equal(sends, 1);
});
test('limits repeated public chat requests', async t => {
  const url = await server(t);
  for (let i = 0; i < 20; i++) assert.equal((await post(url, { message: 'hi' })).status, 200);
  assert.equal((await post(url, { message: 'hi' })).status, 429);
});

test('public shop endpoint exposes only supplied business data, not research internals', async t => {
  const url = await server(t);
  const store = await (await fetch(`${url}/api/store`)).json();
  assert.match(store.description, /Захиалгат үндэсний хувцас/);
  assert.equal(store.phone, '9912 9016');
  assert.equal(store.address, 'БЗД Зүүн 4 зам, ХАР ХОРУМ ПЛАЗА 3 давхарт 311 тоот');
  assert.deepEqual(store.products, []);
  assert.equal(store.provenance, undefined);
});

test('serves public privacy and data deletion instructions with actual contact and retention information', async t => {
  const url = await server(t);
  const privacy = await fetch(`${url}/privacy.html`);
  assert.equal(privacy.status, 200);
  const text = await privacy.text();
  assert.match(text, /9912 9016/);
  assert.match(text, /30 минут/);
  assert.match(text, /24 цаг/);
  const deletion = await fetch(`${url}/data-deletion.html`);
  assert.equal(deletion.status, 200);
  assert.match(await deletion.text(), /автомат устгалын товч биш/);
});
test('Node preview sends checkout to the protected Cloudflare service instead of presenting an unusable local form',async t=>{
 const url=await server(t);
 const response=await fetch(url+'/order?product=Test',{redirect:'manual'});assert.equal(response.status,302);assert.equal(response.headers.get('Location'),'https://chatbot-chimgee.anarbayr444.workers.dev/order?product=Test');
});
