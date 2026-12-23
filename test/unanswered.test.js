import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { recordUnanswered, purgeUnanswered, redact, unansweredEntry } from '../unanswered.js';

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_unanswered.sql', import.meta.url), 'utf8'));
  return { rows: () => db.prepare('SELECT * FROM unanswered ORDER BY first_at').all(), exec: sql => db.exec(sql),
    prepare: sql => ({ bind: (...values) => ({ run: async () => db.prepare(sql).run(...values) }) }) };
}
const chat = async (env, message, history) => {
  const pending = [];
  const response = await worker.fetch(new Request('https://example.test/api/chat', { method: 'POST', body: JSON.stringify({ message, history }) }),
    { CHAT_RATE_LIMITER: { limit: async () => ({ success: true }) }, ...env }, { waitUntil: promise => pending.push(promise) });
  await Promise.all(pending);
  return response;
};

test('Web chat saves an unanswered question once and counts repeats', async () => {
  const log = database();
  for (const message of ['zzqx blorf wibble', 'Zzqx  blorf wibble', 'utas hed wee']) assert.equal((await chat({ QUESTION_LOG: log }, message)).status, 200);
  const rows = log.rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].question, 'zzqx blorf wibble');
  assert.equal(rows[0].channel, 'web');
});
test('A broken or missing log never breaks the reply', async () => {
  assert.equal((await chat({}, 'zzqx blorf wibble')).status, 200);
  assert.equal((await chat({ QUESTION_LOG: { prepare() { throw new Error('down'); } } }, 'zzqx blorf wibble')).status, 200);
});
test('Personal details are hidden but prices and sizes stay', () => {
  assert.equal(redact('99112233 руу залга'), '[дугаар] руу залга');
  assert.equal(redact('+976 9911-2233 бат@mail.mn https://x.mn/a?b=1'), '[дугаар] [имэйл] [холбоос]');
  assert.equal(redact('99 11 22 33'), '[дугаар]');
  assert.equal(redact('УБ99112233'), '[дугаар]');
  assert.equal(redact('4000 1234 5678 9010'), '[дугаар]');
  assert.equal(redact('250,000 төгрөгөөс доош 250000 164 92 74 98'), '250,000 төгрөгөөс доош 250000 164 92 74 98');
  assert.equal(redact('а'.repeat(500)).length, 300);
});
test('Order details, urgent messages and answered questions are not saved', () => {
  const missed = { kind: 'fallback', reply: '' };
  assert.equal(unansweredEntry('Бат-Эрдэнэ', missed, [{ role: 'assistant', content: '', flow: { kind: 'order', step: 'name', data: {} } }], 'web'), null);
  for (const text of ['амиа хорлох', 'amia horlomoor baina', 'толгой өвдөөд байна', 'hodood uvduud baina']) assert.equal(unansweredEntry(text, missed, [], 'web'), null, text);
  assert.equal(unansweredEntry('утас', { kind: 'answer' }, [], 'web'), null);
  assert.equal(unansweredEntry('??? 1', missed, [], 'web'), null);
  assert.equal(unansweredEntry('энэ яах вэ', missed, [{ role: 'assistant', content: '', topicId: 'shop-6' }], 'web').context, 'shop-6');
});
test('A fixed question reopens when asked again, the list is capped and old rows are removed', async () => {
  const log = database(), env = { QUESTION_LOG: log }, missed = { kind: 'fallback' };
  await recordUnanswered(env, 'шинэ асуулт', missed, [], 'web');
  log.exec("UPDATE unanswered SET status='fixed'");
  await recordUnanswered(env, 'шинэ асуулт', missed, [], 'web');
  assert.equal(log.rows()[0].status, 'open');
  log.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1999) INSERT INTO unanswered SELECT 'k'||i,'q','fallback',NULL,'web',1,'2026-01-01','2026-01-01','open' FROM n");
  await recordUnanswered(env, 'өөр асуулт', missed, [], 'web');
  assert.equal(log.rows().length, 2000);
  await purgeUnanswered(env);
  assert.equal(log.rows().length, 1);
});
