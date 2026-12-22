const form = document.querySelector('#chat-form');
const input = document.querySelector('#message');
const messages = document.querySelector('#messages');
const send = document.querySelector('#send');
const status = document.querySelector('#status');
const clear = document.querySelector('#clear');
const suggestions = document.querySelector('.suggestions');
const catalogNode = document.querySelector('#catalog');
const search = document.querySelector('#topic-search');
let history = [];
let busy = false;
let catalog = [];
function add(role, text) {
  const article = document.createElement('article');
  article.className = `message ${role}`;
  const avatar = document.createElement('span');
  avatar.className = 'avatar';
  avatar.textContent = '✦';
  const body = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = role === 'user' ? 'Та' : 'Чимгээ';
  const content = document.createElement('p');
  content.textContent = text;
  body.append(name, content);
  article.append(avatar, body);
  messages.append(article);
  messages.scrollTop = messages.scrollHeight;
  return content;
}
function topicButton(title) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = title;
  button.dataset.topic = title;
  button.disabled = busy;
  button.addEventListener('click', () => {
    if (busy) return;
    input.value = title;
    form.requestSubmit();
  });
  return button;
}
function showSuggestions(titles) { suggestions.replaceChildren(); }
function setBusy(value) {
  busy = value;
  send.disabled = clear.disabled = busy;
  document.querySelectorAll('[data-topic]').forEach(button => { button.disabled = busy; });
}
function renderCatalog() {
  const term = search.value.toLocaleLowerCase().trim();
  catalogNode.replaceChildren();
  let count = 0;
  for (const category of catalog) {
    const matches = category.topics.filter(topic => [category.title, topic.title, ...topic.keywords].some(value => value.toLocaleLowerCase().includes(term)));
    if (!matches.length) continue;
    count += matches.length;
    const details = document.createElement('details');
    details.open = Boolean(term);
    const summary = document.createElement('summary');
    summary.textContent = `${category.shop ? '✦ ' : ''}${category.title} · ${matches.length}`;
    const list = document.createElement('div');
    list.className = 'topic-list';
    list.append(...matches.map(topic => topicButton(topic.title)));
    details.append(summary, list);
    catalogNode.append(details);
  }
  if (!count) catalogNode.textContent = 'Сэдэв олдсонгүй. Өөр түлхүүр үгээр хайх эсвэл чатад бүтэн асуулт бичээрэй.';
}
fetch('/api/topics').then(response => {
  if (!response.ok) throw new Error('catalog unavailable');
  return response.json();
}).then(data => {
  catalog = data.categories;
  status.textContent = '● Мэдээллийн сан';
  document.querySelector('#topic-count').textContent = `${data.topicCount} сэдэв`;
  renderCatalog();
}).catch(() => { status.textContent = 'Холболтгүй'; catalogNode.textContent = 'Сэдвүүдийг ачаалж чадсангүй. Хуудсыг шинэчилж оролдоорой.'; });
search.addEventListener('input', renderCatalog);
showSuggestions(['Дээлийн загвар, төрлүүд', 'Бүтээгдэхүүний үнэ', 'Размер ба хэмжээс', 'Захиалга өгөх', 'Оёдлын салоны асуултууд']);
form.addEventListener('submit', async event => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message || busy) return;
  setBusy(true);
  add('user', message);
  input.value = '';
  const reply = add('assistant', 'Түр хүлээнэ үү…');
  try {
    const response = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, history }), signal: AbortSignal.timeout(15000) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Алдаа гарлаа.');
    reply.textContent = data.reply;
    if(data.imageUrl && /^https:\/\//.test(data.imageUrl)) {
      const image=document.createElement('img');image.src=data.imageUrl;image.alt='Барааны зураг';image.loading='lazy';image.style.maxWidth='100%';image.style.maxHeight='360px';image.style.objectFit='contain';
      if(data.productUrl && /^https:\/\/(?:(?:www\.)?chimegee\.mn|chatbot-chimgee\.anarbayr444\.workers\.dev)(?:\/|$)/.test(data.productUrl)){const link=document.createElement('a');link.href=data.productUrl;link.target='_blank';link.rel='noopener noreferrer';link.append(image);reply.after(link);}else reply.after(image);
    }
    status.textContent = '● Мэдээллийн сан';
    showSuggestions(data.suggestions || ['Цэс']);
    history = [...history, { role: 'user', content: message }, { role: 'assistant', content: data.reply.slice(0, 4000), choices: data.suggestions || [], ...(data.topicId ? { topicId: data.topicId } : {}), ...(data.detailOffered ? {detailOffered:true} : {}), ...(data.handoverOffered ? {handoverOffered:true} : {}), ...(data.sourceQuery?{sourceQuery:data.sourceQuery}:{}), ...(data.flow ? {flow:data.flow} : {}) }].slice(-12);
  } catch (error) {
    reply.textContent = error.name === 'TimeoutError' ? 'Хариу удаж байна. Та дахин оролдоно уу.' : ['TypeError', 'SyntaxError'].includes(error.name) ? 'Одоогоор холбогдож чадсангүй. Та интернетээ шалгаад дахин оролдоорой.' : error.message;
    if (!input.value) input.value = message;
  } finally {
    setBusy(false);
    messages.scrollTop = messages.scrollHeight;
    input.focus();
  }
});
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); }
});
clear.addEventListener('click', () => {
  history = [];
  messages.replaceChildren();
  showSuggestions(['Дээлийн загвар, төрлүүд', 'Бүтээгдэхүүний үнэ', 'Размер ба хэмжээс', 'Захиалга өгөх', 'Оёдлын салоны асуултууд']);

  input.focus();
});
