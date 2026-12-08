import { normalize } from './language.js';
import { parse } from 'acorn';

// Parse data literals only. Never execute site JavaScript or evaluate expressions.
export function codesIn(value) {
 return [...new Set([...String(value).normalize('NFKC').replace(/https?:\/\/\S+/gi,'').matchAll(/(?:^|[^\p{L}\p{N}])([a-z]{1,6}[-_]?\d{1,8})(?![\p{L}\p{N}])/giu)].map(m=>m[1].toUpperCase()))];
}
export function mentionsProductCode(value){return codesIn(value).length>0||/(?:^|[^\p{L}\p{N}])[A-Za-zА-Яа-яёөүӨҮ]{1,6}[ _-]*\d{1,8}(?:ийн|ын|ний|ны|iin|yn|nii|iig)?(?![\p{L}\p{N}])/iu.test(String(value).normalize('NFKC'));}
function stockLabel(value){return value.split(/\s*[:/]\s*/).map(x=>/^default$/i.test(x)?'Үндсэн':x).join(' / ');}
export function displayProductText(text){return text.split('\n').map(line=>line.replace(/^(.+):\s*(\d+) ширхэг$/,(_,label,count)=>stockLabel(label)+': '+count+' ширхэг')).join('\n');}
function compactStock(lines){
 const groups=new Map(),other=[];
 for(const line of lines){const match=/^(.+):\s*(\d+) ширхэг$/.exec(line);if(!match||/Нийт үлдэгдэл/.test(match[1])){other.push(line);continue;}const parts=stockLabel(match[1]).split(' / '),size=parts.pop(),color=parts.join(' / ');if(!groups.has(color))groups.set(color,[]);groups.get(color).push(size+' — '+match[2]);}
 return [...other,...[...groups].map(([color,values])=>(color?color+': ':'')+values.join(', ')+' ширхэг')];
}
const scalar=v=>typeof v==='string'?v.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,1800):typeof v==='number'&&Number.isFinite(v)?String(v):'';
const first=(obj,keys)=>keys.map(k=>scalar(obj[k])).find(Boolean)||'';
export function productPageUrl(code) {return 'https://chatbot-chimgee.anarbayr444.workers.dev/products/'+encodeURIComponent(code);}
export function directProductUrl(value,base='https://chimegee.mn/',identifiers=[]) {
 if(typeof value!=='string'||!value.trim())return null;
 try {
  const url=new URL(value,base);
  if(url.protocol!=='https:'||!['chimegee.mn','www.chimegee.mn','chatbot-chimgee.anarbayr444.workers.dev'].includes(url.hostname)||url.username||url.password||url.port)return null;
  const ids=identifiers.filter(Boolean).map(x=>String(x).toLowerCase());
  const parts=[...url.pathname.split('/'),...url.searchParams.values(),...new URLSearchParams(url.hash.slice(1)).values(),url.hash.slice(1)].map(x=>{try{return decodeURIComponent(x).toLowerCase();}catch{return '';}});
  const identifiesProduct=parts.some(part=>ids.includes(part)||ids.some(id=>part.endsWith('-'+id)));
  if(!identifiesProduct||/^\/order(?:[/.]|$)/i.test(url.pathname))return null;
  return url.href;
 }catch{return null;}
}
function product(obj,url){
 const name=first(obj,['name','title','productName']);
 const code=first(obj,['sku','code','productCode','product_code','id']);
 if(!name||codesIn(code).length!==1||codesIn(code)[0]!==code.toUpperCase())return null;
 const offers=[].concat(obj.offers||[]),offer=offers[0]||{};
 const price=first(obj,['price','salePrice'])||scalar(offer.price);
 const currency=first(obj,['currency','priceCurrency'])||scalar(offer.priceCurrency)||'MNT';
 const list=v=>Array.isArray(v)?v.map(x=>scalar(x)||first(x||{},['name','label','size','value'])).filter(Boolean).slice(0,30).join(', '):scalar(v);
 const stock=first(obj,['stock','stockQuantity','quantity','inventory']);
 const availability=first(obj,['availability'])||scalar(offer.availability);
 const sizes=list(obj.sizes||obj.availableSizes||obj.size),colors=list(obj.colors||obj.colours||obj.color);
 const description=first(obj,['description','details','about','summary'])||list(obj.description),material=first(obj,['material','fabric','composition'])||list(obj.material),care=first(obj,['care','careInstructions','care_instructions'])||list(obj.care);
 if(!price&&!description&&!sizes&&!stock&&!availability)return null;
 const id=first(obj,['id','productId']);
 const source=[obj.url,obj.href,obj.productUrl,obj.permalink,offer.url,url].map(value=>directProductUrl(value,url,[code,id])).find(Boolean)||null;
 const variants=Array.isArray(obj.variants)?obj.variants.slice(0,40).map(v=>{const label=[first(v,['size']),first(v,['color','colour'])].filter(Boolean).join(' / '),n=first(v,['stock','quantity','stockQuantity']);return label&&n?`${label}: ${n} ширхэг`:'';}).filter(Boolean):[];
 const stockLines=[];
 const stockMap=(value,path=[],depth=0)=>{
  if(depth>4||!value||typeof value!=='object')return;
  for(const [key,v]of Object.entries(value).slice(0,50)){
   if(['__proto__','constructor','prototype'].includes(key))continue;
   const label=[...path,key];
   if((typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v))&&Number(v)>=0&&Number.isInteger(Number(v)))stockLines.push(`${label.join(' / ')}: ${v} ширхэг`);
   else if(v&&typeof v==='object')stockMap(v,label,depth+1);
  }
 };
 for(const key of ['stock','inventory','stockBySize','stockByVariant','inventoryBySize','sizeStock','stocks','quantities'])stockMap(obj[key]);
 variants.push(...stockLines);
 const lines=[`${code.toUpperCase()} · ${name}`,price?`Үнэ: ${price} ${currency==='MNT'?'₮':currency}`:'',sizes?`Размер: ${sizes}`:'',colors?`Өнгө: ${colors}`:'',stock?`Нийт үлдэгдэл: ${stock} ширхэг`:'',availability?`Бэлэн байдал: ${availability.split('/').pop()}`:'',...new Set(variants),description,material?`Материал: ${material}`:'',care?`Арчилгаа: ${care}`:''].filter(Boolean);
 return {code:code.toUpperCase(),name,id,url:source,imageUrl:productImage(obj.image||obj.imageUrl||obj.images?.[0],url),fields:Object.keys(obj).slice(0,40),fieldTypes:['stock','material','description','care'].map(k=>k+':'+(obj[k]===null?'null':Array.isArray(obj[k])?'array':typeof obj[k])),text:lines.join('\n'),provisional:obj.demo===true||obj.isDemo===true||obj.provisional===true||/жишиг|баталгаажаагүй|\bdemo\b/i.test(description)};
}
export function catalogueData(source,url,{javascript=false}={}){
 const found=new Map();let visited=0;
 const visit=(value,depth=0)=>{if(!value||typeof value!=='object'||depth>16||++visited>100000)return;if(Array.isArray(value)){for(const v of value.slice(0,2000))visit(v,depth+1);return;}const p=product(value,url);if(p){const prior=found.get(p.code);if(!prior||p.text.length>prior.text.length)found.set(p.code,p);}for(const [key,v]of Object.entries(value))if(!['__proto__','constructor','prototype'].includes(key))visit(v,depth+1);};
 if(!javascript){try{visit(typeof source==='string'?JSON.parse(source):source);}catch{}return [...found.values()];}
 try{
  const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'});
  const bindings=new Map();
  for(const statement of ast.body){const decl=statement.type==='ExportNamedDeclaration'?statement.declaration:statement;if(decl?.type==='VariableDeclaration')for(const d of decl.declarations)if(d.id.type==='Identifier')bindings.set(d.id.name,d.init);}
  const resolving=new Set();let insideFunction=0;
  const literal=(node,depth=0)=>{if(!node||depth>16)return undefined;if(node.type==='Literal')return node.value;
   if(node.type==='Identifier'&&!insideFunction&&bindings.has(node.name)&&!resolving.has(node.name)){resolving.add(node.name);const v=literal(bindings.get(node.name),depth+1);resolving.delete(node.name);return v;}
   if(node.type==='MemberExpression'&&!node.optional){const o=literal(node.object,depth+1),key=node.computed?literal(node.property,depth+1):node.property.name;return o&&typeof o==='object'&&typeof key==='string'&&!['__proto__','constructor','prototype'].includes(key)&&Object.hasOwn(o,key)?o[key]:undefined;}
   if(node.type==='UnaryExpression'&&node.operator==='-'&&typeof node.argument?.value==='number')return -node.argument.value;if(node.type==='ArrayExpression')return node.elements.slice(0,2000).map(n=>literal(n,depth+1));if(node.type==='ObjectExpression'){const obj=Object.create(null);for(const prop of node.properties){if(prop.type!=='Property'||prop.computed||prop.kind!=='init')continue;const key=prop.key.name??prop.key.value;if(['__proto__','constructor','prototype'].includes(key))continue;obj[key]=literal(prop.value,depth+1);}return obj;}return undefined;};
  let nodes=0;const walk=node=>{if(!node||typeof node!=='object'||++nodes>250000)return;if(node.type==='ObjectExpression'){const p=product(literal(node),url);if(p){const prior=found.get(p.code);if(!prior||p.text.length>prior.text.length)found.set(p.code,p);}}
   if(node.type==='CallExpression'&&node.callee?.object?.name==='JSON'&&node.callee?.property?.name==='parse'&&typeof node.arguments?.[0]?.value==='string'){try{visit(JSON.parse(node.arguments[0].value));}catch{}}
   const fn=/^(?:Function|ArrowFunction)/.test(node.type||'');if(fn)insideFunction++;for(const v of Object.values(node)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}if(fn)insideFunction--;};walk(ast);
 }catch{}
 return [...found.values()].slice(0,1000);
}
export function pageProducts(html,url){
 const products=[];
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  const json=/type\s*=\s*["']application\/(?:ld\+)?json["']/i.test(m[1]);
  if(!/\bsrc\s*=/i.test(m[1]))products.push(...catalogueData(m[2],url,{javascript:!json}));
 }
 return products;
}
export function productReply(message,history,docs){
 const last=history.findLast(t=>t.role==='assistant');
 const explicit=codesIn(message);
 const prior=last?.topicId?.startsWith('product:')?last.topicId.slice(8):null;
 const query=normalize(message);
 const availability=/\b(?:baigaa|bnu|baina)\b/.test(query)&&!/une|price|hed|material|archil|operator|ajiltan|hun /.test(query);
 const follow=/^(?:(?:xxxs|xxs|xs|s|m|l|xl|xxl|xxxl)(?:\s|$)|tiim|yes|une|hed|razmer|size|ongo|ungu|material|uldegdel|belen|delgerengui|archil|care|zurag|zurg|photo|image)/i.test(query)||Boolean(prior)&&/^(?:(?:ene|ter) (?:hed|une)|(?:baigaa|bnu|baina)(?: |$))/.test(query);
 const known=docs.filter(d=>d.productCode).filter(d=>{
  const parts=/^([A-Z]+)([-_]?)(\d+)$/i.exec(d.productCode);if(!parts)return false;
  const pattern='(?:^|[^\\p{L}\\p{N}])'+normalize(parts[1])+'\\s*'+parts[2]+'\\s*'+parts[3]+'(?:iin|yn|nii|iig)?(?![\\p{L}\\p{N}])';
  return new RegExp(pattern,'iu').test(query);
 });
 const code=explicit.length===1?explicit[0]:!explicit.length&&known.length===1?known[0].productCode:!explicit.length&&follow?prior:null;
 if(!code)return null;
 const product=docs.find(d=>d.productCode===code);
 if(!product)return {mode:'local',responseVersion:8,kind:'website_unavailable',topicId:`product:${code}`,suggestions:[],reply:`${code} кодын баталгаатай мэдээлэл сайтаас одоогоор олдсонгүй. Чимгээ · 9912 9016.`,requestHandover:true};
 if(product.provisional)return {mode:'local',responseVersion:8,kind:'website_unavailable',topicId:`product:${code}`,suggestions:[],reply:`${code} кодын мэдээлэл сайт дээр жишиг гэж тэмдэглэгдсэн байна. Чимгээ · 9912 9016-д баталгаажуулна уу.`,requestHandover:true};
 const productUrl=product.url||productPageUrl(code);
 const detailed=/\bdelgerengui\b/.test(query)||last?.detailOffered&&/^(tiim|yes)/i.test(query);
 const lines=displayProductText(product.text).split('\n');
 const size=/(?:^|\s)(xxxs|xxs|xs|s|m|l|xl|xxl|xxxl)(?=$|\s)/i.exec(query)?.[1]?.toUpperCase();
 const inventory=/uldegdel|belen|stock/.test(query)||availability||Boolean(size)&&!/une|price|hed|material|ongo|ungu|care|archil/.test(query);

 let wanted=inventory?/^(?:Нийт үлдэгдэл|Бэлэн байдал)|:\s*\d+ ширхэг$/:/razmer|size|hemje/.test(query)?/^Размер/:/ongo|ungu|color/.test(query)?/^Өнгө/:/material|fabric/.test(query)?/^Материал/:/archil|care/.test(query)?/^Арчилгаа/:/une|hed|price/.test(query)?/^Үнэ/:/^(Үнэ|Размер|Нийт үлдэгдэл|Бэлэн байдал)/;
 const photo=/zurag|zurg|photo|image/.test(query);
 let details=lines.slice(1).filter(l=>wanted.test(l));
 if(inventory&&size)details=details.filter(line=>new RegExp('(?:^| / )'+size+':','i').test(line));
 if(inventory&&!detailed)details=compactStock(details);
 const body=photo?[lines[0],'Загварын зураг.']:detailed?lines: [lines[0],...(details.length?details:['Энэ мэдээлэл сайтад тодорхой бичигдээгүй байна. Чимгээ · 9912 9016.'])];
 const missing=!photo&&!detailed&&!details.length;
 const detailOffered=!photo&&!missing&&!detailed&&lines.some(l=>!body.includes(l));
 return {mode:'local',responseVersion:8,kind:'website',topicId:`product:${code}`,suggestions:[],...(product.imageUrl?{imageUrl:product.imageUrl}:{}),...(product.productId?{productId:product.productId}:{}),productUrl,...(missing?{requestHandover:true}:{}),...(detailOffered?{detailOffered:true}:{}),reply:body.join('\n')+`\n${productUrl}`+(detailOffered?'\nДэлгэрэнгүй мэдээлэл авах уу?':'')};
}

// Only public catalogue endpoints explicitly named by the storefront; no arbitrary fetch calls.
export function catalogueEndpoints(source,base) {
 const found=[];
 for(const match of source.matchAll(/["'`]((?:https:\/\/(?:www\.)?chimegee\.mn)?\/api\/(?:products|catalog|catalogue|storefront\/products)(?:\?[^"'` ]{0,150})?)["'`]/gi)) {
  try {const u=new URL(match[1],base);if(u.protocol==='https:'&&['chimegee.mn','www.chimegee.mn'].includes(u.hostname)&&!u.username&&!u.password&&!u.port)found.push(u.href);}catch{}
 }
 return [...new Set(found)].slice(0,3);
}

export function productImage(value,base='https://chimegee.mn/') {
 const raw=typeof value==='string'?value:value?.url||value?.src;
 if(!raw)return null;
 try{const u=new URL(raw,base);if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(u.hostname)||/\.(?:local|internal)$/.test(u.hostname))return null;return u.href;}catch{return null;}
}
// Infer only URL patterns that are actually written/read by the public storefront code.
export function catalogueLinkRules(source) {
 const rules=[];
 for(const m of source.matchAll(/\.set\(\s*["'](product|productId|product_id|sku|item|pid|p|id)["']\s*,\s*[\w$]+\.(id|sku|code)\s*\)/g)) {
  const key=m[1],read=new RegExp('\\.get\\(\\s*["\\\']'+key+'["\\\']\\s*\\)');
  if(key==='id'){const context=source.slice(Math.max(0,m.index-200),m.index+200),view=/\.set\(\s*["']view["']\s*,\s*["'](product|item)["']/.exec(context)?.[1];if(view)rules.push({parameter:key,field:m[2],view});}
  else rules.push({parameter:key,field:m[2]});
 }
 for(const m of source.matchAll(/["'`]((?:https:\/\/(?:www\.)?chimegee\.mn)?\/?\?[^"'`\s]{0,120}(?:product|productId|product_id|sku|item|pid|p)=)["'`]\s*\+\s*(?:encodeURIComponent\(\s*)?[\w$]+\.(id|sku|code)/g))rules.push({prefix:m[1],field:m[2]});
 try {
  const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'});
  const functions=new Map(),duplicateNames=new Set();let collected=0;
  const register=(name,fn)=>{if(!name)return;if(functions.has(name)){duplicateNames.add(name);functions.delete(name);}else if(!duplicateNames.has(name))functions.set(name,fn);};
  const collect=node=>{if(!node||typeof node!=='object'||++collected>250000)return;if(node.type==='FunctionDeclaration')register(node.id?.name,node);if(node.type==='VariableDeclarator'&&node.id.type==='Identifier'&&['ArrowFunctionExpression','FunctionExpression'].includes(node.init?.type))register(node.id.name,node.init);for(const v of Object.values(node)){if(Array.isArray(v))v.forEach(collect);else if(v&&typeof v==='object')collect(v);}};collect(ast);
  let buildDepth=0;
  const build=(node,scope={})=>{
   if(!node||buildDepth>12)return null;
   if(node.type==='Identifier')return scope[node.name]??(['id','productId','product_id'].includes(node.name)?'__ITEM_ID__':['sku','code'].includes(node.name)?'__ITEM_SKU__':null);
   if(node.type==='Literal'&&typeof node.value==='string')return node.value;
   if(node.type==='MemberExpression'&&!node.computed){if(['id','sku','code'].includes(node.property.name))return '__ITEM_'+node.property.name.toUpperCase()+'__';if(['origin','pathname','href'].includes(node.property.name)&&/^(?:window\.)?location$/.test(source.slice(node.object.start,node.object.end)))return node.property.name==='origin'?'https://chimegee.mn':node.property.name==='pathname'?'/':'https://chimegee.mn/';}
   if(node.type==='NewExpression'&&node.callee?.name==='URLSearchParams'&&node.arguments[0]?.type==='ObjectExpression'){
    const params=new URLSearchParams();for(const p of node.arguments[0].properties){if(p.type!=='Property'||p.computed)return null;const key=p.key.name??p.key.value,value=build(p.value,scope);if(value===null)return null;params.set(key,value);}return params.toString();
   }
   if(node.type==='NewExpression'&&node.callee?.name==='URL'){const value=build(node.arguments[0],scope),base=node.arguments[1]?build(node.arguments[1],scope):'https://chimegee.mn/';if(value===null||base===null)return null;try{return new URL(value,base).href;}catch{return null;}}
   if(node.type==='MemberExpression'&&node.property?.name==='href')return build(node.object,scope);
   if(node.type==='CallExpression'&&node.callee?.type==='MemberExpression'&&node.callee.property?.name==='toString'&&node.callee.object?.type==='NewExpression')return build(node.callee.object,scope);
   if(node.type==='CallExpression'&&node.callee?.name==='encodeURIComponent')return build(node.arguments[0],scope);
   if(node.type==='TemplateLiteral'){let value='';for(let i=0;i<node.quasis.length;i++){value+=node.quasis[i].value.cooked;if(i<node.expressions.length){const part=build(node.expressions[i],scope);if(part===null)return null;value+=part;}}return value;}
   if(node.type==='BinaryExpression'&&node.operator==='+'){const a=build(node.left,scope),b=build(node.right,scope);return a===null||b===null?null:a+b;}
   if(node.type==='CallExpression'&&node.callee.type==='Identifier'&&functions.has(node.callee.name)) {
    const fn=functions.get(node.callee.name),bound={};for(let i=0;i<fn.params.length;i++){if(fn.params[i].type!=='Identifier')return null;bound[fn.params[i].name]=build(node.arguments[i],scope);}
    let expression=fn.body.type==='BlockStatement'?fn.body.body.find(s=>s.type==='ReturnStatement')?.argument:fn.body;
    buildDepth++;const value=build(expression,bound);buildDepth--;return value;
   }
   return null;
  };
  let count=0;const walk=node=>{if(!node||typeof node!=='object'||++count>250000)return;
   if(['TemplateLiteral','BinaryExpression','CallExpression'].includes(node.type)){const value=build(node),matches=value?.match(/__ITEM_(ID|SKU|CODE)__/g)||[];if(matches.length===1&&/(?:product|item|sku|pid|[?&]p=)/i.test(value.replace(/__ITEM_(?:ID|SKU|CODE)__/g,''))){try{const u=new URL(value,'https://chimegee.mn/');if(u.hostname==='chimegee.mn'||u.hostname==='www.chimegee.mn')rules.unshift({template:u.href,field:matches[0].slice(7,-2).toLowerCase()});}catch{}}}
   for(const value of Object.values(node)){if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}};walk(ast);
 }catch{}
 return rules.slice(0,5);
}
export function productLinkFromRules(product,rules) {
 for(const rule of rules||[]) {
  const value=rule.field==='id'?product.id:product.code;
  if(!value)continue;
  try{const u=rule.template?new URL(rule.template.replace(/__ITEM_(?:ID|SKU|CODE)__/g,encodeURIComponent(value))):rule.prefix?new URL(rule.prefix+encodeURIComponent(value),'https://chimegee.mn/'):new URL('https://chimegee.mn/');if(rule.view)u.searchParams.set('view',rule.view);if(rule.parameter)u.searchParams.set(rule.parameter,value);const link=directProductUrl(u.href,u.href,[value]);if(link)return link;}catch{}
 }
 return null;
}
