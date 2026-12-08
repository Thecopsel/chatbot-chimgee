import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPageAccess} from '../page-access-check.js';
import {handleOrderApi,hashValue} from '../orders.js';
const env={META_APP_SECRET:'test-app',META_PAGE_ACCESS_TOKEN:'test-page'};
test('private access audit uses GET metadata only, never exposes private IDs or requests text',async()=>{
 const paths=[];const result=await checkPageAccess(env,'123','456',async(url,init)=>{
  assert.equal(init.method,undefined);assert.equal(init.headers.Authorization,'Bearer test-page');assert.ok(url.searchParams.get('appsecret_proof'));assert.doesNotMatch(url.searchParams.get('fields'),/message|participants|attachments/);paths.push(url.pathname);
  if(url.pathname.endsWith('/conversations'))return Response.json({data:[{id:'private-conversation-id'}]});
  if(url.pathname.endsWith('/messages'))return Response.json({data:[{id:'private-message-id',message:'must never expose this customer text'}]});
  if(url.pathname.endsWith('/me'))return Response.json({id:'123',name:'Public store',link:'https://facebook.com/public'});
  if(url.pathname.endsWith('/456'))return Response.json({id:'456',name:'Other public Page'});
  return Response.json({phone:'99129016',about:'Public Page about'});
 });
 assert.equal(result.privateAccess.messageMetadata.state,'available');assert.equal(result.requestedProfile.matchesConnectedPage,false);assert.equal(result.privateMessageTextRead,false);
 assert.doesNotMatch(JSON.stringify(result),/private-conversation-id|private-message-id|must never expose this customer text|test-app|test-page/);assert.ok(paths.some(p=>p.endsWith('/messages')));
});
test('permission refusal and invalid identity stay explicit and do not claim private access',async()=>{
 let calls=0;const result=await checkPageAccess(env,'123','456',async url=>{calls++;return url.pathname.endsWith('/me')?Response.json({id:'123'}):Response.json({error:{code:200,message:'do not expose provider text'}},{status:403});});
 assert.equal(result.privateAccess.conversationList.state,'rejected');assert.equal(result.privateAccess.messageMetadata.state,'not_checked');assert.doesNotMatch(JSON.stringify(result),/provider text/);assert.equal(calls,5);
});
test('the private-access check is behind existing staff authentication',async()=>{
 const result=await handleOrderApi(new Request('https://example.test/api/staff/orders/messenger-check'),{...env,ORDER_ADMIN_KEY_HASH:await hashValue('test'),CHAT_RATE_LIMITER:{limit:async()=>({success:true})},MESSAGE_SESSIONS:{get:()=>{throw new Error('must not call without authentication');}}});assert.equal(result.status,401);
});
