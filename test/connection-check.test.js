import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { checkMetaConnection } from '../connection-check.js';

const env = { META_APP_SECRET: 'test-app-secret', META_PAGE_ACCESS_TOKEN: 'test-page-token' };
test('read-only check binds the token to the App Secret and verifies expected Page without exposing its ID', async () => {
  let calls = 0;
  const result = await checkMetaConnection(env, '123', async (url, init) => {
    calls++;
    assert.equal(url.pathname, '/v23.0/me');
    assert.equal(url.searchParams.get('fields'), 'id');
    assert.equal(url.searchParams.get('appsecret_proof'), createHmac('sha256', env.META_APP_SECRET).update(env.META_PAGE_ACCESS_TOKEN).digest('hex'));
    assert.equal(init.headers.Authorization, `Bearer ${env.META_PAGE_ACCESS_TOKEN}`);
    return Response.json({ id: '123', name: 'private test name' });
  });
  assert.deepEqual(result, { credentials: 'accepted', pageMatches: true, httpStatus: 200 });
  assert.equal(calls, 1);
});
test('wrong Page is identified without exposing unrelated account identity', async () => {
  assert.deepEqual(await checkMetaConnection(env, '123', async () => Response.json({ id: 'other-person-private-id' })), { credentials: 'accepted', pageMatches: false, httpStatus: 200 });
});
test('provider rejection, network failure and missing secrets are safe and distinct', async () => {
  const rejected = await checkMetaConnection(env, '123', async () => Response.json({ error: { code: 190, error_subcode: 463, message: 'private provider text with a token' } }, { status: 400 }));
  assert.deepEqual(rejected, { credentials: 'rejected', pageMatches: null, httpStatus: 400, metaCode: 190, metaSubcode: 463 });
  assert.deepEqual(await checkMetaConnection(env, '123', async () => { throw new Error('private error'); }), { credentials: 'network_error', pageMatches: null });
  assert.deepEqual(await checkMetaConnection({}, '123', async () => { throw new Error('should not call'); }), { credentials: 'missing', pageMatches: null });
});
