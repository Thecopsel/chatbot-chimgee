import {directProductUrl,productImage,codesIn} from './product-catalog.js';
// One Messenger card holds the image and short answer; no duplicate text send.
export function productCard(result) {
 if(!result.imageUrl||result.requestHandover)return null;
 const codes=codesIn(result.reply),link=directProductUrl(result.productUrl,result.productUrl,[...codes,result.productId]);
 const image=productImage(result.imageUrl);
 if(!image||result.productUrl&&!link)return null;
 const lines=result.reply.split('\n').filter(line=>line&&!/^https?:\/\//.test(line));
 const title=lines.shift()||'';let subtitle=lines.join('\n');
 if(Array.from(subtitle).length>80)subtitle=lines.filter(line=>!/^Дэлгэрэнгүй/.test(line)).join('\n');
 if(Array.from(title).length>80||Array.from(subtitle).length>80)return null;
 return {attachment:{type:'template',payload:{template_type:'generic',image_aspect_ratio:'square',elements:[{title,subtitle,image_url:image,...(link?{default_action:{type:'web_url',url:link},buttons:[{type:'web_url',url:link,title:'Барааг үзэх'}]}:{})}]}}};
}
