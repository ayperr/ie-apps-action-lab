import {createHash} from 'node:crypto';
export const GUIDE_URL='https://mint-revenue-lab.vercel.app/mint-review-guide.md';
export const REVIEW_OWNER='mint-classroom-owner';
export const uuid=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const allowedFields=['flight_id','route','departure','as_of','review_reason'];
export const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const fieldMention=(question,field)=>question.toLowerCase().replace(/[_ -]+/g,' ').includes(field.toLowerCase().replace(/[_ -]+/g,' '));
export function parseGuide(text){
  if(typeof text!=='string'||text.length>10000)throw Error('Guide unavailable');
  const version=/^Guide-Version: (v\d+)\s*$/m.exec(text)?.[1];
  const line=/^Required-Fields: ([a-z_, ]+)\s*$/m.exec(text)?.[1];
  const fields=line?.split(',').map(s=>s.trim());
  if(!version||!fields?.length||new Set(fields).size!==fields.length||fields.some(f=>!allowedFields.includes(f))||!text.includes('## R1')||!text.includes('## R2'))throw Error('Guide unavailable');
  return {version,fields,hash:fingerprint(text)};
}
export function reviewSelection(data,sourceRecordId,reviewReason=''){
  const flight=data.flights.find(f=>f.id===sourceRecordId);
  if(!flight||typeof reviewReason!=='string'||reviewReason.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(reviewReason))throw Error('Invalid selection');
  return {flight_id:flight.id,route:flight.routeId,departure:flight.departure,as_of:data.meta.asOf,review_reason:reviewReason.trim()};
}
export function validateAssessment(value,selection,guide){
  const keys=['status','ruleId','reason','supportingField','supportingValue','question'];
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||Object.keys(value).some(k=>!keys.includes(k)))throw Error('Invalid assessment');
  const missing=guide.fields.find(f=>selection[f]===null||selection[f]===undefined||String(selection[f]).trim()==='');
  const expected=missing?'needs_info':'ready';
  if(value.status!==expected||value.ruleId!=='R1'||typeof value.reason!=='string'||value.reason.trim().length<8||value.reason.length>600||typeof value.question!=='string'||value.question.length>300)throw Error('Assessment disagrees with guide');
  if(value.supportingField!==(missing||'flight_id')||value.supportingValue!==String(missing?'':selection.flight_id))throw Error('Assessment evidence does not match selection');
  if(missing?(!fieldMention(value.question,missing)||!value.question.trim().endsWith('?')):value.question!=='')throw Error('Invalid follow-up question');
  return {...value,reason:value.reason.trim()};
}
