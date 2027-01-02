import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as admin from 'firebase-admin';
import {FEATURES} from './positionPolicy';

// The server settings module initializes its Firestore client on import.
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-hub-unit'});
const {chooseTask}:typeof import('./operations/routing')=require('./operations/routing');
const {describes,featureAllowed,isTask,taskIds}:typeof import('./workCatalog')=require('./workCatalog');
const {parseConditions}:typeof import('./workConditions')=require('./workConditions');
test('워크플로 47종의 ID와 권한 조합, 보관 가능 업무 10종',()=>{
  assert.deepEqual(taskIds,Array.from({length:47},(_,i)=>'A'+String(i+1).padStart(2,'0')));
  assert.deepEqual(taskIds.filter(id=>describes(id).extent==='reversible'),['A40','A41','A42']);
  assert.deepEqual(taskIds.filter(k=>describes(k).canResume),taskIds.slice(16,26));
  for (const id of taskIds) {
    assert(isTask(id));
    assert(featureAllowed(id,[...FEATURES]));
    for (const excluded of ['workHub','read',describes(id).feature]) {
      assert(!featureAllowed(id,FEATURES.filter(f=>f!==excluded)));
    }
  }
  assert(!featureAllowed('A06',['workHub','read','support']));
  assert(!featureAllowed('A44',['workHub','read','monthlySupport']));
  assert(!featureAllowed('A32',['workHub','read','schedule']));
  assert(!featureAllowed('A36',['workHub','read','materialSlip']));
  assert(!featureAllowed('A37',['workHub','read','preclose','save']));
  for(const f of ['receivable','save','schedule'])assert(!featureAllowed('A38',FEATURES.filter(v=>v!==f)));
  for(const f of ['wageSource','declaration'])assert(!featureAllowed('A39',FEATURES.filter(v=>v!==f)));
  for(const f of ['dailyEdit','save'])assert(!featureAllowed('A40',FEATURES.filter(v=>v!==f)));
  for(const f of ['lodging','cardCheck','save'])assert(!featureAllowed('A41',FEATURES.filter(v=>v!==f)));
  for(const f of ['memo','save'])assert(!featureAllowed('A42',FEATURES.filter(v=>v!==f)));
  for(const f of ['lodging','cardCheck','save','billingTransfer'])assert(!featureAllowed('A43',FEATURES.filter(v=>v!==f)));
  assert(!isTask('__proto__')&&!isTask('A48'));
});

const settings=Promise.resolve({model:'gemini-2.5-flash',apiKey:'example-only'});
const labels={A17:'미수금 원인',A20:'자재 입고'};
function fakeResponse(data:unknown,inspect?:(body:any)=>void):typeof fetch {
  return async(_input,init)=>{
    inspect?.(JSON.parse(String(init?.body)));
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(data)}]}}]});
  };
}
test('추천은 허용된 업무 ID 한 개만 반환하고 원장 이름으로 직접 실행하지 않는다',async()=>{
  let sent:any;
  const from=await chooseTask('미수금 추적',['A17'],labels,settings,fakeResponse({kind:'A17'},body=>sent=body));
  assert.deepEqual(from,{kind:'A17'});
  assert.deepEqual(sent.generationConfig.responseJsonSchema.properties.kind.enum,['A17','none']);
  assert.doesNotMatch(JSON.stringify(sent),/A20|자재 입고/);
  await assert.rejects(chooseTask('미수금 확인',['A17'],labels,settings,fakeResponse({kind:'receivable'})));
});
test('권한 밖 추천, 임의 파라미터, 모호한 결과는 거부',async()=>{
  for(const result of [{kind:'A20'},{kind:'A17',action:'approve'},['A17'],null,{kind:'none'}]){
    await assert.rejects(chooseTask('일을 찾아줘',['A17'],labels,settings,fakeResponse(result)));
  }
});
test('숫자·연락처·식별정보나 과도한 길이는 외부 요청 전 차단',async()=>{
  let calls=0;
  for(const text of ['','주민번호 확인','계좌 조회','전화 010','mail@example.test','가'.repeat(121)]) {
    await assert.rejects(chooseTask(text,['A17'],labels,settings,fakeResponse({kind:'A17'},()=>calls++)),{code:'invalid-argument'});
  }
  assert.equal(calls,0);
});
test('조건에 추가 필드, 잘못된 날짜, 임의 승인이나 파일을 포함하지 않음',()=>{
  const ok={asOf:'2026-12-01',tenant:'cheongyeon',partner:'가상 거래처'};
  assert.deepEqual(parseConditions('receivable',ok),ok);
  for(const change of [{asOf:'2026-02-29'},{partner:null},{tenant:'wrong'},{file:'fake'},{approval:true},{result:{}}])
    assert.throws(()=>parseConditions('receivable',{...ok,...change}));
  const out={direction:'outbound',site:'s',product:'p',date:ok.asOf,quantity:'2',price:'',tradeId:'test-trade'};
  assert.deepEqual(parseConditions('material',out),out);
  for(const change of [{direction:'inbound'},{quantity:'0'},{tradeId:'a/b'}])
    assert.throws(()=>parseConditions('material',{...out,...change}));
});
