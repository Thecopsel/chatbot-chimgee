import test from 'node:test';
import assert from 'node:assert/strict';
import {shoppingAdvice,adviceAnswer} from '../shopping-advice.js';
import {assistantTurn} from '../conversation.js';
test('all 20 additional retail guidance entries stay short and expand only after the offer is accepted',()=>{
 assert.equal(shoppingAdvice.length,20);
 for(const item of shoppingAdvice){const short=adviceAnswer(item.aliases[0]);assert.equal(short.topicId,'advice:'+item.id);assert.ok(short.reply.length<310);assert.ok((short.reply.match(/\?/g)||[]).length<=1);const full=adviceAnswer(short.detailOffered?'тийм':'дэлгэрэнгүй',[assistantTurn(short)]);assert.equal(full.reply,item.long);assert.equal(full.detailOffered,undefined);assert.equal(adviceAnswer('тийм'),null);}
});
