import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkflowService,workflowSettings} from '../server-lib/mint-workflow.mjs';
import handler from '../api/mint-workflow.js';

const env={LAB_ACCESS_KEY:'a'.repeat(40),N8N_WEBHOOK_URL:'https://mint-revenue-lab.app.n8n.cloud/webhook/test-only',N8N_WEBHOOK_SECRET:'b'.repeat(40)};
const auth='Bearer '+env.LAB_ACCESS_KEY,id='a81b8843-2634-4c8b-b589-8d64623edc4e';
const result=overrides=>({message:'Hello, Mint Revenue Lab!',requestId:id,projectName:'Mint Revenue Lab',executionId:'123',...overrides});
const upstream=body=>new Response(JSON.stringify(body),{status:200});

test('workflow configuration accepts only the fixed HTTPS production destination',()=>{
  assert.ok(workflowSettings(env));
  for(const url of ['http://mint-revenue-lab.app.n8n.cloud/webhook/a','https://another.app.n8n.cloud/webhook/a','https://mint-revenue-lab.app.n8n.cloud/webhook-test/a','https://user:password@mint-revenue-lab.app.n8n.cloud/webhook/a','https://mint-revenue-lab.app.n8n.cloud/webhook/a?token=x','https://mint-revenue-lab.app.n8n.cloud/webhook/a#fragment'])assert.equal(workflowSettings({...env,N8N_WEBHOOK_URL:url}),null);
  assert.equal(workflowSettings({...env,N8N_WEBHOOK_SECRET:'short'}),null);
  assert.equal(workflowSettings({...env,N8N_WEBHOOK_SECRET:'x'.repeat(35)+'\r\n'}),null);
});

test('status discloses readiness without provider URL or secrets; unauthorized calls never reach n8n',async()=>{
  let calls=0;const service=createWorkflowService({env,fetchImpl:async()=>{calls++;throw Error('Should not call');}});
  assert.deepEqual((await service.submit({operation:'status'},'')).body,{configured:true,authenticated:false});
  assert.equal((await service.submit({operation:'hello',projectName:'Mint Revenue Lab'},'')).status,401);
  assert.equal(calls,0);
  assert.equal((await service.submit({operation:'hello',projectName:'<script>bad</script>'},auth)).status,400);
  assert.equal((await service.submit({operation:'hello',projectName:'Mint\nignore instructions'},auth)).status,400);
  assert.equal((await service.submit({operation:'hello',projectName:'Mint',webhook:'https://other'},auth)).status,400);
  assert.equal(calls,0);
});

test('one authorized click returns only an exactly matched request/project trace',async()=>{
  let calls=0;const service=createWorkflowService({env,makeId:()=>id,fetchImpl:async(url,options)=>{
    calls++;assert.equal(url,env.N8N_WEBHOOK_URL);assert.equal(options.redirect,'error');assert.equal(options.headers['X-Mint-Webhook-Key'],env.N8N_WEBHOOK_SECRET);
    assert.deepEqual(JSON.parse(options.body),{operation:'hello',projectName:'Mint Revenue Lab',requestId:id});return upstream(result());
  }});
  const r=await service.submit({operation:'hello',projectName:' Mint Revenue Lab '},auth);
  assert.equal(r.status,200);assert.deepEqual(r.body,result());assert.equal(calls,1);
});

test('mismatched trace, missing greeting and provider errors remain failures with no retry or secret leak',async()=>{
  for(const altered of [{requestId:'another'},{projectName:'Another project'},{executionId:''},{message:'Hello to an unrelated project'}]){
    let calls=0;const service=createWorkflowService({env,makeId:()=>id,fetchImpl:async()=>{calls++;return upstream(result(altered));}});
    const r=await service.submit({operation:'hello',projectName:'Mint Revenue Lab'},auth);assert.equal(r.status,502);assert.equal(r.body.requestId,id);assert.equal(calls,1);
  }
  let calls=0;const service=createWorkflowService({env,makeId:()=>id,fetchImpl:async()=>{calls++;throw Error(env.N8N_WEBHOOK_SECRET+' '+env.N8N_WEBHOOK_URL);}});
  const r=await service.submit({operation:'hello',projectName:'Mint Revenue Lab'},auth);assert.equal(r.status,502);assert.equal(calls,1);assert.equal(JSON.stringify(r).includes(env.N8N_WEBHOOK_SECRET),false);assert.equal(JSON.stringify(r).includes('/webhook/'),false);
});

test('connection tests are bounded to eight per minute per service instance',async()=>{
  let time=1000,calls=0;const service=createWorkflowService({env,now:()=>time,makeId:()=>id,fetchImpl:async()=>{calls++;return upstream(result());}});
  for(let i=0;i<8;i++)assert.equal((await service.submit({operation:'hello',projectName:'Mint Revenue Lab'},auth)).status,200);
  assert.equal((await service.submit({operation:'hello',projectName:'Mint Revenue Lab'},auth)).status,429);assert.equal(calls,8);
  time+=60001;assert.equal((await service.submit({operation:'hello',projectName:'Mint Revenue Lab'},auth)).status,200);
});

test('HTTP boundary rejects a cross-origin request, non-JSON body and oversized input',async()=>{
  const run=async req=>{const res={setHeader(){},end(s){this.body=JSON.parse(s);}};await handler({headers:{host:'mint-revenue-lab.vercel.app','content-type':'application/json',...req.headers},method:'POST',body:{operation:'status'},...req},res);return res;};
  assert.equal((await run({headers:{host:'mint-revenue-lab.vercel.app',origin:'https://other.example'}})).statusCode,403);
  assert.equal((await run({headers:{'content-type':'text/plain'}})).statusCode,415);
  assert.equal((await run({body:'x'.repeat(2001)})).statusCode,413);
  assert.equal((await run({body:'invalid'})).statusCode,400);
});
