import * as admin from 'firebase-admin';
import type {currentAgent} from '../positionPolicy';
import {changed,check,denied,invalid,Report,text} from '../menuReports/table';
import {dataset} from '../menuReports';
import {version} from '../menuReports/source';
import {hash} from '../routines/storage';
import {emptyRange,Pin} from './range';
import type {Goal,Grant} from './plan';

type Session=Awaited<ReturnType<typeof currentAgent>>;
type Tx=FirebaseFirestore.Transaction;
type Selection={axis:'team'|'site';pins:Pin[];proof:string;origin?:Pick<Goal,'filter'|'range'>};
export const sitePath='/jeonkuk/site-registration';

// The client supplies identifiers, never a row, amount, worker, or filter text.
async function native(tx:Tx,grant:Grant,ids:string[]):Promise<Selection>{
  if(!grant.siteMenu||!grant.routes.site)return denied();
  const docs=await tx.getAll(...ids.map(id=>admin.firestore().doc('sites/'+id)));
  const pins=ids.map(id=>{
    const doc=docs.find(d=>d.id===id),v=doc?.data();
    if(!doc||!v||v.deletedAt||v.isDeleted||v.status==='deleted'||v.companyId&&v.companyId!=='home'||
      !v.companyId&&!/^s[123]$/.test(id)||!/^[ABC]현장$/.test(v.name))return denied();
    return {id,label:text(v.name)};
  });
  return {axis:'site',pins,proof:hash(docs.map(version).sort())};
}
export async function selectRows(tx:Tx,grant:Grant,value:any,reports:Report[],prior?:Goal):Promise<Selection>{
  if(!value||Object.keys(value).sort().join()!=='ids,key'||!['team','site','sites'].includes(value.key)||
    !Array.isArray(value.ids)||!value.ids.length||value.ids.length>8||new Set(value.ids).size!==value.ids.length||
    value.ids.some((x:unknown)=>typeof x!=='string'||!/^[\w-]{1,100}$/.test(x)))return invalid('현재 화면에서 한 종류의 행을 1~8개 선택해 주세요.');
  if(value.key==='sites'){
    if(prior)return invalid();
    return native(tx,grant,value.ids);
  }
  const row=reports.find(r=>r.key===value.key);
  if(!row||!prior)return invalid('직전 결과에서 행을 다시 선택해 주세요.');
  const pins=value.ids.map((id:string)=>{
    const r=row.rows.find(x=>x.id===id);
    if(!r)return changed();
    return {id,label:text(r.cells[0])};
  });
  return {axis:value.key,pins,proof:row.proof,origin:{filter:row.scope,...(prior.range?{range:prior.range}:{})}};
}
export async function checkRows(tx:Tx,session:Session,grant:Grant,s:Selection|undefined,now:number){
  if(!s)return;
  const current=s.origin?await dataset(tx,session,{path:grant.routes[s.axis],scope:s.origin.filter,
    crossFilter:true,range:s.origin.range},now):await native(tx,grant,s.pins.map(x=>x.id));
  if(current.proof!==s.proof)changed();
}
export function fromSelection(question:unknown,s:Selection,prior?:Goal){
  if(typeof question!=='string')return invalid();
  const q=question.normalize('NFKC').replace(/\s/g,'');
  const m=q.match(/^(?:지금|현재|이화면에서|방금)?(?:선택한|선택된|체크한)(한|두|세|네|다섯|여섯|일곱|여덟|\d+)?(?:개)?(팀|현장|항목|행)?(?:만|을|를)?/);
  if(!m)return invalid('선택한 행을 사용할지 알려주세요.');
  const count=['','한','두','세','네','다섯','여섯','일곱','여덟'].indexOf(m[1]);
  check(!m[1]||(count>0?count:Number(m[1]))===s.pins.length,'말씀하신 개수와 선택한 행 수가 다릅니다.');
  check(m[2]!=='현장'||s.axis==='site');
  check(m[2]!=='팀'||s.axis==='team');
  const rest=q.slice(m[0].length);
  if(/다른|전체|제외|빼|\d+팀|[a-z]현장/i.test(rest))return invalid('선택한 행과 다른 조건이 섞여 있습니다. 행을 다시 선택해 주세요.');
  const range={...emptyRange(),...prior?.range};
  const labels=[...new Set(s.pins.map(p=>p.label))];
  const filter={month:'',site:'',team:'',...s.origin?.filter,[s.axis]:''};
  if(s.axis==='team')Object.assign(range,{teamPins:s.pins,teams:labels,omitTeams:[]});
  else Object.assign(range,{sitePins:s.pins,sites:labels,omitSites:[]});
  const kind=s.axis==='site'?'현장별 공수':'팀별 공수';
  const verb=/팀별|현장별|일보|공수|카드|숙소|자재|청구/.test(rest)?'':kind;
  const file=/뽑아/.test(rest)&&!/엑셀|xlsx|pdf|피디에프/i.test(rest)?'엑셀':'';
  return {question:verb+rest+file,prior:{tools:[s.axis],filter,range,download:false,when:'always'} as Goal};
}
export type {Selection};
