import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {accounting} from './accounting';
const day='2027-01-12',uid='cy-agent-demo-dev';
test('같은 팀의 이전 월은 건드리지 않고 같은 월 복수 후보는 선택 전에 중단한다',()=>{
  const data=accounting.S047.init(day,uid),ctx={data,day,uid,narrow:false};
  data.settlements.unshift({...data.settlements[0],month:'2026-12',id:'old',amount:211111,edited:'2026-12-24 10:00'});
  data.checks.unshift({id:'old-check',settlement:'old',at:'2026-12-25 10:00',status:'일치'});
  const memo=(settlement='')=>accounting.S047.run({...ctx,f:{source:'t1',memo:'점검',settlement}});
  const checks=()=>accounting.S048.run({...ctx,f:{source:'t1'}});
  assert.equal(memo().change?.rows[0].id,'s1');
  assert.deepEqual(checks().rows.map(r=>r[0]),['checkA','checkB']);
  data.settlements.push({...data.settlements[1],id:'another'});
  assert(!memo().change&&!memo('old').change);
  assert.equal(checks().rows.length,0);
  assert.equal(memo('another').change?.rows[0].id,'another');
});
test('영수증과 원결제 미연결은 따로 확인한다',()=>{
  const t=accounting.S036,data=t.init(day,uid);
  data.cancellations.push({id:'c4',card:'absent',amount:12340});
  const p=t.run({data,day,uid,narrow:false,f:{}});
  assert(p.rows.some(r=>r[4]==='원결제 미연결'&&r[2]===12340&&r[6]==='c4'));
  assert(p.rows.some(r=>r[5]==='미연결'&&r[0]==='k3'));
});
test('전표 ID 중복은 합산 전에 보류하고 별도 분할 전표는 한 번씩만 더한다',()=>{
  const task=accounting.S032,data=task.init(day,uid);
  const run=()=>task.run({day,uid,data,f:{source:'v2'},narrow:false});
  const slip=data.journal.find(j=>j.id==='v2')!;
  data.journal.push({...slip});
  assert.equal(run().rows.length,0);
  assert.equal(run().inspector,undefined);
  data.journal.pop();
  data.journal.push({...slip,id:'v5',amount:1000});
  const result=run();
  assert.deepEqual(result.rows.find(r=>r[0]==='e2')?.slice(2),[30000,30000,'일치']);
  assert.equal(Object.fromEntries(result.inspector!.facts)['선택한 전표액'],29000);
  data.expenses.push({...data.expenses[0]});
  assert.equal(run().rows.length,0);
});
