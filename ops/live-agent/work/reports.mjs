import {arr, choice, clean, dailyRows, distinct, group, masked, num, sub, sum, table, txt, evidence, field, active, input, proof, dateOf} from './common.mjs';
const normalize = v => txt(v).replace(/[\s()㈜-]/g,'').toLowerCase();

function external(c) {
  const {teams,sites,companies}=c.data;
  const byId=rows=>new Map(rows.flatMap(x=>[x.id,x.legacyId].filter(Boolean).map(k=>[k,x])));
  const team=byId(teams), site=byId(sites), company=byId(companies);
  const home=(id,name)=>{
    const row=company.get(id);
    if (row?.isMyCompany===true) return true;
    const n=normalize(row?.name||name);
    return n ? /청연|cheongyeon/.test(n) : row?.isMyCompany===false ? false : undefined;
  };
  let unresolved=0;
  const lines=[];
  for (const r of dailyRows(c.data)) {
    if (!(r.unit>0)) continue;
    const a=team.get(r.team), b=team.get(r.target), s=site.get(r.site);
    const source=home(a?.companyId,a?.companyName);
    const dest=home(s?.constructorCompanyId||s?.companyId||r.company,s?.constructorCompanyName||s?.companyName||r.companyName);
    const target=home(b?.companyId,b?.companyName)??dest;
    if (source && target) continue;
    if (dest===undefined || source===undefined || !r.team || !r.target) {unresolved++;continue;}
    const direction=!dest && source?'간 곳':dest && target && (!source||r.support||/지원/.test(a?.type))?'온 곳':'';
    if (!direction) continue;
    const owner=direction==='간 곳'?a:b;
    lines.push({...r,direction,amount:r.price>0?r.unit*r.price:r.amount,owner:owner?.id||(direction==='간 곳'?r.team:r.target),
      label:owner?.name||(direction==='간 곳'?r.teamName:r.targetName)});
  }
  const options=distinct(lines,r=>r.owner).map(r=>({id:r.owner,name:r.label}));
  const sel=choice(c,'team','지원 팀',options,r=>r.name,true);
  let owner=sel?.id;
  if (c.team) {
    const named=options.filter(x=>normalize(x.name)===normalize(c.team));
    if (named.length!==1) c.missing.push('팀명을 확인하고 지원 팀 선택');
    else if (owner && owner!==named[0].id) c.missing.push('선택한 팀과 요청한 팀이 다릅니다. 지원 팀 선택을 해제하세요.');
    else owner=named[0].id;
  }
  const filtered=lines.filter(r=>(!owner||owner===r.owner)&&(!c.direction||r.direction===c.direction));
  const items=group(filtered,x=>JSON.stringify([x.owner,x.direction,c.detail?x.site:''])).map(([,v])=>{
    const r=v[0];
    return [r.label,r.direction,...(c.detail?[r.siteName]:[]),new Set(v.map(x=>x.id)).size,sum(v.map(x=>x.unit)),sum(v.map(x=>x.amount))];
  });
  return table('팀|지원 방향|'+(c.detail?'현장|':'')+'일보 수|공수|일보 노무비(원)',items,
    [owner?options.find(x=>x.id===owner)?.name:'전체 팀',c.direction||'간 곳·온 곳',c.detail?'현장별':'팀별'].map(clean).join(' / ')+'. '+
    '소속 팀과 담당 팀, 시공사 기준입니다. 공수 × 단가를 우선하고 양수 단가가 없으면 일보 금액을 사용합니다. 후청구 경비와 정산 조정은 포함하지 않습니다.'+
    (unresolved?' 소속 확인이 필요한 '+unresolved+'행은 제외했습니다.':''));
}
function internal(c) {
  const rows=c.data.settlement.filter(s=>s.confirmedAt).flatMap(s=>arr(s.sourceSnapshot?.supportDetails)
    .filter(r=>/^내부지원/.test(r.direction)).map(r=>({...r,owner:s.teamId,ownerName:s.teamName})));
  if (c.data.settlement.length && !rows.length) c.missing.push('확정 정산의 내부지원 원본 확인');
  const keyed=rows.filter(r=>r.owner && r.counterTeamId && r.siteId && r.date).map(r=>{
    const out=r.direction==='내부지원간곳';
    return {...r,out,key:JSON.stringify([r.date,r.siteId,...(out?[r.owner,r.counterTeamId]:[r.counterTeamId,r.owner])])};
  });
  const result=group(keyed,r=>r.key).map(([,v])=>{
    const a=v.filter(r=>r.out), b=v.filter(r=>!r.out), left=sum(a.map(r=>r.manDay)),right=sum(b.map(r=>r.manDay));
    return [v[0].date,v[0].siteName,a[0]?.ownerName||b[0]?.counterTeamName,b[0]?.ownerName||a[0]?.counterTeamName,
      left,right,sub(left,right),!a.length?'발신 확인':!b.length?'수신 확인':left===right&&left!=null?'일치':'공수 차이'];
  });
  return table('일자|현장|보낸 팀|받은 팀|간 공수|온 공수|차이|확인',result.filter(r=>!c.narrow||r[7]!=='일치'),
    '같은 일자·현장과 양쪽 팀 ID의 확정 정산 내역을 대조했습니다. 식별 정보 누락 '+(rows.length-keyed.length)+'건');
}
export function menuDiff(c) {
  const menu=c.data.menus;
  const positions=distinct(menu,r=>r.position).map(r=>({id:r.position}));
  const names=re=>positions.filter(x=>re.test(x.id)).map(x=>x.id);
  const team=names(/팀장|team.?lead/i), managers=names(/매니저|메니저|manager/i);
  const one=team.length===1?team[0]:choice(c,'role1','팀장 직책',positions,x=>x.id)?.id;
  const two=managers.length===1?managers[0]:choice(c,'role2','관리 직책',positions,x=>x.id)?.id;
  const paths=role=>new Set(menu.filter(r=>r.position===role).map(r=>r.path));
  const a=paths(one), b=paths(two);
  return table('메뉴 경로|직책', [...new Set([...a,...b])].filter(p=>a.has(p)!==b.has(p)&&(!c.narrow||a.has(p)))
    .map(p=>[p,a.has(p)?one:two]),'현재 활성 메뉴 구성의 차이입니다. 개별 원장의 접근 권한과는 별도로 적용됩니다.');
}
export const reports={
  S010(c) {
    const lines=dailyRows(c.data).filter(r=>r.worker);
    const worker=choice(c,'person','작업자',distinct(lines,r=>r.worker).map(r=>({...r,id:r.worker})),r=>masked(r.name)+' · '+(r.teamName||'팀 미지정'));
    const days=group(lines.filter(r=>r.worker===worker?.id),r=>r.day);
    return table('날짜|출역 행|현장|공수|점검',days.filter(([,v])=>!c.narrow||v.length>1)
      .map(([day,v])=>[day,v.length,[...new Set(v.map(r=>r.siteName))].join(', '),sum(v.map(r=>r.unit)),v.length>1?'같은 날 여러 행':'단일']),
      '같은 날 여러 현장에 출역한 경우도 포함합니다. 중복 지급 여부는 별도 확인이 필요합니다.');
  },
  S041:external, S043:internal,
  S001(c) {
    const entries=c.data.saved.filter(x=>x.when.slice(0,7)===c.month).slice().reverse();
    return table('저장일|보고서|조회 시작|조회 종료',entries.slice(0,c.narrow?1:entries.length).map(x=>[x.when,x.label,x.from,x.to]),
      '로그인한 이 탭에서 보관한 조건만 확인합니다. 이전 기록은 기준 월을 저장한 달로 변경해 확인하세요.');
  },
  S003(c) {
    const prior=choice(c,'template','다시 조회할 양식',c.data.saved,x=>x.label+' · '+x.from);
    return table('기존 양식|새 조회 월',prior?[[prior.label,c.month]]:[],'양식을 선택하고 다시 조회하면 새 기간의 원장을 읽습니다. 엑셀이나 PDF를 요청하면 원본을 다시 조회해 파일을 만듭니다.');
  },
  S093(c) {
    const rows=c.data.usage.filter(x=>!c.narrow||x.status!=='success');
    return table('상태|오류 유형|요청 수|토큰',group(rows,x=>JSON.stringify([x.status,x.errorCode])).map(([,v])=>
      [v[0].status,v[0].errorCode||'—',v.length,sum(v.map(x=>x.usage?.totalTokens??x.totalTokens))]),'최근 7일 · 로그인 계정으로 기록된 요청만 집계합니다.');
  },
  S089:menuDiff,
};

const columns=[
  ['일자','date','출역일 날짜 작업일 근무일'],['현장','siteName','현장명 사업장'],['팀','teamName','팀명 소속팀'],['작업자','workerName','성명 이름 작업자명 근로자'],
  ['공수','manDay','근무공수 출력공수'],['단가','unitPrice','노임단가'],['회사','companyName','업체명 회사명 시공사'],['작업자ID','workerId','사번 직원번호'],
];
const match = v=>columns.find(([k,field,alias])=>[k,field,...alias.split(' ')].some(s=>normalize(v)===normalize(s)));
function fileRows(c) {
  const mapped=c.local.map(r=>{
    const values={};
    for (const [k,v] of Object.entries(r)) {const key=match(k)?.[1];if (key) values[key]=v;}
    const misses=columns.slice(0,5).filter(([,k])=>values[k]==null||String(values[k]).trim()==='').map(col=>col[0]);
    if (!misses.includes('공수') && (num(values.manDay)==null||num(values.manDay)<0)) misses.push('공수 형식');
    const day=dateOf(values.date);
    if (!misses.includes('일자') && (!day || !/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)) misses.push('날짜 형식');
    return {...values,day,line:r.__line,sheet:r.__sheet,misses};
  });
  const key=r=>JSON.stringify([r.day,r.siteName,r.teamName,r.workerId||r.workerName]);
  const counts=new Map(group(mapped,key));
  for (const row of mapped) row.duplicate=counts.get(key(row)).length>1;
  return mapped;
}
const lookup=(rows,name)=>rows.find(x=>normalize(x.name)===normalize(name));
export const register={
  S081(c) {return table('열 이름|연결 필드|유형|인식하는 머리글',columns.slice(0,c.narrow?5:columns.length)
    .map(([k,v,a],i)=>[k,v,i<5?'필수':'선택',a]),'이 도우미의 검토용 양식입니다. 첫 행에 열 이름을 넣고 일자는 YYYY-MM-DD, 공수는 숫자로 입력하세요.');},
  S082(c) {
    const headers=c.file?.headers||[];
    const mapped=headers.map(h=>[h,match(h)?.[1]||'미연결']);
    return evidence(c,'엑셀 열|필드|판정',mapped.map(([h,k])=>[h,k,k==='미연결'?'직접 확인':mapped.filter(r=>r[1]===k).length>1?'여러 열':'일치'])
      .filter(r=>!c.narrow||r[2]!=='일치'),'첫 행을 머리글로 사용합니다. 연결 결과를 운영 DB에 반영하지 않습니다.');
  },
  S084(c) {
    return evidence(c,'시트|원본 행|누락·형식|중복 후보',fileRows(c).filter(r=>r.misses.length||(!c.narrow&&r.duplicate))
      .map(r=>[r.sheet,r.line,r.misses.join(', ')||'—',r.duplicate?'확인':'—']),'날짜·현장·팀·작업자 ID 또는 이름을 비교했습니다.');
  },
  S011(c) {
    return evidence(c,'원본 행|날짜|현장|팀|작업자|공수|검토',fileRows(c).filter(r=>!c.narrow||(!r.misses.length&&!r.duplicate))
      .map(r=>[r.line,r.day,r.siteName,r.teamName,masked(r.workerName),num(r.manDay),r.misses.join(', ')||(r.duplicate?'중복 후보':'초안')]));
  },
  S025(c) {
    const q=normalize(input(c,'name','현장 이름'));
    const matched=c.data.sites.filter(r=>q&&normalize(r.name)&&(normalize(r.name).includes(q)||q.includes(normalize(r.name))));
    const co=c.narrow?choice(c,'company','회사',distinct(matched,r=>r.companyId).map(r=>({id:r.companyId,name:r.companyName})),r=>r.name):null;
    return table('현장|회사|상태',matched.filter(r=>!co||co.id===r.companyId).map(r=>[r.name,r.companyName,r.status]));
  },
  S026(c) {
    return evidence(c,'원본 행|명함 회사|사업자 회사|이름 대조|등록 여부',c.local.map(r=>{
      const a=field(r,'명함 회사','회사명'),b=field(r,'사업자 회사','상호');
      return [r.__line,a,b,a&&b&&normalize(a)===normalize(b)?'일치':'확인 필요',lookup(c.data.companies,b)?'기존 거래처':'신규 검토'];
    }).filter(r=>!c.narrow||r[3]!=='일치'),'명함과 사업자 자료에서 정리한 엑셀의 상호를 대조합니다.');
  },
  S027(c) {
    const co=choice(c,'company','회사',c.data.companies,r=>r.name);
    const candidates=c.local.filter(r=>txt(r.현장명)&&!lookup(c.data.sites,r.현장명)&&c.local.filter(t=>normalize(t.현장명)===normalize(r.현장명)).length===1);
    const site=choice(c,'candidate','신규 현장',candidates.map(r=>({...r,id:r.__sheet+r.__line})),r=>r.현장명);
    return evidence(c,'회사|현장|원본 행|진행',site&&co?[[co.name,site.현장명,site.__line,'등록 전 검토']]:[],'동일한 현장명과 파일 내 중복을 제외했습니다.');
  },
  S021(c) {
    const workers=c.data.workers.filter(r=>active(r)&&r.isActive!==false);
    const team=choice(c,'team','소속 팀',distinct(workers,x=>x.teamId).map(r=>({id:r.teamId,name:r.teamName})),r=>r.name);
    return table('작업자|팀|확인할 서류',workers.filter(r=>team && r.teamId===team.id).flatMap((r,i)=>{
      const missing=[!r.fileNameSaved&&!r.idCardPhotoId&&'신분증',!r.bankPhotoId&&!r.directPayBankPhotoId&&'통장'].filter(Boolean);
      return missing.length && (!c.narrow||missing.length===1)?[[masked(r.name)+' · '+(i+1),r.teamName,missing.join(', ')]]:[];
    }),'첨부 흔적이 없는 경우만 표시하며 증빙의 진위는 판정하지 않습니다.');
  },
  S022(c) {
    return evidence(c,'원본 행|신분증|통장|예금주 대조',c.local.map(r=>{
      const a=field(r,'성명','신분증 성명'), b=field(r,'예금주','통장 예금주');
      return [r.__line,proof(a),proof(b),a&&b?normalize(a)===normalize(b)?'일치':'불일치':'확인 필요'];
    }).filter(r=>!c.narrow||r[3]!=='일치'),'발급번호와 계좌번호는 필요하지 않습니다. 본인이 확인한 성명과 예금주 열을 대조합니다.');
  },
  S023(c) {
    const candidates=c.local.map(r=>({id:JSON.stringify([r.__sheet,r.__line]),name:field(r,'성명','작업자명','이름'),line:r.__line})).filter(r=>txt(r.name));
    if(c.candidate!=null){
      c.fields={...c.fields,person:candidates[c.candidate]?.id||''};
      if(!c.fields.person)c.missing.push('요청한 순번의 후보 없음');
    }
    const selected=choice(c,'person','접수 후보',candidates,r=>masked(r.name)+' · '+r.line+'행');
    return evidence(c,'행|대상|동명 인원|진행',candidates.filter(r=>r===selected||(!selected&&!c.narrow)).map(r=>{
      const n=c.data.workers.filter(x=>normalize(x.name)===normalize(r.name)).length;
      return [r.line,masked(r.name),n,n?'동명 확인 필요':'접수안'];
    }));
  },
};
