import {createFollowUpService} from '../server-lib/follow-up-actions.mjs';
import {labRequestAuthorization} from '../server-lib/lab-access.mjs';
const service=createFollowUpService();
export const maxDuration=60;
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
 const send=r=>{res.statusCode=r.status;res.end(JSON.stringify(r.body));};
 if(req.method!=='POST')return send({status:405,body:{message:'Use a reviewed POST action.'}});
 if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send({status:403,body:{message:'Origin not allowed.'}});
 if(!(req.headers['content-type']||'').startsWith('application/json'))return send({status:415,body:{message:'Use application/json.'}});
 try{
  let raw;if(req.body!==undefined)raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  else{const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>12000)return send({status:413,body:{message:'Request too large.'}});chunks.push(c);}raw=Buffer.concat(chunks).toString('utf8');}
  if(Buffer.byteLength(raw)>12000)return send({status:413,body:{message:'Request too large.'}});
  let input;try{input=JSON.parse(raw);}catch{return send({status:400,body:{message:'Invalid JSON.'}});}
  return send(await service.submit(input,labRequestAuthorization(req,res)));
 }catch{return send({status:503,body:{message:'Action status unavailable. Check existing request history before another attempt.'}});}
}
