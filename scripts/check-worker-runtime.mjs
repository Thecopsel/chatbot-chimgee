import { Miniflare, convertV4MiniflareOptions, Log, LogLevel } from 'miniflare';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

const sent = [];
const mf = new Miniflare(convertV4MiniflareOptions({
  log: new Log(LogLevel.WARN), cf: false,
  name: 'chimeg-worker-test', modules: true, scriptPath: 'dist/worker/worker-entry.js',
  compatibilityDate: '2026-11-30',
  bindings: { META_VERIFY_TOKEN: 'local-test-verify', META_APP_SECRET: 'local-test-secret', META_PAGE_ACCESS_TOKEN: 'local-test-page' },
  durableObjects: { MESSAGE_SESSIONS: { className: 'MessengerSession', useSQLite: true } },
  ratelimits: { CHAT_RATE_LIMITER: { namespace_id: '1001', simple: { limit: 20, period: 60 } } },
  assets: { directory: './public', binding: 'ASSETS', run_worker_first: true, routerConfig: { has_user_worker: true } },
  outboundService: async request => {
    assert.equal(new URL(request.url).hostname, 'graph.facebook.com');
    if (request.method === 'GET') {
      if (new URL(request.url).pathname.endsWith('/posts')) {
        assert.equal(request.headers.get('Authorization'), 'Bearer local-test-page');
        return Response.json({ data: [{ id: '100228752830527_777', message: 'Тестийн торгон дээл 250000₮. Цэнхэр өнгө.', created_time: '2026-11-30T10:00:00Z' }] });
      }
      assert.equal(new URL(request.url).pathname, '/v23.0/me');
      assert.ok(new URL(request.url).searchParams.get('appsecret_proof'));
      return Response.json({ id: '100228752830527' });
    }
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
async function incoming(mid, text) {
  const raw = JSON.stringify({ object: 'page', entry: [{ id: 'page-1', messaging: [{ sender: { id: '123' }, message: { mid, text } }] }] });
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
  const namespace = await mf.getDurableObjectNamespace('MESSAGE_SESSIONS');
  const library = namespace.get(namespace.idFromName('page-post-library'));
  const sync = await (await library.fetch('https://internal/posts-sync', { method: 'POST' })).json();
  assert.equal(sync.state, 'ready'); assert.equal(sync.textPostCount, 1);
  const postsStatus = await (await mf.dispatchFetch('https://example.test/posts-status')).json();
  assert.equal(postsStatus.imagesRead, false); assert.equal(postsStatus.historyComplete, true);
  const postChat = await mf.dispatchFetch('https://example.test/api/chat', { method: 'POST', body: JSON.stringify({ message: 'торгон дээл үнэ' }) });
  const postReply = await postChat.json();
  assert.equal(postReply.kind, 'page_post'); assert.match(postReply.reply, /250000₮/); assert.match(postReply.reply, /баталгаажуулаарай/);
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
  const challenge = await mf.dispatchFetch('https://example.test/webhook?hub.mode=subscribe&hub.verify_token=local-test-verify&hub.challenge=real-runtime-test');
  assert.equal(challenge.status, 200);
  assert.equal(await challenge.text(), 'real-runtime-test');
  const chat = await mf.dispatchFetch('https://example.test/api/chat', { method: 'POST', body: JSON.stringify({ message: 'utas hed wee' }) });
  assert.equal(chat.status, 200);
  assert.match((await chat.json()).reply, /9912 9016/);
  await incoming('menu', 'Цэс');
  await waitForCount(1);
  assert.match(sent[0].message.text, /Chimeg Fashion/);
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
  for (let i = 2; i < 20; i++) {
    const response = await mf.dispatchFetch('https://example.test/api/chat', { method: 'POST', body: JSON.stringify({ message: 'hi' }) });
    assert.equal(response.status, 200);
  }
  const limited = await mf.dispatchFetch('https://example.test/api/chat', { method: 'POST', body: JSON.stringify({ message: 'hi' }) });
  assert.equal(limited.status, 429);
  console.log('Actual workerd checks passed: bundled assets, 80 active shop topics, challenge, HMAC, SQLite Durable Object enqueue/alarm delivery, numeric history, deduplication, native rate limit, Page text sync and grounded post retrieval. Meta delivery/posts mocked; no public deployment.');
} finally { await mf.dispose(); }
