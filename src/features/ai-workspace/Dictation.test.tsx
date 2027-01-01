import React from 'react';
import {act,render,fireEvent,screen} from '@testing-library/react';
import {Dictation} from './Dictation';

test('브라우저 음성 대역 · 동의 전 마이크 요청 없음, 수정 가능한 인식문, 말 끊기와 늦은 응답 차단',()=>{
  const start=jest.fn(),abort=jest.fn(),receive=jest.fn(),interrupt=jest.fn();
  let emit:(resultIndex:number,...words:string[])=>void;
  class Speech{
    start=start;abort=abort;onresult!:Function;
    constructor(){emit=(resultIndex,...words)=>act(()=>this.onresult({resultIndex,results:words.map(transcript=>[{transcript}])}));}
  }
  Object.defineProperty(window,'SpeechRecognition',{value:Speech,configurable:true});
  const view=render(<Dictation receive={receive} disabled={false} interrupt={interrupt}/>);
  fireEvent.click(screen.getByText('음성 입력'));
  expect(start).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('동의하고 듣기'));
  expect(start).toHaveBeenCalledTimes(1);
  emit!(0,'지난달 팀별 공슈');
  emit!(0,'지난달 팀별 공수 보여줘');
  expect(receive).toHaveBeenLastCalledWith('지난달 팀별 공수 보여줘');
  emit!(1,'지난달 팀별 공수 보여줘','잠깐 멈춰');
  expect(abort).toHaveBeenCalledTimes(1);
  expect(interrupt).toHaveBeenCalledTimes(1);
  emit!(2,'지난달 팀별 공수 보여줘','잠깐 멈춰','늦은 인식');
  expect(receive).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('듣기 중지')).toBeNull();
  expect(screen.queryByText(/듣는 중/)).toBeNull();
  view.unmount();
  Reflect.deleteProperty(window,'SpeechRecognition');
});
