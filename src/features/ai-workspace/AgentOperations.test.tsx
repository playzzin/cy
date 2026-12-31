import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {AgentOperations} from './AgentOperations';
import {compareEstimates,receivableReport,Snapshot} from './operationResults';
import {forms,operationIntent,operationKinds} from './operations';

jest.mock('./AgentAccess',()=>({
  featureLabels:{material:'자재 입출고 등록',wageSource:'급여 원장 대조',lodging:'숙소 청구팀 변경안'},callAgent:jest.fn()
}));
const api=jest.mocked(callAgent);
beforeEach(()=>api.mockReset());
test('all ten planned workflows are reachable, never turn a read or preview into approval',()=>{
  const requests=['미수금 분석','숙소 청구팀 변경','카드 취소 내역 대조','자재 출고 등록','지원팀 배정 변경','일보를 수정해줘',
    '견적서 비교','도면 미해결 의견','신고 금액 누락','급여 원장 대조'];
  expect(requests.map(operationIntent)).toEqual([...operationKinds]);
  expect(operationIntent('미수금과 자재 입고')).toBeUndefined();
  expect(operationIntent('지난달 팀별 확정 정산에 연결된 카드·숙소·차량 청구서를 대사해줘')).toBeUndefined();
  expect(operationKinds.filter(k=>forms[k].preview)).toEqual(['lodging','dispatch','dailyEdit']);
});
test('catalog respects individual grants and only sends a routing request',async()=>{
  const open=jest.fn();
  render(<AgentOperations page="catalog" features={['read','wageSource']} onOpen={open}/>);
  expect(screen.queryByText('자재 입출고 등록')).not.toBeInTheDocument();
  api.mockResolvedValueOnce({kind:'material'}).mockResolvedValueOnce({kind:'wageSource'});
  fireEvent.change(screen.getByLabelText('Gemini로 업무 찾기'),{target:{value:'공제 확인'}});
  fireEvent.click(screen.getByText('찾기'));
  expect(await screen.findByRole('alert')).toHaveTextContent('권한');
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('찾기'));
  await waitFor(()=>expect(open).toHaveBeenCalledWith('wageSource'));
  expect(api.mock.calls.map(([input])=>input)).toEqual(Array(2).fill({action:'route',question:'공제 확인'}));
});
test('material review, edit invalidation and explicit approval preserve the trade ID',async()=>{
  Object.defineProperty(window,'crypto',{configurable:true,value:{randomUUID:()=> 'qa-1000'}});
  const summary={title:'가상 거래',note:'가상',metrics:[],rows:[],columns:[]};
  api.mockImplementation(async(input:any)=>input.action==='options'?{site:[{id:'s',label:'현장1'}],product:[{id:'p',label:'자재1'}]}:
    input.action==='check'?{...summary,receipt:'rt'}:{...summary,saved:true});
  render(<AgentOperations page="material" features={['read','material']} onOpen={jest.fn()}/>);
  await screen.findByText('현장1');
  const change=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
  change('현장','s');change('품목 · 규격 · 단위','p');change('수량','3');change('입고 단가 (원)','1000');
  fireEvent.click(screen.getByText('재고·거래 검토'));
  expect(await screen.findByText('승인하고 입고 등록')).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  change('수량','4');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('재고·거래 검토'));
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByText('승인하고 입고 등록'));
  expect(await screen.findByText('등록 완료')).toBeInTheDocument();
  expect(api.mock.calls.map(([input]:any)=>input.action)).toEqual(['options','check','check','approve']);
  expect(api.mock.calls[3][0]).toMatchObject({confirmed:true,token:'rt',data:{tradeId:'erp-qa-1000',quantity:'4'}});
});
test('receivable report matches the workbook engine with linked deposit, credit and void',async()=>{
  const entry={transactionType:'매출' as const,partnerName:'가상 상사',teamName:'가상 팀',siteName:'현장',description:'',date:'2026-11-01',totalAmount:0,paymentAmount:0,taxAmount:0,supplyAmount:0};
  const report=await receivableReport({title:'가상 미수',asOf:'2026-11-30',entries:[
    {...entry,id:'inv',totalAmount:1200000},
    {...entry,id:'dep',date:'2026-11-08',paymentAmount:1000000,matchedEntryId:'inv',sourceType:'manualSettlement'},
    {...entry,id:'cr',date:'2026-11-11',totalAmount:-200000,matchedEntryId:'inv'},
    {...entry,id:'cancel',paymentAmount:200000,deletedAt:'2026-11-11'}
  ]},'cheongyeon');
  expect(report.metrics.map(m=>m[1])).toEqual(['1건','1건','0원','0건']);
  expect(report.rows).toHaveLength(4);
  expect(report.rows.some(r=>r[1]==='취소·삭제')).toBe(true);
});
test('comparison distinguishes version, supplier, tax and amount without inventing missing amounts',()=>{
  const x:Snapshot={id:'x',title:'가상 견적',stamp:'1',label:'v1',vat:'포함',tax:1000,total:11000,subtotal:10000,supplier:'가상 A',items:[]};
  const y={...x,supplier:'가상 B',label:'v2',tax:1500,total:16500};
  const result=compareEstimates(x,y);
  expect(result.metrics[2][1]).toBe('5,500원');
  expect(result.rows.map(r=>r[0])).toEqual(['공급자','세액','합계']);
  expect(compareEstimates(x,{...x,total:null}).metrics[2][1]).toBe('자료 없음');
  expect(()=>compareEstimates(x,{...y,id:'z'})).toThrow('같은 견적서');
});
