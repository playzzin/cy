import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {fixturePlan,fixtureReports} from '../fixtures';
import {saveAnalysis} from '../savedAnalyses';
import {workerDays,supportSides,savedList,usageWeek,roleMenu} from './inquiry';

test('개인 공수는 동명 선택 뒤 같은 날짜의 원장만 분리한다',()=>{
  const [a]=fixtureReports(),docs=[a,{...a,id:'r3'},{...a,id:'r4',date:'2026-08-11'}];
  assert.equal(workerDays(docs,'',false).choices?.length,2);
  assert.equal(workerDays(docs,'w1',false).rows.length,3);
  assert.equal(workerDays(docs,'w2',true).rows.length,2);
  assert.throws(()=>workerDays(docs,'w3',true));
});
test('방향별 금액은 서로 분리하고 일자별 공수는 한쪽 누락·차이·일치를 구분한다',()=>{
  const x={date:'2026-12-01',site:'s1',teamName:'1팀',target:'2팀',manDay:1,billingAmount:200000,expense:9000};
  const y={...x,date:'2026-12-02'},z={...x,date:'2026-12-03'};
  assert.deepEqual(supportSides([x],[y],false,'1팀',false).rows.map(r=>r[6]),[209000,0]);
  assert.deepEqual(supportSides([x,y,z],[{...x,manDay:0.5},y],true,'',true).rows.map(r=>r[7]),['차이','온 곳 누락']);
  assert.equal(supportSides([],[x],true,'',false).rows[0][7],'간 곳 누락');
});
test('저장한 월과 분석 대상 월을 분리한다. 마지막 조건 보기로 원장을 실행하지 않는다',()=>{
  const p={...fixturePlan(),comparison:null};
  let items=saveAnalysis([],{period:'fixed',name:'8월 조건'},p,new Date('2026-12-05'));
  items=saveAnalysis(items,{period:'fixed',name:'다른 8월 조건'},p,new Date('2026-12-06'));
  items=saveAnalysis(items,{period:'fixed',name:'1월에 저장한 조건'},p,new Date('2026-12-31T15:20:00Z'));
  const data={version:1,items};
  assert.equal(savedList(data,'2026-12',false,false).rows.length,2);
  const latest=savedList(data,'2026-12',true,false);
  assert.equal(latest.rows[0][1],'다른 8월 조건');
  assert.equal(latest.choices?.length,0);
  assert.equal(savedList(data,'2026-12',false,true).choices?.length,3);
});
test('같은 이름·시각의 양식도 노출 항목으로 구분하고 월 변경 불가 기간은 선택지에서 제외한다',()=>{
  const p={...fixturePlan(),comparison:null},meta={name:'월별 보고',period:'fixed'},date=new Date('2026-12-01');
  const full={...p,report:{...p.report,format:'both' as const,splitByGroup:true}};
  let items=saveAnalysis([],meta,full,date);
  items=saveAnalysis(items,meta,{...full,report:{...full.report,includeAmount:false,includeDetails:false}},date);
  items=saveAnalysis(items,meta,{...p,range:{...p.range,endDate:'2026-08-09'}},date);
  const sheet=savedList({version:1,items},'2027-01',false,true);
  assert.equal(sheet.rows.length,3);
  assert.match(String(sheet.rows.find(r=>String(r[3]).endsWith('08-09'))?.at(-1)),/월 전환 불가/);
  assert.deepEqual(sheet.choices!.map(c=>c.value).sort(),items.slice(1).map(i=>i.id+'@'+i.revision).sort());
  for(const option of sheet.choices!){
    const saved=items.find(i=>option.value===i.id+'@'+i.revision)!;
    const row=sheet.rows[Number(option.label.split('번')[0])-1];
    assert.equal(row[5],'현장');
    assert.equal(row[7],saved.plan.report.includeAmount?'금액 포함':'금액 제외');
    assert.match(option.label,saved.plan.report.includeDetails?/상세 포함.*금액 포함.*엑셀과 PDF/:/상세 제외.*금액 제외.*엑셀과 PDF/);
  }
});
test('본인 최근 7일 KST 실패 분리와 직책별 표시 메뉴 차이',()=>{
  const now=Date.parse('2027-01-04T10:00:00+09:00'),logs=[0,1,6,7].map(i=>({source:'server',feature:'ai-workspace',createdAt:{toMillis:()=>now-i*86400000},
    status:i===1?'success':'failure',errorCode:'HTTP_429'}));
  assert.deepEqual(usageWeek(logs,now,true).rows,[['HTTP_429',2]]);
  const menu={admin:{positionConfig:[{id:'l',name:'팀장'},{id:'m',name:'매니저'}]},
    pos_l:{menu:[{path:'/x'},{path:'/y'},{path:'/z',hidden:true}]},pos_m:{menu:[{path:'/x'}]}};
  assert.equal(roleMenu(menu,false).rows.length,2);
  assert.deepEqual(roleMenu(menu,true).rows,[['/y','/y','팀장']]);
});
