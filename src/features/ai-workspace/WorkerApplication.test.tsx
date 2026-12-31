import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {WorkerApplication} from './WorkerApplication';
import {reviewLabel,Registration,workerIntent} from './workerRequestModel';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const api=jest.mocked(callAgent);
const settings={company:'청연이엔지',teams:[{id:'one',name:'가상 시공팀'}],repeatTeam:''};
const result={draftId:'draft',confirmation:'secret-review',teamId:'one',teamName:'가상 시공팀',company:settings.company,
  docs:[{kind:'identity',base64:'YQ==',contentType:'image/png'},{kind:'bank',base64:'Yg==',contentType:'image/png'}],
  gaps:[],fields:{name:'가상근로자',contact:'01000000000',address:'가상시',accountHolder:'가상근로자',accountNumber:'00010000000',bankName:'연습은행'}};
const row={id:'receipt',status:'pending',submittedAt:'2026-12-31T12:00:00Z',bank:true,teamName:'가상 시공팀',
  teamOk:false,docsOk:true,ready:false,workerId:''} as Registration;
const button=(name:RegExp|string)=>screen.getByRole('button',{name});
const click=(name:RegExp|string)=>fireEvent.click(button(name));
const tick=(name:RegExp)=>fireEvent.click(screen.getByRole('checkbox',{name}));
const calls=(action:string)=>api.mock.calls.map(c=>c[0] as any).filter(i=>i.action===action);
let history:Registration[]=[];
let fail:boolean;
async function open(){
  render(<WorkerApplication close={jest.fn()}/>);
  await screen.findByRole('button',{name:'가상 서류 2장 판독'});
}
beforeEach(()=>{
  history=[];fail=false;
  api.mockReset().mockImplementation(async(i:any,name)=>{
    expect(name).toBe('aiAgentWorkerRequest');
    switch(i.action){
      case 'options':return settings;
      case 'history':return history;
      case 'analyze':
        if(i.scenario==='missing')return {...result,docs:[result.docs[0]],fields:{...result.fields,contact:''},supplement:'01000000000'};
        if(i.scenario==='mismatch')return {...result,gaps:['작업자와 예금주가 다릅니다.'],confirmation:undefined,draftId:undefined};
        return result;
      case 'cancel':return {cancelled:true};
      case 'submit':
        if(fail){fail=false;throw new Error('일시적인 접수 지연');}
        history=[row];return row;
      default:throw new Error('unknown command');
    }
  });
});
test('팀원 신청 의도만 전환하고 등록 ID 검증 전에는 완료를 표시하지 않는다',()=>{
  expect(workerIntent('신분증과 통장으로 팀원 신청해 줘')).toBe(true);
  expect(workerIntent('작업자 첫 배정 준비')).toBe(true);
  expect(workerIntent('신분증 작업자 직접 등록해 줘')).toBe(false);
  expect(workerIntent('작업자 계정 연결 검토')).toBe(false);
  expect(reviewLabel({...row,status:'approved'})).toBe('작업자 연결 확인 필요');
});
test('서류를 선택할 때 파일 경로와 원문을 보내지 않고 승인 후에만 첫 배정 준비를 보여준다',async()=>{
  await open();
  expect(screen.queryByLabelText(/실제 서류|파일 선택|업로드/)).not.toBeInTheDocument();
  click('가상 서류 2장 판독');
  await screen.findByText('신청 전 최종 확인');
  expect(calls('analyze')).toEqual([{action:'analyze',scenario:'normal',bank:true,teamId:'one'}]);
  expect(button('사무실에 승인 요청')).toBeDisabled();
  expect(calls('submit')).toHaveLength(0);
  tick(/원본과 신청/);click('사무실에 승인 요청');
  expect(await screen.findByText('사무실 승인 대기')).toBeVisible();
  expect(calls('submit')).toEqual([{action:'submit',draftId:'draft',confirmation:'secret-review',confirmed:true,contactConfirmed:false}]);
  expect(screen.getByRole('link',{name:'가상 사무실 승인 화면 열기'})).toHaveAttribute('href',expect.stringContaining('127.0.0.1:3000/manpower/team-worker-requests?agentDemo=manager'));
  expect(screen.queryByText('등록 완료')).not.toBeInTheDocument();
  expect(screen.queryByText('가상근로자')).not.toBeInTheDocument();
  history=[{...row,status:'approved',workerId:'registered',teamOk:true,ready:true}];
  click('상태 새로고침');
  expect(await screen.findByText('첫 배정 준비 완료')).toBeVisible();
  expect(screen.getByText('등록 완료')).toBeVisible();
  expect(screen.getByText('신청 서류 연결 · 확인')).toBeVisible();
  click('새 신청');
  expect(await screen.findByRole('button',{name:/중복 신청/})).toBeEnabled();
});
test('사무실 확인 후 탭으로 돌아오면 대기 중인 신청만 재조회하고 다시 제출하지 않는다',async()=>{
  history=[row];
  await open();click('내 신청 내역');
  await screen.findByText('사무실 승인 대기');
  history=[{...row,status:'rejected'}];
  fireEvent(document,new Event('visibilitychange'));
  await screen.findByText('반려');
  fireEvent(document,new Event('visibilitychange'));
  expect(calls('history')).toHaveLength(2);
  expect(calls('submit')).toHaveLength(0);
});
test('접수번호를 실제 내역에 대조하기 전에는 접수 성공으로 표시하지 않고 새로고침으로 복구한다',async()=>{
  await open();click('가상 서류 2장 판독');
  await screen.findByText('신청 전 최종 확인');
  api.mockResolvedValueOnce({id:row.id,status:'pending'}).mockResolvedValueOnce([{...row,id:'other'}]);
  tick(/원본과 신청/);click('사무실에 승인 요청');
  expect(await screen.findByRole('alert')).toHaveTextContent('다시 신청하지 말고');
  expect(screen.getByText('접수 상태 확인 필요')).toBeVisible();
  expect(screen.queryByText('신청 접수 확인')).not.toBeInTheDocument();
  history=[row];click('상태 새로고침');
  expect(await screen.findByText('신청 접수 확인')).toBeVisible();
  expect(calls('submit')).toHaveLength(1);
});
test('신분증 단독은 연락처를 별도로 확인해야 하며 재확인 전 재시도를 차단한다',async()=>{
  await open();
  click(/연락처 누락/);tick(/가상 통장도/);click('가상 서류 1장 판독');
  await screen.findByText('연락처 확인 필요');
  expect(screen.getByRole('checkbox',{name:/원본과 신청/})).toBeDisabled();
  tick(/메모와 대조/);tick(/원본과 신청/);tick(/메모와 대조/);
  expect(button('사무실에 승인 요청')).toBeDisabled();
  tick(/메모와 대조/);tick(/원본과 신청/);
  fail=true;click('사무실에 승인 요청');
  expect(await screen.findByRole('alert')).toHaveTextContent('일시적인 접수 지연');
  expect(button('사무실에 승인 요청')).toBeDisabled();
  tick(/원본과 신청/);click('사무실에 승인 요청');
  await screen.findByText('사무실 승인 대기');
  const [first,next]=calls('submit');
  expect(first.contactConfirmed).toBe(true);
  expect(first).toEqual(next);
});
test('불일치가 있으면 승인 버튼을 제공하지 않고 다른 서류를 고르면 이전 확인이 폐기된다',async()=>{
  await open();click(/예금주 불일치/);
  expect(screen.getByRole('checkbox',{name:/가상 통장도/})).toBeDisabled();
  click('가상 서류 2장 판독');
  expect(await screen.findByRole('alert')).toHaveTextContent('예금주가 다릅니다');
  expect(screen.queryByRole('button',{name:'사무실에 승인 요청'})).not.toBeInTheDocument();
  click('다른 서류 선택');
  fireEvent.click(await screen.findByRole('button',{name:'가상 서류 2장 판독'}));
  await screen.findByText('신청 전 최종 확인');
  click('다른 서류 선택');
  await waitFor(()=>expect(calls('cancel')).toEqual([{action:'cancel',draftId:'draft'}]));
  expect(calls('submit')).toHaveLength(0);
});
test('기존 소속 권한이 없으면 판독을 차단한다',async()=>{
  api.mockRejectedValueOnce(new Error('신청 권한을 확인하세요.'));
  render(<WorkerApplication close={jest.fn()}/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('신청 권한');
  expect(screen.queryByRole('button',{name:/가상 서류 2장/})).not.toBeInTheDocument();
});
