import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-monthly-support'});
const {monthAt,shift,criteria,report,sample}:typeof import('./ledger')=require('./ledger');
const {transcript,validateVoice}:typeof import('./voice')=require('./voice');
const {validFeatures}:typeof import('../positionPolicy')=require('../positionPolicy');
const month='2026-12';
const base={month,direction:'external' as const,team:'all',sites:[],accounts:false};
const raw=sample(month,1);
test('한국 시간 월 경계와 연말',()=>{
  assert.equal(monthAt(Date.parse('2026-12-31T14:59:59Z')),month);
  assert.equal(monthAt(Date.parse('2026-12-31T15:00:00Z')),'2027-01');
  assert.equal(shift('2027-01',-1),month);
});
test('방향에 따라 작업팀 또는 현장담당팀을 사용하고, 같은 팀 작업은 제외한다',()=>{
  const out=report(raw,base);
  assert.deepEqual([out.count,out.workers,out.days,out.amount,out.extra],[3,2,4,920000,15000]);
  assert.equal(report(raw,{...base,direction:'incoming'}).amount,205000);
  assert.equal(report(raw,{...base,team:'t3'}).count,0);
  assert.equal(report(raw,{...base,sites:['s1']}).amount,690000);
  assert.equal(report(raw,{...base,team:'t1',direction:'internalOut'}).amount,210000);
  assert.equal(report(raw,{...base,team:'t1',direction:'internalIn'}).amount,100000);
  assert.equal(report(raw,{...base,direction:'internalIn'}).count,2);
});
test('권한 종속성과 미등록 필터·자료 오류를 확인한다',()=>{
  const all=['read','support','monthlySupport','supportVoice'];
  assert(validFeatures(all));
  for(const key of all.slice(0,-1))assert(!validFeatures(all.filter(k=>k!==key)));
  for(const patch of [{team:'unknown'},{direction:'all'},{sites:['s1','s1']},{sites:['x']},{site:'s1'},
    {month:'2026-13'},{accounts:1}])assert.throws(()=>criteria({...base,...patch},[month]));
  for(const patch of [{rate:null},{worker:'other'},{site:'missing'},{day:32},{expense:-1},{units:0}]){
    assert.throws(()=>report({...raw,entries:[{...raw.entries[0],...patch}]} as any,base));
  }
  assert.throws(()=>report({...raw,companyId:'other'},base));
  assert.throws(()=>report({...raw,entries:[raw.entries[0],raw.entries[0]]},base));
});
test('음성은 제한된 형식과 길이만 허용하고 기밀·작업 지시가 섞인 인식 결과를 차단한다',()=>{
  for(const value of [null,'',Buffer.alloc(640045).toString('base64'),'../file',Buffer.alloc(5120).toString('base64')])
    assert.throws(()=>validateVoice(value));
  for(const value of [null,' ',{text:'1팀'},'승인','010-0000-0000','010/0000/0000','010-2026-12-3456','송금','<img>','가'.repeat(121)])
    assert.throws(()=>transcript(value));
  assert.equal(transcript(' 그중 1팀만 '),'그중 1팀만');
  assert.equal(transcript('2026-12 외부지원 간 곳'),'2026-12 외부지원 간 곳');
});
