import {build,Data,distinct,group,pick,sum,table,Tasks} from './model';
const init=(day:string):Data=>{
  const month=day.slice(0,7);
  return {
    pays:[{id:'pa',month,worker:'w1',hours:3,rate:200000},{id:'pb',month,worker:'w2',hours:1,rate:220000},
      {id:'pc',worker:'w3',month,hours:2,rate:180000}],
    logs:[{id:'l1',month,worker:'w1',hours:1.5},{id:'l2',month,worker:'w2',hours:1.5},{id:'l3',month,worker:'w3',hours:2}],
    tax:[{id:'w1',reported:'미신고',end:''},{id:'w2',reported:'미신고',end:month+'-02'},
      {id:'w3',reported:410000,end:month+'-01'},{id:'w4',reported:'',end:''}],
    fines:['w1','w2','w3','w4'].map((worker,i)=>({id:'F'+i,month,worker,amount:25000})),
    advance:['w1','w3','w3','w4'].map((worker,i)=>({id:'P'+i,worker,month,fine:'F'+(+worker.slice(-1)-1),amount:i===3?24000:25000})),
    builders:[{id:'b1',name:'가상건설'},{id:'b2',name:'모의건설'}],
    costs:[{id:'1',builder:'b1',site:'A현장',team:'1팀',amount:18000},{id:'2',builder:'b1',site:'A현장',team:'1팀',amount:12000},
      {id:'3',builder:'b1',site:'B현장',team:'2팀',amount:20000},{id:'4',builder:'b2',site:'C현장',team:'1팀',amount:30000}],
    benefits:[{id:'w1',from:month+'-01',before:'개인',after:'위임',reason:'위임장 없음'},
      {id:'w2',from:month+'-01',before:'개인',after:'위임',reason:'서명 누락'},
      {id:'w3',from:month+'-01',before:'개인',after:'개인',reason:''},
      {id:'w4',from:'2099-12-01',before:'개인',after:'위임',reason:'위임장 없음'}],
    accounts:[{id:'D1',worker:'w1',type:'개인'},{id:'D2',worker:'w2',type:'개인'},{id:'D3',worker:'w2',type:'위임'},{id:'D4',worker:'w3',type:'개인'}],
    links:[{id:'login1',name:'가상하나 · 로그인 연결',worker:'w1',applicant:'user1',proof:'link-proof1'},
      {id:'login2',name:'가상두리 · 로그인 연결',worker:'w2',applicant:'user2',proof:'link-proof2'}],
    identities:[{id:'link-proof1',worker:'w1',applicant:'user1'},{id:'link-proof2',worker:'w2',applicant:'user2'}],
    applications:[{id:'app1',name:'가상하나 · 신청 1',worker:'w1',proof:'proofA',from:'자료 A',to:'자료 B',applicant:'w1'},
      {id:'app2',name:'가상두리 · 신청 2',worker:'w2',proof:'proofB',from:'자료 C',to:'자료 D',applicant:'w2'}],
    proofs:[{id:'proofA',worker:'w1',value:'자료 B'},{id:'proofB',worker:'w2',value:'자료 E'}]
  };
};
const hr=['working','daily'];
const review=(mode:'worker'|'proof'|'login')=>build(hr,init,({data:d,f,narrow})=>{
  const login=mode==='login';
  const sources=login?[d.links,d.identities]:[d.applications,d.proofs];
  if(sources.some(rows=>new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>!r.id))){
    return table('신청 근거 확인 필요','신청 또는 증빙 ID가 누락되거나 중복되어 판정과 검토를 보류했습니다.','근거',[]);
  }
  const apps=(login?d.links:d.applications).filter(r=>d.pays.some(p=>p.worker===r.worker)&&
    (login?d.identities.some(i=>i.applicant===r.applicant&&i.worker===r.worker&&i.id===r.proof):r.worker===r.applicant));
  const rows=apps.filter(a=>!f.source?(!narrow||mode==='proof'):a.id===f.source).map(a=>{
    if(login)return [a.id,a.name,a.worker,a.applicant,a.proof,'연결 미실행'];
    const proof=d.proofs.find(r=>r.id===a.proof&&r.worker===a.worker);
    return [a.id,a.name,a.from,a.to,proof?.id||'없음',proof?.value===a.to?'일치':'불일치'];
  });
  const plan=table(mode==='login'?'계정 연결 승인센터 · 검토 전용':'계좌 변경 검토함',narrow&&!f.source&&mode!=='proof'?'신청 한 건을 선택해 주세요.':'가상 식별자만 표시합니다. 신청 절차와 계좌를 변경하지 않습니다.',
    mode==='login'?'신청 번호|신청명|작업자 ID|사용자 ID|증빙|처리':'신청|작업자|변경 전|변경 후|증빙|대조',
    rows.filter(r=>mode!=='proof'||!narrow||r[5]==='불일치'),[pick('source','신청 선택',apps)]);
  const candidates=apps.filter(r=>r.id===f.source);
  if(mode!=='proof'&&candidates.length===1&&plan.rows.length===1){
    const a=candidates[0];
    const proof=d.proofs.filter(r=>r.id===a.proof&&r.worker===a.worker);
    plan.inspector={id:a.id,title:login?'계정 연결 승인센터':'계좌 변경 검토함',
      facts:plan.columns.map((k,i):[string,string|number]=>[k,plan.rows[0][i]])};
    if(!login)plan.inspector.facts.push(['작업자 ID',a.worker],['증빙 대조값',proof.length===1?proof[0].value:'확인 필요']);
  }
  return plan;
});
export const payroll:Tasks={
  S053:build(hr,init,({day,data:d,narrow})=>{
    const valid=(k:string)=>d[k].filter(r=>r.month===day.slice(0,7)&&!r.cancelled&&!r.deletedAt&&r.status!=='취소');
    const pay=valid('pays'),logs=valid('logs');
    const rows=group([...pay,...logs],'worker').flatMap(({id})=>{
      const a=pay.filter(r=>r.worker===id),b=logs.filter(r=>r.worker===id);
      const left=sum(a,'hours'),right=sum(b,'hours'),proof=[...a,...b].map(x=>x.id).join(', ');
      if(distinct(a.map(r=>r.id))!==a.length||distinct(b.map(r=>r.id))!==b.length)return [[id,'검토','검토','중복 확인',proof]];
      if(!a.length||!b.length)return [[id,a.length?left:'누락',b.length?right:'누락','한쪽 누락',proof]];
      return left===right?[]:[[id,left,right,Math.round((left-right)*1000)/1000,proof]];
    });
    const size=(v:string|number)=>typeof v==='number'?Math.abs(v):-1;
    if(narrow)rows.sort((a,b)=>size(b[3])-size(a[3]));
    return table('급여 공수 차이',day.slice(0,7)+' · 급여 공수에서 실제 공수를 뺀 값','작업자|급여|일보|차이|근거',rows);
  }),
  S054:build(hr,init,({day,data:d,narrow})=>{
    const month=day.slice(0,7);
    return table('프리랜서 신고와 퇴사 월',month+' · 퇴사한 달까지 신고 상태를 확인합니다.','작업자|퇴사일|신고액 또는 상태|퇴사 월',
      d.tax.filter(r=>!narrow||String(r.end).startsWith(month)).map(r=>[r.id,r.end||'미지정',r.reported===''?'근거 확인 필요':r.reported,String(r.end).startsWith(month)?'해당':'해당 없음']));
  }),
  S049:build([...hr,'vehicle'],init,({data:d,narrow})=>{
    const result=d.fines.map(r=>{
      const rows=d.advance.filter(a=>a.month===r.month&&a.worker===r.worker&&a.fine===r.id);
      const total=sum(rows,'amount');
      return [r.worker,r.id,r.amount,total,!rows.length?'누락':rows.length>1?'중복':r.amount===total?'반영':'금액 차이',rows.map(p=>p.id).join(', ')||'없음'];
    });
    return table('과태료 공제 대조','작업자와 귀속월, 과태료 ID가 같은 공제 행만 계산합니다.','작업자|근거|과태료|공제|판정|공제 행',result.filter(r=>!narrow||r[4]==='누락'));
  }),
  S055:build(hr,init,({data:d,f,narrow})=>{
    const repeated=group(d.costs,'id').filter(g=>g.items.length>1);
    if(repeated.length)return table('공제 ID 중복 확인','동일 원본이 반복되어 파일 생성을 중단했습니다.','중복 근거|행 수',repeated.map(g=>[g.id,g.items.length]));
    const list=d.costs.filter(r=>f.company?r.builder===f.company:!narrow);
    const rows=group(list.map(r=>({...r,k:JSON.stringify([r.builder,r.site,r.team])})),'k').map(({items:b})=>[
      d.builders.find(r=>r.id===b[0].builder)!.name,b[0].site,b[0].team,sum(b,'amount'),b.map(v=>v.id).join(', ')]);
    const plan=table('건설사별 공제 내역','가상 원장 · 발주사와 현장, 팀별 소계입니다. 건설사 선택 시 그 회사만 다시 계산됩니다.',
      '건설사|현장|팀|공제액|근거',rows,[pick('company','건설사',d.builders)]);
    if(rows.length){plan.file='xlsx';plan.rows.push(['합계','전체','전체',sum(list,'amount'),list.length+'행']);}
    return plan;
  }),
  S044:build(hr,init,({day,data:d,narrow})=>{
    const list=d.benefits.filter(r=>r.from<=day&&r.before!==r.after);
    return table('지급 방식 변경 검토',day+' 기준 · 실제 지급과 계좌 변경 없음',narrow?'작업자|변경 전|변경 후|적용일|근거':'변경 인원',
      narrow?list.map(r=>[r.id,r.before,r.after,r.from,r.reason||'위임 설정']):[[distinct(list.map(r=>r.id))]]);
  }),
  S057:build(hr,init,({day,data:d,narrow})=>{
    const list=d.benefits.filter(r=>r.from<=day&&r.after==='위임'&&r.reason);
    return table('위임 서류 누락','고유 인원 '+distinct(list.map(r=>r.id))+'명 · 개인 지급 제외',narrow?'누락 사유|인원':'작업자|누락 사유',
      narrow?group(list,'reason').map(g=>[g.id,distinct(g.items.map(r=>r.id))]):list.map(r=>[r.id,r.reason]));
  }),
  S058:build(hr,init,({day,data:d,narrow})=>{
    const rows=d.benefits.filter(r=>r.from<=day).map(r=>{
      const list=d.accounts.filter(a=>a.worker===r.id);
      return [r.id,r.after,list.map(a=>a.type).join(', '),list.length>1?'중복':list[0]?.type!==r.after?'불일치':'일치',list.map(a=>a.id).join(', ')];
    });
    return table('지급 지정 대조','계좌 원문은 표시하지 않습니다.','작업자|지급 유형|지정 유형|판정|근거',rows.filter(r=>narrow?r[3]==='중복':r[3]!=='일치'));
  }),
  S024:review('worker'),S060:review('proof'),S091:review('login')
};
