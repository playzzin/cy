import React from 'react';
import {act,render,screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {createTrace,ExecutionTrace,Trace} from './executionTrace';

test('시간의 경과는 새 단계를 만들지 않으며 사용자 검토 대기는 처리 시간에 포함하지 않는다',()=>{
  let time=0,rows:Trace=[];
  const activity=createTrace(next=>{rows=next;},()=>time);
  activity.stage('권한 확인');time=1200;
  expect(rows).toHaveLength(1);
  expect(rows[0].status).toBe('running');
  activity.stage('원본 조회');time=1500;
  activity.finish('waiting','확인 필요');
  const first=rows;
  time=31500;activity.stage('원장 대조');time+=300;activity.finish();
  expect(first).toHaveLength(2);
  expect(rows.map(r=>r.status)).toEqual(['done','waiting','done']);
  render(<ExecutionTrace rows={rows}/>);
  expect(screen.getByLabelText('처리 시간')).toHaveTextContent('1.8초');
  activity.close();activity.stage('이전 조회');activity.finish('failed');
  expect(rows).toHaveLength(3);
});
test('지연된 응답과 자동 재렌더는 중단된 작업을 완료로 바꾸지 않는다',()=>{
  jest.useFakeTimers();
  try{
    let rows:Trace=[];
    const event=createTrace(value=>{rows=value;});
    event.stage('원장 조회');
    const view=render(<ExecutionTrace rows={rows}/>);
    act(()=>jest.advanceTimersByTime(2000));
    expect(screen.getByRole('status')).toHaveTextContent('실행 중');
    event.finish('stopped');event.close();event.finish();
    view.rerender(<ExecutionTrace rows={rows}/>);
    expect(screen.getByRole('status')).toHaveTextContent('중단');
    expect(rows[0].status).toBe('stopped');
    view.unmount();
  }finally{jest.useRealTimers();}
});
test.each(['running','waiting','done'] as const)('검토 화면을 떠나면 진행·대기만 중단하고 늦은 결과를 무시한다 (%s)',status=>{
  let rows:Trace=[];
  const activity=createTrace(next=>{rows=next;});
  activity.stage('기준 자료 조회');
  if(status!=='running')activity.finish(status);
  activity.leaveReview();
  const snapshot=rows;
  activity.stage('후속 작업');activity.finish('failed');
  expect(rows).toBe(snapshot);
  expect(rows.at(-1)?.status).toBe(status==='done'?'done':'stopped');
});
