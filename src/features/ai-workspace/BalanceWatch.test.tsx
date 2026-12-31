import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {allowed,balanceIntent,initial} from './balanceModel';
import {BalanceWatch} from './BalanceWatch';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const server=jest.mocked(callAgent);
const at=Date.parse('2026-11-30T06:00:00+09:00');
const a={id:'BW-01',name:'가상 거래처'},b={id:'BW-05',name:'가상 거래처'};
const desk={company:'가상 회사',choices:{dates:[initial.base,'2026-11-04'],partners:[a,b]},enabled:true,plans:[],results:[]};
const old={id:'BW-P101',partner:a.id,paid:1100000,total:0,target:'BW-I101',date:'2026-10-15'};
const live={...old,deleted:true};
const before={amount:1100000,paid:1100000,credit:0,balance:0},after={...before,paid:0,balance:1100000};
const row={name:a.name,partner:a.id,invoice:'BW-I101',status:'returned',before,after,causes:['cancel'],
  trace:[{id:old.id,old,live,verified:true,events:[{id:'BW-LOG-P101',at,before:old,after:live,valid:true}]}]};
const view={baseAt:at-86400000,asOf:initial.asOf,label:'전체 거래처',available:true,oldTotal:0,liveTotal:1100000,unchanged:1,returned:1,held:1,
  findings:[row,{...row,partner:b.id,invoice:'BW-I105',status:'hold',causes:['missing'],reason:'변경 이력 확인',trace:[]}]};
const proof={id:'pv1',c:initial,at,view};
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const open=async()=>{
  server.mockResolvedValueOnce(desk).mockResolvedValueOnce(proof);
  render(<BalanceWatch close={jest.fn()}/>);
  await screen.findByText('증감 +1,100,000원');
};
beforeEach(()=>{server.mockReset();});
test('단건 미수금 조회와 재등장 요청 구분, 필수 권한 모두 검사',()=>{
  expect(balanceIntent('미수금 확인')).toBe(false);
  expect(balanceIntent('급여 입금 계좌 변경 이력')).toBe(false);
  expect(balanceIntent('완납한 거래처가 미수금에 또 나와요')).toBe(true);
  expect(allowed(['read','save','schedule','balanceWatch'])).toBe(false);
  expect(allowed(['read','save','schedule','receivable','balanceWatch'])).toBe(true);
});
test('같은 상호를 ID로 구별하고 이력을 펼치며 보류 건과 확정된 비교 금액을 분리',async()=>{
  await open();
  expect(server).toHaveBeenLastCalledWith({action:'preview',settings:initial},'aiAgentBalanceWatch');
  fireEvent.click(button('재등장 후보 1'));
  expect(screen.queryByText('BW-I105')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('근거'));
  expect(screen.getByText(/BW-LOG-P101/)).toBeVisible();
  fireEvent.click(button('정정 보류 1'));
  expect(screen.getByText(/변경 이력 확인/)).toBeVisible();
  expect(screen.getByText('증감 +1,100,000원')).toBeVisible();
  fireEvent.change(screen.getByLabelText('거래처'),{target:{value:b.id}});
  expect(screen.queryByText('증감 +1,100,000원')).not.toBeInTheDocument();
  expect(screen.queryByText('내 작업함에 결과 저장')).not.toBeInTheDocument();
  server.mockResolvedValueOnce({...proof,view:{...view,findings:[],returned:0,held:0}});
  fireEvent.click(button('잔액 비교하기'));
  await screen.findByText('잔액 변동이나 확인이 필요한 거래가 없습니다.');
  await waitFor(()=>expect(server).toHaveBeenLastCalledWith({action:'preview',settings:{...initial,partner:b.id}},'aiAgentBalanceWatch'));
});
test('자연어와 Gemini 추천은 조회만 하며 승인 없이 등록되지 않음',async()=>{
  const command='미수금 잔액 변동 시 점검해줘';
  const settings={...initial,mode:'changed'};
  server.mockResolvedValueOnce(desk).mockResolvedValueOnce(settings).mockResolvedValueOnce({...proof,c:settings,next:at+60000})
    .mockResolvedValueOnce([{code:'cancel',text:'입금 근거를 대조하세요.'}]);
  render(<BalanceWatch command={command} close={jest.fn()}/>);
  fireEvent.click(await screen.findByText('Gemini 확인 순서 추천'));
  expect(await screen.findByText(/입금 근거를 대조하세요/)).toBeVisible();
  expect(server.mock.calls.map(([body])=>(body as any).action)).toEqual(['list','parse','preview','guide']);
  expect(server).toHaveBeenLastCalledWith({action:'guide',id:'pv1'},'aiAgentBalanceWatch');
  server.mockResolvedValueOnce({planId:'p'}).mockResolvedValueOnce(desk);
  fireEvent.click(button('확인 후 예약 등록'));
  await screen.findByText(/자동 점검을 등록/);
  expect(server).toHaveBeenCalledWith({action:'confirm',id:'pv1',confirmed:true},'aiAgentBalanceWatch');
});
test('저장한 원장과 재조회한 원장을 선택해 보고 중지·삭제는 버전을 대조',async()=>{
  await open();
  const watch={id:'w1',version:'v1',active:true,next:at,c:{...initial,mode:'changed'}};
  server.mockResolvedValueOnce({resultId:'result'}).mockResolvedValueOnce({...desk,plans:[watch]})
    .mockResolvedValueOnce({at,c:initial,stale:true,saved:view,current:{...view,liveTotal:330000}});
  fireEvent.click(button('내 작업함에 결과 저장'));
  await screen.findByText('저장 이후 근거가 바뀌었습니다.');
  expect(screen.getByText('증감 +1,100,000원')).toBeVisible();
  fireEvent.click(button('현재 원장 보기'));
  expect(screen.getByText('증감 +330,000원')).toBeVisible();
  server.mockResolvedValueOnce({ok:true}).mockResolvedValueOnce({...desk,plans:[{...watch,version:'v2',active:false}]});
  fireEvent.click(button('중지'));
  await screen.findByText('다시 설정');
  expect(server).toHaveBeenCalledWith({action:'pause',id:'w1',version:'v1'},'aiAgentBalanceWatch');
  fireEvent.click(button('예약 삭제'));
  expect(server).toHaveBeenLastCalledWith({action:'list'},'aiAgentBalanceWatch');
  server.mockResolvedValueOnce({ok:true}).mockResolvedValueOnce(desk);
  fireEvent.click(button('삭제 확인'));
  await screen.findByText(/예약을 삭제했습니다/);
  expect(server).toHaveBeenCalledWith({action:'remove',id:'w1',version:'v2',confirmed:true},'aiAgentBalanceWatch');
});
test('보류만 남은 거래처를 0원으로 표시하지 않음',async()=>{
  server.mockResolvedValueOnce(desk).mockResolvedValueOnce({...proof,view:{...view,returned:0,unchanged:0,findings:[view.findings[1]]}});
  render(<BalanceWatch close={jest.fn()}/>);
  expect(await screen.findByText('증감 확인 보류')).toBeVisible();
  expect(screen.queryByText('증감 0원')).not.toBeInTheDocument();
});
test('저장 직전 원장 또는 권한 변경 시 기존 비교 및 승인 버튼 제거',async()=>{
  await open();
  server.mockRejectedValueOnce(new Error('원장 또는 이력이 바뀌었습니다.'));
  fireEvent.click(button('내 작업함에 결과 저장'));
  await screen.findByRole('alert');
  expect(screen.queryByText('내 작업함에 결과 저장')).not.toBeInTheDocument();
  server.mockRejectedValueOnce(new Error('소속 회사 권한이 변경되었습니다.'));
  fireEvent.click(button('현재 조건으로 비교'));
  await screen.findByText(/소속 회사 권한/);
  expect(screen.queryByLabelText('거래처')).not.toBeInTheDocument();
});
