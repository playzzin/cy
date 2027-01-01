import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen} from '@testing-library/react';
import {PracticeMenu} from './PracticeMenu';
import {BenchPanel} from './BenchPanel';
test('업무를 고르면 실행 전 입력란에 요청만 넣는다',()=>{
  const choose=jest.fn();
  render(<PracticeMenu choose={choose}/>);
  fireEvent.click(screen.getByText('실습 업무 찾기'));
  fireEvent.change(screen.getByLabelText('실습 분야'),{target:{value:'급여·공제'}});
  fireEvent.change(screen.getByLabelText('실습 업무 검색'),{target:{value:'건설사'}});
  expect(screen.getByText('요청 예시 1개')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:/공제 합계/}));
  expect(choose).toHaveBeenCalledWith('건설사·현장·팀별 공제 합계를 엑셀로 만들어줘');
});
test('이전 조건을 표시해도 정정 중에는 수신, 변경, 승인을 차단한다',()=>{
  const choose=jest.fn(),op=jest.fn();
  const props={choose,recheck:op,read:op,approve:op,output:op,change:op,close:op,busy:false};
  render(<BenchPanel {...props} pending value={{id:'abc',job:'S055',fields:{},revision:1,day:'2027-01-12',plan:{
    title:'확인',note:'이전',file:'xlsx',approval:'검토',rows:[[100]],columns:['금액']}}}/>);
  expect(screen.getByRole('button',{name:/엑셀 받기/})).toBeDisabled();
  expect(screen.getByRole('button',{name:/가상 원장에 반영/})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:/이어서 물어보기/}));
  expect(choose).toHaveBeenCalledWith('이 건설사만 현장과 팀별로 다시 뽑아줘');
  expect(op).not.toHaveBeenCalled();
});
test('검토창 재열기는 캐시된 근거 대신 서버 재확인을 요청한다',()=>{
  const op=jest.fn(),recheck=jest.fn();
  const modal=jest.fn(function(this:HTMLDialogElement){this.open=true;});
  Object.defineProperties(HTMLDialogElement.prototype,{showModal:{value:modal,configurable:true},close:{value:jest.fn(function(this:HTMLDialogElement){this.open=false;}),configurable:true}});
  render(<BenchPanel choose={op} read={op} change={op} output={op} approve={op} close={op} recheck={recheck} busy={false} pending={false}
    value={{job:'S024',id:'ticket',fields:{source:'app2'},revision:1,day:'2027-01-12',plan:{
      title:'대조',note:'확인',rows:[],columns:[],inspector:{title:'계좌 변경 검토함',id:'app2',facts:[['신청','app2'],['증빙','proofB']]}}}}/>);
  expect(screen.getByText('proofB')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'검토 마치기'}));
  fireEvent.click(screen.getByRole('button',{name:/app2 다시 열기/}));
  expect(recheck).toHaveBeenCalledTimes(1);
  expect(modal).toHaveBeenCalledTimes(1);
});
test('원본은 제목과 판본을 붙이고 조건을 고치는 동안 이전 이미지를 닫는다',()=>{
  const op=jest.fn();
  const props={choose:op,recheck:op,read:op,approve:op,output:op,change:op,close:op,busy:false,value:{job:'S077',id:'x',
    plan:{title:'도면',note:'대조',columns:['번호'],rows:[['D1']]},fields:{},revision:1,day:'2027-01-12',
    previews:[{id:'D1-V2-1',caption:'D1 · V2 · 1쪽 · P1-A',digest:'validation',png:'YXNk'}]}};
  const {rerender}=render(<BenchPanel {...props} pending={false}/>);
  expect(screen.getByRole('img',{name:/D1 · V2 · 1쪽 · P1-A/})).toBeVisible();
  rerender(<BenchPanel {...props} pending/>);
  expect(screen.queryByRole('img')).toBeNull();
});
