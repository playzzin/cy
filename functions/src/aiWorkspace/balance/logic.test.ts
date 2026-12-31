import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {balanceVector,compare,Config,due,Entry,Event,interpret,validate} from './logic';
const now=Date.parse('2026-12-31T23:00:00+09:00');
const c:Config={mode:'once',time:'',base:'2026-10-15',asOf:'2026-11-11',partner:'all'};
const partners=[{id:'BW-01',name:'가상 한빛건설'},{id:'BW-05',name:'가상 한빛건설'}];
const choices={partners,dates:[c.base,'2026-11-04']};
const invoice:Entry={id:'I1',partner:'BW-01',date:'2026-10-03',total:500,paid:0,target:'',advance:false,deleted:false};
const pay={...invoice,id:'P1',total:0,paid:500,target:'I1'};
const event=(before:Entry,after:Entry,at=5):Event=>({before,after,at,entry:before.id,id:'log'+at,valid:true});
const analyze=(rows:Entry[],next:Entry[],events:Event[])=>compare({at:1,rows},{at:10,rows:next},events,c.asOf,partners);
test('입금 취소 및 감액 취소는 잔액이 실제로 남을 때만 완납 재등장 후보',()=>{
  const credit={...pay,id:'C1',total:-700,paid:0};
  for(const ref of [pay,credit]){
    const canceled={...ref,deleted:true};
    const result=analyze([invoice,ref],[invoice,canceled],[event(ref,canceled)]);
    assert.deepEqual([result.oldTotal,result.liveTotal,result.returned],[0,500,1]);
    assert.deepEqual(result.findings[0].causes,[ref===pay?'cancel':'credit']);
  }
  const small={...credit,total:-600};
  assert.equal(analyze([invoice,credit],[invoice,small],[event(credit,small)]).returned,0);
});
test('입금은 마이너스 계산서보다 우선하며 실제 적용된 감액만 집계',()=>{
  const credit={...pay,id:'C1',total:-350,paid:0},newCredit={...credit,total:-50},partial={...pay,paid:300};
  const result=analyze([invoice,partial,credit],[invoice,partial,newCredit],[event(credit,newCredit)]);
  assert.equal(result.findings[0].before?.credit,200);assert.equal(result.liveTotal,150);
  const over={...pay,paid:900};
  assert.equal(analyze([invoice,over],[invoice,over],[]).unchanged,1);
});
test('잔액 이동은 합계가 같아도 계산서별로 구분하고 같은 이름을 합치지 않음',()=>{
  const other={...invoice,id:'I2'},after={...pay,target:'I2'};
  const a=[invoice,other,pay],b=[invoice,other,after];
  const r=analyze(a,b,[event(pay,after)]);
  assert.equal(r.oldTotal,r.liveTotal);assert.equal(r.returned,1);assert.equal(r.findings[1].status,'cleared');
  assert.notDeepEqual(balanceVector(a,c.asOf),balanceVector(b,c.asOf));
  const foreign={...after,partner:'BW-05'};
  assert.equal(analyze(a,[invoice,other,foreign],[event(pay,foreign)]).returned,0);
});
test('수정 이력의 순서와 양 끝을 모두 확인하고 누락·중복 시 정정 보류',()=>{
  const smaller={...pay,paid:450},final={...pay,paid:300};
  const run=(logs:Event[])=>analyze([invoice,pay],[invoice,final],logs);
  const first=event(pay,smaller),second=event(smaller,final,7);
  assert.equal(run([second,first]).returned,1);
  for(const logs of [[],[first],[second],[first,{...second,at:5}],[{...first,valid:false},second],
    [first,{...second,at:15}],[first,{...second,before:pay}]]){
    const result=run(logs);assert.equal(result.held,1);assert.equal(result.returned,0);assert.equal(result.liveTotal,0);
  }
});
test('양쪽에 같은 거래일 기준 적용, 연결 근거나 원본 확인이 필요한 항목 분리',()=>{
  for(const bad of [{...pay,advance:true},{...pay,target:''},{...pay,target:'missing'}]){
    assert.equal(analyze([invoice,pay],[invoice,bad],[event(pay,bad)]).held,1);
  }
  const future={...pay,date:'2026-11-12'};
  assert.equal(analyze([invoice,future],[invoice,future],[]).liveTotal,500);
  const result=analyze([invoice,pay],[],[]);
  assert.equal(result.held,1);assert.equal(result.findings[0].after,null);
});
test('새 매출, 사라진 행 및 신규 완납은 미수 재등장으로 분류하지 않음',()=>{
  const created={...event(invoice,invoice),before:null};
  assert.equal(analyze([],[invoice],[created]).findings[0].status,'created');
  assert.equal(analyze([invoice],[invoice,pay],[{...event(pay,pay),before:null}]).findings[0].status,'cleared');
  assert.equal(analyze([],[],[]).available,false);
});
test('한글 날짜와 거래처 ID 파싱 및 권한 외 명령 거절',()=>{
  assert.deepEqual(interpret('2026년 10월 15일 대비 11월 11일 기준 미수금의 원인',choices,now),c);
  assert.deepEqual(interpret('BW-05 미수금 잔액이 바뀔 때 알려줘',choices,now),{...c,mode:'changed',partner:'BW-05'});
  assert.deepEqual(interpret('매일 오후 3시 20분 완납 재등장 점검',choices,now),{...c,mode:'daily',time:'15:20'});
  for(const q of ['가상 한빛건설 완납 재등장','미수금 연결해 줘','다원 미수금','미수금 발송','2026-11-31 미수금','원장','BW-010 미수금','미수금 매일 월말 변경 시']){
    assert.throws(()=>interpret(q,choices,now));
  }
  for(const x of [{asOf:'2027-01-01'},{partner:'BW-X'},{tenant:'dawon'},{base:'2025-01-01'},{asOf:'2026-10-14'},{mode:'changed',time:'10:00'}])
    assert.throws(()=>validate({...c,...x},choices,now));
});
test('다음 실행 시각은 한국시간 연말·월말·다음 분 경계 적용',()=>{
  assert.equal(due({...c,mode:'monthEnd',time:'08:00'},now),Date.parse('2027-01-31T08:00:00+09:00'));
  assert.equal(due({...c,mode:'daily',time:'08:00'},now),Date.parse('2027-01-01T08:00:00+09:00'));
  assert.equal(due({...c,mode:'changed'},now),now+60000);
});
