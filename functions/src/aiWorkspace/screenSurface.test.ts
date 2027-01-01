import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as admin from 'firebase-admin';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-plan-unit'});
const {checkSurface,mapFields}:typeof import('./screenSurface')=require('./screenSurface');
const {resolveDrive}:typeof import('./screenRoute')=require('./screenRoute');
const links=[{path:'/materials/master',text:'자재 마스터'}];
const base={menu:'m0',mode:'add',target:'',title:'',detail:'',day:'',priority:'',category:'',query:''};
const mock=(proposal:unknown)=>async()=>({proposal,model:'test'});
const q='자재 마스터에서 품명 “가상 원본 수직재”, 규격 “가상 QA-502” 입력해줘';
const sample={slots:['가상 원본 수직재','가상 QA-502'],target:-1,q:'자재 마스터에 품명 값칸1 규격 값칸2 입력해줘'};
const labels=['품명','규격','비고'];
const a={label:'품명',slot:'값칸1'},b={label:'규격',slot:'값칸2'};
const invalid={code:'invalid-argument'};
test('항목이 분명한 일상 문장도 메뉴 선택 전에 따옴표 방식과 동일하게 분리한다',async()=>{
  const natural='자재 마스터에서 품명 가상 원본 수직재, 규격 가상 QA-502, 단위 EA로 등록해줘';
  const plan=await resolveDrive(natural,'',links,Date.now(),async make=>{
    assert.doesNotMatch(JSON.stringify(make('test')),/원본 수직재|가상 QA/);
    return mock(base)();
  },true);
  assert.deepEqual(plan.surface?.slots,[...sample.slots,'EA']);
});

test('메뉴 선택과 현재 필드 연결 모두 원문 값, 실제 경로, DOM을 받지 않는다',async()=>{
  const plan=await resolveDrive(q,'',links,Date.now(),async make=>{
    assert.doesNotMatch(JSON.stringify(make('test')),/원본 수직재|가상 QA|materials\/master/);
    return mock(base)();
  },true);
  assert.equal(plan.link.path,links[0].path);
  assert.deepEqual(plan.surface?.slots,sample.slots);
  const result=await mapFields(plan.surface!,labels,async make=>{
    const payload=JSON.stringify(make('test'));
    assert.doesNotMatch(payload,/원본 수직재|가상 QA|materials\/master/);
    assert.match(payload,/값칸2/);
    return mock({assignments:[b,a]})();
  });
  assert.deepEqual(result,[{label:'규격',value:sample.slots[1]},{label:'품명',value:sample.slots[0]}]);
});
test('값의 누락·복제, 다른 필드, 임의 지시, 중복 레이블은 거부한다',async()=>{
  for(const assignments of [[],[a],[a,a],[a,{...b,label:'품명'}],[a,{...b,slot:a.slot}],[a,{...b,label:'비밀번호'}],[a,{...b,value:'model'}]]){
    await assert.rejects(mapFields(sample,labels,mock({assignments})),invalid);
  }
  for(const options of [['규격','규격'],[],['수정 후 저장'],['전화번호']]){
    await assert.rejects(mapFields(sample,options,mock({assignments:[a,b]})),invalid);
  }
  for(const raw of ['','\u200b','=2','-4','123456789','x@x.dev','https://a','<u>','x'.repeat(181)]){
    assert.throws(()=>checkSurface({...sample,slots:[raw]}),invalid);
  }
});
test('수정 대상은 입력에서 제외하고 일반 권한과 위험 메뉴는 원본 입력을 허용하지 않는다',async()=>{
  const edit=await resolveDrive('자재 마스터 “가상 원본 수직재”의 규격을 “가상 QA-502”로 수정해줘','',links,Date.now(),mock({...base,mode:'edit',target:'값칸1'}),true);
  assert.equal(edit.surface?.target,0);
  assert.deepEqual(await mapFields(edit.surface!,labels,mock({assignments:[b]})),[{label:'규격',value:sample.slots[1]}]);
  await assert.rejects(mapFields(edit.surface!,labels,mock({assignments:[a,b]})),invalid);
  await assert.rejects(resolveDrive(q,'',links,Date.now(),mock(base)),invalid);
  await assert.rejects(resolveDrive(q,'',[{path:'/admin/console',text:'관리'}],Date.now(),mock(base),true),invalid);
  await assert.rejects(resolveDrive('자재 마스터 등록해줘','',links,Date.now(),mock(base),true),invalid);
});
