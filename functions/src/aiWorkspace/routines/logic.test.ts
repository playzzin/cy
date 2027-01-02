import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {conditions,describeRows,koreaDay,nextTime,parseRoutine,previousWeek,readBoard} from './logic';
import {evaluateDaily} from './evaluation';

const teams=[{id:'one',name:'1팀'},{id:'two',name:'2팀'}];
test('고정 요청 100개와 확인·기간·원장 평가 26개가 동일한 처리 함수로 통과한다',()=>{
  const r=evaluateDaily();
  assert.equal(r.total,126);
  assert.equal(r.score,100);
  assert.deepEqual(r.rows.filter(x=>!x.pass),[]);
  assert.ok(r.p95>=r.median);
});
test('한국 시각 기준 월말과 주말은 달력에 맞추고 이전 주 날짜를 다시 계산한다',()=>{
  const c=conditions({trigger:'weekday',teamId:'all',time:'08:00',draft:true},teams);
  const next=nextTime(c,Date.parse('2026-12-25T08:00:00+09:00'));
  assert.equal(new Date(next).toISOString(),'2026-12-27T23:00:00.000Z');
  assert.equal(koreaDay(next,-1),'2026-12-27');
  assert.equal(previousWeek('2027-01-01'),'2026-12-25');
  assert.equal(koreaDay(nextTime({...c,trigger:'monthEnd'},Date.parse('2026-12-31T07:59:59+09:00'))),'2026-12-31');
  assert.equal(koreaDay(nextTime({...c,trigger:'monthEnd'},Date.parse('2026-12-31T08:00:00+09:00'))),'2027-01-31');
});
test('명령은 날짜·팀을 추측하지 않으며 다른 동작과 추가 필드를 거절한다',()=>{
  const c={trigger:'weekday',teamId:'one',time:'08:00',draft:true};
  const q='평일 오전 8시에 1팀 어제 미제출 일보 안내문 준비해 줘';
  assert.deepEqual(parseRoutine(q,teams).value,c);
  assert.ok(parseRoutine(q,[...teams,{id:'duplicate',name:'1팀'}]).question);
  for(const input of [q+' 삭제',q+' 발송',q.replace('1팀','11팀'),q.replace('8시','13시'),q.replace('어제','내일')])
    assert.ok(parseRoutine(input,teams).question);
  for(const change of [{trigger:'every'},{teamId:'other'},{time:'24:00'},{time:'9:00'},{draft:1},{send:true},{trigger:'once'}])
    assert.throws(()=>conditions({...c,...change},teams));
});
test('동명 팀과 현장을 ID로 대조하고 취소된 일보는 제외한다',()=>{
  assert.equal(readBoard('invalid'),null);
  assert.deepEqual(readBoard('[]'),[]);
  const row={teamId:'one',siteId:'s1',siteName:'같은 이름'};
  const r=describeRows([row,{...row,siteId:'s2'},{...row,teamId:'two'},{...row,offDuty:true},row],
    [{...row,teamId:'two',responsibleTeamId:'one'},{...row,siteId:'s2',status:'cancelled'}],
    [...teams,{id:'other',name:'1팀'}],'home','one');
  assert.deepEqual([r.received,r.checked,r.count,r.excluded.off,r.excluded.duplicate],[1,2,1,1,1]);
  assert.equal(r.missing[0].sites[0].id,'s2');
});
