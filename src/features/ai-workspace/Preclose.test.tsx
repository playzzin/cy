import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {callAgent} from './AgentAccess';
import {Preclose} from './Preclose';
import {initialSettings,isAllowed,precloseIntent} from './precloseModel';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const backend=jest.mocked(callAgent);
const at=Date.parse('2026-09-29T03:00:00Z');
const desk={teams:[{id:'t1',name:'가상1팀'},{id:'t2',name:'가상2팀'}],company:'가상 회사',enabled:true,results:[],plans:[]};
const item={at:'2026-09-20T00:00:00Z',reports:1,workers:3,bills:1};
const example={id:'report1',stamp:'first',teamId:'all',label:'전체 팀',month:'2026-09',mode:'once',at,
  confirmed:1,drafts:1,count:2,total:2,available:true,changed:[
    {...item,...desk.teams[0],state:'confirmed',issues:[{group:'rate',label:'A현장',saved:'210,000원',live:'230,000원',reason:'단가 차이'}]},
    {...item,...desk.teams[1],state:'draft',issues:[{group:'pay',label:'지급 행 누락 후보',saved:'2명 근무',live:'1명 미확인',reason:'지급 행 없음'}]}]};
const proof={id:'proof1',c:initialSettings,due:{at,month:'2026-09',closing:'2026-09-30'},example};
const open=async()=>{
  backend.mockResolvedValueOnce(desk).mockResolvedValueOnce(proof);
  render(<MemoryRouter><Preclose close={jest.fn()}/></MemoryRouter>);
  await screen.findByText('230,000원');
};
const btn=(name:string)=>screen.getByRole('button',{name});
beforeEach(()=>{backend.mockReset();window.history.replaceState(null,'','/reports/ai-workspace?routine=preclose');});
test('브라우저 뒤로가기에서 검증한 월과 팀 조건만 복원',async()=>{
  window.history.replaceState(null,'','/reports/ai-workspace?routine=preclose&checkMonth=2026-09&checkTeam=t2');
  await open();
  expect(backend).toHaveBeenLastCalledWith({action:'preview',settings:{...initialSettings,teamId:'t2'}},'aiAgentPreclose');
});
test('검토와 기존 업무 구분, 기능 설정·예약 권한 검사',()=>{
  expect(precloseIntent('정산 마감 전날 공수와 청구 차이 확인해줘')).toBe(true);
  expect(precloseIntent('지난달 확정 정산에 저장된 일보·지원비 근거를 점검해줘')).toBe(false);
  expect(isAllowed(['read','save','preclose'])).toBe(false);
  expect(isAllowed(['read','save','schedule','preclose'])).toBe(true);
});
test('팀별 확정과 미확정 결과, 원본 범위 및 필터. 추천으로 저장되지 않음',async()=>{
  await open();
  expect(screen.getByRole('link',{name:'2026-09 가상1팀 정산 원본 열기'})).toHaveAttribute('href','/payroll/team-settlement?month=2026-09&teamId=t1');
  expect(screen.getByText('확정')).toBeInTheDocument();
  expect(screen.getByText('미확정')).toBeInTheDocument();
  fireEvent.click(btn('지급'));
  expect(screen.queryByText('230,000원')).not.toBeInTheDocument();
  expect(screen.getAllByRole('link')).toHaveLength(1);
  backend.mockResolvedValueOnce([{group:'rate',text:'단가를 확인하세요.'}]);
  fireEvent.click(btn('Gemini 점검 순서 추천'));
  fireEvent.click(await screen.findByText('단가를 확인하세요.'));
  expect(screen.getByText('210,000원')).toBeInTheDocument();
  expect(backend.mock.calls.map(([params])=>(params as any).action)).toEqual(['list','preview','guide']);
  expect(backend).toHaveBeenLastCalledWith({action:'guide',id:'proof1'},'aiAgentPreclose');
});
test('팀 변경은 미리보기를 무효화하고 차이 없는 팀은 원본 링크를 노출하지 않음',async()=>{
  await open();
  fireEvent.change(screen.getByLabelText('점검 대상'),{target:{value:'t1'}});
  expect(screen.queryByText('230,000원')).not.toBeInTheDocument();
  expect(screen.queryByText('내 작업함에 결과 저장')).not.toBeInTheDocument();
  backend.mockResolvedValueOnce({...proof,example:{...example,changed:[],total:1,drafts:0,count:0}});
  fireEvent.click(btn('선택한 조건으로 점검'));
  await screen.findByText('점검한 범위에서 차이가 없습니다');
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(backend).toHaveBeenLastCalledWith({action:'preview',settings:{...initialSettings,teamId:'t1'}},'aiAgentPreclose');
});
test('마감 전날 예약은 확인 후에만 저장, 기존 결과와 변경 감시 구분',async()=>{
  await open();
  fireEvent.click(btn('마감 전날'));
  const settings={...initialSettings,mode:'monthly',day:5,time:'08:00'};
  fireEvent.change(screen.getByLabelText('마감일'),{target:{value:'5'}});
  backend.mockResolvedValueOnce({...proof,c:settings,id:'monthly'});
  fireEvent.click(btn('예약 내용 미리보기'));
  await screen.findByText('익월 5일 마감 전날 08:00');
  expect(backend).toHaveBeenLastCalledWith({action:'preview',settings},'aiAgentPreclose');
  backend.mockResolvedValueOnce({planId:'plan1'}).mockResolvedValueOnce(desk);
  fireEvent.click(btn('확인하고 예약 저장'));
  await screen.findByText(/예약을 등록했습니다/);
  expect(backend).toHaveBeenCalledWith({action:'confirm',id:'monthly',confirmed:true},'aiAgentPreclose');
});
test('저장 후 재대조하고 현재 원장과 과거 결과 구분, 변경 후 다시 확인',async()=>{
  await open();
  backend.mockResolvedValueOnce({resultId:example.id}).mockResolvedValueOnce({...desk,results:[example]})
    .mockResolvedValueOnce({saved:example,stale:true,checkedAt:at,current:{...example,count:0,changed:[]}});
  fireEvent.click(btn('내 작업함에 결과 저장'));
  await screen.findByText(/저장 이후 원장이 변경/);
  expect(backend).toHaveBeenLastCalledWith({action:'inspect',id:example.id},'aiAgentPreclose');
  fireEvent.click(btn('저장 당시 보기'));
  expect(screen.getByText('230,000원')).toBeVisible();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  fireEvent.click(btn('현재 원장 보기'));
  await waitFor(()=>expect(screen.queryByText('230,000원')).not.toBeInTheDocument());
});
test('서버의 권한 회수 시 이전 결과와 작업함을 지움',async()=>{
  await open();
  backend.mockRejectedValueOnce(new Error('권한을 확인하세요.'));
  fireEvent.click(btn('원장 다시 점검'));
  await screen.findByRole('alert');
  expect(screen.queryByText('230,000원')).not.toBeInTheDocument();
  expect(screen.queryByText('내 작업함에 결과 저장')).not.toBeInTheDocument();
});
