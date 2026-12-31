import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,within} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {ReceiptBatch} from './ReceiptBatch';
import {batchIntent,History,practiceDate,readFiles} from './receiptModel';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
jest.mock('./intakeDemo',()=>({
  demoDocument:(_kind:string,_suffix:string,o:{note:string})=>({contentType:'image/png',base64:o.note})
}));
const api=jest.mocked(callAgent);
const team={id:'test',name:'연습팀',companyId:'c'};
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const click=(name:string|RegExp)=>fireEvent.click(button(name));
const tick=(name:string|RegExp)=>fireEvent.click(screen.getByRole('checkbox',{name}));
const calls=(action:string)=>api.mock.calls.map(c=>c[0] as any).filter(v=>v.action===action);
let failOnce=false,warning=false;
beforeEach(()=>{
  failOnce=false;
  warning=false;
  api.mockReset().mockImplementation(async(req:any,endpoint)=>{
    expect(endpoint).toBe('aiAgentReceiptBatch');
    switch(req.action){
      case 'options':return {teams:[team],payers:[team],categories:[{id:'food',label:'식대'}]};
      case 'history':return [];
      case 'analyze':{
        const id=req.file.base64;
        return id==='문구류'?{problem:'취소·환불 전표'}:{proofId:id,warnings:[],values:{
          category:'food',date:'2026-11-10',description:id,amount:id==='주차 요금'?5000:12000,paymentMethod:'현찰'
        }};
      }
      case 'review':
        if(warning&&!req.separateReason)return {needsReason:true,warnings:['카드 청구와 일치']};
        return {reviewId:req.proofIds[0],values:{...req.values,teamName:team.name,chargeToTeamName:team.name,categoryLabel:'식대'},warnings:[]};
      case 'cancel':return {cancelled:true};
      case 'upload':return {uploaded:true};
      case 'submit':
        if(req.reviewId==='주차 요금'&&failOnce){failOnce=false;throw new Error('일시적인 접수 실패');}
        return {id:req.reviewId,status:'pending'};
      default:throw new Error('unexpected command');
    }
  });
});
async function start(){
  render(<ReceiptBatch close={jest.fn()}/>);
  fireEvent.click(await screen.findByRole('button',{name:'가상 영수증 5장 분석'}));
  await screen.findByText(/판독을 마쳤습니다/);
}
test('묶음 신청 발화, 일자 경계와 10장 제한을 구분한다',async()=>{
  expect(batchIntent('영수증 10장 신청해 줘')).toBe(true);
  expect(batchIntent('경비 여러 건 접수')).toBe(true);
  expect(batchIntent('영수증 1장 등록')).toBe(false);
  expect(batchIntent('경비 여러 건 내역 조회')).toBe(false);
  expect(practiceDate([{date:'2027-01-01',amount:5000,status:'pending'} as History],Date.parse('2026-12-31T15:01Z'))).toBe('2026-12-31');
  await expect(readFiles(new Array(11).fill({}))).rejects.toThrow('1~10장');
});
test('사진 묶기, 해제, 선택 합계, 부분 실패와 재시도에서 신청번호와 증빙을 유지한다',async()=>{
  await start();
  expect(calls('analyze')).toHaveLength(4);
  expect(screen.getByText(/중복 제외/)).toBeVisible();
  expect(screen.getByText('취소·환불 전표')).toBeVisible();
  expect(button('가능한 1건 일괄 대조')).toBeEnabled();
  click('1번에 증빙 묶기');
  click('묶음 해제');
  click('1번에 증빙 묶기');
  click('가능한 2건 일괄 대조');
  await screen.findByText(/2건 대조 완료/);
  expect(calls('review')[0].proofIds).toEqual(['점심 식대','점심 식대 (고객용)']);
  expect(calls('upload')).toHaveLength(0);
  tick('1번 신청 선택');
  expect(screen.getByRole('heading',{name:'1건 · 12,000원'})).toBeVisible();
  tick(/사진을 대조하고/);
  tick('3번 신청 선택');
  expect(screen.getByRole('heading',{name:'2건 · 17,000원'})).toBeVisible();
  expect(button('선택한 2건 신청')).toBeDisabled();
  tick(/사진을 대조하고/);
  failOnce=true;
  click('선택한 2건 신청');
  await screen.findByText('일시적인 접수 실패');
  expect(calls('upload').map(r=>r.proofId)).toEqual(['점심 식대','점심 식대 (고객용)','주차 요금']);
  expect(button('미완료 건 다시 신청')).toBeDisabled();
  tick(/사진을 대조하고/);
  click('미완료 건 다시 신청');
  await screen.findByRole('heading',{name:'2건 · 17,000원'});
  expect(calls('submit').map(r=>r.reviewId)).toEqual(['점심 식대','주차 요금','주차 요금']);
  expect(calls('submit').every(r=>r.confirmed)).toBe(true);
  expect(screen.getAllByText('사무실 확인 대기')).toHaveLength(2);
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});
test('사유 확인 이전 일괄 대조를 막고 취소 뒤에는 선택한 거래만 전송한다',async()=>{
  await start();
  warning=true;
  click('가능한 1건 일괄 대조');
  await screen.findByText('카드 청구와 일치');
  expect(button('가능한 0건 일괄 대조')).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/원본 대조 사유/),{target:{value:'다른 거래를 확인했습니다'}});
  click('가능한 1건 일괄 대조');
  await screen.findByText(/1건 대조 완료/);
  tick('3번 신청 선택');
  click('검토 해제·수정');
  await screen.findByRole('button',{name:'가능한 1건 일괄 대조'});
  expect(calls('cancel')[0].reviewId).toBe('주차 요금');
  expect(calls('submit')).toHaveLength(0);
  const meal=within(screen.getByRole('article',{name:'2번 · 점심 식대 · 고객용'}));
  fireEvent.click(meal.getByRole('button',{name:'이번 신청 제외'}));
  fireEvent.click(meal.getByRole('button',{name:'다시 포함'}));
  click('1번에 증빙 묶기');
  warning=false;
  click('가능한 2건 일괄 대조');
  await screen.findByText(/2건 대조 완료/);
  tick('3번 신청 선택');
  tick(/사진을 대조하고/);
  click('선택한 1건 신청');
  await screen.findByText('사무실 확인 대기');
  expect(calls('upload').map(r=>r.proofId)).toEqual(['주차 요금']);
  expect(calls('submit')).toHaveLength(1);
});
test('소속팀이나 권한이 없을 때 첨부와 체험을 모두 차단한다',async()=>{
  api.mockRejectedValueOnce(new Error('소속팀을 확인해 주세요.'));
  render(<ReceiptBatch close={jest.fn()}/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('소속팀');
  expect(screen.queryByRole('button',{name:/5장 분석/})).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/영수증 선택/)).not.toBeInTheDocument();
  expect(calls('analyze')).toHaveLength(0);
});
