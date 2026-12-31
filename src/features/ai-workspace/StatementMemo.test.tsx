import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {allowStatementMemo,Base,combine,memoIntent,parseMemo} from './statementMemoModel';
import {StatementMemo} from './StatementMemo';
import {AgentPositionManager} from './AgentPositionManager';

jest.mock('./AgentAccess',()=>({
  callAgent:jest.fn(),useAgentAccess:()=>({access:{manage:true}}),invalidateAgentAccess:jest.fn(),
  featureLabels:{read:'조회·분석',save:'분석 저장',memo:'월별 청구메모',statementMemo:'대납출력부 청구메모 추가'},
}));
jest.mock('./operations',()=>({isLab:true}));
const api=jest.mocked(callAgent);
const desk={months:['2026-11','2026-12','2027-01'],teams:[{id:'one',name:'가상 해솔 1팀'},{id:'two',name:'가상 다온 2팀'}]};
const base:Base={month:'2026-12',teamKey:'one',scope:'policy',value:{status:'present',memo:'원래 문구',revision:'100:1'},history:[]};
const latest:Base={...base,value:{status:'present',memo:'원래 문구\n먼저 저장',revision:'100:2'}};
const extra='내 추가 사항';
const draft={kind:'review',id:'draft',month:base.month,teamKey:base.teamKey,memo:'원래 문구\n'+extra,expires:Date.now()+600000};
const receipt={kind:'receipt',id:'draft',verified:true,size:5,latest:{...base,value:{status:'present',memo:draft.memo,revision:'101:1'}}};
const btn=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(btn(name));
const input=()=>screen.getByRole('textbox',{name:'추가할 문구'});
const fill=(v=extra)=>fireEvent.change(input(),{target:{value:v}});
const approve=()=>fireEvent.click(screen.getByRole('checkbox'));
async function start(){
  api.mockResolvedValueOnce(desk).mockResolvedValueOnce(base);
  render(<StatementMemo close={jest.fn()}/>);
  await screen.findByText('원래 문구');
}
async function review(){
  await start();
  fill();
  api.mockResolvedValueOnce(draft);
  click('추가안 검토');
  await screen.findByText('검토 취소 및 편집');
}
afterEach(()=>{api.mockReset();});

test('통합메뉴에서 가상 직책의 필수 권한을 함께 선택하고 하나를 빼면 추가 권한도 해제한다',async()=>{
  const proto=Object.getPrototypeOf(document.createElement('dialog'));
  const {showModal,close}=proto;
  proto.showModal=function(){this.setAttribute('open','');};
  proto.close=function(){this.removeAttribute('open');};
  const settings={positions:[{name:'DEV',id:'dev'},{name:'가상 사무실',id:'office'}],devPositionId:'dev',grants:[],
    runtimeMode:'on',schedulerEnabled:true,revision:3};
  api.mockResolvedValueOnce(settings);
  const view=render(<AgentPositionManager/>);
  try{
    click('AI 직책 권한');
    const extra=await screen.findByLabelText('대납출력부 청구메모 추가');
    fireEvent.click(extra);
    for(const label of ['조회·분석','분석 저장','월별 청구메모'])expect(screen.getByLabelText(label)).toBeChecked();
    fireEvent.click(screen.getByLabelText('월별 청구메모'));
    expect(extra).not.toBeChecked();
    fireEvent.click(extra);
    fireEvent.change(screen.getByLabelText('변경 사유'),{target:{value:'가상 실습'}});
    click('변경 확인');
    expect(api).toHaveBeenCalledTimes(1);
    api.mockResolvedValueOnce(settings);
    click('권한 적용');
    await screen.findByText(/직책 권한을 저장했습니다/);
    expect(api).toHaveBeenLastCalledWith(expect.objectContaining({action:'update',positionId:'office',
      features:expect.arrayContaining(['memo','save','read','statementMemo'])}));
  }finally{
    view.unmount();
    proto.close=close;proto.showModal=showModal;
  }
});

test('추가 요청, 월·팀 선택과 DEV 추가 기능에 필요한 권한',()=>{
  expect(allowStatementMemo(['read','memo','save','statementMemo'])).toBe(true);
  expect(allowStatementMemo(['read','memo','save'])).toBe(false);
  expect(allowStatementMemo(['read','save','statementMemo'])).toBe(false);
  const request='12월 해솔 1팀 대납출력부 청구메모에 “11월 2팀에서 준 자료 확인” 추가해 줘';
  expect(memoIntent(request)).toBe(true);
  expect(memoIntent('월별 청구메모 수정')).toBe(false);
  expect(memoIntent('대납출력부 청구메모를 수정해줘')).toBe(false);
  expect(parseMemo(request,desk)).toMatchObject({month:'2026-12',teamKey:'one',addition:'11월 2팀에서 준 자료 확인'});
  expect(parseMemo('전달 2팀 청구메모에 가상 자료 확인 추가해줘',desk,new Date('2026-12-31T16:30:00Z')))
    .toMatchObject({month:'2026-12',teamKey:'two',addition:'가상 자료 확인'});
  expect(parseMemo('2027-01 2팀 청구메모 추가',desk)).toMatchObject({month:'2027-01',teamKey:'two',addition:''});
  expect(parseMemo('대납출력부 청구메모에 이 내용 추가해줘',desk)).toMatchObject({month:'',teamKey:'',addition:''});
  expect(parseMemo('11월 12월 1팀 2팀에 추가',desk)).toMatchObject({month:'',teamKey:''});
  expect(parseMemo('1팀 대납출력부 작업자 메모에 "문구" 추가',desk)).toMatchObject({teamKey:'',addition:''});
});
test('원문 끝 줄바꿈 보존 및 합계 3천 자와 문단 중복 검사',()=>{
  expect(combine({status:'present',memo:' 가\n'},'나').memo).toEqual(' 가\n나');
  expect(combine({status:'empty'},'첫 줄').memo).toEqual('첫 줄');
  expect(combine({status:'missing'},'금지\0문자').issue).toContain('제어 문자');
  expect(combine({status:'missing'},'가'.repeat(3000)).issue).toBe('');
  expect(combine({status:'present',memo:'가'.repeat(2999)},'끝').issue).toContain('1자');
  expect(combine({status:'present',memo:'가\n나\n다'},' 나\n다 ').issue).toContain('중복');
});
test('저장 전 원문 대조 및 명시적 승인, 재조회 후 되돌리기 재승인',async()=>{
  await review();
  expect(btn('승인 후 가상 메모 저장')).toBeDisabled();
  expect(api).toHaveBeenLastCalledWith({action:'preview',month:base.month,teamKey:base.teamKey,addition:extra,expected:base.value,scope:base.scope},'aiAgentStatementMemo');
  api.mockResolvedValueOnce([{code:'scope',label:'범위',text:'대상 점검'}]);
  click('Gemini 검토 순서 추천');
  await screen.findByText('범위');
  expect(api).toHaveBeenLastCalledWith({action:'guide',id:draft.id},'aiAgentStatementMemo');
  approve();
  api.mockResolvedValueOnce(receipt);
  click('승인 후 가상 메모 저장');
  await screen.findByText('저장 후 원문 대조 완료');
  expect(api).toHaveBeenLastCalledWith({action:'confirm',month:base.month,teamKey:base.teamKey,id:draft.id,memo:draft.memo,expected:base.value,confirmed:true},'aiAgentStatementMemo');
  click('되돌리기 검토');expect(btn('되돌리기 승인')).toBeDisabled();approve();
  api.mockResolvedValueOnce({...receipt,latest:base,verified:false,restored:true});
  click('되돌리기 승인');await screen.findByText('되돌린 내용을 다시 확인했습니다.');
  expect(api).toHaveBeenLastCalledWith({action:'restore',id:draft.id,confirmed:true},'aiAgentStatementMemo');
});
test('두 창 승인 충돌에서는 기존 원문·최신 메모·추가안 보존, 재검토와 새 승인 필요',async()=>{
  await review();approve();api.mockResolvedValueOnce({kind:'conflict',latest});
  click('승인 후 가상 메모 저장');
  await screen.findByText('최신 청구메모');
  expect(screen.getByText(/먼저 저장/)).toBeVisible();
  expect(screen.getByText(extra)).toBeVisible();expect(screen.getByText('원래 문구')).toBeVisible();
  expect(screen.queryByRole('checkbox')).toBeNull();
  api.mockResolvedValueOnce({...draft,id:'fresh',memo:'원래 문구\n먼저 저장\n'+extra});
  click('최신 내용으로 다시 검토');
  await screen.findByText('승인 대기');
  expect(api).toHaveBeenLastCalledWith(expect.objectContaining({action:'preview',expected:latest.value,addition:extra}),'aiAgentStatementMemo');
  expect(btn('승인 후 가상 메모 저장')).toBeDisabled();
  api.mockResolvedValueOnce({cancelled:true});click('검토 취소 및 편집');
  await screen.findByText('현재 청구메모');
  expect(input()).toHaveValue(extra);
  expect(api).toHaveBeenLastCalledWith({id:'fresh',action:'cancel'},'aiAgentStatementMemo');
});
test('검토 전에 같은 문구가 저장됐다면 중복 추가할 수 없다',async()=>{
  await start();fill('먼저 저장');api.mockResolvedValueOnce({kind:'conflict',latest});
  click('추가안 검토');await screen.findByText('최신 청구메모');
  expect(btn('최신 내용으로 다시 검토')).toBeDisabled();
  click('최신 메모에서 문구 편집');expect(input()).toHaveValue('먼저 저장');
  expect(btn('추가안 검토')).toBeDisabled();
});
test('다른 팀으로 이동 전 작성 내용 폐기 여부 확인, 조회 실패 시 저장 차단',async()=>{
  await start();fill();
  const change=()=>fireEvent.change(screen.getByRole('combobox',{name:'청구팀'}),{target:{value:'two'}});
  change();click('계속 작성');expect(input()).toHaveValue(extra);
  change();api.mockRejectedValueOnce(new Error('조회 불가'));click('문구를 비우고 변경');
  await screen.findByText('조회 불가');expect(screen.queryByRole('textbox')).toBeNull();
  api.mockResolvedValueOnce({...base,teamKey:'two',value:{status:'missing'}});
  click('다시 조회');await screen.findByText('아직 작성한 메모가 없습니다.');
  expect(input()).toHaveValue('');
});
test('승인 응답이 끊기면 같은 요청 번호 조회로 확인하고 자동 재등록하지 않는다',async()=>{
  await review();approve();api.mockRejectedValueOnce(new Error('연결 오류'));
  click('승인 후 가상 메모 저장');
  await screen.findByText('연결 오류');expect(btn('승인 후 가상 메모 저장')).toBeDisabled();
  api.mockResolvedValueOnce({...receipt,verified:false,latest});
  click('저장 결과 조회');
  await screen.findByText(/저장 이후 변경/);expect(screen.queryByText('되돌리기 검토')).toBeNull();
  expect(api.mock.calls.filter(([body])=>(body as {action:string}).action==='confirm')).toHaveLength(1);
});
test('권한 회수 시 최신 메모와 승인안 모두 숨긴다',async()=>{
  await review();approve();
  api.mockRejectedValueOnce(Object.assign(new Error('권한 회수'),{code:'functions/permission-denied'}));
  click('승인 후 가상 메모 저장');
  await waitFor(()=>expect(btn('다시 시도')).toBeEnabled());
  expect(screen.queryByText('원래 문구')).toBeNull();expect(screen.queryByRole('checkbox')).toBeNull();
});
