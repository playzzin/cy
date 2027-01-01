import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-watch-unit'});
const {anomalies,due}:typeof import('./watch')=require('./watch');
const {dailyInboxEvidence,compareDailyBoard}:typeof import('../missingDaily')=require('../missingDaily');
test('미제출 근거는 이름이나 배열 순서와 무관하고 현장·담당팀 ID로 구분한다',()=>{
  const a={siteId:'s1',teamId:'t1',siteName:'A현장',teamName:'1팀'};
  const b={...a,siteId:'s2'};
  const c={...a,teamId:'t2'};
  const key=(rows:unknown[])=>dailyInboxEvidence(rows,[]).pairs;
  assert.notDeepEqual(key([a]),key([b]));
  assert.notDeepEqual(key([a]),key([c]));
  assert.deepEqual(key([a,b,c]),key([b,a,a,{...c,teamName:'표시명 변경'}]));
  assert.deepEqual(dailyInboxEvidence(JSON.stringify([a,b,c]),[
    {siteId:'s1',teamId:'t2',responsibleTeamId:'t1'},
    {siteId:'s2',teamId:'t1',status:'cancelled'}
  ]).pairs,key([b,c]));
  assert.deepEqual(compareDailyBoard([a],[]),{checked:1,missing:[{site:'A현장',team:'1팀'}],uncertain:0});
});
test('가상 청구는 취소분 제외, 중복 원본과 합계 차이를 구분한다',()=>{
  const a={sourceId:'same',amount:40};
  assert.deepEqual(anomalies([{id:'first',totalAmount:40,lineItems:[a,{...a,cancelled:true}]},
    {id:'second',totalAmount:50,lineItems:[a]}]),{dupes:['same'],gap:['second'],amount:10});
  assert.equal(due(17,Date.parse('2027-01-02T07:59:59Z')),false);
  assert.equal(due(17,Date.parse('2027-01-02T08:00:00Z')),true);
});
