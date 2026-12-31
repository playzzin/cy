import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { cardRows,lodgingRows } from './billing';
import { dateOf,monthOf,key,numberOf } from './common';
import { reportCheck,payrollRows,wageComparison } from './payroll';
import { previewDispatch } from './schedule';
import { materialInput } from './material';

test('date, amount and nested path validation never silently repairs an invalid source',()=>{
  assert.throws(()=>dateOf('2026-02-29'));
  assert.throws(()=>monthOf('2026-13'));
  assert.throws(()=>key('a/b'));
  assert.equal(numberOf(''),null);
  assert.equal(numberOf('0'),0);
});
test('billing change only targets draft items for the same room, team and interval',()=>{
  const month='2026-12';
  const bill={id:'doc',teamId:'t1',yearMonth:month,status:'DRAFT',issuedToType:'team'};
  const line={id:'r1',sourceType:'utility_ledger',amount:500,sourceAccommodationId:'a',billingDocumentId:'doc'};
  const args={room:'a',oldTeam:'t1',newTeam:'t2',newTeamName:'new',effective:month+'-15',startMonth:'2026-11',endMonth:month};
  const result=lodgingRows([bill,{...bill,id:'locked',status:'PAID'}],[line,
    {...line,id:'r2',usageDate:month+'-14'},{...line,id:'r3',usageDate:month+'-15'},
    {...line,id:'r4',billingDocumentId:'locked'},{...line,id:'r5',sourceAccommodationId:'b'},
    {...line,id:'r6',status:'cancelled'}],new Set(),args,'9999-12-31','가상');
  assert.deepEqual(result.metrics.map(m=>m[1]),['1건 · 500원','2건 · 1,000원','1건 · 500원']);
  assert.equal(lodgingRows([bill],[{...line,usageDate:month+'-16'}],new Set([month+'|t2']),args,'9999-12-31','가상').metrics[0][1],'0건 · 0원');
});
test('card cancellation requires a unique match, ignores void bills, omits raw identifiers',()=>{
  const record={id:'purchase',date:'2026-11-12',amount:900,approvalNumber:'hidden',cardNumber:'private'};
  const result=cardRows([record,{...record,id:'other'},{...record,id:'void',amount:-900}],
    [{id:'gone',status:'CANCELLED',totalAmount:50}],'가상');
  assert.deepEqual(result.metrics.map(m=>m[1]),['900원','0원','900원','0건']);
  assert.ok(result.rows.some(r=>r.includes('원승인 확인 필요')));
  assert.doesNotMatch(JSON.stringify(result),/private|hidden/);
});
test('trade ID, quantity, direction and price validated at boundary',()=>{
  const trade={direction:'inbound',tradeId:'qa-1',date:'2026-12-31',quantity:'1',price:100,product:'p',site:'s'};
  assert.equal(materialInput(trade).quantity,1);
  for (const invalid of [{quantity:-1},{quantity:'1.1'},{tradeId:'x/y/z'},{direction:'write'},{price:''}]) {
    assert.throws(()=>materialInput({...trade,...invalid}));
  }
});
test('support preview preserves the same team assigned at another site and catches ambiguous IDs',()=>{
  const a={id:'a',siteId:'s',supportTeamIds:['helper']};
  const boards=[{id:'board',date:'2026-11-01',assignments:[a,{...a,id:'b'},{...a,id:'c',siteId:'s2'}]}];
  const team={id:'helper',name:'가상'},data={change:'remove',site:'s'};
  assert.deepEqual(previewDispatch(boards,data,team).metrics.map(m=>m[1]),['0건','1건','2건']);
  assert.deepEqual(previewDispatch(boards,{...data,assignment:'a'},team).metrics.map(m=>m[1]),['1건','2건','0건']);
  assert.deepEqual(boards[0].assignments[0].supportTeamIds,['helper']);
});
test('worker ID takes precedence over renamed and same-name workers, explicit overrides win',()=>{
  const month='2026-11',team={id:'t',name:'가상'},w={id:'w',legacyId:'old',name:'new',retirementDate:'2026-11-07'};
  const data={workerId:'old',workerName:'before',manualInput:{allocationMode:'corporate'},grossAmount:5000};
  const rows=payrollRows([{id:'r',yearMonth:month,runStatus:'confirmed',teamId:'t',rows:[data,{...data,workerName:'new',workerId:'unrelated'}]}],w,month);
  const p={id:'m',teamId:'t',amount:0,isManualTaxOverride:true};
  assert.equal(rows.length,1);
  assert.equal(reportCheck(w,month,rows,[],'all',team).metrics[1][1],'5,000원');
  assert.equal(reportCheck(w,month,rows,[p],'all',team).metrics[0][1],'미신고');
  assert.throws(()=>reportCheck(w,month,rows,[p,p],'all',team));
  assert.equal(reportCheck(w,'2026-12',[],[],'all',team).metrics[0][1],'퇴사');
  assert.equal(wageComparison(w,month,rows,team).metrics[2][1],'자료 없음');
});
