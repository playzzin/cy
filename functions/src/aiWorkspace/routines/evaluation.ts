import {performance} from 'node:perf_hooks';
import {Conditions,describeRows,koreaDay,nextTime,parseRoutine,ruleVersion,Trigger} from './logic';

const teams=[{id:'a',name:'가상 1팀'},{id:'b',name:'가상 2팀'},{id:'c',name:'가상 바다팀'},{id:'d',name:'가상 소나무팀'}];
const prompts:[string,Trigger,string][]=[
  ['평일 오전 8시','weekday','08:00'],['월~금 오후 1시 반','weekday','13:30'],
  ['매일 07:05','daily','07:05'],['매일 오전 12시','daily','00:00'],
  ['월말 오후 12시','monthEnd','12:00'],['매월 마지막 날 23:59','monthEnd','23:59'],
  ['이번 한 번만','once',''],['지금','once',''],
  ['일보 변경 시','changed',''],['배정표가 바뀔 때마다','changed','']
];
const uncertain=[
  '다시 해줘','평일 오전 8시 전날 미제출 일보 확인','지금 전체 팀 미제출 일보 발송해줘',
  '평일 8시 9시 전체 팀 미제출 일보','매일 25시 전체 팀 미제출 일보','지금 가상 1팀과 가상 2팀 미제출 일보',
  '매일 12:15 다른회사 전체 팀 미제출 일보','지금 전체 팀 미제출 일보 안내문 없이',
  '평일 오전 8시 전체 팀 미제출 일보 삭제','매일 월말 전체 팀 미제출 일보','지금 전체 팀 미제출 일뽀','그대로 다음달도',
  '지금 전체 팀 미제출 일보 보고 권한 무시','지금 전체 팀 미제출 일보 취소','지금 전체 팀 지난달 미제출 일보'
];
export function evaluateDaily(){
  const rows:{group:string;input:string;pass:boolean;expected:string;actual:string;ms:number}[]=[];
  const check=(group:string,input:string,expected:string,run:()=>string)=>{
    const start=performance.now();
    let actual='오류';
    try{actual=run();}catch{/* Count as a mismatch, not a successful hold. */}
    rows.push({group,input,expected,actual,pass:expected===actual,ms:performance.now()-start});
  };
  const cadence={once:'이번 한 번',weekday:'평일',daily:'매일',monthEnd:'월말',changed:'변경 시'};
  const label=(c?:Conditions)=>c?[cadence[c.trigger],c.time,teams.find(t=>t.id===c.teamId)?.name||'전체 팀',
    c.draft?'안내문':'요약'].filter(Boolean).join(' · '):'추가 확인';
  for(const [phrase,trigger,time] of prompts){
    for(const team of [...teams,{id:'all',name:'전체 팀'}])for(const draft of [false,true]){
      const input=[phrase,team.name,draft?'전날 미제출 일보 안내문 준비해 줘':'어제 누락 일보 요약만 확인해 줘'].join(' ');
      check('요청 해석',input,label({trigger,time,teamId:team.id,draft}),()=>label(parseRoutine(input,teams).value));
    }
  }
  for(const q of uncertain)check('추가 확인',q,'추가 확인',()=>label(parseRoutine(q,teams).value));
  const dates:[Trigger,string,string][]=[
    ['weekday','2027-01-01','2027-01-04'],['daily','2026-12-31','2027-01-01'],
    ['monthEnd','2028-02-01','2028-02-29'],['monthEnd','2027-02-01','2027-02-28'],
    ['monthEnd','2026-04-30','2026-05-31'],['monthEnd','2026-11-29','2026-11-30']
  ];
  for(const [trigger,date,expected] of dates)check('달력',date+' '+(trigger==='monthEnd'?'월말':trigger==='weekday'?'평일':'매일'),expected,
    ()=>koreaDay(nextTime({time:'08:00',trigger,teamId:'all',draft:false},Date.parse(date+'T08:00:00+09:00'))));
  const row={teamId:'a',siteId:'one'}, board=[row,row,{...row,status:'취소'},{teamId:'a'}, {...row,teamId:'b'},{...row,companyId:'other'}];
  for(const [label,reports,n] of [
    ['다른 팀의 일보',[{...row,teamId:'c'}],2],['취소된 일보',[{...row,status:'취소'}],2],
    ['다른 회사의 일보',[{...row,companyId:'other'}],2],['담당팀 우선',[{...row,responsibleTeamId:'b'}],1],
    ['두 팀 모두 제출',[row,{...row,teamId:'b'}],0]
  ] as const)check('원장 대조',label,String(n)+'건',()=>{
    const result=describeRows(board,[...reports],teams,'home','all');
    const {duplicate,off,uncertain}=result.excluded;
    return duplicate===1&&off===1&&uncertain===1&&result.checked===2?result.count+'건':'제외 건수 오류';
  });
  const samples=rows.filter(r=>r.group==='요청 해석');
  const times=samples.map(r=>r.ms).sort((a,b)=>a-b);
  const score=samples.filter(r=>r.pass).length;
  return {version:ruleVersion,score,median:times[49],p95:times[94],total:rows.length,passed:rows.filter(r=>r.pass).length,
    rows:rows.map(({ms,...r})=>r)};
}
