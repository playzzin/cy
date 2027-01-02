import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-plan-unit'});
const {planPC}:typeof import('./pcPlan')=require('./pcPlan');
const {localOrigin,pcCommand}:typeof import('./pcConnection')=require('./pcConnection');
const months=['2026-11','2026-12','2027-01'],anchor=months[2];
const model=(kind:string)=>async()=>({model:'test',proposal:{kind}});
const plan=(s:string,kind='report')=>planPC(s,months,anchor,model(kind));
const invalid={code:'invalid-argument'};
test('저장과 전달을 구분하고 전월의 연도 경계를 적용한다',async()=>{
  const response=await plan('지난달 외부지원간 노무내역서를 엑셀과 PDF로 만들어 “정산” 폴더에 저장하고 카카오톡 나에게와 이메일로 보내줘');
  assert.deepEqual(response.filter,{month:'2026-12',accounts:false,direction:'external',sites:[],team:'all'});
  assert.deepEqual(response.targets,['kakao','email']);
  assert.deepEqual(response.forms,['xlsx','pdf']);
  assert.equal(response.name,'정산');
  assert.equal((await plan('전달 외부지원 노무내역서를 엑셀로 저장해줘')).filter?.month,'2026-12');
  assert.equal((await plan('전달에 외부지원간 노무내역서를 엑셀로 저장해줘')).filter?.month,'2026-12');
});
test('팀·현장·월 범위와 형식은 원문에서만 가져온다',async()=>{
  const a=await plan('2026년 12월 1팀 A현장 외부지원 노무내역서 PDF 만들어줘');
  assert.deepEqual(a.filter,{month:'2026-12',team:'t1',sites:['s1'],accounts:false,direction:'external'});
  assert.deepEqual(a.forms,['pdf']);
  assert.deepEqual(a.targets,[]);
  assert.equal((await plan('이번달 외부지원 엑셀을 생성해줘')).filter?.month,'2027-01');
  assert.equal((await plan('지지난달 외부지원 엑셀로 만들어줘')).filter?.month,'2026-11');
});
test('인용한 이름은 모델 입력에서 빼고 경로·수신자 제안은 거부한다',async()=>{
  const p=await planPC('PC에서 “가상 파일” 검색해줘',months,anchor,async build=>{
    const content=JSON.stringify(build('test'));
    assert.ok(!content.includes('가상 파일'));
    assert.ok(content.includes('대상1'));
    return {model:'test',proposal:{kind:'find'}};
  });
  assert.equal(p.name,'가상 파일');
  await planPC('가상비공개문서 파일 검색',months,anchor,async build=>{
    assert.ok(!JSON.stringify(build('test')).includes('가상비공개문서'));
    return {model:'test',proposal:{kind:'find'}};
  });
  await assert.rejects(planPC('파일 찾아줘',months,anchor,async()=>({model:'test',proposal:{kind:'find',recipient:'unknown'}})),invalid);
  await assert.rejects(plan('파일 찾아줘','open'),invalid);
});
test('경로, 실수신자, 삭제, 계좌 요청, 승인 우회와 모호한 복합 지시는 모델 호출 전 중단한다',async()=>{
  let generated=0;
  for(const q of ['PC에서 “../한글” 찾아줘','C:\\Users\\폴더 열어줘','저장된 파일 삭제해줘','xx@example.com에게 이메일로 공유',
    '지난달 외부지원 계좌까지 엑셀 저장','승인 없이 카톡 보내줘','파일을 보여주고 팀장에게 보내줘',
    '이번달과 지난달 외부지원 엑셀로 저장','지난달 외부지원 들어온 곳 엑셀 저장','작년 9월 외부지원 PDF 저장',
    '지난달 1팀 2팀 외부지원 엑셀 저장','2026-12 현장만 외부지원 엑셀 저장','PC에서 검색하고 폴더로 이동','카톡 보내지 말고 검색',
    '가상작업자에게 카톡 보내줘','선택한 PDF를 원장과 대조해줘']){
    await assert.rejects(planPC(q,months,anchor,async()=>{generated++;return model('report')();}),invalid);
  }
  assert.equal(generated,0);
});
test('지원되는 파일 작업과 실행 대상을 구분한다',async()=>{
  assert.equal((await plan('저장된 외부지원 PDF를 찾아줘','find')).name,'외부지원');
  assert.equal((await plan('선택한 엑셀 파일을 원장과 대조해줘','open')).viewer,'verify');
  assert.equal((await plan('지난달 외부지원 엑셀을 만들어 Excel에서 대조해줘')).viewer,'verify');
  for(const [s,k] of [['“마감” 폴더를 만들어줘','folder'],['“보관” 폴더로 이동','move'],['선택한 파일을 “대조” 폴더로 복사','copy'],
    ['선택 파일 이름을 “보고서”로 바꿔줘','rename'],['PC에서 “급여” 검색해줘','find'],['선택 파일을 카톡 나에게 보내줘','send']])
    assert.equal((await plan(s,k)).kind,k);
  for(const [s,v] of [['PDF를 브라우저로 열어줘','browser'],['“정산” 폴더 열어줘','explorer'],['엑셀로 열어줘','office'],['Aside로 ERP 열어줘','aside']])
    assert.equal((await plan(s,'open')).viewer,v);
});
test('로컬 호스트·출처·계정과 에뮬레이터가 함께 필요하다',async()=>{
  const req=(ip='127.0.0.1',host='localhost:5001',origin='http://localhost:3000')=>({socket:{remoteAddress:ip},get:(k:string)=>k==='host'?host:origin});
  assert(localOrigin(req()));
  assert(!localOrigin(req('192.168.1.2')));
  assert(!localOrigin(req(undefined,'cyerp.co.kr')));
  assert(!localOrigin(req(undefined,undefined,'http://localhost:3333')));
  await assert.rejects(pcCommand('cy-agent-demo-manager',{action:'pcHome'},{rawRequest:req()} as any),{code:'permission-denied'});
  await assert.rejects(pcCommand('cy-agent-demo-dev',{action:'pcHome'},{rawRequest:req()} as any),{code:'permission-denied'});
});
