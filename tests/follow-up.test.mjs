import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createFollowUpService,githubIssueBody} from '../server-lib/follow-up-actions.mjs';
const fixture=JSON.parse(await readFile(new URL('./fixtures/foundation.json',import.meta.url),'utf8'));
const env={LAB_ACCESS_KEY:'x'.repeat(40),SUPABASE_SECRET_KEY:'test_only_not_a_real_key',GITHUB_ISSUES_TOKEN:'test_only_not_a_real_token',TRELLO_API_KEY:'a'.repeat(32),TRELLO_TOKEN:'b'.repeat(32),TRELLO_LIST_ID:'c'.repeat(24)};
const auth='Bearer '+env.LAB_ACCESS_KEY;
const input={operation:'preview',provider:'github',scope:{route:'JFK-LAX',from:'2026-11-12',to:'2026-11-25',asof:'2026-11-10',compare:'prior7'},departureId:'ML-001',requestId:'40000000-0000-4000-8000-000000000001'};
function setup(options={}){
 const rows=options.rows||new Map();let sends=0,reads=0,createdAction;
 const ledger={async get(id){return structuredClone(rows.get(id));},async claim(row){if(rows.has(row.request_id))return false;rows.set(row.request_id,structuredClone(row));return true;},async finish(id,result){rows.get(id).result=structuredClone(result);}};
 const fetchImpl=async url=>{reads++;if(url.endsWith('/ie-apps-action-lab'))return Response.json({full_name:'ayperr/ie-apps-action-lab',has_issues:true});if(url.includes('/issues?'))return Response.json([]);if(url.endsWith('/issues/1'))return Response.json({id:17,number:1,title:createdAction.title,body:githubIssueBody(createdAction),html_url:'https://github.com/ayperr/ie-apps-action-lab/issues/1'});if(url.includes('/lists/'))return Response.json({id:env.TRELLO_LIST_ID,name:'Investigate',idBoard:'d'.repeat(24),closed:false});if(url.includes('/boards/'))return Response.json({id:'d'.repeat(24),name:'Mint practice',closed:false,url:'https://trello.com/b/abcd1234/mint'});assert.fail('Unexpected HTTP '+url);};
 const transports={createGithubIssue:async(_c,a)=>{sends++;createdAction=a;return {state:'created',issueId:17,issueNumber:1,issueUrl:'https://github.com/ayperr/ie-apps-action-lab/issues/1'};},createTrelloCard:async(_c,a)=>{sends++;createdAction=a;return {state:'created',cardId:'e'.repeat(24),cardUrl:'https://trello.com/c/abcd1234'};},verifyTrelloCard:async()=>({state:'verified'}),...options.transports};
 const {transports:overriddenTransports,...overrides}=options;
 const service=createFollowUpService({env,fetchImpl,loadData:async()=>fixture,ledger,transports,...overrides});
 return {service,rows,ledger,counts:()=>({sends,reads}),action:()=>createdAction};
}
async function execute(t,changes={}){const v={...input,...changes};const p=await t.service.submit(v,auth);assert.equal(p.status,200);return {...v,operation:'execute',draft:p.body.draft,fingerprint:p.body.fingerprint,confirmed:true};}
test('draft carries exact source scope, selected departure and a server-fixed destination without effects',async()=>{
 const t=setup(),r=await t.service.submit(input);assert.equal(r.status,200);assert.equal(r.body.target.ready,false);assert.match(r.body.exactBody,/91200/);assert.match(r.body.exactBody,/10\/16 booked; 6 remaining/);assert.match(r.body.exactBody,/not JetBlue operating results/);assert.match(r.body.exactBody,/ie-lab-action:40000000/);assert.equal(t.counts().sends,0);assert.equal(t.counts().reads,0);
});
test('unconfigured providers permit drafts but cannot reserve requests or create anything',async()=>{
 const t=setup({env:{...env,GITHUB_ISSUES_TOKEN:''}}),e=await execute(t);assert.equal((await t.service.submit(e,auth)).status,503);assert.equal(t.rows.size,0);assert.equal(t.counts().sends,0);
});
test('authentication, explicit confirmation and a current source fingerprint precede a provider effect',async()=>{
 const t=setup(),e=await execute(t);assert.equal((await t.service.submit(e)).status,401);assert.equal((await t.service.submit({...e,confirmed:false},auth)).status,400);assert.equal((await t.service.submit({...e,fingerprint:'old'},auth)).status,409);assert.equal(t.counts().sends,0);assert.equal(t.rows.size,0);
});
test('unknown fields, outside-cohort departures and malformed titles are rejected',async()=>{
 const t=setup();for(const v of [{...input,provider:'other'},{...input,destination:'other/repo'},{...input,requestId:'../bad'},{...input,draft:{title:'header\ninjection',body:'long enough description'}}])assert.equal((await t.service.submit(v,auth)).status,400);
 assert.equal((await t.service.submit({...input,departureId:'ML-048'},auth)).status,503);assert.equal(t.counts().sends,0);
});
test('concurrent identical requests create once and independently match the exact GitHub result',async()=>{
 const t=setup(),e=await execute(t),results=await Promise.all([t.service.submit(e,auth),t.service.submit(e,auth)]);assert.equal(t.counts().sends,1);assert.ok(results.some(x=>x.body.result.verified));assert.match(t.action().body,/ML-001/);assert.equal(t.rows.size,1);assert.equal((await t.service.submit(e,auth)).body.result.verified,true);
 assert.equal((await t.service.submit({...e,draft:{...e.draft,title:'Changed title'}},auth)).status,409);assert.equal(t.counts().sends,1);
});
test('a reserved request survives an uncertain result without creating again after service restart',async()=>{
 const t=setup({transports:{createGithubIssue:async()=>({state:'unknown'})}}),e=await execute(t);const r=await t.service.submit(e,auth);assert.equal(r.body.result.state,'unknown');assert.equal(r.body.result.verified,false);
 const u=setup({rows:t.rows});const r2=await u.service.submit(e,auth);assert.equal(r2.body.state,'retained');assert.equal(u.counts().sends,0);
});
test('failed request reservation prevents any provider call',async()=>{
 const t=setup({ledger:{claim:async()=>{throw Error('offline');}}}),e=await execute(t);assert.equal((await t.service.submit(e,auth)).status,503);assert.equal(t.counts().sends,0);
});
test('mismatched issue readback cannot claim verified content and a later read creates nothing',async()=>{
 const t=setup({fetchImpl:async url=>url.endsWith('/issues/1')?Response.json({id:17,number:1,title:'wrong',body:'wrong'}):Response.json(url.endsWith('/ie-apps-action-lab')?{full_name:'ayperr/ie-apps-action-lab',has_issues:true}:[])}),e=await execute(t);const r=await t.service.submit(e,auth);assert.equal(r.body.result.verified,false);await t.service.submit({operation:'verify',provider:'github',requestId:input.requestId},auth);assert.equal(t.counts().sends,1);
});
test('Trello creation checks the exact board/list and retains the card ID if readback times out',async()=>{
 const t=setup({transports:{verifyTrelloCard:async()=>{throw Error('timeout');}}}),e=await execute(t,{provider:'trello'}),r=await t.service.submit(e,auth);assert.equal(r.body.result.state,'created');assert.equal(r.body.result.cardId,'e'.repeat(24));assert.equal(r.body.result.verified,false);assert.equal(t.rows.get(input.requestId).result.cardId,'e'.repeat(24));assert.equal(t.counts().sends,1);
});
test('history requires lab access and never creates a follow-up',async()=>{
 const t=setup(),e=await execute(t);await t.service.submit(e,auth);const request={operation:'history',provider:'github',requestId:input.requestId};assert.equal((await t.service.submit(request)).status,401);assert.equal((await t.service.submit(request,auth)).body.result.verified,true);assert.equal(t.counts().sends,1);
});
test('a failed provider connection keeps the draft reviewable and blocks creation',async()=>{
 const t=setup({fetchImpl:async()=>{throw Error('permission denied');}}),p=await t.service.submit(input,auth);assert.equal(p.status,200);assert.equal(p.body.target.ready,false);assert.match(p.body.target.note,/creation is blocked/);assert.match(p.body.exactBody,/91200/);const e={...input,operation:'execute',draft:p.body.draft,fingerprint:p.body.fingerprint,confirmed:true};assert.equal((await t.service.submit(e,auth)).status,503);assert.equal(t.rows.size,0);assert.equal(t.counts().sends,0);
});
