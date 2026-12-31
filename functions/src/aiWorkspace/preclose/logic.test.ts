import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {interpret,nextCheck,Settings,validate} from './calendar';
import {compareTeam,Inputs} from './compare';

const teams=[{id:'t1',name:'1팀'},{id:'t2',name:'2팀'}];
const month='2026-09',now=Date.parse('2027-01-01T01:00:00+09:00');
const c:Settings={teamId:'all',mode:'monthly',day:0,time:'08:00',month};
test('한국 기준 말일 전날, 윤년, 익월 1일과 연도 경계, 지나간 시각',()=>{
  const due=(at:string,day=0)=>nextCheck({...c,day},Date.parse(at+'+09:00'));
  assert.deepEqual(due('2028-02-01T00:00'),{month:'2028-02',at:Date.parse('2028-02-28T08:00+09:00'),closing:'2028-02-29'});
  assert.equal(due('2027-02-01T01:00').at,Date.parse('2027-02-27T08:00+09:00'));
  assert.deepEqual(due('2026-12-31T07:59',1),{at:Date.parse('2026-12-31T08:00+09:00'),month:'2026-12',closing:'2027-01-01'});
  assert.equal(due('2026-12-31T08:00',1).month,'2027-01');
  assert.equal(due('2027-01-01T08:00',5).month,'2026-12');
  assert.equal(due('2027-01-05T08:00',5).month,'2027-01');
  assert.equal(due('2027-01-04T07:59',5).at,Date.parse('2027-01-04T08:00+09:00'));
});
test('점검 조건을 구조화하며 대상이 불분명하거나 잘못된 시각은 거절',()=>{
  assert.deepEqual(interpret('매월 익월 5일 마감 전날 오후 2시 30분 1팀 정산 점검',teams,month,now),{...c,day:5,time:'14:30',teamId:'t1'});
  assert.equal(interpret('지난달 정산 마감 전 점검해 줘',teams,month,now).month,'2026-12');
  assert.equal(interpret('9월 정산 마감 전 점검해 줘',teams,month,now).month,'2026-09');
  assert.equal(interpret('2025-11 정산 마감 전 지급 점검해 줘',teams,month,now).month,'2025-11');
  assert.equal(interpret('2026년 9월 정산 차이 있는 팀 찾아줘',teams,month,now).month,month);
  for(const x of [{time:'24:00'},{day:29},{month:'2026-13'},{teamId:'other'},{uid:'a'},{mode:'delete'}])
    assert.throws(()=>validate({...c,...x},teams));
  for(const q of ['1팀 2팀 점검','4팀 정산 확인','11팀 정산','1팀, 4팀 정산','정산 확정해','1월과 2월 정산 점검'])assert.throws(()=>interpret(q,teams,month,now));
});
function sample():Inputs {
  const report={id:'r',date:month+'-10',teamId:'t1',siteId:'s1',siteName:'가상 현장',status:'confirmed',
    workers:[{workerId:'w',manDay:1,teamId:'t1'}]};
  return {month,team:teams[0],doc:{yearMonth:month,teamId:'t1',confirmedAt:null,
    sales:[{siteId:'s1',source:'auto',origin:'daily_report',manDay:1}],purchases:[],deductions:[],
    sourceSnapshot:{version:2,capturedAt:'2026-09-10T00:00:00Z',dailyReports:[{reportId:'r'}],supportDetails:[]}},
    reports:[report],rates:{bulkSupportRate:200000},bills:[],
    payroll:[{runStatus:'confirmed',rows:[{workerId:'w',netAmount:210000,paymentSnapshot:{workerId:'w',month,totalAmount:210000}}]}],
    papers:[{workerId:'w',identity:true,bank:true}]};
}
test('합계가 같아도 현장과 청구 단위로 차이를 잡고 취소분은 제외',()=>{
  const v=sample();assert.equal(compareTeam(v).issues.length,0);
  v.doc!.sales[0].siteId='s2';
  for(const [id,n] of [['a',30],['b',70],['c',100]] as const){
    v.bills.push({origin:'card_billing',row:{id,status:id==='c'?'CANCELLED':'CONFIRMED',lineItems:[{amount:n}],totalAmount:50}});
    if(id!=='c')v.doc!.deductions.push({id:'card_billing:'+month+':'+id,amount:50,origin:'card_billing',source:'auto'});
  }
  const result=compareTeam(v);
  assert.deepEqual(result.issues.map(i=>i.group),['work','work','bill','bill']);
  assert.deepEqual(result.issues.slice(-2).map(i=>i.live),['30원','70원']);
  v.doc!.deductions.push(v.doc!.deductions[0]);
  assert(compareTeam(v).issues.some(i=>i.live==='중복 확인'));
});
test('서류 미확인과 실제 누락 구별, 지급 행 중복과 미확정·금액 검증',()=>{
  const v=sample();
  v.papers=[];v.payroll[0].runStatus='draft';
  assert.deepEqual(compareTeam(v).issues.map(i=>i.label),['지급 행 누락 후보','서류 근거']);
  v.payroll[0].runStatus='paid';v.payroll[0].rows.push(v.payroll[0].rows[0]);
  assert.equal(compareTeam(v).issues[0].label,'지급액 검토');
  v.payroll[0].rows.pop();v.payroll[0].rows[0].netAmount=220000;
  assert.equal(compareTeam(v).issues[0].label,'지급액 검토');
  v.doc!.confirmedAt='2026-09-01T01:00:00Z';
  assert.equal(compareTeam(v).issues[0].group,'source');
});
test('지원단가는 현장 단가 우선, 상세와 노임도 확인하고 근거 없음은 보류',()=>{
  const v=sample(),direction='내부지원온곳';
  v.reports[0].workers[0].teamId='t2';
  v.doc!.sourceSnapshot.supportDetails=[{id:'s',direction,siteId:'s1',counterTeamId:'t2',manDay:1,unitPrice:250000,amount:250000,date:month+'-11'}];
  v.doc!.purchases=[{origin:direction,siteId:'s1',counterTeamId:'t2',amount:250000}];
  assert.equal(compareTeam(v).issues[0].saved,'250,000원');
  v.rates!.supportSiteRates={[direction+'::t1::s1']:250000};
  assert.equal(compareTeam(v).issues.length,0);
  v.doc!.purchases[0].amount=0;assert.equal(compareTeam(v).issues.length,1);
  v.rates=null;assert(compareTeam(v).issues.some(i=>i.live==='단가 미확인'));
});
