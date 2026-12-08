import {checkPageAccess} from './page-access-check.js';
import storeConfig from './data/store.json' with {type:'json'};
// Public request form + private customer receipts + authenticated merchant operations.
// This service records requests, never charges money or invents confirmed stock/prices.
const TTL = 90 * 24 * 60 * 60 * 1000;
const states = ['pending_review','confirmed','preparing','ready','shipped','completed','cancelled'];
const encoder = new TextEncoder();
const json = (status, value, cookie) => new Response(JSON.stringify(value), {status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(cookie?{'Set-Cookie':cookie}:{})}});
const hex = bytes => [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('');
export const hashValue = async value => hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
function randomId(){return crypto.randomUUID().replaceAll('-','');}
const base64 = text => btoa(text).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const unbase64 = text => atob(text.replaceAll('-','+').replaceAll('_','/'));
async function macKey(secret){return crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
async function sessionToken(role,id,secret){const data=base64(JSON.stringify({role,id,exp:Date.now()+(role==='staff'?8*3600000:TTL)}));return data+'.'+hex(await crypto.subtle.sign('HMAC',await macKey(secret),encoder.encode(data)));}
async function session(request,role,secret){
 if(!secret)return null;
 const name=role==='staff'?'cf_order_staff':'cf_order_customer';
 const token=request.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);
 if(!token || token.length>600)return null;
 const [data,signature]=token.split('.');if(!data || !/^[a-f0-9]{64}$/.test(signature||''))return null;
 try{
  const valid=await crypto.subtle.verify('HMAC',await macKey(secret),Uint8Array.from(signature.match(/../g),x=>parseInt(x,16)),encoder.encode(data));
  if(!valid)return null;const payload=JSON.parse(unbase64(data));
  return payload.role===role && typeof payload.id==='string' && /^[a-f0-9]{32}$/.test(payload.id) && Number.isFinite(payload.exp) && payload.exp>Date.now()?payload:null;
 }catch{return null;}
}
function cookie(role,token,url,remove=false){return `${role==='staff'?'cf_order_staff':'cf_order_customer'}=${token}; Path=/; HttpOnly; SameSite=${role==='staff'?'Strict':'Lax'}${url.protocol==='https:'?'; Secure':''}; Max-Age=${remove?0:role==='staff'?28800:Math.floor(TTL/1000)}`;}
async function bodyJson(request){
 if(!request.headers.get('Content-Type')?.includes('application/json'))throw new Error('json_required');
 const reader=request.body?.getReader();if(!reader)throw new Error('missing_body');let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12000){await reader.cancel();throw new Error('large_body');}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
export function validateOrder(input){
 const text=(key,max,required=true)=>{const value=typeof input?.[key]==='string'?input[key].trim():'';if((required&&!value)||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw new Error('invalid_'+key);return value;};
 const name=text('name',80),product=text('product',160),variant=text('variant',120),phone=text('phone',30).replace(/\D/g,'').replace(/^976(?=\d{8}$)/,'');
 if(!/^[5-9]\d{7}$/.test(phone))throw new Error('invalid_phone');
 if(!Number.isInteger(input.quantity)||input.quantity<1||input.quantity>1000)throw new Error('invalid_quantity');
 if(!['pickup','delivery'].includes(input.delivery))throw new Error('invalid_delivery');
 const area=text('area',200,input.delivery==='delivery'),note=text('note',500,false);
 if(input.consent!==true)throw new Error('consent_required');
 if(!/^[a-f0-9-]{16,80}$/i.test(input.idempotencyKey||'')||!/^[a-f0-9]{48,128}$/i.test(input.receiptToken||''))throw new Error('invalid_request_key');
 return {name,product,variant,phone,quantity:input.quantity,delivery:input.delivery,area:input.delivery==='delivery'?area:'',note};
}
function publicOrder(record){const {customerId,receiptHash,idempotencyKey,expires,...safe}=record;return safe;}
export class OrderStore {
 constructor(storage){this.storage=storage;}
 async fetch(request){
  const {action,scope,...body}=await request.json();
  if(action==='create'){
   let data;try{data=validateOrder(body.input);}catch{return json(400,{error:'Мэдээллээ шалгаж, нэр, утас, загвар, тоо ширхгийг зөв бөглөөрэй.'});}
   const idem='store:idem:'+scope+':'+body.input.idempotencyKey;
   const receiptHash=await hashValue(body.input.receiptToken);
   const result=await this.storage.transaction(async txn=>{
    const existingKey=await txn.get(idem);
    if(existingKey){const existing=await txn.get(existingKey);if(existing)return {record:existing,duplicate:true};}
    const dailyKey='store:daily:'+scope+':'+new Date().toISOString().slice(0,10);
    const count=await txn.get(dailyKey)||0;if(count>=10)return {limited:true};
    const ref='CF-'+randomId().slice(0,12).toUpperCase(),now=Date.now(),key=`store:order:${String(now)}:${ref}`;
    const record={reference:ref,customerId:scope,receiptHash,idempotencyKey:body.input.idempotencyKey,data,status:'pending_review',quotePrice:null,statusNote:'',createdAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString(),expires:now+TTL,history:[{status:'pending_review',at:new Date(now).toISOString()}]};
    await txn.put(key,record);await txn.put('store:ref:'+ref,key);await txn.put('store:customer:'+scope+':'+String(now)+':'+ref,key);await txn.put(idem,key);await txn.put(dailyKey,count+1);await txn.put('store:initialized',true);
    return {record};
   });
   if(result.limited)return json(429,{error:'Өнөөдрийн хүсэлтийн хязгаарт хүрлээ. 9912 9016-д холбогдоорой.'});
   const nextAlarm=Date.now()+24*3600000;
   const currentAlarm=await this.storage.getAlarm();
   if(currentAlarm===null || currentAlarm>nextAlarm)await this.storage.setAlarm(nextAlarm);
   return json(result.duplicate?200:201,{order:publicOrder(result.record),duplicate:result.duplicate===true});
  }
  if(action==='list'){
   const records=await this.storage.list({prefix:body.staff?'store:order:':'store:customer:'+scope+':',reverse:true,limit:body.staff?100:30});
   const orders=[];
   for(const value of records.values()){const record=body.staff?value:await this.storage.get(value);if(record && record.expires>Date.now())orders.push(publicOrder(record));}
   return json(200,{orders:orders.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});
  }
  const key=typeof body.reference==='string' && /^CF-[A-F0-9]{12}$/.test(body.reference)?await this.storage.get('store:ref:'+body.reference):null;
  const record=key?await this.storage.get(key):null;
  if(!record || record.expires<=Date.now())return json(404,{error:'Хүсэлт олдсонгүй. Өөрийн баримтын холбоосоор нэвтэрнэ үү.'});
  if(action==='read'){
   const valid=body.staff===true || record.customerId===scope || typeof body.receiptToken==='string' && /^[a-f0-9]{48,128}$/i.test(body.receiptToken) && await hashValue(body.receiptToken)===record.receiptHash;
   return valid?json(200,{order:publicOrder(record)}):json(404,{error:'Хүсэлт олдсонгүй. Өөрийн баримтын холбоосоор нэвтэрнэ үү.'});
  }
  if(action==='update' && body.staff){
   if(!states.includes(body.status)||typeof body.statusNote!=='string'||body.statusNote.length>500||body.quotePrice!==null&&(!Number.isInteger(body.quotePrice)||body.quotePrice<0||body.quotePrice>1000000000))return json(400,{error:'Төлөв, үнийн мэдээллээ шалгаарай.'});
   const updated=await this.storage.transaction(async txn=>{
    const latest=await txn.get(key);if(!latest)return null;
    latest.status=body.status;latest.statusNote=body.statusNote.trim();latest.quotePrice=body.quotePrice;latest.updatedAt=new Date().toISOString();latest.history=[...latest.history,{status:body.status,at:latest.updatedAt}].slice(-50);await txn.put(key,latest);return latest;
   });
   return updated?json(200,{order:publicOrder(updated)}):json(404,{error:'Хүсэлт олдсонгүй.'});
  }
  if(action==='delete' && body.staff){await this.remove(key,record);return json(200,{deleted:true});}
  return json(404,{error:'Олдсонгүй.'});
 }
 async remove(key,record){await this.storage.delete([key,'store:ref:'+record.reference,'store:customer:'+record.customerId+':'+String(Date.parse(record.createdAt))+':'+record.reference,'store:idem:'+record.customerId+':'+record.idempotencyKey]);}
 async alarm(){
  const records=await this.storage.list({prefix:'store:order:',limit:1000});let remaining=false;
  for(const[key,record]of records){if(record.expires<=Date.now())await this.remove(key,record);else remaining=true;}
  const daily=await this.storage.list({prefix:'store:daily:',limit:1000});
  const oldest=new Date(Date.now()-2*24*3600000).toISOString().slice(0,10);for(const[key]of daily)if(key.slice(-10)<oldest)await this.storage.delete(key);
  if(remaining || (await this.storage.list({prefix:'store:order:',limit:1})).size)await this.storage.setAlarm(Date.now()+24*3600000);
 }
}
export async function handleOrderApi(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(!path.startsWith('/api/orders') && !path.startsWith('/api/staff/orders'))return null;
 if(!env.META_APP_SECRET || !env.MESSAGE_SESSIONS || !env.CHAT_RATE_LIMITER)return json(503,{error:'Захиалгын үйлчилгээ түр бэлэн биш байна. 9912 9016-д холбогдоорой.'});
 const staffPath=path.startsWith('/api/staff/orders');
 const budget=await env.CHAT_RATE_LIMITER.limit({key:(staffPath?'staff-orders:':'orders:')+(request.headers.get('CF-Connecting-IP')||'unknown')});
 if(!budget.success)return json(429,{error:'Түр хүлээгээд дахин оролдоорой.'});
 if(!['GET','POST'].includes(request.method))return json(405,{error:'Арга дэмжигдэхгүй.'});
 if(request.method==='POST' && request.headers.get('Origin')!==url.origin)return json(403,{error:'Хуудсаа шинэчилж дахин оролдоорой.'});
 let body={};if(request.method==='POST'){try{body=await bodyJson(request);}catch{return json(400,{error:'Мэдээллээ шалгаад дахин оролдоорой.'});}}
 if(path==='/api/staff/orders/login' && request.method==='POST'){
  if(!/^[a-f0-9]{64}$/.test(env.ORDER_ADMIN_KEY_HASH||''))return json(503,{error:'Ажилтны нэвтрэх эрх хараахан тохируулагдаагүй.'});
  if(typeof body.key!=='string'||body.key.length>200||await hashValue(body.key)!==env.ORDER_ADMIN_KEY_HASH)return json(401,{error:'Нэвтрэх түлхүүр буруу байна.'});
  return json(200,{authenticated:true},cookie('staff',await sessionToken('staff',randomId(),env.META_APP_SECRET),url));
 }
 const staff=staffPath?await session(request,'staff',env.META_APP_SECRET):null;
 if(staffPath && !staff)return json(401,{error:'Эхлээд нэвтэрнэ үү.'});
 if(path==='/api/staff/orders/messenger-check'&&request.method==='GET')return json(200,await checkPageAccess(env,storeConfig.pageId,'100085347003318'));
 if(path==='/api/staff/orders/logout' && request.method==='POST')return json(200,{authenticated:false},cookie('staff','',url,true));
 const customer=!staffPath?await session(request,'customer',env.META_APP_SECRET):null;
 if(path==='/api/orders/session' && request.method==='GET'){
  if(customer)return json(200,{ready:true});
  return json(200,{ready:true},cookie('customer',await sessionToken('customer',randomId(),env.META_APP_SECRET),url));
 }
 const store=env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('website-orders'));
 const call=payload=>store.fetch('https://internal/store-orders',{method:'POST',body:JSON.stringify(payload)});
 if(path==='/api/orders' && request.method==='POST')return customer?call({action:'create',scope:customer.id,input:body}):json(401,{error:'Хуудсаа шинэчилж дахин оролдоорой.'});
 if(path==='/api/orders' && request.method==='GET')return customer?call({action:'list',scope:customer.id}):json(200,{orders:[]});
 if(path==='/api/staff/orders' && request.method==='GET')return call({action:'list',staff:true,scope:staff.id});
 const reference=path.match(/^\/api\/(?:staff\/)?orders\/(CF-[A-F0-9]{12})$/)?.[1];
 if(reference && !staffPath && request.method==='GET')return call({action:'read',reference,scope:customer?.id||'',receiptToken:request.headers.get('X-Order-Receipt')||''});
 if(reference && staffPath && request.method==='GET')return call({action:'read',staff:true,reference});
 if(reference && staffPath && request.method==='POST')return call({action:body.action==='delete'?'delete':'update',staff:true,reference,status:body.status,statusNote:body.statusNote||'',quotePrice:body.quotePrice??null});
 return json(404,{error:'Хүссэн хуудас олдсонгүй.'});
}
