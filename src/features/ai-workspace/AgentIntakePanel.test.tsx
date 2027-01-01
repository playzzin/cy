import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { callAgent } from './AgentAccess';
import { AgentIntakePanel } from './AgentIntakePanel';
import { checkWorkbook, inspectRows, templates, Row } from './preflight';

jest.mock('./AgentAccess', () => ({ callAgent: jest.fn() }));
const agent = jest.mocked(callAgent);
const click = (name: string) => fireEvent.click(screen.getByRole('button',{ name }));
const expense = { date:'2026-12-31', amount:12000, category:'meal', paymentMethod:'현찰', description:'가상 식대' };
const person = { name:'가상인', contact:'01000000001', address:'가상구', accountNumber:'000123456', bankName:'가상은행', accountHolder:'가상인' };

async function open(kind: 'worker' | 'receipt') {
  let revision = 1;
  agent.mockReset().mockImplementation(async (data:any) => {
    if (data.action === 'options') return {teams:[{id:'t1',name:'가상팀'}],categories:[{id:'meal',label:'식대'}],company:{name:'연습회사'}};
    if (data.action === 'analyze') return { draftId:'draft',revision,warnings:[],model:'Gemini',expiresMs:Date.now()+60000,values:kind==='worker'?person:expense };
    if (data.action === 'review') return { revision:++revision, values:{...data.values,teamName:'가상팀'}, confirmation:'preview'+revision };
    if (data.action === 'approve') return { registered:true,id:'demo-1' };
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
  fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'13500'}});
  click('등록 내용 확인');
  expect(await screen.findByText('13,500원')).toBeVisible();
  expect(screen.getByRole('button',{name:'승인 후 등록'})).toBeDisabled();
  expect(agent.mock.calls.some(([v]:any) => v.action==='approve')).toBe(false);
  fireEvent.click(screen.getByRole('checkbox'));
  click('승인 후 등록');
  await screen.findByText(/등록 번호 demo-1/);
  expect(agent.mock.calls.filter(([v]:any)=>v.action==='approve')).toHaveLength(1);
  expect(agent).toHaveBeenLastCalledWith(expect.objectContaining({ revision:3, confirmed:true, confirmation:'preview3', values:expect.objectContaining({amount:13500}) }), 'aiAgentIntake');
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
