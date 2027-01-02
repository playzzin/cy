import {buildWorkbookReceivableRows} from '../../../src/utils/workbookLedgerReceivables.ts';
import {arr, choice, group, num, sub, sum, table, txt, evidence, active, input, proof, dateOf, within, closed, distinct, siteName, identifySite} from './common.mjs';

const txKey=x=>JSON.stringify([x.siteId,x.materialId||x.materialKey,x.spec||'',x.unit]);
function estimate(c) {
  const list=c.data.estimates.filter(r=>r.documentType!=='transaction'&&active(r));
  const source=choice(c,'estimate','기준 견적',list,r=>[r.issueDate,r.estimateNo,r.projectName].filter(Boolean).join(' · '));
  if (c.id==='S067') {
    const proposed=input(c,'supplier','새 공급자 상호');
    const before=txt(source?.supplierName)||txt(source?.supplier?.name);
    if(c.narrow)return table('항목|기존 값|제안 값|비교',source&&before!==proposed?
      [['공급자 상호',before,proposed,before?'변경 제안':'기존 상호 미확인']]:[],
      before===proposed?'기존 상호와 같습니다.':'선택한 견적의 상호만 비교합니다. 원본 공급자 정보는 유지합니다.');
    return table('견적|현장|기존 공급자|변경안',source?[[source.estimateNo,siteName(source),before,proposed]]:[]);
  }
  const items=arr(source?.items).map((x,i)=>({...x,id:String(i+1)}));
  const line=choice(c,'item','수량을 바꿀 품목',items,r=>r.label||r.description);
  const qty=num(input(c,'quantity','새 수량','number'));
  const rows=items.map(r=>{
    const value=r===line?qty:num(r.quantity), price=num(r.finalUnitPrice??r.unitPrice);
    const formula=price!=null&&num(r.quantity)!=null&&num(r.amount)!=null&&Math.abs(price*r.quantity-r.amount)>1;
    const cost=r===line?(price==null||value==null||formula?null:Math.round(price*value)):num(r.amount);
    return [r.label||r.description,r.unit,r.quantity,value,price,cost];
  });
  const total=sum(rows.filter((_,i)=>!items[i].isOptional).map(r=>r[5]));
  return table('품목|단위|기존 수량|제안 수량|단가|공급가 예상',c.narrow?rows.filter((_,i)=>items[i]===line):rows,
    '필수 항목 공급가 예상 '+(total==null?'산식 확인 필요':total.toLocaleString('ko-KR')+'원')+' · 단가 × 수량 기준, 할인과 세금 제외');
}
export const trade={
  S037(c) {
    const lines=[...c.data.inbound.map(r=>({...r,inbound:true})),...c.data.outbound].filter(active);
    const missing=lines.filter(x=>!x.inbound&&!x.returnedAt&&!x.returnDueDate).length;
    return {...table('현장|품목|규격|단위|입고|출고|기간 증감|기한 경과',
      group(lines,txKey).map(([,v])=>{
        const r=v[0], a=v.filter(x=>x.inbound), b=v.filter(x=>!x.inbound);
        const inc=a.length?sum(a.map(x=>x.quantity)):0,out=b.length?sum(b.map(x=>x.quantity)):0;
        const overdue=v.filter(x=>!x.inbound&&!x.returnedAt&&x.returnDueDate&&x.returnDueDate<c.day);
        return [r.siteName,r.itemName,r.spec,r.unit,inc,out,sub(inc,out),!b.length?'출고 없음':b.some(x=>!x.returnedAt&&!x.returnDueDate)?'기한 미등록':overdue.length];
      }).filter(r=>!c.narrow||r[7]>0),
      '기간 입출고 증감입니다. 기초 재고가 없어 현재 잔량은 확정할 수 없습니다. 반납 기한 미등록 '+missing+'건은 연체 판정에서 제외했습니다.'),
      review:missing?'반납 기한 미등록 '+missing+'건':''};
  },
  S040(c) {
    const sites=distinct(c.data.outbound,r=>r.siteId).map(r=>({id:r.siteId,name:r.siteName}));
    const a=choice(c,'site','첫 현장',sites,r=>r.name,!c.narrow);
    const b=choice(c,'siteB','두 번째 현장',sites.filter(r=>r!==a),r=>r.name,!c.narrow);
    const lines=c.data.outbound.filter(r=>(!a&&!b)||r.siteId===a?.id||r.siteId===b?.id);
    return table('현장|품목|규격|단위|출고 건|수량|인도 완료',group(lines,txKey).map(([,v])=>
      [v[0].siteName,v[0].itemName,v[0].spec,v[0].unit,v.length,sum(v.map(r=>r.quantity)),v.filter(r=>r.deliveryStatus==='delivered').length]));
  },
  S065:estimate,S067:estimate,
  S068(c) {
    const docs=c.data.estimates.filter(r=>active(r)&&siteName(r));
    const bySite=group(docs,identifySite(docs)).filter(([,v])=>v.some(x=>x.documentType==='transaction')&&v.some(x=>x.documentType!=='transaction'));
    const site=choice(c,'site','현장',bySite.map(([id,v])=>({id,name:siteName(v[0])})),r=>r.name,!c.narrow);
    const tx=docs.filter(x=>x.documentType==='transaction').length;
    const summary='현장명 있는 견적 '+(docs.length-tx)+'건 · 거래명세표 '+tx+'건 · 같은 현장 '+bySite.length+'곳';
    return {...table('현장|문서|문서 번호|일자|품목|수량|금액',bySite.filter(([k])=>!site||site.id===k).flatMap(([,v])=>
      v.flatMap(d=>{
        const h=[siteName(d),d.documentType==='transaction'?'거래명세표':'견적서',d.estimateNo,d.issueDate];
        return [...arr(d.items).map(r=>[...h,r.label||r.description,r.quantity,r.amount]),[...h,'문서 합계','—',d.total]];
      })),summary+'. 견적 관리에서 현장명이 같은 문서의 품목과 합계를 다시 구성합니다.'),summary};
  },
  S066(c) {
    const records=c.data.progress.filter(active),sales=c.data.income.filter(x=>active(x)&&x.transactionType==='매출');
    const keyOf=identifySite([...records,...sales]);
    const claims=group(records,keyOf),index=new Map(group(sales,keyOf));
    return table('현장|기성|청구 매출|차이|판정',claims.map(([key,v])=>{
      const name=siteName(v[0]);
      const expected=sum(v.map(x=>x.billingAmount??x.currentAmount??sum(arr(x.progressLines).map(y=>y.currentAmount))));
      const entries=index.get(key)||[];
      const charged=entries.length?sum(entries.map(x=>x.totalAmount)):null;
      return [name,expected,charged,sub(expected,charged),key.startsWith('unknown:')?'현장 확인 필요':!entries.length?'미청구 후보':expected==null||charged==null?'금액 미확인':sub(expected,charged)!==0?'차이 확인':[...v,...entries].every(x=>x.siteId)?'일치':'현장명 대조 후보'];
    }).filter(r=>!c.narrow||r[4]!=='일치'),'같은 월의 기성과 매출장부를 현장 ID로 대조합니다. 이름만 같은 건은 후보로 분리합니다. 세액 포함 여부를 확인하세요.');
  },
  S062(c) {
    const docs=c.data.invoices.filter(x=>!x.issueStatus||x.issueStatus==='issued'), amount=r=>num(r.supplyAmount);
    const partner=r=>r.companyId||r.partnerId||txt(r.recipient)||txt(r.partnerName);
    return table('취소일|마이너스 공급가|후보 수|원거래일',docs.filter(r=>amount(r)<0).map(r=>{
      const same=docs.filter(x=>r.issueDate&&x.issueDate&&partner(r)&&partner(x)===partner(r)&&x.issueDate<=r.issueDate&&amount(x)===-amount(r));
      return [r.issueDate,amount(r),same.length,same.map(x=>x.issueDate).join(', ')||'같은 달 후보 없음'];
    }).filter(r=>!c.narrow||r[2]===2),'같은 거래처와 반대 부호의 공급가를 비교합니다. 원거래 연결은 변경하지 않습니다.');
  },
  S063(c) {
    const sales=c.data.income.filter(x=>x.transactionType==='매출'&&active(x));
    const sale=choice(c,'sale','대상 매출',sales.filter(x=>num(x.totalAmount)>0),r=>r.date+' '+r.partnerName+' '+r.totalAmount);
    const memo=input(c,'memo','검토 메모');
    const note='선택한 기간의 매출과 직접 연결된 기록만 원장 계산식으로 대조합니다. 다른 달의 입금과 미연결 거래는 제외합니다.';
    const header='거래일|거래처|매출|정산 반영액|잔액|연결 행|제안 메모';
    if(!sale)return table(header,[],note);
    const linked=sales.filter(r=>r.id!==sale.id&&r.matchedEntryId===sale.id);
    const entries=[sale,...linked].map(x=>({...x,totalAmount:num(x.totalAmount),paymentAmount:num(x.paymentAmount),
      createdAt:txt(x.createdAt)||dateOf(x.createdAt)}));
    const valid=entries.every(x=>x.paymentAmount!=null&&x.totalAmount!=null);
    const row=valid&&buildWorkbookReceivableRows(entries,{startDate:c.from,endDate:c.to,transactionType:'매출'}).find(x=>x.id===sale.id);
    const balance=row?row.outstandingAmount:null;
    const reason=valid&&row?note:note+' 일부 금액 또는 날짜를 확인할 수 없어 잔액을 보류합니다.';
    if(c.narrow){
      const details=entries.map((r,i)=>[r.date,i===0?'기준 매출':r.sourceType==='advanceUsage'?'선수금 사용':
        r.totalAmount<0?'매출 조정':r.paymentAmount>0?'연결 입금':'연결 자료',r.totalAmount,r.paymentAmount,i===0?balance:'—']);
      return table('거래일|구분|매출·조정액|입금·사용액|연결 반영 후 잔액',details,reason+' 연결 '+linked.length+'행을 기준 매출 아래에 표시합니다.');
    }
    return table(header,[[sale.date,sale.partnerName,num(sale.totalAmount),sub(sale.totalAmount,balance),balance,linked.length,memo]],reason);
  },
};

const scheme=p=>p.seriesId||p.documentNo||p.id;
const version=p=>num(p.revision??p.revisionNo);
const newest=rows=>[...rows].sort((a,b)=>(version(b)??-1)-(version(a)??-1))[0];
function plans(c) {
  const bySeries=group(c.data.plans.filter(active),scheme);
  if (c.id==='S077') {
    return table('시리즈|도면|최신 개정|발행 개정|변경 사유|판정',bySeries.map(([,v])=>{
      const a=newest(v),b=newest(v.filter(x=>x.issuedExportId||x.issuedAt));
      return [a.documentNo,a.title,version(a),b?version(b):null,a.revisionReason,b?a.id===b.id?'동일':'개정':'발행본 미확인'];
    }).filter(r=>!c.narrow||r[5]==='개정'),'도면의 개정 번호와 발행 기록을 비교하며 도면 픽셀 차이는 판정하지 않습니다.');
  }
  if(c.id==='S080'){
    const linked=c.data.plans.filter(r=>r.revisionReason&&(r.sourceRevisionNo!=null||r.supersedesPlanId));
    const revised=linked.filter(r=>!/requested|rejected|반려/.test(r.status));
    const summary='도면 '+c.data.plans.length+'건 · 개정 근거와 연결 '+linked.length+'건 · 반영 후보 '+revised.length+'건';
    return {...table('도면|개정|수정 근거|검토 상태',revised.map(r=>[r.title,version(r),r.revisionReason,r.status]),
      summary+'. 실제 반영은 원본 도면에서 확인하세요.'),summary};
  }
  const target=choice(c,'plan','발행본',c.data.plans.filter(p=>p.issuedExportId&&p.issuedExportSha256),r=>r.title+' · '+r.revision);
  const matching=target && c.file?.sha && c.file.sha===String(target.issuedExportSha256).toLowerCase();
  if (!matching) c.missing.push('선택한 발행본과 동일한 PDF 첨부');
  const events=arr(c.data.events).filter(r=>r.planId===target?.id);
  if (target&&!events.length) c.missing.push('발행본 검토 기록 확인');
  const result=table('도면|개정|일자|검토 단계',events.map(r=>[target?.title,version(target||{}),dateOf(r.at||r.createdAt),r.action||r.type||r.eventType]).sort((a,b)=>a[2].localeCompare(b[2])),
    '선택한 발행본의 지문을 비교합니다. 일치한 PDF에만 검토 내역을 추가합니다.');
  if (matching) result.pdf=c.file.pdf;
  return result;
}
function siteRecords(c) {
  const rows=c.data.sites.filter(active);
  const photos=x=>arr(x.photos).length||Number(!!x.imageUrl);
  const approved=x=>x.approvedAt||x.approved===true||x.publicationStatus==='approved';
  if (c.id==='S085') return table('현장|수정일|사진 수|사진 변경일',rows.filter(r=>within(dateOf(r.updatedAt),c)&&(!c.narrow||within(dateOf(r.photosUpdatedAt),c)))
    .sort((a,b)=>dateOf(b.updatedAt).localeCompare(dateOf(a.updatedAt))).map(r=>[r.name,dateOf(r.updatedAt),photos(r),dateOf(r.photosUpdatedAt)]),
    '회사소개와 연결된 현장 원장 기준입니다. 사진 변경일이 없는 경우 변경 여부를 단정하지 않습니다.');
  const reviewed=rows.map(r=>{
    const n=arr(r.photos).filter(x=>typeof x==='object'&&approved(x)).length;
    const missing=[!r.startDate||!r.endDate?'공사기간':null,!approved(r)?'공개 승인':null,!n?photos(r)?'사진 승인':'사진':null].filter(Boolean);
    return {eligible:!missing.length,row:[r.name,r.startDate,r.endDate,n,missing.length?missing.join(' · ')+' 미확인':
      c.id==='S086'?r.name+' · '+r.startDate+' ~ '+r.endDate:'공개 전 최종 검토']};
  });
  const eligible=reviewed.filter(x=>x.eligible);
  const summary='공사기간과 공개·사진 승인 확인 '+eligible.length+'곳 · 확인 필요 '+(rows.length-eligible.length)+'곳';
  return {...table('현장|시작|종료|공개 승인 사진|검토',(c.narrow?eligible:reviewed).map(x=>x.row),
    summary+'. 사진 주소나 조감도만으로 공개 승인을 판단하지 않습니다.'),summary,
    review:eligible.length<rows.length?summary:''};
}
export const documents={
  S077:plans,S079:plans,S080:plans,S085:siteRecords,S086:siteRecords,S088:siteRecords,
  S078(c) {
    const photos=c.data.photos.filter(b=>within(b.transactionDate,c)).flatMap((b,n)=>arr(b.photos).map((p,i)=>{
      const label=txt(p?.process)||txt(p?.stage);
      return [b.transactionDate,({inbound:'입고',outbound:'출고'})[b.transactionType],n+1,i+1,
        ({camera:'카메라',gallery:'갤러리'})[p?.source],label||'공정 미등록'];
    }));
    const missing=photos.filter(r=>r[5]==='공정 미등록');
    return {...table('일자|구분|묶음 순번|사진 순번|출처|공정',c.narrow?missing:photos,
      '입출고와 촬영 출처는 공정과 구분합니다. 공정 미등록 '+missing.length+'장은 직접 확인해야 합니다.'),
      review:missing.length?'공정 미등록 '+missing.length+'장':''};
  },
  S087(c) {
    return table('제목|기한|경과일|상태',c.data.homepage.filter(r=>active(r)&&!closed(r)&&!r.answeredAt&&dateOf(r.dueDate)&&dateOf(r.dueDate)<c.day)
      .map(r=>[r.title,dateOf(r.dueDate),Math.round((Date.parse(c.day)-Date.parse(dateOf(r.dueDate)))/86400000),r.status]));
  },
};

function logKind(r) {
  const s=[r.action,r.category,r.type,r.event,r.errorCode,r.message].join(' ');
  if (/upload|업로드/i.test(s)&&/fail|error|실패|오류/i.test(s)) return '업로드 실패';
  if (/sync|동기화/i.test(s)&&/timeout|delay|slow|지연|초과/i.test(s)) return '동기화 지연';
  return '';
}
export const audit={
  S090(c) {
    const key=(p,path)=>JSON.stringify([p,path]);
    const old=new Set(c.local.filter(x=>x.직책&&x.경로).map(x=>key(x.직책,x.경로)));
    const current=new Set(c.data.menus.map(r=>key(r.position,r.path)));
    const changes=[...new Set([...current,...old])].filter(k=>current.has(k)!==old.has(k));
    if (!old.size) c.missing.push('이전 메뉴표의 직책·경로 열 확인');
    return evidence(c,'직책|메뉴|영향',changes.filter(k=>!c.narrow||old.has(k)).map(k=>[...JSON.parse(k),old.has(k)?'접근 제외':'접근 추가']));
  },
  S092(c) {
    const list=c.data.audit.filter(r=>!r.deletedAt&&(r.category==='PERMISSION'||/role|grant|permission|권한|stamp|도장/i.test(r.action)));
    const rows=list.map(r=>{
      let info=r.details;
      if(typeof info==='string')try{info=JSON.parse(info);}catch{info=null;}
      const reason=txt(r.reason)||txt(info?.reason)||txt(info?.note);
      return [dateOf(r.timestamp||r.createdAt),/stamp|도장|직인/i.test(r.action)?'도장':'권한',r.action,reason||'사유 미확인'];
    });
    return table('일자|구분|변경 내용|사유',rows.filter(r=>!c.narrow||r[3]==='사유 미확인'),'권한 변경 이력 중 도장·직인 설정으로 명시된 작업을 구분합니다.');
  },
  S095(c) {
    const time=x=>new Date(x.createdAt?.toDate?.()||x.createdAt).getTime();
    const events=c.data.logs.filter(logKind);
    return table('일자|유형|분류|동시 발생',events.map(r=>{
      const near=events.some(x=>logKind(x)!==logKind(r)&&Math.abs(time(x)-time(r))<=300000);
      return [dateOf(r.createdAt),logKind(r),/timeout/i.test(r.errorCode)?'시간 초과':'원인 확인 필요',near?'5분 이내':'—'];
    }).filter(r=>!c.narrow||r[3]!=='—'),'시간대가 비슷한 기록을 모읍니다. 동시 발생만으로 원인 관계를 단정하지 않습니다.');
  },
  S096(c) {
    return table('일자|장애 구분|건수|재현 절차',group(c.data.logs.filter(logKind),r=>JSON.stringify([dateOf(r.createdAt),logKind(r)]))
      .map(([key,v])=>[...JSON.parse(key),v.length,c.narrow?'가상 파일 선택 → 결과 확인':'동일 메뉴에서 가상 자료로 요청 후 업로드 및 동기화 시간을 확인합니다.']),
      '로그 원문, 사용자 정보, 요청 주소를 제외한 접수 초안입니다.');
  },
  S097(c) {
    const links=[['출역일보','현장','siteId'],['출역일보','작업자','workers.workerId'],['작업자','팀','teamId'],
      ['월 급여','작업자','rows.workerId'],['팀 정산','팀','teamId'],['입고','현장','siteId'],['출고','현장','siteId'],['기성 청구','현장','siteId']];
    const pick=choice(c,'entity','기준 항목',distinct(links.flatMap(x=>x.slice(0,2)),x=>x).map(id=>({id})),x=>x.id,!c.narrow);
    return table('원본|연결 대상|연결 필드',links.filter(x=>!pick||x.slice(0,2).includes(pick.id)),'이 도우미가 사용하는 ERP 데이터 구조입니다. 원장 값은 포함하지 않습니다.');
  },
  S099(c) {
    const config=new Set(c.data.menus.map(r=>r.path)), current=new Set(c.access.paths);
    const diff=[...new Set([...config,...current])].filter(k=>config.has(k)!==current.has(k)&&(!c.narrow||current.has(k)));
    const summary='구성 '+config.size+'개 · 내 메뉴 '+current.size+'개 · '+(c.narrow?'내 메뉴에만 있음 ':'차이 ')+diff.length+'개';
    return {...table('경로|노출 범위',diff.map(k=>[k,current.has(k)?'내 운영 메뉴만':'다른 직책 구성에만 있음']),summary+'. 직책 구성과 로그인 메뉴 경로 기준입니다.'),
      summary,emptyMessage:config.size?(c.narrow?'내 메뉴에만 보이는 경로가 없습니다.':'비교한 두 경로 목록이 일치합니다.'):'구성 목록을 확인할 수 없습니다.'};
  },
  S098(c) {
    return table('메뉴|환경|검사',c.data.ownMenus.flatMap(r=>(c.narrow?['PC','모바일 390px']:['PC']).map(device=>[r.path,device,
      '가상 계정으로 접근 → 예시 조회 → '+(device==='PC'?'원본·합계':'터치·잘림')+' 확인'])),'시험을 실행하지 않은 절차서입니다.');
  },
  S100(c) {
    return table('상황|기대 동작',[['다른 직책','접근 거절'],['빈 원장','0건과 실패 구분'],['중복 이름','대상 선택 요청'],['통신 끊김','이전 자료와 파일 숨김'],
      ...(c.narrow?[['조회 중 직책 회수','구독 중단 및 다운로드 차단']]:[])],'현재 허용 메뉴 '+c.data.ownMenus.length+'개의 가상 시험 항목입니다.');
  },
};
