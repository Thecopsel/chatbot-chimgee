// Menu context is structured metadata, never appended as boilerplate to visible replies.
export function assistantTurn(result) {
  return { role: 'assistant', content: result.reply.slice(0, 4000), choices: (result.suggestions || []).slice(0, 16), ...(result.topicId ? { topicId: result.topicId } : {}), ...(result.detailOffered ? { detailOffered: true } : {}), ...(result.flow ? { flow: result.flow } : {}) };
}
export function historyFrom(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) throw new Error('invalid history');
  return value.map(item => {
    if (!item || !['user', 'assistant'].includes(item.role) || typeof item.content !== 'string' || item.content.length > 4000) throw new Error('invalid history');
    const turn = { role: item.role, content: item.content };
    if (item.choices !== undefined) {
      if (item.role !== 'assistant' || !Array.isArray(item.choices) || item.choices.length > 16 || item.choices.some(choice => typeof choice !== 'string' || choice.length > 150)) throw new Error('invalid choices');
      turn.choices = item.choices;
    }
    if (item.topicId !== undefined) {
      if (item.role !== 'assistant' || typeof item.topicId !== 'string' || item.topicId.length > 512) throw new Error('invalid topic');
      turn.topicId = item.topicId;
    }
    if (item.detailOffered !== undefined) {
      if (item.role !== 'assistant' || typeof item.detailOffered !== 'boolean') throw new Error('invalid detail offer');
      turn.detailOffered = item.detailOffered;
    }
    if (item.flow !== undefined) {
      const f=item.flow;
      if (item.role!=='assistant' || !f || f.kind!=='order' || !['product','variant','quantity','name','phone','delivery','address','confirm'].includes(f.step) || !f.data || Array.isArray(f.data) || typeof f.data!=='object' || Object.keys(f.data).length>8 || Object.entries(f.data).some(([k,v])=>!['product','variant','quantity','name','phone','delivery','area'].includes(k) || typeof v!=='string' || v.length>160)) throw new Error('invalid request flow');
      turn.flow={kind:f.kind,step:f.step,data:{...f.data}};
    }
    return turn;
  });
}

// Messenger has no static welcome bubble: disclose identity on the first reply too.
export function openingTurn(result, history) {
  if (history.some(turn => turn.role === 'assistant') || /ухаалаг (?:автомат )?туслах/.test(result.reply)) return result;
  return { ...result, reply: `Сайн байна уу! Би Чимгээ, Chimeg Fashion-ийн ухаалаг туслах. 😊\n\n${result.reply}` };
}

export function detailAccepted(message, history) {
  const last = history.findLast(turn => turn.role === 'assistant');
  return last?.detailOffered === true && /^(тийм(?: ээ)?|tiim(?: ee)?|тэгье|tegii|tegye|yes|дэлгэрэнгүй|delgerengui)[.!?\s]*$/i.test(message.trim());
}
export function sourceExcerpt(text, max = 420) {
  if (text.length <= max) return text.trim();
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 35)).trim() + '…';
}
