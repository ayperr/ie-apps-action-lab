import {randomUUID,timingSafeEqual} from 'node:crypto';
import {workflowSettings} from './mint-workflow.mjs';
import {GUIDE_URL,REVIEW_OWNER,uuid,fingerprint,parseGuide,reviewSelection,validateAssessment} from './review-contract.mjs';
const reply=(status,body)=>({status,body});
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(Buffer.from(fingerprint(a)),Buffer.from(fingerprint(b)));
const only=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));

export function createReviewService({env=process.env,fetchImpl=fetch,loadData,loadGuide,store,makeId=randomUUID}={}){
  async function json(url,options={}){
    const r=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw Error('Connection unavailable');
    return r.json();
  }
  const dataset=loadData||(()=>json(env.SUPABASE_URL+'/rest/v1/rpc/mint_lab_dataset',{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:'{}'}));
  const guideText=loadGuide||(async()=>{const r=await fetchImpl(GUIDE_URL,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Guide unavailable');const t=await r.text();parseGuide(t);return t;});
  async function db(path,options={}){
    if(!env.SUPABASE_SECRET_KEY)throw Error('Storage unavailable');
    return json(env.SUPABASE_URL+'/rest/v1/mint_lab_workflow_results'+path,{...options,headers:{apikey:env.SUPABASE_SECRET_KEY,'Content-Type':'application/json',...options.headers}});
  }
  const rows=store||{
    byRequest:async id=>(await db('?request_id=eq.'+id+'&owner_scope=eq.'+REVIEW_OWNER+'&select=*'))[0],
    byId:async id=>(await db('?id=eq.'+id+'&owner_scope=eq.'+REVIEW_OWNER+'&select=*'))[0],
    insert:async row=>(await db('?on_conflict=request_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify(row)}))[0]
  };
  const appAuthorized=header=>typeof env.LAB_ACCESS_KEY==='string'&&env.LAB_ACCESS_KEY.length>=32&&env.LAB_ACCESS_KEY.length<=256&&same(header,'Bearer '+env.LAB_ACCESS_KEY);
  async function submit(input,{labHeader='',workflowHeader=''}={}){
    if(!input||typeof input!=='object'||Array.isArray(input)||!['assess','read','store'].includes(input.operation))return reply(400,{message:'Unsupported review request.'});
    const config=workflowSettings(env);
    if(input.operation==='store'){
      if(!config||!same(workflowHeader,config.secret))return reply(401,{message:'Workflow authorization required.'});
      if(!only(input,['operation','requestId','sourceRecordId','reviewReason','assessment','guideText','executionId','recordKind'])||!uuid.test(input.requestId||'')||!/^\d{1,30}$/.test(String(input.executionId||'')))return reply(400,{message:'Invalid result contract.'});
      try{
        const selection=reviewSelection(await dataset(),input.sourceRecordId,input.reviewReason),currentGuide=parseGuide(await guideText()),observedGuide=parseGuide(input.guideText);
        if(currentGuide.hash!==observedGuide.hash)return reply(409,{message:'The guide changed before saving. No result was saved.'});
        const assessment=validateAssessment(input.assessment,selection,currentGuide),kind=assessment.status==='ready'?'final':'draft';
        if(input.recordKind!==kind)return reply(400,{message:'Branch and assessment do not match.'});
        const data={owner_scope:REVIEW_OWNER,request_id:input.requestId,source_record_id:selection.flight_id,status:assessment.status,rule_id:assessment.ruleId,reason:assessment.reason,question:assessment.question||null,supporting_field:assessment.supportingField,supporting_value:assessment.supportingValue,guide_version:currentGuide.version,guide_hash:currentGuide.hash,source_snapshot:selection,execution_id:String(input.executionId)};
        const hash=fingerprint(data),prior=await rows.byRequest(input.requestId);
        if(prior)return prior.result_fingerprint===hash?reply(200,{id:prior.id,requestId:prior.request_id,executionId:prior.execution_id,reused:true}):reply(409,{message:'This request already has a different saved result.'});
        const inserted=await rows.insert({...data,result_fingerprint:hash}),saved=inserted||await rows.byRequest(input.requestId);
        if(!saved||!uuid.test(saved.id)||saved.result_fingerprint!==hash)throw Error('Unconfirmed insert');
        return reply(200,{id:saved.id,requestId:saved.request_id,executionId:saved.execution_id});
      }catch{return reply(502,{message:'The assessment was invalid or its saved outcome could not be confirmed. No automatic retry was made.'});}
    }
    if(!appAuthorized(labHeader))return reply(401,{message:'Verify lab access above before assessing or reading a saved result.'});
    if(input.operation==='read'){
      if(!only(input,['operation','id'])||!uuid.test(input.id||''))return reply(400,{message:'Enter a valid saved-result ID.'});
      try{const row=await rows.byId(input.id);return row?reply(200,{record:row,readFrom:'Supabase'}):reply(404,{message:'Saved result not found in this classroom workspace.'});}
      catch{return reply(503,{message:'The saved result could not be read. No new assessment was run.'});}
    }
    if(!only(input,['operation','sourceRecordId','reviewReason','persist'])||typeof input.persist!=='boolean')return reply(400,{message:'Invalid assessment selection.'});
    if(!config)return reply(503,{message:'The n8n connection is not configured.'});
    let selection,guide;
    try{selection=reviewSelection(await dataset(),input.sourceRecordId,input.reviewReason);guide=parseGuide(await guideText());}
    catch{return reply(400,{message:'The selected departure or project guide is unavailable. Nothing was saved.'});}
    const requestId=makeId();
    try{
      const r=await json(config.url,{method:'POST',headers:{'Content-Type':'application/json','X-Mint-Webhook-Key':config.secret},body:JSON.stringify({operation:'review',requestId,selection,persist:input.persist})});
      if(r.requestId!==requestId||!/^\d{1,30}$/.test(String(r.executionId||'')))throw Error('Unmatched trace');
      if(input.persist){if(!uuid.test(r.id||''))throw Error('No saved ID');return reply(200,{id:r.id,requestId,executionId:String(r.executionId)});}
      const observedGuide=parseGuide(r.guideText);
      if(guide.hash!==observedGuide.hash)throw Error('Guide mismatch');
      const assessment=validateAssessment(r.assessment,selection,guide);
      return reply(200,{assessment,selection,guideVersion:guide.version,guideHash:guide.hash,requestId,executionId:String(r.executionId),saved:false});
    }catch{return reply(502,{message:'The agent did not return a matching verified assessment. Inspect this request in n8n before another attempt; no automatic retry was made.',requestId});}
  }
  return {submit};
}
