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
test('S077 S080 한 구역의 상충 자료·다른 판본·중복 ID는 확인된 반영 목록에서 제외한다',()=>{
  const data=records.S077.init(day,uid);
  const approved=()=>records.S080.run({...ctx,data,narrow:true});
  assert.deepEqual(approved().rows.map(row=>row[0]),['CR1']);
  const copy={...data.sections[2],id:'B1x',value:'다른 출입구'};
  data.sections.push(copy);
  assert.equal(approved().rows.length,0);
  assert.equal(records.S077.run({...ctx,data,narrow:true}).rows.length,0);
  data.sections.pop();
  data.sections.push({...copy,rev:'V0'});
  assert.equal(approved().rows.length,1);
  data.sections.push({...copy,id:'B1',rev:'V0'});
  assert.equal(approved().rows.length,0);
});
test('S078 원본 누락과 중복은 수동 분류만으로 기록할 수 없다',()=>{
  const t=records.S078,data=t.init(day,uid);
  const review=()=>t.run({...ctx,data,narrow:true,f:{phase_P3:'조립'}});
  assert(review().change);
  data.photos.push({...data.photos[2]});
  assert(!review().change);
  data.photos.pop();
  data.photos[2].origin='';
  assert(!review().change);
});
test('S086 S088 같은 사진 또는 문구 판본의 승인 충돌은 순서에 관계없이 보류한다',()=>{
  for(const kind of ['assets','copy'])for(const first of [true,false]){
    const data=records.S086.init(day,uid);
    const conflict={...data[kind][0],approved:0};
    if(first)data[kind].unshift(conflict);else data[kind].push(conflict);
    const drafts=records.S086.run({...ctx,data,narrow:true});
    if(kind==='assets')assert.equal(drafts.rows.length,0);
    const check=records.S088.run({...ctx,data});
    assert(!check.rows.some(row=>row[4]==='검토 가능'));
    if(kind==='copy')assert(!records.S088.run({...ctx,data,narrow:true}).rows.length);
  }
});
