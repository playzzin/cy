import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {payroll} from './payroll';
const day='2027-01-12',uid='cy-agent-demo-dev';
test('같은 월 급여 분할과 일보만 있는 사람을 누락하거나 두 번 비교하지 않는다',()=>{
  const t=payroll.S053,data=t.init(day,uid);
  data.pays[0].hours=1;
  data.pays.push({...data.pays[0],id:'pa2',hours:0.5});
  data.logs.push({...data.logs[0],worker:'w4',hours:1,id:'l4'});
  const rows=()=>t.run({data,day,uid,f:{},narrow:true}).rows;
  assert.deepEqual(rows().map(r=>[r[0],r[3]]),[['w2',-0.5],['w4','한쪽 누락']]);
  data.pays.push({...data.pays[0]});
  assert(rows().some(r=>r[0]==='w1'&&r[3]==='중복 확인'));
});
test('공제 원본이 같으면 파일을 발급하지 않는다',()=>{
  const t=payroll.S055,data=t.init(day,uid);
  data.costs.push({...data.costs[0]});
  assert(!t.run({data,day,uid,f:{},narrow:false}).file);
});
