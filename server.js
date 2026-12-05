import {IMAGE_TTL,messageImage,refersToImage,answerImageQuestion,imageAcknowledgement} from './image-assistance.js';
import { historyFrom, assistantTurn, openingTurn } from './conversation.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { answer, catalog } from './bot.js';
import { publicStore } from './data/shop.js';

const files = { '/order': ['order.html', 'text/html; charset=utf-8'], '/order.html': ['order.html', 'text/html; charset=utf-8'], '/order.js': ['order.js', 'text/javascript; charset=utf-8'], '/orders.css': ['orders.css', 'text/css; charset=utf-8'], '/orders-admin': ['orders-admin.html', 'text/html; charset=utf-8'], '/orders-admin.js': ['orders-admin.js', 'text/javascript; charset=utf-8'], '/privacy': ['privacy.html', 'text/html; charset=utf-8'], '/privacy.html': ['privacy.html', 'text/html; charset=utf-8'], '/data-deletion': ['data-deletion.html', 'text/html; charset=utf-8'], '/data-deletion.html': ['data-deletion.html', 'text/html; charset=utf-8'], '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'] };

export function validSignature(raw, signature, secret) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/.test(signature || '')) return false;
  const expected = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

export function createApp(config = process.env, fetcher = fetch) {
  const conversations = new Map();
  const greeted = new Set();
  const images = new Map();
  const seen = new Map();
  const pending = new Map();
  const limits = new Map();
  let queuedCount = 0;
  const messengerReady = Boolean(config.META_PAGE_ACCESS_TOKEN && config.META_APP_SECRET && config.META_VERIFY_TOKEN);

  async function sendMessenger(id, text, suggestions = []) {
    const version = config.META_GRAPH_VERSION || 'v23.0';
    if (!/^v\d+\.\d+$/.test(version)) throw new Error('invalid Graph version');
    const response = await fetcher(`https://graph.facebook.com/${version}/me/messages`, {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.META_PAGE_ACCESS_TOKEN}` },
      body: JSON.stringify({ recipient: { id }, messaging_type: 'RESPONSE', message: { text } })
    });
    if (!response.ok) throw new Error(`Messenger HTTP ${response.status}`);
  }

  async function handleEvent(event) {
    const id = event.sender.id;
    const message = (typeof event.message.quick_reply?.payload === 'string' ? event.message.quick_reply.payload : event.message.text || '').trim();
    const receivedImage=messageImage(event.message);
    if(receivedImage) {
      const prior=images.get(id);if(prior?.timer)clearTimeout(prior.timer);
      const record={...receivedImage,timer:null};images.set(id,record);
      if(!message){
        record.timer=setTimeout(async()=>{
          const history=conversations.get(id)?.history||[];
          const response=openingTurn(imageAcknowledgement(),history,greeted.has(id));
          try{await sendMessenger(id,response.reply);greeted.add(id);conversations.set(id,{at:Date.now(),history:[...history,assistantTurn(response)].slice(-12)});}catch{console.error('Image acknowledgement failed.');}
          record.timer=null;
        },4000);record.timer.unref();return;
      }
    }
    const pendingImage=images.get(id);
    if(pendingImage?.timer){clearTimeout(pendingImage.timer);pendingImage.timer=null;}
    if (!message && event.message.attachments) {
      const history=conversations.get(id)?.history||[];
      await sendMessenger(id,openingTurn({reply:'Энэ файлыг ажилтан шалгах шаардлагатай. Чимгээ · 9912 9016.'},history,greeted.has(id)).reply);
      greeted.add(id);return;
    }
    if (!message || message.length > 4000) {
      await sendMessenger(id, 'Асуултаа 1–4000 тэмдэгтэд багтааж бичнэ үү.');
      return;
    }
    const now = Date.now();
    for (const [key, value] of conversations) if (now - value.at > 1800000) conversations.delete(key);
    for(const [key,value] of images)if(now-value.at>=IMAGE_TTL){if(value.timer)clearTimeout(value.timer);images.delete(key);}
    const history = conversations.get(id)?.history || [];
    try {
      let result = pendingImage && now-pendingImage.at<IMAGE_TTL && refersToImage(message)
        ? await answerImageQuestion(message,history,pendingImage,{})
        : await answer(message,history);
      result=openingTurn(result,history,greeted.has(id));
      if (result.serviceAction) {
        const {serviceAction,requestHandover,...safe}=result;
        result={...safe,reply:'Хүсэлтийн мэдээлэл ирлээ. Чимгээ эзэнтэй 9912 9016 дугаараар баталгаажуулаарай.'};
      }
      // Messenger accepts at most 2000 characters per text message.
      const chars = Array.from(result.reply);
      for (let i = 0; i < chars.length; i += 1900) await sendMessenger(id, chars.slice(i, i + 1900).join(''), i + 1900 >= chars.length ? result.suggestions : []);
      if(result.requestHandover){
        try{await fetcher(`https://graph.facebook.com/${config.META_GRAPH_VERSION||'v23.0'}/${publicStore().pageId}/pass_thread_control`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${config.META_PAGE_ACCESS_TOKEN}`},signal:AbortSignal.timeout(8000),body:JSON.stringify({recipient:{id},target_app_id:263902037430900,metadata:'Shop assistance requested'})});}catch{console.error('Staff handover unavailable.');}
      }
      greeted.add(id);
      if (conversations.size >= 1000) conversations.delete(conversations.keys().next().value);
      conversations.set(id, { at: now, history: [...history, { role: 'user', content: message }, assistantTurn(result)].slice(-12) });
    } catch {
      console.error('Messenger reply failed; check provider access and configuration.');
      await sendMessenger(id, 'Одоогоор хариулахад алдаа гарлаа. Түр хүлээгээд дахин оролдоно уу.').catch(() => {});
    }
  }

  return http.createServer(async (req, res) => {
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && ['/order','/order.html','/orders-admin','/orders-admin.html'].includes(url.pathname)) {
        const admin=url.pathname.includes('admin');
        const target=new URL(admin?'https://chatbot-chimgee.anarbayr444.workers.dev/orders-admin':publicStore().orderUrl);
        if(admin)target.search=url.search;
        res.writeHead(302, {'Location':target.href,'Cache-Control':'no-store'});res.end();return;
      }
      if (req.method === 'GET' && files[url.pathname]) {
        const [name, type] = files[url.pathname];
        res.writeHead(200, { 'Content-Type': type });
        return res.end(await readFile(new URL(`./public/${name}`, import.meta.url)));
      }
      if (req.method === 'GET' && url.pathname === '/health') return json(200, { status: 'ok', mode: 'local', topicCount: catalog().topicCount, messengerConfigured: messengerReady });
      if (req.method === 'GET' && url.pathname === '/api/store') return json(200, publicStore());
      if (req.method === 'GET' && url.pathname === '/api/topics') return json(200, catalog());
      if (req.method === 'GET' && url.pathname === '/webhook') {
        if (config.META_VERIFY_TOKEN && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === config.META_VERIFY_TOKEN && url.searchParams.has('hub.challenge')) {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          return res.end(url.searchParams.get('hub.challenge'));
        }
        return json(403, { error: 'Webhook баталгаажуулалт амжилтгүй.' });
      }
      if (req.method !== 'POST' || !['/api/chat', '/webhook'].includes(url.pathname)) return json(404, { error: 'Хүссэн мэдээлэл олдсонгүй. Та үндсэн хуудас руу буцаж оролдоно уу.' });
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) return json(413, { error: 'Хүсэлт хэт том байна.' });
        chunks.push(chunk);
      }
      const raw = Buffer.concat(chunks);
      if (url.pathname === '/webhook' && !validSignature(raw, req.headers['x-hub-signature-256'], config.META_APP_SECRET)) return json(403, { error: 'Invalid signature' });
      let body;
      try { body = JSON.parse(raw.toString()); } catch { return json(400, { error: 'Таны хүсэлтийг уншиж чадсангүй. Хуудсаа шинэчлээд дахин оролдоно уу.' }); }
      if (url.pathname === '/webhook') {
        if (!messengerReady) return json(503, { error: 'Messenger is not configured' });
        if (body?.object !== 'page') return json(404, { error: 'Not a page event' });
        if (!Array.isArray(body.entry)) return json(400, { error: 'Invalid entries' });
        const events = body.entry.flatMap(entry => Array.isArray(entry?.messaging) ? entry.messaging : []);
        const now = Date.now();
        for (const [id, at] of seen) if (now - at > 3600000) seen.delete(id);
        for (const event of events) {
          if (event?.message?.is_echo || !event?.sender?.id || (!event.message || (typeof event.message.text !== 'string' && !Array.isArray(event.message.attachments))) || typeof event.message.mid !== 'string') continue;
          if (seen.has(event.message.mid)) continue;
          if (queuedCount >= 100 || seen.size >= 10000) return json(503, { error: 'Busy; retry later' });
          queuedCount++;
          seen.set(event.message.mid, now);
          const id = event.sender.id;
          const job = (pending.get(id) || Promise.resolve()).then(() => handleEvent(event)).catch(() => {});
          pending.set(id, job);
          job.finally(() => { queuedCount--; if (pending.get(id) === job) pending.delete(id); });
        }
        return json(200, { received: true });
      }
      const ip = req.socket.remoteAddress;
      const now = Date.now();
      for (const [key, value] of limits) if (now > value.until) limits.delete(key);
      const bucket = limits.get(ip) || { count: 0, until: now + 60000 };
      if (++bucket.count > 20) return json(429, { error: 'Түр хүлээгээд дахин оролдоно уу.' });
      limits.set(ip, bucket);
      if (!body || typeof body.message !== 'string' || !body.message.trim() || body.message.length > 4000) return json(400, { error: 'Асуултаа 1–4000 тэмдэгтэд багтааж бичнэ үү.' });
      let history;
      try { history = historyFrom(body.history); } catch { return json(400, { error: 'Өмнөх яриаг тань сэргээж чадсангүй. Та чатаа цэвэрлээд дахин оролдоорой.' }); }
      try {
        const result=await answer(body.message.trim(),history);
        if(result.serviceAction){const {serviceAction,requestHandover,...safe}=result;return json(200,{...safe,reply:'Вэб чатаас хүсэлт хараахан илгээгдээгүй. Messenger-ээр бичээрэй, эсвэл 9912 9016-д холбогдоорой.'});}
        return json(200,openingTurn(result,history));
      }
      catch { return json(502, { error: 'Одоогоор хариу өгөхөд саатал гарлаа. Та түр хүлээгээд дахин оролдоорой.' }); }
    } catch {
      if (!res.headersSent) json(500, { error: 'Түр саатал гарлаа. Та хэсэг хүлээгээд дахин оролдоорой.' });
      else res.end();
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, '0.0.0.0', () => console.log(`Chimgee listening on port ${port}`));
}
