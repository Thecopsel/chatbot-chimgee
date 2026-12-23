import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import worker, { MessengerSession } from '../worker.js';
import { commentFrom, publicCommentReply, skippedChange } from '../comments.js';
import { checkCommentAccess } from '../connection-check.js';
import { PagePostLibrary } from '../page-posts.js';
import { answer } from '../bot.js';

const PAGE = '100228752830527';
const POST = `${PAGE}_900`;
const config = { META_VERIFY_TOKEN: 'verify', META_APP_SECRET: 'secret', META_PAGE_ACCESS_TOKEN: 'page-token' };
const change = (message, extra = {}) => ({ field: 'feed', value: { item: 'comment', verb: 'add', comment_id: '900_1', post_id: POST, parent_id: POST, from: { id: '555', name: 'Customer' }, message, created_time: Math.floor(Date.now() / 1000), ...extra } });
const reply = (message, options = {}) => publicCommentReply({ message, nested: false, ...options }, async text => options.result || answer(text, []), options.codes || []);
const product = { kind: 'website', topicId: 'product:WD1', detailOffered: true, reply: 'WD1 · Эмэгтэй дээл\nҮнэ: 380000 ₮\nhttps://example.test/products/WD1\nДэлгэрэнгүй мэдээлэл авах уу?' };

function storage() {
  const data = new Map();
  let alarm = null;
  const db = {
    get: async key => structuredClone(data.get(key)),
    put: async (key, value) => { data.set(key, structuredClone(value)); },
    delete: async key => data.delete(key),
    list: async ({ prefix, limit = Infinity }) => new Map([...data].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)])),
    transaction: async fn => fn(db), getAlarm: async () => alarm, setAlarm: async time => { alarm = time; }
  };
  return db;
}
function session(db, fetcher) { return new MessengerSession({ storage: db }, config, fetcher); }
const enqueue = (target, comment) => target.fetch(new Request('https://internal/comment-enqueue', { method: 'POST', body: JSON.stringify(comment) }));
const status = async target => (await target.fetch(new Request('https://internal/comments-status'))).json();
const comment = (id, message = 'хаяг хаана вэ', author = '555') => ({ id, postId: POST, author, message, nested: false });

test('only new customer comments on this Page are accepted', () => {
  assert.deepEqual(commentFrom(change('үнэ хэд вэ'), PAGE, PAGE), { id: '900_1', postId: POST, author: '555', message: 'үнэ хэд вэ', nested: false });
  assert.equal(commentFrom(change('үнэ', { parent_id: '900_7' }), PAGE, PAGE).nested, true);
  const rejected = [
    change('үнэ', { from: { id: PAGE } }), // the bot's own reply must never start a loop
    change('үнэ', { from: undefined }),
    change('үнэ', { verb: 'edited' }), change('үнэ', { verb: 'remove' }), change('үнэ', { item: 'reaction' }),
    change(''), change(undefined), change('үнэ', { comment_id: '../me' }),
    change('үнэ', { created_time: Math.floor(Date.now() / 1000) - 2 * 86400 }),
    { ...change('үнэ'), field: 'mention' }, null
  ];
  for (const item of rejected) assert.equal(commentFrom(item, PAGE, PAGE), null);
  assert.equal(commentFrom(change('үнэ'), 'another-page', PAGE), null);
});

test('a skipped Page event is explained without IDs, names or text', async t => {
  const reason = (...args) => skippedChange(change(...args), PAGE, PAGE);
  assert.equal(reason('үнэ'), null);
  assert.deepEqual(reason('үнэ', { from: undefined }), { reason: 'no_author', item: 'comment', verb: 'add' });
  assert.equal(reason('үнэ', { from: { id: PAGE } }).reason, 'own_page');
  assert.equal(reason('үнэ', { created_time: 1 }).reason, 'too_old');
  assert.equal(reason(undefined).reason, 'no_text');
  assert.equal(reason('x'.repeat(1001)).reason, 'too_long');
  assert.equal(reason('үнэ', { comment_id: '../me' }).reason, 'bad_id');
  assert.deepEqual(reason(undefined, { item: 'reaction' }), { reason: 'not_new_comment', item: 'reaction', verb: 'add' });
  assert.deepEqual(reason('үнэ', { item: 'Болд 99112233', verb: { a: 1 } }), { reason: 'not_new_comment', item: 'other', verb: 'other' });
  assert.equal(skippedChange(change('үнэ'), 'another-page', PAGE).reason, 'other_page');
  assert.equal(skippedChange(null, PAGE, PAGE).reason, 'not_feed');

  const lines = [];
  t.mock.method(console, 'info', line => lines.push(line));
  const raw = JSON.stringify({ object: 'page', entry: [{ id: PAGE, changes: [change('нууц үг', { from: undefined })] }] });
  await worker.fetch(new Request('https://example.test/webhook', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', config.META_APP_SECRET).update(raw).digest('hex')}` } }), { ...config, MESSAGE_SESSIONS: {} });
  const line = lines.find(text => text.includes('comment_skipped'));
  assert.match(line, /no_author/);
  assert.doesNotMatch(line, /нууц|900/);
});

test('shop facts are answered in public', async () => {
  for (const text of ['хаяг хаана вэ', 'hayag haana we']) assert.match(await reply(text), /ХАР ХОРУМ ПЛАЗА/);
  assert.match(await reply('утас'), /9912 9016/);
  assert.match(await reply('яаж захиалах вэ'), /chimegee\.mn\/\?view=order/);
});

test('a price question uses the product code in the comment or the only code in the post', async () => {
  const asked = [];
  const lookup = async text => { asked.push(text); return text.includes('WD1') ? product : answer(text, []); };
  const text = await publicCommentReply({ message: 'үнэ хэд вэ', nested: false }, lookup, ['WD1']);
  assert.equal(asked.at(-1), 'WD1 үнэ хэд вэ');
  assert.match(text, /380000 ₮/);
  assert.doesNotMatch(text, /авах уу/);
  assert.match(await reply('WD1', { result: product }), /380000 ₮/);
});

test('an unknown product or a question that needs details moves to Messenger without asking for them in public', async () => {
  for (const text of ['үнэ хэд вэ', 'une', 'hed we', 'L размер бий юу', 'ямар өнгөтэй вэ?', 'ямар материал вэ', 'хүүхдийн дээл бий юу']) {
    const value = await reply(text);
    assert.match(value, /m\.me\/100228752830527/, text);
    assert.doesNotMatch(value, /хэлээрэй|цээж|дүүрэг|шошгыг|наснаас/, text);
  }
  assert.match(await reply('үнэ хэд вэ', { codes: ['WD1', 'WD2'] }), /m\.me/);
});

test('compliments, tags, complaints, private order matters and unknown questions stay silent', async () => {
  for (const text of ['гоё байна', 'маш гоё дээл байна', '🔥🔥', 'баярлалаа', 'Болд Сараа', 'hi', 'Цэс', '1', 'захиалга маань ирээгүй', 'мөнгөө буцааж авмаар байна', 'луйварчид', 'муу чанартай үнэ нь өндөр', '99112233 үнэ хэд вэ', 'жирэмсэн хүнд болох уу', 'би хямдхан зээл өгнө', 'захиалсан дээл хэзээ ирэх вэ'])
    assert.equal(await reply(text), null, text);
});

test('replies between customers are answered only for shop facts and products', async () => {
  assert.equal(await reply('чи ямар размер өмсдөг вэ', { nested: true }), null);
  assert.match(await reply('хаяг хаана вэ', { nested: true }), /ХАР ХОРУМ/);
});

test('the webhook queues comments and messages, and asks Meta to retry when the queue is down', async () => {
  const queued = [];
  let ok = true;
  const env = { ...config, MESSAGE_SESSIONS: { idFromName: name => name, get: id => ({ fetch: async (url, init) => { queued.push([id, new URL(url).pathname, JSON.parse(init.body)]); return new Response('{}', { status: ok ? 200 : 429 }); } }) } };
  const post = () => {
    const raw = JSON.stringify({ object: 'page', entry: [{ id: PAGE, changes: [change('үнэ хэд вэ'), change('x', { from: { id: PAGE } })] }] });
    return worker.fetch(new Request('https://example.test/webhook', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', config.META_APP_SECRET).update(raw).digest('hex')}` } }), env);
  };
  const body = await (await post()).json();
  assert.equal(body.acceptedEvents, 1);
  assert.equal(body.ignoredEvents, 1);
  assert.deepEqual(queued[0].slice(0, 2), ['comment-replies', '/comment-enqueue']);
  ok = false;
  assert.equal((await post()).status, 503);
});

test('a queued comment gets one public reply even if Meta delivers it twice', async () => {
  const sent = [];
  const target = session(storage(), async (url, init) => { sent.push([String(url), init]); return Response.json({ id: 'reply' }); });
  await enqueue(target, comment('900_1')); await target.alarm();
  await enqueue(target, comment('900_1')); await target.alarm();
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 'https://graph.facebook.com/v23.0/900_1/comments');
  assert.equal(sent[0][1].headers.Authorization, 'Bearer page-token');
  assert.match(JSON.parse(sent[0][1].body).message, /ХАР ХОРУМ/);
  const state = await status(target);
  assert.equal(state.queued, 0);
  assert.equal(state.replied, 1);
  assert.doesNotMatch(JSON.stringify(state), /555|хаяг|900_1/);
});

test('temporary Meta errors retry; refusals and unclear network results do not', async t => {
  let now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const run = async first => {
    let calls = 0;
    const target = session(storage(), async () => { calls++; return calls === 1 ? first() : Response.json({ id: 'ok' }); });
    await enqueue(target, comment('900_1')); await target.alarm();
    now += 3600000; await target.alarm();
    return { calls, state: await status(target) };
  };
  assert.equal((await run(() => new Response('', { status: 503 }))).calls, 2);
  const refused = await run(() => Response.json({ error: { code: 200, message: 'private provider text' } }, { status: 403 }));
  assert.equal(refused.calls, 1);
  assert.equal(refused.state.lastFailure.metaCode, 200);
  assert.doesNotMatch(JSON.stringify(refused.state), /private provider/);
  // The reply may already be visible, so sending again could post it twice.
  assert.equal((await run(() => { throw new Error('timeout'); })).calls, 1);
});

test('a Meta block is explained and stops further public replies until a longer and longer pause ends', async t => {
  let now = 1800000000000, blocked = true, calls = 0;
  t.mock.method(Date, 'now', () => now);
  const lines = [];
  t.mock.method(console, 'warn', line => lines.push(line));
  const target = session(storage(), async () => {
    calls++;
    return blocked ? Response.json({ error: { code: 368, error_subcode: 1404078, message: 'private 900_1', error_user_title: 'Confirm 99112233 at https://example.test/x now' } }, { status: 400 }) : Response.json({ id: 'ok' });
  });
  let id = 0;
  const ask = async () => { id++; await enqueue(target, comment(`900_${id}`, 'хаяг хаана вэ', String(id))); await target.alarm(); return status(target); };
  const hour = 3600000;
  let state = await ask();
  assert.deepEqual(state.lastFailure, { httpStatus: 400, metaCode: 368, metaSubcode: 1404078, hasLink: false });
  assert.equal(state.pausedUntil, new Date(now + hour).toISOString());
  const line = lines.find(text => text.includes('reply_failed'));
  assert.match(line, /Confirm # at # now/);
  assert.doesNotMatch(line, /private|99112233|example/);
  state = await ask();
  assert.equal(calls, 1);
  assert.equal(state.paused, 1);
  assert.equal(state.queued, 0);
  now += hour + 1; await ask();
  assert.equal(calls, 2);
  now += hour + 1; await ask(); // second pause lasts two hours
  assert.equal(calls, 2);
  now += hour; blocked = false; state = await ask();
  assert.equal(calls, 3);
  assert.equal(state.replied, 1);
  assert.equal(state.pausedUntil, undefined);
  state = await ask();
  assert.equal(state.replied, 2);
});

test('one person gets at most three replies per post a day and the Page at most thirty an hour', async () => {
  let sent = 0;
  const target = session(storage(), async () => { sent++; return Response.json({ id: 'ok' }); });
  for (let i = 0; i < 6; i++) { await enqueue(target, comment(`900_${i}`)); await target.alarm(); }
  assert.equal(sent, 3);
  for (let i = 10; i < 50; i++) { await enqueue(target, comment(`900_${i}`, 'хаяг хаана вэ', String(i))); await target.alarm(); }
  assert.equal(sent, 30);
});

test('stored comment data is removed after a day', async t => {
  let now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const db = storage();
  const target = session(db, async () => Response.json({ id: 'ok' }));
  await enqueue(target, comment('900_1')); await target.alarm();
  now += 86400001; await target.alarm();
  assert.equal((await db.list({ prefix: 'comment:' })).size, 0);
});

test('the post library returns the product codes of one post', async () => {
  const db = storage();
  await db.put(`post:${POST}`, { id: POST, message: 'Шинэ дээл WD1' });
  const library = new PagePostLibrary(db, config, PAGE);
  const codes = async postId => (await (await library.fetch(new Request('https://internal/posts-codes', { method: 'POST', body: JSON.stringify({ postId }) }))).json()).codes;
  assert.deepEqual(await codes(POST), ['WD1']);
  assert.deepEqual(await codes('1_2'), []);
});

test('the connection check reports what comment replies still need, without identities', async () => {
  const check = (scopes, fields) => checkCommentAccess(config, PAGE, async url => url.pathname.endsWith('/debug_token')
    ? Response.json({ data: { scopes, user_id: 'private-user' } })
    : Response.json({ data: [{ id: 'other-app', subscribed_fields: ['feed'] }, { id: '1149248517685222', subscribed_fields: fields }] }));
  assert.deepEqual(await check(['pages_messaging', 'pages_read_engagement'], ['messages']), { feedSubscribed: false, missingPermissions: ['pages_manage_engagement', 'pages_read_user_content', 'pages_manage_metadata'] });
  assert.deepEqual(await check(['pages_manage_engagement', 'pages_read_user_content', 'pages_read_engagement', 'pages_manage_metadata'], ['messages', 'feed']), { feedSubscribed: true, missingPermissions: [] });
  assert.deepEqual(await checkCommentAccess(config, PAGE, async () => { throw new Error('offline'); }), { feedSubscribed: null, missingPermissions: null });
});
