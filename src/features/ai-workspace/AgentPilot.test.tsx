import React from 'react';
import '@testing-library/jest-dom';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {saveAs} from 'file-saver';
import {hubRequest} from './workHubModel';
import {library} from './reportCatalog';
import {Report,empty} from './reportModel';
import {PlanRun,examples,flowExamples,planRequest,verifyPlan} from './agentPlan';
import AgentPilot from './AgentPilot';
import {practiceExamples} from './practiceExamples';
import {ReportStyle} from './ReportStyle';
import {AgentInbox} from './AgentInbox';

jest.mock('./workHubModel',()=>({hubRequest:jest.fn(),describeError:(e:Error)=>e.message}));
jest.mock('file-saver',()=>({saveAs:jest.fn()}));
const api=hubRequest as jest.Mock;
const menu=library.map(d=>({text:d.title,path:d.paths[0]}));
let visible:Array<{text:string;path:string}>=menu;
const populate=(event:Event)=>(event as CustomEvent).detail.push(...visible);
beforeEach(()=>{
  jest.clearAllMocks();api.mockReset();visible=menu;
  window.addEventListener('cy-agent-visible-menu',populate);
  window.HTMLElement.prototype.scrollIntoView=jest.fn();
});
afterEach(()=>window.removeEventListener('cy-agent-visible-menu',populate));
test('출력 권한 회수 시 예전 보고 방식은 숨기고 사용 중지와 삭제는 가능하다',async()=>{
  const state={enabled:true,revision:'v1',restricted:true};
  api.mockResolvedValueOnce(state).mockResolvedValueOnce({}).mockResolvedValueOnce({...state,revision:'v2',enabled:false})
    .mockResolvedValueOnce({}).mockResolvedValueOnce({enabled:false,revision:'v3'});
  render(<ReportStyle play={jest.fn()}/>);
  fireEvent.click(screen.getByText('내 설정 다시 확인'));
  const off=await screen.findByText('끄기');
  expect(screen.queryByText('지난번처럼 조회')).toBeNull();
  expect(screen.queryByText('카드 청구')).toBeNull();
  fireEvent.click(off);
  await screen.findByText('사용을 중지했습니다.');
  expect(api).toHaveBeenCalledWith('agentStyleOff',{confirmed:true,revision:'v1'});
  fireEvent.click(screen.getByText('저장 조건 삭제'));
  await screen.findByText('삭제했습니다.');
  expect(api).toHaveBeenCalledWith('agentStyleDelete',{confirmed:true,revision:'v2'});
});
test('알림 원본 접근이 철회되면 이전 조건 없이 알림 중지만 제공한다',async()=>{
  api.mockResolvedValueOnce({enabled:true,revision:'x',restricted:true,items:[]})
    .mockResolvedValueOnce({}).mockResolvedValueOnce({enabled:false,revision:'y',items:[]});
  render(<AgentInbox/>);
  const off=await screen.findByText('알림 중지');
  expect(screen.queryByText('조건 변경')).toBeNull();
  expect(screen.queryByText('이달 카드 중복 청구')).toBeNull();
  fireEvent.click(off);
  await screen.findByText('알림 신청');
  expect(api).toHaveBeenCalledWith('agentWatchOff',{revision:'x',confirmed:true});
});
test('지원 방향이 두 개면 복합 조회로 전달한다',()=>{
  expect(planRequest('지난달 외부지원 간 곳과 온 곳을 팀별로 분리해줘')).toBe(true);
});
const summary=(key:string):Report=>{
  const d=library.find(item=>item.key===key)!;
  return {key,title:d.title,path:d.paths[0],day:'2027-01-12',issuer:'가상',note:'가상 원본',proof:'stamp',
    scope:{...empty,month:'2026-12'},teams:[],sites:[],periods:['2026-12'],
    columns:[{label:'이름'},{label:'공수',sum:'공수'}],rows:[{id:'1',cells:[key==='team'?'1팀':'A현장',5.5]}],totals:['합계',5.5]};
};
const all=[summary('team'),summary('site')];
const base:PlanRun={id:'run',model:'test',turn:0,scope:all[0].scope,done:false,when:'match',download:false,
  paths:all.map(d=>d.path),plan:['team','site','hours','excel'].map((tool,i)=>({tool,title:['팀별 출력','현장별 출력','공수 대조','엑셀 생성'][i]})),
  results:[],reports:[],files:[]};
const at=(turn:number):PlanRun=>({...base,turn,done:turn===4,reports:turn===4?all:[],files:turn===4?['xlsx']:[],
  results:base.plan.slice(0,turn).map((step,i)=>({...step,count:1,state:i===2?'match':'ok',summary:i===2?'5.5공수 일치':'검증'}))});
const file={id:base.id,turn:4,format:'xlsx',size:4,base64:'UEsDBA=='};
const renderPilot=(initial='')=>render(<AgentPilot initial={initial} back={()=>undefined} features={['read','workHub','menuActions','export','save']}/>);
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const mockSteps=async(action:string,params:any)=>{
  if(action==='agentStart')return base;
  if(action==='agentStep')return at(params.turn+1);
  if(action==='agentFile')return file;
  if(action==='agentCheck')return at(4);
};
test('예시는 일반 채팅에서도 실행하며 기존 화면 조작, 확인과 전송 지시는 가로채지 않는다',()=>{
  for(const [,q] of [...examples,...flowExamples])expect(planRequest(q)).toBe(true);
  for(const q of ['숙소 청구팀 변경해줘','차량 목록 화면 열어줘','카드 청구서 메일로 보내줘','영수증으로 경비 등록','1팀 일보 누락 검사','신분증으로 작업자 등록해줘','팀별 공수 메뉴 클릭','지난달 외부지원간 노무내역서를 엑셀로 저장해줘'])
    expect(planRequest(q)).toBe(false);
});
test.each(['지난달 외부지원간 노무내역서를 엑셀로 저장해 줘','지난달 현장별 공수와 일보 산출액을 보여줘'])('전용 양식과 원장 분석을 기존 대화로 넘기고 예전 받기 버튼을 지운다 %s',async q=>{
  const intake=jest.fn();
  api.mockImplementation(mockSteps);
  render(<AgentPilot initial={examples[0][1]} features={['read','workHub','menuActions','export','save']} intake={intake} back={()=>undefined}/>);
  await screen.findByText('실행 완료');
  fireEvent.change(screen.getByRole('textbox'),{target:{value:q}});
  click('실행');
  expect(intake).toHaveBeenCalledWith(q);
  expect(screen.queryByText('엑셀 받기')).toBeNull();
  expect(api.mock.calls.filter(([k])=>k==='agentStart')).toHaveLength(1);
  expect(saveAs).not.toHaveBeenCalled();
});
test('실제 계획 순서와 결과 표시, 파일 재검증 및 후속 지시에는 직전 번호만 전달한다',async()=>{
  api.mockImplementation(mockSteps);
  renderPilot(examples[0][1]);
  await screen.findByText('5.5공수 일치');
  expect(await screen.findByText('실행 완료')).toBeVisible();
  expect(api.mock.calls.filter(([k])=>k==='agentStep').map(([,a])=>a.turn)).toEqual([0,1,2,3]);
  expect(saveAs).not.toHaveBeenCalled();
  click('엑셀 받기');
  await waitFor(()=>expect(saveAs).toHaveBeenCalledTimes(1));
  expect(api.mock.calls.filter(([k])=>k==='agentFile')).toHaveLength(1);
  expect(api).toHaveBeenCalledWith('agentCheck',{id:base.id});
  const question='그중 1팀만 다시 보여줘';
  fireEvent.change(screen.getByRole('textbox'),{target:{value:question}});
  api.mockImplementation(async action=>action==='agentStart'?Promise.reject(new Error('가상 확인')):undefined);
  click('실행');
  await screen.findByRole('alert');
  expect(api).toHaveBeenCalledWith('agentStart',{question,previous:base.id});
});
test('메뉴를 그대로 다시 그려도 실행 유지, 중단 시 늦게 도착한 결과와 파일 차단',async()=>{
  let resolve!:(v:PlanRun)=>void;
  const pending=new Promise<PlanRun>(r=>resolve=r);
  api.mockImplementation(async k=>k==='agentStart'?base:k==='agentStep'?pending:undefined);
  renderPilot();
  click('공수 대조 후 엑셀');
  await screen.findByText('팀별 출력');
  act(()=>{window.dispatchEvent(new Event('cy-agent-menu-refresh'));});
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  click('중단');
  expect(api).toHaveBeenCalledWith('agentStop',{id:'run'});
  await act(async()=>{resolve({...at(4),turn:1,download:true});await pending;});
  expect(screen.queryByText('실행 완료')).not.toBeInTheDocument();
  expect(saveAs).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalledWith('agentFile',expect.anything());
});
test('원본 메뉴가 사라지면 표시 중이던 결과와 파일 링크를 함께 해제한다',async()=>{
  api.mockImplementation(mockSteps);
  renderPilot(examples[0][1]);await screen.findByText('실행 완료');
  visible=[];
  act(()=>{window.dispatchEvent(new Event('cy-agent-menu-refresh'));});
  expect(await screen.findByRole('alert')).toHaveTextContent('메뉴 권한');
  expect(screen.queryByText('5.5공수 일치')).not.toBeInTheDocument();
  expect(screen.queryByText('엑셀 받기')).not.toBeInTheDocument();
});
test('순서·도구·합계·파일의 조건이 달라지면 표시 및 다운로드를 차단한다',async()=>{
  expect(()=>verifyPlan(at(3),at(1))).toThrow();
  expect(()=>verifyPlan({...at(4),files:['pdf']})).toThrow();
  expect(()=>verifyPlan({...at(4),reports:[{...all[0],totals:['합계',4]}]})).toThrow();
  expect(()=>verifyPlan({...at(4),scope:{...base.scope,team:'9팀'}})).toThrow();
  api.mockImplementation(async(k,p)=>k==='agentFile'?{...file,id:'another'}:mockSteps(k,p));
  renderPilot(examples[0][1]);
  expect(await screen.findByRole('alert')).toHaveTextContent('진행 중 작업');
  expect(saveAs).not.toHaveBeenCalled();
});
test('파일 준비 후 원본이 달라지면 메모리에 보관한 파일을 내보내지 않는다',async()=>{
  api.mockImplementation(async(k,p)=>k==='agentCheck'?{...at(4),reports:[{...all[0],proof:'new'},all[1]]}:mockSteps(k,p));
  renderPilot(examples[0][1]);
  fireEvent.click(await screen.findByRole('button',{name:'엑셀 받기'}));
  await screen.findByRole('alert');
  expect(saveAs).not.toHaveBeenCalled();
});
test('선행 집계와 다른 팀의 후속 조회 결과를 거부한다',()=>{
  const tools=['team','topTeam','vehicle'].map(tool=>({tool,title:tool}));
  const bills=summary('vehicle');
  bills.rows[0].team=bills.scope.team='1팀';
  const run:PlanRun={...base,turn:3,plan:tools,done:true,when:'always',paths:[all[0].path,bills.path],
    results:tools.map(item=>({...item,count:1,state:'ok',summary:'검증'})),reports:[all[0],bills]};
  expect(verifyPlan(run)).toBe(run);
  bills.rows[0].team=bills.scope.team='2팀';
  expect(()=>verifyPlan(run)).toThrow();
});

const flowRun=(done:boolean):PlanRun=>{
  visible=[...menu,{text:'할 일',path:'/todo'},{text:'메모',path:'/memos'}];
  const plan=['team','draftTodo','draftMemo'].map(tool=>({tool,title:tool}));
  const items=[{page:'todo' as const,path:'/todo'},{page:'memo' as const,path:'/memos'}]
    .map(target=>({...target,title:'가상 공수 확인',detail:'공수 5.5'}));
  return {...base,plan,turn:done?1:0,done,when:'always',paths:[all[0].path,'/todo','/memos'],
    results:done?plan.map(t=>({...t,count:1,state:'ok',summary:'실행 결과'})):[],reports:done?[all[0]]:[],
    handoff:done?{items,proof:'f'.repeat(64)}:undefined};
};
test('승인 전에는 후속 업무가 없고 응답이 끊기면 저장하지 않고 원본 2건만 대조한다',async()=>{
  api.mockImplementation(async(action:string)=>{
    if(action==='agentStart'||action==='agentStep')return flowRun(action==='agentStep');
    if(action==='agentCommit')throw Object.assign(Error(),{code:'unavailable'});
    if(action==='agentReceipt')return {verified:true,proof:'f'.repeat(64),records:[
      {page:'todo',id:'a',existing:false},{page:'memo',id:'b',existing:true}]};
  });
  renderPilot('지난달 팀별 공수를 할 일과 메모에 남겨줘');
  const approve=await screen.findByRole('button',{name:'2건 승인하고 저장'});
  expect(screen.getByText('승인 대기')).toBeVisible();
  expect(api.mock.calls.some(([k])=>k==='agentCommit')).toBe(false);
  fireEvent.click(approve);
  expect(await screen.findByText(/2건 원본 대조 완료/)).toBeVisible();
  expect(api.mock.calls.filter(([k])=>k==='agentCommit')).toEqual([['agentCommit',{id:'run',turn:1,proof:'f'.repeat(64),confirmed:true}]]);
  expect(screen.getByRole('link',{name:/개인 스마트 메모/})).toHaveAttribute('href','/memos');
  expect(screen.queryByRole('button',{name:/승인하고 저장/})).not.toBeInTheDocument();
});
test('후속 목적지나 원본이 다르면 승인을 닫고, 취소해도 저장하지 않는다',async()=>{
  const altered=flowRun(true);
  altered.handoff!.items[0].path='/memos';
  expect(()=>verifyPlan(altered)).toThrow();
  api.mockImplementation(async k=>flowRun(k==='agentStep'));
  renderPilot('지난달 팀별 공수를 할 일과 메모에 남겨줘');
  fireEvent.click(await screen.findByRole('button',{name:'저장 취소'}));
  expect(api).toHaveBeenCalledWith('agentStop',{id:'run'});
  expect(api.mock.calls.some(([k])=>k==='agentCommit')).toBe(false);
  expect(screen.queryByText('가상 공수 확인')).not.toBeInTheDocument();
});

test('선택·해제·재선택 뒤 이전 파일 차단, 축약한 PDF 요청도 선택한 ID로만 처리',async()=>{
  api.mockImplementation(mockSteps);
  renderPilot(examples[0][1]);
  await screen.findByText('실행 완료');
  const box=screen.getByRole('checkbox',{name:/1팀 1행 선택/,hidden:true});
  fireEvent.click(box);
  expect(screen.queryByText('엑셀 받기')).toBeNull();
  expect(screen.queryByText('일시정지')).toBeNull();
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'잠깐 멈춰'}});
  click('실행');
  expect(api.mock.calls.filter(([k])=>k==='agentPause')).toHaveLength(0);
  fireEvent.click(box);
  expect(screen.queryByText('엑셀 받기')).toBeNull();
  fireEvent.click(box);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'PDF로 만들어줘'}});
  click('실행');
  await waitFor(()=>expect(api).toHaveBeenCalledWith('agentStart',{previous:'run',question:'선택한 1개 행만 PDF로 만들어줘',selection:{key:'team',ids:['1']}}));
  expect(saveAs).not.toHaveBeenCalled();
});
test.each(['2팀도 다시 포함해줘','B현장도 다시 포함해줘'])('조사 포함 후속 지시 %s',async question=>{
  api.mockImplementation(mockSteps);renderPilot(examples[0][1]);
  await screen.findByText('실행 완료');
  fireEvent.change(screen.getByRole('textbox'),{target:{value:question}});
  click('실행');
  await waitFor(()=>expect(api).toHaveBeenCalledWith('agentStart',{previous:'run',question}));
});
test.each(['unavailable','deadline-exceeded'])('연속 실패 후 재개 시 완료한 조회 생략 %s',async code=>{
  let failed=0;
  api.mockImplementation(async(k,arg)=>{
    if(k==='agentStep'&&arg.turn===2&&++failed<=2)throw Object.assign(Error(),{code});
    if(k==='agentCheck')return at(2);
    return mockSteps(k,arg);
  });
  renderPilot(examples[0][1]);
  fireEvent.click(await screen.findByText('중단된 단계부터 재개'));
  await screen.findByText('실행 완료');
  expect(api.mock.calls.filter(([k])=>k==='agentStep').map(([,a])=>a.turn)).toEqual([0,1,2,2,2,3]);
  expect(api.mock.calls.some(([k])=>k==='agentCommit')).toBe(false);
});
test('공개 정보 요청에는 이전 ERP 결과와 파일을 남기지 않고 한 번 더 동의를 기다린다',async()=>{
  api.mockImplementation(mockSteps);renderPilot(examples[0][1]);await screen.findByText('실행 완료');
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'노드 최신 버전 알려줘'}});
  click('실행');
  expect(await screen.findByText('공개 조회')).toBeVisible();
  expect(screen.queryByText('엑셀 받기')).toBeNull();
  expect(screen.queryByText('실행 완료')).toBeNull();
  expect(api.mock.calls.some(([k])=>k==='agentPublicRelease')).toBe(false);
});
test('새 대화의 실습 80개를 제출할 때 이전 선택을 요구하지 않는다',()=>{
  const intake=jest.fn();
  render(<AgentPilot features={['read','workHub','menuActions','export','save']} intake={intake} back={()=>undefined}/>);
  const request=screen.getByLabelText('업무 요청');
  for(const {ask} of practiceExamples){
    fireEvent.change(request,{target:{value:ask}});
    fireEvent.keyDown(request,{key:'Enter'});
  }
  expect(intake.mock.calls.map(c=>c[0])).toEqual(practiceExamples.map(x=>x.ask));
  expect(api).not.toHaveBeenCalled();
});
test('다른 표 선택과 선택 해제 후 모두 전환을 막고 새 요청에서만 원본을 다시 묻는다',async()=>{
  api.mockImplementation(mockSteps);
  const intake=jest.fn();
  render(<AgentPilot initial={examples[0][1]} features={['read','workHub','menuActions','export','save']} intake={intake} back={()=>undefined}/>);
  await screen.findByText('실행 완료');
  const row=screen.getByRole('checkbox',{name:/1팀 1행 선택/,hidden:true});
  const ask=()=>{
    const box=screen.getByLabelText('업무 요청');
    fireEvent.change(box,{target:{value:'선택한 메모에서 내 할 일을 만들어줘'}});
    fireEvent.keyDown(box,{key:'Enter'});
  };
  fireEvent.click(row);ask();expect(intake).not.toHaveBeenCalled();
  fireEvent.click(row);ask();expect(intake).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'새 요청'}));ask();
  expect(intake).toHaveBeenCalledTimes(1);
});
