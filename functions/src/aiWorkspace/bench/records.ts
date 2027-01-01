import {build,Data,group,pick,plus,table,Tasks} from './model';
const seed=(day:string,uid:string):Data=>({
  drawings:[{id:'D1',title:'구획도',issued:'V1',latest:'V2',name:'실습 구획도 D1',allowed:1},
    {id:'D2',title:'배치도',issued:'V2',latest:'V3',name:'열람 제한',allowed:0}],
  sections:[{id:'A1',file:'D1',rev:'V1',ref:'P1-A',value:'출입구 남측'},{id:'A2',file:'D1',rev:'V1',ref:'P1-B',value:'보관실'},
    {id:'B1',file:'D1',rev:'V2',ref:'P1-A',value:'출입구 동측'},{id:'B2',file:'D1',rev:'V2',ref:'P1-B',value:'보관실'},
    {id:'B3',file:'D1',rev:'V2',ref:'P2-A',value:''},{id:'X1',file:'D2',rev:'V2',ref:'P1-A',value:'비공개'}],
  requests:[{id:'CR1',file:'D1',rev:'V2',ref:'P1-A',required:'출입구 동측',evidence:'B1'},
    {id:'CR2',file:'D1',rev:'V2',ref:'P1-B',required:'보관실 확대',evidence:'B2'},
    {id:'CR3',file:'D1',rev:'V2',ref:'P1-B',required:'보관실',evidence:'A2'}],
  history:[{id:'RV1',file:'D1',rev:'V1',at:plus(day,-4),comment:'구획 검토'},{id:'RV2',file:'D1',rev:'V2',at:day,comment:'위치 수정'},
    {id:'RV3',file:'D2',rev:'V2',at:day,comment:'비공개'}],
  photos:[{id:'P1',origin:'실습 사진 1',phase:'반입'},{id:'P2',origin:'실습 사진 2',phase:'조립'},{id:'P3',origin:'실습 사진 3',phase:''}],
  records:[],phases:['반입','조립','정리'].map(id=>({id,name:id})),
  edits:[{id:'E1',day:plus(day,-3),kind:'문구',ref:'홈',before:'소개',after:'회사 소개',beforeVersion:1,version:2},
    {id:'E2',day:plus(day,-2),kind:'사진',ref:'시공실적',before:'IMG1',after:'IMG2',beforeVersion:4,version:5},
    {id:'E3',day:plus(day,-31),kind:'사진',ref:'홈',before:'IMG3',after:'IMG4',version:2}],
  works:[{id:'H1',name:'가상 현장 A',approved:1,start:plus(day,-35),end:plus(day,-5),proof:'기간 확인 1'},
    {id:'H2',name:'가상 현장 B',approved:0,start:'',end:'',proof:''}],
  assets:[{id:'IMG2',version:3,site:'H1',approved:1},{id:'IMG3',version:2,site:'H1',approved:0},{id:'IMG4',version:2,site:'H2',approved:1}],
  copy:[{id:'T1',site:'H1',version:2,value:'가상 현장 준공',approved:1},{id:'T2',site:'H2',version:2,value:'가상 계획',approved:0}],
  planned:[{id:'A',site:'H1',copy:'T1',copyV:2,image:'IMG2',imageV:3},{id:'B',site:'H1',copy:'T1',copyV:2,image:'IMG3',imageV:1},
    {id:'C',site:'H2',copy:'T2',copyV:2,image:'IMG4',imageV:2}],
  tickets:[{id:'W1',owner:uid,due:plus(day,-1)+' 16:00',answered:''},{id:'W2',owner:uid,due:day+' 08:30',answered:day+' 09:00'},
    {id:'W3',owner:'other',due:plus(day,-3)+' 09:00',answered:''},{id:'W4',owner:uid,due:plus(day,1)+' 13:00',answered:''}]
});
const validVersion=(set:Data[string],id:string|number,version:string|number)=>
  !!id&&Number.isSafeInteger(version)&&Number(version)>0&&set.filter(x=>x.id===id&&x.version===version).length===1;
const unique=(set:Data[string],id:string)=>set.filter(r=>r.id===id).length===1;
const drawing=['directory'],publications=['site'];
export const records:Tasks={
  S077:build(drawing,seed,({data:d,narrow})=>{
    const rows=d.drawings.filter(r=>r.allowed===1&&unique(d.drawings,r.id)).flatMap(doc=>{
      const parts=d.sections.filter(s=>s.file===doc.id&&(s.rev===doc.issued||s.rev===doc.latest));
      return group(parts,'ref').map(({id,items})=>{
        const a=items.filter(r=>r.rev===doc.issued),b=items.filter(r=>r.rev===doc.latest);
        const ok=a.length===1&&b.length===1&&a[0].value&&b[0].value&&doc.issued!==doc.latest&&
          items.every(s=>s.id&&unique(d.sections,s.id));
        return [doc.id,id,doc.issued+' · '+(a.length===1&&a[0].value||'미확인'),doc.latest+' · '+(b.length===1&&b[0].value||'미확인'),
          ok?(a[0].value===b[0].value?'일치':'변경'):'확인 필요',items.map(x=>x.id).join(', ')];
      });
    });
    return table('판본별 구역 비교','가상 PDF 원문과 구역 기록이 일치하고 각 판본의 근거가 한 건일 때만 변경으로 표시합니다.','도면|구역|발행|최신|판정|근거',rows.filter(r=>!narrow||r[4]==='변경'));
  }),
  S080:build(drawing,seed,({data:d,narrow,f})=>{
    const items=d.requests.filter(x=>{
      const doc=d.drawings.find(r=>r.id===x.file);
      if(!doc||doc.allowed!==1||!unique(d.drawings,doc.id)||doc.latest!==x.rev||!unique(d.requests,x.id))return false;
      const area=d.sections.filter(s=>s.file===doc.id&&s.rev===x.rev&&s.ref===x.ref);
      return area.length===1&&unique(d.sections,area[0].id)&&area[0].id===x.evidence&&area[0].value&&area[0].value===x.required;
    });
    const plan=table('반영 근거 검토함',narrow?'미반영·근거 충돌·판본 불일치는 제외했습니다.':'요청과 같은 판본에서 해당 위치의 값을 확인했습니다.',
      '요청|도면|판본|위치|내용|원본',items.map(r=>[r.id,r.file,r.rev,r.ref,r.required,r.evidence]),
      [pick('source','반영 요청 선택',items.map(r=>({id:r.id,name:r.id+' · '+r.ref})))]);
    const selected=items.find(r=>r.id===f.source);
    if(selected)plan.inspector={id:selected.id,title:'수정 요청 검토함',facts:[
      ['도면',selected.file],['판본',selected.rev],['구역',selected.ref],['수정 요청',selected.required],
      ['반영 원본',selected.evidence],['PDF 위치',String(d.sections.find(r=>r.id===selected.evidence)?.page||'미확인')+'쪽']]};
    return plan;
  }),
  S078:build(drawing,seed,({data:d,narrow,f,day})=>{
    const photos=d.photos.filter(r=>!d.records.some(t=>t.source===r.id));
    if(photos.some(r=>!r.id||!String(r.origin||'').trim()||!unique(d.photos,r.id)||
      d.photos.filter(x=>x.origin===r.origin).length!==1))return table('사진 원본 확인 필요',
      '사진 번호 또는 원본이 없거나 중복되었습니다. 실행기록을 만들지 않았습니다.','사진',[]);
    const known=(r:Data[string][number])=>d.phases.some(x=>x.id===r.phase&&!!r.phase);
    const choices=photos.filter(r=>!known(r)).map(r=>pick('phase_'+r.id,String(r.origin)+' 공정',d.phases));
    const rows=photos.map(r=>({id:'record-'+r.id,day,phase:known(r)?r.phase:f['phase_'+r.id]||'',source:r.id,origin:r.origin,manual:known(r)?0:1}));
    const subset=rows.filter(r=>!narrow||r.manual).sort((a,b)=>String(a.phase).localeCompare(String(b.phase)));
    const p=table('사진별 실행기록','가상 파일의 공정 태그를 사용합니다. 비어 있는 항목은 직접 지정하세요. 승인 대상은 표에 표시한 행뿐입니다.',
      '사진|원본|공정|분류',subset.map(r=>[r.source,r.origin,r.phase||'미분류',r.manual?(r.phase?'수동 지정':'확인 필요'):'태그']),choices);
    if(subset.length&&subset.every(r=>r.phase&&d.phases.filter(x=>x.id===r.phase).length===1))p.change={table:'records',rows:subset,description:'사진 '+subset.length+'건의 실행기록 추가'};
    return p;
  },true),
  S079:build(drawing,seed,({data:d,f,narrow})=>{
    const docs=d.drawings.filter(r=>r.allowed&&r.issued),picked=docs.filter(r=>f.source?r.id===f.source:!narrow);
    const p=table('발행본과 검토 이력','실습 원본 PDF를 페이지 순서대로 보존하고 같은 발행 판본의 검토 이력만 뒤에 붙입니다.','도면|발행본|구역|검토 근거',[],[pick('source','발행 도면',docs)]);
    const pages=[];
    for(const doc of picked){
      const match=(key:string)=>d[key].filter(r=>r.file===doc.id&&r.rev===doc.issued);
      const areas=match('sections'),log=match('history');
      if(!areas.length||!log.length)return table('근거 부족','발행본이나 일치하는 검토 이력이 없어 파일 생성을 보류합니다.','도면',[[doc.id]],p.controls);
      const label=doc.id+' '+doc.issued;
      p.rows.push([doc.id,doc.issued,areas.length,log.map(r=>r.id).join(', ')]);
      pages.push({issued:{file:doc.id,version:String(doc.issued)},title:'검토 이력 '+label,note:String(doc.title),columns:['근거','날짜','의견'],rows:log.map(r=>[r.id,r.at,r.comment]),total:['검토',log.length,'']});
    }
    if(pages.length){p.file='pdf';p.pages=pages;}
    return p;
  }),
  S085:build(publications,seed,({data:d,narrow,day})=>{
    const start=plus(day,-29);
    return table('회사소개 변경',start+' ~ '+day+' · 최근 30일 변경 기록','날짜|항목|구분|전후 판본|이전|이후|근거',
      d.edits.filter(e=>e.day>=start&&e.day<=day&&(!narrow||e.kind==='사진')).map(r=>[r.day,r.ref,r.kind,(r.beforeVersion??r.previousVersion??'미확인')+' → '+r.version,r.before,r.after,r.id]));
  }),
  S086:build(publications,seed,({data:d})=>{
    const rows=d.works.filter(w=>w.approved===1&&w.proof&&w.start&&w.end>=w.start&&unique(d.works,w.id))
      .flatMap(w=>d.assets.filter(a=>a.site===w.id&&a.approved===1&&validVersion(d.assets,a.id,a.version))
        .map(a=>[w.name,w.start+' ~ '+w.end,a.id,a.version,w.proof+' · '+a.site]));
    return table('시공실적 수정안','승인된 기간과 같은 현장의 승인 사진만 표시합니다. 같은 판본의 자료가 충돌하면 제외합니다. 게시 없음',
      '현장|공사기간|사진|판본|근거',rows);
  }),
  S087:build(publications,seed,({data:d,day,uid,narrow,asOf})=>{
    const time=asOf||day+' 00:00';
    const answered=(r:Data[string][number])=>!!r.answered&&r.answered<=time;
    return table('답변 기한 경과','담당 요청 중 미답변 및 지연 완료 내역입니다.','요청|기한|답변|판정',
      d.tickets.filter(r=>r.owner===uid&&r.due&&r.due<time&&(!answered(r)||r.answered>r.due&&!narrow))
        .map(r=>[r.id,r.due,answered(r)?r.answered:'미답변',answered(r)?'지연 완료':'미답변']));
  }),
  S088:build(publications,seed,({data:d,narrow})=>{
    const rows=d.planned.flatMap(p=>{
      const text=validVersion(d.copy,p.copy,p.copyV)&&d.copy.find(t=>t.id===p.copy&&t.site===p.site&&t.version===p.copyV&&t.approved===1&&t.value);
      const image=validVersion(d.assets,p.image,p.imageV)&&d.assets.find(a=>a.id===p.image&&a.site===p.site&&a.version===p.imageV&&a.approved===1);
      if(narrow&&!text)return [];
      return [[p.id,text?text.value:'미승인',p.copy+' v'+p.copyV,p.image+' v'+p.imageV,
        text&&image&&unique(d.planned,p.id)?'검토 가능':'승인·판본 확인',p.site]];
    });
    return table('공개 전 검토','확정 문구와 예정 사진의 판본과 승인 여부를 확인합니다. 공개되지 않습니다.','대상|문구|근거|사진|확인|현장',rows);
  })
};
