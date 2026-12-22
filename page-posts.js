import { mediaReference, productCodes } from './image-assistance.js';
import { detailAccepted, sourceExcerpt } from './conversation.js';
// Read only public Page posts with the Page token. No credentials/provider text in logs.
import { normalize } from './bot.js';
const json = data => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
const stop = new Set('post postiin postnii shine suuliin medeelel medeeleliig talaar deer orson tanai tanaih baina bna uu ve be yu bi nadad ogooch heleech haruul zurag zuragnuud zar une hed yamar'.split(' '));
export function postResult(message, history, posts, status = {}) {
  posts = posts.map(post=>({...post,message:post.message.replace(/https?:\/\/(?:www\.|m\.)?(?:facebook\.com|fb\.com|fb\.watch)\/\S+/gi,'').split(/\n|(?<=[.!?])\s+/).filter(line=>!/[₮]|төгрөг|\bMNT\b|үнэ|үнэгүй|хямдрал|хөнгөл|үлдэгдэл|бэлэн|буцаа|солих/i.test(line)).join('\n')})).filter(post=>post.message.trim());
  const query = normalize(message);
  const last = history.findLast(turn => turn.role === 'assistant');
  const detailed = detailAccepted(message, history);
  const followup = detailed || /^(?:ter|ene|ter ni|ene ni|delgerengui|une n(?:i)?|hemjee n(?:i)?|(?:ungu|ongo) n(?:i)?|material n(?:i)?)$/.test(query);
  const previous = followup && last?.topicId?.startsWith('post:') ? last.topicId.slice(5) : null;
  const words = query.split(' ').filter(word => word.length >= 3 && !stop.has(word));
  const latest = /\b(?:shine|suuliin)\b/.test(query) && /\b(?:post|medeelel|zar)\b/.test(query);
  const hits = posts.map(post => {
    const text = normalize(post.message);
    const matched = words.filter(word => text.includes(word));
    return { post, score: previous ? (post.id === previous ? 100 : 0) : latest ? 1 : (matched.length && matched.length >= Math.ceil(words.length * .6) ? matched.length : 0) };
  }).filter(item => item.score > 0).sort((a,b) => b.score - a.score || String(b.post.created_time).localeCompare(String(a.post.created_time)));
  if (!hits.length) return null;
  const post = hits[0].post;
  const date = /^\d{4}-\d{2}-\d{2}/.exec(post.created_time || '')?.[0];
  const excerpt = detailed ? sourceExcerpt(post.message, 3000) : sourceExcerpt(post.message);
  const detailOffered = !detailed && excerpt !== post.message.trim();
  return { mode: 'local', responseVersion: 8, kind: 'page_post', topicId: `post:${post.id}`, suggestions: [], ...(detailOffered ? {detailOffered:true} : {}), reply: `${date ? date + '-ний пост:\n\n' : ''}${excerpt}\n\nҮнэ, үлдэгдлийг ${status.phone || '9912 9016'}-д лавлаарай.${detailOffered ? '\n\nДэлгэрэнгүй тайлбарлах уу?' : ''}` };

}
export function wantsPosts(message, result, history = []) {
  return detailAccepted(message, history) && history.findLast(x=>x.role==='assistant')?.topicId?.startsWith('post:') || ['fallback', 'page_post'].includes(result.kind) || ['shop-7','shop-8'].includes(result.topicId)
    || (/^(?:styles|clothes|details)-/.test(result.topicId || '') && normalize(message).split(' ').length > 1)
    || /\b(?:post|postiin|postnii|timeline|niitlel|niitleliin|zuragnuud)\b/.test(normalize(message))
    || (history.findLast(turn => turn.role === 'assistant')?.topicId?.startsWith('post:') && /^(?:ter|ene|delgerengui|une n(?:i)?|hemjee n(?:i)?|(?:ungu|ongo) n(?:i)?|material n(?:i)?)/.test(normalize(message)));
}
export class PagePostLibrary {
  constructor(storage, env, pageId, fetcher = fetch) { this.storage = storage; this.env = env; this.pageId = pageId; this.fetcher = fetcher.bind(globalThis); this.syncing = null; }
  async status() {
    const meta = await this.storage.get('posts:meta') || {};
    const records = await this.storage.list({ prefix: 'post:', limit: 10000 });
    return { state: meta.state || 'not_synced', textPostCount: records.size, lastSync: meta.lastSync || null, historyComplete: meta.historyComplete === true, imagesRead: false, ...(meta.httpStatus ? { httpStatus: meta.httpStatus } : {}), ...(meta.metaCode ? { metaCode: meta.metaCode } : {}) };
  }
  async sync() {
    if (this.syncing) return this.syncing;
    this.syncing = this.refresh().finally(() => { this.syncing = null; });
    return this.syncing;
  }
  async refresh() {
    const meta = await this.storage.get('posts:meta') || {};
    if (meta.attemptAt && Date.now() - meta.attemptAt < 60000) return this.status();
    meta.attemptAt = Date.now();
    await this.storage.put('posts:meta', meta);
    if (!this.env.META_PAGE_ACCESS_TOKEN || !this.env.META_APP_SECRET) {
      await this.storage.put('posts:meta', { ...meta, state: 'missing_credentials' }); return this.status();
    }
    const version = this.env.META_GRAPH_VERSION || 'v23.0';
    if (!/^v\d+\.\d+$/.test(version) || !/^\d+$/.test(this.pageId)) return this.status();
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(this.env.META_APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const proof = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(this.env.META_PAGE_ACCESS_TOKEN)))].map(n => n.toString(16).padStart(2,'0')).join('');
    // Each run refreshes recent posts and advances one older page: bounded work, no API paging URLs.
    const generation = meta.generation || Date.now();
    let cursor = meta.cursor;
    try {
      for (let pass = 0; pass < (cursor ? 2 : 1); pass++) {
        const url = new URL(`https://graph.facebook.com/${version}/${this.pageId}/posts`);
        url.searchParams.set('fields', 'id,message,created_time,full_picture'); url.searchParams.set('limit', '50'); url.searchParams.set('appsecret_proof', proof);
        if (pass === 1 && cursor) url.searchParams.set('after', cursor);
        const response = await this.fetcher(url, { headers: { Authorization: `Bearer ${this.env.META_PAGE_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(8000) });
        const data = await response.json();
        if (!response.ok || data.error) {
          await this.storage.put('posts:meta', { ...meta, state: 'permission_or_token_error', httpStatus: response.status, ...(Number.isInteger(data.error?.code) ? { metaCode: data.error.code } : {}) });
          return this.status();
        }
        if (!Array.isArray(data.data)) throw new Error('invalid response');
        for (const post of data.data) {
          if (typeof post.id !== 'string' || !/^[\d_]+$/.test(post.id)) continue;
          if (typeof post.message === 'string' && post.message.trim()) await this.storage.put(`post:${post.id}`, { id: post.id, message: post.message.slice(0,20000), created_time: typeof post.created_time === 'string' ? post.created_time : '', mediaReferences:[mediaReference(post.full_picture)].filter(Boolean), generation });
          else await this.storage.delete(`post:${post.id}`);
        }
        const next = data.paging?.next && data.paging?.cursors?.after;
        if (pass === 1 || !cursor) cursor = typeof next === 'string' ? next : null;
      }
      const complete = !cursor;
      if (complete) {
        const records = await this.storage.list({ prefix: 'post:', limit: 10000 });
        for (const [key, post] of records) if (post.generation !== generation) await this.storage.delete(key);
      }
      await this.storage.put('posts:meta', { attemptAt: meta.attemptAt, state: 'ready', lastSync: new Date().toISOString(), historyComplete: complete || meta.historyComplete === true, mediaIndexVersion:1, cursor, generation: complete ? null : generation });
    } catch { await this.storage.put('posts:meta', { ...meta, state: 'network_or_provider_error' }); }
    return this.status();
  }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/posts-sync') return json(await this.sync());
    if (path === '/posts-status') return json(await this.status());
    if (path === '/posts-codes') {
      const { postId } = await request.json();
      const post = typeof postId === 'string' ? await this.storage.get(`post:${postId}`) : null;
      return json({ codes: post ? [...new Set(productCodes(post.message))] : [] });
    }
    if(path==='/posts-match-image') {
      const body=await request.json();
      const references=Array.isArray(body.references)?body.references.filter(x=>typeof x==='string'&&x.length<300).slice(0,10):[];
      const meta=await this.storage.get('posts:meta');
      if(meta?.state!=='ready' || !meta.lastSync || Date.now()-Date.parse(meta.lastSync)>24*3600000)return json({match:null});
      const records=await this.storage.list({prefix:'post:',limit:10000});
      const matches=[...records.values()].filter(post=>post.mediaReferences?.some(ref=>references.includes(ref)));
      return json({match:matches.length===1?{productCodes:productCodes(matches[0].message)}:null});
    }
    const { message, history } = await request.json();
    const records = await this.storage.list({ prefix: 'post:', limit: 10000 });
    const meta = await this.storage.get('posts:meta');
    if (!meta?.lastSync || Date.now() - Date.parse(meta.lastSync) > 24 * 60 * 60 * 1000 || meta.state !== 'ready') return json({ result: null });
    return json({ result: postResult(message, history || [], [...records.values()]) });
  }
}
export async function answerWithPosts(message, history, result, env) {
  if (!env.MESSAGE_SESSIONS || !wantsPosts(message, result, history)) return result;
  try {
    const stub = env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('page-post-library'));
    const response = await stub.fetch('https://internal/posts-search', { method: 'POST', body: JSON.stringify({ message, history }) });
    const data = await response.json();
    if (data.result) return data.result;
  } catch { /* A post lookup must never stop a normal Messenger reply. */ }
  if (/\b(?:post|postiin|postnii|timeline|niitlel|niitleliin)\b/.test(normalize(message))) return { ...result, kind: 'post_unavailable', topicId: undefined, suggestions: [], reply: 'Тохирох пост олдсонгүй. Загварын нэр эсвэл кодыг бичээрэй. Зураг доторх бичвэрийг одоогоор уншихгүй.' };
  return result;
}
