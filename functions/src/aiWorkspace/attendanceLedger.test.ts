import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {checkDailyAnalysis,isLabAttendance} from './attendanceLedger';
import {fixturePlan,fixtureCatalog,fixtureReports} from './fixtures';
import {analyzeReports,resolveFilters} from './domain';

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
  const team=resolveFilters(checkDailyAnalysis(follow,{...first,groupBy:'workerTeam',filters:[{entity:'site',name:'A현장',id:'s1'}]},first,true),fixtureCatalog(),true).plan;
  assert.throws(()=>checkDailyAnalysis('보고용 PDF와 팀별 시트 엑셀',{...team,filters:[]},team,true));
  const final=checkDailyAnalysis('보고용 PDF와 팀별 시트 엑셀',{...team,operation:'export'},team,true);
  assert.equal(final.report.splitByGroup,true);
  const rows=analyzeReports(team,fixtureReports(),fixtureCatalog());
  assert.equal(rows.rows.length,2);
  assert.equal(rows.totals.amount,320000);
  assert.equal(rows.totals.manDay,1.5);
});
test('한글 현장명 누락, 임의 소속팀 추가, 동명 자동 선택을 원장 실행 전에 차단한다',()=>{
  const first={...fixturePlan(),comparison:null},catalog=fixtureCatalog(),reports=fixtureReports();
  catalog.site[0].name=reports[0].siteName='안산현장';
  reports[1].date='2026-08-12';
  const query='그중 안산현장만 작업자 소속팀 기준으로 나눠줘';
  const team:typeof first={...first,groupBy:'workerTeam'};
  const site={entity:'site' as const,id:'s1',name:'안산현장'};
  assert.throws(()=>checkDailyAnalysis(query,team,first,true));
  assert.throws(()=>checkDailyAnalysis(query,{...team,filters:[site,{entity:'team',id:'t1',name:'1팀'}]},first,true));
  for(const exclusion of ['안산현장을 제외하고','안산현장은 빼고','안산현장 빼고','안산현장 말구']){
    for(const filters of [[site],[]])assert.throws(()=>checkDailyAnalysis('그중 '+exclusion+' 작업자 소속팀 기준으로 나눠줘',{...team,filters},first,true));
  }
  assert.equal(checkDailyAnalysis('그중 안산현장만 작업자 소속팀 기준으로 금액 제외',{...team,filters:[site],report:{...team.report,includeAmount:false}},first,true).report.includeAmount,false);
  const bound=checkDailyAnalysis(query,{...team,filters:[site]},first,true);
  const result=analyzeReports(resolveFilters(bound,catalog,true).plan,reports,catalog);
  assert.equal(result.totals.manDay,1.5);assert.equal(result.totals.amount,320000);
  catalog.site.push({id:'s3',name:'안산현장'});
  assert.equal(resolveFilters(bound,catalog,true).choices.length,2);
});
