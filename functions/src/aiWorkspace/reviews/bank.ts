import {digest} from '../intakeFields';
import {array, Data, key, monthOf, need, numberOf, object, Result, Row, Source, text} from '../operations/common';

const collection='monthly_payroll_settlements';
const version=(d:FirebaseFirestore.DocumentSnapshot)=>digest(JSON.stringify([d.id,d.updateTime?.seconds,d.updateTime?.nanoseconds]));
const labels:Record<string,string>={confirmed:'확정',paid:'지급 완료',reviewed:'검토',draft:'초안'};
export async function bankLedgers(src:Source,data:Data){
  const month=monthOf(data.month);
  const records=await src.tx.get(src.db.collection(collection).where('yearMonth','==',month)
    .select('teamName','teamId','runStatus','deletedAt').limit(1001));
  need(records.size<=1000,'대상 원장이 많습니다. 급여 원장을 확인해 주세요.');
  return records.docs.filter(d=>!d.get('deletedAt')).map(d=>({
    id:d.id,label:[d.get('teamName')||d.get('teamId'),labels[d.get('runStatus')]||'상태 확인',d.id].join(' · '),
    version:version(d)
  })).sort((a,b)=>a.label.localeCompare(b.label,'ko'));
}

// Same inclusion rules as payrollTransferSource. Keep all bank details server-side.
export function inspectLedger(ledger:Row):Result{
  const records=array(ledger.rows).map(object);
  need(Array.isArray(ledger.rows),'원장에 지급 행이 없습니다.');
  const ids=new Map<string,number>();
  for(const row of records){
    const id=text(row.paymentSnapshot?.id)||text(row.rowKey);
    if(id)ids.set(id,(ids.get(id)||0)+1);
  }
  let missing=0,checks=0,excluded=0,eligible=0;
  const rows:string[][]=[];
  for(const [i,row] of records.entries()){
    if(ledger.runStatus==='paid'){excluded++;continue;}
    const snap=object(row.paymentSnapshot);
    const n=numberOf(snap.totalAmount);
    const id=text(snap.id)||text(row.rowKey);
    const who=[String(i+1),text(row.workerName)||text(snap.workerName)||'작업자 확인'];
    if(!id || n===null || !Number.isSafeInteger(n) || typeof snap.totalAmount!=='number'||(snap.month&&snap.month!==ledger.yearMonth)||
      (row.yearMonth&&row.yearMonth!==ledger.yearMonth)||(row.netAmount!==undefined&&row.netAmount!==n)||
      (ids.get(id)||0)>1 || (snap.workerId&&row.workerId&&snap.workerId!==row.workerId)){
      checks++;
      rows.push([...who,'원본 확인',!id||n===null?'지급 저장본 누락':(ids.get(id)||0)>1?'지급 행 중복':'귀속월·지급액·대상 불일치']);
      continue;
    }
    if(n<=0){excluded++;continue;}
    eligible++;
    const absent:string[]=[],flags:string[]=[];
    const account=text(snap.accountNumber);
    if(!account)absent.push('계좌번호');
    else if(!/^[\d -]+$/.test(account)||! /^\d{6,20}$/.test(account.replace(/[ -]/g,'')))flags.push('계좌번호 형식');
    if(!text(snap.accountHolder))absent.push('예금주');
    if(!text(snap.bankName)&&!text(snap.bankCode))absent.push('은행');
    else if(!/^\d{3}$/.test(text(snap.bankCode)))flags.push('은행 코드 확인');
    if(ledger.runStatus!=='confirmed')flags.push('미확정 급여');
    if(row.isValid===false||snap.isValid===false)flags.push('원본 오류');
    if(absent.length)missing++;
    if(flags.length)checks++;
    if(absent.length||flags.length)rows.push([...who,absent.length?'계좌 정보 누락':'확인 필요',[...absent,...flags].join(' · ')]);
  }
  return {title:ledger.yearMonth+' · '+(ledger.teamName||ledger.teamId)+' · '+(labels[ledger.runStatus]||'상태 확인'),
    metrics:[['점검 대상',eligible+'건'],['계좌 정보 누락',missing+'건'],['별도 확인',checks+'건'],['지급 완료·0원 이하',excluded+'건']],
    columns:['행','대상','점검','사유'],rows,
    note:'저장된 실지급액 기준입니다. 누락과 별도 확인은 중복될 수 있습니다. 계좌 유효성은 은행용 화면에서 확인하세요. 계좌 변경·송금 목록 추가·은행 제출은 하지 않습니다.'};
}
export async function bankCheck(src:Source,d:Data){
  const doc=await src.tx.get(src.db.collection(collection).doc(key(d.ledger)));
  need(doc.exists && !doc.get('deletedAt')&&doc.get('yearMonth')===monthOf(d.month)&&version(doc)===d.version,
    '급여 원장이 바뀌었습니다. 목록을 새로 읽고 다시 점검해 주세요.');
  return inspectLedger({...doc.data(),id:doc.id});
}
