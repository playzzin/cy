import {reject} from '../intakeFields';

export const practice='statement-memo-v1';
export const months=['2026-11','2026-12','2027-01'];
export const teams=[
  {id:'SM-T1',name:'가상 해솔 1팀'},
  {id:'SM-T2',name:'가상 다온 2팀'},
  {id:'SM-T3',name:'가상 새봄 3팀'},
];
export const limit=3000;
export type Target={month:string;teamKey:string};
export type Memo={status:'missing'|'empty'|'present';revision?:string;memo?:string};
export const invalid=():never=>reject('invalid-argument','조회한 팀과 월, 추가할 내용 및 승인 여부를 확인하세요.');
export function targetOf(input:any):Target{
  const {month,teamKey}=input;
  if(!months.includes(month)||!teams.some(t=>t.id===teamKey))return invalid();
  return {month,teamKey};
}
export function expectedOf(raw:any):Memo{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['status','revision','memo'].includes(k)))return invalid();
  const {status,revision,memo}=raw;
  if(status==='missing'&&revision===undefined&&memo===undefined)return {status};
  if(typeof revision!=='string'||!/^\d+:\d{1,9}$/.test(revision))return invalid();
  if(status==='empty'&&memo===undefined)return {status,revision};
  if(status==='present'&&typeof memo==='string'&&memo.trim()&&memo.length<=limit)return {status,revision,memo};
  return invalid();
}
export const plain=(memo:Memo)=>memo.status==='present'?memo.memo!:'';
export function append(before:Memo,addition:unknown){
  if(typeof addition!=='string'||!addition.trim()||addition.length>limit||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(addition))return invalid();
  const extra=addition.replace(/\r\n?/g,'\n').trim();
  const original=plain(before);
  const normalized=original.replace(/\r\n?/g,'\n').split('\n').map(line=>line.trim()).join('\n');
  const block=extra.split('\n').map(line=>line.trim()).join('\n');
  if(('\n'+normalized+'\n').includes('\n'+block+'\n'))
    return reject('already-exists','같은 문구가 이미 있습니다. 기존 메모를 확인하세요.');
  // Preserve the previous text byte for byte, including its trailing spaces and newlines.
  const memo=original+(original&&!/[\r\n]$/.test(original)?'\n':'')+extra;
  if(memo.length>limit)return reject('out-of-range','기존 내용과 줄바꿈까지 3,000자 이내로 줄여 주세요.');
  return memo;
}
export const headings={scope:'청구 대상',original:'기존 메모',addition:'추가 문구',empty:'신규 작성',size:'남은 공간'};
export type Check=keyof typeof headings;
export const tips:Record<Check,string>={
  scope:'대납출력부에서 고른 월과 팀이 맞는지 확인하세요.',
  original:'기존 메모의 마지막 안내와 새 문구의 내용이 겹치지 않는지 읽어 보세요.',
  addition:'추가할 날짜와 항목을 대조하고 개인 계좌나 연락처는 빼 주세요.',
  empty:'처음 남기는 메모입니다. 다른 달이나 작업자의 내용은 가져오지 않습니다.',
  size:'기존 내용을 유지한 채 새 문구만 간단히 줄여 보세요.',
};
