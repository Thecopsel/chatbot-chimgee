// Public replies to comments under the Page's own posts.
// Unsure means silent: a wrong public answer is worse than none, and staff still see the comment.
import { normalize } from './bot.js';
import { publicStore } from './data/shop.js';
import { mentionsProductCode } from './product-catalog.js';
import { wanted } from './catalogue-overview.js';
import { presentReply } from './text-format.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const MAX_QUEUE = 500;
const MAX_ATTEMPTS = 4;
const PER_AUTHOR_POST = 3;
const PER_HOUR = 30;
const BLOCKED = 368;
const MAX_PAUSE = 6 * HOUR;
const ID = /^\d+(?:_\d+)*$/;
const validId = value => typeof value === 'string' && value.length <= 200 && ID.test(value);

const ITEMS = new Set(['comment', 'reaction', 'like', 'post', 'status', 'photo', 'video', 'share', 'album', 'event', 'note']);
const VERBS = new Set(['add', 'edited', 'edit', 'remove', 'hide', 'unhide', 'block', 'unblock', 'update']);

// Why a Page event is not answered. Fixed words only, so the logs never hold customer data.
export function skippedChange(change, entryId, pageId) {
  const value = change?.field === 'feed' && change.value;
  if (!value) return { reason: 'not_feed' };
  const skip = reason => ({ reason, item: ITEMS.has(value.item) ? value.item : 'other', verb: VERBS.has(value.verb) ? value.verb : 'other' });
  if (entryId !== pageId) return skip('other_page');
  if (value.item !== 'comment' || value.verb !== 'add') return skip('not_new_comment');
  const author = value.from?.id;
  // Without an author we cannot rule out our own reply, which would loop.
  if (author === undefined || author === null) return skip('no_author');
  if (author === pageId) return skip('own_page');
  if (!validId(author) || !validId(value.comment_id) || !validId(value.post_id)) return skip('bad_id');
  if (typeof value.message !== 'string' || !value.message.trim()) return skip('no_text');
  if (value.message.length > 1000) return skip('too_long');
  if (Number.isFinite(value.created_time) && Date.now() - value.created_time * 1000 > DAY) return skip('too_old');
  return null;
}

export function commentFrom(change, entryId, pageId) {
  if (skippedChange(change, entryId, pageId)) return null;
  const { value } = change;
  return { id: value.comment_id, postId: value.post_id, author: value.from.id, message: value.message.trim(), nested: Boolean(value.parent_id && value.parent_id !== value.post_id) };
}

// Complaints and personal orders belong to a person, not to an automatic public reply.
const FOR_STAFF = /\b(?:luivar\w*|huuramch\w*|hudal\w*|hudlaa\w*|muu|muuhai|gomdol\w*|gomdo\w*|ireegui\w*|irehgui\w*|buruu|uragd\w*|mongo\w* butsaa\w*|butsaaj av\w*|zahials\w*|zahialga (?:maani|mini|min)|jirems\w*)\b/;
const QUESTION = /\?|\b(?:ve|be|uu|yu|yuu|hed\w*|haana|yamar|yaaj|hezee|bga\w*|bii|bnu)\b/;
const PRICE = /^(?:une\w*|hed)(?: (?:ve|be|hed|yu|yuu|ni|n|bol|uu)){0,3}$/;
const FACTS = new Set(['shop-2', 'shop-3', 'shop-4', 'shop-5', 'shop-7', 'shop-8']);
const TOPICS = /^(?:shop-[1-578]|orders-[1-57]|sizes-\d|clothes-\d|styles-\d|details-\d|salon-\d|alterations-\d|care-\d|kb:[\w-]+|service:\w+|advice:discount)$/;
const ASKS = /\?|(?:хэлээрэй|бичээрэй|сонгоорой|явуулаарай|илгээгээрэй)[.!]?$/;

const messengerLink = () => `https://m.me/${publicStore().pageId}`;
const redirect = lead => `${lead}\n${messengerLink()}\n📞 ${publicStore().phone}`;
const greet = text => `Сайн байна уу? 😊\n${text}`;

// Drop follow-up questions: nobody should post measurements, addresses or phone numbers publicly.
function statements(text) {
  let asked = false;
  const lines = text.split('\n').map(line => /^https?:\/\//.test(line) ? line : line.split(/(?<=[.!?])\s+/).filter(sentence => {
    if (!ASKS.test(sentence.trim())) return true;
    if (!/^Дэлгэрэнгүй/.test(sentence)) asked = true;
    return false;
  }).join(' ')).filter(line => line.trim());
  return { text: lines.join('\n'), asked };
}

export async function publicCommentReply(comment, lookup, postCodes = []) {
  const { message, nested } = comment;
  const query = normalize(message);
  if (!query || FOR_STAFF.test(query) || /(?<!\d)\d{2}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}(?!\d)/.test(message)) return null;
  const hasCode = mentionsProductCode(message);
  let result = await lookup(message);
  const price = PRICE.test(query) || ['shop-7', 'shop-8', 'catalog:overview'].includes(result?.topicId);
  if (price && !hasCode && postCodes.length === 1) result = await lookup(`${postCodes[0]} ${message}`);
  if (!result?.reply || result.requestHandover || result.serviceAction) return null;
  if (result.kind === 'website' && result.topicId?.startsWith('product:')) return greet(statements(presentReply(result).reply).text);
  if (result.topicId === 'catalog:overview' && !PRICE.test(query)) {
    const { gender, kind } = wanted(query);
    if (gender || kind || /\bhamgiin\b/.test(query)) return greet(redirect(statements(presentReply(result).reply).text));
  }
  if (price) return greet(redirect('Сонирхсон загварынхаа нэр, код эсвэл зургийг Messenger-ээр илгээвэл үнэ, үлдэгдлийг хэлж өгье.'));
  const topic = result.topicId || '';
  const asks = QUESTION.test(`${query}${message.includes('?') ? '?' : ''}`);
  // A shop question without a certain answer: invite, and never publish a guess.
  if (result.aboutShop || result.guessed) return asks && !nested ? greet(redirect('Асуултад тань баттай хариулахын тулд Messenger-ээр бичнэ үү, ажилтантай холбож өгье.')) : null;
  if (!['answer', 'order_link', 'service', 'shopping', 'advice', 'knowledge'].includes(result.kind) || !TOPICS.test(topic)) return null;
  if (nested && !FACTS.has(topic)) return null;
  if (!FACTS.has(topic) && !asks) return null;
  const { text, asked } = statements(presentReply(result).reply);
  // General clothing advice does not answer a question about the item in the post.
  const factual = FACTS.has(topic) || /^(?:orders-|kb:|service:|advice:)/.test(topic);
  if (factual && !asked && text) return greet(text);
  return greet(redirect(`${factual && text ? text + '\n' : ''}Танд тохирох дэлгэрэнгүй мэдээллийг Messenger-ээр өгье.`));
}

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const RETRY_CODES = new Set([1, 2, 4, 17, 32, 341, 613]);
const log = (stage, fields = {}, level = 'info') => console[level](JSON.stringify({ component: 'comments', stage, ...fields }));

// One durable queue for the whole Page, so the hourly limit covers every post.
export class CommentQueue {
  constructor(storage, env, fetcher, lookup) { this.storage = storage; this.env = env; this.fetcher = fetcher.bind(globalThis); this.lookup = lookup; this.running = null; }
  async fetch(request) {
    if (new URL(request.url).pathname === '/comments-status') {
      const jobs = await this.storage.list({ prefix: 'comment:job:', limit: MAX_QUEUE });
      return json(200, { queued: jobs.size, received: 0, replied: 0, silent: 0, failed: 0, ...await this.storage.get('comments:stats'), ...await this.pause() });
    }
    const comment = await request.json();
    if (!validId(comment?.id) || !validId(comment.postId) || !validId(comment.author) || typeof comment.message !== 'string') return json(400, { error: 'Invalid comment' });
    const now = Date.now();
    const status = await this.storage.transaction(async txn => {
      if (await txn.get(`comment:seen:${comment.id}`)) return 'duplicate';
      if ((await txn.list({ prefix: 'comment:job:', limit: MAX_QUEUE })).size >= MAX_QUEUE) return 'busy';
      const sequence = (await txn.get('comments:sequence') || 0) + 1;
      await txn.put('comments:sequence', sequence);
      await txn.put(`comment:job:${String(sequence).padStart(16, '0')}`, { comment, attempts: 0 });
      await txn.put(`comment:seen:${comment.id}`, { expires: now + DAY });
      return 'queued';
    });
    if (status === 'busy') return json(429, { error: 'Queue full' });
    if (status === 'queued') { await this.count('received'); await this.storage.setAlarm(now + 25); }
    return json(200, { status });
  }
  async pause() {
    const block = await this.storage.get('comments:block');
    return block?.until > Date.now() ? { pausedUntil: new Date(block.until).toISOString() } : {};
  }
  async count(name, extra = {}) {
    const stats = await this.storage.get('comments:stats') || {};
    await this.storage.put('comments:stats', { ...stats, [name]: (stats[name] || 0) + 1, [`last_${name}`]: new Date(Date.now()).toISOString(), ...extra });
  }
  async alarm() {
    this.running ||= this.process().catch(async () => {
      log('processing_failed', {}, 'error');
      await this.storage.setAlarm(Date.now() + 30000);
    }).finally(() => { this.running = null; });
    return this.running;
  }
  async process() {
    let next = null;
    for (const [key, job] of await this.storage.list({ prefix: 'comment:job:', limit: 20 })) {
      if (job.nextAttemptAt > Date.now()) { next = Math.min(next ?? Infinity, job.nextAttemptAt); continue; }
      await this.handle(key, job);
    }
    const now = Date.now();
    for (const prefix of ['comment:seen:', 'comment:author:']) for (const [key, record] of await this.storage.list({ prefix })) if (record.expires <= now) await this.storage.delete(key);
    const waiting = [...(await this.storage.list({ prefix: 'comment:job:', limit: 20 })).values()];
    if (waiting.length) await this.storage.setAlarm(waiting.some(job => !(job.nextAttemptAt > now)) ? now + 25 : next ?? now + 30000);
    else if ((await this.storage.list({ prefix: 'comment:', limit: 1 })).size) await this.storage.setAlarm(now + HOUR);
  }
  async finish(key, name, extra) { await this.storage.delete(key); await this.count(name, extra); }
  async handle(key, job) {
    const { comment } = job;
    // A restart during sending leaves the outcome unknown; never risk a second public reply.
    if (job.sending) return this.finish(key, 'failed', { lastFailure: { category: 'interrupted' } });
    if (!job.reply) {
      const text = await publicCommentReply(comment, message => this.lookup(message), await this.postCodes(comment.postId));
      if (!text) return this.finish(key, 'silent');
      job.reply = Array.from(text).slice(0, 1900).join('');
    }
    // Meta has blocked the Page from commenting: leave these comments to staff instead of insisting.
    if ((await this.pause()).pausedUntil) return this.finish(key, 'paused');
    const now = Date.now();
    const authorKey = `comment:author:${comment.postId}:${comment.author}`;
    const author = await this.storage.get(authorKey);
    const authorCount = author?.expires > now ? author.count : 0;
    const recent = (await this.storage.get('comments:recent') || []).filter(at => at > now - HOUR);
    if (!job.attempts) {
      if (authorCount >= PER_AUTHOR_POST || recent.length >= PER_HOUR) { log('limit_reached', {}, 'warn'); return this.finish(key, 'silent'); }
      await this.storage.put(authorKey, { count: authorCount + 1, expires: now + DAY });
      await this.storage.put('comments:recent', [...recent, now]);
    }
    job.sending = true;
    await this.storage.put(key, job);
    const failure = await this.send(comment.id, job.reply);
    if (!failure) { log('reply_sent'); await this.storage.delete('comments:block'); return this.finish(key, 'replied'); }
    const { retry, title, ...reported } = failure;
    const detail = { ...reported, hasLink: /https?:\/\//.test(job.reply) };
    log('reply_failed', { ...detail, ...(title ? { title } : {}) }, 'warn');
    if (detail.metaCode === BLOCKED) {
      const length = Math.min((await this.storage.get('comments:block'))?.length * 2 || HOUR, MAX_PAUSE);
      await this.storage.put('comments:block', { until: now + length, length });
    }
    job.attempts++;
    if (!retry || job.attempts >= MAX_ATTEMPTS) return this.finish(key, 'failed', { lastFailure: detail });
    await this.storage.put(key, { ...job, sending: false, nextAttemptAt: now + 60000 * 2 ** (job.attempts - 1) });
  }
  async postCodes(postId) {
    if (!this.env.MESSAGE_SESSIONS) return [];
    try {
      const posts = this.env.MESSAGE_SESSIONS.get(this.env.MESSAGE_SESSIONS.idFromName('page-post-library'));
      return (await (await posts.fetch('https://internal/posts-codes', { method: 'POST', body: JSON.stringify({ postId }) })).json()).codes || [];
    } catch { return []; }
  }
  async send(commentId, message) {
    const version = this.env.META_GRAPH_VERSION || 'v23.0';
    if (!/^v\d+\.\d+$/.test(version)) return { category: 'invalid_graph_version' };
    let response;
    try {
      response = await this.fetcher(`https://graph.facebook.com/${version}/${commentId}/comments`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.env.META_PAGE_ACCESS_TOKEN}` },
        signal: AbortSignal.timeout(8000), body: JSON.stringify({ message })
      });
    } catch { return { category: 'network_unknown_result' }; }
    if (response.ok) return null;
    let error;
    try { error = (await response.json()).error; } catch { /* Never log provider body. */ }
    const code = error?.code, subcode = error?.error_subcode;
    // Only Meta's short title for a block, without links or numbers: it says what the owner must do.
    const title = code === BLOCKED && typeof error.error_user_title === 'string' ? error.error_user_title.replace(/https?:\/\/\S+|\d{4,}/g, '#').slice(0, 120) : '';
    return { httpStatus: response.status, ...(Number.isInteger(code) ? { metaCode: code } : {}), ...(Number.isInteger(subcode) ? { metaSubcode: subcode } : {}), ...(title ? { title } : {}), retry: response.status >= 500 || response.status === 429 || RETRY_CODES.has(code) };
  }
}
