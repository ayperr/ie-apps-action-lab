import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';

const reply=(status,body)=>({status,body});
const digest=s=>createHash('sha256').update(s).digest();
const namePattern=/^[\p{L}\p{N} .,'&()\/-]{1,80}$/u;

export function workflowSettings(env){
  try{
    const url=new URL(env.N8N_WEBHOOK_URL);
    if(url.protocol!=='https:'||url.hostname!=='mint-revenue-lab.app.n8n.cloud'||url.port||url.username||url.password||url.search||url.hash||!/^\/webhook\/[\w-]+$/.test(url.pathname))return null;
    const secret=env.N8N_WEBHOOK_SECRET;
    if(typeof secret!=='string'||secret.length<32||secret.length>256||/[\r\n]/.test(secret))return null;
    return {url:url.href,secret};
  }catch{return null;}
}

export function createWorkflowService({env=process.env,fetchImpl=fetch,makeId=randomUUID,now=Date.now}={}){
  const calls=[];
  const authorized=header=>typeof env.LAB_ACCESS_KEY==='string'&&env.LAB_ACCESS_KEY.length>=32&&env.LAB_ACCESS_KEY.length<=256&&typeof header==='string'&&timingSafeEqual(digest(header),digest('Bearer '+env.LAB_ACCESS_KEY));
  async function submit(input,header){
    if(!input||typeof input!=='object'||Array.isArray(input)||!['status','hello'].includes(input.operation)||Object.keys(input).some(k=>!['operation','projectName'].includes(k)))return reply(400,{message:'Unsupported workflow request.'});
    const config=workflowSettings(env);
    if(input.operation==='status')return reply(200,{configured:!!config,authenticated:authorized(header)});
    if(!authorized(header))return reply(401,{message:'Verify lab access in Email connection & lab access first. No workflow was called.'});
    const projectName=typeof input.projectName==='string'?input.projectName.trim():'';
    if(!namePattern.test(projectName))return reply(400,{message:'Use a project name of 1–80 letters, numbers, spaces or simple punctuation.'});
    if(!config)return reply(503,{message:'The n8n connection is not configured. Dashboard figures remain available.'});
    const t=now();while(calls.length&&calls[0]<=t-60000)calls.shift();
    if(calls.length>=8)return reply(429,{message:'Wait a minute before another connection test.'});
    calls.push(t);
    const requestId=makeId();
    try{
      const response=await fetchImpl(config.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json','X-Mint-Webhook-Key':config.secret},body:JSON.stringify({operation:'hello',projectName,requestId})});
      if(!response.ok)throw Error('Upstream refused');
      // Bound the response before parsing; never reflect upstream errors, URLs or credentials.
      if(Number(response.headers?.get('content-length')||0)>16000)throw Error('Large response');
      const raw=await response.text();if(raw.length>16000)throw Error('Large response');
      const result=JSON.parse(raw);
      if(!result||result.requestId!==requestId||result.projectName!==projectName||typeof result.message!=='string'||!result.message.trim()||result.message.length>600||!result.message.toLowerCase().includes(projectName.toLowerCase())||!/^\d{1,30}$/.test(String(result.executionId||'')))throw Error('Unmatched response');
      return reply(200,{message:result.message.trim(),projectName,requestId,executionId:String(result.executionId)});
    }catch{
      return reply(502,{message:'The workflow did not return a matching greeting. Check this request in n8n before trying again; no automatic retry was made.',requestId});
    }
  }
  return {submit};
}
