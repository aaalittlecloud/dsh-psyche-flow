import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryStrength, retrieveScientificMemories, reinforceScientificMemory } from '../lib/scientific-memory.mjs';
const now=Date.now();
test('scientific memory uses cue match and bounded decay',()=>{
 const m={text:'用户喜欢蓝色大肥鱼',keywords:['蓝色','大肥鱼'],importance:4,createdAt:now-86400000*2};
 assert(memoryStrength(m,'蓝色大肥鱼',now)>memoryStrength(m,'贷款利率',now));
 assert(memoryStrength({...m,createdAt:now-86400000*365},'蓝色大肥鱼',now)<memoryStrength(m,'蓝色大肥鱼',now));
});
test('scientific memory retrieval is ranked and capped',()=>{
 const list=[{id:'a',text:'喜欢咖啡',keywords:['咖啡'],importance:3,createdAt:now},{id:'b',text:'喜欢猫',keywords:['猫'],importance:3,createdAt:now}];
 assert.deepEqual(retrieveScientificMemories(list,'咖啡',now,{maxRecall:1}).map(x=>x.id),['a']);
});
test('prediction error reinforces retention without exceeding one',()=>{
 const m=reinforceScientificMemory({retention:.9,rehearsals:2},now,1);
 assert.equal(m.rehearsals,3); assert.equal(m.retention,1); assert.equal(m.lastRecalledAt,now);
});
