import {createHash,timingSafeEqual} from 'node:crypto';
import {mintFinding} from './mint-email.mjs';
import {createGithubIssue,githubHeaders,actionMarker} from '../reference/github-issue.mjs';
import {createTrelloCard,verifyTrelloCard,trelloConfigFromEnv,validateTrelloDestination,trelloCardPayload} from '../reference/trello-card.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const reply=(status,state,message,extra={})=>({status,body:{state,message,...extra}});
const allowed=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
export function githubIssueBody(a){return `${a.body.trim()}\n\n---\nSource record: \`${a.recordId}\`\nAction request: \`${a.requestId}\`\n${actionMarker(a.requestId)}`;}
export function createFollowUpService({env=process.env,fetchImpl=fetch,loadData,ledger,transports={}}={}){
  const repo={owner:'ayperr',repo:'ie-apps-action-lab'};
  const auth=header=>typeof env.LAB_ACCESS_KEY==='string'&&env.LAB_ACCESS_KEY.length>=32&&env.LAB_ACCESS_KEY.length<=256&&typeof header==='string'&&header.startsWith('Bearer ')&&timingSafeEqual(Buffer.from(hash(header.slice(7)),'hex'),Buffer.from(hash(env.LAB_ACCESS_KEY),'hex'));
  const github=()=>({...repo,token:env.GITHUB_ISSUES_TOKEN});
  const trello=()=>trelloConfigFromEnv(env);
  const storageReady=()=>!!env.SUPABASE_SECRET_KEY;
  const baseReady=()=>/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(env.SUPABASE_URL||'');
  const configured=p=>p==='github'?!!env.GITHUB_ISSUES_TOKEN:validateTrelloDestination(trello());
  const missing=p=>[...(!storageReady()?['SUPABASE_SECRET_KEY']:[]),...(p==='github'?(!env.GITHUB_ISSUES_TOKEN?['GITHUB_ISSUES_TOKEN']:[]):['TRELLO_API_KEY','TRELLO_TOKEN','TRELLO_LIST_ID'].filter(k=>!env[k]))];
  async function json(url,options={}){const r=await fetchImpl(url,{...options,signal:AbortSignal.timeout(12000),redirect:'error'});if(!r.ok)throw Error('Connection could not be verified.');return r.json();}
  async function db(path,options={}){
    if(!baseReady()||!storageReady())throw Error('Action storage is unavailable.');
    return fetchImpl(env.SUPABASE_URL+'/rest/v1/'+path,{...options,headers:{apikey:env.SUPABASE_SECRET_KEY,'Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout(12000),redirect:'error'});
  }
  const store=ledger||{
    async get(id){const r=await db('mint_lab_action_requests?request_id=eq.'+id+'&select=*');if(!r.ok)throw Error('History unavailable.');return (await r.json())[0];},
    async claim(row){const r=await db('mint_lab_action_requests',{method:'POST',body:JSON.stringify(row)});if(r.status===409)return false;if(!r.ok)throw Error('History unavailable.');return true;},
    async finish(id,result){const r=await db('mint_lab_action_requests?request_id=eq.'+id,{method:'PATCH',body:JSON.stringify({result})});if(!r.ok)throw Error('Receipt could not be retained.');}
  };
  const dataset=loadData||(()=>json(env.SUPABASE_URL+'/rest/v1/rpc/mint_lab_dataset',{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:'{}'}));
  async function inspect(provider){
    if(!configured(provider)||!storageReady())return {ready:false,missing:missing(provider),label:provider==='github'?'ayperr/ie-apps-action-lab':'Trello destination not configured'};
    if(provider==='github'){
      const r=await json('https://api.github.com/repos/ayperr/ie-apps-action-lab',{headers:githubHeaders(github().token)});
      if(r.full_name?.toLowerCase()!=='ayperr/ie-apps-action-lab'||!r.has_issues||r.archived)throw Error('The intended repository must allow Issues.');
      await json('https://api.github.com/repos/ayperr/ie-apps-action-lab/issues?state=all&per_page=1',{headers:githubHeaders(github().token)});
      return {ready:true,id:'ayperr/ie-apps-action-lab',label:'ayperr/ie-apps-action-lab',url:'https://github.com/ayperr/ie-apps-action-lab/issues',note:'Repository and Issues reads verified. Creation permission is verified only by an approved real issue.'};
    }
    const c=trello(),headers={Authorization:`OAuth oauth_consumer_key="${c.apiKey}", oauth_token="${c.token}"`};
    const l=await json('https://api.trello.com/1/lists/'+c.listId+'?fields=id,name,idBoard,closed',{headers});
    if(l.id!==c.listId||l.closed||!/^[a-f0-9]{24}$/i.test(l.idBoard))throw Error('The intended list must be open.');
    const b=await json('https://api.trello.com/1/boards/'+l.idBoard+'?fields=id,name,closed,url',{headers});
    if(b.closed||b.id!==l.idBoard)throw Error('The intended board must be open.');
    const url=new URL(b.url);if(url.origin!=='https://trello.com'||!url.pathname.startsWith('/b/'))throw Error('Unexpected board URL.');
    return {ready:true,id:c.listId,boardId:b.id,label:b.name+' / '+l.name,url:url.href,note:'Board and destination list independently read. Creation does not assign or resolve the task.'};
  }
  function draft(finding,provider,departureId){
    const selected=departureId||'mint-portfolio';
    return {title:provider==='github'?'[Mint lab] Investigate unavailable email status readback':`[Synthetic Mint] Review ${selected} inventory assumptions`,body:provider==='github'?
      'Observed during the prior classroom email verification: the provider accepted the email, Resend independently showed Delivered, and the owner confirmed receipt. Automatic provider-status readback in Mint remained unverified. Existing request: 201cd556-21c7-400c-9579-ef89ef1a6512; provider ID: 01a1ec07-48ca-76de-bf3f-334143281ecb.\n\nExpected: distinguish accepted, delivered and unknown, retain identifiers, and verify exact content independently. Investigate the read response and minimum provider permissions; a permissions problem is a hypothesis, not a proven cause. Local timeout fixtures pass. Do not send another email to reproduce this issue.\n\nRequested result: document the cause, a bounded correction and a read-only verification path.':
      'Review the synthetic inventory finding below before considering any upgrade offer. Inspect booking pace and low/base/high demand sensitivity; identify what real demand evidence would change a hold-versus-upgrade recommendation.\n\nRequested response: proposed next step, supporting assumptions, owner role and timing. This card does not prove uplift, assign a person or resolve the investigation.'};
  }
  async function prepared(input,header){
    const data=await dataset(),finding=mintFinding(data,input.scope),departureId=input.departureId||null;
    if(departureId&&!finding.flightIds.includes(departureId))throw Error('Selected departure is outside the reviewed scope.');
    const recordId=departureId||'mint-portfolio';
    let target={ready:false,id:input.provider==='github'?'ayperr/ie-apps-action-lab':env.TRELLO_LIST_ID||null,label:input.provider==='github'?'ayperr/ie-apps-action-lab':'Verify the intended Trello board and list after lab access',missing:missing(input.provider),note:'Verify lab access to inspect the provider. No action has been created.'};
    if(auth(header)){try{target=await inspect(input.provider);}catch{target={...target,note:'Provider connection could not be verified. Check the configured permissions and destination. Drafting remains available; creation is blocked.'};}}
    const fingerprint=hash(JSON.stringify({finding:finding.fingerprint,recordId,provider:input.provider,destination:target.id||null}));
    let detail='';if(departureId){const f=data.flights.find(x=>x.id===departureId),bs=data.bookings.filter(x=>x.flightId===departureId&&x.bookingDate<=finding.scope.asof);detail=`\nSelected departure: ${departureId}; ${bs.length}/${f.mintCapacity} booked; ${f.mintCapacity-bs.length} remaining; booked fares USD ${bs.reduce((s,b)=>s+b.fare,0)}. All channels.`;}
    const url='https://mint-revenue-lab.vercel.app/?'+new URLSearchParams({...finding.scope,...(departureId?{view:'detail',flight:departureId}:{view:'overview'})});
    const footer=`\n\nSource: reproducible synthetic data, not JetBlue operating results.\n${finding.context}${detail}\nPortfolio booked revenue: USD ${finding.values.revenue}; remaining seats: ${finding.values.remaining}; booked/capacity: ${finding.values.booked}/${finding.values.capacity}.\nSource fingerprint: ${finding.fingerprint}\nView: ${url}`;
    const d=input.draft||draft(finding,input.provider,departureId);
    const action={requestId:input.requestId,recordId,title:d.title.trim(),body:d.body.trim()+footer};
    return {target,fingerprint,draft:d,action,scope:finding.scope,exactBody:input.provider==='github'?githubIssueBody(action):trelloCardPayload(action).desc};
  }
  async function verify(row){
    if(row.provider==='trello'){
      if(!row.result?.cardId)return {...row.result,state:row.result?.state||'unknown',verified:false,message:'No card ID is available. Inspect the destination and request marker before considering another request.'};
      let r;try{r=await (transports.verifyTrelloCard||verifyTrelloCard)(trello(),row.action,row.result.cardId,{fetchImpl});}catch{r={state:'unknown'};}
      return {...row.result,verified:r.state==='verified',verification:r.state,message:r.state==='verified'?'Card title, description and destination list independently match. Assignment and resolution are separate.':'Card creation receipt retained; independent content verification is unavailable or mismatched.'};
    }
    if(!row.result?.issueNumber)return {...row.result,state:row.result?.state||'unknown',verified:false,message:'No issue number is available. Inspect the destination and request marker before considering another request.'};
    try{
      const r=await json('https://api.github.com/repos/ayperr/ie-apps-action-lab/issues/'+row.result.issueNumber,{headers:githubHeaders(github().token)});
      const verified=!r.pull_request&&r.number===row.result.issueNumber&&r.id===row.result.issueId&&r.title===row.action.title&&r.body===githubIssueBody(row.action)&&r.html_url===row.result.issueUrl;
      return {...row.result,verified,message:verified?'Issue title, body and repository independently match. The issue requests investigation; no code was changed.':'Issue exists but the independent read does not match every approved field.'};
    }catch{return {...row.result,verified:false,message:'Issue creation receipt retained. Independent readback is unavailable; check the existing issue before retrying.'};}
  }
  async function submit(input,header){
    if(!allowed(input,['operation','provider','scope','departureId','draft','requestId','fingerprint','confirmed'])||!['preview','execute','verify','history'].includes(input.operation)||!['github','trello'].includes(input.provider)||!uuid.test(input.requestId||''))return reply(400,'rejected','Use a supported action and request ID.');
    if(input.draft!==undefined&&(!allowed(input.draft,['title','body'])||typeof input.draft.title!=='string'||!input.draft.title.trim()||input.draft.title.length>200||/[\r\n\0]/.test(input.draft.title)||typeof input.draft.body!=='string'||input.draft.body.trim().length<12||input.draft.body.length>7500||input.draft.body.includes('\0')))return reply(400,'rejected','Use a title up to 200 characters and a description of 12–7,500 characters.');
    if(input.departureId!==undefined&&input.departureId!==null&&!/^ML-\d{3}$/.test(input.departureId))return reply(400,'rejected','Invalid departure.');
    if(input.operation!=='preview'&&!auth(header))return reply(401,'rejected','Verify lab access first. No provider action was made.');
    try{
      if(['verify','history'].includes(input.operation)){
        const row=await store.get(input.requestId);if(!row||row.provider!==input.provider)return reply(404,'unavailable','No matching retained action request.');
        if(input.operation==='history')return reply(200,'history','Retained request; never automatically retried.',{requestId:input.requestId,result:row.result||{state:'pending',verified:false,message:'Outcome pending or uncertain. Check the destination before another request.'}});
        const result=await verify(row);await store.finish(input.requestId,result);return reply(200,'checked',result.message,{requestId:input.requestId,result});
      }
      const p=await prepared(input,header);
      if(input.operation==='preview')return reply(200,'preview','Draft only. No card or issue has been created.',p);
      if(input.confirmed!==true||!input.draft||typeof input.fingerprint!=='string')return reply(400,'rejected','Review and explicitly confirm the exact destination and content.');
      if(p.fingerprint!==input.fingerprint)return reply(409,'stale','Source context or destination changed. Open a new review. No provider action was made.');
      if(!p.target.ready)return reply(503,'unconfigured','Complete server-side connection setup first. No provider action was made.',{missing:missing(input.provider)});
      const digest=hash(JSON.stringify({provider:input.provider,action:p.action,destination:p.target.id,fingerprint:p.fingerprint}));
      const row={request_id:input.requestId,provider:input.provider,digest,action:p.action,destination:p.target};
      if(!await store.claim(row)){
        const previous=await store.get(input.requestId);
        if(previous.digest!==digest)return reply(409,'conflict','This request ID belongs to different reviewed content.');
        return reply(200,'retained','Existing request retained; no second creation attempted.',{requestId:input.requestId,result:previous.result||{state:'pending',verified:false,message:'The original outcome is pending or uncertain. Inspect the destination before another request.'}});
      }
      let result;
      try{result=await (input.provider==='github'?(transports.createGithubIssue||createGithubIssue)(github(),p.action,{fetchImpl}):(transports.createTrelloCard||createTrelloCard)(trello(),p.action,{fetchImpl}));}
      catch{result={state:'unknown'};}
      row.result={...result,verified:false,message:result.state==='created'?'Created; independent readback pending.':'Outcome uncertain or rejected. Check destination and request marker; do not automatically create again.'};
      if(result.state==='created')row.result=await verify(row);
      try{await store.finish(input.requestId,row.result);}catch{row.result.message+=' Receipt storage needs checking. The reserved request will not be retried.';}
      return reply(200,'result',row.result.message,{requestId:input.requestId,result:row.result});
    }catch{return reply(503,'unavailable','Connection or source verification is unavailable. Keep any existing request ID and check history/destination before another attempt. No automatic retry was made.');}
  }
  return {submit};
}
