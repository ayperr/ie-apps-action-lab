import fs from 'node:fs';
import {createAiService} from '../server-lib/mint-ai.mjs';
import {createWorkflowService} from '../server-lib/mint-workflow.mjs';
import {createUpgradePolicyService} from '../server-lib/upgrade-policy.mjs';
const data=JSON.parse(fs.readFileSync(new URL('../tests/fixtures/foundation.json',import.meta.url),'utf8'));
// Disposable preview fixture only. No real provider, database or lab secret is read.
const env={LAB_ACCESS_KEY:'s06-isolated-fixture-'+ 'x'.repeat(40),GROQ_API_KEY:'s06-deliberately-invalid-key',SUPABASE_URL:'https://s06-invalid.invalid',SUPABASE_PUBLISHABLE_KEY:'s06-invalid-publishable',N8N_WEBHOOK_URL:'https://s06-invalid.invalid/webhook/fixture',N8N_WEBHOOK_SECRET:'x'.repeat(40)};
const auth='Bearer '+env.LAB_ACCESS_KEY,scope={route:'all',from:'2026-11-12',to:'2026-12-04',asof:'2026-11-10'};
export const maxDuration=60;
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){res.statusCode=405;res.end(JSON.stringify({message:'Read-only fixture'}));return;}
 const kind=new URL(req.url,'https://preview.invalid').searchParams.get('case');let result,upstreamStatus=null;
 if(kind==='groq'){const s=createAiService({env,loadData:async()=>data,fetchImpl:async(...args)=>{const r=await fetch(...args);upstreamStatus=r.status;return r;}});result=await s.submit({operation:'chat',scope,question:'What is booked revenue?',messages:[]},auth);}
 else if(kind==='n8n'){result=await createWorkflowService({env}).submit({operation:'hello',projectName:'Mint audit fixture'},auth);}
 else if(kind==='supabase'){result=await createUpgradePolicyService({env}).read('ML-001');}
 else if(kind==='bad-output'){result=await createAiService({env,loadData:async()=>data,generate:async()=> 'This is prose instead of the required JSON object.'}).submit({operation:'chat',scope,question:'What is booked revenue?',messages:[]},auth);}
 else if(kind==='rate'){let modelCalls=0;const s=createAiService({env,loadData:async()=>data,generate:async()=>{modelCalls++;return {refuse:false,factIds:['all:revenue']};}}),statuses=[];for(let i=0;i<10;i++)statuses.push((await s.submit({operation:'chat',scope,question:'What is booked revenue?',messages:[]},auth)).status);result={statuses,modelCalls};}
 else {res.statusCode=400;res.end(JSON.stringify({message:'Choose a named fixture'}));return;}
 res.statusCode=200;res.end(JSON.stringify({fixture:kind,testedAt:new Date().toISOString(),upstreamStatus,result,externalWrites:0,scope:'Disposable preview; explicit fake credentials; no production environment or records changed. Rate fixture uses an injected model; not live provider traffic.'}));
}
