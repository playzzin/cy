import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as admin from 'firebase-admin';
import {validFeatures} from './positionPolicy';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-personal'});
const {countRequests,countChecklist}:typeof import('./personalQueue')=require('./personalQueue');

test('개인 업무와 현재 화면 점검은 전체 업무 접근 권한이 별도로 있어야 한다',()=>{
  for(const key of ['myRequests','myChecklist','screenCheck','menuActions']){
    assert(!validFeatures(['read',key]));
    assert(validFeatures(['read','workHub',key]));
  }
});
test('마감은 처리 중인 요청 기준, 완료는 검토 대기, 알 수 없는 상태를 제외해 합계를 대조한다',()=>{
  const rows=['요청','재요청','진행중','완료','검토','알 수 없음'].map((status,i)=>({
    status,priority:'긴급',dueDate:['2026-12-31','2027-01-01','2027-02-30'][i%3],description:'원문'
  }));
  assert.deepEqual(countRequests(rows,'2027-01-01'),{total:6,active:3,review:1,done:1,unknown:1,overdue:1,today:1,undated:1,urgent:3});
});
test('메모 미체크·완료·형식 불명을 분리하고 항목 원문은 집계에 넣지 않는다',()=>{
  const row={type:'checklist',priority:'high',checklistItems:[{isChecked:false,text:'원문'},{isChecked:true},null,{}]};
  assert.deepEqual(countChecklist([row,{type:'text'},{type:'checklist'}]),
    {total:2,open:1,important:1,items:4,pending:1,checked:1,unknown:2,malformed:1});
});
