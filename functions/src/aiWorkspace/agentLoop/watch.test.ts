import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-watch-unit'});
const {anomalies,due}:typeof import('./watch')=require('./watch');
test('가상 청구는 취소분 제외, 중복 원본과 합계 차이를 구분한다',()=>{
  const a={sourceId:'same',amount:40};
  assert.deepEqual(anomalies([{id:'first',totalAmount:40,lineItems:[a,{...a,cancelled:true}]},
    {id:'second',totalAmount:50,lineItems:[a]}]),{dupes:['same'],gap:['second'],amount:10});
  assert.equal(due(17,Date.parse('2027-01-02T07:59:59Z')),false);
  assert.equal(due(17,Date.parse('2027-01-02T08:00:00Z')),true);
});
