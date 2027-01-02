import {build,Data,group,pick,plus,table,Tasks} from './model';
const dayOfWeek=(s:string)=>(new Date(s+'T00:00:00Z').getUTCDay()+6)%7;
const init=(day:string,uid:string):Data=>{
  const mon=plus(day,-dayOfWeek(day)),last=plus(mon,6);
  return {
    work:[{id:'F1',owner:uid,name:'경비 반려 보완',due:day+' 17:00',state:'미결',todo:'영수증 확인'},
      {id:'F2',owner:uid,name:'장비 대여',due:plus(day,1)+' 09:00',state:'미결',todo:'반납 확인'},
      {id:'F3',owner:'other',name:'비공개',due:day+' 17:00',state:'미결',todo:'비공개'},
      {id:'F4',owner:uid,name:'계약 확인',due:plus(day,-1)+' 11:00',state:'미결',todo:'방문일 확인'},
      {id:'F5',owner:uid,name:'출역 검토',due:day+' 15:00',state:'처리',todo:''}],
    rejected:['증빙 누락','기한 오류','증빙 누락',''].map((kind,i)=>({id:'R'+i,name:(kind||'사유 미기재')+' · R'+i,kind,owner:uid,
      note:['영수증을 첨부해 주세요. 원본을 확인한 후 다시 신청하세요.','종료일을 확인해 주세요. 신청일보다 빠릅니다.','내역서를 첨부해 주세요. 영수증과 함께 제출하세요.',''][i]})),
    approvals:[{id:'r1',name:'경비 정정',reviewer:uid,status:'대기',blocked:0},{id:'r2',name:'대납 요청',reviewer:uid,status:'완료',blocked:0},
      {id:'r3',name:'비공개',reviewer:'other',status:'대기',blocked:0},{id:'r4',name:'자재 신청',reviewer:uid,status:'대기',blocked:1}],
    memos:[{id:'M1',owner:uid,name:'공제 항목 확인',deadline:mon,priority:1,done:0},{id:'M2',owner:uid,name:'배정 검토',deadline:last,priority:3,done:0},
      {id:'M3',owner:uid,name:'처리한 메모',deadline:day,priority:2,done:1},{id:'M4',owner:'other',name:'비공개',deadline:day,priority:3,done:0}],
    todos:[],cases:[{id:'C1',owner:uid,deadline:plus(day,1),proof:'일정 8',state:'진행'},
      {id:'C2',owner:uid,deadline:plus(day,6),proof:'일정 9',state:'진행'},{id:'C3',owner:uid,deadline:'',proof:'',state:'진행'},
      {id:'C4',owner:'other',deadline:day,proof:'비공개',state:'진행'}],
    staff:[{id:'w1',name:'가상하나',date:plus(day,-4)},{id:'w2',name:'가상두리',date:plus(day,-2)}],
    docs:[{id:'doc1',worker:'w1',date:plus(day,-4),purpose:'경력 확인',canReview:1},{id:'doc2',worker:'w2',date:plus(day,-1),purpose:'',canReview:1},
      {id:'doc3',worker:'w9',date:'',purpose:'비공개',canReview:0}],
    assets:[{id:'a',count:4},{id:'b',count:2}],changes:[{id:'U1',asset:'a',count:2},{id:'U2',asset:'b',count:2},{id:'U3',asset:'c',count:3}]
  };
};
const personal=['todo'];
const queue=(transfer:boolean)=>build(personal,init,({day,data:d,uid,narrow})=>{
  const personal=d.todos.filter(t=>!t.done&&!t.deletedAt&&!t.cancelled&&!['완료','취소','처리'].includes(String(t.state||t.status)))
    .map(t=>({...t,state:'미결',todo:t.memo+' 메모에서 추가'}));
  const combined:Data[string]=[...d.work,...personal];
  const tasks=combined.filter(t=>t.owner===uid&&t.state==='미결'&&(transfer||!narrow||String(t.due).startsWith(day)));
  const items=group(tasks,'id').map(g=>g.items[0]).sort((a,b)=>String(a.due).localeCompare(String(b.due)));
  return table(transfer?'인수인계 미결 목록':'내 미결 업무',day+' · 본인 담당 건만 표시합니다.','기한|업무|구분|상태|다음 할 일|근거',
    items.map(t=>[t.due,t.name,t.due<day?'기한 경과':String(t.due).startsWith(day)?'오늘 마감':narrow?'내일 이후':'예정',t.state,t.todo,t.id]));
});
export const desk:Tasks={
  S005:queue(false),
  S006:build(personal,init,({data:d,uid,narrow})=>{
    const groups=group(d.rejected.filter(r=>r.owner===uid),'kind').sort((a,b)=>b.items.length-a.items.length);
    return table('내 신청의 반려 사유','최다 사유가 여러 개면 모두 표시합니다.',narrow?'신청|사유|원문':'사유|건수|신청',
      narrow?groups.filter(g=>g.items.length===groups[0].items.length).flatMap(g=>g.items.map(x=>[x.id,g.id||'미기재',x.note||'미기재'])):
      groups.map(g=>[g.id||'미기재',g.items.length,g.items.map(r=>r.id).join(', ')]));
  }),
  S008:build(personal,init,({data:d,uid,narrow,f})=>{
    const allowed=d.approvals.filter(r=>r.reviewer===uid&&r.status==='대기'&&r.blocked===0&&r.id&&
      d.approvals.filter(other=>other.id===r.id).length===1);
    const selected=allowed.find(r=>r.id===f.source);
    const plan=table('신청 검토','본인이 검토할 수 있는 대기 신청만 표시합니다. 신청을 선택해 근거를 확인하세요.',
      '신청|항목|상태|검토 근거',allowed.map(r=>[r.id,r.name,r.status,narrow?'현재 검토 가능 · 선행 보류 없음':'내 검토 대상']),
      [pick('source','신청 선택',allowed)]);
    if(selected)plan.inspector={id:selected.id,title:'대기 신청 검토함',facts:[
      ['신청 번호',selected.id],['항목',selected.name],['상태',selected.status],['검토 담당','본인'],['선행 보류','없음']]};
    return plan;
  }),
  S007:queue(true),
  S073:build(['memo'],init,({day,data:d,uid,narrow})=>{
    const first=plus(day,-dayOfWeek(day)),last=plus(first,6);
    const list=d.memos.filter(r=>r.owner===uid&&!r.done&&r.deadline>=first&&r.deadline<=last);
    list.sort((a,b)=>narrow?String(a.deadline).localeCompare(String(b.deadline)):+b.priority-+a.priority);
    return table('이번 주 마감 메모',first+' ~ '+last+(narrow?' · 기한 빠른 순':' · 중요도 높은 순'),'메모|중요도|기한|상태|근거',
      list.map(x=>[x.name,x.priority,x.deadline,x.deadline<day?'기한 경과':'미완료',x.id]));
  }),
  S074:build(['memo','todo'],init,({day,data:d,f,uid,narrow})=>{
    const memos=d.memos.filter(m=>m.owner===uid&&!m.done),m=memos.find(r=>r.id===f.source);
    const prior=m&&d.todos.find(t=>t.owner===uid&&t.memo===m.id),due=narrow?plus(day,1):m?.deadline;
    const expired=!!m&&(!due||due<day);
    const p=table('메모에서 내 할 일 만들기',prior?'이미 등록된 할 일입니다.':expired?'원본 기한이 지났거나 없습니다. 기한을 내일로 바꿔 달라고 요청하세요.':'메모와 기한을 확인하세요. 원본은 유지됩니다.','할 일|기한|원본',
      m?[[m.name,prior?.due||due!,m.id]]:[],[pick('source','미완료 메모',memos)]);
    if(m&&!prior&&!expired)p.change={table:'todos',rows:[{id:'todo-'+m.id,owner:uid,memo:m.id,due:due!,name:m.name}],description:m.id+' · '+due+'까지 내 할 일 1건 추가'};
    return p;
  },true),
  S075:build(personal,init,({data:d,uid,narrow,f})=>{
    const list=d.rejected.filter(x=>x.owner===uid&&x.kind&&x.note),r=list.find(x=>x.id===f.source);
    const body=r?(narrow?String(r.note).split('.')[0]+'.':r.note):'';
    return table('팀장 안내 초안','반려 신청을 지정하세요. 수신자와 발송 동작은 없습니다.','신청|사유|초안',r?[[r.id,r.kind,'팀장님, '+body]]:[],[pick('source','반려 근거',list)]);
  }),
  S004:{...build(['daily','calendar','todo'],()=>({rules:[],inbox:[]}),({day,uid,data:d,f,narrow})=>{
    const rules=d.rules.filter(x=>x.owner===uid&&x.id==='weekly');
    if(rules.length>1)return table('예약 확인 필요','중복된 보고 예약은 변경하지 않습니다.','상태',[]);
    const old=rules[0],enabled=old?.enabled===1;
    const first=plus(day,7-dayOfWeek(day)),stop=f.action==='stop',start=f.action==='start';
    const p=table('월요일 누락 보고 · 내 작업함',(enabled?'사용 중 · '+old!.from+'부터':'시작 예정 '+first)+' · 월요일 09시 이후 확정 배정과 제출 자료를 대조합니다.'+
      (narrow||enabled?' 중단하려면 같은 요청에서 중단을 선택하고 확인하세요.':''),'보고일|누락|확인 필요|근거',
      d.inbox.filter(r=>r.owner===uid).map(r=>[r.day,r.count,r.uncertain,r.evidence]),
      [pick('action','보고 설정',enabled?[{id:'stop',name:'중단'}]:[{id:'start',name:'다음 월요일부터 시작'}])]);
    if((stop&&enabled)||(start&&!enabled))p.change={table:'rules',replace:!!old,rows:[{id:'weekly',owner:uid,from:stop?old!.from:first,enabled:stop?0:1}],
      description:stop?'매주 월요일 보고 중단':first+'부터 매주 월요일 누락 보고 신청'};
    return p;
  },true),space:'weekly'},
  S069:build(personal,init,({day,uid,data:d,narrow})=>{
    const cases=d.cases.filter(c=>c.owner===uid&&c.state==='진행');
    const list=cases.filter(c=>c.proof&&c.deadline>=day&&c.deadline<=plus(day,7)).sort((a,b)=>String(a.deadline).localeCompare(String(b.deadline)));
    return table('내 담당 사건 기한','오늘부터 7일 이내 · 기한 확인 필요 '+cases.filter(c=>!c.deadline||!c.proof).length+'건','사건|기한|근거',
      list.filter(c=>!narrow||c.deadline===list[0].deadline).map(c=>[c.id,c.deadline,c.proof]));
  }),
  S070:build(['retired'],init,({data:d,narrow})=>table('해촉증명서 초안','확인된 날짜만 적용합니다. 직인과 발급은 제외합니다.','신청|대상|신청일자|원본 해촉일|검토',
    d.docs.filter(c=>c.canReview).flatMap(c=>{
      const w=d.staff.find(x=>x.id===c.worker);
      const ok=w?.date&&w.date===c.date;
      return ok&&narrow?[]:[[c.id,w?.name||'미확인',c.date,w?.date||'근거 필요',ok?w.name+'님이 '+w.date+'자로 해촉되었음을 확인합니다.':'불일치 · 보류']];
    }))),
  S071:build(['working'],init,({data:d,narrow})=>table('직인 사용 전 검토','직인 적용과 문서 발급 없음','신청|대상자|목적|확인',
    d.docs.filter(c=>c.canReview&&(!narrow||!c.purpose)).map(c=>{
      const w=d.staff.find(s=>s.id===c.worker);
      return [c.id,w?.name||'미확인',c.purpose||'목적 누락',w&&c.purpose?'검토 가능':'보완 필요'];
    }))),
  S072:build(['materials'],init,({data:d,narrow})=>table('복지 자산 변동 대조','가상 보유 수량과 요청 수량의 차이 · 장부 유지','요청|자산|원장|변경안|차이',
    d.changes.map(r=>{
      const item=d.assets.find(x=>x.id===r.asset);
      return [r.id,r.asset,item?.count??'미연결',r.count,item?+r.count-+item.count:'확인 필요'];
    }).filter(r=>!narrow||typeof r[4]==='number'&&r[4]!==0)))
};
