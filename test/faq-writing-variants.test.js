import test from 'node:test';
import assert from 'node:assert/strict';
import dataset from '../data/faq-variants.json' with {type:'json'};
import {faqTopic,faqStats} from '../faq-index.js';
import {answer,normalize} from '../bot.js';

test('all synthetic FAQ spelling forms resolve to the reviewed canonical topic',()=>{
 assert.equal(faqStats.topics,80);assert.ok(dataset.rows.length>=5000);
 assert.deepEqual([...new Set(dataset.rows.map(r=>r.form))].sort(),['abbreviated','joined','latin','mixed','original','repeated','typo']);
 for(const row of dataset.rows)assert.equal(faqTopic(row.text),row.topicId,JSON.stringify(row));
});
const groups={
 'shop-3':['хаягявуулаач','хаанабайдагвэ','haaguur bdg we','хаягаааа явуулаач','Сайнуу,хаяг'],
 'shop-2':['дугаарөгөөч','yaj zalgah ve'],
 'shop-4':['өнөөдөр ажиллахуу','tsagiin huvaari','ажиллахцаг','амралтын өдөр нээлттэйюу'],
 'shop-7':['vnee','үнийнмэдээлэл','hediin be','ymar untei ve','энэ хэд вэ'],
 'shop-8':['бэлэнбайнуу'],
 'sizes-1':['hedtei taarkuu','хэмжээнийхүснэгт'],
 'orders-1':['захиалгаөгье','ene avii'],
 'orders-4':['хүргэлтхийхүү','hvrgelttai yu','хүргэжөгөхүү','хөдөө явуулах уу','oron nutag ruu yvuulahuu'],
 'orders-7':['солиулахуу','буцаалтяадагвэ']
};
for(const [topic,questions]of Object.entries(groups))for(const q of questions)test(`end-to-end retail spelling: ${q}`,()=>assert.equal(answer(q).topicId,topic));
test('spelling correction preserves numeric identities and unrelated valid words',()=>{
 for(const s of ['MD6','WD44','99129016','420000','163','49kg'])assert.equal(normalize(s).replace(/v/g,'w'),s.toLowerCase().replace(/v/g,'w'));
 assert.equal(normalize('заавар засвар'),'zaavar zasvar');
 assert.equal(faqTopic('MD6 үнэ'),undefined);
 assert.equal(answer('MD5 ажилтантай холбож өг').requestHandover,true);
 assert.notEqual(answer('bga yu').topicId,'shop-8');
});
