const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function createReviewActions({getContext,getHeaders,navigate}){
  let selectedId='ML-001',reviewReason='',generation=0,lastCheck=null;
  function panel(){
    const {data,state}=getContext();
    return `<section class="panel" aria-label="Guide-based inventory review"><h2>Check the review context</h2><p>The agent reads the <a href="/mint-review-guide.md" target="_blank" rel="noopener">current review guide</a> on every run. R1 checks required fields; R2 identifies the first missing field. These classroom rules do not forecast demand or recommend a fare.</p><label class="email-field" for="review-flight">Fictional departure<select id="review-flight">${data.flights.map(f=>`<option value="${e(f.id)}"${selectedId===f.id?' selected':''}>${e(f.id)} · ${e(f.routeId)} · ${e(f.departure)}</option>`).join('')}</select></label><p id="review-selection" class="panel-footnote"></p><label class="email-field" for="review-reason">Review reason<textarea id="review-reason" rows="2" maxlength="500" placeholder="Leave blank to test missing information; use synthetic text only.">${e(reviewReason)}</textarea></label><div class="email-buttons"><button id="review-check" class="button primary" type="button">Check against guide</button><button id="review-save" class="button" type="button">Assess and save</button></div><p id="review-status" role="status" aria-live="polite">Check only returns an assessment. Assess and save stores one classroom result in Supabase.</p><div id="review-check-result" aria-live="polite"></div><hr><h3>Reopen a saved result</h3><label class="email-field" for="review-result-id">Saved result ID<input id="review-result-id" maxlength="36" value="${e(state.assessment||'')}" autocomplete="off"></label><button id="review-read" class="button" type="button">Read saved result</button><div id="saved-review" aria-live="polite" tabindex="-1"></div><p class="panel-footnote">Protected single-owner classroom workspace. Shared lab access is not individual user identity. No email, task or pricing action is taken.</p></section>`;
  }
  async function request(body){
    const r=await fetch('/api/mint-review',{method:'POST',headers:getHeaders(),credentials:'same-origin',cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(45000)}),bodyResult=await r.json();
    if(!r.ok)throw Object.assign(Error(bodyResult.message||'Review unavailable.'),{requestId:bodyResult.requestId});return bodyResult;
  }
  function assessmentHtml(a){return `<dl><dt>Status</dt><dd><strong>${a.status==='ready'?'Ready':'Needs information'}</strong></dd><dt>Rule</dt><dd>${e(a.ruleId)}</dd><dt>Reason</dt><dd>${e(a.reason)}</dd><dt>Supporting field</dt><dd>${e(a.supportingField)}: ${a.supportingValue===''?'missing':e(a.supportingValue)}</dd>${a.question?`<dt>Question</dt><dd>${e(a.question)}</dd>`:''}</dl>`;}
  function showCheck(result){const box=document.querySelector('#review-check-result');if(!box)return;box.innerHTML=result?`<article class="notice"><h3>Guide check · not saved</h3>${assessmentHtml(result.assessment)}<p>Guide ${e(result.guideVersion)} · ${e(result.selection.flight_id)} · as of ${e(result.selection.as_of)}</p><p class="mono">Request: ${e(result.requestId)} · n8n execution ${e(result.executionId)}</p></article>`:'';}
  function mount(){
    const version=++generation,select=document.querySelector('#review-flight'),reason=document.querySelector('#review-reason'),status=document.querySelector('#review-status');
    const buttons=['review-check','review-save','review-read'].map(id=>document.getElementById(id));let busy=false;
    const current=()=>select.value+'|'+reason.value;
    const label=()=>{const {data}=getContext(),f=data.flights.find(f=>f.id===select.value);document.querySelector('#review-selection').textContent=f?`${f.id} · ${f.routeId} · departure ${f.departure} · as of ${data.meta.asOf} · synthetic data`:'';};
    label();showCheck(lastCheck);
    function changed(){selectedId=select.value;reviewReason=reason.value;lastCheck=null;showCheck(null);label();}
    select.addEventListener('change',changed);reason.addEventListener('input',changed);
    async function run(fn){if(busy)return;busy=true;buttons.forEach(b=>b.disabled=true);select.disabled=true;reason.disabled=true;try{await fn();}catch(error){if(status.isConnected)status.textContent=(error.name==='TimeoutError'?'The request timed out. Inspect n8n before another attempt.':error.message)+(error.requestId?' Request ID: '+error.requestId:'');}finally{busy=false;if(status.isConnected){buttons.forEach(b=>b.disabled=false);select.disabled=false;reason.disabled=false;}}}
    async function assess(persist){const selection=current();await run(async()=>{
      lastCheck=null;showCheck(null);status.textContent=persist?'Assessing and waiting for a confirmed saved ID…':'Reading the guide and checking this selection…';
      const result=await request({operation:'assess',sourceRecordId:select.value,reviewReason:reason.value,persist});
      if(version!==generation||!status.isConnected||selection!==current())return;
      if(persist){navigate({view:'workflow',assessment:result.id});return;}
      lastCheck=result;showCheck(result);status.textContent='The assessment matches the source selection and the current guide. Nothing was saved.';
    });}
    document.querySelector('#review-check').addEventListener('click',()=>assess(false));
    document.querySelector('#review-save').addEventListener('click',()=>assess(true));
    document.querySelector('#review-read').addEventListener('click',()=>{const id=document.querySelector('#review-result-id').value.trim();navigate({view:'workflow',assessment:id});});
    const id=getContext().state.assessment;
    if(id)run(async()=>{
      status.textContent='Reading this saved ID from Supabase…';const result=await request({operation:'read',id});if(version!==generation||!status.isConnected)return;
      const r=result.record;document.querySelector('#saved-review').innerHTML=`<article class="notice"><h3>Saved result · read from Supabase</h3>${assessmentHtml({status:r.status,ruleId:r.rule_id,reason:r.reason,supportingField:r.supporting_field,supportingValue:r.supporting_value,question:r.question})}<p>${e(r.source_record_id)} · guide ${e(r.guide_version)} · as of ${e(r.source_snapshot.as_of)}</p><p>Review reason: ${e(r.source_snapshot.review_reason)||'missing'}</p><p>Created: ${e(r.created_at)} · n8n execution ${e(r.execution_id)}</p><p class="mono">Saved ID: ${e(r.id)}</p><p class="mono">Request ID: ${e(r.request_id)}</p></article>`;status.textContent='Loaded by a separate authorized database read. Reload this page to reopen the same saved result.';
    });
  }
  return {panel,mount};
}
