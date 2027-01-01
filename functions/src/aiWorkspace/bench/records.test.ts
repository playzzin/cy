import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {records} from './records';
const day='2027-01-12',uid='cy-agent-demo-dev',ctx={day,uid,narrow:false,f:{}};
test('응답 기한과 답변 시각 사이에서는 미래 답변이 보이지 않는다',()=>{
  const t=records.S087,data=t.init(day,uid);
  const read=(hhmm:string,narrow=false)=>t.run({...ctx,data,narrow,asOf:day+' '+hhmm}).rows.find(r=>r[0]==='W2');
  assert(!read('08:30'));
  assert.deepEqual(read('08:45',true)?.slice(2),['미답변','미답변']);
  assert(!read('09:00',true));
  assert.equal(read('09:00')?.[3],'지연 완료');
});
test('허용하지 않은 공정은 직접 분류를 요청한다',()=>{
  const t=records.S078,data=t.init(day,uid);
  data.photos[2].phase='미정';
  assert(!t.run({...ctx,data}).change);
  const unknown=t.run({...ctx,data,narrow:true});
  assert.deepEqual(unknown.rows.map(r=>r[0]),['P3']);
  assert(!t.run({...ctx,data,narrow:true,f:{phase_P3:'기타'}}).change);
  assert.equal(t.run({...ctx,data,narrow:true,f:{phase_P3:'조립'}}).change?.rows[0].phase,'조립');
});
test('이전 판본의 증거가 없으면 역산하지 않는다',()=>{
  const t=records.S085,data=t.init(day,uid);
  data.edits[1].version=8;
  const version=()=>t.run({...ctx,data,narrow:true}).rows[0][3];
  assert.equal(version(),'4 → 8');
  delete data.edits[1].beforeVersion;
  assert.equal(version(),'미확인 → 8');
});
