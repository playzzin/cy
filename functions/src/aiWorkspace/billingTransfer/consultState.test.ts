import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as admin from 'firebase-admin';
import type {Consultation} from './consultState';
import type {Owner} from './store';

if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-billing-consult'});
const {phase,candidates,summary,requireConsult}:typeof import('./consultState')=require('./consultState');
const {validFeatures}:typeof import('../positionPolicy')=require('../positionPolicy');
const a={ctx:{teams:['가','나','다'].map(id=>({id,name:id+'팀'}))}} as unknown as Owner;
const c:Consultation={status:'prepared',sender:'sender',senderScope:'private',receiverScope:'other',previous:'',source:'snapshot',
  deadline:2000,prepareUntil:1010,conditions:{ids:['BT-H01'],day:'2026-12-01',from:'나',to:'다'}};
test('기존 팀을 빼고 첫 후보부터 두 팀을 제안하며 원문과 내부 권한 키는 목록에 노출하지 않는다',()=>{
  assert.deepEqual(candidates(a,c.conditions).map(t=>t.name),['다팀','가팀']);
  assert.throws(()=>candidates(a,{...c.conditions,to:'나'}));
  assert.doesNotMatch(JSON.stringify(summary(a,c,'trial',1050)),/snapshot|private|BT-H01|sender|receiver/);
});
test('검토 시간과 회신 기한의 경계를 구분하고 취소와 반려는 다시 열지 않는다',()=>{
  assert.equal(phase(c,1009),'prepared');assert.equal(phase(c,1010),'expired');
  assert.equal(phase({...c,status:'waiting'},1999),'waiting');
  const pending={...c,status:'replied' as const,activeId:'ticket',activeUntil:1800};
  assert.equal(phase(pending,1799),'reviewing');assert.equal(phase(pending,1800),'replied');
  for(const status of ['waiting','replied'] as const)assert.equal(phase({...pending,status},2000),'expired');
  for(const status of ['applied','declined','cancelled'] as const)assert.equal(phase({...c,status},9000),status);
});
test('신규 권한을 주더라도 청구팀 변경과 그 하위 권한이 빠지면 거부한다',()=>{
  const all=['read','save','lodging','cardCheck','billingTransfer','billingConsult'];
  assert(validFeatures(all));
  for(const f of all.slice(0,-1))assert(!validFeatures(all.filter(k=>k!==f)));
  assert.throws(()=>requireConsult(a),{code:'permission-denied'});
});
