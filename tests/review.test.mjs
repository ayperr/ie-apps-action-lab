import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseGuide,reviewSelection,validateAssessment,REVIEW_OWNER} from '../server-lib/review-contract.mjs';
import {createReviewService} from '../server-lib/mint-review.mjs';
const data=JSON.parse(fs.readFileSync(new URL('./fixtures/foundation.json',import.meta.url)));
const v1=fs.readFileSync(new URL('./fixtures/review-guide-v1.md',import.meta.url),'utf8');
const v2=v1.replace('Guide-Version: v1','Guide-Version: v2').replace('Required-Fields: flight_id, route, departure, as_of','Required-Fields: flight_id, route, departure, as_of, review_reason');
const env={LAB_ACCESS_KEY:'a'.repeat(40),N8N_WEBHOOK_SECRET:'b'.repeat(40),N8N_WEBHOOK_URL:'https://mint-revenue-lab.app.n8n.cloud/webhook/test-only'};
const auth={labHeader:'Bearer '+env.LAB_ACCESS_KEY},requestId='23c1b314-9f5a-4cfb-9b75-a0bc119ef599',savedId='1403a283-3d5b-4f71-81c0-10388cba7586';
const ready={status:'ready',ruleId:'R1',reason:'The required review fields are present.',supportingField:'flight_id',supportingValue:'ML-001',question:''};
const incomplete={status:'needs_info',ruleId:'R1',reason:'The required review_reason is missing.',supportingField:'review_reason',supportingValue:'',question:'What is the review_reason for ML-001?'};

test('only the guide changes the same record from ready to needs_info; valid zero is not missing',()=>{
  const selection=reviewSelection(data,'ML-001','');assert.equal(selection.as_of,'2026-11-10');
  assert.deepEqual(validateAssessment(ready,selection,parseGuide(v1)),ready);
  assert.deepEqual(validateAssessment(incomplete,selection,parseGuide(v2)),incomplete);
  assert.equal(validateAssessment({...incomplete,question:'What is the review reason for flight ML-001?'},selection,parseGuide(v2)).status,'needs_info');
  assert.throws(()=>validateAssessment({...incomplete,question:'What is the route?'},selection,parseGuide(v2)));
  assert.throws(()=>validateAssessment(ready,selection,parseGuide(v2)));
  assert.equal(validateAssessment(ready,{...selection,review_reason:0},parseGuide(v2)).status,'ready');
  assert.throws(()=>parseGuide(v1.replace('flight_id, route','unknown_field, route')));
});

test('invented fields, extra output and misleading follow-up contracts cannot pass structure/evidence guards',()=>{
  const s=reviewSelection(data,'ML-001','');
  for(const invalid of [{...incomplete,supportingField:'route'},{...incomplete,question:''},{...incomplete,status:'ready'},{...incomplete,unexpected:'x'},{...incomplete,ruleId:'R9'}])assert.throws(()=>validateAssessment(invalid,s,parseGuide(v2)));
  assert.throws(()=>reviewSelection(data,'UNKNOWN',''));
});

test('unauthorized requests never call a model, dataset or result store',async()=>{
  let calls=0;const service=createReviewService({env,loadData:()=>{calls++;throw Error('No');},loadGuide:()=>v1});
  assert.equal((await service.submit({operation:'assess',sourceRecordId:'ML-001',reviewReason:'',persist:false})).status,401);
  assert.equal((await service.submit({operation:'store'})).status,401);assert.equal(calls,0);
});

test('assessment must carry the exact current guide read and matching request trace',async()=>{
  const service=createReviewService({env,loadData:async()=>data,loadGuide:async()=>v1,makeId:()=>requestId,fetchImpl:async(url,o)=>{assert.equal(o.headers['X-Mint-Webhook-Key'],env.N8N_WEBHOOK_SECRET);const b=JSON.parse(o.body);assert.equal(b.selection.flight_id,'ML-001');return new Response(JSON.stringify({requestId,executionId:'3',assessment:ready,guideText:v1}));}});
  const r=await service.submit({operation:'assess',sourceRecordId:'ML-001',reviewReason:'',persist:false},auth);assert.equal(r.status,200);assert.equal(r.body.saved,false);assert.equal(r.body.guideVersion,'v1');
  const stale=createReviewService({env,loadData:async()=>data,loadGuide:async()=>v2,makeId:()=>requestId,fetchImpl:async()=>new Response(JSON.stringify({requestId,executionId:'3',assessment:ready,guideText:v1}))});
  assert.equal((await stale.submit({operation:'assess',sourceRecordId:'ML-001',reviewReason:'',persist:false},auth)).status,502);
});

test('store requires the n8n credential, validates branch and source, inserts once, then uses a separate authorized read',async()=>{
  let row,insertions=0,reads=0;const store={byRequest:async()=>row,insert:async value=>{insertions++;row={id:savedId,...value,created_at:'2026-12-08T23:00:00Z'};return row;},byId:async id=>{reads++;return id===savedId?row:undefined;}};
  const service=createReviewService({env,store,loadData:async()=>data,loadGuide:async()=>v2});
  const input={operation:'store',requestId,sourceRecordId:'ML-001',reviewReason:'',assessment:incomplete,guideText:v2,executionId:'5',recordKind:'draft'};
  assert.equal((await service.submit(input,auth)).status,401);
  const saved=await service.submit(input,{workflowHeader:env.N8N_WEBHOOK_SECRET});assert.equal(saved.status,200);assert.equal(saved.body.id,savedId);assert.equal(row.owner_scope,REVIEW_OWNER);assert.equal(insertions,1);
  const repeat=await service.submit(input,{workflowHeader:env.N8N_WEBHOOK_SECRET});assert.equal(repeat.body.reused,true);assert.equal(insertions,1);
  assert.equal((await service.submit({operation:'read',id:savedId},auth)).body.record.question,incomplete.question);assert.equal(reads,1);
  assert.equal((await service.submit({operation:'read',id:savedId})).status,401);assert.equal(reads,1);
  assert.equal((await service.submit({...input,recordKind:'final'},{workflowHeader:env.N8N_WEBHOOK_SECRET})).status,400);
});

test('guide failure and contradictory or uncertain inserts never claim a saved result or retry',async()=>{
  let calls=0;const service=createReviewService({env,loadData:async()=>data,loadGuide:async()=>{throw Error('Unavailable');},fetchImpl:async()=>{calls++;}});
  assert.equal((await service.submit({operation:'assess',sourceRecordId:'ML-001',reviewReason:'',persist:false},auth)).status,400);assert.equal(calls,0);
  let inserts=0;const uncertain=createReviewService({env,loadData:async()=>data,loadGuide:async()=>v1,store:{byRequest:async()=>undefined,insert:async()=>{inserts++;throw Error('Lost response');}}});
  const r=await uncertain.submit({operation:'store',requestId,sourceRecordId:'ML-001',reviewReason:'',assessment:ready,guideText:v1,executionId:'6',recordKind:'final'},{workflowHeader:env.N8N_WEBHOOK_SECRET});assert.equal(r.status,502);assert.equal(inserts,1);assert.equal(r.body.id,undefined);
});
