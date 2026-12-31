import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as admin from 'firebase-admin';
import {inspectLedger} from './bank';
import {invoiceResult,issueTenant} from './invoices';

const month='2026-07';
const snapshot={id:'row-a',workerId:'worker-a',month,totalAmount:70000,
  accountHolder:'가상 예금주',accountNumber:'00000000000',bankCode:'000'};
const ledger=(rows:unknown[],runStatus='confirmed')=>inspectLedger({id:'ledger',yearMonth:month,teamId:'p4-team',rows,runStatus});
test('계좌 점검은 지급 원본이 있는 양수 행만 집계하고 계좌 세부 내용을 반환하지 않는다',()=>{
  const valid={paymentSnapshot:snapshot};
  const row=(id:string,patch:object)=>({paymentSnapshot:{...snapshot,id,...patch}});
  const result=ledger([valid,row('b',{accountHolder:''}),row('c',{accountNumber:'',bankCode:''}),
    row('d',{totalAmount:0}),row('e',{totalAmount:-100}),null]);
  assert.deepEqual(result.metrics.map(v=>v[1]),['3건','2건','1건','2건']);
  assert.equal(result.rows.length,3);
  assert.doesNotMatch(JSON.stringify(result),/00000000000|가상 예금주|worker-a/);
  assert.deepEqual(ledger([valid],'paid').metrics.map(v=>v[1]),['0건','0건','0건','1건']);
});
test('중복 행, 원장 불일치, 다른 월, 소수 원화와 빈 원본은 지급 목록에 포함하지 않는다',()=>{
  const valid={paymentSnapshot:snapshot};
  const result=ledger([valid,valid,{paymentSnapshot:{...snapshot,id:'other',month:'2026-06'}},
    {workerId:'worker-b',paymentSnapshot:{...snapshot,id:'wrong-worker'}},
    {paymentSnapshot:{...snapshot,id:'amount',totalAmount:0.2}}, {paymentSnapshot:null}]);
  assert.deepEqual(result.metrics.map(v=>v[1]),['0건','0건','6건','0건']);
  assert.equal(result.rows[0][3],'지급 행 중복');
});
const issue={id:'transaction',tenantKey:'cheongyeon',yearMonth:month,issueStatus:'ready',supplyAmount:700000};
const data={month,amount:700000,tenant:'cheongyeon'};
test('불명확한 사업자와 귀속월이 다른 계산서는 검토에서 제외한다',()=>{
  assert.equal(issueTenant({id:'old',isNew:'다원'}),'dawon');
  assert.equal(issueTenant({id:'old',isNew:'입력'}),'cheongyeon');
  assert.equal(issueTenant({id:'old'}),'');
  for(const patch of [{isNew:'다원'},{tenant:'dawon'},{tenantKey:'dawon',isNew:'청연'}])
    assert.equal(issueTenant({...issue,...patch}),'');
  assert.throws(()=>invoiceResult(issue,{...data,month:'2026-06'},[]));
});
test('발행 응답 불명, 중복·금액 불일치와 수기 준비를 구분한다',()=>{
  const linked={...issue,invoiceNum:'demo-1'};
  const receipt={id:'doc',status:'ISSUED',invoiceNum:'demo-1',tenantKey:'cheongyeon',issueId:issue.id};
  assert.equal(invoiceResult(issue,data,[]).metrics[0][1],'미발행 여부 수기 확인');
  assert.equal(invoiceResult(issue,{...data,amount:600000},[]).metrics[0][1],'금액 불일치');
  assert.equal(invoiceResult(linked,data,[receipt]).metrics[0][1],'발행 기록 있음');
  for(const rows of [[],[receipt,receipt],[{...receipt,tenantKey:'dawon'}],[{...receipt,issueId:'other'}]])
    assert.equal(invoiceResult(linked,data,rows).metrics[0][1],'상태 재확인 필요');
  assert.equal(invoiceResult({...issue,responseStatus:'timeout'},data,[]).metrics[0][1],'상태 재확인 필요');
});
test('Gemini 문안 요청에는 허용된 주제와 문체만 반영한다',async()=>{
  const app=admin.initializeApp({projectId:'demo-agent-reviews'});
  try{
    const {draftPrompt}=await import('./messages');
    const opts={topic:'invoice',tone:'polite'};
    assert.equal(draftPrompt({...opts,recipient:'비공개 대상',body:'외부 전송 금지'}),draftPrompt(opts));
    assert.throws(()=>draftPrompt({topic:'__proto__',tone:'polite'}));
    assert.throws(()=>draftPrompt({topic:'invoice',tone:'임의 문체'}));
    const {reviewAccess}=await import('./index');
    const office={status:'active',role:'office'};
    assert.equal(reviewAccess('bankCheck',office),false);
    assert.equal(reviewAccess('invoiceCheck',{role:'DEV',status:'suspended'}),false);
    assert.equal(reviewAccess('messageDraft',office),true);
    assert.equal(reviewAccess('messageDraft',{...office,position:'팀장'}),false);
  }finally{await app.delete();}
});
