import test from 'node:test';
import assert from 'node:assert/strict';
import { PagePostLibrary, postResult, answerWithPosts } from '../page-posts.js';
import { answer } from '../bot.js';
function storage() {
 const db = new Map();
 return { get: async k => db.get(k), put: async (k,v) => {db.set(k,v);}, delete: async k => db.delete(k), list: async ({prefix}) => new Map([...db].filter(([k])=>k.startsWith(prefix))) };
}
const env = { META_APP_SECRET: 'test-secret', META_PAGE_ACCESS_TOKEN: 'test-token' };
const post = { id: '123_1', message: 'Торгон дээл. Цэнхэр өнгө.\nҮнэ 250000₮.', created_time: '2026-11-30T10:00:00Z' };
test('dated Page text is grounded in the post and warns that price/stock must be checked', () => {
 const result = postResult('торгон дээл үнэ', [], [post]);
 assert.match(result.reply, /2026-11-30/); assert.doesNotMatch(result.reply, /250000/);
 assert.match(result.reply, /лавлаарай/); assert.equal(result.topicId, 'post:123_1');
 assert.equal(postResult('будаатай хоол', [], [post]), null);
 assert.match(postResult('хэмжээ нь', [{role:'assistant', topicId:result.topicId}], [post]).reply, /торгон|Торгон/);
});
test('sync uses authenticated bounded Graph requests, backfills older posts and refreshes edited/deleted posts', async () => {
 const db = storage(); const urls = [];
 const lib = new PagePostLibrary(db, env, '123', async (url,init) => {
   urls.push(String(url)); assert.equal(init.headers.Authorization, 'Bearer test-token');
   assert.ok(url.searchParams.get('appsecret_proof'));
   assert.equal(url.hostname, 'graph.facebook.com');
   if (url.searchParams.has('after')) return Response.json({ data: [{...post,id:'123_2',message:'Хүүхдийн дээл'}] });
   return Response.json({ data: [post], paging: {next:'https://evil.invalid/token', cursors:{after:'older'}} });
 });
 const status = await lib.sync(); assert.equal(status.state, 'ready'); assert.equal(status.historyComplete, true);
 assert.equal(status.textPostCount, 2); assert.equal(urls.length, 2); assert.ok(urls[1].includes('after=older'));
 const found = await (await lib.fetch(new Request('https://internal/posts-search', {method:'POST', body:JSON.stringify({message:'торгон дээл үнэ',history:[]})}))).json();
 assert.match(found.result.reply, /торгон|Торгон/);
 const meta = await db.get('posts:meta'); await db.put('posts:meta', {...meta, attemptAt: 0});
 lib.fetcher = async () => Response.json({data:[{...post,message:'Торгон дээл шинэ тайлбар'}]});
 await lib.sync(); assert.equal((await lib.status()).textPostCount,1); assert.equal(await db.get('post:123_2'),undefined);
 assert.match((await db.get('post:123_1')).message,/шинэ/);
});
test('permission failures expose only safe status and suppress cached post answers', async () => {
 const db = storage(); await db.put('post:123_1',post);
 const lib = new PagePostLibrary(db,env,'123',async()=>Response.json({error:{code:200,message:'secret-provider-body'}},{status:403}));
 const status = await lib.sync(); assert.equal(status.state,'permission_or_token_error'); assert.equal(status.metaCode,200);
 assert.doesNotMatch(JSON.stringify(status),/secret-provider|test-token|test-secret/);
 const response = await lib.fetch(new Request('https://internal/posts-search',{method:'POST',body:JSON.stringify({message:'торгон дээл'})}));
 assert.equal((await response.json()).result,null);
});
test('missing lookup cannot block normal answers or pretend an unread post was read', async () => {
 const env = {MESSAGE_SESSIONS:{idFromName:n=>n,get:()=>({fetch:async()=>{throw new Error('offline');}})}};
 const normal = answer('үнэ'); assert.deepEqual(await answerWithPosts('үнэ',[],normal,env),normal);
 const result = await answerWithPosts('шинэ пост',[],answer('шинэ пост'),env);
 assert.equal(result.kind,'post_unavailable'); assert.match(result.reply,/Зураг доторх/);
});
