import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
import type {Book} from './logic';

if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-payroll-close'});
const {compare,parse,validate}:typeof import('./logic')=require('./logic');
const {validFeatures}=require('../positionPolicy');
const team={name:'1팀',id:'t1'};
const teams=[team,{name:'11팀',id:'t11'}];
const book=():Book=>({
  team,workerId:'w',month:'2026-12',worker:{name:'연습',id:'w',laborStatementPayType:'direct',unitPrice:150000},
  days:[{id:'d1',date:'2026-12-04',manDay:0.5,unitPrice:150000},{id:'d2',date:'2026-12-05',manDay:1}],
  wages:[{id:'p',runStatus:'draft',totalManDay:1.5,unitPrice:150000,salaryModel:'일급',grossAmount:225000,
    netAmount:198000,personalDeduction:22000,taxDeduction:5000,totalDeduction:27000,
    manualInput:{allocationMode:'corporate',invoice:{currentAdvance:20000},labor:{fine:2000}}}],
  advances:[{id:'a',items:{corporateAdvance3:20000},fines:2000,totalDeduction:22000}],manual:[],papers:[]
});
const codes=(b:Book)=>compare(b).issues.map(x=>x.code);
test('급여 마감 점검은 한국 시간 월 경계와 겹치는 팀명을 구분한다',()=>{
  const t=Date.parse('2026-12-31T15:00:00Z');
  assert.deepEqual(parse('지난달 11팀 급여 마감 도와줘',teams,t),{month:'2026-12',teamId:'t11'});
  assert.deepEqual(parse('이번 달 전체 팀 급여 점검',teams,t),{month:'2027-01',teamId:'all'});
  assert.deepEqual(parse('2026-11 1팀 급여 마감',teams,t),{month:'2026-11',teamId:'t1'});
  for(const q of ['급여 마감해서 송금','1팀 11팀 급여 점검','11월 12월 급여 점검','매달 급여 마감 예약','급여 마감 승인','1팀 정산 점검','19월 급여 마감'])
    assert.throws(()=>parse(q,teams,t));
  assert.throws(()=>validate('2026-05','foreign',teams));
});
test('직책 권한은 조회·신고·급여 원장 권한이 모두 있어야 한다',()=>{
  const required=['read','wageSource','declaration','payrollClose'];
  assert(validFeatures(required));
  required.slice(0,3).forEach(key=>assert(!validFeatures(required.filter(f=>f!==key))));
});
test('확정 일보 소수 공수와 기본 단가를 사용하고 복수 단가는 임의로 합치지 않는다',()=>{
  const b=book();
  assert.deepEqual(codes(b),[]);
  b.days[0].unitPrice=0;b.days[1].manDay=0.25;
  assert.deepEqual(codes(b),['days','price']);
  b.days=[];
  assert.deepEqual(codes(b),['days']);
  b.wages.push({...b.wages[0]});
  assert(compare(b).held);
  b.wages=[];
  assert(compare(b).held);
});
test('합계가 같아도 법인/노무 및 이월/당월 위치 차이, 중복 원장을 찾는다',()=>{
  const b=book();
  b.advances[0].items={laborAdvance1:20000};
  assert.deepEqual(codes(b),['advance']);
  b.advances[0].items={currentAdvance:20000};
  assert.deepEqual(codes(b),[]);
  b.advances.push({...b.advances[0]});
  assert.deepEqual(codes(b),['advance']);assert(compare(b).held);
  b.advances=[];
  assert.deepEqual(codes(b),['advance']);
});
test('공제 항목 위치·세전과 실지급·공제 합산, 미입력을 각각 점검한다',()=>{
  for(const change of [{netAmount:0},{personalDeduction:null},{taxDeduction:0},{grossAmount:NaN},{totalDeduction:21000},{isValid:false}]){
    const b=book();Object.assign(b.wages[0],change);
    assert.deepEqual(codes(b),'grossAmount' in change||'isValid' in change?['deduction','filing']:['deduction']);
  }
  const b=book();
  Object.assign(b.advances[0],{fines:0,water:2000});assert.deepEqual(codes(b),['deduction']);
});
test('가불의 0원 위치도 이름으로 대조하고 알 수 없는 공제 항목은 보류한다',()=>{
  const b=book();
  b.advances[0].items={laborAdvance4:20000};
  const [wage,ledger]=compare(b).issues[0].lines;
  assert(wage.value.includes('법인 당월 1차 20,000원')&&wage.value.includes('노무 당월 2차 0원'));
  assert(ledger.value.includes('법인 당월 1차 0원')&&ledger.value.includes('노무 당월 2차 20,000원'));
  b.advances[0].items={corporateAdvance3:20000,unknown:300};
  assert(compare(b).held);assert.deepEqual(codes(b),['deduction']);
  b.wages[0].salaryModel='unknown';assert.deepEqual(codes(b),['price','deduction']);
});
test('서명 등록만으로 위임 확인을 대체하지 않으며 서명 원문을 내보내지 않는다',()=>{
  const b=book();Object.assign(b.worker!,{laborStatementPayType:'delegate',signatureUrl:'PRIVATE'});
  assert.deepEqual(codes(b),['proxy']);assert(!JSON.stringify(compare(b)).includes('PRIVATE'));
  b.papers.push({id:'x',status:'received',signed:true});assert.deepEqual(codes(b),[]);
  b.papers.push({id:'y',status:'received',signed:true});assert.deepEqual(codes(b),['proxy']);
});
test('수기 0원 우선, 퇴사월·다음 달, 전체 노무와 분할 신고를 구별한다',()=>{
  const b=book();b.manual=[{id:'s',amount:0}];
  assert.deepEqual(codes(b),['filing']);assert(compare(b).issues[0].detail.includes('수기 0원'));
  b.worker!.retirementDate='2026-12-02';b.wages[0].manualInput.allocationMode='labor';
  assert.deepEqual(codes(b),[]);
  b.month='2027-01';assert.deepEqual(codes(b),['filing']);
  b.month='2026-12';b.wages[0].manualInput.allocationMode='split';assert.deepEqual(codes(b),['filing']);
  b.wages[0].manualInput.allocationMode='labor';b.manual.push({id:'s2',amount:0});assert.deepEqual(codes(b),['filing']);
});
