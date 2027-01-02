import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {registry} from './registry';
const day='2027-01-12',uid='cy-agent-demo-dev';
const fresh=()=>registry.S025.init(day,uid);
test('S025와 S027은 앞에 붙은 법인명, 공구, 회사, 주소를 같은 근거로 구분한다',()=>{
  const data=fresh();
  data.proposals.push({id:'p4',company:'c1',name:'(주)가상건설 안산 중앙 1공구',address:'가상로 10'});
  data.sites.push({...data.sites[0],id:'s4',company:'c2',name:'안산중앙1공구'},
    {...data.sites[0],id:'s5',name:'안산중앙 제2공구'},
    {...data.sites[0],id:'s6',name:'안산서부',address:'별개로 77'});
  const ctx={day,uid,data,f:{source:'p4',company:'c1'},narrow:false};
  const plan=registry.S025.run(ctx);
  assert.deepEqual(plan.rows.map(r=>r[0]),['s1','s2','s4','s5']);
  assert.match(String(plan.rows[0][4]),/같은 회사.*이름 일치.*주소 일치/);
  assert.match(String(plan.rows[2][4]),/다른 회사/);
  assert.match(String(plan.rows[3][4]),/공구 다름/);
  assert.deepEqual(registry.S025.run({...ctx,narrow:true}).rows.map(r=>r[0]),['s1','s5']);
  assert.equal(plan.change,undefined);
  const status=()=>registry.S027.run(ctx).rows.find(r=>r[0]==='p4')![4];
  assert.equal(status(),'중복 제외');
  data.sites=data.sites.filter(r=>r.id!=='s1');
  data.proposals=data.proposals.filter(r=>r.id==='p4');
  assert.equal(status(),'등록 가능');
  data.sites.push({id:'s7',company:'c1',name:'중앙사업소',address:'가상로10'});
  assert.match(String(registry.S025.run({...ctx,narrow:true}).rows.find(r=>r[0]==='s7')![4]),/주소 일치/);
  assert.equal(status(),'중복 제외');
});
test('S026 선택한 값의 근거와 충돌하는 서류 ID가 있는 경우의 보류',()=>{
  const data=fresh(),ctx={data,f:{source:'card1',address:'registration'},narrow:true,day,uid};
  assert.deepEqual(registry.S026.run(ctx).rows.map(r=>r.slice(3)),[['가상로 12','registration1'],['확인 필요','미확정']]);
  data.cards.push({...data.cards[0]});
  assert.equal(registry.S026.run(ctx).rows.length,0);
});
test('S022 동명은 합치지 않으며 묶음 사이 같은 ID 또는 판독 오류도 확인한다',()=>{
  const data=fresh(),ctx={data,f:{},day,uid,narrow:true};
  const rows=()=>registry.S022.run(ctx).rows;
  assert.deepEqual(rows().map(r=>r[0]),['B2','B3']);
  data.evidence.push(...data.evidence.slice(0,2).map(r=>({...r,bundle:'B4',id:'other-'+r.id})));
  assert.equal(rows().filter(r=>String(r[5]).includes('동명')).length,2);
  data.evidence.push({...data.evidence[0],bundle:'B5'});
  assert.equal(rows().filter(r=>String(r[5]).includes('번호')).length,2);
  assert.equal(registry.S022.run(ctx).change,undefined);
});
