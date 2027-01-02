import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-plan-unit'});
const {recognize,confirmIntent}:typeof import('./plan')=require('./plan');
const {documentRow}:typeof import('./source')=require('./source');
const clock=Date.parse('2027-01-03T10:00:00+09:00');
const plan=(s:string)=>recognize(s,clock);

test('요청 단어에서 연도 경계와 범위, 업무와 양식을 구별한다',()=>{
  const p=plan('지난달 1팀 A현장 확정 일보를 엑셀과 PDF로 만들어줘');
  assert.deepEqual(p.scope,{month:'2026-12',team:'1팀',site:'A현장'});
  assert.equal(p.mode,'both');
  assert.equal(plan('11월 숙소청구 목록').scope.month,'2026-11');
  assert.equal(plan('2026년 12월 상세 견적서로 거래명세표 초안 만들기').def.key,'detail');
  assert.equal(plan('견적서로 거래명세표 초안을 만들어줘').mode,'convert');
  assert.equal(plan('재직증명서 발급해줘').mode,'pdf');
  assert.equal(plan('해촉증명서를 PDF로 줘').mode,'pdf');
  assert.equal(plan('지난달 자재 입출고 엑셀').mode,'xlsx');
});
test('저장이나 전송, 애매한 대상, 지원하지 않는 조건을 거부한다',()=>{
  for(const q of ['11월 12월 숙소청구 목록','지난주 팀별 출력','해촉증명서 엑셀','엑셀 견적서로 거래명세표',
    '견적서 저장','견적서 발송','차량 청구와 숙소 청구 목록','재직증명서 계좌번호','자재목록 2026년 12월',
    '2팀 1팀 팀별출력','3월 팀별출력','팀별출력과 현장별출력','견적서 전화 010-0000-0000','지난달 B현장 C현장 자재 입고 목록']){
    assert.throws(()=>plan(q),{code:'invalid-argument'},q);
  }
});
test('Gemini 입력에서 대상과 필터를 제외하고 다른 응답이나 추가 지시는 실행하지 않는다',async()=>{
  const {def,mode,words}=plan('지난달 가상시험인 1팀 현장별 출력을 엑셀로 정리해줘');
  assert.equal(await confirmIntent(def,mode,words,async make=>{
    const request=JSON.stringify(make('gemini-3.8-flash'));
    assert.doesNotMatch(request,/가상시험인|1팀|지난달/);
    assert.match(request,/현장별 출근 인원과 공수/);
    return {model:'test',proposal:{mode:'xlsx'}};
  }),'test');
  for(const proposal of [{mode:'pdf'},{mode:'xlsx',path:'/wrong'}]){
    await assert.rejects(confirmIntent(def,mode,words,async()=>({model:'test',proposal})),{code:'invalid-argument'});
  }
});
test('견적 품목, 세액, 옵션이나 원본 소속이 다르면 전환할 수 없다',()=>{
  const item={quantity:2,unitPrice:10000,finalUnitPrice:10000,amount:20000,label:'가상 자재',unit:'개'};
  const d={practice:'menu-reports-v1',companyId:'home',issueDate:'2026-12-01',status:'approved',documentType:'estimate',templateType:'standard',
    estimateMode:'standard',estimateNo:'A1',title:'가상 견적',clientCompany:'가상 회사',subtotal:20000,tax:2000,total:22000,vatRate:10,includeVat:true,items:[item]};
  assert.equal(documentRow(d,'id').cells.at(-1),22000);
  for(const diff of [{companyId:'other'},{tax:0},{total:20000},{discount:500},{items:[{...item,amount:21000}]},{items:[{...item,isOptional:true}]}]){
    assert.throws(()=>documentRow({...d,...diff},'id'));
  }
});
