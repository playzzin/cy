import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {MaterialSlip} from './MaterialSlip';
import {allowSlips,slipIntent} from './materialSlipModel';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const api=jest.mocked(callAgent);
const desk={company:'가상 회사',items:[{serial:'9101',kind:'mixed'},{serial:'9102',kind:'normal'}],results:[]};
const header={invoice:'IN-9101',order:'PO-9101',site:'가상 한빛현장',date:'2026-12-30',supplier:'가상 공급처'};
const rows=[{line:1,itemName:'수평재',unit:'EA',spec:'1800 mm',quantity:12,unitPrice:2500},
  {line:2,itemName:'수직재',unit:'EA',spec:'1900 mm',quantity:8,unitPrice:4500},
  {line:3,itemName:'가새재',unit:'BOX',spec:'2100 mm',quantity:1,unitPrice:3600}];
const matches=rows.map(r=>({line:r.line,ordered:30,received:4,remaining:26,amount:r.quantity*r.unitPrice,
  issue:r.line===3?'단위 다름 · 주문 EA':'',registered:false}));
const proof={id:'review',invoice:'IN-9101',expires:Date.now()+600000,
  rows:[{...rows[0],...matches[0]}],amount:30000};
const record={...proof,...header,ok:true,at:Date.now(),mode:'source',rows:[{...proof.rows[0],id:'trade',ok:true}]};
const btn=(name:string|RegExp)=>screen.getByRole('button',{name});
const click=(name:string|RegExp)=>fireEvent.click(btn(name));
const calls=(action:string)=>api.mock.calls.map(c=>c[0] as any).filter(v=>v.action===action);
const waitButton=async(name:string)=>waitFor(()=>expect(btn(name)).toBeEnabled());
async function open(){
  render(<MaterialSlip close={jest.fn()}/>);
  await waitButton('Gemini로 전표 읽기');
}
async function compare(){
  await open();click('가상 원본으로 바로 대조');
  await waitButton('입고 가능 전체 선택');
}
async function ready(){
  await compare();fireEvent.click(screen.getByLabelText('수평재 선택'));
  click('선택 품목 확인');await screen.findByText('선택한 품목을 입고할까요?');
}
beforeEach(()=>{
  api.mockReset().mockImplementation(async(input:any,method)=>{
    expect(method).toBe('aiAgentMaterialSlips');
    switch(input.action){
      case 'list':return desk;
      case 'open':return {...header,rows,image:'iVBORw0KGgo='};
      case 'read':return {id:'check',mode:input.mode,sheet:{...header,rows},matches};
      case 'preview':return proof;
      case 'confirm':return record;
      case 'verify':return {...record,ok:false,rows:[{...record.rows[0],ok:false}]};
      default:throw Error('bad call');
    }
  });
});
test('기존 단건 입고·경비·출고와 전표 대조를 구분하고 결합 권한을 확인한다',()=>{
  expect(slipIntent('자재 입고 전표를 읽어 줘')).toBe(true);
  expect(slipIntent('납품서 주문 잔량을 확인해줘')).toBe(true);
  for(const q of ['입고 2개','자재 출고 전표','경비 영수증 전표'])expect(slipIntent(q)).toBe(false);
  expect(allowSlips(['read','materialSlip'])).toBe(false);
  expect(allowSlips(['read','material','materialSlip'])).toBe(true);
});
test('판독은 서버 발급 전표 번호만 전달하며 미선택·예외·전체 선택을 구분한다',async()=>{
  await open();click('Gemini로 전표 읽기');await waitButton('입고 가능 전체 선택');
  expect(calls('read')).toEqual([{action:'read',mode:'gemini',serial:'9101'}]);
  expect(btn('선택 품목 확인')).toBeDisabled();
  expect(screen.getByLabelText('가새재 선택')).toBeDisabled();
  click('입고 가능 전체 선택');expect(screen.getByText('66,000원')).toBeInTheDocument();
  click('보류만 보기');expect(screen.queryByLabelText('수평재 선택')).toBeNull();
  click('전체 보기');click('선택 해제');expect(btn('선택 품목 확인')).toBeDisabled();
  expect(calls('confirm')).toHaveLength(0);
});
test('검토한 행 번호와 확인 ID만 전송하며 저장 후 원장을 다시 비교한다',async()=>{
  await ready();
  expect(calls('preview')).toEqual([{action:'preview',id:'check',lines:[1]}]);
  expect(btn('확인한 1건 가상 입고')).toBeDisabled();
  expect(screen.getByLabelText('연습 전표')).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));click('확인한 1건 가상 입고');
  await screen.findByText('가상 입고 원장 확인 완료');
  expect(calls('confirm')).toEqual([{action:'confirm',id:'review',confirmed:true}]);
  click('입고 원장 다시 확인');
  await screen.findByText('등록 후 변경된 내역이 있습니다');
  expect(calls('verify')).toHaveLength(1);
});
test('다른 전표로 바꾸면 미리보기와 이전 선택은 사라진다',async()=>{
  await ready();click('품목 선택으로 돌아가기');
  fireEvent.change(screen.getByLabelText('연습 전표'),{target:{value:'9102'}});
  await waitButton('Gemini로 전표 읽기');
  expect(calls('open')[1].serial).toBe('9102');
  expect(screen.queryByText('선택 품목 확인')).toBeNull();
  expect(calls('confirm')).toHaveLength(0);
});
test('원문을 품목별로 확인하고 사진으로 전환해도 입고가 실행되지 않는다',async()=>{
  await open();
  const dialog=screen.getByRole('dialog',{hidden:true}) as HTMLDialogElement;
  dialog.showModal=()=>dialog.setAttribute('open','');
  dialog.close=()=>dialog.removeAttribute('open');
  click('전표 원본 크게 보기');
  click('품목별 원문');
  expect(screen.getByText('수량 12 EA · 단가 2,500원')).toBeVisible();
  click('전체 사진');expect(screen.getByAltText('가상 납품 전표 원본')).toBeVisible();
  click('확대');expect(btn('확대')).toHaveAttribute('aria-pressed','true');
  click('닫기');expect(calls('read')).toHaveLength(0);expect(calls('confirm')).toHaveLength(0);
});
test('판독 오류 후에도 가상 원본으로 재검토할 수 있다',async()=>{
  await open();api.mockRejectedValueOnce(new Error('이미지 판독을 확인하세요.'));
  click('Gemini로 전표 읽기');await screen.findByRole('alert');
  click('가상 원본으로 바로 대조');await waitButton('입고 가능 전체 선택');
  expect(calls('read')[1].mode).toBe('source');
  expect(calls('confirm')).toHaveLength(0);
});
test('승인 직전 원장 변경은 이전 확인과 선택을 지운다',async()=>{
  await ready();api.mockRejectedValueOnce(new Error('입고 내역이 바뀌었습니다. 전표를 다시 대조하세요.'));
  fireEvent.click(screen.getByRole('checkbox'));click('확인한 1건 가상 입고');
  await screen.findByRole('alert');expect(screen.queryByText('확인한 1건 가상 입고')).toBeNull();
  expect(btn('가상 원본으로 바로 대조')).toBeEnabled();
});
