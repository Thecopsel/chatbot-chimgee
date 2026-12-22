import { catalogueData, pageProducts, productReply, codesIn, mentionsProductCode, catalogueEndpoints, directProductUrl, catalogueLinkRules, productLinkFromRules } from './product-catalog.js';
import { detailAccepted, sourceExcerpt } from './conversation.js';
// Owner-authorized public site only. Never forward Meta credentials or execute website code.
import { normalize } from './bot.js';
const ORIGIN = 'https://chimegee.mn';
const LIMIT = 300;
const MAX_BYTES = 1500000;
const json = value => Response.json(value);
export function siteUrl(value, base = ORIGIN) {
  try {
    const url = new URL(value, base);
    if (url.href.length > 300 || url.protocol !== 'https:' || !['chimegee.mn','www.chimegee.mn'].includes(url.hostname) || url.port || url.username || url.password) return null;
    if (/\.(?:jpg|jpeg|png|gif|webp|svg|ico|css|js|pdf|mp4|woff2?|zip)(?:$|\?)/i.test(url.pathname)) return null;
    if (/(?:^|\/)(?:admin|login|logout|account|cart|checkout|wp-admin|wp-login|search)(?:\/|$)/i.test(url.pathname)) return null;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) if (/^(?:utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
    return url.href;
  } catch { return null; }
}
function entities(value) {
  return value.replace(/&#(?:x([\da-f]+)|(\d+));/gi, (_,hex,decimal) => {
    const n = parseInt(hex || decimal,hex ? 16 : 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  }).replace(/&(nbsp|amp|quot|apos|lt|gt);/gi, (_,name) => ({nbsp:' ',amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[name.toLowerCase()]));
}
function clean(value) { return entities(value.replace(/<[^>]+>/g,' ')).replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim(); }
export function parsePage(html, url) {
  const title = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || 'Chimeg Fashion');
  const links = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)].map(match=>siteUrl(entities(match[1]),url)).filter(Boolean);
  const structured = [];
  for (const match of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const visit = (item,depth=0) => {
        if (!item || typeof item !== 'object' || depth > 8) return;
        if (Array.isArray(item)) { for (const x of item.slice(0,100)) visit(x,depth+1); return; }
        const type = [].concat(item['@type'] || []);
        if (type.some(t=>['Product','Article','FAQPage','Question','Organization','LocalBusiness','Store'].includes(t))) {
          for (const key of ['name','headline','description','sku','telephone','openingHours']) if (typeof item[key] === 'string') structured.push(clean(item[key]));
          const offers = [].concat(item.offers || []);
          for (const offer of offers.slice(0,10)) {
            if (offer.price !== undefined) structured.push(`Үнэ: ${offer.price} ${offer.priceCurrency || ''}`);
            if (typeof offer.availability === 'string') structured.push(`Бэлэн байдлын тэмдэглэгээ: ${offer.availability.split('/').pop()}`);
          }
        }
        for (const key of ['@graph','mainEntity','acceptedAnswer']) visit(item[key],depth+1);
        if (typeof item.text === 'string') structured.push(clean(item.text));
      };
      visit(JSON.parse(match[1]));
    } catch { /* Invalid markup is not a verified source. */ }
  }
  const scripts = [...html.matchAll(/<script\b[^>]*src\s*=\s*["']([^"']+)["']/gi)].map(x=>x[1]).slice(0,8);
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] || /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] || html;
  const text = clean(main.replace(/<(script|style|noscript|svg|nav|header|footer|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ').replace(/<!--[^]*?-->/g,' ').replace(/<\/(?:p|div|li|h[1-6]|section|article)>|<br\s*\/?\s*>/gi,'\n'));
  const combined = [...new Set([...structured,text].filter(Boolean))].join('\n\n').slice(0,32000);
  return { products: pageProducts(html,url), title, text: combined, provisional: /жишиг|демо|demo|бодит[^.]{0,80}баталгаажаагүй/i.test(combined), links: [...new Set(links)], scripts, readable: combined.length >= 60, truncated: combined.length === 32000 };
}
function robotRules(text) {
  let active = false; const rules = [];
  for (const line of text.split('\n')) {
    const [key,...parts] = line.split('#')[0].split(':'); const value=parts.join(':').trim();
    if (key.trim().toLowerCase() === 'user-agent') active = value === '*';
    if (active && key.trim().toLowerCase() === 'disallow' && value) rules.push(value);
  }
  return rules;
}
function scriptUrl(value,base) {
 try {const u=new URL(value,base);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['chimegee.mn','www.chimegee.mn'].includes(u.hostname)&&/\.m?js$/.test(u.pathname)?u.href:null;}catch{return null;}
}
async function readPublic(url, fetcher, script = false) {
  const validate = script ? scriptUrl : siteUrl;
  let target = validate(url);
  if (!target) throw new Error('unsafe_url');
  for (let hop=0;hop<5;hop++) {
    const response = await fetcher(target, {redirect:'manual',headers:{'User-Agent':'ChimegeeStoreAssistant/1.0 (+https://chimegee.mn/)','Accept':'text/html,application/xml,text/xml,text/plain'},signal:AbortSignal.timeout(8000)});
    if ([301,302,303,307,308].includes(response.status)) {
      target = validate(response.headers.get('Location'),target);
      if (!target) throw new Error('unsafe_redirect');
      continue;
    }
    if (!response.ok) return { status:response.status,url:target,text:'',type:'' };
    const reader = response.body?.getReader(); let size=0; const chunks=[];
    if (reader) { try { while(true) { const {value,done}=await reader.read(); if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw new Error('page_too_large');}chunks.push(value); } } finally {reader.releaseLock();} }
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return {status:response.status,url:target,text:new TextDecoder().decode(bytes),type:response.headers.get('Content-Type') || ''};
  }
  throw new Error('redirect_limit');
}
const ignore = new Set('site sait saitiin website web websait veebsait vebsait deer deerh tanai tanaih baina bna medeelel talaar une ni n ve be uu yu hed yamar ogooch heleech avah baina bolon'.split(' '));
export function websiteResult(message, history, docs, lookupQuery = message) {
  const coded=productReply(message,history,docs);if(coded)return coded;
  const last=history.findLast(x=>x.role==='assistant');
  const detailed=detailAccepted(message,history);
  const relative=detailed||/^(?:ter|ene|delgerengui|une n(?:i)?|hemjee n(?:i)?|ongo n(?:i)?|material n(?:i)?)$/.test(normalize(lookupQuery));
  const sourceQuery=relative&&last?.topicId?.startsWith('website:')?(last.sourceQuery||history.findLast(x=>x.role==='user')?.content||lookupQuery):lookupQuery;
  const query=normalize(sourceQuery);const words=query.split(' ').filter(w=>w.length>=3&&!ignore.has(w));
  const matches=(text)=>{const normalized=normalize(text),terms=normalized.split(' ');return words.filter(w=>normalized.includes(w)||w.length>=4&&terms.some(t=>t.length>=4&&(w.startsWith(t)||t.startsWith(w))));};
  const previous = relative && last?.topicId?.startsWith('website:') ? last.topicId.slice(8) : null;
  const hits=docs.filter(doc=>!doc.productCode).map(doc=>{
    const title=normalize(doc.title),matched=matches(doc.text);
    const score=previous?(doc.url===previous?100:0):words.length&&matched.length>=Math.ceil(words.length*.65)?matched.length+words.filter(w=>title.includes(w)).length*2:0;
    return {doc,score};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score || a.doc.url.length-b.doc.url.length);
  if (!hits.length) return null;
  const doc=hits[0].doc;
  const provisional=doc.provisional || /жишиг|демо|demo|бодит[^.]{0,80}баталгаажаагүй/i.test(doc.text);
  if(provisional&&/hurgelt|hurguul|une|price|tulbur|payment|butsa|solih|solilt|belen|uldegdel|stock/.test(query))return null;
  const lines=doc.text.split(/\n+/).filter(Boolean);
  const ranked=lines.map((line,index)=>({line,index,score:matches(line).length})).sort((a,b)=>b.score-a.score || a.index-b.index);
  // Keep the factual excerpt near matching terms, without synthesizing absent claims.
  if(!ranked[0]?.score&&!previous)return null;
  const start=ranked[0]?.score?ranked[0].index:0;
  let excerptText=lines.slice(start,start+(detailed?30:4)).join('\n');
  if (!detailed && /\b(?:une|uniin|price|hed)\b/.test(normalize(message))) {
    const priceLine=lines.slice(start,start+5).find(line=>/\d[\d ,.]*(?:₮|\s*MNT)|үнэ\s*[:：]?\s*\d/i.test(line));
    if(priceLine)excerptText=[lines[start],priceLine].filter((line,index,array)=>array.indexOf(line)===index).join('\n');
  }
  const excerpt=sourceExcerpt(excerptText,detailed?3000:220);
  const detailOffered=!detailed && doc.text.length>excerpt.length;
  return {mode:'local',responseVersion: 8,kind:'website',topicId:`website:${doc.url}`,sourceQuery:String(sourceQuery).slice(0,500),suggestions:[],...(detailOffered?{detailOffered:true}:{}),reply:`${provisional ? 'Сайтын баталгаажаагүй жишиг мэдээлэл:' : 'Сайтын мэдээлэл:'}\n${excerpt}\n\n${doc.url}${detailOffered?'\nДэлгэрэнгүй тайлбарлах уу?':''}`};
}
export class WebsiteLibrary {
  constructor(storage,fetcher=fetch){this.storage=storage;this.fetcher=fetcher.bind(globalThis);this.syncing=null;}
  async status(){const m=await this.storage.get('site:meta')||{};return {state:m.state||'not_synced',catalogueVersion:7,productCount:m.productCount||0,sampleProductCodes:m.sampleProductCodes||[],linkedProductCount:m.linkedProductCount||0,productImageCount:m.productImageCount||0,linkRules:m.linkRules||[],routeKeys:m.routeKeys||[],productFields:m.productFields||[],productFieldTypes:m.productFieldTypes||[],refreshIntervalHours:1,refreshMinute:0,timezone:'Asia/Ulaanbaatar',pageCount:m.count||0,pendingPageCount:m.queue?.length||0,lastSync:m.lastSync||null,coverageComplete:m.complete===true,failedPageCount:m.failed||0,scriptOnlyPageCount:m.scriptOnly||0,imagesRead:false, ...(m.httpStatus?{httpStatus:m.httpStatus}:{}),sampleSources:m.sampleSources||[]};}
  sync(){if(!this.syncing)this.syncing=this.refresh().finally(()=>{this.syncing=null;});return this.syncing;}
  async refresh(){
    const old=await this.storage.get('site:meta')||{};
    if(old.attemptAt && Date.now()-old.attemptAt<60000)return this.status();
    let meta={...old,attemptAt:Date.now()};await this.storage.put('site:meta',meta);
    try {
      let queue=meta.queue||[],seen=meta.seen||[],generation=meta.generation||Date.now(),rules=meta.rules||[];
      if (!queue.length) {queue=[ORIGIN+'/',ORIGIN+'/sitemap.xml'];seen=[];generation=Date.now();meta.failed=0;meta.scriptOnly=0;meta.complete=false;meta.assetsSeen=[];meta.apiSeen=[];}
      if(!meta.robotsAt || Date.now()-meta.robotsAt>3600000){
        const robots=await readPublic(ORIGIN+'/robots.txt',this.fetcher);
        if(robots.status===403)throw new Error('robots_forbidden');
        if(robots.status===200){rules=robotRules(robots.text);for(const match of robots.text.matchAll(/^sitemap:\s*(.+)$/gim)){const url=siteUrl(match[1].trim());if(url&&!queue.includes(url))queue.push(url);}}
        meta.robotsAt=Date.now();
      }
      const enqueue=url=>{if(url && !seen.includes(url) && !queue.includes(url) && seen.length+queue.length<LIMIT)queue.push(url);};
      for(let pass=0;pass<24 && queue.length;pass++){
        const url=queue.shift();if(seen.includes(url))continue;seen.push(url);
        if(rules.some(rule=>new URL(url).pathname.startsWith(rule.replace(/\*.*$/,'')))){meta.failed=(meta.failed||0)+1;continue;}
        let source;
        try{source=await readPublic(url,this.fetcher);}catch{meta.failed=(meta.failed||0)+1;continue;}
        if(source.status!==200){
          if(url===ORIGIN+'/'){meta.httpStatus=source.status;throw new Error('website_unavailable');}
          if(source.status===404 || source.status===410)await this.storage.delete('site:doc:'+url);
          if(!/sitemap.*\.xml/.test(url))meta.failed=(meta.failed||0)+1;
          continue;
        }
        if(source.type.includes('xml') || /^\s*<\?xml|<urlset\b|<sitemapindex\b/i.test(source.text)){
          for(const match of source.text.matchAll(/<loc[^>]*>([\s\S]*?)<\/loc>/gi))enqueue(siteUrl(entities(match[1].trim()),source.url));
          continue;
        }
        if(!source.type.includes('html')){meta.failed=(meta.failed||0)+1;continue;}
        const page=parsePage(source.text,source.url);
        for(const link of page.links)enqueue(link);
        const products=[...page.products];
        meta.routeKeys=[...new Set([...(meta.routeKeys||[]),...[...source.text.matchAll(/\.(?:get|set)\(\s*["']([A-Za-z_]{1,30})["']/g)].map(m=>m[1])])].slice(0,40);
        for(const script of source.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
          if(!/\bsrc\s*=|application\/(?:ld\+)?json/i.test(script[1]))meta.linkRules=[...catalogueLinkRules(script[2]),...(meta.linkRules||[])].slice(0,5);
        }
        if(!(meta.assetsSeen||[]).length) {
          const assets=page.scripts.map(src=>scriptUrl(src,source.url)).filter(Boolean).slice(0,3);
          meta.assetsSeen=assets;
          for(const asset of assets) {
            try { const data=await readPublic(asset,this.fetcher,true); if(data.status===200){
              meta.routeKeys=[...new Set([...(meta.routeKeys||[]),...[...data.text.matchAll(/\.(?:get|set)\(\s*["']([A-Za-z_]{1,30})["']/g)].map(m=>m[1])])].slice(0,40);
              meta.linkRules=[...catalogueLinkRules(data.text),...(meta.linkRules||[])].slice(0,5);
              products.push(...catalogueData(data.text,source.url,{javascript:true}));
              for(const endpoint of catalogueEndpoints(data.text,source.url)) {
                if((meta.apiSeen||[]).includes(endpoint))continue;
                meta.apiSeen=[...(meta.apiSeen||[]),endpoint];
                if(rules.some(rule=>new URL(endpoint).pathname.startsWith(rule.replace(/\*.*$/,''))))continue;
                try{const api=await readPublic(endpoint,this.fetcher);if(api.status===200)products.push(...catalogueData(api.text,source.url));}catch{}
              }
            } }catch{}
          }
        }
        for(const product of products) {
          meta.productFieldTypes=[...new Set([...(meta.productFieldTypes||[]),...product.fieldTypes])];
          meta.productFields=[...new Set([...(meta.productFields||[]),...product.fields])].slice(0,80);
          const key='site:doc:product:'+product.code;
          const prior=await this.storage.get(key);
          if(prior?.generation===generation && prior.text.length>product.text.length)continue;
          await this.storage.put(key,{url:product.url||productLinkFromRules(product,meta.linkRules)||page.links.map(link=>directProductUrl(link,source.url,[product.code,product.id])).find(Boolean)||null,imageUrl:product.imageUrl,productId:product.id,title:product.name,productCode:product.code,text:product.text,provisional:product.provisional,generation,checkedAt:new Date().toISOString()});
        }
        if(/just a moment|attention required|access denied/i.test(page.title)){meta.failed=(meta.failed||0)+1;continue;}
        if(!page.readable){meta.scriptOnly=(meta.scriptOnly||0)+1;continue;}
        if(page.truncated)meta.failed=(meta.failed||0)+1;
        await this.storage.put('site:doc:'+url,{url:source.url,title:page.title.slice(0,200),text:page.text,provisional:page.provisional,generation,checkedAt:new Date().toISOString()});
      }
      const records=await this.storage.list({prefix:'site:doc:',limit:LIMIT});
      // Remove pages no longer discoverable only after a successful full crawl.
      if(!queue.length && !meta.failed && !meta.scriptOnly && seen.length<LIMIT){for(const[key,doc]of records)if(doc.generation!==generation){await this.storage.delete(key);records.delete(key);}}
      meta={...meta,catalogueVersion:7,queue,seen,generation,rules,state:records.size?'ready':'no_readable_pages',count:records.size,linkedProductCount:[...records.values()].filter(d=>d.productCode&&d.url).length,productImageCount:[...records.values()].filter(d=>d.productCode&&d.imageUrl).length,productCount:[...records.values()].filter(d=>d.productCode).length,sampleProductCodes:[...records.values()].filter(d=>d.productCode).slice(0,20).map(d=>d.productCode),lastSync:new Date().toISOString(),complete:!queue.length&&!meta.failed&&!meta.scriptOnly&&seen.length<LIMIT,sampleSources:[...records.values()].slice(0,8).map(d=>({title:d.title,url:d.url}))};
    }catch{meta={...meta,state:'website_fetch_error'};}
    await this.storage.put('site:meta',meta);return this.status();
  }
  async fetch(request){
    const path=new URL(request.url).pathname;
    if(path==='/website-sync')return json(await this.sync());
    if(path==='/website-status')return json(await this.status());
    const meta=await this.storage.get('site:meta');
    if(meta?.state!=='ready'||!meta.lastSync||Date.now()-Date.parse(meta.lastSync)>24*3600000)return json({result:null});
    if(path==='/website-product'){
      const code=new URL(request.url).searchParams.get('code');
      const doc=await this.storage.get('site:doc:product:'+code);
      return json({product:doc&&!doc.provisional&&Date.now()-Date.parse(doc.checkedAt)<24*3600000?doc:null});
    }
    if(path==='/website-catalogue'){
      const records=await this.storage.list({prefix:'site:doc:product:',limit:LIMIT});
      return json({products:[...records.values()].filter(d=>!d.provisional&&Date.now()-Date.parse(d.checkedAt)<24*3600000).map(d=>({code:d.productCode,name:d.title,text:d.text}))});
    }
    const {message,history=[],lookupQuery}=await request.json();const docs=await this.storage.list({prefix:'site:doc:',limit:LIMIT});
    return json({result:websiteResult(message,history,[...docs.values()].filter(d=>Date.now()-Date.parse(d.checkedAt)<24*3600000),lookupQuery || message)});
  }
}
export async function answerWithWebsite(message,history,result,env){
  const q=normalize(message),last=history.findLast(x=>x.role==='assistant');
  const explicit=/\b(?:sait|saitiin|site|website|websait|veebsait|vebsait|chimegee mn)\b/.test(q);
  const eligible=mentionsProductCode(message)||last?.topicId?.startsWith('product:')||['fallback','website','shopping'].includes(result.kind)||['shop-7','shop-8'].includes(result.topicId)||/^(?:styles|clothes|details|orders)-/.test(result.topicId||'')||last?.topicId?.startsWith('website:')||explicit;
  if(!eligible||!env.MESSAGE_SESSIONS)return result;
  try{const stub=env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('website-library'));const response=await stub.fetch('https://internal/website-search',{method:'POST',body:JSON.stringify({message,lookupQuery:result.catalogQuery || message,history})});const data=await response.json();if(data.result)return data.result;}catch{/* A website failure must not stop a customer reply. */}
  if(explicit && result.topicId!=='shop-5')return {...result,kind:'website_unavailable',suggestions:[],reply:'Сайтаас тохирох мэдээлэл олдсонгүй. Загварын нэр эсвэл кодыг бичээрэй. https://chimegee.mn/'};
  return result;
}
