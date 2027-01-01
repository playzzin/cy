import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import type {WorkspaceClient} from './service';
import {callAgent} from './AgentAccess';
import {AiWorkspace} from './AiWorkspace';
import {AgentOperations} from './AgentOperations';
import {ScreenTasks} from './ScreenTasks';
import type {HubItem} from './workHubModel';
import {TaskMenu} from './WorkspaceTools';
jest.mock('./operations',()=>({...jest.requireActual('./operations'),isLab:true}));
jest.mock('./AgentAccess',()=>({
  callAgent:jest.fn(),featureLabels:{receipt:'영수증 경비입력',worker:'신분증 작업자 등록',receivable:'완납·미수금 추적',dailyEdit:'일보 수정 점검'}
}));
jest.mock('./AgentReviews',()=>()=>null);
jest.mock('./AgentIntakePanel',()=>({AgentIntakePanel:()=>null}));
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
  api.mockReset();
  window.history.replaceState({},'','/reports/ai-workspace?hub=all');
});
const select=async (id='A17')=>{
  await screen.findByRole('option',{name:/완납/});
  fireEvent.change(screen.getByLabelText('업무 목록'),{target:{value:id}});
};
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
