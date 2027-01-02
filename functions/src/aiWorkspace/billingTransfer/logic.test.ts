import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
import {catalog,clean,Context,monthOf,parseRequest,shift,validDate} from './model';
import {planAsset} from './logic';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-billing-transfer'});
const {fixture}:typeof import('./fixtures')=require('./fixtures');
const {validFeatures}=require('../positionPolicy');
const ctx:Context={teams:[1,2,3].map(n=>({id:'BT-T'+n,name:n+'팀'})),closed:new Set()};
const base={ids:catalog.slice(0,3).map(i=>i.id),from:'BT-T1',to:'BT-T2',day:'2026-12-01'};
const mid={...base,day:'2026-12-15'};
const plan=(n:number,c=base)=>planAsset(fixture(catalog[n]),c,ctx);
test('권한 조합과 클라이언트 필드 검증',()=>{
  const features=['read','lodging','cardCheck','save','billingTransfer'];
  assert(validFeatures(features));
  for(const f of features.slice(0,4))assert(!validFeatures(features.filter(k=>k!==f)));
  for(const patch of [{ids:[]},{ids:['BT-H01','BT-H01']},{ids:['../private']},{to:'BT-T1'},{day:'2026-12-32'},
    {from:'private'},{day:'2027-02-01'},{amount:1},{approved:true}])assert.throws(()=>clean({...base,...patch},ctx));
});
test('업무 요청에서 연도 경계와 선택한 자산만 읽고 모호하면 선택으로 복귀',()=>{
  assert.deepEqual(parseRequest('12월 1일부터 숙소·차량·카드 청구팀을 1팀에서 2팀으로 바꿔줘',ctx),base);
  assert.deepEqual(parseRequest('1월부터 차량과 카드 청구팀을 2팀으로 변경해줘',ctx),
    {ids:['BT-V01','BT-C01'],day:'2027-01-01',to:'BT-T2'});
  assert.deepEqual(parseRequest('2026-12-15부터 숙소 청구팀을 3팀으로 변경',ctx),{ids:['BT-H01'],day:mid.day,to:'BT-T3'});
  for(const q of ['숙소 청구팀을 2팀으로 저장','12월 32일부터 차량 청구팀','1팀에서 1팀으로 카드 청구팀','차량 청구팀 1팀에서 7팀으로','12월부터 1월부터 카드 청구팀','카드를 빼고 청구팀'])assert.throws(()=>parseRequest(q,ctx));
  assert.equal(monthOf('2026-12-01',1),'2027-01');assert.equal(shift('2028-03-01',-1),'2028-02-29');
  assert(!validDate('2027-02-29'));
});
test('12월 1일 세 달 비교, 11월 확정과 다음 예약 보존, 원본 불변',()=>{
  const moves=[885390,600100,46000];
  for(let i=0;i<3;i++){
    const src=fixture(catalog[i]),prior=structuredClone(src);
    const {view:v,next}=planAsset(src,base,ctx);
    assert.deepEqual(src,prior);assert.equal(v.hold,'');
    assert.deepEqual(v.totals.map(t=>t.moved),[0,moves[i],moves[i]]);
    assert.deepEqual(v.totals.map(t=>t.fixed),[i===2?2:3,0,0]);
    assert.equal(next.history[0].endDate,'2026-11-30');assert.equal(next.history[1].endDate,'2027-01-31');
    assert.deepEqual(next.history[2],src.history[1]);assert.deepEqual(next.bills.find(b=>b.yearMonth==='2026-11'),src.bills[1]);
    assert.deepEqual(next.bills.find(b=>b.yearMonth==='2027-02'),src.bills[4]);
  }
});
test('월중 숙소 균등·일수, 차량 일수와 경비일, 카드 승인 당일 포함',()=>{
  const room=plan(0,mid).view,vehicle=plan(1,mid).view,card=plan(2,mid).view;
  const get=(v:typeof room)=>v.entries.filter(i=>i.month==='2026-12').map(i=>i.moved);
  assert.deepEqual(get(room),[415000,11741,18634]);assert.equal(room.totals[1].afterCount,6);
  assert.deepEqual(get(vehicle),[285216,0,50000]);assert.deepEqual(get(card),[0,34000]);
  assert.equal(room.after[0].end,'2026-12-14');assert.equal(room.after[1].start,mid.day);
  assert.equal(room.totals[1].teams.find(t=>t.team==='1팀')?.after,440015);
});
test('모든 12월 경계에서 원 단위 합계와 적용일 전 금액 유지',()=>{
  for(let day=1;day<=31;day++)for(let i=0;i<3;i++){
    const c={...base,day:'2026-12-'+String(day).padStart(2,'0')};
    const {view:v}=plan(i,c);assert.equal(v.hold,'');
    assert(!v.entries.some(l=>l.parts.some(p=>p.team==='2팀'&&p.start<c.day)));
    assert(v.totals.every(t=>t.amount===t.teams.reduce((n,g)=>n+g.after,0)));
    assert.equal(v.totals[0].changed,0);
  }
});
test('다음 해 변경, 사용일 미상, 양쪽 마감과 이미 확정된 청구는 유지',()=>{
  assert.equal(plan(2,{...base,day:'2027-01-01'}).view.totals[2].moved,0);
  assert.match(plan(3).view.hold,/사용일/);
  assert.match(plan(3,{...base,day:'2027-01-01'}).view.hold,/확정/);
  for(const team of [base.from,base.to]){
    const asset=fixture(catalog[0]);
    const {view,next}=planAsset(asset,base,{...ctx,closed:new Set(['2026-12|'+team])});
    assert(view.hold&&view.totals.every(t=>t.moved===0));assert.deepEqual(next,asset);
  }
  assert.match(plan(1,{...base,from:'BT-T3'}).view.hold,/기존/);
});
test('수기·개인·취소 청구, 다른 팀, 다음 예약은 건드리지 않는다',()=>{
  const a=fixture(catalog[2]),b=a.bills[2];
  const copy=(id:string)=>({...b,id,lineItems:b.lineItems.map(l=>({...l,id:id+l.id}))});
  const kept=[{...copy('worker'),issuedToType:'worker'},{...copy('other'),teamId:'BT-T3'},
    {...copy('cancel'),status:'CANCELLED'}, {...copy('manual'),lineItems:copy('manual').lineItems.map(l=>({...l,sourceType:'manual'}))}];
  kept.forEach(b=>b.lineItems.forEach(l=>l.sourceId='kept-'+l.id));
  a.bills.push(...kept);
  const {view,next}=planAsset(a,base,ctx);
  assert.equal(view.totals[1].moved,46000);
  for(const b of kept)assert.deepEqual(next.bills.find(v=>v.id===b.id),b);
  assert.equal(view.totals[1].count,8);
});
test('원장 날짜 불일치, 중복 이력, 잘못된 합계 차단',()=>{
  const a=fixture(catalog[1]);
  a.sources.find(s=>s.id===a.bills[2].lineItems[1].sourceId)!.date='2026-12-19';
  assert.match(planAsset(a,mid,ctx).view.hold,/사용일/);
  a.bills[2].totalAmount++;assert.throws(()=>planAsset(a,base,ctx));
  a.bills[2].totalAmount--;a.bills[2].confirmedAt='2026-12-31';
  assert.match(planAsset(a,base,ctx).view.hold,/확정/);
  const pending=fixture(catalog[0]);
  pending.bills=pending.bills.filter(b=>b.yearMonth!=='2026-12');
  assert.match(planAsset(pending,base,{...ctx,closed:new Set(['2026-12|BT-T2'])}).view.hold,/마감/);
  a.history[1].startDate='2026-10-03';assert.throws(()=>planAsset(a,base,ctx));
});
