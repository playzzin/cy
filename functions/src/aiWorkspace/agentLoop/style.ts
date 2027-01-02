import * as admin from 'firebase-admin';
import {hash} from '../routines/storage';
import {changed,denied,invalid} from '../menuReports/table';
import type {Grant} from './plan';

const subject={team:'팀별 공수',site:'현장별 공수',card:'카드 청구',daily:'확정 일보'};
type Style={key:keyof typeof subject;period:'지난주'|'지난달'|'이번달';format:'엑셀'|'PDF'|'화면';sort:'name'|'amount'};
type State={enabled:boolean;style?:Style;revision:string;restricted?:boolean};
export function checkStyle(data:unknown,grant:Grant){
  const row=data as Style;
  if(!row||Object.keys(row).sort().join()!=='format,key,period,sort'||!Object.hasOwn(subject,row.key)||
    !['지난주','지난달','이번달'].includes(row.period)||!['엑셀','PDF','화면'].includes(row.format)||
    !['name','amount'].includes(row.sort)||row.period==='지난주'&&row.key==='card')return invalid('저장할 조회 항목, 기간과 파일 형식을 확인하세요.');
  if(!grant.routes[row.key]||row.format!=='화면'&&!grant.output)return denied();
  return row;
}
export const styleQuestion=(style:Style)=>style.period+' '+subject[style.key]+(style.format==='화면'?' 보여줘':' '+style.format+'로 만들어줘');
export async function styleCommand(tx:FirebaseFirestore.Transaction,uid:string,role:string,grant:Grant,input:Record<string,any>):Promise<State>{
  const ref=admin.firestore().doc('server_settings/ai_workspace').collection('agent_report_styles').doc(hash([uid,'home',role]));
  const snap=await tx.get(ref);
  const data=snap.data();
  const revision=hash([ref.id,snap.updateTime?.seconds??0,snap.updateTime?.nanoseconds??0]);
  const enabled=data?.enabled===true;
  if(input.action==='agentStyleRead'){
    if(data?.style&&(!grant.routes[data.style.key]||data.style.format!=='화면'&&!grant.output))
      return {enabled,revision,restricted:true};
    return {enabled,revision,...(data?.style?{style:checkStyle(data.style,grant)}:{})};
  }
  if(!grant.save||input.confirmed!==true)return denied();
  if(input.revision!==revision)return changed();
  if(input.action==='agentStyleDelete')tx.delete(ref);
  else if(input.action==='agentStyleOff')tx.set(ref,{enabled:false,...(data?.style?{style:data.style}:{})});
  else if(input.action==='agentStyleSave')tx.set(ref,{enabled:true,style:checkStyle(input.style,grant)});
  else return invalid();
  return {enabled:input.action==='agentStyleSave',revision};
}
