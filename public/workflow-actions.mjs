const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function createWorkflowActions({getHeaders}){
  let generation=0,lastResult=null;
  function panel(){
    return `<section class="panel" aria-label="Workflow connection"><h2>Test the connection</h2><p>Send a project name to your n8n workflow and read its greeting here. Use a fictional project name.</p><form id="workflow-test-form"><label class="email-field" for="workflow-project-name">Project name<input id="workflow-project-name" name="projectName" value="Mint Revenue Lab" maxlength="80" required autocomplete="off"></label><button class="button primary" type="submit">Test connection</button></form><p id="workflow-status" role="status" aria-live="polite">Checking connection settings…</p><div id="workflow-result" aria-live="polite"></div><p class="panel-footnote">This test runs only when clicked. It sends no email, creates no task and changes no booking or fare assumption.</p></section>`;
  }
  async function request(body){
    const response=await fetch('/api/mint-workflow',{method:'POST',headers:getHeaders(),credentials:'same-origin',cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});
    const result=await response.json();
    if(!response.ok)throw Object.assign(Error(result.message||'Workflow unavailable.'),{requestId:result.requestId});
    return result;
  }
  function show(result){
    const target=document.querySelector('#workflow-result');if(!target)return;
    target.innerHTML=result?`<article class="notice"><h3>Greeting returned</h3><p>${e(result.message)}</p><dl><dt>Project</dt><dd>${e(result.projectName)}</dd><dt>Request ID</dt><dd class="mono">${e(result.requestId)}</dd><dt>n8n execution</dt><dd>${e(result.executionId)}</dd></dl><p>Match the request ID to the webhook input and final output in n8n.</p></article>`:'';
  }
  function mount(){
    const version=++generation,form=document.querySelector('#workflow-test-form'),status=document.querySelector('#workflow-status');
    show(lastResult);
    request({operation:'status'}).then(r=>{if(version!==generation||!status.isConnected)return;status.textContent=!r.configured?'Connection setup is not finished yet.':r.authenticated?'Ready. Enter a project name and test the connection.':'Verify your lab access phrase above before testing.';}).catch(()=>{if(status.isConnected)status.textContent='Connection settings could not be checked.';});
    let busy=false;
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;busy=true;
      const button=form.querySelector('button'),input=form.querySelector('input'),projectName=input.value.trim();
      button.disabled=true;input.disabled=true;lastResult=null;show(null);status.textContent='Waiting for the n8n greeting…';
      try{const result=await request({operation:'hello',projectName});if(version!==generation||!form.isConnected)return;lastResult=result;show(result);status.textContent='The reply matches this project and request.';}
      catch(error){if(version!==generation||!status.isConnected)return;status.textContent=error.name==='TimeoutError'?'The response timed out. Inspect n8n before another test; no automatic retry was made.':error.message+(error.requestId?' Request ID: '+error.requestId:'');}
      finally{busy=false;if(form.isConnected){button.disabled=false;input.disabled=false;}}
    });
  }
  return {panel,mount};
}
