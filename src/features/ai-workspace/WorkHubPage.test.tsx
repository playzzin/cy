import React from 'react';
import {saveAs} from 'file-saver';
import {buildMonthly} from './monthlySupportFile';
import '@testing-library/jest-dom';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import type {WorkspaceClient} from './service';
import {callAgent} from './AgentAccess';
import {AiWorkspace} from './AiWorkspace';
import {AgentOperations} from './AgentOperations';
import {ScreenTasks} from './ScreenTasks';
import type {HubItem} from './workHubModel';
import {TaskMenu} from './WorkspaceTools';
jest.mock('file-saver',()=>({saveAs:jest.fn()}));
jest.mock('./monthlySupportFile',()=>({buildMonthly:jest.fn()}));
jest.mock('./operations',()=>({...jest.requireActual('./operations'),isLab:true}));
jest.mock('./AgentAccess',()=>({
  callAgent:jest.fn(),featureLabels:{cardCheck:'카드 대조',receipt:'영수증 경비입력',worker:'신분증 작업자 등록',receivable:'완납·미수금 추적',dailyEdit:'일보 수정 점검'}
}));
jest.mock('./AgentReviews',()=>()=>null);
jest.mock('./AgentIntakePanel',()=>({AgentIntakePanel:({kind,onClose}:any)=><button onClick={()=>onClose('결과 확인')}>{kind} 문서 검토</button>}));
jest.mock('./AgentOfficeTools',()=>({AgentOfficeTools:()=>null,officeKinds:['memo']}));
const api=jest.mocked(callAgent);
const a:HubItem={id:'A17',title:'완납·미수금 추적',detail:'입금 내역',group:'매출·청구',mode:'비교',feature:'receivable',keywords:'잔액',canResume:true};
const b:HubItem={id:'A07',title:'정산 근거',detail:'일보 대조',group:'급여·정산',mode:'비교',feature:'read',keywords:'확정',canResume:false};
const saved={id:'A17',revision:'r1',updatedAt:100,expires:200};
const initial={items:[a,b],drafts:[],canKeep:true,recent:[],pins:[]};
const props={client:{listSaved:async()=>({items:[]})} as unknown as WorkspaceClient,features:['read','workHub','receivable','save'] as const,manage:false};
const hub=<AiWorkspace {...props} features={[...props.features]}/>;
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const calls=()=>api.mock.calls.map(([input])=>input);
beforeEach(()=>{
  sessionStorage.removeItem('cy.chat.disableMemory');
  api.mockReset();
  window.history.replaceState({},'','/reports/ai-workspace?hub=all');
});
const select=async (id='A17')=>{
  await screen.findByRole('option',{name:/완납/});
  fireEvent.change(screen.getByLabelText('업무 목록'),{target:{value:id}});
};
describe('메뉴별 도우미',()=>{
  const provide=(e:Event)=>(e as CustomEvent).detail.push({text:'가상 매출',path:'/payroll/workbook-ledger'},
    {text:'가상 할 일',path:'/todo'},{text:'사용자 정의',path:'/custom/new'},{text:'제외',path:'//outside.test'});
  beforeEach(()=>{
    window.addEventListener('cy-agent-visible-menu',provide);
    window.history.replaceState({},'','/reports/ai-workspace?hub=menus');
  });
  afterEach(()=>window.removeEventListener('cy-agent-visible-menu',provide));
  test('보이는 메뉴만 검색하고 업무 선택 직전 권한을 다시 확인한다',async()=>{
    api.mockResolvedValueOnce(initial).mockResolvedValueOnce({...initial,items:[]});
    render(hub);
    expect(await screen.findByRole('button',{name:/가상 매출 관련 업무/})).toBeEnabled();
    expect(screen.queryByText('제외')).toBeNull();
    fireEvent.change(screen.getByLabelText('메뉴 또는 업무 검색'),{target:{value:'완납'}});
    expect(screen.queryByText('사용자 정의')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:/가상 매출 관련 업무/}));
    fireEvent.click(screen.getByRole('button',{name:/완납.*요청문/}));
    await screen.findByText(/메뉴나 업무 권한이 바뀌었습니다/);
    expect(screen.getByLabelText('업무 요청')).toHaveValue('');
    expect(calls()).toEqual([{action:'list'},{action:'open',id:'A17'}]);
  });
  test('신규 메뉴에서도 현재 화면을 점검하고 원문·경로·팝업 지시나 숨은 쿼리를 서버로 보내지 않는다',async()=>{
    window.history.replaceState({},'','/custom/new?intake=worker&query=private');
    api.mockResolvedValueOnce(initial).mockResolvedValueOnce({allowed:true});
    const inspect=jest.fn();
    render(<><main id="main-content"><button type="button">가상 개인어</button></main>
      <AiWorkspace {...props} features={[...props.features,'screenCheck']} screen={{path:'/custom/new',showSource:inspect}}/></>);
    await screen.findByText(/전용 도구가 연결되지 않은/);
    fireEvent.change(screen.getByLabelText('업무 요청'),{target:{value:'이 화면에서 “가상 개인어” 찾아줘'}});
    click('요청하기');
    await screen.findByRole('heading',{name:/제목·버튼/});
    expect(calls()).toEqual([{action:'list'},{action:'screenCheck'}]);
    api.mockResolvedValueOnce(initial);
    click('새 대화');
    await screen.findByText(/전용 도구가 연결되지 않은/);
    expect(calls()).toEqual([{action:'list'},{action:'screenCheck'},{action:'list'}]);
    expect(window.location.search).toBe('?intake=worker&query=private');
    expect(inspect).not.toHaveBeenCalled();
  });
  test('화면 점검 권한이 없는 경우 개인 정보가 포함될 수 있는 요청을 모델로 넘기지 않는다',async()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    render(hub);
    fireEvent.change(screen.getByLabelText('업무 요청'),{target:{value:'이 화면 표 집계해줘'}});
    click('요청하기');
    await screen.findByText(/화면 점검 권한을 확인/);
    expect(calls()).toEqual([]);
  });
  test('직접 승인과 복구, 공통 점검만 가능한 메뉴를 현재 허용 목록에서 구분한다',async()=>{
    api.mockResolvedValueOnce({...initial,items:[{...a,extent:'approve'}]});
    render(<AiWorkspace {...props} features={[...props.features,'screenCheck']}/>);
    await screen.findByRole('button',{name:/가상 매출 관련 업무/});
    click('직접 승인');
    expect(screen.getByText('가상 매출')).toBeInTheDocument();
    expect(screen.queryByText('가상 할 일')).toBeNull();
    click('복구 가능');
    expect(screen.getByText(/일치하는 메뉴가 없습니다/)).toBeInTheDocument();
    click('공통 점검만');
    expect(screen.queryByText('가상 매출')).toBeNull();
    expect(screen.getByText('사용자 정의')).toBeInTheDocument();
  });
});
afterEach(()=>jest.restoreAllMocks());
test('하나의 요청란에서 업무를 고른 뒤 조회 전에 문구를 검토한다',async()=>{
  api.mockResolvedValueOnce(initial).mockResolvedValueOnce(initial);
  render(hub);
  await select('A07');
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  click('요청문 채우기');
  await screen.findByDisplayValue(/지난달 확정 정산/);
  expect(calls()).toEqual([{action:'list'},{action:'open',id:'A07'}]);
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});
test('업무 선택을 펼치기 전에는 목록을 불러오지 않고 추천은 승인이나 실행이 아니다',async()=>{
  window.history.replaceState({},'','/reports/ai-workspace');
  api.mockResolvedValueOnce(initial).mockResolvedValueOnce({id:'A17'});
  render(hub);
  fireEvent.change(screen.getByLabelText('업무 요청'),{target:{value:'미수금 찾아줘'}});
  expect(api).not.toHaveBeenCalled();
  click('업무 선택');await screen.findByRole('option',{name:/완납/});
  click('Gemini 업무 추천');
  await waitFor(()=>expect(screen.getByLabelText('업무 목록')).toHaveValue('A17'));
  expect(calls()).toEqual([{action:'list'},{action:'suggest',question:'미수금 찾아줘'}]);
});
test('권한 밖의 URL·추천과 열기 직전 권한 취소를 거부한다',async()=>{
  window.history.replaceState({},'','/reports/ai-workspace?hub=all&task=A44');
  api.mockResolvedValueOnce(initial).mockResolvedValueOnce({id:'A44'}).mockResolvedValueOnce({...initial,items:[b]});
  const choose=jest.fn();
  render(<TaskMenu features={[...props.features]} disabled={false} question="지원 보고" choose={choose} fill={jest.fn()}/>);
  await screen.findByRole('option',{name:/완납/});
  expect(screen.getByLabelText('업무 목록')).toHaveValue('');
  click('Gemini 업무 추천');
  expect(await screen.findByRole('alert')).toHaveTextContent('허용');
  await select();click('열기');
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('권한'));
  expect(choose).not.toHaveBeenCalled();
});
test('직책이 없는 경우 딥링크로도 업무가 열리지 않는다',()=>{
  window.history.replaceState({},'','/reports/ai-workspace?routine=monthly-support');
  render(hub);
  expect(screen.getByRole('alert')).toHaveTextContent('직책');
  click('돌아가기');
  expect(window.location.search).toBe('');
  expect(api).not.toHaveBeenCalled();
});
test('즐겨찾기와 최근 열람 기록을 구분하고 지우기 전 확인한다',async()=>{
  api.mockResolvedValueOnce({...initial,recent:['A17']}).mockResolvedValueOnce({...initial,pins:['A17'],recent:['A17']})
    .mockResolvedValueOnce({...initial,pins:['A17']});
  render(hub);await select();click('즐겨찾기');
  await screen.findByRole('button',{name:'즐겨찾기 해제'});
  jest.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  click('최근 기록 지우기');expect(calls()).toHaveLength(2);
  click('최근 기록 지우기');
  await waitFor(()=>expect(screen.queryByText('최근 기록 지우기')).not.toBeInTheDocument());
  expect(calls().slice(1)).toEqual([{action:'pin',id:'A17',pinned:true},{action:'clear'}]);
  expect(screen.getByText('즐겨찾기 해제')).toBeInTheDocument();
});
test('이어하기는 조건만 복원하며 수정 후 이전 버전으로 덮어쓸 수 없다',async()=>{
  const listed={...initial,drafts:[saved]};
  const restored={partner:'가상 거래처',tenant:'cheongyeon',asOf:'2026-12-01'};
  api.mockResolvedValueOnce(listed).mockResolvedValueOnce({...listed,restored})
    .mockResolvedValueOnce({partner:[{id:'가상 거래처',label:'가상 거래처'}]})
    .mockRejectedValueOnce(new Error('다른 창에서 보관 조건이 바뀌었습니다.'));
  render(hub);
  await select();
  click('이어하기');
  await screen.findByText('가상 거래처');
  expect(screen.getByLabelText('기준일')).toHaveValue('2026-12-01');
  expect(calls()).toEqual([{action:'list'},{action:'resume',id:'A17',revision:'r1'},expect.objectContaining({action:'options'})]);
  fireEvent.change(screen.getByLabelText('기준일'),{target:{value:'2026-12-02'}});
  click('보관 조건 바꾸기');
  expect(await screen.findByRole('alert')).toHaveTextContent('다른 창');
  expect(calls()[3]).toEqual({id:'A17',action:'keep',revision:'r1',stamp:'',values:{...restored,asOf:'2026-12-02'}});
});
test('보관 해제는 확인한 버전만 삭제하고 최근 열람 기록은 남긴다',async()=>{
  api.mockResolvedValueOnce({...initial,drafts:[saved],recent:['A17']}).mockResolvedValueOnce({...initial,recent:['A17']});
  render(hub);
  await select();
  jest.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  click('보관 조건 삭제');expect(calls()).toHaveLength(1);
  click('보관 조건 삭제');
  await waitFor(()=>expect(screen.queryByText('보관 조건 삭제')).not.toBeInTheDocument());
  expect(screen.getByText('최근 기록 지우기')).toBeInTheDocument();
  expect(calls()[1]).toEqual({action:'forget',id:'A17',revision:'r1'});
});
test('이어하기와 일보 선택 목록 조회 사이에 구성이 변경되면 행을 재선택한다',async()=>{
  const values={date:'2026-11-30',report:'doc',index:'0',manDay:'1',price:''};
  api.mockResolvedValueOnce({report:[{id:'doc',label:'가상 일보'}]})
    .mockResolvedValueOnce({version:'new',index:[{id:'0',label:'가상 작업자'}]});
  render(<AgentOperations page="dailyEdit" features={['read','dailyEdit']} onOpen={jest.fn()}
    continuation={{initial:values,stamp:'old',hasCondition:true}}/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('작업자를 다시 선택');
  expect(screen.getByLabelText('작업자 행')).toHaveValue('');
  expect(screen.getByRole('button',{name:'변경안 확인'})).toBeDisabled();
  expect(calls()).toHaveLength(2);
});
test('메모 작성 중에는 Alt+J를 가로채지 않고 새 탭으로 화면의 입력값을 보내지 않는다',()=>{
  render(<><div id="cy-screen-tasks"/><textarea aria-label="메모"/><ScreenTasks pathname="/payroll/team-settlement"/></>);
  const link=screen.getByRole('link',{name:/AI 업무 도우미/});
  const go=jest.spyOn(link,'click').mockImplementation(()=>{});
  fireEvent.keyDown(screen.getByLabelText('메모'),{altKey:true,code:'KeyJ'});
  expect(go).not.toHaveBeenCalled();
  fireEvent.keyDown(window,{altKey:true,code:'KeyJ'});
  expect(go).toHaveBeenCalledTimes(1);
  expect(link).toHaveAttribute('href','/reports/ai-workspace');
  expect(api).not.toHaveBeenCalled();
});
test('지원 내역부터 팀별 후속 요청까지 대화 한 곳에서 조회하고 새 대화로 범위를 지운다',async()=>{
  window.history.replaceState({},'','/reports/ai-workspace');
  const desk={company:'가상',months:['2026-12','2027-01'],anchor:'2027-01',revision:'v1',
    teams:[{id:'t1',name:'1팀'}],sites:[],canExport:false,canBank:false,canVoice:false};
  const view={count:0,sheets:[]};
  api.mockResolvedValueOnce(desk).mockResolvedValueOnce(view).mockResolvedValueOnce(view);
  render(<AiWorkspace client={props.client} features={['read','support','monthlySupport']}/>);
  const ask=(value:string)=>{
    fireEvent.change(screen.getByLabelText('업무 요청'),{target:{value}});
    click('요청하기');
  };
  ask('전달에 외부지원간 노무내역서를 엑셀로 저장해줘');
  await screen.findByText('해당 내역 없음');
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  ask('그중 1팀만');
  await screen.findByText(/1팀.*전체 현장/);
  expect(calls()).toEqual([{action:'desk'},...['all','t1'].map(team=>({action:'preview',revision:'v1',
    filter:{direction:'external',month:'2026-12',team,sites:[],accounts:false}}))]);
  click('새 대화');
  expect(screen.queryByText(/해당 내역 없음/)).toBeNull();
  expect(screen.getByLabelText('업무 요청')).toHaveValue('');
});
test('같은 증빙의 판독과 등록은 한 번만 표시하고 두 번째 항목 추천도 허용 목록과 대조한다',async()=>{
  const list={...initial,items:[
    {...a,id:'A09',feature:'receipt'},{...a,id:'A10',feature:'receipt'},
    {...a,id:'A11',feature:'worker'},{...a,id:'A12',feature:'worker'}
  ],pins:['A12']};
  api.mockResolvedValueOnce(list).mockResolvedValueOnce({id:'A10'}).mockResolvedValueOnce(list);
  const choose=jest.fn();
  render(<TaskMenu features={['read','workHub','receipt','worker']} disabled={false}
    question="영수증 처리" choose={choose} fill={jest.fn()}/>);
  await screen.findByRole('option',{name:/영수증 경비입력/});
  expect(screen.getAllByRole('option')).toHaveLength(3);
  expect(screen.getByRole('option',{name:/신분증 작업자 등록/})).toHaveValue('A12');
  click('Gemini 업무 추천');
  await waitFor(()=>expect(screen.getByLabelText('업무 목록')).toHaveValue('A09'));
  expect(choose).not.toHaveBeenCalled();
  click('열기');
  await waitFor(()=>expect(choose).toHaveBeenCalledWith(expect.objectContaining({feature:'receipt',id:'A09'})));
});

describe('Gemini 실행 계획',()=>{
  const analyze=jest.fn();
  const setup=()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    analyze.mockReset();
    jest.mocked(saveAs).mockClear();
    jest.mocked(buildMonthly).mockReset().mockImplementation(async(_desk,_report,verify)=>{
      await verify();
      return {name:'가상_1팀.xlsx',blob:new Blob(['verified'])};
    });
    const client={...props.client,analyze};
    render(<AiWorkspace client={client} features={['workHub','read','support','monthlySupport','export','receipt']}/>);
  };
  const type=(value:string)=>fireEvent.change(screen.getByLabelText('업무 요청'),{target:{value}});
  const send=(value:string)=>{type(value);click('요청하기');};
  function queuePlan({task,feature,status,operation,title,steps}:{task:string;feature:string;status:string;operation:string;title:string;steps:unknown[]}){
    return api.mockResolvedValueOnce({task,feature,status,operation,title,steps,readTicket:'one-use',message:'조회 대기'});
  }
  function queueRead<T extends Parameters<typeof queuePlan>[0]>(result:T){
    return queuePlan(result).mockResolvedValueOnce(result);
  }
  const readCall=(question:string)=>({action:'plannedRead',ticket:'one-use',question});
  const gap={status:'clarify',model:'fixture',title:'지원 조건',message:'지원 방향을 확인해 주세요.',token:'short-lived',steps:[]};
  const view={
    status:'ready',operation:'report',task:'A44',title:'노무 보고서',feature:'monthlySupport',token:'next',
    steps:[{id:'read',label:'원본 조회'},{id:'excel',label:'엑셀 준비'}],
    monthly:{
      desk:{company:'가상',months:['2026-12'],anchor:'2027-01',revision:'v1',teams:[{id:'t1',name:'1팀'}],
        sites:[{id:'s',name:'A현장'}],canExport:true,canBank:false,canVoice:false},
      report:{count:2,days:3,amount:690000,extra:0,workers:1,sheets:[{id:'s',name:'A현장',days:3,amount:690000,extra:0,rows:[1,2].map(n=>({id:'r'+n,workerId:'w',workerName:'가상',teamName:'1팀',target:'외부팀',site:'s',date:'2026-12-0'+n,manDay:1.5,billingUnitPrice:230000,billingAmount:345000,expense:0}))}],
        filter:{direction:'external',month:'2026-12',team:'t1',sites:[],accounts:false}}
    }
  };
  test('외부지원 엑셀 검증 예시는 권한이 있을 때 실행 전 문구만 채운다',()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    render(<AiWorkspace client={props.client} features={['workHub','read','monthlySupport','support','export']}/>);
    fireEvent.click(screen.getByText(/가상 업무 예시/));
    click('외부지원 엑셀 검증');
    expect(screen.getByLabelText('업무 요청')).toHaveValue('지난달 외부지원간 노무내역서를 엑셀로 정리해줘');
    expect(api).not.toHaveBeenCalled();
  });
  test('업무 예시는 입력만 하고 팀별 문구는 수정·복사 후에도 발송하거나 다음 질문으로 전송하지 않는다',async()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
    const writeText=jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true});
    try{
      render(<AiWorkspace client={props.client} features={['workHub','read','notice']}/>);
      fireEvent.click(screen.getByText(/가상 업무 예시/));
      expect(screen.queryByRole('button',{name:'청구팀 변경안'})).toBeNull();
      expect(screen.queryByRole('button',{name:'외부지원 엑셀 검증'})).toBeNull();
      click('일보 누락과 안내문');
      const box=screen.getByLabelText('업무 요청');
      const question=(box as HTMLTextAreaElement).value;
      expect(question).toMatch(/일보 누락/);
      expect(api).not.toHaveBeenCalled();
      const plan={title:'팀별 안내문',status:'ready',message:'팀별 안내문 준비 완료',task:'A15',feature:'notice',
        steps:[{id:'draft',label:'초안 작성'}],operation:'lookup',token:'daily',workflow:{kind:'daily',subject:'2팀',
          checked:3,missing:1,uncertain:0,notice:true,rows:[{team:'2팀',sites:['B현장'],draft:'제출 부탁드립니다.'}]}};
      queueRead(plan).mockResolvedValueOnce(gap);
      click('요청하기');
      const draft=await screen.findByLabelText('2팀 안내문');
      fireEvent.change(draft,{target:{value:'직접 고친 안내문'}});
      click('2팀 안내문 복사');
      await screen.findByText('복사 완료');
      expect(writeText).toHaveBeenCalledWith('직접 고친 안내문');
      click('이어서 요청하기');
      expect(box).toHaveFocus();
      send('2026-12-29 1팀만');
      await screen.findByText(gap.message);
      expect(screen.queryByLabelText('2팀 안내문')).toBeNull();
      expect(calls()).toEqual([{action:'plan',staged:true,question},readCall(question),{action:'plan',staged:true,previous:'daily',question:'2026-12-29 1팀만'}]);
    }finally{
      if(clipboard)Object.defineProperty(navigator,'clipboard',clipboard);
      else Reflect.deleteProperty(navigator,'clipboard');
    }
  });
  test('정산 근거가 없을 때는 금액 0원으로 단정하지 않는다',async()=>{
    setup();
    queueRead({status:'ready',operation:'lookup',title:'정산',task:'A07',feature:'read',
      message:'확정 근거가 없습니다.',steps:[],token:'settle',workflow:{kind:'settlement',subject:'1팀',
        settlement:{totals:{documents:0}},evidence:{counts:{matched:0,difference:0},rows:[],absoluteDifference:0}}});
    send('지난달 1팀 정산 근거 대조');
    await screen.findByText('비교 불가');
    expect(screen.queryByText('0원')).toBeNull();
    expect(analyze).not.toHaveBeenCalled();
  });
  test('한 요청란에서 추가 질문에 답하면 참조만 전달하고 결과 중복 조회와 이전 승인 재사용을 막는다',async()=>{
    api.mockResolvedValueOnce(gap);queueRead(view);queueRead(view);
    setup();
    send('지난달 외부지원 엑셀');
    await screen.findByText(gap.message);
    expect(screen.queryByRole('region',{name:'월별 보고 결과'})).not.toBeInTheDocument();
    send('나간 곳 1팀');
    await screen.findByRole('heading',{name:'690,000원'});
    expect(screen.getByText('출력 확인 필요')).toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    const confirm=()=>screen.getByRole('checkbox',{name:/지원 방향과 출력/});
    const download=()=>screen.getByRole('button',{name:/엑셀 대조/});
    expect(download()).toBeDisabled();
    fireEvent.click(confirm());
    expect(download()).toBeEnabled();
    type('그중 A현장만');
    expect(screen.queryByRole('button',{name:/엑셀 대조/})).not.toBeInTheDocument();
    click('요청하기');
    await screen.findByText('출력 확인 필요');
    expect(confirm()).not.toBeChecked();
    expect(calls()).toEqual([
      {action:'plan',staged:true,question:'지난달 외부지원 엑셀'},
      {action:'plan',staged:true,question:'나간 곳 1팀',previous:'short-lived'},readCall('나간 곳 1팀'),
      {action:'plan',staged:true,question:'그중 A현장만',previous:'next'},readCall('그중 A현장만')
    ]);
    expect(analyze).not.toHaveBeenCalled();
  });
  test('계획 이후 통신 오류는 같은 조회만 재시도하며 Gemini 계획을 다시 만들지 않는다',async()=>{
    queuePlan(view).mockRejectedValueOnce(Object.assign(Error('연결 끊김'),{code:'functions/unavailable'}))
      .mockResolvedValueOnce(view);
    setup();
    const question='지난달 지원 나간 곳 엑셀';
    send(question);
    await screen.findByText('출력 확인 필요');
    expect(calls()).toEqual([{action:'plan',staged:true,question},readCall(question),readCall(question)]);
  });
  test('새 대화와 권한 회수에는 이전 보고서와 참조를 폐기한다',async()=>{
    queueRead(view).mockRejectedValueOnce(Object.assign(Error('직책 변경'),{code:'functions/aborted'}))
      .mockResolvedValueOnce(gap).mockResolvedValueOnce(gap);
    setup();
    send('지난달 지원 나간 곳 엑셀');
    await screen.findByText('출력 확인 필요');
    send('A현장만');
    await screen.findByText('직책 변경');
    expect(screen.queryByText(/690,000/)).toBeNull();
    send('다시 조회');
    await screen.findByText(gap.message);
    click('새 대화');
    send('지금 조회');
    await screen.findByText(gap.message);
    expect(calls().slice(-2)).toEqual([{action:'plan',staged:true,question:'다시 조회'},{action:'plan',staged:true,question:'지금 조회'}]);
  });
  test('문서 계획은 채팅 안에서 첨부를 기다리며 닫은 뒤 이전 조회 조건을 버린다',async()=>{
    api.mockResolvedValueOnce({status:'review',operation:'prepare',task:'A10',feature:'receipt',intake:'receipt',token:'new',
      title:'경비',message:'증빙을 선택하세요',steps:[{id:'attach',label:'증빙 첨부'}]}).mockResolvedValueOnce(gap);
    setup();
    send('영수증 경비입력');
    await screen.findByRole('button',{name:'receipt 문서 검토'});
    expect(screen.queryByLabelText('업무 요청')).toBeNull();
    expect(calls()).toHaveLength(1);
    click('receipt 문서 검토');
    await screen.findByText('결과 확인');
    send('다음 업무');
    await screen.findByText(gap.message);
    expect(calls()[1]).toEqual({action:'plan',staged:true,question:'다음 업무'});
  });
  test('영수증 등록은 별도 검토로 멈추고 버튼을 누를 때 직책과 원본 접근을 다시 확인한다',async()=>{
    api.mockResolvedValueOnce({status:'review',task:'A10',feature:'receipt',message:'검토 전입니다.',title:'경비',
      steps:[{id:'attach',label:'증빙 첨부'},{id:'review',label:'직접 검토'}]}).mockResolvedValueOnce(initial);
    setup();
    send('이 영수증 경비로 올려줘');
    await screen.findByText('검토 필요');
    expect(calls()).toHaveLength(1);
    click('증빙 첨부하기');
    await screen.findByText(/열 수 없는 업무/);
    expect(calls()[1]).toEqual({action:'open',id:'A10'});
    expect(calls()).toHaveLength(2);
    expect(analyze).not.toHaveBeenCalled();
  });
  test('개인정보 요청과 미지원 업무, 권한 밖 응답, 연결 실패에는 다른 분석을 대신 실행하지 않는다',async()=>{
    api.mockResolvedValueOnce({...gap,status:'blocked',token:undefined}).mockResolvedValueOnce({...view,feature:'usage'})
      .mockRejectedValueOnce(Error('Gemini 응답 실패'));
    setup();
    send('010-0000-0001 확인');
    expect(api).not.toHaveBeenCalled();
    send('오늘 날씨');
    await screen.findByText('실행 안 함');
    send('사용량 조회');
    await screen.findByText(/현재 직책으로 사용할 수 없는/);
    send('공수 집계');
    await screen.findByText('Gemini 응답 실패');
    expect(analyze).not.toHaveBeenCalled();
    expect(calls()).toHaveLength(3);
  });
  test('계획 생성 중 새 대화를 열면 늦은 응답을 무시한다',async()=>{
    let finish!:(value:unknown)=>void;
    api.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));
    setup();
    send('업무 요청');
    await waitFor(()=>expect(api).toHaveBeenCalledTimes(1));
    click('새 대화');
    await act(async()=>{finish(view);});
    expect(screen.queryByText('출력 확인 필요')).not.toBeInTheDocument();
    expect(screen.queryByRole('region',{name:'월별 보고 결과'})).not.toBeInTheDocument();
  });

  const report={...view.monthly.report,proof:'p1'};
  const checked={...view,delivery:true,monthly:{...view.monthly,report}};
  const receiptJob={title:'경비 검토',text:'영수증 경비 등록',task:'A10',feature:'receipt',review:true,follow:false};
  const fileJob={text:'지난달 외부지원간곳 1팀 엑셀',task:'A44',feature:'monthlySupport',title:'지원 합계',review:false,follow:false};
  const batch=(jobs:object[])=>({status:'ready',message:'계획',steps:[],title:'복합 업무',batch:{id:'series',jobs}});
  const receiptWait={status:'review',operation:'prepare',task:'A10',feature:'receipt',title:'영수증',
    token:'review1',intake:'receipt',steps:[{id:'attach',label:'증빙 첨부'}],message:'검토 필요'};
  const partCall=(index:number,question:string)=>({action:'plan',part:{id:'series',index},staged:true,question});
  test('복합 요청은 원본 대조와 파일 준비 후 증빙 앞에서 대기하고 사용자 지시로만 다음 조회를 시작한다',async()=>{
    api.mockResolvedValueOnce(batch([fileJob,receiptJob,fileJob]));
    queueRead(checked).mockResolvedValueOnce(report).mockResolvedValueOnce(receiptWait);
    const other={...checked,token:'file2'};
    queueRead(other).mockResolvedValueOnce(report);
    setup();send('1팀 외부지원 엑셀, 영수증 경비 등록, 1팀 외부지원 엑셀');
    await screen.findByRole('button',{name:'검토 보류하고 다음 업무'});
    expect(calls().slice(1)).toEqual([partCall(0,fileJob.text),readCall(fileJob.text),{action:'delivery',token:'next',proof:'p1'},partCall(1,receiptJob.text)]);
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.queryByRole('button',{name:'receipt 문서 검토'})).toBeNull();
    click('검토 보류하고 다음 업무');
    await screen.findByText('3개 중 2개 완료');
    expect(calls().slice(-3)).toEqual([partCall(2,fileJob.text),readCall(fileJob.text),{action:'delivery',token:'file2',proof:'p1'}]);
    fireEvent.click(screen.getByRole('button',{name:/경비 검토.*직접 검토/}));
    click('증빙 첨부하기');
    click('receipt 문서 검토');
    await screen.findByText('검토 종료');
    expect(analyze).not.toHaveBeenCalled();
    expect(api).toHaveBeenCalledTimes(8);
  });
  test('두 번째 업무 조회와 파일 대조가 각각 끊겨도 마친 업무와 파일 생성을 반복하지 않는다',async()=>{
    const second={...fileJob,text:'그중 A현장만 엑셀',follow:true};
    const lost=Object.assign(Error('일시 단절'),{code:'functions/unavailable'});
    api.mockResolvedValueOnce(batch([fileJob,second,receiptJob]));
    queueRead(checked).mockResolvedValueOnce(report);
    queuePlan(checked).mockRejectedValueOnce(lost).mockResolvedValueOnce({...checked,token:'two'})
      .mockRejectedValueOnce(lost).mockResolvedValueOnce(report).mockResolvedValueOnce(receiptWait);
    setup();send('외부지원 엑셀, 그중 A현장만 엑셀, 영수증 경비 등록');
    await screen.findByText('3개 중 2개 완료',{},{timeout:3500});
    const proof={action:'delivery',token:'two',proof:'p1'};
    expect(calls().slice(1)).toEqual([partCall(0,fileJob.text),readCall(fileJob.text),{...proof,token:'next'},
      partCall(1,second.text),readCall(second.text),readCall(second.text),proof,proof,partCall(2,receiptJob.text)]);
    expect(buildMonthly).toHaveBeenCalledTimes(2);
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.getByRole('button',{name:/경비 검토.*직접 검토/})).toBeEnabled();
  });
  test('복합 업무의 첫 조회가 중단되면 늦은 응답과 나머지 작업을 차단한다',async()=>{
    let resolve!:(value:unknown)=>void;
    api.mockResolvedValueOnce(batch([fileJob,receiptJob])).mockReturnValueOnce(new Promise(r=>{resolve=r;}));
    setup();send('복합 업무');
    await screen.findByText('남은 업무 중단');
    await waitFor(()=>expect(api).toHaveBeenCalledTimes(2));
    click('남은 업무 중단');
    await act(async()=>{resolve(checked);});
    expect(api).toHaveBeenCalledTimes(2);
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.queryByText('증빙 첨부하기')).toBeNull();
    click('남은 요청 수정');
    expect(screen.getByLabelText('업무 요청')).toHaveValue([fileJob.text,receiptJob.text].join(', '));
  });
  test('첫 파일 대조 실패 시 다음 업무를 자동으로 호출하지 않는다',async()=>{
    api.mockResolvedValueOnce(batch([fileJob,receiptJob]));
    queueRead(checked).mockResolvedValueOnce({...report,proof:'changed'});
    setup();send('복합 엑셀');
    await screen.findByText(/대조한 원본이 달라/);
    expect(api).toHaveBeenCalledTimes(4);
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.queryByText('증빙 첨부하기')).toBeNull();
  });
  test('허용되지 않은 복합 계획은 첫 업무도 실행하지 않는다',async()=>{
    api.mockResolvedValueOnce(batch([fileJob,{...receiptJob,feature:'worker'}]));
    setup();send('외부지원 엑셀과 작업자 등록');
    await screen.findByRole('alert');
    expect(api).toHaveBeenCalledTimes(1);
  });
  test('마지막 업무 후 전달 직전 원본을 확인할 수 없으면 자료와 처리 중 표시를 모두 거둔다',async()=>{
    const first={...fileJob,text:'1팀 지원 엑셀 저장하고,'};
    const second={task:'A01',feature:'read',text:'급여 메뉴 찾아줘',title:'메뉴 찾기',follow:false,review:false};
    api.mockResolvedValueOnce(batch([first,second]));
    queueRead(checked).mockResolvedValueOnce(report)
      .mockResolvedValueOnce({...second,status:'ready',operation:'lookup',steps:[],token:'last'})
      .mockRejectedValueOnce(new Error('마지막 원본 조회 중 연결이 끊어졌습니다.'));
    setup();send(first.text+' '+second.text);
    await screen.findByText(/마지막 원본 조회 중 연결이 끊어졌습니다/);
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.queryByRole('button',{name:/엑셀 받기/})).toBeNull();
    expect(screen.queryByText('처리 중')).toBeNull();
  });
  test('명시한 단일 파일 저장은 남은 조회와 파일 재검증 뒤 한 번만 실행한다',async()=>{
    const first={...fileJob,text:'1팀 지원 엑셀 저장해줘'};
    const second={task:'A01',feature:'read',text:'급여 메뉴 찾아줘',title:'메뉴 찾기',follow:false,review:false};
    api.mockResolvedValueOnce(batch([first,second]));
    queueRead(checked).mockResolvedValueOnce(report).mockResolvedValueOnce({...second,status:'ready',operation:'lookup',steps:[],token:'last'}).mockResolvedValueOnce(report);
    setup();send('엑셀 저장해줘, 메뉴 찾아줘');
    await screen.findByText('2개 중 2개 완료');
    expect(calls().slice(-2)).toEqual([partCall(1,second.text),{action:'delivery',token:'next',proof:'p1'}]);
    expect(saveAs).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button',{name:/메뉴 찾기.*완료/}));
    fireEvent.click(screen.getByRole('button',{name:/지원 합계.*완료/}));
    expect(screen.getByRole('button',{name:'엑셀 다시 받기'})).toBeEnabled();
  });
  const cardPlan={status:'review',task:'A19',feature:'cardCheck',title:'카드 대조',message:'검토',steps:[],
    operation:'prepare',inlineTool:true,token:'test-turn'};
  const cardQuery='2026년 11월 가상 건설 카드 끝자리 0102 명세와 청구 대조';
  test('복합 예시는 요청만 채우고 확인한 카드와 두 견적 버전을 원본에서 순서대로 자동 대조한다',async()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    render(<AiWorkspace client={props.client} features={['workHub','read','cardCheck','estimateDiff']}/>);
    click('카드 명세 · 견적 비교');
    expect((screen.getByLabelText('업무 요청') as HTMLTextAreaElement).value).toContain('0102');
    expect(api).not.toHaveBeenCalled();
    const estimate={...cardPlan,task:'A23',feature:'estimateDiff',title:'견적 비교',token:'other'};
    const snapshot={id:'estimate',title:'가상 견적서',label:'v1',total:11000,subtotal:10000,tax:1000,items:[]};
    api.mockResolvedValueOnce(batch([{...cardPlan,review:true,text:cardQuery},
      {...estimate,review:true,text:'가상 견적서 v1과 현재 저장본을 비교해줘'}]))
      .mockResolvedValueOnce(cardPlan)
      .mockResolvedValueOnce({company:[{id:'c',label:'가상 건설'}],card:[{id:'x',label:'카드 1 · •••• 0102',group:'c'}]})
      .mockResolvedValueOnce({title:'조회한 카드',metrics:[['차이','5,000원']],columns:[],rows:[],note:'대조 완료'})
      .mockResolvedValueOnce(estimate)
      .mockResolvedValueOnce({estimate:[{id:'estimate',label:'가상 견적서'}]})
      .mockResolvedValueOnce({base:[{id:'v1',label:'v1'}],snapshot:[{id:'current',label:'현재 저장본'}]})
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce({...snapshot,label:'현재 저장본',total:16500,subtotal:15000,tax:1500});
    click('요청하기');
    await screen.findByText('2개 중 2개 완료');
    expect(calls().map((x:any)=>x.action)).toEqual(['plan','plan','options','check','plan','options','details','check','check']);
    expect(screen.getByRole('button',{name:/카드 대조.*5,000원/})).toBeEnabled();
    expect(screen.getByRole('button',{name:/견적 비교.*5,500원/})).toBeEnabled();
  });
  const cardSetup=()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    render(<AiWorkspace client={props.client} features={['workHub','read','cardCheck']}/>);
    api.mockResolvedValueOnce(cardPlan);
  };
  test('대화에서 현재 업무 목록과 권한을 다시 대조하고 카드 조회 결과만 대화로 돌려준다',async()=>{
    cardSetup();
    api.mockResolvedValueOnce({...initial,items:[{...a,id:'A19',feature:'cardCheck'}]})
      .mockResolvedValueOnce({company:[{id:'c',label:'가상 건설'}],card:[{id:'x',label:'카드 1 · •••• 0102',group:'c'}]})
      .mockResolvedValueOnce({title:'조회한 카드',metrics:[['차이','5,000원']],columns:[],rows:[],note:'대조 완료'});
    send(cardQuery);
    await screen.findByText('5,000원');
    expect(calls().map((x:any)=>x.action)).toEqual(['plan','list','options','check']);
    expect(calls()[3]).toMatchObject({kind:'cardCheck',data:{company:'c',card:'x',month:'2026-11'}});
    click('대화로 돌아가기');
    expect(await screen.findByText('조회한 카드 · 차이 5,000원')).toBeVisible();
    expect(screen.getByLabelText('업무 요청')).toBeVisible();
    expect(calls()).toHaveLength(4);
  });
  test('열기 전에 권한이 변경된 업무를 실행하지 않는다',async()=>{
    cardSetup();
    api.mockResolvedValueOnce(initial);
    send(cardQuery);
    await screen.findByText('현재 열 수 없는 업무입니다.');
    expect(calls()).toHaveLength(2);
  });
  const prepareTransferPlan=()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    const totals=['2026-11','2026-12','2027-01'].map((month,i)=>({month,amount:100,count:1,afterCount:1,moved:i?100:0,
      changed:i?1:0,fixed:i?0:1,held:0,teams:[{team:'1팀',before:100,after:i?0:100},{team:'2팀',before:0,after:i?100:0}]}));
    const plan={day:'2026-12-01',from:'1팀',to:'2팀',reverse:false,views:[{
      id:'room',name:'가상 숙소',kind:'room',hold:'',limit:'2027-01-31',totals,before:[],after:[],entries:totals.map(t=>({
        month:t.month,amount:100,label:'월세',reason:'변경',state:t.moved?'move':'fixed',from:'1팀',moved:t.moved,
        parts:[{team:t.moved?'2팀':'1팀',amount:100,start:t.month+'-01',end:t.month+'-28'}]}))}]};
    const question='12월 1일부터 숙소 청구팀을 1팀에서 2팀으로 바꾸는 변경안 보여줘';
    const queue=queueRead({title:'가상 변경안',message:'미리보기',steps:[],status:'ready',operation:'lookup',task:'A41',
      feature:'billingTransfer',transferReview:true,token:'one',workflow:{kind:'transfer',plan}});
    return {queue,question,plan};
  };
  test('청구팀 검토 요청을 중지하면 실행 시간과 검토 화면이 늦은 응답으로 바뀌지 않는다',async()=>{
    const {queue,question,plan}=prepareTransferPlan();
    let finish!:(v:unknown)=>void;
    queue.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    render(<AiWorkspace client={props.client} features={['workHub','read','cardCheck','save','lodging','billingTransfer']}/>);
    send(question);
    await screen.findByRole('button',{name:'청구팀 변경 승인 검토'});
    click('청구팀 변경 승인 검토');
    await screen.findByRole('button',{name:'응답 표시 중지'});
    click('응답 표시 중지');
    const trace=screen.getByLabelText('실행 기록');
    expect(trace).toHaveAttribute('data-state','stopped');
    const last=trace.textContent;
    await act(async()=>{finish({id:'late',plan,expires:Date.now()+600000});await new Promise(resolve=>setTimeout(resolve,360));});
    expect(trace.textContent).toBe(last);
    expect(calls()).toHaveLength(3);
  });
  test('대화의 변경안은 토큰으로만 재검토하고 별도 승인과 영수증을 대화에 연결한다',async()=>{
    const {queue,question,plan}=prepareTransferPlan();
    queue
      .mockResolvedValueOnce({id:'approval',plan,expires:Date.now()+600000})
      .mockResolvedValueOnce({id:'approval',plan,savedAt:Date.now(),verified:true});
    render(<AiWorkspace client={props.client} features={['workHub','read','cardCheck','save','lodging','billingTransfer']}/>);
    send(question);
    await screen.findByRole('button',{name:'청구팀 변경 승인 검토'});
    expect(calls()).toEqual([{action:'plan',staged:true,remember:true,question},readCall(question)]);
    click('청구팀 변경 승인 검토');
    const approve=await screen.findByRole('button',{name:'승인 후 가상 원장 반영'});
    expect(approve).toBeDisabled();
    expect(calls()[2]).toEqual({action:'transferReview',token:'one'});
    fireEvent.click(screen.getByRole('checkbox',{name:/금액을 확인/}));
    expect(approve).toBeEnabled();
    expect(calls()).toHaveLength(3);
    fireEvent.click(approve);
    await screen.findByText(/변경 저장 완료/);
    expect(calls()[3]).toEqual({action:'confirm',id:'approval',confirmed:true});
    click('대화에서 결과 보기');
    expect(await screen.findByText(/결과 대조 완료 · 처리 번호 approval/)).toBeVisible();
    expect(calls()).toHaveLength(4);
  });

  const point={id:'entry',version:'rev1',state:'planned',task:'A44',title:'월별 지원 노무내역서',
    detail:'2026-12 · 외부지원 · 1팀 · 엑셀',created:1000,expires:605000000,mode:'read'};
  const ref={id:'entry',version:'rev1'};
  const setupMemory=()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    jest.mocked(saveAs).mockClear();
    jest.mocked(buildMonthly).mockReset().mockImplementation(async(_desk,_report,verify)=>{
      await verify();return {name:'재개.xlsx',blob:new Blob(['verified'])};
    });
    return render(<AiWorkspace client={props.client} features={['workHub','read','save','support','monthlySupport','export','receipt']}/>);
  };
  const savedPoint={...point,version:'rev2',state:'paused'};
  const updated={...point,version:'rev3'};
  const reissue=()=>{
    api.mockResolvedValueOnce({status:'ready',operation:'report',task:'A44',feature:'monthlySupport',
      title:point.title,steps:view.steps,readTicket:'fresh',point:updated})
      .mockResolvedValueOnce({...checked,point:{...updated,state:'checked'}}).mockResolvedValueOnce(report);
  };
  test('Gemini 중단 시 계획에서 조건만 받아 보관하고 재개 버튼을 눌러야 새 원장과 파일을 읽는다',async()=>{
    setupMemory();
    let release!:(value:unknown)=>void;
    api.mockReturnValueOnce(new Promise(resolve=>{release=resolve;})).mockResolvedValueOnce({point:savedPoint});
    send('지난달 외부지원간 엑셀로 저장해줘');
    click('작업 중단');
    await act(async()=>{release({point,readTicket:'old',task:'A44',feature:'monthlySupport',status:'ready'});});
    const next=await screen.findByRole('button',{name:'중단한 업무 재개'});
    expect(calls()).toEqual([{action:'plan',question:'지난달 외부지원간 엑셀로 저장해줘',remember:true,staged:true},
      {action:'pauseChat',...ref}]);
    expect(saveAs).not.toHaveBeenCalled();
    reissue();
    fireEvent.click(next);
    await screen.findByText('파일 준비 완료');
    expect(calls().slice(2)).toEqual([{action:'resumeChat',id:'entry',version:'rev2'},
      {action:'plannedRead',ticket:'fresh',question:'저장한 조건으로 다시 조회'},
      {action:'delivery',token:'next',proof:'p1'}]);
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.getByText('재개.xlsx')).toBeVisible();
  });
  test('새로 연 대화에서 중단한 요청을 말로 선택하고 다시 읽은 뒤에만 다음 지시를 전달한다',async()=>{
    setupMemory();
    api.mockResolvedValueOnce({items:[{...point,id:'other',state:'checked'},savedPoint]});
    reissue();
    send('아까 중단한 업무 이어서 해줘');
    await screen.findByText('재개.xlsx');
    expect(calls()[1]).toEqual({action:'resumeChat',id:'entry',version:'rev2'});
    api.mockResolvedValueOnce(gap);
    send('그중 A현장만');
    await screen.findByText(gap.message);
    expect(calls()[4]).toMatchObject({previous:'next',question:'그중 A현장만',remember:true});
  });
  test('이전 업무에서 조건만 바꾸면 원문과 과거 승인 대신 선택한 참조와 새 조건을 보낸다',async()=>{
    setupMemory();
    api.mockResolvedValueOnce({items:[point]}).mockResolvedValueOnce(gap);
    click('이전 대화');
    fireEvent.click(await screen.findByRole('button',{name:'조건 바꿔 요청'}));
    expect(calls()).toHaveLength(1);
    expect(screen.getByLabelText('업무 요청')).toHaveFocus();
    send('이번 달만');
    await screen.findByText(gap.message);
    expect(calls()[1]).toEqual({action:'plan',staged:true,remember:true,question:'이번 달만',reference:'entry',version:'rev1'});
  });
  test('기억을 끈 새 요청은 보관 지시 없이 실행하고 삭제는 확인한 대화 버전에만 적용한다',async()=>{
    setupMemory();
    api.mockResolvedValueOnce(gap).mockResolvedValueOnce({items:[point],snapshot:'before'}).mockResolvedValueOnce({items:[]});
    fireEvent.click(screen.getByRole('checkbox',{name:'조건 기억'}));
    send('지난달 외부지원');
    await screen.findByText(gap.message);
    expect(calls()[0]).toEqual({action:'plan',staged:true,question:'지난달 외부지원'});
    click('이전 대화');
    fireEvent.click(await screen.findByRole('button',{name:point.title+' 기억 삭제'}));
    click('취소');expect(calls()).toHaveLength(2);
    click('기억 전체 삭제');click('삭제 확인');
    await screen.findByText('기억한 대화가 없습니다.');
    expect(calls()[2]).toEqual({action:'clearChats',snapshot:'before'});
  });

  test('만료·권한 변경·참조 불일치 시 원본 읽기나 이전 결과 재전달을 차단한다',async()=>{
    setupMemory();
    api.mockResolvedValueOnce({items:[savedPoint]}).mockResolvedValueOnce({
      status:'ready',operation:'report',task:'A44',feature:'monthlySupport',title:point.title,steps:view.steps,
      readTicket:'wrong',point:{...updated,id:'another'}});
    send('중단한 작업 재개해줘');
    expect(await screen.findByRole('alert')).toHaveTextContent(/전달을 멈췄습니다/);
    expect(calls()).toHaveLength(2);expect(saveAs).not.toHaveBeenCalled();
    api.mockResolvedValueOnce({items:[]});
    send('아까 정산에서 1팀만');
    await screen.findByText(/이어갈 조건을 찾지 못했습니다/);
    expect(calls()[2]).toEqual({action:'history'});
  });
  test('이전 검토 화면은 첨부와 승인 없이 다시 열며 등록 API를 호출하지 않는다',async()=>{
    setupMemory();
    const item={...point,task:'A10',mode:'review',title:'경비 등록 검토',state:'review'};
    api.mockResolvedValueOnce({items:[item]}).mockResolvedValueOnce({
      point:{...item,version:'new'},status:'review',intake:'receipt',operation:'prepare',task:'A10',
      token:'review',feature:'receipt',steps:[],title:item.title,message:'증빙을 선택해 주세요.'});
    click('이전 대화');
    fireEvent.click(await screen.findByRole('button',{name:'검토 다시 열기'}));
    await screen.findByText('receipt 문서 검토');
    expect(calls()).toEqual([{action:'history'},{action:'resumeChat',...ref}]);
  });
  test('다시 비교는 재검증한 카드 조건만 넘기며 신규 승인이나 저장을 보내지 않는다',async()=>{
    window.history.replaceState({},'','/reports/ai-workspace');
    const selected={...point,task:'A19',mode:'comparison',state:'checked',title:'카드 명세와 청구 대조'};
    const values={company:'c',card:'x',month:'2026-11'};
    api.mockResolvedValueOnce({items:[selected]})
      .mockResolvedValueOnce({...cardPlan,point:{...selected,version:'new'},comparison:values})
      .mockResolvedValueOnce({...initial,items:[{...a,id:'A19',feature:'cardCheck'}]})
      .mockResolvedValueOnce({company:[{id:'c',label:'가상 건설'}],card:[{id:'x',label:'검증 카드',group:'c'}]})
      .mockResolvedValueOnce({title:'다시 조회한 카드',metrics:[['차이','5,000원']],columns:[],rows:[],note:'완료'});
    render(<AiWorkspace client={props.client} features={['workHub','read','cardCheck','save']}/>);
    click('이전 대화');
    fireEvent.click(await screen.findByRole('button',{name:'다시 비교'}));
    await screen.findByText('5,000원');
    expect(calls().map((x:any)=>x.action)).toEqual(['history','resumeChat','list','options','check']);
    expect(calls()[4]).toMatchObject({kind:'cardCheck',data:values});
  });
  test('이 탭의 기억 끄기는 새로고침 후에도 유지되며 요청 문구는 브라우저에 저장하지 않는다',async()=>{
    const {unmount}=setupMemory();
    fireEvent.click(screen.getByRole('checkbox',{name:'조건 기억'}));
    unmount();
    setupMemory();
    expect(screen.getByRole('checkbox',{name:'조건 기억'})).not.toBeChecked();
    expect(sessionStorage.getItem('cy.chat.disableMemory')).toEqual('yes');
  });
  test('파일 확인에도 원본을 다시 대조하며 사용자 파일과 파일명은 서버로 보내지 않는다',async()=>{
    setup();
    queueRead(checked).mockResolvedValueOnce(report).mockResolvedValueOnce(report);
    send('지난달 외부지원간 노무내역서를 엑셀로 정리해 줘');
    const picker=await screen.findByLabelText(/저장 파일 확인/);
    fireEvent.change(picker,{target:{files:[new File(['wrong'],'my-copy.xlsx')]}});
    expect(await screen.findByText(/선택한 파일이 결과와 다릅니다/)).toBeVisible();
    expect(screen.getByText('저장 파일 불일치')).toBeVisible();
    expect(calls()[3]).toEqual({action:'delivery',token:'next',proof:'p1'});
    expect(saveAs).not.toHaveBeenCalled();
  });
  test('가상 엑셀 저장은 동의 값을 만들어 내지 않고 원장 재조회 뒤 한 번만 요청한다',async()=>{
    setup();
    queueRead(checked).mockResolvedValueOnce(report);
    send('지난달 외부지원간 노무내역서 엑셀로 저장해 줘');
    await screen.findByText('다운로드 요청됨');
    expect(screen.getByText('가상_1팀.xlsx')).toBeVisible();
    expect(buildMonthly).toHaveBeenCalledTimes(1);
    expect(saveAs).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('checkbox',{name:/지원 방향과 출력/})).toBeNull();
    expect(calls()[2]).toEqual({action:'delivery',token:'next',proof:'p1'});
    expect(calls()).toHaveLength(3);
    expect(screen.getByText(/기기 저장 여부/)).toBeVisible();
    type('그중 3팀만');
    expect(screen.queryByText('가상_1팀.xlsx')).toBeNull();
  });
  test('링크만 받고 다시 요청할 때 원본이 바뀌면 직전 엑셀을 폐기한다',async()=>{
    setup();
    queueRead(checked).mockResolvedValueOnce(report)
      .mockRejectedValueOnce(Object.assign(Error('권한이 회수되었습니다.'),{code:'functions/permission-denied'}));
    send('지난달 외부지원간 노무내역서 엑셀로 정리해 줘');
    await screen.findByText('파일 준비 완료');
    expect(saveAs).not.toHaveBeenCalled();
    click('엑셀 받기');
    await screen.findByText('권한이 회수되었습니다.');
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.queryByText('가상_1팀.xlsx')).toBeNull();
    expect(screen.queryByText(/690,000/)).toBeNull();
  });
  test('원본 대조 전에 결과 금액이 달라지면 다운로드도 파일 전달도 하지 않는다',async()=>{
    setup();
    queueRead(checked).mockResolvedValueOnce({...report,amount:9000});
    send('지난달 외부지원간 엑셀 저장해줘');
    await screen.findByText(/대조한 원본이 달라/);
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.queryByText('가상_1팀.xlsx')).toBeNull();
  });
  test('확인 중 작업 중단 후 늦게 돌아온 응답은 저장을 유발하지 않는다',async()=>{
    setup();
    let done!:(v:unknown)=>void;
    queueRead(checked).mockReturnValueOnce(new Promise(resolve=>{done=resolve;}));
    send('지난달 외부지원간 엑셀 저장해줘');
    await waitFor(()=>expect(calls()).toHaveLength(3));
    click('작업 중단');
    await act(async()=>{done(report);});
    expect(screen.getByRole('alert')).toHaveTextContent(/중단/);
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.queryByText('가상_1팀.xlsx')).toBeNull();
  });
  test('실제 응답 전에 다음 단계를 완료하지 않고 새 대화나 중단 뒤 도착한 원장을 무시한다',async()=>{
    setup();
    let respond!:(v:unknown)=>void;
    queuePlan(checked).mockReturnValueOnce(new Promise(resolve=>{respond=resolve;}));
    send('지난달 외부지원간 엑셀 저장해줘');
    await waitFor(()=>expect(calls()).toHaveLength(2));
    const track=screen.getByRole('region',{name:'실행 기록'});
    expect(track).toHaveTextContent('월별 일보 조회와 현장별 집계');
    expect(track).not.toHaveTextContent('상세 내역과 합계 검증');
    expect(screen.queryByText('가상_1팀.xlsx')).toBeNull();
    click('작업 중단');
    await act(async()=>{respond(checked);});
    expect(track).toHaveTextContent('중단');
    expect(buildMonthly).not.toHaveBeenCalled();
    expect(saveAs).not.toHaveBeenCalled();
    click('새 대화');
    expect(screen.queryByRole('region',{name:'실행 기록'})).toBeNull();
  });
  test('상세와 전체가 다르면 파일, 승인 및 요약 전달을 모두 차단한다',async()=>{
    setup();
    queueRead({...checked,monthly:{...checked.monthly,report:{...report,amount:700000}}});
    send('지난달 외부지원간 엑셀 저장해줘');
    await screen.findByText(/상세 합계가 일치하지 않아/);
    expect(screen.getByRole('region',{name:'실행 기록'})).toHaveTextContent('실패');
    expect(calls()).toHaveLength(2);
    expect(screen.queryByText(/700,000/)).toBeNull();
    expect(buildMonthly).not.toHaveBeenCalled();
    expect(saveAs).not.toHaveBeenCalled();
  });
  test('계획에 다른 업무 응답이 섞이면 확인이나 전달을 허용하지 않는다',async()=>{
    setup();
    queuePlan(checked).mockResolvedValueOnce({...checked,task:'A41'});
    send('지난달 지원 내역');
    await screen.findByText(/상세 합계가 일치하지 않아/);
    expect(buildMonthly).not.toHaveBeenCalled();
  });
  test('빈 결과는 파일 생성을 생략하고 다음 요청에서 남은 데이터가 없다',async()=>{
    setup();
    queueRead({...view,monthly:{...view.monthly,report:{...report,count:0,workers:0,days:0,amount:0,sheets:[]}}});
    send('지난달 3팀 외부지원간 엑셀 저장해줘');
    await screen.findByText('조회 0건');
    expect(buildMonthly).not.toHaveBeenCalled();
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.queryByRole('button',{name:/엑셀 받기/})).toBeNull();
  });
});
