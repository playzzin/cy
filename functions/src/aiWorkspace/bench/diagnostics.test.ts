import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {diagnostics} from './diagnostics';
const day='2027-01-12',uid='cy-agent-demo-dev';
test('S095 같은 작업 안에서도 다음 실패 뒤 재시도·지연을 앞선 실패에 중복 연결하지 않는다',()=>{
  const t=diagnostics.S095,data=t.init(day,uid);
  data.incidents.push({...data.incidents[3],id:'up4',at:'2027-01-11 11:34'},
    {id:'re2',type:'재시도',op:'B',at:'2027-01-11 11:36'});
  const params={day,uid,data,narrow:false,f:{}};
  const rows=t.run(params).rows;
  assert.equal(rows.find(r=>r[0]==='up2')![2],'');
  assert.equal(rows.find(r=>r[0]==='up2')![3],'없음');
  assert.match(String(rows.find(r=>r[0]==='up4')![3]),/re2/);
  assert.match(String(rows.find(r=>r[0]==='up4')![2]),/sync2/);
  const exact=t.run({...params,narrow:true}).rows;
  assert.deepEqual(exact.map(row=>row[0]),['up1']);
  assert.equal(exact[0][7],'공통 원인 미확인');
});
test('S097 판본 권한과 관계 근거가 명확할 때만 직접 연결로 표시한다',()=>{
  const t=diagnostics.S097,data=t.init(day,uid);
  const params={day,uid,data,narrow:true,f:{source:'V3',node:'일보'}};
  assert.deepEqual(t.run(params).rows.map(r=>r[4]),['e1','e2']);
  data.edges[2].key=' ';
  assert.deepEqual(t.run(params).rows.map(r=>r[4]),['e1','e2']);
  data.edges.push({...data.edges[0],id:'e5',key:'other'});
  assert.deepEqual(t.run(params).rows.map(r=>r[4]),['e2']);
  data.designs[0].allowed=0;
  assert.equal(t.run(params).rows.length,0);
});
test('S095 공백 작업·잘못된 시간은 제외하고 같은 분의 초 단위 증거를 연결한다',()=>{
  const t=diagnostics.S095,data=t.init(day,uid);
  const pair=(op:string,at:string)=>['업로드 실패','동기화 지연'].map((type,n)=>({
    id:op+'-x'+n,op,at:day+' '+at+':'+(n?'20':'10'),type
  }));
  data.incidents.push(...pair('   ','10:00'),...pair('D','10:01'),...pair('E','26:00'));
  const result=t.run({day,uid,data,narrow:true,f:{}});
  assert.deepEqual(result.rows.map(row=>row[0]),['up1','D-x0']);
  assert.equal(result.rows[1][4],'같은 분 발생');
  assert.match(result.note,/확인 필요 4건/);
});
