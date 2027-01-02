import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {buildResult} from './domain';
import {fixturePlan,fixtureReports,fixtureCatalog} from './fixtures';
import {generateWorkspaceExcel,generateWorkspacePdf,verifyWorkspaceExcel,verifyWorkspacePdf} from './artifacts';
import {compareFreshResult,requireCompleteReport} from './delivery';

const plan=fixturePlan();
plan.report.format='both';
const result=buildResult('fixture-delivery',plan,fixtureReports(),fixtureCatalog());
test('delivery compares row details and period, disregards only volatile response metadata',()=>{
  const same=buildResult('second',plan,fixtureReports(),fixtureCatalog());
  compareFreshResult(result,same);
  assert.throws(()=>compareFreshResult(result,undefined),/기준/);
  for(const changed of [
    {...same,version:'old'}, {...same,totals:{...same.totals,amount:0}},
    {...same,details:same.details.map(d=>({...d,workerTeamName:'other'}))},
    {...same,plan:{...same.plan,groupBy:'date' as const}}
  ])assert.throws(()=>compareFreshResult(result,changed),/원본/);
  assert.throws(()=>requireCompleteReport({...same,completeness:'partial'}),/일부/);
  assert.throws(()=>requireCompleteReport({...same,rows:[]}),/자료가 없어/);
});
test('checked exports re-read XLSX cells and PDF result ID and totals',async()=>{
  const xlsx=await generateWorkspaceExcel(result,true);
  await assert.rejects(verifyWorkspaceExcel(xlsx,[{name:'요약',rows:[['단가',0]]}]),/재검사/);
  const pdf=await generateWorkspacePdf(result);
  await verifyWorkspacePdf(pdf,result);
  await assert.rejects(verifyWorkspacePdf(pdf,{...result,id:'different'}),/확인/);
  await assert.rejects(verifyWorkspacePdf(pdf,{...result,totals:{...result.totals,amount:3}}),/확인/);
});
