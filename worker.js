import {presentReply} from './text-format.js';
import { productPage } from './product-page.js';
import { productCard } from './messenger-product.js';
import { codesIn, mentionsProductCode } from './product-catalog.js';
import { IMAGE_TTL, messageImage, refersToImage, imageAcknowledgement, answerImageQuestion } from './image-assistance.js';
import { OrderStore, handleOrderApi } from './orders.js';
import { CommentQueue, commentFrom, skippedChange } from './comments.js';
import { checkCommentAccess } from './connection-check.js';
import { WebsiteLibrary, answerWithWebsite } from './website.js';
import { PagePostLibrary, answerWithPosts } from './page-posts.js';
import { historyFrom, assistantTurn, openingTurn, freshReply, officialOrderLinks } from './conversation.js';
import { answer, catalog } from './bot.js';
import { publicStore } from './data/shop.js';
import { checkMetaConnection } from './connection-check.js';
import { Understanding, understandUnanswered } from './understand.js';
import { answerWithCatalogue } from './catalogue-overview.js';
import { recordUnanswered, purgeUnanswered } from './unanswered.js';

const MAX_BODY = 65536;
const HISTORY_TTL = 30 * 60 * 1000;
const DEDUP_TTL = 24 * 60 * 60 * 1000;
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'"
};
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
const ready = env => Boolean(env.META_VERIFY_TOKEN && env.META_APP_SECRET && env.META_PAGE_ACCESS_TOKEN);
function configurationChecks(env) {
  return { verifyToken: Boolean(env.META_VERIFY_TOKEN), appSecret: Boolean(env.META_APP_SECRET), pageAccessToken: Boolean(env.META_PAGE_ACCESS_TOKEN), messageSessions: Boolean(env.MESSAGE_SESSIONS), rateLimiter: Boolean(env.CHAT_RATE_LIMITER), assets: Boolean(env.ASSETS) };
}
function report(stage, fields = {}, level = 'info') {
  console[level](JSON.stringify({ component: 'messenger', stage, ...fields }));
}
class MetaSendError extends Error {
  constructor(status, code, subcode) {
    super(`Messenger HTTP ${status}`);
    this.httpStatus = status;
    this.code = code;
    this.subcode = subcode;
  }
}


export async function verifySignature(raw, signature, secret) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/.test(signature || '')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.slice(7).match(/../g), value => parseInt(value, 16));
  return crypto.subtle.verify('HMAC', key, bytes, raw);
}
async function readBody(request) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel(); throw new RangeError('body too large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
function validEvent(event) {
  return event && typeof event.sender?.id === 'string' && /^\d{1,100}$/.test(event.sender.id)
    && !event.message?.is_echo && typeof event.message?.mid === 'string' && event.message.mid.length > 0 && event.message.mid.length <= 512
    && (typeof event.message.text === 'string' || Array.isArray(event.message.attachments));
}
// The website chat cannot pass a conversation to staff, so it must not say that it does.
function handoverOnWeb({ requestHandover, ...result }) {
  const { phone, pageId } = publicStore();
  const contact = `Ажилтантай ${phone} дугаараар, эсвэл Messenger-ээр холбогдоорой: https://m.me/${pageId}`;
  if (!/хүсэлт\S* (?:одоо )?илгээж байна/.test(result.reply)) return { ...result, requestHandover };
  return { ...result, reply: result.topicId === 'shop-6' ? contact : `${result.reply.replace(/\s*Ажилтантай холбох хүсэлт (?:одоо )?илгээж байна\./, '')}\n${contact}` };
}
async function customerAnswer(message, history, env, messenger = false) {
  const known = await answerWithCatalogue(message, history, await knownAnswer(message, history, env, messenger), env);
  const result = await understandUnanswered(message, history, known, env);
  return result.requestHandover && !messenger ? handoverOnWeb(result) : result;
}
async function knownAnswer(message, history, env, messenger) {
  const base = answer(message, history);
  if (base.serviceAction && !messenger) {
    const {serviceAction, requestHandover, ...safe}=base;
    return {...safe,reply:'Хүсэлтийг бүртгүүлэх бол манай Page-ийн Messenger-ээр бичээрэй, эсвэл 9912 9016-д холбогдоорой. Одоогоор хүсэлт илгээгдээгүй.'};
  }
  if(base.requestHandover)return base;
  if(base.kind==='service')return base;
  if (!['order_link','request_flow'].includes(base.kind) && (mentionsProductCode(message) || history.findLast(t=>t.role==='assistant')?.topicId?.startsWith('product:'))) {
    const product = await answerWithWebsite(message, history, base, env);
    if (['website','website_unavailable'].includes(product.kind)) return freshReply(product,history);
  }
  if (['order_link','shopping_dialog','catalog_link','image_help'].includes(base.kind)) return base;
  if (base.kind==='knowledge') return base;
  if (base.kind==='request_flow' || base.kind==='shopping' && base.topicId==='sizes-1') return base;
  const site = await answerWithWebsite(message, history, base, env);
  if (site.kind === 'website') return freshReply(site, history);
  const sourceSensitive = ['shop-7','shop-8','orders-4','orders-5','orders-7'].includes(base.topicId) || /үнэ|үнийн|хэдэн төгрөг|хямдрал|хөнгөлөлт|урамшуулал|үлдэгдэл|бэлэн|буцаа|солих|\b(?:une|uniin|price|stock|hyamdral|hungulult|sale|discount|belen|uldegdel|refund|return|solih|butsaah)\b/i.test(message);
  if(sourceSensitive) return freshReply(site.kind==='website_unavailable'?site:base,history);
  return freshReply(await answerWithPosts(message, history, site, env), history);
}
export default {
  async scheduled(event, env, ctx) {
    if (event.cron === '0 * * * *') {
      ctx.waitUntil(purgeUnanswered(env));
      const site = env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('website-library'));
      ctx.waitUntil(site.fetch('https://internal/website-sync', { method: 'POST' }));
    } else {
      const stub = env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('page-post-library'));
      ctx.waitUntil(stub.fetch('https://internal/posts-sync', { method: 'POST' }));
    }
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      const itemPage=await productPage(request,env,headers);
      if(itemPage)return itemPage;
      const orderApi = await handleOrderApi(request, env);
      if (orderApi) return orderApi;
      if (request.method === 'GET' && url.pathname === '/health') return json(200, { status: 'ok', mode: 'local', runtime: 'cloudflare-workers', topicCount: catalog().topicCount, messengerConfigured: ready(env) && Boolean(env.MESSAGE_SESSIONS), release: 'shop-image-context-v8', checks: configurationChecks(env), note: 'Presence checks only; Meta token validity, Page subscriptions and review status are not verified.' });
      if (request.method === 'GET' && url.pathname === '/connection-check') {
        if (!env.CHAT_RATE_LIMITER) return json(503, { error: 'Diagnostic rate limiter is not configured' });
        const budget = await env.CHAT_RATE_LIMITER.limit({ key: 'read-only-meta-connection-check' });
        if (!budget.success) return json(429, { error: 'Түр хүлээгээд дахин шалгана уу.' });
        const meta = await checkMetaConnection(env, publicStore().pageId);
        const comments = await checkCommentAccess(env, publicStore().pageId);
        return json(200, { release: 'shop-image-context-v8', checks: configurationChecks(env), meta, comments, note: 'Read-only credential/Page check. Does not prove pages_messaging permission, webhook subscriptions, conversation control, or App Review approval.' });
      }
      if (request.method === 'GET' && url.pathname === '/website-status') {
        const stub = env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('website-library'));
        return json(200, await (await stub.fetch('https://internal/website-status')).json());
      }
      if (request.method === 'GET' && url.pathname === '/posts-status') {
        const stub = env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('page-post-library'));
        const response = await stub.fetch('https://internal/posts-status');
        return json(200, await response.json());
      }
      if (request.method === 'GET' && url.pathname === '/comments-status') {
        const stub = env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('comment-replies'));
        return json(200, await (await stub.fetch('https://internal/comments-status')).json());
      }
      if (request.method === 'GET' && url.pathname === '/api/store') return json(200, publicStore());
      if (request.method === 'GET' && url.pathname === '/api/topics') return json(200, catalog());
      if (request.method === 'GET' && url.pathname === '/webhook') {
        if (env.META_VERIFY_TOKEN && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === env.META_VERIFY_TOKEN && url.searchParams.has('hub.challenge')) {
          report('webhook_verified');
          return new Response(url.searchParams.get('hub.challenge'), { headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
        }
        return json(403, { error: 'Webhook баталгаажуулалт амжилтгүй.' });
      }
      if (request.method === 'GET' && ['/', '/app.js', '/style.css', '/product.css', '/order', '/order.html', '/order.js', '/orders.css', '/orders-admin', '/orders-admin.html', '/orders-admin.js', '/privacy', '/privacy.html', '/data-deletion', '/data-deletion.html'].includes(url.pathname)) {
        if (!env.ASSETS) return json(503, { error: 'Хуудас одоогоор нээгдэхгүй байна. Та түр хүлээгээд дахин оролдоно уу.' });
        const response = await env.ASSETS.fetch(request);
        const secured = new Response(response.body, response);
        for (const [name, value] of Object.entries(headers)) secured.headers.set(name, value);
        return secured;
      }
      if (request.method !== 'POST' || !['/api/chat', '/webhook'].includes(url.pathname)) return json(404, { error: 'Хүссэн мэдээлэл олдсонгүй. Та үндсэн хуудас руу буцаж оролдоно уу.' });
      const raw = await readBody(request);
      if (url.pathname === '/webhook' && !await verifySignature(raw, request.headers.get('x-hub-signature-256'), env.META_APP_SECRET)) {
        report('webhook_signature_rejected', { appSecretConfigured: Boolean(env.META_APP_SECRET) }, 'warn');
        return json(403, { error: 'Invalid signature' });
      }
      let body;
      try { body = JSON.parse(new TextDecoder().decode(raw)); } catch { return json(400, { error: 'Таны хүсэлтийг уншиж чадсангүй. Хуудсаа шинэчлээд дахин оролдоно уу.' }); }
      if (url.pathname === '/webhook') {
        if (!ready(env) || !env.MESSAGE_SESSIONS) {
          report('messenger_not_configured', { checks: configurationChecks(env) }, 'warn');
          return json(503, { error: 'Messenger is not configured' });
        }
        if (body?.object !== 'page') return json(404, { error: 'Not a page event' });
        if (!Array.isArray(body.entry) || body.entry.length > 100) return json(400, { error: 'Invalid entries' });
        let acceptedEvents = 0, ignoredEvents = 0;
        const standbyEvents = body.entry.reduce((count, entry) => count + (Array.isArray(entry?.standby) ? entry.standby.length : 0), 0);
        if (standbyEvents) report('standby_events_received', { count: standbyEvents }, 'warn');
        // Only acknowledge after every event is stored durably. Meta may retry on failure.
        for (const entry of body.entry) {
          for (const event of Array.isArray(entry?.messaging) ? entry.messaging : []) {
            if (!validEvent(event)) { ignoredEvents++; continue; }
            const id = env.MESSAGE_SESSIONS.idFromName(`${entry.id || 'page'}:${event.sender.id}`);
            const response = await env.MESSAGE_SESSIONS.get(id).fetch('https://session/enqueue', { method: 'POST', body: JSON.stringify(event) });
            if (!response.ok) {
              report('enqueue_failed', { httpStatus: response.status }, 'warn');
              return json(503, { error: 'Message queue unavailable; retry later' });
            }
            acceptedEvents++;
          }
          for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
            const comment = commentFrom(change, entry.id, publicStore().pageId);
            if (!comment) {
              ignoredEvents++;
              report('comment_skipped', skippedChange(change, entry.id, publicStore().pageId));
              continue;
            }
            const id = env.MESSAGE_SESSIONS.idFromName('comment-replies');
            const response = await env.MESSAGE_SESSIONS.get(id).fetch('https://internal/comment-enqueue', { method: 'POST', body: JSON.stringify(comment) });
            if (!response.ok) {
              report('comment_enqueue_failed', { httpStatus: response.status }, 'warn');
              return json(503, { error: 'Comment queue unavailable; retry later' });
            }
            acceptedEvents++;
          }
        }
        report('webhook_received', { acceptedEvents, ignoredEvents, standbyEvents });
        return json(200, { received: true, acceptedEvents, ignoredEvents, standbyEvents });
      }
      if (!env.CHAT_RATE_LIMITER) return json(503, { error: 'Түр саатал гарлаа. Та хэсэг хүлээгээд дахин оролдоорой.' });
      const { success } = await env.CHAT_RATE_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'local-development' });
      if (!success) return json(429, { error: 'Түр хүлээгээд дахин оролдоно уу.' });
      if (!body || typeof body.message !== 'string' || !body.message.trim() || body.message.length > 4000) return json(400, { error: 'Асуултаа 1–4000 тэмдэгтэд багтааж бичнэ үү.' });
      let history;
      try { history = historyFrom(body.history); } catch { return json(400, { error: 'Өмнөх яриаг тань сэргээж чадсангүй. Та чатаа цэвэрлээд дахин оролдоорой.' }); }
      const message = body.message.trim();
      const result = await customerAnswer(message, history, env);
      const saved = recordUnanswered(env, message, result, history, 'web');
      if (ctx) ctx.waitUntil(saved);
      return json(200, openingTurn(result, history));
    } catch (error) {
      if (error instanceof RangeError) return json(413, { error: 'Хүсэлт хэт том байна.' });
      console.error('Worker request failed; check runtime configuration.');
      return json(500, { error: 'Түр саатал гарлаа. Та хэсэг хүлээгээд дахин оролдоорой.' });
    }
  }
};

// One durable session per Page/sender, with persistent jobs and numeric-menu history.
// SQLite-backed Durable Objects support the transactional KV API used here.
export class MessengerSession {
  constructor(state, env, fetcher = fetch) { this.state = state; this.storage = state.storage; this.env = env; this.fetcher = fetcher.bind(globalThis); this.processing = null; this.posts = new PagePostLibrary(this.storage, env, publicStore().pageId, fetcher); this.website = new WebsiteLibrary(this.storage, fetcher); this.orders = new OrderStore(this.storage); this.comments = new CommentQueue(this.storage, env, fetcher, message => customerAnswer(message, [], env, true)); }
  async fetch(request) {
    if (new URL(request.url).pathname === '/store-orders') return this.orders.fetch(request);
    if (['/comment-enqueue', '/comments-status'].includes(new URL(request.url).pathname)) return this.comments.fetch(request);
    if (['/website-sync', '/website-status', '/website-search', '/website-product', '/website-catalogue'].includes(new URL(request.url).pathname)) {
      if (new URL(request.url).pathname !== '/website-sync' && typeof this.state.waitUntil === 'function') {
        const meta = await this.storage.get('site:meta');
        if ((!meta || meta.state !== 'ready' || meta.catalogueVersion !== 7) && (!meta?.attemptAt || Date.now() - meta.attemptAt >= 60000)) this.state.waitUntil(this.website.sync());
      }
      return this.website.fetch(request);
    }
    if (['/posts-sync', '/posts-status', '/posts-search', '/posts-match-image', '/posts-codes'].includes(new URL(request.url).pathname)) {
      // Bootstrap in the background; customer replies never wait on the Graph crawl.
      if (new URL(request.url).pathname !== '/posts-sync' && typeof this.state.waitUntil === 'function') {
        const meta = await this.storage.get('posts:meta');
        if ((!meta || meta.state !== 'ready' || new URL(request.url).pathname==='/posts-match-image' && !meta.mediaIndexVersion) && (!meta?.attemptAt || Date.now() - meta.attemptAt >= 60000)) this.state.waitUntil(this.posts.sync());
      }
      return this.posts.fetch(request);
    }
    if (new URL(request.url).pathname === '/understand') return new Understanding(this.storage, this.env).fetch(request);
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/enqueue') return json(404, { error: 'Not found' });
    const event = await request.json();
    if (!validEvent(event)) return json(400, { error: 'Invalid message' });
    const now = Date.now();
    const result = await this.storage.transaction(async txn => {
      const record = await txn.get(`message:${event.message.mid}`);
      if (record && (record.status === 'queued' || record.expires > now)) return { status: 'duplicate' };
      const jobs = await txn.list({ prefix: 'job:', limit: 100 });
      if (jobs.size >= 100) return { status: 'busy' };
      const sequence = (await txn.get('sequence') || 0) + 1;
      await txn.put('sequence', sequence);
      const key = `job:${String(sequence).padStart(16, '0')}`;
      await txn.put(key, { event, enqueuedAt: now, attempts: 0, sentChunks: 0 });
      await txn.put(`message:${event.message.mid}`, { status: 'queued', key });
      return { status: 'queued', wasEmpty: jobs.size === 0 };
    });
    if (result.status === 'busy') return json(429, { error: 'Queue full' });
    const alarm = await this.storage.getAlarm();
    // A new first job must wake an idle cleanup alarm even if it is minutes away.
    // Existing queued work keeps its retry backoff instead of being accelerated.
    if (result.status === 'queued' && (result.wasEmpty || alarm === null)) await this.storage.setAlarm(now + 25);
    if (result.status === 'duplicate' && alarm === null) await this.storage.setAlarm(now + 25);
    // Start work now as well as keeping a durable alarm for retries/restarts.
    // waitUntil keeps the task alive after this quick enqueue response returns.
    if (result.status !== 'busy' && typeof this.state.waitUntil === 'function') this.state.waitUntil(this.alarm());
    report('message_enqueued', { queueStatus: result.status });
    return json(200, { status: result.status });
  }

  async send(id, text, suggestions, card = null) {
    const version = this.env.META_GRAPH_VERSION || 'v23.0';
    if (!/^v\d+\.\d+$/.test(version)) throw new Error('Invalid Graph version');
    const response = await this.fetcher(`https://graph.facebook.com/${version}/me/messages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.env.META_PAGE_ACCESS_TOKEN}` },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ recipient: { id }, messaging_type: 'RESPONSE', message: card || { text } })
    });
    if (!response.ok) {
      let detail;
      try { detail = (await response.json()).error; } catch { /* Never log provider body. */ }
      throw new MetaSendError(response.status, Number.isInteger(detail?.code) ? detail.code : undefined, Number.isInteger(detail?.error_subcode) ? detail.error_subcode : undefined);
    }
  }
  async alarm() {
    if (await this.storage.get('store:initialized')) return this.orders.alarm();
    if (await this.storage.get('comments:sequence')) return this.comments.alarm();
    if (this.processing) return this.processing;
    this.processing = this.processOne().catch(async () => {
      // Storage/setup errors occur outside the provider-send try block as well.
      report('queue_processing_failed', { category: 'storage_or_runtime' }, 'error');
      await this.storage.setAlarm(Date.now() + 5000);
    }).finally(() => { this.processing = null; });
    return this.processing;
  }
  async processOne() {
    const now = Date.now();
    report('processing_started');
    const requests = await this.storage.list({ prefix: 'request:', limit: 100 });
    for (const [key, record] of requests) if (record.expires <= now) { await this.storage.delete(key); requests.delete(key); }
    const records = await this.storage.list({ prefix: 'message:' });
    for (const [key, record] of records) if (record.status !== 'queued' && record.expires <= now) await this.storage.delete(key);
    let context = await this.storage.get('context');
    if (context && now - context.at >= HISTORY_TTL) { await this.storage.delete('context'); context = undefined; }
    const jobs = await this.storage.list({ prefix: 'job:', limit: 100 });
    if (!jobs.size) {
      if (records.size || context || requests.size) await this.storage.setAlarm(now + (records.size || context ? HISTORY_TTL : 24*60*60*1000));
      return;
    }
    const [key, job] = jobs.entries().next().value;
    if (job.nextAttemptAt && job.nextAttemptAt > now) {
      await this.storage.setAlarm(job.nextAttemptAt);
      report('retry_waiting');
      return;
    }
    // Preserve retry timing for jobs written by the earlier deployment too.
    if (job.attempts > 0 && !job.nextAttemptAt) {
      const existingAlarm = await this.storage.getAlarm();
      if (existingAlarm && existingAlarm > now) {
        job.nextAttemptAt = existingAlarm;
        await this.storage.put(key, job);
        return;
      }
    }
    const incomingImage=job.imageData || messageImage(job.event.message,job.enqueuedAt||now);
    const rawText=(typeof job.event.message.quick_reply?.payload==='string'?job.event.message.quick_reply.payload:job.event.message.text||'').trim();
    if(incomingImage && !job.imageSaved){
      const prior=context?.pendingImage;
      const refs=prior && incomingImage.at-prior.at<10000?prior.references:[];
      const pendingImage={at:incomingImage.at,references:[...new Set([...refs,...incomingImage.references])].slice(0,10)};
      context={...context,at:now,history:context?.history||[],pendingImage};
      await this.storage.put('context',context);
      job.imageData=pendingImage;job.imageSaved=true;await this.storage.put(key,job);
    }
    if(incomingImage && !rawText && !job.result){
      // Adjacent photo(s) + a short question are one customer request, not two replies.
      if(jobs.size>1){
        await this.storage.transaction(async txn=>{await txn.put(`message:${job.event.message.mid}`,{status:'done',expires:now+DEDUP_TTL});await txn.delete(key);});
        await this.storage.setAlarm(now+25);report('image_context_saved',{combinedWithFollowup:true});return;
      }
      job.imageWaitUntil=job.imageWaitUntil||now+4000;
      if(now<job.imageWaitUntil){await this.storage.put(key,job);await this.storage.setAlarm(job.imageWaitUntil);return;}
    }
    try {
      const message = (typeof job.event.message.quick_reply?.payload === 'string' ? job.event.message.quick_reply.payload : job.event.message.text || '').trim();
      const history = context?.history || [];
      // Save the response before delivery so retries retain exactly the same menu/context.
      if (!job.result || (!job.sentChunks && job.result.responseVersion !== 8)) {
        job.message = message;
        job.result = !message && job.event.message.attachments
          ? incomingImage ? imageAcknowledgement() : {reply:'Энэ файлын мэдээллийг ажилтан шалгах шаардлагатай. Чимгээ · 9912 9016.',suggestions:[],requestHandover:true}
          : (!message || message.length > 4000)
            ? { reply: 'Асуултаа 1–4000 тэмдэгтэд багтааж бичнэ үү.', suggestions: ['Цэс'] }
            : context?.pendingImage && now-context.pendingImage.at<IMAGE_TTL && refersToImage(message)
              ? freshReply(await answerImageQuestion(message,history,context.pendingImage,this.env),history)
              : await customerAnswer(message, history, this.env, true);
        const saved = recordUnanswered(this.env, message, job.result, history, 'messenger');
        if (typeof this.state.waitUntil === 'function') this.state.waitUntil(saved);
        if (job.result.serviceAction?.type === 'order_request') {
          const requestKey=`request:${job.event.message.mid}`;
          let record=await this.storage.get(requestKey);
          if (!record) {
            const existing=await this.storage.list({prefix:'request:',limit:100});
            if(existing.size>=100) throw new Error('request_capacity');
            const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(job.event.message.mid)));
            const ref='CF-'+[...digest].slice(0,6).map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
            record={reference:ref,data:job.result.serviceAction.data,status:'pending_review',createdAt:new Date(now).toISOString(),expires:now+30*24*60*60*1000};
            await this.storage.put(requestKey,record);
          }
          job.result.reply=`Хүсэлт ${record.reference} бүртгэгдлээ. Чимгээ эзэн үнэ, үлдэгдлийг шалгаж баталгаажуулна. 📞 9912 9016`;
          delete job.result.serviceAction;
        }
        job.result = openingTurn(job.result, history,await this.storage.get('greeted')===true);
        job.result.responseVersion = 8;
        await this.storage.put(key, job);
      }
      job.result=presentReply(officialOrderLinks(job.result));
      const card=job.cardDisabled?null:productCard(job.result);
      const chars = Array.from(job.result.reply);
      const chunks = [];
      if(card)chunks.push(job.result.reply);
      else for (let i = 0; i < chars.length; i += 1900) chunks.push(chars.slice(i, i + 1900).join(''));
      for (let i = job.sentChunks; i < chunks.length; i++) {
        try {
          await this.send(job.event.sender.id, chunks[i], i === chunks.length - 1 ? job.result.suggestions : [],card);
        } catch(error) {
          if(!card || !(error instanceof MetaSendError) || error.httpStatus!==400 || error.code!==100)throw error;
          job.cardDisabled=true;await this.storage.put(key,job);
          report('product_card_rejected',{httpStatus:error.httpStatus,metaCode:error.code},'warn');
          await this.send(job.event.sender.id,chunks[i],[]);
        }
        job.sentChunks = i + 1;
        await this.storage.put(key, job);
      }
      if (job.result.requestHandover && !job.handoverAttempted) {
        try {
          const response=await this.fetcher(`https://graph.facebook.com/${this.env.META_GRAPH_VERSION||'v23.0'}/${publicStore().pageId}/pass_thread_control`,{
            method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${this.env.META_PAGE_ACCESS_TOKEN}`},signal:AbortSignal.timeout(8000),
            body:JSON.stringify({recipient:{id:job.event.sender.id},target_app_id:263902037430900,metadata:'Shop assistance requested'})
          });
          const data=await response.json();
          report(data.success===true?'handover_sent':'handover_unavailable',{httpStatus:response.status,...(Number.isInteger(data.error?.code)?{metaCode:data.error.code}:{})});
        }catch{report('handover_unavailable',{category:'network_or_runtime'},'warn');}
        job.handoverAttempted=true;await this.storage.put(key,job);
      }
      await this.storage.transaction(async txn => {
        await txn.put('context', { ...context, at: now, history: [...history, ...(job.message && job.message.length<=4000?[{role:'user',content:job.message}]:[]), assistantTurn(job.result)].slice(-12) });
        await txn.put('greeted',true);
        await txn.put(`message:${job.event.message.mid}`, { status: 'done', expires: now + DEDUP_TTL });
        await txn.delete(key);
      });
      report('reply_sent', { chunks: chunks.length });
      await this.storage.setAlarm(now + 25);
    } catch (error) {
      job.attempts++;
      const details = error instanceof MetaSendError ? { httpStatus: error.httpStatus, metaCode: error.code, metaSubcode: error.subcode } : { category: 'network_or_runtime' };
      report('reply_attempt_failed', { attempt: job.attempts, ...details }, 'warn');
      if (job.attempts < 4) {
        job.nextAttemptAt = Date.now() + 30000 * 2 ** (job.attempts - 1);
        await this.storage.put(key, job);
        await this.storage.setAlarm(job.nextAttemptAt);
      } else {
        await this.storage.transaction(async txn => {
          await txn.put(`message:${job.event.message.mid}`, { status: 'failed', expires: now + DEDUP_TTL });
          await txn.delete(key);
        });
        report('reply_failed_permanently', { attempts: job.attempts }, 'error');
        await this.storage.setAlarm(now + 25);
      }
    }
  }
}
