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
  const props={choose,read:op,approve:op,output:op,change:op,close:op,busy:false};
  render(<BenchPanel {...props} pending value={{id:'abc',job:'S055',fields:{},revision:1,day:'2027-01-12',plan:{
    title:'확인',note:'이전',file:'xlsx',approval:'검토',rows:[[100]],columns:['금액']}}}/>);
  expect(screen.getByRole('button',{name:/엑셀 받기/})).toBeDisabled();
  expect(screen.getByRole('button',{name:/가상 원장에 반영/})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:/이어서 물어보기/}));
  expect(choose).toHaveBeenCalledWith('이 건설사만 현장과 팀별로 다시 뽑아줘');
  expect(op).not.toHaveBeenCalled();
});
