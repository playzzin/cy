import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { callAgent } from './AgentAccess';
import { suggestedTeams } from './intake';
import { AgentIntakePanel, IntakeResult } from './AgentIntakePanel';
import { checkWorkbook, inspectRows, templates, Row } from './preflight';

jest.mock('./AgentAccess', () => ({ callAgent: jest.fn() }));
const agent = jest.mocked(callAgent);
const click = (name: string) => fireEvent.click(screen.getByRole('button',{ name }));
const expense = { teamId:'t1',chargeToTeamId:'t1',date:'2026-12-31', amount:12000, category:'meal', paymentMethod:'현찰', description:'가상 식대' };
const person = { teamId:'t1',payType:'일급제',unitPrice:180000,name:'가상인', contact:'01000000001', address:'가상구', accountNumber:'000123456', bankName:'가상은행', accountHolder:'가상인' };

async function open(kind: 'worker' | 'receipt') {
  let revision = 1;
  let registered=false;
  agent.mockReset().mockImplementation(async (data:any) => {
    if (data.action === 'options') return {teams:[{id:'t1',name:'가상팀'}],categories:[{id:'meal',label:'식대'}],company:{name:'연습회사'}};
    if (data.action === 'analyze') return { draftId:'draft',revision,warnings:[],model:'Gemini',expiresMs:Date.now()+60000,values:kind==='worker'?person:expense };
    if (data.action === 'review') return { revision:++revision, values:{...data.values,teamName:'가상팀'}, confirmation:'preview'+revision };
    if (data.action === 'edit') return {revision:++revision};
    if (data.action === 'approve') {registered=true;return { registered:true,id:'agent-draft' };}
    if (data.action === 'status') return { registered,id:'agent-draft',matches:true,values:kind==='worker'?person:expense };
    return {cancelled:true};
  });
  render(<AgentIntakePanel kind={kind} onClose={jest.fn()} />);
  const title = kind === 'worker' ? '신분증' : '영수증';
  const file = await screen.findByLabelText(title);
  await waitFor(() => expect(file).toBeEnabled());
  fireEvent.change(file,{target:{files:[new File(['fake'], 'test.png',{type:'image/png'})]}});
  expect(screen.getByRole('button',{name:'첨부파일 분석'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  click('첨부파일 분석');
  await screen.findByText(/아직 미등록/);
}

test('경비의 재검토 후에는 승인을 다시 확인하고 수정된 값으로 한 번만 등록한다', async () => {
  await open('receipt');
  click('등록 내용 확인');
  expect(await screen.findByRole('button',{name:'승인 후 등록'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  click('다시 수정');
  await screen.findByText(/아직 미등록/);
  fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'13500'}});
  click('등록 내용 확인');
  expect(await screen.findByText('13,500원')).toBeVisible();
  expect(screen.getByRole('button',{name:'승인 후 등록'})).toBeDisabled();
  expect(agent.mock.calls.some(([v]:any) => v.action==='approve')).toBe(false);
  fireEvent.click(screen.getByRole('checkbox'));
  click('승인 후 등록');
  await screen.findByText(/등록 번호 agent-draft/,{},{timeout:3500});
  expect(agent.mock.calls.filter(([v]:any)=>v.action==='status')).toHaveLength(2);
  expect(agent.mock.calls.filter(([v]:any)=>v.action==='approve')).toHaveLength(1);
  expect(agent).toHaveBeenCalledWith(expect.objectContaining({ revision:4, confirmed:true, confirmation:'preview4', values:expect.objectContaining({amount:13500}) }), 'aiAgentIntake');
});
test('작성 중 업무 도우미로 돌아가기를 누르면 입력을 보존하거나 취소를 확정할 수 있다', async () => {
  await open('receipt');
  click('업무 도우미');
  expect(screen.getByRole('alert')).toHaveTextContent('초안이 취소됩니다');
  click('계속 작성');
  expect(screen.getByDisplayValue('12000')).toBeVisible();
  click('업무 도우미');
  click('초안 취소 후 돌아가기');
  await waitFor(()=>expect(agent).toHaveBeenLastCalledWith(expect.objectContaining({action:'cancel'}),'aiAgentIntake'));
  await screen.findByText('파일에서 초안 만들기');
});
test('신분증은 분석 요청에서만 전송하며 취소하면 값과 원본을 지운다', async () => {
  await open('worker');
  expect(screen.getByDisplayValue('000123456')).toBeVisible();
  click('등록 내용 확인');
  await screen.findByText('작업자 DB 등록 전 확인');
  click('초안 취소');
  await screen.findByText('파일에서 초안 만들기');
  expect(screen.queryByText('가상인')).not.toBeInTheDocument();
  expect(agent.mock.calls.map(([v]:any)=>v.action)).toEqual(['options','analyze','review','cancel']);
  expect(agent.mock.calls.filter(([v]:any)=>v.file)).toHaveLength(1);
});
const sampleRows = (kind: 'worker'|'receipt'): Row[] => {
  const cells = kind === 'worker'
    ? ['가상작업자', '010-0000-0042', '가상구 연습로', '1팀', '일급제', '180000']
    : ['2026-12-22', '1팀', '2팀', '식대', '12000', '점심', '현찰'];
  return [{ line: 1, cells: templates[kind] }, { line: 2, cells }, { line: 3, cells },
    { line: 4, cells: cells.map((v, i) => i === 0 ? '' : i === (kind === 'worker' ? 5 : 4) ? '-1000' : v) }];
};
test.each(['worker','receipt'] as const)('엑셀 %s 열 위치가 달라도 오류행과 중복행을 분리한다', kind => {
  const rows=sampleRows(kind).map(r=>({...r,cells:[...r.cells].reverse()}));
  expect(inspectRows(kind,rows)).toMatchObject({total:3,invalid:1,duplicates:1});
  expect(()=>inspectRows(kind,[{line:1,cells:[]},...rows.slice(1)])).toThrow('누락');
  expect(inspectRows(kind,[rows[0],{...rows[1],formula:true}]).invalid).toBe(1);
});
test('생성한 실제 xlsx 바이트에서 첫 시트의 원래 행 번호를 검사한다', async () => {
  const { Workbook }=await import('exceljs');
  const file=new Workbook();
  const sheet=file.addWorksheet('검증');
  for (const row of sampleRows('receipt')) sheet.addRow(row.cells);
  const bytes=await file.xlsx.writeBuffer();
  const report=await checkWorkbook({name:'demo.xlsx',size:bytes.byteLength,arrayBuffer:async()=>bytes} as File,'receipt');
  expect(report.issues[0]).toContain('3행');
  expect(report.issues[1]).toContain('4행');
});

test('등록 뒤 조회 통신 오류와 지연 대조 불일치가 연달아 발생해도 원장에 다시 쓰지 않는다',async()=>{
  await open('receipt');
  click('등록 내용 확인');
  await screen.findByRole('button',{name:'승인 후 등록'});
  fireEvent.click(screen.getByRole('checkbox'));
  agent.mockResolvedValueOnce({registered:true,id:'agent-draft'})
    .mockRejectedValueOnce(Object.assign(Error('단절'),{code:'functions/unavailable'}))
    .mockResolvedValueOnce({id:'agent-draft',registered:true,matches:true,values:expense})
    .mockResolvedValueOnce({id:'agent-draft',registered:true,matches:false});
  click('승인 후 등록');
  await screen.findByText(/승인한 내용이 다릅니다/,{},{timeout:3500});
  expect(screen.queryByText(/승인한 내용과 원장이 일치/)).toBeNull();
  expect(agent.mock.calls.map(([data]:any)=>data.action)).toEqual(['options','analyze','review','approve','status','status','status']);
});
test('응답이 끊기면 같은 접수 번호를 조회하고 재등록하지 않는다',async()=>{
  await open('receipt');
  expect(agent).toHaveBeenCalledWith(expect.objectContaining({action:'analyze',consent:true}),'aiAgentIntake');
  click('등록 내용 확인');
  await screen.findByRole('button',{name:'승인 후 등록'});
  fireEvent.click(screen.getByRole('checkbox'));
  agent.mockRejectedValueOnce(Error('승인 응답 끊김')).mockRejectedValueOnce(Error('일시적인 단절'));
  click('승인 후 등록');
  await screen.findByText(/새로 등록하지 말고/);
  expect(screen.queryByRole('button',{name:'승인 후 등록'})).toBeNull();
  const saved={id:'agent-draft',registered:true,matches:true,values:expense};
  agent.mockResolvedValueOnce(saved).mockResolvedValueOnce(saved);
  click('등록 상태 다시 확인');
  await screen.findByText(/승인한 내용과 원장이 일치/,{},{timeout:3500});
  expect(agent.mock.calls.map(([data]:any)=>data.action)).toEqual(['options','analyze','review','approve','status','status','status']);
  agent.mockResolvedValueOnce({id:'agent-draft',registered:true,matches:false});
  click('원장 다시 확인');
  await screen.findByText(/승인한 내용이 다릅니다/);
  expect(screen.queryByText(/승인한 내용과 원장이 일치/)).toBeNull();
});

test('동명이인은 별도 확인을 요구하고 신분증은 승인 단계에서 재전송하지 않는다',async()=>{
  await open('worker');
  agent.mockResolvedValueOnce({revision:2,confirmation:'check',values:person,similar:1});
  click('등록 내용 확인');
  const approve=await screen.findByRole('button',{name:'승인 후 등록'});
  fireEvent.click(screen.getByLabelText(/원본과 대조/));
  expect(approve).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/기존 내역과 다른/));
  fireEvent.click(approve);
  await screen.findByText(/승인한 내용과 원장이 일치/,{},{timeout:3500});
  expect(agent.mock.calls.filter(([v]:any)=>v.action==='status')).toHaveLength(2);
  expect(agent.mock.calls.filter(([data]:any)=>data.file)).toHaveLength(1);
  expect(agent).toHaveBeenCalledWith(expect.objectContaining({action:'approve',similarConfirmed:true}),'aiAgentIntake');
});

test('요청에서 구분한 팀만 제안하고 비슷한 팀명과 중복 명칭은 비워 둔다',()=>{
  const options={teams:['1팀','2팀','3팀','3팀'].map((name,i)=>({id:'t'+(i+1),name,type:''})),categories:[]};
  expect(suggestedTeams('receipt','경비 입력 사용팀은 1팀, 청구팀은 2팀으로',options)).toEqual({teamId:'t1',chargeToTeamId:'t2'});
  for(const t of ['1팀 단독','소속팀 11팀','소속팀 3팀','소속팀 1팀 말고 2팀','소속팀 1팀 또는 2팀','소속팀 1팀지원','소속팀 1팀 소속팀 2팀'])
    expect(suggestedTeams('worker',t,options)).toEqual({});
});

test('대화에 접수 번호만 남기고 원장 보기를 누를 때마다 본인 권한으로 다시 읽는다',async()=>{
  agent.mockReset().mockResolvedValueOnce({registered:true,id:'agent-demo',matches:true,values:expense})
    .mockRejectedValueOnce(Error('직책이 변경되었습니다.'));
  render(<IntakeResult ticket={{kind:'receipt',draftId:'demo',revision:3}}/>);
  expect(agent).not.toHaveBeenCalled();
  click('등록 경비 원장 보기');
  await screen.findByText('12,000원');
  click('원장 닫기');
  expect(screen.queryByText('12,000원')).toBeNull();
  click('등록 경비 원장 보기');
  await screen.findByText('직책이 변경되었습니다.');
  expect(screen.queryByText('12,000원')).toBeNull();
  expect(agent.mock.calls.map(([data])=>data)).toEqual(Array(2).fill({action:'status',kind:'receipt',draftId:'demo',revision:3}));
});
