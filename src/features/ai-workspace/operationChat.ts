import {Choice,Choices,forms,Operation,Values} from './operations';

const compact=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const only=(a:string[])=>a.length===1?a[0]:'';
const pad=(n:string)=>n.padStart(2,'0');
const match=(s:string,re:RegExp)=>only(Array.from(s.matchAll(re),m=>m[1].replace(/,/g,'')));
const number=(s:string,re:RegExp)=>{
  const n=match(s,re);
  return n&&Number.isSafeInteger(Number(n))&&Number(n)>0?n:'';
};
function choose(field:string,options:Choice[],q:string,values:Values){
  if(field==='card'&&Array.from(q.matchAll(/(?:^|[^\d])(\d{4})(?![\d년]|-\d)/g)).length!==1)return '';
  const matches=options.filter(({label,group})=>{
    if(group&&group!==(field==='card'?values.company:values.site))return false;
    const parts=label.split(' · ').map(compact);
    if(field==='card'){
      const digits=label.match(/(\d{4})$/)?.[1];
      return !!digits&&digits===match(q,/(?:끝(?:자리|4자리)?|카드)[^\d]{0,4}(\d{4})(?!\d)/g);
    }
    if(field==='mode')return q.includes(parts[0])&&parts[0]!=='전체';
    if(field==='report')return parts.length>=2&&parts.slice(0,2).every(p=>p.length>=2&&q.includes(p));
    return parts[0].length>=2&&q.includes(parts[0]);
  });
  if(field==='product'&&matches.length>1){
    const specified=matches.filter(x=>{
      const [name,spec]=x.label.split(' · ').map(compact);
      return spec&&q.replace(/,/g,'').includes((name+spec).replace(/,/g,''));
    });
    return only(specified.map(c=>c.id));
  }
  return only(matches.map(c=>c.id));
}

// Use only visible, authorized choices. No lab defaults or inferred row IDs from the model.
export function chatValues(kind:Operation,question:string,choices:Choices={},previous?:Values):Values{
  const q=compact(question);
  const dates=Array.from(q.matchAll(/(?:^|[^\d])(20\d\d)(?:년|[-./])(\d{1,2})(?:월|[-./])(\d{1,2})(?:일|(?![\d팀월]))/g),
    m=>m[1]+'-'+pad(m[2])+'-'+pad(m[3]));
  const validDates=dates.every(d=>Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d);
  const day=validDates?only(dates):'';
  const months=Array.from(q.matchAll(/(?:^|[^\d])(20\d\d)(?:년|[-./])(0?[1-9]|1[012])(?:월|(?![\d./-]))/g),m=>m[1]+'-'+pad(m[2]));
  const values:Values={};
  for(const [field,,type] of forms[kind].fields){
    if(type==='date')values[field]=day;
    else if(type==='month')values[field]=only(months);
    else if(!type||Array.isArray(type))values[field]=choose(field,Array.isArray(type)?type:choices[field]||[],q,values);
    else values[field]='';
  }
  if(kind==='lodging'){
    // Team direction requires explicit selection in this tool. The chat transfer uses its own resolver.
    values.oldTeam='';values.newTeam='';
  }
  if(kind==='material'){
    values.tradeId=previous?.tradeId||'erp-'+crypto.randomUUID();
    values.quantity=number(q,/(?:수량|입고량|출고량)[:=]?(\d+)(?![\d.,])/g);
    if(values.direction==='inbound')values.price=number(q,/단가[:=]?(\d{1,3}(?:,\d{3})+|\d+)(?![\d.,])/g);
  }
  if(kind==='dailyEdit')values.manDay=match(q,/공수[:=]?(\d+(?:\.\d+)?)(?![\d.,])/g);
  if(kind==='dispatch'&&dates.length===2&&validDates&&dates[0]<=dates[1]&&q.includes('부터')&&q.includes('까지')){
    [values.from,values.to]=dates;
  }
  if(kind==='estimateDiff'){
    const version=match(q,/(?:^|[^a-z0-9])(v\d+)(?![a-z0-9])/g);
    values.base=only((choices.base||[]).filter(x=>x.id.toLowerCase()===version).map(x=>x.id));
    values.snapshot=/현재(?:저장)?본/.test(q)&&choices.snapshot?.some(x=>x.id==='current')?'current':'';
  }
  return values;
}

// Automatic execution is limited to read-only comparisons with all inputs pinned.
export const autoCompare=(kind:Operation,command:string)=>
  (kind==='cardCheck'||kind==='estimateDiff')&&/비교|대조|차이/.test(command)&&
  !/말고|제외|취소해|하지|또는|아니|승인해|삭제|저장해|보내|전송/.test(command);
