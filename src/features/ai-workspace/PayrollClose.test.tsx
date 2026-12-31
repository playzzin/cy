import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {PayrollClose} from './PayrollClose';
import {allowPayroll,payrollIntent} from './payrollCloseModel';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const api=jest.mocked(callAgent);
const filter={month:'2026-12',teamId:'all'};
const desk={teams:[{name:'1팀',id:'t1'}],sampleMonth:filter.month,canSave:true,recent:[]};
const row={id:'i',code:'filing',team:'1팀',name:'가상 하늘',state:'검토',title:'수기 신고 대조',detail:'수기 0원'};
const view={...filter,label:'전체 팀',people:3,affected:2,held:0,
  byTeam:[{id:'t1',name:'1팀',people:3,affected:2,count:2}],
  findings:[row,{...row,id:'j',code:'days',name:'가상 달',title:'공수 대조',detail:'일보 1공수'}]};
const proof={...filter,id:'s',at:Date.now()};
const review={view,proof,expires:Date.now()+600000};
const btn=(name:RegExp|string)=>screen.getByRole('button',{name});
const open=async()=>{
  api.mockResolvedValueOnce(desk).mockResolvedValueOnce(review);
  render(<PayrollClose close={jest.fn()}/>);
  await screen.findByText('수기 0원');
};
afterEach(()=>{api.mockReset();});
test('권한과 급여 마감 질문을 구분한다',()=>{
  expect(allowPayroll(['read','wageSource','declaration','payrollClose'])).toBe(true);
  expect(allowPayroll(['read','payrollClose'])).toBe(false);
  expect(payrollIntent('지난달 1팀 급여 마감 도와줘')).toBe(true);
  expect(payrollIntent('팀 정산 마감 전날')).toBe(false);
});
test('자연어로 고른 월과 팀을 먼저 대조하고 보관 권한을 구분한다',async()=>{
  const choice={...filter,teamId:'t1'};
  api.mockResolvedValueOnce({...desk,canSave:false}).mockResolvedValueOnce(choice).mockResolvedValueOnce(review);
  render(<PayrollClose command="1팀 급여 마감" close={jest.fn()}/>);
  await screen.findByText('수기 0원');
  expect(api).toHaveBeenNthCalledWith(2,{action:'parse',question:'1팀 급여 마감'},'aiAgentPayrollClose');
  expect(api).toHaveBeenLastCalledWith({action:'preview',...choice},'aiAgentPayrollClose');
  expect(screen.queryByText('점검 보관')).not.toBeInTheDocument();
});
test('신고·팀 필터와 검색, 확인 건의 원본만 조회, 조건 변경 시 금액 제거',async()=>{
  await open();
  fireEvent.click(btn('신고 1'));
  expect(screen.queryByText('공수 대조')).not.toBeInTheDocument();
  api.mockResolvedValueOnce({id:'i',lines:[{title:'수기 신고 우선',ref:'F001',value:'0원'}],advice:'퇴사월 확인'});
  fireEvent.click(btn(/가상 하늘/));
  await screen.findByText('F001');
  expect(api).toHaveBeenLastCalledWith({action:'source',proof,issueId:'i'},'aiAgentPayrollClose');
  fireEvent.change(screen.getByLabelText('이름·팀 검색'),{target:{value:'가상 달'}});
  fireEvent.click(btn('필터 초기화'));
  expect(screen.queryByText('F001')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('소속 팀'),{target:{value:'t1'}});
  expect(screen.queryByText('수기 0원')).not.toBeInTheDocument();
  api.mockResolvedValueOnce({...review,view:{...view,people:0}});
  fireEvent.click(btn('급여 점검'));
  await screen.findByText(/가상 원장이 없습니다/);
  expect(api).toHaveBeenLastCalledWith({action:'preview',...filter,teamId:'t1'},'aiAgentPayrollClose');
});
test('Gemini 실패 후 대조 결과 유지, 성공 시에만 순서 변경',async()=>{
  await open();
  api.mockRejectedValueOnce(new Error('Gemini 일시 오류'));
  fireEvent.click(btn('Gemini 확인 순서 추천'));
  await screen.findByText(/Gemini 일시 오류/);
  expect(screen.getByText('수기 0원')).toBeVisible();
  api.mockResolvedValueOnce([{code:'days',text:'공수 먼저'},{code:'filing',text:'신고 확인'}]);
  fireEvent.click(btn('Gemini 확인 순서 추천'));
  await screen.findByText(/공수 먼저/);
  expect(screen.getAllByRole('button',{name:/원본 확인/})[0]).toHaveTextContent('가상 달');
  expect(api).toHaveBeenLastCalledWith({action:'guide',proof},'aiAgentPayrollClose');
});
test('확인 후에만 보관하고 최신 원장과 다시 비교한다',async()=>{
  await open();
  fireEvent.click(btn('점검 보관'));fireEvent.click(btn('취소'));expect(api).toHaveBeenCalledTimes(2);
  api.mockResolvedValueOnce({id:'x',at:Date.now()});
  fireEvent.click(btn('점검 보관'));fireEvent.click(btn('내 점검함에 보관'));
  await screen.findByText(/급여 원장은 그대로/);
  expect(api).toHaveBeenLastCalledWith({action:'save',proof,confirmed:true},'aiAgentPayrollClose');
  fireEvent.click(btn('내 점검함 1'));
  api.mockResolvedValueOnce({...review,changed:true,view:{...view,findings:[],affected:0}});
  fireEvent.click(btn(/2026-12 · 전체 팀/));
  await screen.findByText(/최신 결과를 표시/);
  expect(screen.queryByText('수기 0원')).not.toBeInTheDocument();
});
test('자료가 없는 월과 차이가 없는 월을 다른 문구로 안내한다',async()=>{
  api.mockResolvedValueOnce(desk).mockResolvedValueOnce({...review,view:{...view,affected:0,findings:[]}});
  render(<PayrollClose close={jest.fn()}/>);
  await screen.findByText(/차이가 발견되지 않았습니다/);
  expect(screen.queryByText('Gemini 확인 순서 추천')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('급여월'),{target:{value:'2026-11'}});
  api.mockResolvedValueOnce({...review,view:{...view,people:0,findings:[]}});
  fireEvent.click(btn('급여 점검'));
  await screen.findByText(/가상 원장이 없습니다/);
  expect(screen.queryByText('점검 보관')).not.toBeInTheDocument();
});
test.each(['원장 또는 권한이 변경되었습니다. 다시 점검하세요.','소속 권한 오류'])('오래된 원본·권한에 대한 결과 닫기 %s',async reason=>{
  await open();
  api.mockRejectedValueOnce(new Error(reason));fireEvent.click(btn(/가상 하늘/));
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent(reason));
  expect(screen.queryByText('수기 0원')).not.toBeInTheDocument();
});
