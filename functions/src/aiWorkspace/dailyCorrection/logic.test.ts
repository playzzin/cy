import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
import type {Report} from './logic';

if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-daily-correction'});
const {buildEdit,categories,cleanEdits,interpret,validDay}:typeof import('./logic')=require('./logic');
const {validFeatures}=require('../positionPolicy');
const report:Report={id:'DC-R01',date:'2026-12-15',team:'1팀',site:'새빛현장',blocked:'',version:'v',amount:460000,days:2.5,
  rows:['가상 다온','가상 다온','가상 누리'].map((name,index)=>({name,index,workerId:'w'+index,team:'1팀',
    manDay:index===2?0.5:1,unitPrice:[200000,180000,160000][index]}))};
const e={index:0,workerId:'w0',manDay:1.5};
const others={...report,id:'DC-R02',date:'2026-12-16',site:'해솔현장'};
test('일보 수정 가능 여부만 가진 직책과 별도로 저장 권한이 필요하다',()=>{
  const keys=['read','save','dailyEdit','dailyCorrection'];
  assert(validFeatures(keys));
  keys.slice(0,3).forEach(k=>assert(!validFeatures(keys.filter(f=>f!==k))));
});
test('이름이 같아도 작업자 번호와 순서가 일치하는 행의 공수만 편집기로 넘긴다',()=>{
  const changes=cleanEdits([e],report.rows);
  assert.equal(changes[0].difference,100000);
  assert.deepEqual(buildEdit(report,changes,'stamp'),{id:report.id,version:'stamp',
    rows:[{index:0,values:{manDay:1.5}},{index:1},{index:2}]});
  assert.deepEqual(categories(report.rows,changes,false),['total','identity','fraction']);
});
test('빈 값과 유효한 0, 복수 행 감소, 주입된 필드와 단가 구분',()=>{
  assert(validDay(0)&&validDay(0.25)&&validDay(1.01)&&validDay(24));
  for(const v of [null,'','0',-1,true,24.1,0.123,NaN,Infinity])assert(!validDay(v));
  for(const edit of [{...e,workerId:'w1'},{...e,index:-1},{...e,index:3},{...e,manDay:1},{...e,unitPrice:1},
    {...e,manDay:null},{...e,amount:0},{...e,delete:true}])assert.throws(()=>cleanEdits([edit],report.rows));
  assert.throws(()=>cleanEdits([e,e],report.rows));assert.throws(()=>cleanEdits([],report.rows));
  const changes=cleanEdits([{index:1,workerId:'w1',manDay:0},e],report.rows);
  assert.equal(changes.reduce((s,c)=>s+c.difference,0),-80000);
  assert.deepEqual(categories(report.rows,changes,true),['total','identity','selection','fraction','zero','rollback']);
});
test('날짜·현장·행이 확실한 문장만 입력으로 제안한다',()=>{
  const reports=[report,others];
  for(const text of ['12월 15일 새빛현장 일보 1번 공수를 1.5로 고쳐줘','2026-12-15 1팀 출력일보 1행 공수 1.5로 수정해줘',
    '새빛현장 일보 1번 가상 다온 공수 1.5로 정정해줘'])
    assert.deepEqual(interpret(text,reports),{reportId:report.id,edits:[e]});
  assert.equal(interpret('새빛현장 일보 가상 누리 공수 0으로 변경해줘',reports).edits[0].index,2);
  for(const text of ['일보 1번 공수 1.5','새빛현장 일보 가상 다온 공수 1.5','새빛현장 일보 1번 가상 누리 공수 1.5',
    '새빛현장 일보 1번 공수 1 2로 정정해줘','새빛현장 일보 1 2번 공수 1.5',
    '새빛현장 일보 2번 1번 공수 1.5','새빛현장 일보 1번 공수 1에서 1.5로','새빛현장 일보 1번 공수 1.5 바로 저장',
    '11월 30일 새빛현장 일보 1번 공수 1','새빛현장 일보 1번 공수 1.5 단가 1원','새빛현장 일보 1번 공수 1.5 삭제'])
    assert.throws(()=>interpret(text,reports));
});
