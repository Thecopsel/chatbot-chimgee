import { parse } from 'acorn';

// Parse data literals only. Never execute site JavaScript or evaluate expressions.
export function codesIn(value) {
 return [...new Set([...String(value).replace(/https?:\/\/\S+/gi,'').matchAll(/(?:^|[^\p{L}\p{N}])([a-z]{1,6}[-_]?\d{1,8})(?![\p{L}\p{N}])/giu)].map(m=>m[1].toUpperCase()))];
}
const scalar=v=>typeof v==='string'?v.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,1800):typeof v==='number'&&Number.isFinite(v)?String(v):'';
const first=(obj,keys)=>keys.map(k=>scalar(obj[k])).find(Boolean)||'';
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
 let source=url;
 try{const candidate=new URL(obj.url||obj.href||'',url);if(['chimegee.mn','www.chimegee.mn'].includes(candidate.hostname)&&candidate.protocol==='https:'&&!candidate.username&&!candidate.password)source=candidate.href;}catch{}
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
 return {code:code.toUpperCase(),name,url:source,fields:Object.keys(obj).slice(0,40),fieldTypes:['stock','material','description','care'].map(k=>k+':'+(obj[k]===null?'null':Array.isArray(obj[k])?'array':typeof obj[k])),text:lines.join('\n'),provisional:obj.demo===true||obj.isDemo===true||obj.provisional===true||/жишиг|баталгаажаагүй|\bdemo\b/i.test(description)};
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
 const follow=/^(?:тийм|tiim|yes|үнэ|une|размер|razmer|size|өнгө|ungu|ongo|материал|material|үлдэгдэл|uldegdel|бэлэн|belen|дэлгэрэнгүй)/i.test(message.trim());
 const code=explicit.length===1?explicit[0]:!explicit.length&&follow?prior:null;
 if(!code)return null;
 const product=docs.find(d=>d.productCode===code);
 if(!product)return {mode:'local',responseVersion:8,kind:'website_unavailable',topicId:`product:${code}`,suggestions:[],reply:`${code} кодын баталгаатай мэдээлэл сайтаас одоогоор олдсонгүй. Чимгээ · 9912 9016.`,requestHandover:true};
 if(product.provisional)return {mode:'local',responseVersion:8,kind:'website_unavailable',topicId:`product:${code}`,suggestions:[],reply:`${code} кодын мэдээлэл сайт дээр жишиг гэж тэмдэглэгдсэн байна. Чимгээ · 9912 9016-д баталгаажуулна уу.`,requestHandover:true};
 const detailed=last?.detailOffered&&/^(тийм|tiim|yes|дэлгэрэнгүй)/i.test(message.trim());
 const lines=product.text.split('\n');
 let wanted=/размер|razmer|size|hemjee|хэмжээ/i.test(message)?/^(Размер|[^:]+: \d+ ширхэг)/:/өнгө|ungu|ongo|color/i.test(message)?/^Өнгө/:/материал|material|fabric/i.test(message)?/^Материал/:/арчил|care/i.test(message)?/^Арчилгаа/:/үлдэгдэл|бэлэн|belen|uldegdel|stock/i.test(message)?/^(Нийт үлдэгдэл|Бэлэн байдал|[^:]+: \d+ ширхэг)/:/үнэ|une|hed|price/i.test(message)?/^Үнэ/:/^(Үнэ|Размер|Нийт үлдэгдэл|Бэлэн байдал)/;
 const details=lines.slice(1).filter(l=>wanted.test(l));
 const body=detailed?lines: [lines[0],...(details.length?details:['Энэ мэдээлэл сайтад тодорхой бичигдээгүй байна. Чимгээ · 9912 9016.'])];
 const missing=!detailed&&!details.length;
 const detailOffered=!missing&&!detailed&&lines.some(l=>!body.includes(l));
 return {mode:'local',responseVersion:8,kind:'website',topicId:`product:${code}`,suggestions:[],...(missing?{requestHandover:true}:{}),...(detailOffered?{detailOffered:true}:{}),reply:body.join('\n')+`\n${product.url}`+(detailOffered?'\nДэлгэрэнгүй мэдээлэл авах уу?':'')};
}

// Only public catalogue endpoints explicitly named by the storefront; no arbitrary fetch calls.
export function catalogueEndpoints(source,base) {
 const found=[];
 for(const match of source.matchAll(/["'`]((?:https:\/\/(?:www\.)?chimegee\.mn)?\/api\/(?:products|catalog|catalogue|storefront\/products)(?:\?[^"'` ]{0,150})?)["'`]/gi)) {
  try {const u=new URL(match[1],base);if(u.protocol==='https:'&&['chimegee.mn','www.chimegee.mn'].includes(u.hostname)&&!u.username&&!u.password&&!u.port)found.push(u.href);}catch{}
 }
 return [...new Set(found)].slice(0,3);
}
