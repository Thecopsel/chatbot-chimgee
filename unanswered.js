// Keeps the questions the bot could not answer, so they can be fixed later.
// No sender ID is stored. Without a QUESTION_LOG binding nothing is recorded.
import { normalize } from './language.js';

// guess: Workers AI chose the answer. unknown_fact: the shop has not told us this yet.
const REASONS = new Set(['fallback', 'clarification', 'website_unavailable', 'post_unavailable', 'image_handover', 'service', 'out_of_scope', 'guess', 'unknown_fact']);
const MAX_ROWS = 2000;
const KEEP_DAYS = 90;
// Health and self-harm messages are never kept, whatever the bot replied.
const SENSITIVE = /амиа|хорло|гэмтээ|үхмээр|үхэх|амьдрах|амьсгал|ухаан алд|өвд|өвч|эмнэл|эмч|жирэмс|хүчирхий|зодуул|зодсон|suicid|kill myself|\b(?:amia|horlo\w*|gemtee\w*|uhmeer|amidrah|amisgal\w*|uvd\w*|uwd\w*|ovd\w*|owd\w*|uvch\w*|uwch\w*|emneleg\w*|emch\w*|jirems\w*|huchirhii\w*|zoduul\w*)/iu;

export function redact(text) {
  return text
    .replace(/https?:\/\/\S+|www\.\S+/giu, '[холбоос]')
    .replace(/[^\s@]+@[^\s@]+/gu, '[имэйл]')
    // Phone, card, account and registration numbers. Prices keep their separators: 250,000.
    .replace(/(?<!\p{L})\p{L}{2}\s?\d{8}(?!\d)/gu, '[дугаар]')
    .replace(/\d{4}(?:[\s-]\d{4}){2,}|\+?\d{7,}/gu, '[дугаар]')
    .replace(/(?:\+?976[\s-]*)?(?<!\d)\d{2}(?:[\s-]*\d{2}){3}(?!\d)/gu, '[дугаар]')
    .replace(/\s+/gu, ' ').trim().slice(0, 300);
}

export function unansweredEntry(message, result, history, channel) {
  const reason = result?.guessed ? 'guess' : result?.unknownFact ? 'unknown_fact' : result?.kind;
  if (!REASONS.has(reason) || typeof message !== 'string') return null;
  const previous = history.findLast(turn => turn.role === 'assistant');
  // During an order the customer types a name, phone and address.
  if (previous?.flow?.kind === 'order' || result.flow?.kind === 'order' || SENSITIVE.test(message)) return null;
  const question = redact(message);
  if ((question.match(/\p{L}/gu) || []).length < 2) return null;
  const key = `${reason}:${normalize(question) || question.toLowerCase()}`.slice(0, 320);
  return { key, question, reason, context: previous?.topicId?.slice(0, 120) || null, channel };
}

// A logging failure must never reach the customer.
export async function recordUnanswered(env, message, result, history, channel) {
  try {
    const entry = env.QUESTION_LOG && unansweredEntry(message, result, history, channel);
    if (!entry) return;
    const now = new Date().toISOString();
    await env.QUESTION_LOG.prepare(`INSERT INTO unanswered (key, question, reason, context, channel, first_at, last_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?6
      WHERE (SELECT COUNT(*) FROM unanswered) < ${MAX_ROWS} OR EXISTS (SELECT 1 FROM unanswered WHERE key = ?1)
      ON CONFLICT(key) DO UPDATE SET count = count + 1, last_at = excluded.last_at, status = 'open'`)
      .bind(entry.key, entry.question, entry.reason, entry.context, entry.channel, now).run();
  } catch {
    console.warn(JSON.stringify({ component: 'unanswered', stage: 'record_failed' }));
  }
}

export async function purgeUnanswered(env, now = Date.now()) {
  if (!env.QUESTION_LOG) return;
  try {
    await env.QUESTION_LOG.prepare('DELETE FROM unanswered WHERE last_at < ?1').bind(new Date(now - KEEP_DAYS * 86400000).toISOString()).run();
  } catch {
    console.warn(JSON.stringify({ component: 'unanswered', stage: 'purge_failed' }));
  }
}
