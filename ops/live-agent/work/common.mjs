import {work} from './catalog.mjs';
export const arr = x => Array.isArray(x) ? x : [];
export const txt = v => typeof v === 'string' ? v.trim() : '';
export const clean = v => txt(v).replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+|(?:\d[\s-]*){7,}/gi,
  match=>/^\d{4}-\d\d-\d\d\s*$/.test(match) ? match : '[가림]')
  .replace(/[\u0000-\u001f]/g,' ').slice(0,360);
export const masked = v => txt(v) ? txt(v)[0]+'**' : '미지정';
export const num = v => {
  if (typeof v==='string' && /^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(v.trim())) v=Number(v.trim().replaceAll(',',''));
  return typeof v==='number' && Number.isFinite(v) && Math.abs(v)<=Number.MAX_SAFE_INTEGER ? v : null;
};
export const round = v => Math.round(v*10000)/10000;
export const sum = values => values.length && values.every(x=>num(x)!=null) ?
  num(round(values.reduce((a,b)=>a+num(b),0))) : null;
export const sub = (a,b) => num(a)==null||num(b)==null ? null : round(num(a)-num(b));
export const dateOf = v => {
  if (!v) return '';
  if (typeof v==='string' && /^\d{4}-\d\d-\d\d$/.test(v)) return v;
  let at = typeof v?.toMillis==='function' ? v.toMillis() : v?.__teamTimestamp ??
    (v.seconds!=null ? v.seconds*1000 : typeof v==='number' ? v : Date.parse(v));
  return Number.isFinite(at) && Math.abs(at)<8e15 ? new Date(at+32400000).toISOString().slice(0,10):'';
};
export const plus = (d,n) => new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
export const monthAfter = m => new Date(Date.parse(m+'-01')+32*86400000).toISOString().slice(0,7);
export const within = (x,c) => Boolean(x && x>=c.from && x<=c.to);
export const siteName=x=>txt(x.siteName||x.projectName||x.siteSnapshot?.name||x.siteSnapshot?.siteName);
export const nameKey=x=>siteName(x).toLowerCase().replace(/\s+/g,'');
export const active = x => x && !x.deletedAt && !x.isDeleted && !x.cancelledAt && !x.practice &&
  !/^(취소|삭제|반려|cancelled|canceled|deleted|rejected)$/i.test(x.status);
export const pending = x => /^(대기|신청|pending|requested|submitted|요청|open|검토중|미승인)$/i.test(x.status);
export const closed = x => /^(done|completed|closed|paid|answered|완료|마감|완납|처리완료|rejected|반려)$/i.test(x.status) || x.completedAt;
export const proof = v => v ? '있음' : '미확인';
export function group(rows, key) {
  const data=new Map();
  for (const r of rows) {
    const id=key(r);
    if (!data.has(id)) data.set(id,[]);
    data.get(id).push(r);
  }
  return [...data.entries()];
}
export function distinct(rows,key) {
  return group(rows,key).map(([,r])=>r[0]);
}
export function choice(c,key,label,rows,display,optional=false) {
  const options=rows.filter(r=>r.id).map((row,i)=>[String(row.id),clean(String(display(row)||'이름 없음'))+' · '+(i+1)]);
  const selected=options.find(([id])=>id===c.fields[key]);
  c.controls.push({key,label,options,optional,selected:selected?.[0]||''});
  if (!selected && (!optional||c.fields[key])) c.missing.push(options.length ? label+' 선택' : label+' 원본 없음');
  return selected ? rows.find(r=>String(r.id)===selected[0]) : undefined;
}
// A typed team number is a name, never an index into a list. Keep the
// selector, the visible table and any export on the same unambiguous ID.
export function teamChoice(c,label,options) {
  let id=c.selectedTeamId ?? c.fields.team;
  if(c.team){
    const name=s=>txt(s).replace(/\s+/g,'');
    const named=options.filter(x=>x.id&&name(x.name)===name(c.team));
    if(named.length!==1 || (id && String(named[0].id)!==id)){
      c.missing.push('팀명을 확인하고 '+label+' 선택');
      id='';
    }else id=String(named[0].id);
  }
  return choice({...c,fields:{...c.fields,team:id}},'team',label,options,x=>x.name,true);
}
export function input(c,key,label,type='text',optional=false) {
  c.controls.push({key,label,type,optional});
  const v=txt(c.fields[key]);
  if (type==='number' && v && (num(v)==null || num(v)<0)) c.missing.push(label+' 확인');
  if (!v && !optional) c.missing.push(label+' 입력');
  return v;
}
export function table(header,rows,note='') {
  const columns=header.split('|');
  return {columns,rows:rows.map(r=>columns.map((_,i)=>{
    const v=r[i];
    if (typeof v==='number') return num(v)??'확인 필요';
    if (v==null||v===''||typeof v==='object') return '확인 필요';
    return clean(String(v))||'—';
  })),note};
}
export const evidence = (c, header, rows, note) => {
  if (!c.file?.rows?.length) c.missing.push('열이 있는 엑셀 첨부');
  return table(header,rows,note);
};
export function context(id, data, options) {
  const c={...options, id, fields:options.fields||{}, controls:[], missing:[], data,
    month:options.from.slice(0,7), local:options.file?.rows || [], spec:work[id]};
  return c;
}
export const dailyRows = data => data.daily.filter(active).flatMap(r=>arr(r.workers).filter(active).map(w=>({
  id:r.id, day:r.date, site:r.siteId, siteName:r.siteName, worker:w.workerId, name:w.name,
  team:w.workerTeamId||w.teamId||r.teamId, teamName:w.workerTeamName||w.teamName||r.teamName,
  target:r.responsibleTeamId||r.teamId, targetName:r.responsibleTeamName||r.teamName,
  company:r.constructorCompanyId||r.companyId, companyName:r.constructorCompanyName||r.companyName,
  unit:num(w.manDay), price:num(w.unitPrice), amount:num(w.amount) ??
    (num(w.manDay)!=null && num(w.unitPrice)!=null ? Math.round(num(w.manDay)*num(w.unitPrice)):null),
  payType:txt(w.salaryModel)||txt(w.payType),support:/지원/.test(w.payType||w.salaryModel)
})));
export function masterLookup(rows){
  const index=new Map(rows.filter(x=>x.id).map(r=>[r.id,r]));
  const legacy=new Map();
  for(const r of rows)if(r.legacyId&&!index.has(r.legacyId))legacy.set(r.legacyId,legacy.has(r.legacyId)?null:r);
  return id=>index.get(id)||legacy.get(id);
}
export const parts = (x) => {
  const period = x.yearMonth || dateOf(x.date).slice(0,7);
  return {period,team:x.teamName||x.chargeToTeamName||'',site:x.siteName||''};
};
export const field = (r,...keys) => keys.map(k=>r[k]).find(v=>v!==undefined && v!==null && v!=='');
export const T = (name, rows) => table(name,rows);

// A name-only row can suggest a link to at most one ID. Ambiguous names
// and unnamed records must never collapse unrelated sites into one total.
export function identifySite(rows){
  const ids=new Map(),aliases=new Map();
  for(const r of rows){
    const name=nameKey(r);
    if(!r.siteId||!name)continue;
    if(!ids.has(name))ids.set(name,new Set());
    ids.get(name).add(r.siteId);
    if(!aliases.has(r.siteId))aliases.set(r.siteId,new Set());
    aliases.get(r.siteId).add(name);
  }
  const orphans=new WeakMap();
  let sequence=0;
  return r=>{
    const name=nameKey(r),matches=ids.get(name);
    const id=r.siteId||(matches?.size===1?[...matches][0]:null);
    if(id){
      if(aliases.get(id)?.size>1){
        if(!orphans.has(r))orphans.set(r,'unknown:'+(++sequence));
        return orphans.get(r);
      }
      return 'id:'+id;
    }
    if(name&&!matches)return 'name:'+name;
    if(!orphans.has(r))orphans.set(r,'unknown:'+(++sequence));
    return orphans.get(r);
  };
}
