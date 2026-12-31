import {digest} from './intakeFields';
import {Choice, dateOf, monthOf, need, Source, text} from './operations/common';
import {options, details} from './operations/options';
import type {Kind} from './operations/routing';

type Values = Record<string,string>;
const fields: Record<Kind,string> = {
  receivable:'tenant partner asOf', lodging:'room oldTeam newTeam effective startMonth endMonth',
  cardCheck:'company card month', material:'direction site product date quantity price tradeId',
  dispatch:'board from to site support change assignment', dailyEdit:'date report index manDay price',
  estimateDiff:'estimate base snapshot', planReview:'site plan package',
  declaration:'worker team month mode', wageSource:'company worker month',
};
const enums: Record<string,string[]> = {
  tenant:['cheongyeon','dawon'], direction:['inbound','outbound'], board:['confirmed','planned'],
  change:['add','remove'], mode:['all','corporate','labor'],
};
const changed='선택한 원본이 변경되었거나 범위를 벗어났습니다. 새로 선택해 주세요.';

export function parseConditions(kind:Kind,input:unknown):Values {
  const invalid='선택한 항목과 입력 조건을 확인해 주세요.';
  need(input && typeof input==='object' && !Array.isArray(input),invalid);
  const allowed=fields[kind].split(' ');
  need(Object.keys(input).every(k=>allowed.includes(k)),invalid);
  const values:Values={};
  for (const field of allowed) {
    const value=(input as Values)[field];
    need(typeof value==='string' && value===text(value) && value.length<=160,invalid);
    values[field]=value;
    if(field==='assignment' && !value)continue;
    if(field==='price' && !value && (kind==='dailyEdit'||values.direction==='outbound'))continue;
    need(value,invalid);
    if(enums[field]) need(enums[field].includes(value),invalid);
    if(['date','effective','from','to','asOf'].includes(field))dateOf(value);
    if(['startMonth','endMonth','month'].includes(field))monthOf(value);
    if(['quantity','price','index'].includes(field))need(/^\d{1,12}$/.test(value),invalid);
    if(field==='quantity')need(+value>0,invalid);
    if(field==='manDay')need(/^\d{1,2}(\.\d{1,3})?$/.test(value),invalid);
    if(field==='assignment'||field==='tradeId')need(/^[a-zA-Z0-9_-]{1,128}$/.test(value),invalid);
  }
  return values;
}

// Save only form conditions. Re-resolve master IDs and dependent choices on both save and resume.
// A name-based partner is persisted as a digest. Never save a draft, approval, balance or result.
export async function validateConditions(src:Source,kind:Kind,input:unknown,restore=false,version?:string) {
  const values=parseConditions(kind,input);
  const choices: Record<string,Choice[]> = {...await options(src,kind,values)};
  let stamp='';
  if(['estimateDiff','dailyEdit','planReview'].includes(kind)){
    const sampled=await details(src,kind,values);
    if('version' in sampled && typeof sampled.version==='string')stamp=sampled.version;
    if(kind==='dailyEdit')need(stamp&&stamp===version,'일보 작업자 구성이 달라졌습니다. 일보를 다시 선택해 주세요.');
    for(const [k,v] of Object.entries(sampled))if(Array.isArray(v))choices[k]=v;
  }
  for(const [field,items] of Object.entries(choices)){
    const matches=items.filter(item=>(!item.group||item.group===(field==='card'?values.company:values.site))&&
      (field==='partner'&&restore?digest(item.id):item.id)===values[field]);
    need(matches.length===1,changed);
    if(field==='partner')values.partner=restore?matches[0].id:digest(matches[0].id);
  }
  return {values,stamp};
}
