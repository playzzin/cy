import { strict as assert } from 'assert';
import { test } from 'node:test';
import { assertReview, digest, expenseFields, intakeFile, newWorkerFields } from './intakeFields';
import { directAccess, memoState } from './office';
import { resolveAgentPosition } from './positionPolicy';

const receipt = { teamId:'t1', chargeToTeamId:'t2', category:'meal', date:'2026-12-31', amount:12000, description:' 점심 ', paymentMethod:'현찰' };
const worker = { teamId:'t1', name:'가상연습인', address:'가상 주소', contact:'010-0000-0001', accountNumber:'000-123-456',
  accountHolder:'가상연습인', bankName:'가상은행', payType:'일급제', unitPrice:180000 };
const invalid = { code: 'invalid-argument' };
test('경비 저장에 허용된 필드만 읽고 달력·금액·수단을 검사한다', () => {
  assert.deepEqual(expenseFields({ ...receipt, uid:'other', status:'approved', id:'override', attachments:['other'] }),
    { ...receipt, memo:'', description:'점심' });
  for (const patch of [{date:'2026-02-29'},{amount:1.3},{amount:0},{amount:1_000_000_001},{category:''},{description:' '},
    {paymentMethod:'법인카드'},{chargeToTeamId:'invalid/path'},{memo:'991332-1000000'}])
    assert.throws(() => expenseFields({ ...receipt, ...patch }), invalid);
});
test('신분증의 번호·첨부파일 등은 저장 대상에서 제외하고 계좌번호의 앞자리 0을 유지한다', () => {
  const fields = newWorkerFields({ ...worker, identityNumber:'masked', bankImage:'data:fake', role:'admin', status:'active' });
  assert.deepEqual(fields, { ...worker, salaryModel:'일급제', contact:'01000000001', accountNumber:'000123456' });
  for (const patch of [{contact:''},{unitPrice:0},{payType:''},{accountHolder:''},{name:'991332-1000000'},{bankName:''}])
    assert.throws(() => newWorkerFields({ ...worker, ...patch }), invalid);
});
test('명시적 승인과 최신 검토 번호·단계·내용·확인키가 모두 일치해야 한다', () => {
  const hash = digest(JSON.stringify(expenseFields(receipt)));
  const row = { revision:2, confirmation:'ok', reviewHash:hash, stage:'review' };
  const request = { revision:2, confirmation:'ok', confirmed:true };
  assertReview(row, request, hash);
  assertReview({ ...row, stage:'registered' }, request, hash);
  for (const patch of [{stage:'draft'},{stage:'cancelled'},{revision:3},{confirmation:'other'},{reviewHash:'edit'}])
    assert.throws(() => assertReview({...row,...patch}, request, hash), {code:'failed-precondition'});
  assert.throws(() => assertReview(row, {...request,confirmed:false},hash), {code:'failed-precondition'});
});
test('위장 파일은 판독하지 않고 원본 바이트 기준으로 중복 식별한다', () => {
  const contentType='image/png';
  assert.throws(() => intakeFile({contentType,base64:Buffer.from('content-not-a-png').toString('base64')}),invalid);
  const bytes=Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4]);
  assert.equal(intakeFile({contentType,base64:bytes.toString('base64')}).hash,digest(bytes));
});
test('직책별 권한 추가와 실제 직접 등록 권한을 독립적으로 판단한다', () => {
  const menu={admin:{positionConfig:[{id:'dev',name:'DEV'},{id:'staff',name:'사무직원'}]}};
  const profile={position:'staff',status:'active',role:'office_staff'};
  const policy={devPositionId:'dev',managerUids:[],revision:1,grants:[]};
  assert.deepEqual(resolveAgentPosition('staff',profile,menu,policy)?.features,[]);
  const grant=resolveAgentPosition('staff',profile,menu,{...policy,grants:[{positionId:'staff',features:['read','receipt']}]});
  assert.deepEqual(grant?.features,['read','receipt']);
  assert.equal(directAccess(profile,'office'),true);
  assert.equal(directAccess(profile,'finance'),false);
  assert.equal(directAccess({...profile,role:'user'},'office'),false);
  assert.equal(directAccess({...profile,status:'blocked',role:'admin'},'office'),false);
});
test('메모는 같은 내용으로 덮어써도 다른 버전이며 잘못된 원본은 수정하지 않는다', () => {
  const doc=(nanoseconds:number,value:unknown)=>({exists:true,get:()=>value,updateTime:{seconds:42,nanoseconds}} as unknown as FirebaseFirestore.DocumentSnapshot);
  assert.notDeepEqual(memoState(doc(1,'메모')),memoState(doc(2,'메모')));
  assert.throws(()=>memoState(doc(1,null)),{code:'failed-precondition'});
});
