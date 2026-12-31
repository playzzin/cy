import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {append,expectedOf,Memo,targetOf} from './model';

const present=(memo:string):Memo=>({status:'present',revision:'70:1000',memo});
test('선택한 가상 팀 경로만 허용한다',()=>{
  for(const teamKey of ['SM-T1/workers/one','unresolved:team','SM-T4','SM-T1/..','__proto__',null])
    assert.throws(()=>targetOf({month:'2026-12',teamKey}));
  for(const month of ['2026-00','2026-13','2027-02',{},'12'])assert.throws(()=>targetOf({month,teamKey:'SM-T1'}));
  assert.deepEqual(targetOf({month:'2026-11',teamKey:'SM-T1'}),{month:'2026-11',teamKey:'SM-T1'});
});
test('없음과 빈 문서의 구별 및 기준 버전 검증',()=>{
  for(const b of [null,[],{status:'missing',memo:'hello'},{status:'empty'},present(' '),{...present('메모'),revision:'x'},
    {...present('메모'),workerId:'id'},{status:'invalid'}])assert.throws(()=>expectedOf(b));
  for(const b of [present('메모'),{status:'empty',revision:'70:0'},{status:'missing'}])assert.deepEqual(expectedOf(b),b);
});
test('원문과 들여쓰기를 보존하고 추가안 앞에 필요한 줄바꿈만 넣는다',()=>{
  for(const b of [{status:'missing'},{status:'empty',revision:'70:10'}] as Memo[])assert.equal(append(b,'새 문구'),'새 문구');
  assert.equal(append(present('  원문  '),'  새 문구\r\n  두 번째 줄 '),'  원문  \n새 문구\n  두 번째 줄');
  assert.equal(append(present('그대로\r\n'),'추가'),'그대로\r\n추가');
  assert.equal(append(present('내역 확인 요망'),'내역 확인'),'내역 확인 요망\n내역 확인');
});
test('줄 단위 중복, 공백, 제어 문자와 합산 길이 초과를 거부한다',()=>{
  for(const a of ['앞','중간','앞\n중간',' 앞 \r\n 중간 ','\n\t','ab\0',{},null])
    assert.throws(()=>append(present('앞\n 중간 \n끝'),a));
  assert.equal(append(present('가'.repeat(2998)),'끝').length,3000);
  assert.throws(()=>append(present('가'.repeat(2999)),'끝'));
});
