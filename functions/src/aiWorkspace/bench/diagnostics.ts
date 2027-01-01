import {build,Data,group,pick,plus,table,Tasks} from './model';
const init=(day:string):Data=>{
  const routes=(role:string,name:string,left:number,right:number,i:number)=>({id:'diff'+i,role,name,left,right,approved:1});
  return {
    menus:[routes('팀장','현장 조회',1,0,1),routes('매니저','미결 보기',0,1,2),routes('팀장','내 근무',1,1,3),
      routes('DEV','연습 도구',1,0,4),{...routes('DEV','미검토 항목',0,1,5),approved:0}],
    config:[{id:'a1',at:day+' 08:00',type:'담당자 권한',target:'직책 A',reason:'담당 업무 변경',allowed:1},
      {id:'a2',at:day+' 10:00',type:'도장 설정',target:'문서 A',reason:'',allowed:1},
      {id:'a3',at:day+' 10:30',type:'도장 설정',target:'문서 B',reason:'제한',allowed:0}],
    incidents:[{id:'up1',op:'A',type:'업로드 실패',at:day+' 09:00',name:'첨부 누락 · up1',topic:'attachment'},
      {id:'re1',op:'A',type:'재시도',at:day+' 09:01'},
      {id:'sync1',op:'A',type:'동기화 지연',at:day+' 09:00'},
      {id:'up2',op:'B',type:'업로드 실패',at:plus(day,-1)+' 11:30',name:'응답 지연 · up2',topic:'timeout'},
      {id:'sync2',op:'B',type:'동기화 지연',at:plus(day,-1)+' 11:40'},
      {id:'sync3',op:'C',type:'동기화 지연',at:day+' 09:00'}],
    designs:[{id:'V3',name:'업무 설계도 3판',allowed:1},{id:'V1',name:'승인 전 판본',allowed:0}],
    edges:[{id:'e1',version:'V3',left:'현장',right:'일보',key:'siteId'},{id:'e2',version:'V3',left:'팀',right:'일보',key:'teamId'},
      {id:'e3',version:'V3',left:'일보',right:'급여',key:''},{id:'e4',version:'V1',left:'현장',right:'급여',key:'old'}],
    tests:[{id:'qa1',name:'확정 현장 조회',role:'가상 팀장',fixture:'담당 현장 2건 · 타 팀 1건',step:'현장 목록에서 담당팀 선택',expect:'담당 현장 2건만 표시'},
      {id:'qa2',name:'중복 일보 검토',role:'가상 DEV',fixture:'동일 일자·현장·작업자 2행',step:'출역표를 올리고 중복만 선택',expect:'원본 두 행 표시, 저장 없음'}],
    checks:[{id:'missing',title:'누락',trigger:'날짜 빈 행',expect:'저장 보류',proof:'원본 행 번호'},
      {id:'same',title:'동명',trigger:'동명이인 두 명',expect:'후보 재확인',proof:'대상 ID'},
      {id:'double',title:'중복',trigger:'동일 접수 두 번 요청',expect:'한 번만 반영',proof:'같은 접수번호와 원장 1건'},
      {id:'offline',title:'연결 중단',trigger:'접수 직후 응답 유실',expect:'재저장 전 원본 확인',proof:'접수 조회 기록'},
      {id:'denied',title:'권한 없음',trigger:'대상 메뉴 없는 계정',expect:'조회 전 중단',proof:'결과와 파일 없음'},
      {id:'revoke',title:'권한 회수',trigger:'검토 후 권한 제거',expect:'승인·수신 재검증 거절',proof:'변경 0건, 파일 0개'}]
  };
};
const lab=['directory'];
const diff=(source:boolean)=>build(lab,init,({data:d,narrow})=>{
  const rows=d.menus.filter(x=>x.approved&&x.left!==x.right&&(!narrow||(source?x.right:x.left)));
  return table(source?'가상 콘솔과 운영 메뉴 대조':'통합메뉴의 직책별 영향',
    '승인된 모의 변경 전후 스냅샷만 조회했습니다. 실제 권한 변경 없음.','직책|메뉴|차이|근거',
    rows.map(x=>[x.role,x.name,source?(x.right?'운영만':'콘솔만'):(x.right?'추가':'제거'),x.id]));
});
// The incident description uses a fixed vocabulary, never raw logs, payloads or attachments.
const patterns:Record<string,string[]>={attachment:['모의 첨부를 선택하고 등록한 뒤 새로고침','첨부 표시','첨부 누락'],
  timeout:['모의 첨부를 선택하고 검토 요청','검토 화면 열림','응답 지연']};
export const diagnostics:Tasks={
  S090:diff(false),
  S092:build(lab,init,({data:d,narrow})=>table('설정 변경 감사 이력','도장 원문은 조회하지 않습니다.','시각|유형|대상|사유|기록',
    d.config.filter(r=>r.allowed&&(!narrow||!r.reason)).map(r=>[r.at,r.type,r.target,r.reason||'사유 미기재',r.id]))),
  S095:build(lab,init,({data:d,narrow})=>{
    const rows=d.incidents.filter(i=>i.type==='업로드 실패').map(x=>{
      const links=d.incidents.filter(t=>t.op===x.op&&t.at>=x.at&&String(t.at).slice(0,10)===String(x.at).slice(0,10));
      const sync=links.filter(t=>t.type==='동기화 지연'&&(!narrow||t.at===x.at));
      const retry=links.filter(t=>t.type==='재시도'&&(!narrow||t.at===x.at));
      return [x.id,x.at,sync.map(r=>r.id+' '+r.at).join(', '),retry.map(r=>r.id).join(', ')||'없음',sync.some(t=>t.at===x.at)?'같은 분 발생':'공통 원인 미확인'];
    });
    return table('업로드와 동기화 기록','같은 작업 ID의 기록만 연결했습니다. 같은 시간 발생만으로 원인을 단정하지 않습니다.',
      '실패|시간|동기화 지연|재시도|관찰',rows.filter(r=>!narrow||r[2]));
  }),
  S096:build(lab,init,({data:d,f,narrow})=>{
    const safe=d.incidents.filter(r=>r.type==='업로드 실패'&&Object.hasOwn(patterns,r.topic));
    const row=safe.find(x=>x.id===f.source),template=row&&patterns[row.topic];
    return table('장애 접수 초안','표준 재현 문구만 사용합니다. 개인정보·첨부·인증정보는 포함하지 않으며 외부 발송하지 않습니다.',
      '항목|내용',template?(narrow?[['재현',template[0]]]:[['재현',template[0]],['기대',template[1]],['실제',template[2]]]):[],
      [pick('source','장애 유형',safe.map(r=>({id:r.id,name:patterns[r.topic][2]})))]);
  }),
  S097:build(lab,init,({data:d,f,narrow})=>{
    const designs=d.designs.filter(s=>s.allowed);
    const edges=d.edges.filter(e=>e.version===f.source&&designs.some(x=>x.id===e.version));
    const nodes=group([...edges.map(x=>({id:String(x.left)})),...edges.map(x=>({id:String(x.right)}))],'id');
    return table('설계도 데이터 관계',narrow&&!f.node?'직접 연결을 볼 항목을 선택하세요.':'식별자 근거가 없는 관계는 확정하지 않습니다.',
      '판본|항목|연결|근거|기록',edges.filter(e=>!narrow&&!f.node||(e.key&&(e.left===f.node||e.right===f.node)))
      .map(r=>[r.version,r.left,r.right,r.key||'확인 필요',r.id]),
      [pick('source','설계도와 판본',designs),pick('node','항목',nodes.map(g=>({id:g.id,name:g.id})))]);
  }),
  S099:diff(true),
  S098:build(lab,init,({data:d,f,narrow})=>{
    const chosen=d.tests.filter(r=>!f.source||f.source===r.id);
    return table('메뉴 검증 절차','격리한 가상 계정과 자료에만 적용하세요. 실제 실행 결과와 구분합니다.','환경|역할|자료|절차|기대 결과',
      chosen.flatMap(c=>['PC',...(narrow?['모바일 384px']:[])].map(platform=>[platform,c.role,c.fixture,
        '실습 로그인 → '+c.step+(platform==='PC'?'':' → 키보드 열기와 세로 스크롤 확인'),c.expect])),
      [pick('source','메뉴별 시험',d.tests)]);
  }),
  S100:build(lab,init,({data:d,narrow})=>table('가상 시험 계정의 예외 사례','시험을 위한 확인 항목입니다. 실제 승인·발송은 금지합니다.','사례|조건|기대 처리|확인 근거',
    d.checks.filter(r=>narrow||r.id!=='revoke').map(r=>[r.title,r.trigger,r.expect,r.proof])))
};
