import {array, Data, key, need, numberOf, Result, Row, Source, text} from './common';

export async function estimateSnapshot(src:Source, data:Data) {
  const id=key(data.estimate), version=key(data.snapshot);
  const base=await src.get('estimates',id);
  need(!base.documentType||base.documentType==='estimate','견적서만 선택해 주세요.');
  const ref=src.db.collection('estimates').doc(id);
  const doc=await src.tx.get(version==='current'?ref:ref.collection('versions').doc(version));
  const saved=doc.data();
  need(saved && !saved.deletedAt && doc.updateTime && (!saved.estimateId||saved.estimateId===id) &&
    Array.isArray(saved.items),'해당 버전의 원본을 확인할 수 없습니다.');
  const time=doc.updateTime;
  return {
    id, title:text(base.title)||text(base.projectName)||id, stamp:time.seconds+':'+time.nanoseconds,
    label:(version==='current'?'현재 저장본':version)+' · '+time.toDate().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}),
    supplier:text(saved.supplierCompany),tax:numberOf(saved.tax),total:numberOf(saved.total),subtotal:numberOf(saved.subtotal),
    vat:saved.includeVat===true?'포함':saved.includeVat===false?'별도':'미입력',
    items:saved.items.map((r:any,i:number)=>({
      id:text(r.id)||'#'+(i+1),name:text(r.label)||text(r.name)||text(r.description)||'항목 '+(i+1),
      spec:text(r.spec)||text(r.rentalSpec),qty:numberOf(r.quantity),price:numberOf(r.finalUnitPrice??r.unitPrice),amount:numberOf(r.amount)
    }))
  };
}

const packageLabel=(r:Row)=>[r.id, r.revision==null?'':'Rev '+r.revision].filter(Boolean).join(' · ');
export async function reviewPackages(src:Source,plan:Row) {
  const packages=await src.list('constructionPlans/'+key(plan.id)+'/reviewPackages',[],['revision','reviewCycleId','deletedAt']);
  return packages.filter(r=>!r.deletedAt).map(r=>({id:r.id,label:(r.id===plan.activeReviewPackageId?'현재 · ':'이전/별도 · ')+packageLabel(r)}));
}

export async function planReview(src:Source,data:Data):Promise<Result>{
  const plan=await src.get('constructionPlans',data.plan), site=await src.get('sites',data.site);
  need(plan.siteId===site.id,'도면과 선택한 현장이 다릅니다.');
  const path='constructionPlans/'+plan.id;
  const pkg=await src.get(path+'/reviewPackages',data.package);
  need(!pkg.planId||pkg.planId===plan.id,'검토본의 문서가 다릅니다.');
  const items=await src.list(path+'/comments',[['reviewPackageId','==',pkg.id]],
    ['body','planId','assigneeName','required','status','reviewCycleId','deletedAt','anchor.pageNumber']);
  const current=plan.activeReviewPackageId===pkg.id;
  const open=items.filter(r=>!r.deletedAt && !['resolved','closed','dismissed'].includes(r.status));
  need(open.every(c=>(!c.planId||c.planId===plan.id)&&(!pkg.reviewCycleId||pkg.reviewCycleId===c.reviewCycleId)),
    '검토 회차가 일치하지 않습니다. 원본을 확인하세요.');
  return {title:site.name+' · '+(text(plan.title)||plan.id),
    note:'선택한 검토본의 미해결 의견만 표시합니다. 작성자를 담당자로 추정하지 않습니다. 문서 ID '+plan.id,
    metrics:[['검토본', (current?'현재 ':'이전/별도 ')+packageLabel(pkg)],['미해결',open.length+'건'],['필수',open.filter(r=>r.required).length+'건']],
    columns:['필수 여부','상태','담당자','검토 의견','의견 ID'],
    rows:open.sort((a,b)=>Number(!!b.required)-Number(!!a.required)).map(c=>[
      c.required?'필수':'일반',c.status==='open'?'미해결':c.status==='addressed'?'조치 확인 대기':text(c.status)||'상태 확인',
      text(c.assigneeName)||'담당 미지정',text(c.body)||'내용 확인 필요',c.id])};
}
