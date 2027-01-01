import {build,Data,entry,group,number,pick,plus,sum,table,Tasks} from './model';
const monthOf=(day:string,offset=0)=>{
  const dt=new Date(day.slice(0,7)+'-01T00:00Z');
  dt.setUTCMonth(dt.getUTCMonth()+offset);
  return dt.toISOString().slice(0,7);
};
const seed=(day:string):Data=>{
  const month=monthOf(day),prior=plus(day,-1);
  return {
    teams:[{id:'t1',name:'1팀'},{id:'t2',name:'2팀'},{id:'t3',name:'3팀'}],
    expenses:[{id:'e1',team:'t1',assigned:'t2',amount:15000,state:'대기'},{id:'e2',team:'t1',assigned:'t1',amount:30000,state:'대기'},
      {id:'e3',team:'t2',assigned:'t1',amount:12000,state:'대기'},{id:'e4',team:'t1',assigned:'t1',amount:45000,state:'승인'}],
    journal:[{id:'v1',expense:'e1',amount:15000},{id:'v2',expense:'e2',amount:29000},{id:'v3',expense:'e4',amount:45000},{id:'v4',expense:'other',amount:9000}],
    charges:[{id:'b1',asset:'숙소 A',team:'t1',month,start:1,end:20,amount:600000},
      {id:'b2',asset:'숙소 A',team:'t1',month,start:21,end:28,amount:240000},
      {id:'b3',asset:'차량 B',team:'t2',month,start:1,end:21,amount:350000},
      {id:'b4',asset:'차량 B',team:'t2',month,start:20,end:28,amount:150000}],
    cards:[{id:'k1',paid:30000,receipt:'P1'},{id:'k2',paid:40000,receipt:'P2'},{id:'k3',paid:9000,receipt:''}],
    cancellations:[{id:'c1',card:'k1',amount:30000},{id:'c2',card:'k2',amount:12000},{id:'c3',card:'k3',amount:9000}],
    receipts:[{id:'P1',amount:0},{id:'P2',amount:28000}],
    vehicles:[{id:'car1',name:'가상차량 A'},{id:'car2',name:'가상차량 B'}],
    leases:['car1','car2'].flatMap(car=>[-1,0,1,2].map(n=>({id:car+'_'+monthOf(day,n),car,month:monthOf(day,n),amount:car==='car1'?586344:400000}))),
    payments:[{id:'p1',team:'t1',date:prior,amount:9000,proof:'영수증A'},{id:'p2',team:'t1',date:prior,amount:11000,proof:'영수증B'},
      {id:'p3',team:'t2',date:prior,amount:8000,proof:'영수증C'},{id:'p4',team:'t1',date:day,amount:30000,proof:'영수증D'}],
    changes:[{id:'h2',at:day+' 11:10',effective:month,field:'금액',before:6000,after:8000,visible:1},
      {id:'h1',at:day+' 09:15',effective:month,field:'청구팀',before:'1팀',after:'2팀',visible:1},
      {id:'h3',at:day+' 13:05',effective:month,field:'금액',before:5000,after:7000,visible:0}],
    office:[{id:'o1',team:'t1',month,state:'확정',amount:450000},{id:'o2',team:'t2',month,state:'확정',amount:550000}],
    settlements:[{id:'s1',team:'t1',month,amount:450000,state:'확정',memo:'지난 메모',edited:day+' 10:00'},
      {id:'s2',team:'t2',month,amount:490000,state:'확정',memo:'재검토',edited:day+' 13:00'},
      {id:'s3',team:'t3',month,amount:250000,state:'검토',memo:'',edited:day+' 15:00'}],
    checks:[{id:'checkA',settlement:'s1',at:day+' 09:00',status:'일치'},{id:'checkB',settlement:'s1',at:day+' 11:00',status:'일치'},
      {id:'checkC',settlement:'s2',at:day+' 11:00',status:'차이'}]
  };
};
const team=(d:Data,k:string)=>d.teams.find(r=>r.id===k)?.name||'확인 필요';
const finance=['vehicle','room'];
function settlement(d:Data,f:Record<string,string>,day:string,confirmed=false){
  const period=monthOf(day);
  const list=d.settlements.filter(r=>r.month===period&&(!confirmed||r.state==='확정'));
  const items=list.filter(r=>r.team===f.source);
  const s=items.length===1?items[0]:items.find(x=>x.id===f.settlement);
  const controls=[pick('source',confirmed?'확정 팀':'팀',d.teams.filter(t=>list.some(r=>r.team===t.id)))];
  if(items.length>1)controls.push(pick('settlement','정산 원본',items.map(r=>({id:r.id,name:period+' · '+r.id+' · '+r.amount+'원'}))));
  return {s,controls,scope:period+' · '+(s?s.id:items.length?'정산 원본을 지정하세요.':'팀을 선택하세요.')};
}
export const accounting:Tasks={
  S029:build(['card'],seed,({data:d,narrow})=>{
    const lines=d.expenses.filter(x=>x.state==='대기'&&(!narrow||x.team==='t1'));
    const rows=narrow?lines.sort((a,b)=>+b.amount-+a.amount).map(r=>[team(d,String(r.team)),1,r.amount,r.id]):
      group(lines,'team').map(b=>[team(d,b.id),b.items.length,sum(b.items,'amount'),b.items.map(r=>r.id).join(', ')]);
    return table('미승인 경비',lines.length+'건 · '+sum(lines,'amount').toLocaleString('ko-KR')+'원 · 현장 배정과 별개로 청구팀 기준','청구팀|건수|금액|경비 ID',rows);
  }),
  S032:build(['card'],seed,({data:d,narrow,f})=>{
    if([d.journal,d.expenses].some(rows=>new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>!r.id))){
      return table('전표 근거 확인 필요','전표 또는 경비 ID가 누락되거나 중복되어 합계와 검토를 보류했습니다.','근거',[]);
    }
    const keys=[...new Set([...d.journal.map(r=>r.expense),...d.expenses.map(r=>r.id)])];
    const rows=keys.map(id=>{
      const e=d.expenses.find(r=>r.id===id),v=d.journal.filter(r=>r.expense===id);
      const amt=sum(v,'amount');
      return [id,v.map(r=>r.id).join(', ')||'미연결',e?.amount??'없음',amt,!e?'경비 누락':!v.length?'전표 누락':amt===e.amount?'일치':'금액 차이'];
    });
    const visible=rows.filter(r=>!narrow||r[4]!=='일치');
    const targets=visible.flatMap(row=>{
      const slips=d.journal.filter(s=>s.expense===row[0]);
      return slips.length?slips.map(s=>({id:s.id,name:'전표 '+s.id+' · '+row[4],amount:s.amount,row})):
        [{id:'missing-'+row[0],name:'경비 '+row[0]+' · 전표 미연결',amount:'미연결',row}];
    });
    const plan=table('후청구 전표 검토','전표를 선택하면 실습 검토함에서 해당 원본과 연결 근거를 확인할 수 있습니다.',
      '경비|사무실 전표|경비액|전표액|판정',visible,[pick('source','검토함에서 열 전표',targets.map(({id,name})=>({id,name})))]);
    const chosen=targets.find(s=>s.id===f.source);
    if(chosen&&targets.filter(s=>s.id===chosen.id).length===1){
      const {row,id,amount}=chosen;
      plan.inspector={id,title:'후청구 전표 검토함',facts:[['경비 근거',row[0]],['경비액',row[2]],['선택한 전표',amount==='미연결'?amount:id],
        ['선택한 전표액',amount],['연결 전표 합계',row[3]],['판정',row[4]]]};
    }
    return plan;
  }),
  S033:build(finance,seed,({data:d,narrow,day})=>{
    const bills=d.charges.filter(r=>r.month===monthOf(day));
    const rows=bills.flatMap((a,i)=>bills.slice(i+1).filter(b=>a.asset===b.asset&&a.team===b.team&&b.start<=a.end&&a.start<=b.end)
      .map(b=>[a.asset,team(d,String(a.team)),a.id+' · '+b.id,Math.max(+a.start,+b.start)+'~'+Math.min(+a.end,+b.end)+'일',a.amount,b.amount]));
    return table('이중 청구 후보',monthOf(day)+(narrow?' · 같은 자산과 청구팀에 적용 기간이 겹칩니다. 기간이 분리된 청구는 제외합니다.':' · 중복 여부를 원본에서 확인해 주세요.'),'자산|청구팀|원본|겹치는 기간|첫 금액|둘째 금액',rows);
  }),
  S036:build(['card'],seed,({data:d,narrow})=>{
    const rows=d.cards.map(c=>{
      const cancels=d.cancellations.filter(r=>r.card===c.id),amt=sum(cancels,'amount'),left=+c.paid-amt;
      const receipt=d.receipts.find(r=>r.id===c.receipt);
      return [c.id,c.paid,amt,left,left===0?'전액':amt>0&&left>0?'부분':'확인 필요',receipt?receipt.id+(receipt.amount===left?' 일치':' 차이'):'미연결',cancels.map(r=>r.id).join(', ')];
    });
    for(const c of d.cancellations)if(!d.cards.some(k=>k.id===c.card)){
      rows.push([c.card,'없음',c.amount,'확인 필요','원결제 미연결','대조 불가',c.id]);
    }
    return table('법인카드 취소 대조','취소 후 잔액과 연결 영수증을 대조했습니다.','결제|결제액|취소액|잔액|취소|영수증|근거',rows.filter(r=>!narrow||r[4]==='부분'));
  }),
  S035:build(['vehicle'],seed,({data:d,f})=>{
    const start=f.month,amount=number(f.amount),car=d.vehicles.find(v=>v.id===f.source);
    const list=d.leases.filter(r=>r.car===car?.id);
    const rows=list.filter(r=>amount&&start&&r.month>=start&&r.amount!==amount).map(r=>({...r,amount}));
    const p=table('리스비 적용 월 검토','가상 월별 원장에 있는 월만 표시합니다. 적용 시작 '+(start||'미선택')+' · 이전 월과 다른 차량 유지',
      '차량|월|기존|변경안|근거',list.map(r=>[car!.name,r.month,r.amount,rows.find(x=>x.id===r.id)?.amount??r.amount,r.id]),
      [pick('source','차량',d.vehicles),pick('month','적용 시작 월',list.map(r=>({id:String(r.month),name:r.month}))),entry('amount','새 월 금액','숫자로 입력')]);
    if(rows.length)p.change={table:'leases',rows,replace:true,description:car!.name+' · '+start+'부터 '+amount.toLocaleString('ko-KR')+'원'};
    return p;
  },true),
  S052:build(['card'],seed,({data:d,day,narrow})=>{
    const list=d.payments.filter(r=>r.date===plus(day,-1)&&(!narrow||r.team==='t1'));
    return table('대납 내역',plus(day,-1)+' · '+sum(list,'amount').toLocaleString('ko-KR')+'원','팀|건수|금액|근거',
      group(list,'team').map(b=>[team(d,b.id),b.items.length,sum(b.items,'amount'),b.items.map(x=>x.id+(narrow?' '+x.proof:'')).join(', ')]));
  }),
  S094:build(finance,seed,({data:d,narrow})=>table('월말 청구 변경 이력','열람 가능한 변경 시각순','시각|적용월|항목|이전|이후|근거',
    d.changes.filter(c=>c.visible&&(!narrow||c.field==='금액')).sort((a,b)=>String(a.at).localeCompare(String(b.at))).map(c=>[c.at,c.effective,c.field,c.before,c.after,c.id]))),
  S046:build(finance,seed,({data:d,day,narrow})=>{
    const lines=(k:string)=>d[k].filter(r=>r.month===monthOf(day)&&r.state==='확정');
    const a=lines('office'),b=lines('settlements');
    const rows=d.teams.map(t=>{
      const office=a.filter(r=>r.team===t.id),settled=b.filter(r=>r.team===t.id);
      const left=sum(office,'amount'),right=sum(settled,'amount');
      return [t.name,office.length?left:'없음',settled.length?right:'없음',office.length&&settled.length?left-right:'자료 부족',
        [...office,...settled].map(r=>r.id).join(', ')||'미확정'];
    });
    const diff=(v:string|number)=>typeof v==='number'?Math.abs(v):-1;
    if(narrow)rows.sort((x,y)=>diff(y[3])-diff(x[3]));
    return table('확정 정산 비교',monthOf(day)+' · 사무실 '+sum(a,'amount').toLocaleString('ko-KR')+'원 / 팀 '+sum(b,'amount').toLocaleString('ko-KR')+'원','팀|사무실|팀 확정|차이|근거',rows);
  }),
  S048:build(finance,seed,({data:d,f,narrow,day})=>{
    const {s,controls,scope}=settlement(d,f,day);
    const checks=d.checks.filter(c=>c.settlement===s?.id);
    return table('마감 전 검증',scope+(s?' · 마지막 변경 '+s.edited+(checks.some(c=>c.at>s.edited)?'':' · 변경 후 검증 필요'):''),
      '검증|시각|판정|유효성',s?checks.filter(c=>!narrow||c.at>s.edited).map(c=>[c.id,c.at,c.status,c.at>s.edited?'변경 후':'이전 기록']):[],controls);
  }),
  S047:build(finance,seed,({data:d,f,day})=>{
    const {s,controls,scope}=settlement(d,f,day,true);
    const p=table('정산 메모 변경 검토',scope+' · 변경되는 필드는 메모 하나입니다.','항목|기존|변경안',s?[['금액',s.amount,s.amount],['상태',s.state,s.state],['메모',s.memo,f.memo||s.memo]]:[],
      s?[...controls,entry('memo','새 메모','메모를 적어 주세요')]:controls);
    if(s&&f.memo&&f.memo!==s.memo)p.change={table:'settlements',replace:true,rows:[{...s,memo:f.memo}],description:team(d,f.source)+' · '+s.month+' '+s.id+' 메모 한 건 변경'};
    return p;
  },true)
};
