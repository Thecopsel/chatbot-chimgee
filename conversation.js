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
      const order=f?.kind==='order';
      const allowedSteps=order?['product','variant','quantity','name','phone','delivery','address','confirm']:['who','occasion','budget','style','result'];
      const allowedKeys=order?['product','variant','quantity','name','phone','delivery','area']:['gender','occasion','budget','color','style'];
      if (item.role!=='assistant' || !f || !['order','recommend'].includes(f.kind) || !allowedSteps.includes(f.step) || !f.data || Array.isArray(f.data) || typeof f.data!=='object' || Object.keys(f.data).length>8 || Object.entries(f.data).some(([k,v])=>!allowedKeys.includes(k) || typeof v!=='string' || v.length>160)) throw new Error('invalid request flow');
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
export function sourceExcerpt(text, max = 220) {
  if (text.length <= max) return text.trim();
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 35)).trim() + '…';
}

// Never send an identical visible reply within remembered conversation history.
export function freshReply(result, history = []) {
 const seen=new Set(history.filter(x=>x.role==='assistant').map(x=>x.content.trim().replace(/\s+/g,' ')));
 const original=result.reply.trim();
 if(!seen.has(original.replace(/\s+/g,' ')))return result;
 const fallback=result.kind==='fallback';
 const alternatives=fallback?[
  'Танд сонголт хийхэд тусалъя. Өдөр тутмын эсвэл баярын хувцас сонирхож байна уу?',
  'Хувцас сонголт, размер эсвэл захиалгын аль талаар туслах вэ?',
  'Хэнд зориулж сонгох вэ: өөртөө, хүүхдэд эсвэл бэлгэнд үү?'
 ]:result.kind==='greeting'?['Тавтай морилно уу. Танд ямар сонголт хэрэгтэй байна вэ? 🌿','Таныг сонсож байна. Юуг тодруулах вэ?']:[];
 const starts=['Тодруулж хэлбэл:','Таны асуусан мэдээлэл:','Танд дахин баталгаажуулъя:','Энэ асуултын хувьд:','Гол мэдээлэл нь:','Товчхон тайлбарлая:','Таны сонголтод туслах мэдээлэл:','Дараах байдлаар ойлгож болно:','Асуултад тань хариулахад:','Баттай хэлж болох нь:','Танд хэрэгтэй хэсэг нь:','Үүнийг товч тайлбарлавал:','Таны лавласан зүйл:','Энэ талаар мэдээлэхэд:','Сонирхсон мэдээллийг тань хэлбэл:','Нэмж тодруулбал:','Энд өгч болох мэдээлэл:','Таны асуултад нийцүүлбэл:','Танд тайлбарлахад:','Үндсэн мэдээлэл:','Энэ тухайд:'];
 for(const candidate of [...alternatives,...starts.map(start=>start+' '+original)])if(!seen.has(candidate.trim().replace(/\s+/g,' ')))return {...result,reply:candidate};
 return {...result,reply:'Өмнөх тайлбарын аль хэсгийг өөрөөр тайлбарлах вэ?'};
}
