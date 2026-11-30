const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function createFollowUpActions({getContext,getHeaders}){
 const $=s=>document.querySelector(s);let current=null,busy=false,reviewed=false,started=false;
 const context=()=>{const {state}=getContext();return {scope:Object.fromEntries(['route','from','to','asof','compare'].map(k=>[k,state[k]])),departureId:state.view==='detail'?state.flight:null};};
 const contextKey=()=>JSON.stringify(context());
 const historyKey='mint-lab-last-follow-up';
 function remembered(){try{return JSON.parse(localStorage.getItem(historyKey)||'null');}catch{return null;}}
 function remember(v){try{localStorage.setItem(historyKey,JSON.stringify(v));}catch{/* Request ID is also visible in the receipt. */}}
 document.body.insertAdjacentHTML('beforeend',`<dialog id="follow-up-dialog" aria-labelledby="follow-up-title"><h2 id="follow-up-title">Review a follow-up</h2><p id="follow-up-scope" class="email-scope"></p><p id="follow-up-destination"></p><div id="follow-up-edit"><label class="email-field">Title<input id="follow-up-name" maxlength="200"></label><label class="email-field">Description<textarea id="follow-up-body" rows="10" maxlength="7500"></textarea></label></div><div id="follow-up-review" hidden><h3 id="follow-up-reviewed-title"></h3><pre id="follow-up-exact-body"></pre><label class="email-consent"><input id="follow-up-confirm" type="checkbox">I reviewed this destination and exact content. Create this one follow-up.</label></div><p id="follow-up-status" role="status" aria-live="polite"></p><div id="follow-up-result" class="email-result" hidden></div><div class="email-buttons"><button type="button" class="button" id="follow-up-close">Close</button><button type="button" class="button" id="follow-up-edit-again" hidden>Edit draft</button><button type="button" class="button primary" id="follow-up-review-button">Review exact follow-up</button><button type="button" class="button primary" id="follow-up-create" hidden disabled>Create once</button><button type="button" class="button" id="follow-up-verify" hidden>Read and verify existing result</button></div></dialog>`);
 async function request(input){const r=await fetch('/api/follow-up-actions',{method:'POST',headers:getHeaders(),body:JSON.stringify(input),cache:'no-store'}),value=await r.json();if(!r.ok)throw Error(value.message||'Follow-up unavailable.');return value;}
 function panel(){const last=remembered();return `<section class="panel" id="follow-up-panel" style="margin-top:24px"><h2>Follow up on this analysis</h2><p class="panel-subtitle">Prepare a tracked investigation from the current route/date scope. Descriptions state synthetic data and all-channel totals. Drafting creates nothing; review the exact destination and content before confirming.</p><div class="email-buttons"><button type="button" class="button" data-follow-up="trello">Draft a task</button><button type="button" class="button" data-follow-up="github">Draft a technical issue</button>${last?'<button type="button" class="button" id="follow-up-history">Read last request</button>':''}</div><p class="panel-footnote">Task creation does not assign or resolve work. A technical issue does not change code. Provider credentials belong only in server settings. No email or saved fee is changed.</p><p id="follow-up-panel-status" role="status"></p></section>`;}
 function showResult(response){const result=response.result||{},el=$('#follow-up-result');el.replaceChildren();el.hidden=false;
  for(const text of ['Request: '+response.requestId,'Provider outcome: '+(result.state||'unknown'),'Exact independent verification: '+(result.verified?'matched':'not verified'),result.message||response.message]){const p=document.createElement('p');p.textContent=text;el.append(p);}
  const url=result.issueUrl||result.cardUrl;if(url){const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.textContent='Open the existing '+(result.issueUrl?'issue':'card');el.append(a);}
  $('#follow-up-status').textContent='Keep this request ID. Check the existing result before considering another request; no automatic retry is made.';
 }
 async function open(provider){
  if(busy)return;busy=true;started=false;reviewed=false;
  const input={...context(),provider,requestId:crypto.randomUUID(),operation:'preview'},key=contextKey();
  try{const p=await request(input);if(key!==contextKey())return;
   current={...input,key,preview:p};$('#follow-up-title').textContent=provider==='github'?'Draft a technical issue':'Draft a task';
   $('#follow-up-scope').textContent=`${p.scope.route} · ${p.scope.from} through ${p.scope.to} · cutoff ${p.scope.asof} · all booking channels${input.departureId?' · selected '+input.departureId:''}`;
   $('#follow-up-destination').textContent='Destination: '+p.target.label+(p.target.id?' · '+p.target.id:'');
   $('#follow-up-name').value=p.draft.title;$('#follow-up-body').value=p.draft.body;$('#follow-up-edit').hidden=false;$('#follow-up-review').hidden=true;
   $('#follow-up-review-button').hidden=false;$('#follow-up-edit-again').hidden=true;$('#follow-up-create').hidden=true;$('#follow-up-verify').hidden=true;$('#follow-up-result').hidden=true;
   $('#follow-up-confirm').disabled=false;$('#follow-up-confirm').checked=false;
   $('#follow-up-status').textContent=p.target.ready?p.target.note:'Draft only. '+(p.target.missing?.length?'Missing server settings: '+p.target.missing.join(', ')+'. ':'')+(p.target.note||'Connect the intended provider and destination before creating.');
   $('#follow-up-dialog').showModal();
  }catch(e){const el=$('#follow-up-panel-status');if(el)el.textContent=e.message;}finally{busy=false;}
 }
 async function history(){const last=remembered();if(!last)return;busy=true;
  try{const r=await request({...last,operation:'history'});current={...last};started=true;reviewed=false;$('#follow-up-title').textContent='Existing follow-up request';$('#follow-up-scope').textContent='Historical approved snapshot; current filter changes do not rewrite it.';$('#follow-up-destination').textContent=last.provider==='github'?'ayperr/ie-apps-action-lab':'Configured Trello destination';$('#follow-up-edit').hidden=true;$('#follow-up-review').hidden=true;for(const id of ['#follow-up-review-button','#follow-up-edit-again','#follow-up-create'])$(id).hidden=true;$('#follow-up-verify').hidden=false;showResult(r);$('#follow-up-dialog').showModal();}
  catch(e){$('#follow-up-panel-status').textContent=e.message;}finally{busy=false;}
 }
 function mount(){document.querySelectorAll('[data-follow-up]').forEach(b=>b.onclick=()=>open(b.dataset.followUp));if($('#follow-up-history'))$('#follow-up-history').onclick=history;}
 $('#follow-up-close').onclick=()=>{if(!busy)$('#follow-up-dialog').close();};
 $('#follow-up-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 $('#follow-up-confirm').onchange=()=>{$('#follow-up-create').disabled=!$('#follow-up-confirm').checked||!current?.preview.target.ready||busy||started;};
 $('#follow-up-edit-again').onclick=()=>{if(started)return;reviewed=false;$('#follow-up-edit').hidden=false;$('#follow-up-review').hidden=true;$('#follow-up-review-button').hidden=false;$('#follow-up-create').hidden=true;$('#follow-up-edit-again').hidden=true;};
 $('#follow-up-review-button').onclick=async()=>{
  if(busy||!current||started)return;busy=true;$('#follow-up-review-button').disabled=true;
  try{if(contextKey()!==current.key)throw Error('The selected analysis changed. Close and open a new draft.');
   const draft={title:$('#follow-up-name').value.trim(),body:$('#follow-up-body').value.trim()},p=await request({...context(),provider:current.provider,requestId:current.requestId,operation:'preview',draft});
   if(contextKey()!==current.key)throw Error('The selected analysis changed. Close and open a new draft.');
   current.preview=p;current.draft=draft;reviewed=true;$('#follow-up-reviewed-title').textContent=p.action.title;$('#follow-up-exact-body').textContent=p.exactBody;$('#follow-up-destination').textContent='Destination: '+p.target.label+' · '+(p.target.id||'not configured');
   $('#follow-up-edit').hidden=true;$('#follow-up-review').hidden=false;$('#follow-up-confirm').checked=false;$('#follow-up-create').hidden=false;$('#follow-up-create').disabled=true;$('#follow-up-edit-again').hidden=false;$('#follow-up-review-button').hidden=true;
   $('#follow-up-status').textContent=p.target.ready?'Exact reviewed content. No action has been created. Request '+current.requestId:'Draft is reviewable, but creation is blocked until lab access and provider setup are verified. Missing: '+(p.target.missing||[]).join(', ');
  }catch(e){$('#follow-up-status').textContent=e.message;}finally{busy=false;$('#follow-up-review-button').disabled=false;}
 };
 $('#follow-up-create').onclick=async()=>{
  if(busy||started||!reviewed||!$('#follow-up-confirm').checked||!current.preview.target.ready)return;
  if(contextKey()!==current.key){$('#follow-up-status').textContent='The selected analysis changed. Close and review a new draft.';return;}
  started=true;busy=true;$('#follow-up-create').disabled=true;$('#follow-up-edit-again').hidden=true;$('#follow-up-close').disabled=true;remember({provider:current.provider,requestId:current.requestId});
  $('#follow-up-status').textContent='Reserving this request, creating once, then reading the result independently…';
  try{showResult(await request({...context(),provider:current.provider,requestId:current.requestId,operation:'execute',draft:current.draft,fingerprint:current.preview.fingerprint,confirmed:true}));}
  catch(e){$('#follow-up-status').textContent=e.message+' Request '+current.requestId+'. Check history and destination; do not create again to check the result.';}
  finally{busy=false;$('#follow-up-create').hidden=true;$('#follow-up-close').disabled=false;$('#follow-up-verify').hidden=false;$('#follow-up-confirm').disabled=true;}
 };
 $('#follow-up-verify').onclick=async()=>{if(busy||!current)return;busy=true;try{showResult(await request({operation:'verify',provider:current.provider,requestId:current.requestId}));}catch(e){$('#follow-up-status').textContent=e.message;}finally{busy=false;}};
 return {panel,mount};
}
