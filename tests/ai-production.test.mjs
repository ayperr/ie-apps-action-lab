import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createAiService,aiFacts,compactChatFacts,usageReceipt} from '../server-lib/mint-ai.mjs';
import {DEFAULTS} from '../public/analytics.mjs';
const data=JSON.parse(fs.readFileSync(new URL('./fixtures/foundation.json',import.meta.url)));
const scope={route:'all',from:DEFAULTS.from,to:DEFAULTS.to,asof:DEFAULTS.asof};
const env={LAB_ACCESS_KEY:'x'.repeat(40),GROQ_API_KEY:'fixture-only'},auth='Bearer '+env.LAB_ACCESS_KEY;
const input={operation:'chat',scope,question:'What is booked revenue?',messages:[]};
test('small questions use a compact factual scope while comparisons and follow-ups retain route evidence',()=>{
 const f=aiFacts(data,scope),small=compactChatFacts(f,'What is booked revenue?',[]);
 assert.equal(small.length,5);assert.ok(small.every(x=>x.id.startsWith('all:')&&Object.keys(x).length===2));
 assert.equal(compactChatFacts(f,'What is JFK-LAX booked revenue?',[]).length,5);
 assert.equal(compactChatFacts(f,'Compare revenue by route',[]).length,35);
 assert.equal(compactChatFacts(f,'And what about the remaining seats?',[{role:'user',content:'JFK-LAX'}]).length,35);
 assert.ok(JSON.stringify(small).length<JSON.stringify(f.facts).length/5);
});
test('verified provider token usage has a dated cost estimate without pretending to be an invoice',async()=>{
 const service=createAiService({env,loadData:async()=>data,fetchImpl:async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({refuse:false,factIds:['all:revenue']})}}],usage:{prompt_tokens:1000,completion_tokens:100,prompt_tokens_details:{cached_tokens:200}}}))});
 const r=await service.submit(input,auth);assert.equal(r.status,200);assert.equal(r.body.usage.totalTokens,1100);assert.equal(r.body.usage.estimatedListCostUsd,.00019);assert.equal(r.body.usage.invoiceChargeVerified,false);assert.match(r.body.answer,/777,930/);assert.equal(usageReceipt({prompt_tokens:-1,completion_tokens:2}),null);
});
test('provider and local rate limits are explicit 429s and never retry a request',async()=>{
 let upstream=0;const remote=createAiService({env,loadData:async()=>data,fetchImpl:async()=>{upstream++;return new Response('',{status:429,headers:{'retry-after':'12'}});}});
 const r=await remote.submit(input,auth);assert.equal(r.status,429);assert.equal(r.body.retryAfterSeconds,12);assert.equal(upstream,1);
 let generated=0;const local=createAiService({env,loadData:async()=>data,now:()=>new Date('2026-12-15T22:00:00Z'),generate:async()=>{generated++;return {refuse:false,factIds:['all:revenue']};}});
 const responses=[];for(let i=0;i<10;i++)responses.push(await local.submit(input,auth));assert.equal(responses.filter(r=>r.status===200).length,8);assert.equal(responses.filter(r=>r.status===429).length,2);assert.equal(generated,8);
});
test('prose and a truncated model response are refused before any answer is displayed',async()=>{
 for(const [finish_reason,content] of [['stop','It is definitely fine.'],['length','{"refuse":false,"factIds":["all:revenue"]}']]){
  const service=createAiService({env,loadData:async()=>data,fetchImpl:async()=>new Response(JSON.stringify({choices:[{finish_reason,message:{content}}]}))});
  const r=await service.submit(input,auth);assert.equal(r.status,503);assert.equal(r.body.answer,undefined);
 }
});
