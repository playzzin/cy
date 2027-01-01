import {dailyFields} from '../../utils/dailyImportFields';
export type Stage='template'|'mapping'|'errors'|'draft';
export type Command={stage:Stage;integrated?:boolean;only?:'missing'|'required'|'uncertain'|'valid'};
export function workbookCommand(value:string,active=false):Command|undefined{
  const q=value.normalize('NFKC').toLowerCase().replace(/\s/g,'');
  if(/실제등록|결재|발송|저장해|승인|바로등록|급여|계좌|보내|전송|수정해/.test(q))return;
  if(/일보|출역표/.test(q)&&/양식|템플릿/.test(q)&&/엑셀|작성법|샘플/.test(q))return {stage:'template'};
  if(/엑셀/.test(q)&&/열|헤더|컬럼/.test(q)&&/필드|통합db|연결|대응/.test(q))return {stage:'mapping',integrated:/통합db/.test(q)};
  if(/중복/.test(q)&&/누락/.test(q)&&/행/.test(q)&&/파일|엑셀/.test(q))return {stage:'errors'};
  if(/출역표|출근표|엑셀/.test(q)&&/일보/.test(q)&&/초안/.test(q))return {stage:'draft'};
  if(!active)return;
  if(/(?:꼭채울|필수|꼭입력)/.test(q))return {stage:'template',only:'required'};
  if(/확실하지|미결|애매한|불확실/.test(q))return {stage:'mapping',only:'uncertain'};
  if(/누락(?:된)?행만/.test(q))return {stage:'errors',only:'missing'};
  if(/오류없는|정상행|유효한행/.test(q))return {stage:'draft',only:'valid'};
}
type Line={sheet:string;row:number;values:string[]};
export type InputSheet={name:string;integrated:boolean;labels:string[];keys:string[];lines:Line[]};
const clean=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s_*]/g,'');
export const required=dailyFields.filter(f=>f.required);
const integratedFields=dailyFields.filter(f=>f.key!=='responsibleTeamName').map(f=>f.key==='teamName'?{
  ...f,label:'현장담당팀',aliases:['현장소속팀','담당팀','팀명','팀','해당팀','현장담당','responsibleTeamName']
}:f).concat([{key:'workerTeamName',label:'소속팀',aliases:['작업팀'],example:'2팀',required:false}]);
export const fieldsFor=(integrated:boolean)=>integrated?integratedFields:dailyFields;
function suggest(label:string,examples:string[],integrated:boolean){
  const field=fieldsFor(integrated).find(f=>[f.label,...f.aliases,f.key].some(a=>clean(a)===clean(label)));
  if(!field)return '';
  if(field.key==='date'&&examples.some(s=>!dateOf(s)))return '';
  if(['unitPrice','manDay'].includes(field.key)&&examples.some(s=>!numberOf(s)))return '';
  return field.key;
}
function dateOf(value:string){
  const parts=value.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  if(!parts)return '';
  const date=[parts[1],parts[2].padStart(2,'0'),parts[3].padStart(2,'0')].join('-');
  const dt=Date.parse(date+'T00:00:00Z');
  return Number.isFinite(dt)&&new Date(dt).toISOString().slice(0,10)===date?date:'';
}
const numberOf=(s:string)=>/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)?Number(s.replace(/,/g,'')):0;
export async function parseDaily(bytes:ArrayBuffer,forceIntegrated=false){
  if(!bytes.byteLength||bytes.byteLength>2*1024*1024)throw Error('2MB 이하의 가상 출역표를 선택해 주세요.');
  const x=await import('xlsx');
  const book=x.read(bytes,{type:'array',cellNF:true,cellFormula:true,cellHTML:false,cellDates:false,sheetRows:1002});
  if(!book.SheetNames.length||book.SheetNames.length>8)throw Error('1~8개 시트만 확인할 수 있습니다.');
  let total=0;
  return book.SheetNames.map((name,sheetIndex):InputSheet=>{
    const sheet=book.Sheets[name];
    if(book.Workbook?.Sheets?.[sheetIndex]?.Hidden||!sheet['!ref']||sheet['!merges']?.length)throw Error(name+'의 숨김·병합·빈 시트를 확인해 주세요.');
    const range=x.utils.decode_range(sheet['!fullref']||sheet['!ref']);
    if(range.e.r>1000||range.e.c>=40)throw Error('시트당 40열, 전체 1,000행까지 가능합니다.');
    const lines:Line[]=[];
    for(let r=range.s.r;r<=range.e.r;r++){
      const values=Array.from({length:range.e.c+1},(_,c)=>{
        const cell=sheet[x.utils.encode_cell({r,c})];
        if(!cell)return '';
        if(cell.f||cell.F||cell.t==='e')throw Error(name+' '+(r+1)+'행 수식과 오류를 값으로 바꿔주세요.');
        const v=String(cell.v??'').trim();
        if(v.length>120||Array.from(v).some(c=>c.charCodeAt(0)<9))throw Error('값이 너무 길거나 읽을 수 없습니다.');
        if(cell.t==='n'&&typeof cell.z==='string'&&x.SSF.is_date(cell.z)){
          const d=x.SSF.parse_date_code(cell.v,{date1904:!!book.Workbook?.WBProps?.date1904});
          if(d)return [d.y,String(d.m).padStart(2,'0'),String(d.d).padStart(2,'0')].join('-');
        }
        return v;
      });
      if(values.some(Boolean))lines.push({sheet:name,row:r+1,values});
    }
    const labels=lines.shift()?.values||[];
    total+=lines.length;
    if(!lines.length||total>1000)throw Error('시트 첫 줄에 제목과 그 아래 1~1,000개의 자료 행이 필요합니다.');
    const integrated=forceIntegrated||labels.some(t=>/^(?:현장담당팀|현장소속팀|작업팀|workerteamname)$/.test(clean(t)))||
      (labels.some(t=>/^(?:담당팀|현장담당|responsibleteamname)$/.test(clean(t)))&&labels.map(clean).includes('소속팀')&&!labels.map(clean).includes('팀명'));
    const proposed=labels.map((t,i)=>suggest(t,lines.map(l=>l.values[i]).filter(Boolean).slice(0,10),integrated));
    const keys=proposed.map(k=>proposed.filter(v=>v===k).length===1?k:'');
    return {name,integrated,labels,keys,lines};
  });
}
export function checkDaily(sheets:InputSheet[]){
  const ready=!!sheets.length&&sheets.every(s=>s.keys.every((k,i)=>!!k&&(k==='-'||s.keys.indexOf(k)===i))&&required.every(f=>s.keys.includes(f.key)));
  if(!ready)return;
  const rows=sheets.flatMap(s=>s.lines.map(l=>{
    const fields:Record<string,string>={};
    s.keys.forEach((k,i)=>{if(k!=='-')fields[k]=l.values[i];});
    const {date,manDay,unitPrice,siteName,teamName,workerName}=fields;
    const errors=fieldsFor(s.integrated).filter(f=>f.required&&!fields[f.key]).map(f=>f.label+' 누락');
    const day=dateOf(date),units=numberOf(manDay);
    if(date&&!day)errors.push('날짜 오류');
    if(manDay&&(!units||units>3))errors.push('공수 오류');
    if(unitPrice&&unitPrice!=='0'&&!Number.isSafeInteger(numberOf(unitPrice)||NaN))errors.push('단가 오류');
    return {sheet:l.sheet,row:l.row,integrated:s.integrated,fields,day,siteName,teamName,workerName,units,errors};
  }));
  const buckets=new Map<string,typeof rows>();
  for(const row of rows){
    if(!row.day||!row.siteName||!row.teamName||!row.workerName)continue;
    const id=JSON.stringify([row.day,...[row.siteName,row.teamName,row.workerName].map(clean)]);
    const b=buckets.get(id)||[];b.push(row);buckets.set(id,b);
  }
  for(const b of buckets.values())if(b.length>1)for(const r of b)r.errors.push('중복 후보 · '+b.length+'건 모두 확인');
  const valid=rows.filter(r=>!r.errors.length),errors=rows.filter(r=>r.errors.length);
  const groups=new Map<string,typeof rows>();
  for(const row of valid){
    const key=JSON.stringify([row.day,row.siteName,row.teamName]);
    const g=groups.get(key)||[];g.push(row);groups.set(key,g);
  }
  return {valid,errors,groups:[...groups.values()]};
}
export function issueRows(sheets:InputSheet[],missing:boolean){
  const state=checkDaily(sheets);
  if(!state)throw Error('필수 열과 중복된 연결을 확인해 주세요.');
  return state.errors.filter(r=>!missing||r.errors.some(e=>e.includes('누락'))).map(r=>[r.sheet,r.row,r.errors.join(' / ')]);
}
export const errorColumns=['원본 시트','원본 행','확인 사유'];
export async function makeDailyBook(kind:'양식'|'오류'|'가상예시',issues:(string|number)[][]=[]){
  const x=await import('xlsx');
  const header=dailyFields.map(f=>f.label);
  const sample=['2026-12-03','A현장','1팀','가상작업자',1,'시공',200000,'일급제','발판 정리','1팀','가상건설'];
  const rows=kind==='오류'?[errorColumns,...issues]:[header,sample];
  if(kind==='가상예시')rows.push([...sample],[...sample.slice(0,3),'',0.5],[...sample.slice(0,3),'가상두리',1.5]);
  const wb=x.utils.book_new(),ws=x.utils.aoa_to_sheet(rows);
  ws['!cols']=rows[0].map((_,i)=>({wch:kind==='오류'&&i===2?70:22}));
  x.utils.book_append_sheet(wb,ws,kind==='오류'?'확인 필요':'출역표');
  const data=x.write(wb,{bookType:'xlsx',type:'array'}) as ArrayBuffer;
  const reopened=x.read(data,{type:'array'});
  const checked=x.utils.sheet_to_json(reopened.Sheets[reopened.SheetNames[0]],{header:1,raw:true});
  if(JSON.stringify(checked)!==JSON.stringify(rows))throw Error('파일 내용과 원본 행이 다릅니다.');
  return data;
}
