import {build,Data,distinct,entry,group,number,pick,plus,table,Tasks} from './model';
const nextFriday=(day:string)=>plus(day,11-(new Date(day+'T00:00Z').getUTCDay()+6)%7);
const init=(day:string,uid:string):Data=>{
  const tomorrow=plus(day,1),friday=nextFriday(day);
  return {
    sites:[{id:'a',name:'A현장',region:'안산',need:4},{id:'b',name:'B현장',region:'수원',need:1},{id:'c',name:'C현장',region:'안산',need:''}],
    assignments:[{id:'d1',site:'a',worker:'w1',date:tomorrow},{id:'d2',site:'a',worker:'w1',date:tomorrow},
      {id:'d3',site:'b',worker:'w2',date:tomorrow},{id:'d4',site:'b',worker:'w5',date:day}],
    support:[{id:'q1',site:'a',name:'A현장 · 안산 · '+tomorrow,date:tomorrow,region:'안산'},
      {id:'q2',site:'b',name:'B현장 · 수원 · '+tomorrow,date:tomorrow,region:'수원'}],
    roster:['w1','w3','w4','w5','w6','w7'].map((worker,i)=>({id:'p'+i,date:tomorrow,team:i<4?'가상지원팀':'가상협력팀',region:i<4?'안산':'수원',worker})),
    asked:[{id:'R1',date:day,site:'a',team:'지원1팀',qty:3},{id:'R2',date:day,site:'b',team:'지원2팀',qty:1}],
    actual:[{id:'D1',date:day,site:'a',team:'지원1팀',worker:'w5'},{id:'D2',date:day,site:'a',team:'지원1팀',worker:'w1'},
      {id:'D3',date:day,site:'b',team:'지원2팀',worker:'w2'}],
    schedule:[{id:'V1',owner:uid,start:friday,end:friday,summary:'가상 현장회의'}],requests:[],
    open:[{id:'r1',site:'a',type:'일보',state:'작성 중'},{id:'r2',site:'a',type:'청구',state:'미결'},
      {id:'r3',site:'b',type:'일보',state:'확정'},{id:'r4',site:'b',type:'청구',state:'완료'}]
  };
};
const available=(d:Data,day:string)=>d.roster.filter((r,i,list)=>r.date===day&&!d.assignments.some(a=>a.worker===r.worker&&a.date===day)&&
  list.findIndex(x=>x.worker===r.worker&&x.date===day)===i);
const dispatch=['calendar','daily'];
const name=(d:Data,id:string|number)=>d.sites.find(s=>s.id===id)?.name||'미확인';
export const operations:Tasks={
  S013:build(dispatch,init,({day,data:d,narrow})=>{
    const date=plus(day,1);
    const assignedToday=d.assignments.filter(a=>a.date===date&&!a.cancelled&&!a.deletedAt);
    const conflicts=group(assignedToday,'worker').filter(g=>distinct(g.items.map(a=>a.site))>1);
    const rows=d.sites.map(s=>{
      const lines=assignedToday.filter(a=>a.site===s.id);
      const overlap=conflicts.filter(g=>g.items.some(a=>a.site===s.id));
      const assigned=distinct(lines.filter(a=>!overlap.some(g=>g.id===a.worker)).map(a=>a.worker));
      const proof=overlap.map(g=>g.id+' 현장 충돌 '+g.items.map(a=>a.id).join('/')).join(', ');
      return [s.name,s.need===''?'미입력':s.need,assigned,s.need===''||overlap.length?'확인 필요':Math.max(0,Number(s.need)-assigned),proof||lines.map(a=>a.id).join(', ')||'배정 없음'];
    });
    return table('내일 현장별 부족 인원',date+' · 중복 작업자 제외, 필요 인원 미입력은 별도 확인','현장|필요|배정|부족|배정 ID',
      rows.filter(r=>!narrow||Number(r[3])>0));
  }),
  S017:build(dispatch,init,({data:d,narrow,f})=>{
    const req=d.support.find(r=>r.id===f.source);
    const matches=(req?[req]:narrow?[]:d.support).flatMap(r=>group(available(d,String(r.date)).filter(x=>x.region===r.region),'team')
      .map(({id,items})=>[r.id,r.date,r.region,id,items.length,items.map(x=>x.id).join(', ')]));
    return table('전국 지원 후보',narrow&&!req?'날짜와 지역을 적용할 요청을 선택하세요.':'확정 배정과 겹치는 인원은 제외했습니다.','요청|일자|지역|팀|가용 인원|근거',matches,[pick('source','날짜와 지역',d.support)]);
  }),
  S014:build(dispatch,init,({day,data:d,narrow,f})=>{
    const date=plus(day,1),people=available(d,date).filter(r=>r.team===f.team);
    const choices=group(d.roster,'team').map(r=>({id:r.id,name:r.id}));
    const aCount=Math.floor(people.length/2)+(narrow?1:0);
    const parts=[people.slice(0,aCount),people.slice(aCount)];
    return table('두 현장 분할 배정안',date+' · '+(f.team?'가용 '+people.length+'명, 미배정 0명 · 저장 전 제안':'지원팀을 먼저 선택하세요.'),
      '현장|기본안|제안 인원|배정 후보 ID',!f.team?[]:parts.map((p,i)=>[d.sites[i].name,i?Math.ceil(people.length/2):Math.floor(people.length/2),p.length,p.map(r=>r.worker).join(', ')||'없음']),
      [pick('team','지원팀',choices)]);
  }),
  S019:build(dispatch,init,({day,data:d,narrow,f})=>{
    const s=d.sites.find(r=>r.id===f.source);
    const qty=f.qty?number(f.qty):narrow?0:Number(s?.need);
    const date=plus(day,1);
    return table('모집공고와 지원 요청서','게시·발송 전 초안 · '+(!s?'현장을 선택하세요.':!qty||qty>100?'1~100명 사이의 인원을 입력하세요.':'두 문서에 같은 인원 적용'),
      '문서|문안',s&&qty&&qty<=100?[['모집공고',date+' '+s.region+' '+s.name+'에서 근무할 '+qty+'명을 모집합니다. 참여 가능한 분은 담당자에게 알려주세요.'],
        ['지원 요청서',s.name+' ('+s.region+')에 '+date+' 작업 인원 '+qty+'명 지원을 요청합니다. 배정 가능한 인원을 회신해 주세요.']]:[],
      [pick('source','현장',d.sites),entry('qty','필요 인원','인원 수')]);
  }),
  S018:build(dispatch,init,({day,data:d,narrow})=>{
    const current=(rows:Data[string])=>rows.filter(r=>r.date===day&&!r.cancelled&&!r.deletedAt&&
      !['취소','cancelled','superseded','정정 전'].includes(String(r.status)));
    const requests=current(d.asked);
    const active=requests.filter(r=>!requests.some(n=>n.replaces===r.id));
    const rows=group(active.map(r=>({...r,identity:JSON.stringify([r.date,r.site,r.team])})),'identity').map(({items})=>{
      const r=items[0],qty=items.reduce((n,x)=>n+Number(x.qty),0);
      const lines=current(d.actual).filter(x=>x.site===r.site&&x.team===r.team&&x.date===r.date);
      const count=distinct(lines.map(x=>x.worker));
      return [name(d,r.site),r.team,qty,count,qty-count,[...items.map(x=>x.id),...lines.map(x=>x.id)].join(', ')];
    });
    return table('협력팀 출역 대조',day+' · 요청 인원에서 실인원을 뺀 값입니다.','현장|지원팀|요청|실제|차이|근거',rows.filter(r=>!narrow||Number(r[4])>0));
  }),
  S016:build(dispatch,init,({data:d,day,uid})=>{
    const date=nextFriday(day),calendar=d.schedule.filter(r=>r.owner===uid&&r.start<=date&&r.end>=date);
    const found=d.requests.find(r=>r.owner===uid&&r.date===date);
    const p=table('휴무 신청 전 일정 확인',date+' 금요일 · '+(found?'이미 신청한 날짜입니다.':'일정 '+calendar.length+'건과 겹칩니다. 신청해도 기존 일정은 취소되지 않습니다.'),
      '일정|시작|종료|근거',calendar.map(r=>[r.summary,r.start,r.end,r.id]));
    if(!found)p.change={table:'requests',rows:[{id:'leave-'+date,owner:uid,date,state:'접수'}],description:date+' 본인 휴무 1건 신청 · 일정 '+calendar.length+'건 유지'};
    return p;
  },true),
  S028:build([...dispatch,'room'],init,({data:d,f,narrow})=>table('현장 마감 전 검토','일보와 청구의 미결 목록입니다. 현장은 닫지 않습니다.',
    '현장|구분|상태|근거',d.open.filter(r=>r.site===f.source&&!['확정','완료'].includes(String(r.state))&&(!narrow||r.type==='청구')).map(r=>[name(d,r.site),r.type,r.state,r.id]),
    [pick('source','마감 예정 현장',d.sites)]))
};
