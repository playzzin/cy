import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {operations} from './operations';
const day='2027-01-12',uid='cy-agent-demo-dev';
test('다른 현장에 동시에 배치된 사람은 확정 배정으로 이중 집계하지 않는다',()=>{
  const t=operations.S013,data=t.init(day,uid);
  data.assignments.push({id:'d9',site:'b',worker:'w1',date:'2027-01-13'});
  const rows=t.run({data,uid,day,f:{},narrow:false}).rows;
  assert.deepEqual(rows.slice(0,2).map(r=>[r[2],r[3]]),[[0,'확인 필요'],[1,'확인 필요']]);
  assert(rows.slice(0,2).every(row=>String(row[4]).includes('d9')));
});
test('지원 요청 합계는 취소와 정정 전을 제외하고 같은 실인원과 한 번 대조한다',()=>{
  const t=operations.S018,data=t.init(day,uid);
  data.asked.push({...data.asked[0],id:'R3',qty:1},{...data.asked[0],id:'R4',status:'취소'});
  const run=()=>t.run({data,uid,day,f:{},narrow:false}).rows;
  const target=()=>{
    const rows=run().filter(row=>row[0]==='A현장'&&row[1]==='지원1팀');
    assert.equal(rows.length,1);
    return rows[0];
  };
  assert.deepEqual(target().slice(2,5),[4,2,2]);
  data.asked.push({...data.asked[0],id:'R5',qty:2,replaces:'R1'});
  assert.deepEqual(target().slice(2,5),[3,2,1]);
  assert.equal(target()[5],'R3, R5, D1, D2');
});
