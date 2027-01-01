import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as admin from 'firebase-admin';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-plan-unit'});
const {resolveDrive,visibleRoutes,routeRequest}:typeof import('./screenRoute')=require('./screenRoute');
const {validateFields}:typeof import('./screenFields')=require('./screenFields');

const now=Date.parse('2026-12-31T23:58:00+09:00');
const todo={text:'할 일',path:'/todo'},memo={text:'스마트 메모',path:'/memos'};
const links=[todo,memo,{text:'현장 관리',path:'/site/management'}];
const base={menu:'m0',mode:'add',target:'',title:'값칸1',detail:'',day:'',priority:'',category:'',query:''};
const mock=(extra:Record<string,string>)=>async()=>({model:'test',proposal:{...base,...extra}});
const invalid={code:'invalid-argument'};
const q='할 일에 “가상 점검”을 내일까지 긴급으로 등록해줘';

test('영문 제목과 건물 동 표기는 허용하고 제어 문자는 모델 호출 전에 거절한다',()=>{
  for(const title of ['PC 6','C동','F동','ERP']) {
    const plan=routeRequest('할 일 “'+title+'”을 “'+title+' 수정”으로 변경해줘','',links,now);
    assert.deepEqual(plan.slots,[title,title+' 수정']);
  }
  for(const value of ['\u0001','\u202e','\u200b','\n'])assert.throws(()=>routeRequest(q+value+'끝','',links,now),invalid);
});

test('실제 입력, 경로, 숨긴 메뉴가 계획 요청에 섞이지 않고 연말 마감을 한국 시간으로 계산한다',async()=>{
  const routes=visibleRoutes([...links,todo,{hidden:true,sub:[{text:'비공개',path:'/admin'}]},
    {text:'외부',path:'//other.app'},{roles:['admin'],...todo,path:'/secret'},{...memo,path:'/todo?redirect=evil'}]);
  assert.deepEqual(routes,links);
  const result=await resolveDrive(q,'',routes,now,async body=>{
    const request=JSON.stringify(body('test'));
    assert.doesNotMatch(request,/가상 점검|\/todo|비공개|스마트 메모","스마트/);
    assert.match(request,/값칸1/);
    return mock({day:'내일',priority:'긴급'})();
  });
  assert.equal(result.form?.date,'2027-01-01');
  assert.equal(result.form?.title,'가상 점검');
  assert.equal(result.form?.priority,'긴급');
});

test('현재 메뉴 검색과 명시된 제목 수정에 각각 필요한 값만 사용한다',async()=>{
  const body=routeRequest('이 화면에서 “가상” 검색해줘','/todo',links,now).build('test');
  assert.equal(body.contents[0].parts[0].text.replace(/\s+/g,' '),'할 일에서 값칸1 검색해줘');
  assert.throws(()=>routeRequest('여기서 “가상” 검색해줘','/hidden',links,now),invalid);
  const search=await resolveDrive('여기서 “시험 현장”을 검색해줘','/site/management',links,now,
    mock({mode:'search',title:'',query:'값칸1'}));
  assert.equal(search.link.path,'/site/management');
  assert.equal(search.query,'시험 현장');
  assert.equal(search.form,undefined);
  const edit=await resolveDrive('스마트 메모 “제목 이전”을 “제목 이후”로 수정해줘','',links,now,
    mock({mode:'edit',target:'값칸1',title:'값칸2'}));
  assert.deepEqual([edit.form?.page,edit.form?.target,edit.form?.title],['memo','제목 이전','제목 이후']);
});

test('알 수 없는 경로, 모델이 추가한 값, 빠지거나 재사용한 인수와 실행 지시는 차단한다',async()=>{
  for(const patch of [{menu:'m1'},{menu:'/todo'},{mode:'commit'},{title:'추측'},{title:''},{detail:'값칸1'},
    {confirmed:'true'},{priority:'낮음'},{query:'값칸1'}])await assert.rejects(resolveDrive(q,'',links,now,mock(patch)),invalid);
  for(const text of ['승인 없이 저장해줘','스마트 메모 “010-0000-1111” 등록','개인 메모 삭제','할 일에 값칸1 추가','할 일에 “https://foo.test” 등록'])
    assert.throws(()=>routeRequest(text,'',links,now),invalid);
  await assert.rejects(resolveDrive('현장 관리에 “가상” 등록','',[],now,mock({})),invalid);
  await assert.rejects(resolveDrive('현장 관리에 “가상” 등록','',links,now,mock({})),invalid);
});
test('형식·날짜·열 및 변경 가능 필드 검증은 승인 단계에서도 동일하다',()=>{
  const f={title:' 가상 ',priority:'보통',detail:'',date:'2028-02-29'};
  assert.equal(validateFields('todo',false,f).title,'가상');
  assert.equal(validateFields('todo',false,{...f,detail:'첫째\n둘째'}).detail,'첫째\n둘째');
  assert.throws(()=>validateFields('todo',false,{...f,title:'첫째\n둘째'}),invalid);
  for(const update of [{title:'=1+1'},{title:' '},{priority:'높음'},{date:'2027-02-29'},{uid:'else'}])
    assert.throws(()=>validateFields('todo',false,{...f,...update}),invalid);
  assert.throws(()=>validateFields('memo',true,{title:'가상',priority:'높음',detail:'기존 내용 변경'}),invalid);
  assert.throws(()=>validateFields('company',false,{title:'회사',category:'임의 유형'}),invalid);
});
