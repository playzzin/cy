import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {checkDailyAnalysis,isLabAttendance} from './attendanceLedger';
import {fixturePlan,fixtureCatalog,fixtureReports} from './fixtures';
import {analyzeReports} from './domain';

test('shared emulator excludes payroll exercises and preserves confirmed site rows',()=>{
  const row={status:'confirmed',companyId:'home'};
  assert.equal(isLabAttendance('r1',row),true);
  assert.equal(isLabAttendance('r1',{...row,practice:'payrollClose-v1'}),false);
  assert.equal(isLabAttendance('r1',{...row,companyId:'other'}),false);
  assert.equal(isLabAttendance('r1',{...row,status:'draft'}),false);
});
test('daily labor changes only the selected site and grouping then retains them for export',()=>{
  const plan={...fixturePlan(),comparison:null};
  const q='지난달 현장별 공수와 일보 산출액';
  assert.throws(()=>checkDailyAnalysis(q,plan,undefined,false));
  assert.throws(()=>checkDailyAnalysis(q,{...plan,report:{...plan.report,includeAmount:false}},undefined,true));
  const first=checkDailyAnalysis(q,plan,undefined,true);
  const follow='그중 A현장만 작업자 소속팀 기준으로 나눠줘';
  assert.throws(()=>checkDailyAnalysis(follow,first,first,true));
  const team=checkDailyAnalysis(follow,{...first,groupBy:'workerTeam',filters:[{entity:'site',name:'A현장',id:'s1'}]},first,true);
  assert.throws(()=>checkDailyAnalysis('보고용 PDF와 팀별 시트 엑셀',{...team,filters:[]},team,true));
  const final=checkDailyAnalysis('보고용 PDF와 팀별 시트 엑셀',{...team,operation:'export'},team,true);
  assert.equal(final.report.splitByGroup,true);
  const rows=analyzeReports(team,fixtureReports(),fixtureCatalog());
  assert.equal(rows.rows.length,2);
  assert.equal(rows.totals.amount,320000);
  assert.equal(rows.totals.manDay,1.5);
});
