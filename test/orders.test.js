import test from 'node:test';
import assert from 'node:assert/strict';
import {OrderStore,handleOrderApi,hashValue} from '../orders.js';
function storage(){const db=new Map();let alarm=null;return {get:async k=>db.get(k),put:async(k,v)=>db.set(k,structuredClone(v)),delete:async key=>{for(const k of [].concat(key))db.delete(k);},list:async({prefix,reverse,limit=1000})=>new Map([...db].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>reverse?b.localeCompare(a):a.localeCompare(b)).slice(0,limit)),transaction:async fn=>fn(storageProxy),setAlarm:async value=>{alarm=value;},getAlarm:async()=>alarm,db};var storageProxy;}
function makeStorage(){const s=storage();s.transaction=async fn=>fn(s);return s;}
const payload=()=>({name:'Тест',phone:'99112233',product:'Хүннү дээл',variant:'хөх, цээж 88см',quantity:1,delivery:'pickup',area:'',note:'',consent:true,idempotencyKey:crypto.randomUUID(),receiptToken:'a'.repeat(64)});
const cookies=response=>response.headers.get('Set-Cookie')?.split(';')[0];
async function setup(){const db=makeStorage(),store=new OrderStore(db),admin='local-test-only-merchant-key';const env={META_APP_SECRET:'test-only-session-secret',ORDER_ADMIN_KEY_HASH:await hashValue(admin),CHAT_RATE_LIMITER:{limit:async()=>({success:true})},MESSAGE_SESSIONS:{idFromName:n=>n,get:()=>({fetch:(url,init)=>store.fetch(new Request(url,init))})}};return {db,store,env,admin};}
function req(path,{method='GET',body,cookie,receipt,origin='https://shop.test'}={}){return new Request('https://shop.test'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(receipt?{'X-Order-Receipt':receipt}:{}),...(method==='POST'?{'Content-Type':'application/json',Origin:origin}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
test('customer requests are private, idempotent, validated and cannot be marked confirmed by the customer',async()=>{
 const {env,db}=await setup();const customer=cookies(await handleOrderApi(req('/api/orders/session'),env));assert.ok(customer);
 const input=payload();const create=await handleOrderApi(req('/api/orders',{method:'POST',body:input,cookie:customer}),env);assert.equal(create.status,201);const {order}=await create.json();assert.equal(order.status,'pending_review');assert.equal(order.quotePrice,null);assert.equal(order.customerId,undefined);assert.equal(order.receiptHash,undefined);
 const duplicate=await handleOrderApi(req('/api/orders',{method:'POST',body:input,cookie:customer}),env);assert.equal(duplicate.status,200);assert.equal((await duplicate.json()).order.reference,order.reference);assert.equal((await db.list({prefix:'store:order:'})).size,1);
 const other=cookies(await handleOrderApi(req('/api/orders/session'),env));assert.equal((await(await handleOrderApi(req('/api/orders',{cookie:other}),env)).json()).orders.length,0);
 assert.equal((await handleOrderApi(req('/api/orders/'+order.reference,{cookie:other}),env)).status,404);
 assert.equal((await handleOrderApi(req('/api/orders/'+order.reference,{cookie:other,receipt:input.receiptToken}),env)).status,200);
 assert.equal((await handleOrderApi(req('/api/orders/'+order.reference,{method:'POST',body:{status:'confirmed'},cookie:customer}),env)).status,404);
 assert.equal((await handleOrderApi(req('/api/orders',{method:'POST',body:input,cookie:customer,origin:'https://evil.test'}),env)).status,403);
 assert.equal((await handleOrderApi(req('/api/orders',{method:'POST',body:{...payload(),phone:'123'},cookie:customer}),env)).status,400);
 assert.equal((await handleOrderApi(req('/api/orders',{method:'POST',body:{...payload(),consent:false},cookie:customer}),env)).status,400);
});
test('only an authenticated merchant can see all requests, update the real status and delete private records',async()=>{
 const {env,admin,db}=await setup();const customer=cookies(await handleOrderApi(req('/api/orders/session'),env));const {order}=await(await handleOrderApi(req('/api/orders',{method:'POST',body:payload(),cookie:customer}),env)).json();
 assert.equal((await handleOrderApi(req('/api/staff/orders'),env)).status,401);
 assert.equal((await handleOrderApi(req('/api/staff/orders/login',{method:'POST',body:{key:'wrong'}}),env)).status,401);
 const login=await handleOrderApi(req('/api/staff/orders/login',{method:'POST',body:{key:admin}}),env);assert.equal(login.status,200);assert.match(login.headers.get('Set-Cookie'),/HttpOnly; SameSite=Strict; Secure/);const staff=cookies(login);
 assert.equal((await(await handleOrderApi(req('/api/staff/orders',{cookie:staff}),env)).json()).orders.length,1);
 assert.equal((await handleOrderApi(req('/api/staff/orders/'+order.reference,{cookie:staff}),env)).status,200);
 const update=await handleOrderApi(req('/api/staff/orders/'+order.reference,{method:'POST',cookie:staff,body:{status:'confirmed',quotePrice:250000,statusNote:'Маргааш хэмжээсээ баталгаажуулна.'}}),env);assert.equal(update.status,200);
 const visible=(await(await handleOrderApi(req('/api/orders/'+order.reference,{cookie:customer}),env)).json()).order;assert.equal(visible.status,'confirmed');assert.equal(visible.quotePrice,250000);assert.equal(visible.history.length,2);
 assert.equal((await handleOrderApi(req('/api/staff/orders/'+order.reference,{method:'POST',cookie:staff,body:{action:'delete'}}),env)).status,200);assert.equal((await db.list({prefix:'store:order:'})).size,0);assert.equal((await handleOrderApi(req('/api/orders/'+order.reference,{cookie:customer}),env)).status,404);
});
test('missing secrets fail closed, forged cookies fail and expired records are purged with their indexes',async()=>{
 assert.equal((await handleOrderApi(req('/api/orders'),{})).status,503);
 const {env,db,store}=await setup();assert.equal((await handleOrderApi(req('/api/staff/orders',{cookie:'cf_order_staff=forged'}),env)).status,401);
 const customer=cookies(await handleOrderApi(req('/api/orders/session'),env));const input=payload();await handleOrderApi(req('/api/orders',{method:'POST',body:input,cookie:customer}),env);
 const records=await db.list({prefix:'store:order:'});const [key,record]=[...records][0];await db.put(key,{...record,expires:1});await store.alarm();assert.equal((await db.list({prefix:'store:order:'})).size,0);assert.equal((await db.list({prefix:'store:ref:'})).size,0);assert.equal((await db.list({prefix:'store:customer:'})).size,0);
});
test('new requests preserve the earlier cleanup alarm instead of postponing expiry forever',async t=>{
 let now=1800000000000;t.mock.method(Date,'now',()=>now);const {env,db}=await setup();const customer=cookies(await handleOrderApi(req('/api/orders/session'),env));
 await handleOrderApi(req('/api/orders',{method:'POST',body:payload(),cookie:customer}),env);const original=await db.getAlarm();now+=12*3600000;
 await handleOrderApi(req('/api/orders',{method:'POST',body:payload(),cookie:customer}),env);assert.equal(await db.getAlarm(),original);
});
