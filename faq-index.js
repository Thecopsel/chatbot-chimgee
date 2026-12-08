import dataset from './data/faq-variants.json' with {type:'json'};
import {normalize,registerKnownWords} from './language.js';
registerKnownWords(dataset.rows.filter(r=>r.form==='original').map(r=>r.text));
const canonical=new Map(),variants=new Map();
function add(map,key,id){if(!key)return;if(!map.has(key))map.set(key,id);else if(map.get(key)!==id)map.set(key,null);}
for(const row of dataset.rows)if(row.form==='original')add(canonical,normalize(row.text),row.topicId);
for(const row of dataset.rows)if(row.form!=='original')add(variants,normalize(row.text),row.topicId);
export function faqTopic(text){const key=normalize(text);return canonical.has(key)?canonical.get(key):variants.get(key);}
export const faqStats={topics:dataset.topics,examples:dataset.rows.length,keys:new Set([...canonical.keys(),...variants.keys()]).size};
