// Menu context is structured metadata, never appended as boilerplate to visible replies.
export function assistantTurn(result) {
  return { role: 'assistant', content: result.reply.slice(0, 4000), choices: (result.suggestions || []).slice(0, 16), ...(result.topicId ? { topicId: result.topicId } : {}) };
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
      if (item.role !== 'assistant' || typeof item.topicId !== 'string' || item.topicId.length > 100) throw new Error('invalid topic');
      turn.topicId = item.topicId;
    }
    return turn;
  });
}

// Messenger has no static welcome bubble: disclose identity on the first reply too.
export function openingTurn(result, history) {
  if (history.some(turn => turn.role === 'assistant') || /ухаалаг автомат туслах/.test(result.reply)) return result;
  return { ...result, reply: `Сайн байна уу! Би Чимгээ, Chimeg Fashion-ийн ухаалаг автомат туслах. 🌿\n\n${result.reply}` };
}
