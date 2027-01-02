import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {parseRange,identityGuard,lastWeek,accepts,checkCoverage,scopeLabel,ensureRange} from './range';
const now=Date.parse('2027-01-05T02:00:00+09:00');
test('같은 이름의 다른 ID는 차단하고 원본에서 선택한 ID만 포함',()=>{
  const allowed=identityGuard(['1팀','3팀']);
  assert.ok(allowed('1팀','t1')&&allowed('1팀','t1'));
  assert.throws(()=>allowed('1팀','t9'),/직접 선택/);
  const site=identityGuard([], [{id:'aa',label:'A현장'}]);
  assert.ok(site('A현장','aa'));
  assert.equal(site('A현장','cc'),false);
});
const base={filter:{team:'',site:'',month:'2026-12'}};
test('여러 팀을 연속으로 선택·제외해도 마지막 대상이 사라지면 중단',()=>{
 const m=parseRange('그중 1팀이랑 3팀만',now,base);
 assert.deepEqual(m.range.teams,['1팀','3팀']);
 assert.equal(accepts(m.range,'2팀'),false);
 const s=parseRange('3팀은 빼줘',now,{...base,range:m.range});
 assert.equal(s.local.team,'1팀');
 assert.throws(()=>parseRange('1팀 제외',now,{filter:{...base.filter,team:'1팀'}}));
 const n=parseRange('2팀은 빼고 보여줘',now,base);
 assert.equal(accepts(n.range,'2팀'),false);
 assert.equal(accepts(n.range,'3팀'),true);
 assert.match(scopeLabel({...base,range:n.range}),/2팀 제외/);
 assert.throws(()=>parseRange('2팀3팀',now,base));
});
test('일요일·월요일과 연말 경계에서 지난주와 현장 조건을 합성',()=>{
 assert.deepEqual(lastWeek(now),{from:'2026-12-28',to:'2027-01-03'});
 assert.deepEqual(lastWeek(Date.parse('2027-01-03T23:59:59+09:00')),{from:'2026-12-21',to:'2026-12-27'});
 const {range}=parseRange('지난주 A현장과 B현장만 1팀,3팀',now);
 assert.deepEqual(range.sites,['A현장','B현장']);
 assert.equal(accepts(range,'1팀','B현장'),true);
 assert.equal(accepts(range,'1팀','C현장'),false);
 assert.throws(()=>checkCoverage(range,new Set(['1팀']),new Set(range.sites)));
 assert.throws(()=>ensureRange(range,['room']));
 assert.throws(()=>parseRange('지난달 지난주 1팀',now));
 assert.throws(()=>parseRange('2팀 또는 3팀',now));
});
