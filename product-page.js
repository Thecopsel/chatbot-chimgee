import store from './data/store.json' with { type: 'json' };
import {codesIn,productImage,directProductUrl,productPageUrl,displayProductText} from './product-catalog.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function productPage(request,env,headers){
 const url=new URL(request.url),match=/^\/products\/([^/]+)\/?$/.exec(url.pathname);
 if(!match||request.method!=='GET')return null;
 let code;try{code=decodeURIComponent(match[1]).toUpperCase();}catch{return new Response('Бараа олдсонгүй',{status:404});}
 if(codesIn(code).length!==1||codesIn(code)[0]!==code)return new Response('Бараа олдсонгүй',{status:404});
 if(!env.MESSAGE_SESSIONS)return new Response('Түр хүлээнэ үү',{status:503});
 const stub=env.MESSAGE_SESSIONS.get(env.MESSAGE_SESSIONS.idFromName('website-library'));
 const response=await stub.fetch('https://internal/website-product?code='+encodeURIComponent(code));
 const {product}=await response.json();
 const title=product?`${code} · ${product.title}`:`${code} · Бараа олдсонгүй`;
 const image=product&&productImage(product.imageUrl);
 const source=product&&directProductUrl(product.url,'https://chimegee.mn/',[code,product.productId]);
 const facts=product?displayProductText(product.text).split('\n').slice(1).map(line=>`<p>${escape(line)}</p>`).join(''):'<p>Энэ барааны шинэ мэдээлэл одоогоор байхгүй байна. Чимгээ · <a href="tel:99129016">9912 9016</a>.</p>';
 const checked=product?.checkedAt?new Date(product.checkedAt).toLocaleString('mn-MN',{timeZone:'Asia/Ulaanbaatar'}):'';
 const html=`<!doctype html><html lang="mn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} | CHIMEG FASHION</title><link rel="stylesheet" href="/product.css"><link rel="canonical" href="${escape(productPageUrl(code))}">${image?`<meta property="og:image" content="${escape(image)}">`:''}<meta property="og:title" content="${escape(title)}"></head><body><header><a href="https://chimegee.mn/">CHIMEG FASHION</a><span>Монгол үндэсний хувцас</span></header><main><section class="photo">${image?`<img src="${escape(image)}" alt="${escape(title)}">`:'<span>CHIMEG FASHION</span>'}</section><section class="details"><small>Код: ${escape(code)}</small><h1>${escape(product?.title||'Бараа олдсонгүй')}</h1><div class="facts">${facts}</div>${product?`<a class="button" href="${escape(store.orderUrl)}">Захиалгын хүсэлт илгээх</a>`:''}${source?`<a class="source" href="${escape(source)}">Сайт дээрх барааг үзэх ↗</a>`:'<a class="source" href="https://chimegee.mn/">Албан ёсны сайт ↗</a>'}<p class="contact">Чимгээ · <a href="tel:99129016">9912 9016</a></p>${checked?`<footer>Эх сурвалж: chimegee.mn<br>Шинэчилсэн: ${escape(checked)}<br>Мэдээлэл цаг тутам шинэчлэгдэнэ.</footer>`:''}</section></main></body></html>`;
 return new Response(html,{status:product?200:404,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}
