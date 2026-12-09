import {createReviewService} from '../server-lib/mint-review.mjs';
import {labRequestAuthorization} from '../server-lib/lab-access.mjs';
const service=createReviewService();
export const maxDuration=60;
export default async function handler(req,res){
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
  const send=r=>{res.statusCode=r.status;res.end(JSON.stringify(r.body));};
  try{
    if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send({status:403,body:{message:'Origin not allowed.'}});
    if(req.method!=='POST')return send({status:405,body:{message:'Use POST.'}});
    if(!(req.headers['content-type']||'').startsWith('application/json'))return send({status:415,body:{message:'Use application/json.'}});
    let raw;if(req.body!==undefined)raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);else{const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>14000)return send({status:413,body:{message:'Request too large.'}});chunks.push(chunk);}raw=Buffer.concat(chunks).toString('utf8');}
    if(Buffer.byteLength(raw)>14000)return send({status:413,body:{message:'Request too large.'}});
    let input;try{input=JSON.parse(raw);}catch{return send({status:400,body:{message:'Invalid JSON.'}});}
    return send(await service.submit(input,{labHeader:labRequestAuthorization(req,res),workflowHeader:req.headers['x-mint-webhook-key']}));
  }catch{return send({status:503,body:{message:'Inventory review unavailable. No successful save is claimed.'}});}
}
